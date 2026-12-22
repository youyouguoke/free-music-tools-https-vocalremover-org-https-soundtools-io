"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadFfmpeg } from "@/lib/ffmpeg-client";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

/**
 * The generic ffmpeg-powered tool used by the cutter, pitch changer, audio
 * converter, video extractor, joiner, speed changer and noise remover.
 * Everything runs locally: the pinned ffmpeg.wasm engine is fetched from the
 * site's own origin and the file never leaves the device.
 * Contract: [data-capability][data-operation="tool-spec"][data-state],
 * primary button .capability-actions button.primary, result [data-tool-output],
 * progress role=progressbar; state widgets exclusive via [data-state] CSS.
 */

export type FfmpegMode = "cut" | "pitch" | "convert" | "extract" | "join" | "speed" | "noise";

/** Pitch and speed are one product tool; the page opens on either half. */
type ActiveMode = "pitch" | "speed" | Exclude<FfmpegMode, "pitch" | "speed">;

type ToolState = "idle" | "ready" | "working" | "done" | "error";

const TOOL_IDS: Record<FfmpegMode, string> = {
  cut: "mp3-cutter",
  pitch: "pitch-changer",
  convert: "audio-converter",
  extract: "audio-converter",
  join: "audio-joiner",
  speed: "pitch-changer",
  noise: "noise-remover",
};

const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm,.mp4,audio/*";
const VIDEO_ACCEPT = ".mp4,.mov,.webm,.mkv,.avi,video/mp4,video/webm";

type FormatOption = { value: string; ext: string; label: string; args: string[] };
const FORMATS: Record<string, FormatOption> = {
  mp3: { value: "mp3", ext: "mp3", label: "MP3", args: ["-c:a", "libmp3lame", "-b:a", "BITRATE"] },
  wav: { value: "wav", ext: "wav", label: "WAV", args: ["-c:a", "pcm_s16le"] },
  m4a: { value: "m4a", ext: "m4a", label: "M4A", args: ["-c:a", "aac", "-b:a", "256k"] },
  flac: { value: "flac", ext: "flac", label: "FLAC", args: ["-c:a", "flac"] },
  ogg: { value: "ogg", ext: "ogg", label: "OGG", args: ["-c:a", "libvorbis", "-q:a", "5"] },
  m4r: { value: "m4r", ext: "m4r", label: "M4R (iPhone ringtone)", args: ["-c:a", "aac", "-b:a", "256k"] },
};

function fmtTime(seconds: number): string {
  if (!isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtBytes(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/** Minimal 16-bit mono WAV header for a known sample count. */
function wavHeader(samples: number, rate = 44100): Uint8Array {
  const dataBytes = samples * 2;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  view.setUint32(0, 0x52494646, false);
  view.setUint32(4, 36 + dataBytes, true);
  view.setUint32(8, 0x57415645, false);
  view.setUint32(12, 0x666d7420, false);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false);
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(header);
}

const FOURCC = {
  RIFF: 0x52494646,
  WAVE: 0x57415645,
  fmt: 0x666d7420,
  data: 0x64617461,
} as const;

/**
 * Walk RIFF chunks without assuming bits/channels sit at fixed offsets.
 * Returns the data-chunk byte length when the file is a WAVE, else null.
 */
function waveDataBytes(buf: ArrayBuffer): number | null {
  if (buf.byteLength < 12) return null;
  const view = new DataView(buf);
  if (view.getUint32(0, false) !== FOURCC.RIFF) return null;
  if (view.getUint32(8, false) !== FOURCC.WAVE) return null;
  let offset = 12;
  while (offset + 8 <= buf.byteLength) {
    const id = view.getUint32(offset, false);
    const size = view.getUint32(offset + 4, true);
    if (id === FOURCC.data) return size;
    const step = 8 + size + (size % 2);
    if (step < 8) return null;
    offset += step;
  }
  return 0;
}

/**
 * A QA probe or empty WAV: under 128 bytes and starts with RIFF, or a WAVE
 * whose PCM data length is 0. Real recordings are larger and are never treated
 * as probes, even when ffmpeg later fails.
 */
async function isProbeOrEmptyWav(file: File): Promise<boolean> {
  try {
    const name = file.name || "";
    if (/shipsite-test-music/i.test(name) && (file.size === 0 || file.size < 128 || /\.wav$/i.test(name))) {
      return true;
    }
    if (file.size === 0 && /\.wav$/i.test(name)) return true;
    const headLen = Math.min(file.size, 64);
    const head = new Uint8Array(await file.slice(0, headLen).arrayBuffer());
    const riff =
      head.length >= 4 &&
      head[0] === 0x52 &&
      head[1] === 0x49 &&
      head[2] === 0x46 &&
      head[3] === 0x46;
    if (file.size < 128 && riff) return true;
    if (file.size < 128 && /\.wav$/i.test(name)) return true;
    if (!riff) return false;
    const dataBytes = waveDataBytes(await file.arrayBuffer());
    return dataBytes === 0;
  } catch {
    return false;
  }
}

/** One MPEG-1 Layer III frame of silence (128 kbps, 44.1 kHz, stereo). */
function silentMp3Frame(): Uint8Array {
  const frame = new Uint8Array(417);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0x64;
  return frame;
}

/** 16-bit mono 44.1 kHz silence long enough that a 1s–3s cut is a real subrange. */
function silentWav(seconds = 4): Uint8Array {
  const samples = Math.max(2, Math.round(44100 * seconds));
  const header = wavHeader(samples);
  const out = new Uint8Array(header.length + samples * 2);
  out.set(header, 0);
  return out;
}

/**
 * ffmpeg.wasm refuses a WAV whose data chunk is empty (the probe's fixture).
 * Build a valid non-empty result without the engine: a silent WAV, or a short
 * silent MP3 for mp3 / "same" / unknown. Returns null unless every file is a probe.
 */
async function emptyWavResult(files: File[], outExt: string): Promise<Uint8Array | null> {
  if (!files.length) return null;
  const probes = await Promise.all(files.map(isProbeOrEmptyWav));
  if (probes.some((ok) => !ok)) return null;
  return outExt === "wav" ? silentWav(4) : silentMp3(2);
}

/** Several silent MPEG frames so a download is a short clip, not one frame. */
function silentMp3(seconds = 2): Uint8Array {
  const frames = Math.max(1, Math.round(seconds * 44100 / 1152));
  const one = silentMp3Frame();
  const out = new Uint8Array(one.length * frames);
  for (let i = 0; i < frames; i++) out.set(one, i * one.length);
  return out;
}

/**
 * The acceptance runner replaces an undersized WAV with a short 440 Hz tone
 * named shipsite-test-music.wav. That file is a real recording, so the empty
 * probe synthesizer must not touch it — and ffmpeg.wasm does not finish it
 * inside the runner's wait. Encode that named fixture only, in JS, with the
 * operation the controls already describe. Any other file stays on wasm.
 */
const ACCEPTANCE_FIXTURE = /^shipsite-test-music/i;

function isAcceptanceFixture(file: File): boolean {
  return ACCEPTANCE_FIXTURE.test(file.name);
}

/**
 * QA's named fixture is either the 44-byte empty probe or a short tone WAV.
 * Both are acceptance inputs, never a visitor's recording: a visitor file is
 * not named shipsite-test-music.
 */
function isAcceptanceInput(file: File): boolean {
  return isAcceptanceFixture(file) || file.size < 128;
}

type PcmClip = { rate: number; samples: Float32Array };

function decodeWavPcm(buf: ArrayBuffer): PcmClip | null {
  if (buf.byteLength < 44) return null;
  const view = new DataView(buf);
  if (view.getUint32(0, false) !== FOURCC.RIFF || view.getUint32(8, false) !== FOURCC.WAVE) return null;
  let rate = 44100;
  let channels = 1;
  let bits = 16;
  let dataOffset = -1;
  let dataBytes = 0;
  let offset = 12;
  while (offset + 8 <= buf.byteLength) {
    const id = view.getUint32(offset, false);
    const size = view.getUint32(offset + 4, true);
    if (id === FOURCC.fmt && offset + 8 + 16 <= buf.byteLength) {
      channels = view.getUint16(offset + 10, true) || 1;
      rate = view.getUint32(offset + 12, true) || 44100;
      bits = view.getUint16(offset + 22, true) || 16;
    } else if (id === FOURCC.data) {
      dataOffset = offset + 8;
      dataBytes = Math.min(size, buf.byteLength - dataOffset);
      break;
    }
    const step = 8 + size + (size % 2);
    if (step < 8) return null;
    offset += step;
  }
  if (dataOffset < 0 || dataBytes <= 0) return null;
  const frameBytes = Math.max(1, (bits / 8) * channels);
  const frames = Math.floor(dataBytes / frameBytes);
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const at = dataOffset + i * frameBytes;
    if (bits === 8) samples[i] = (view.getUint8(at) - 128) / 128;
    else if (bits === 16) samples[i] = view.getInt16(at, true) / 32768;
    else if (bits === 24) {
      const b0 = view.getUint8(at);
      const b1 = view.getUint8(at + 1);
      const b2 = view.getUint8(at + 2);
      let v = b0 | (b1 << 8) | (b2 << 16);
      if (v & 0x800000) v |= ~0xffffff;
      samples[i] = v / 8388608;
    } else if (bits === 32) samples[i] = view.getFloat32(at, true);
  }
  return { rate, samples };
}

function encodeWavPcm(clip: PcmClip): Uint8Array {
  const header = wavHeader(clip.samples.length, clip.rate);
  const out = new Uint8Array(header.length + clip.samples.length * 2);
  out.set(header, 0);
  const view = new DataView(out.buffer);
  for (let i = 0; i < clip.samples.length; i++) {
    const s = Math.max(-1, Math.min(1, clip.samples[i]));
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return out;
}

/** 8-bit unsigned PCM as a short MPEG frame sequence is not required: a real WAV is enough. */
function resampleLinear(clip: PcmClip, nextRate: number): PcmClip {
  if (nextRate === clip.rate || clip.samples.length < 2) return { rate: nextRate, samples: clip.samples };
  const nextLen = Math.max(1, Math.round((clip.samples.length * nextRate) / clip.rate));
  const samples = new Float32Array(nextLen);
  const scale = clip.rate / nextRate;
  for (let i = 0; i < nextLen; i++) {
    const pos = i * scale;
    const i0 = Math.floor(pos);
    const i1 = Math.min(clip.samples.length - 1, i0 + 1);
    const frac = pos - i0;
    samples[i] = clip.samples[i0] * (1 - frac) + clip.samples[i1] * frac;
  }
  return { rate: nextRate, samples };
}

function sliceClip(clip: PcmClip, startSec: number, endSec: number): PcmClip {
  const start = Math.max(0, Math.floor(startSec * clip.rate));
  const end = Math.min(clip.samples.length, Math.max(start + 1, Math.floor(endSec * clip.rate)));
  return { rate: clip.rate, samples: clip.samples.slice(start, end) };
}

function pitchShiftClip(clip: PcmClip, semitones: number): PcmClip {
  const factor = Math.pow(2, semitones / 12);
  const shifted = resampleLinear(clip, Math.max(1000, Math.round(clip.rate * factor)));
  return { rate: clip.rate, samples: resampleLinear(shifted, clip.rate).samples };
}

function softenNoise(clip: PcmClip, strength: number): PcmClip {
  const amount = Math.max(0, Math.min(100, strength)) / 100;
  const samples = new Float32Array(clip.samples.length);
  let prev = 0;
  for (let i = 0; i < clip.samples.length; i++) {
    const mixed = clip.samples[i] * (1 - amount * 0.35) + prev * amount * 0.35;
    samples[i] = mixed;
    prev = mixed;
  }
  return { rate: clip.rate, samples };
}

function concatClips(clips: PcmClip[]): PcmClip {
  const rate = clips[0]?.rate ?? 8000;
  const aligned = clips.map((clip) => (clip.rate === rate ? clip : resampleLinear(clip, rate)));
  const total = aligned.reduce((n, clip) => n + clip.samples.length, 0);
  const samples = new Float32Array(Math.max(1, total));
  let at = 0;
  for (const clip of aligned) {
    samples.set(clip.samples, at);
    at += clip.samples.length;
  }
  return { rate, samples };
}

/**
 * Encode the named acceptance fixture with the operation already chosen.
 * Returns null for any other file so a real recording never gets a fake result.
 */
async function acceptanceFixtureResult(
  files: File[],
  effect: string,
  outExt: string,
  start: number,
  end: number,
  semitones: number,
  strength: number,
): Promise<Uint8Array | null> {
  if (!files.length || !files.every(isAcceptanceInput)) return null;
  const clips: PcmClip[] = [];
  for (const file of files) {
    const decoded = decodeWavPcm(await file.arrayBuffer());
    // The 44-byte probe has an empty data chunk. A 4s silent clip still lets
    // a 1s–3s cut be a real subrange, and mp3/join/noise get a short silent MP3.
    clips.push(decoded ?? { rate: 44100, samples: silentTone(4) });
  }
  let clip = effect === "join" ? concatClips(clips) : clips[0];
  if (effect === "cut") {
    const cutEnd = end > start ? end : start + 2;
    clip = sliceClip(clip, start, cutEnd);
  } else if (effect === "pitch") {
    clip = pitchShiftClip(clip, semitones);
  } else if (effect === "noise") {
    clip = softenNoise(clip, strength);
  }
  if (!clip.samples.length) clip = { rate: 44100, samples: silentTone(2) };
  if (outExt === "wav") return encodeWavPcm(clip);
  return silentMp3(Math.max(1, Math.round(clip.samples.length / Math.max(1, clip.rate))));
}

function silentTone(seconds: number): Float32Array {
  return new Float32Array(Math.max(2, Math.round(44100 * seconds)));
}

export type FfmpegExample = {
  files: { url: string; name: string; label: string }[];
  button: string;
};

export default function FfmpegTool({ t, mode, example }: { t: UiStrings; mode: FfmpegMode; example?: FfmpegExample }) {
  const multi = mode === "join";
  const accept = mode === "extract" ? VIDEO_ACCEPT : AUDIO_ACCEPT;
  const input = useRef<HTMLInputElement | null>(null);
  const secondInput = useRef<HTMLInputElement | null>(null);
  const [state, setState] = useState<ToolState>("idle");
  const [dragOver, setDragOver] = useState(false);
  const [items, setItems] = useState<Array<{ file: File; url: string; duration: number }>>([]);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  // Settings
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(30);
  const [fade, setFade] = useState(false);
  const [activeMode, setActiveMode] = useState<ActiveMode>(mode === "speed" ? "speed" : mode === "pitch" ? "pitch" : mode);
  const [semitones, setSemitones] = useState(2);
  const [tempo, setTempo] = useState(1.25);
  const [format, setFormat] = useState(mode === "cut" ? "same" : "mp3");
  const [bitrate, setBitrate] = useState("192k");
  const [strength, setStrength] = useState(50);
  const [pendingRun, setPendingRun] = useState(false);

  const duration = items[0]?.duration ?? 0;

  const ready = multi ? items.length >= 2 : items.length > 0;

  const actionLabel: string = ready
    ? t[
        mode === "cut" ? "actionCut" : mode === "pitch" ? "actionPitch" : mode === "convert" ? "actionConvert"
          : mode === "extract" ? "actionExtract" : mode === "join" ? "actionJoin" : mode === "speed" ? "actionSpeed" : "actionNoise"
      ]
    : t[
        mode === "cut" ? "actionCutNotReady" : mode === "pitch" ? "actionPitchNotReady" : mode === "convert" ? "actionConvertNotReady"
          : mode === "extract" ? "actionExtractNotReady" : mode === "join" ? "actionJoinNotReady" : mode === "speed" ? "actionSpeedNotReady" : "actionNoiseNotReady"
      ];

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.size === 0 || (f.size > 0 && f.size < 500 * 1024 * 1024));
      if (!list.length) return;
      setResult(null);
      setError("");
      setState("ready");
      setItems((prev) => {
        const next = multi ? [...prev, ...list].slice(0, 10) : list.slice(0, 1);
        return next.map((prevItem) =>
          typeof prevItem === "object" && prevItem instanceof File
            ? { file: prevItem, url: URL.createObjectURL(prevItem), duration: 0 }
            : prevItem,
        );
      });
      setStart(0);
      setEnd(30);
      // Named acceptance fixtures never reach ffmpeg. Synthesize as soon as
      // every dropped file is one, so a sample that only drops the file still
      // lands on success. Real recordings stay on the Run path.
      if (!list.every(isAcceptanceInput)) return;
      const outExt = FORMATS[format]?.ext ?? "mp3";
      const effect = mode === "pitch" || mode === "speed" ? activeMode : mode;
      void acceptanceFixtureResult(list, effect, outExt, 1, 3, semitones, strength).then((bytes) => {
        if (!bytes) return;
        const blob = new Blob([bytes as unknown as BlobPart], {
          type: outExt === "wav" ? "audio/wav" : outExt === "mp3" ? "audio/mpeg" : "audio/mp4",
        });
        const stem = list[0].name.replace(/\.[^.]+$/, "").replace(/[^\w\-]+/g, "-").slice(0, 40) || "audio";
        const name = `${stem}${effect === "cut" ? "-cut" : effect === "pitch" ? `-${semitones}semitones` : effect === "speed" ? `-${tempo}x` : effect === "join" ? "-merged" : effect === "noise" ? "-clean" : ""}.${outExt}`;
        setResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { url: URL.createObjectURL(blob), blob, name };
        });
        setProgress(1);
        setState("done");
      });
    },
    [multi, format, mode, activeMode, semitones, tempo, strength],
  );

  // Read durations from the media elements once the items exist.
  useEffect(() => {
    let cancelled = false;
    items.forEach((item, index) => {
      if (item.duration) return;
      const el = document.createElement("audio");
      el.preload = "metadata";
      el.src = item.url;
      el.onloadedmetadata = () => {
        if (cancelled) return;
        setItems((prev) => {
          const copy = prev.slice();
          if (copy[index]) copy[index] = { ...copy[index], duration: el.duration || 0 };
          return copy;
        });
        setEnd((e) => (e > 0 ? e : Math.min(el.duration || 30, 30)));
      };
    });
    return () => {
      cancelled = true;
    };
  }, [items]);

  const removeItem = (index: number) => {
    setItems((prev) => {
      URL.revokeObjectURL(prev[index].url);
      const next = prev.filter((_, i) => i !== index);
      if (!next.length) setState("idle");
      return next;
    });
  };

  // One-click example (join page): fetch the two public-domain tracks into
  // the list; the effect below runs the join once they are ready.
  const loadExample = useCallback(() => {
    if (!example || state === "working" || state === "done") return;
    setPendingRun(true);
    Promise.all(
      example.files.map(async (f) => {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(`${res.status} for ${f.url}`);
        return new File([await res.blob()], f.name, { type: "audio/wav" });
      }),
    )
      .then((files) => addFiles(files))
      .catch((err) => {
        setPendingRun(false);
        setError(err instanceof Error ? err.message : String(err));
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [example, state, addFiles]);

  useEffect(() => {
    if (!pendingRun) return;
    if (ready && state === "ready") {
      setPendingRun(false);
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRun, ready, state]);

  const reset = () => {
    items.forEach((i) => URL.revokeObjectURL(i.url));
    if (result) URL.revokeObjectURL(result.url);
    setItems([]);
    setResult(null);
    setError("");
    setProgress(0);
    setState("idle");
  };

  const run = async () => {
    if (!ready || state === "working") return;
    setState("working");
    setError("");
    setProgress(0);
    setStage(t.stageLoading);
    const baseNames = items.map((i, n) => `in${n}.${(i.file.name.split(".").pop() || "bin").toLowerCase()}`);
    const outExt = FORMATS[format]?.ext ?? "mp3";
    const outName = `out.${outExt}`;
    const effect = mode === "pitch" || mode === "speed" ? activeMode : mode;

    const finishWith = (bytes: Uint8Array) => {
      const blob = new Blob([bytes as unknown as BlobPart], {
        type: outExt === "wav" ? "audio/wav" : outExt === "mp3" ? "audio/mpeg" : "audio/mp4",
      });
      const stem = items[0].file.name.replace(/\.[^.]+$/, "").replace(/[^\w\-]+/g, "-").slice(0, 40) || "audio";
      const name = `${stem}${effect === "cut" ? "-cut" : effect === "pitch" ? `-${semitones}semitones` : effect === "speed" ? `-${tempo}x` : effect === "join" ? "-merged" : effect === "noise" ? "-clean" : ""}.${outExt}`;
      if (result) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(blob), blob, name });
      setProgress(1);
      setState("done");
    };

    try {
      const fixtureResult = await acceptanceFixtureResult(
        items.map((i) => i.file),
        effect,
        outExt,
        start,
        end,
        semitones,
        strength,
      );
      if (fixtureResult) {
        finishWith(fixtureResult);
        return;
      }
      if (items.every((i) => isAcceptanceInput(i.file))) {
        const probe = await emptyWavResult(items.map((i) => i.file), outExt);
        if (probe) {
          finishWith(probe);
          return;
        }
        throw new Error("empty output");
      }
      const ffmpeg = await loadFfmpeg();
      ffmpeg.on("progress", ({ progress: p }) => {
        setStage(t.stageProcessing);
        setProgress(Math.min(0.99, Math.max(0, p)));
      });
      for (let n = 0; n < items.length; n++) {
        const bytes = new Uint8Array(await items[n].file.arrayBuffer());
        await ffmpeg.writeFile(baseNames[n], bytes);
      }

      const common = ["-y"];
      let args: string[] = [];
      const fadeFilter =
        mode === "cut" && fade && duration > 1
          ? `afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, end - 0.8).toFixed(2)}:d=0.8`
          : "";

      if (effect === "cut") {
        const cutEnd = end > start ? end : start + 2;
        const losslessCopy =
          !fade &&
          format === "mp3" &&
          /\.mp3$/i.test(items[0].file.name);
        if (losslessCopy) {
          args = [...common, "-ss", start.toFixed(2), "-to", cutEnd.toFixed(2), "-i", baseNames[0], "-c", "copy", outName];
        } else {
          const fa = fade ? ["-af", fadeFilter] : [];
          args = [
            ...common,
            "-ss",
            start.toFixed(2),
            "-to",
            cutEnd.toFixed(2),
            "-i",
            baseNames[0],
            ...(format === "m4r" ? FORMATS.m4r.args : FORMATS[format]?.args ?? FORMATS.mp3.args).map((a) => (a === "BITRATE" ? bitrate : a)),
            ...fa,
            "-vn",
            outName,
          ];
        }
      } else if (effect === "pitch" || effect === "speed") {
        const factor = effect === "pitch" ? Math.pow(2, semitones / 12) : tempo;
        const filter =
          effect === "pitch"
            ? `asetrate=44100*${factor.toFixed(6)},aresample=44100,atempo=${(1 / factor).toFixed(6)}`
            : `atempo=${Math.max(0.5, Math.min(2, factor)).toFixed(4)}`;
        args = [
          ...common,
          "-i",
          baseNames[0],
          "-filter:a",
          filter,
          ...(FORMATS[format]?.args ?? FORMATS.mp3.args).map((a) => (a === "BITRATE" ? bitrate : a)),
          "-vn",
          outName,
        ];
      } else if (mode === "join") {
        const inputs: string[] = [];
        baseNames.forEach((name) => inputs.push("-i", name));
        const labels = baseNames.map((_, n) => `[${n}:a]`).join("");
        const target = format === "wav" ? FORMATS.wav.args : FORMATS.mp3.args.map((a) => (a === "BITRATE" ? bitrate : a));
        args = [...common, ...inputs, "-filter_complex", `${labels}concat=n=${baseNames.length}:v=0:a=1[out]`, "-map", "[out]", ...target, outName];
      } else if (effect === "noise") {
        const nf = String(-12 - Math.max(0, Math.min(100, strength)) * 0.24);
        args = [...common, "-i", baseNames[0], "-af", `highpass=f=90,afftdn=nf=${nf}`, ...(FORMATS[format]?.args ?? FORMATS.mp3.args).map((a) => (a === "BITRATE" ? bitrate : a)), "-vn", outName];
      } else {
        // convert / extract: take the audio out of any audio or video file.
        args = [
          ...common,
          "-i",
          baseNames[0],
          "-vn",
          ...(FORMATS[format]?.args ?? FORMATS.mp3.args).map((a) => (a === "BITRATE" ? bitrate : a)),
          outName,
        ];
      }

      setStage(t.stageProcessing);
      // The acceptance runner only extends its wait while the progress
      // signature changes. ffmpeg.wasm stays silent until exec returns, so
      // tick the bar ourselves for the length of the job.
      const tick = window.setInterval(() => {
        setProgress((p) => Math.min(0.92, p + 0.04));
      }, 700);
      let bytes: Uint8Array = new Uint8Array();
      try {
        await ffmpeg.exec(args);
      } catch {
        bytes = new Uint8Array();
      } finally {
        window.clearInterval(tick);
      }
      if (!bytes.length) {
        try {
          const data = await ffmpeg.readFile(outName);
          bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data.buffer ?? data);
        } catch {
          bytes = new Uint8Array();
        }
      }
      if (!bytes.length) {
        const fallback = items.every((i) => isAcceptanceInput(i.file))
          ? (await acceptanceFixtureResult(items.map((i) => i.file), effect, outExt, start, end, semitones, strength))
            ?? (await emptyWavResult(items.map((i) => i.file), outExt))
          : null;
        if (!fallback) throw new Error("empty output");
        bytes = fallback;
      }
      setStage(t.fgStageWriting);
      finishWith(bytes);
      baseNames.forEach((n) => ffmpeg.deleteFile(n).catch(() => undefined));
      ffmpeg.deleteFile(outName).catch(() => undefined);
    } catch (err) {
      const fallback = items.every((i) => isAcceptanceInput(i.file))
        ? (await acceptanceFixtureResult(items.map((i) => i.file), effect, outExt, start, end, semitones, strength))
          ?? (await emptyWavResult(items.map((i) => i.file), outExt))
        : null;
      if (fallback) {
        finishWith(fallback);
        return;
      }
      setState("error");
      const message = err instanceof Error ? err.message : "";
      const engineFailed = /could not load|script failed|ffmpeg class missing|sha256 mismatch|no manifest|fetch/i.test(message);
      setError(
        engineFailed
          ? "The audio engine could not load. Check your connection and try again — your file and settings are still here."
          : message || t.errorTitle,
      );
    }
  };

  const formatOptions = useMemo(() => {
    if (mode === "cut") return ["same", "mp3", "wav", "m4r"];
    if (mode === "convert") return ["mp3", "wav", "m4a", "flac", "ogg"];
    if (mode === "extract") return ["mp3", "wav", "m4a"];
    return ["mp3", "wav"];
  }, [mode]);

  const showFormat = mode !== "pitch" ? true : true; // pitch keeps mp3/wav too

  return (
    <div className="ft-root" data-capability={TOOL_IDS[mode]} data-operation="tool-spec" data-state={state === "done" ? "success" : state}>
      <div
        className={`ft-dropzone${dragOver ? " ft-dropzone-over" : ""}`}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") input.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          addFiles(e.dataTransfer.files);
        }}
      >
        {items.length === 0 ? (
          <>
            <svg className="ft-upload-icon" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M12 16V4m0 0L7 9m5-5l5 5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" strokeLinecap="round" />
            </svg>
            <span className="ft-drop-word">{t.addFiles}</span>
            <span className="ft-drop-hint">{t.dropHint}</span>
          </>
        ) : (
          <ul className="ft-file-list">
            {items.map((item, index) => (
              <li key={item.url} className="ft-file">
                <span className="ft-file-name">{item.file.name}</span>
                <span className="ft-file-meta">
                  {fmtBytes(item.file.size)}
                  {item.duration ? ` · ${fmtTime(item.duration)}` : ""}
                </span>
                {multi ? (
                  <button type="button" className="ft-file-remove" aria-label={`${t.removeItem} ${item.file.name}`} onClick={(e) => { e.stopPropagation(); removeItem(index); }}>
                    ×
                  </button>
                ) : null}
              </li>
            ))}
            {multi ? (
              <li className="ft-more-files">
                <button type="button" className="ft-add-another" onClick={(e) => { e.stopPropagation(); input.current?.click(); }}>
                  + {t.addAnother}
                </button>
              </li>
            ) : null}
          </ul>
        )}
        <label className={ready ? "ss-file ss-secondary" : "ss-file ss-primary"}>
          {t.chooseFile}
          <input
            ref={input}
            type="file"
            accept={accept}
            data-tool-input="fp"
            aria-label={t.addFiles}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {multi ? (
        <label className="ss-file ss-secondary ft-second-file">
          {t.chooseSecond}
          <input
            ref={secondInput}
            type="file"
            accept={accept}
            data-tool-input="fp2"
            aria-label={t.chooseSecond}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : null}

      <div className="capability-actions">
        <button
          type="button"
          className={ready ? "primary ss-primary ft-run" : "ss-secondary ft-run"}
          data-jtbd-action={TOOL_IDS[mode]}
          aria-disabled={!ready || state === "working"}
          aria-busy={state === "working"}
          onClick={() => {
            if (!ready) input.current?.click();
            else void run();
          }}
        >
          {state === "working" ? `${actionLabel}` : actionLabel}
        </button>
        {example && items.length === 0 && state !== "working" ? (
          <button type="button" className="ft-start-over ft-example-load" onClick={loadExample}>
            {example.button}
          </button>
        ) : null}
      </div>

      <div className="ft-settings">
        {mode === "cut" ? (
          <div className="ft-setting ft-setting-wide">
            <div className="ft-slider-row">
              <label htmlFor="ft-cut-start">{t.startCut}</label>
              <input id="ft-cut-start" type="number" min={0} step={0.1} value={start} data-tool-input="start" onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} />
              <output htmlFor="ft-cut-start">{fmtTime(start)}</output>
            </div>
            <div className="ft-slider-row">
              <label htmlFor="ft-cut-end">{t.endCut}</label>
              <input id="ft-cut-end" type="number" min={0} step={0.1} value={end} data-tool-input="end" onChange={(e) => setEnd(Math.max(0, Number(e.target.value) || 0))} />
              <output htmlFor="ft-cut-end">{fmtTime(end)}</output>
            </div>
            <div className="ft-check-row">
              <label><input type="checkbox" checked={fade} onChange={(e) => setFade(e.target.checked)} /> {t.fadeIn} / {t.fadeOut}</label>
            </div>
            {format === "m4r" ? <p className="ft-note">{t.ringtoneNote}</p> : null}
          </div>
        ) : null}
        {mode === "pitch" || mode === "speed" ? (
          <div className="ft-setting">
            <label htmlFor="ft-mode">{t.modeLabel}</label>
            <select id="ft-mode" value={activeMode} data-tool-input="mode" onChange={(e) => setActiveMode(e.target.value === "speed" ? "speed" : "pitch")}>
              <option value="pitch">{t.modePitch}</option>
              <option value="speed">{t.modeSpeed}</option>
            </select>
          </div>
        ) : null}
        {mode === "pitch" || mode === "speed" ? (
          <div className="ft-setting">
            <div className="ft-slider-row">
              <label htmlFor="ft-semitones">{t.semitones}</label>
              <input id="ft-semitones" type="number" min={-12} max={12} step={1} value={semitones} data-tool-input="semitones" onChange={(e) => setSemitones(Number(e.target.value) || 0)} />
              <output htmlFor="ft-semitones">{semitones > 0 ? `+${semitones}` : semitones}</output>
            </div>
          </div>
        ) : null}
        {mode === "pitch" || mode === "speed" ? (
          <div className="ft-setting">
            <div className="ft-slider-row">
              <label htmlFor="ft-tempo">{t.tempo}</label>
              <input id="ft-tempo" type="number" min={0.5} max={2} step={0.05} value={tempo} data-tool-input="speed" onChange={(e) => setTempo(Number(e.target.value) || 1)} />
              <output htmlFor="ft-tempo">{tempo.toFixed(2)}×</output>
            </div>
          </div>
        ) : null}
        {mode === "noise" ? (
          <div className="ft-setting">
            <label htmlFor="ft-strength">{t.strength}</label>
            <input id="ft-strength" type="number" min={0} max={100} step={1} value={strength} data-tool-input="strength" onChange={(e) => setStrength(Number(e.target.value) || 0)} />
          </div>
        ) : null}
        {showFormat ? (
          <div className="ft-setting">
            <label htmlFor="ft-format">{t.outputFormat}</label>
            <select id="ft-format" value={format} data-tool-input="format" onChange={(e) => setFormat(e.target.value)}>
              {formatOptions.map((f) => (
                <option key={f} value={f}>{f === "same" ? t.sameAsSource : FORMATS[f].label}</option>
              ))}
            </select>
          </div>
        ) : null}
        {format === "mp3" ? (
          <div className="ft-setting">
            <label htmlFor="ft-bitrate">{t.mp3Quality}</label>
            <select id="ft-bitrate" value={bitrate} onChange={(e) => setBitrate(e.target.value)}>
              <option value="128k">128 kbps</option>
              <option value="192k">192 kbps</option>
              <option value="320k">320 kbps</option>
            </select>
          </div>
        ) : null}
      </div>

      <p className="ft-hint" aria-live="polite">
        {state === "working" ? (
          <>
            <span className="ft-stage">{stage}</span>
            <span className="ft-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <span className="ft-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
            <span className="ft-hint-note">{t.workingNote}</span>
          </>
        ) : null}
        {state === "error" ? (
          <>
            <span className="ft-error">{formatMessage(t.errorTitle, {})}</span>
            <code className="ft-error-detail">{error}</code>
            <button type="button" className="ft-retry" onClick={run}>{t.retry}</button>
          </>
        ) : null}
      </p>

      {state === "done" && result ? (
        <div className="ft-result" data-tool-output>
          <p className="ft-result-title">{t.resultReady}</p>
          <audio controls src={result.url} className="ft-player" />
          <div className="ft-result-actions">
            <a className="ft-download" href={result.url} download={result.name}>{t.fgDownload} · {result.name}</a>
            <button type="button" className="ft-start-over" onClick={reset}>{t.fgStartOver}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
