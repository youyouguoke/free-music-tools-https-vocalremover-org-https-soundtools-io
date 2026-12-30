"use client";

// The splitter tools — vocal remover and karaoke maker. One engine: the
// decoded song's centre channel is cancelled against the side signal,
// entirely in the visitor's browser. The remover returns Instrumental and
// Vocals; the karaoke maker returns the same backing as the karaoke track
// beside the isolated vocals. Harness contract: the section carries
// data-capability / data-operation / data-state ("result" at the end) and
// the inner surface div carries data-tool with the tool state ("done" at
// the end); the file input
// carries data-tool-input="source"; the primary button sits in
// .capability-actions; results render into [data-tool-output]; export links
// read "Export … WAV".

import { useCallback, useEffect, useRef, useState } from "react";

import { decodeAudioFile, encodeWav, peaksFrom } from "@/lib/audio-dsp";
import { loadFfmpeg } from "@/lib/ffmpeg-client";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { ExampleStrip, type ExamplePair } from "./ExampleStrip";
import SampleExample from "./SampleExample";
import {
  PickControl,
  RunButton,
  ToolAlert,
  ToolSection,
  TrackCard,
  WorkingPanel,
  type ToolState,
} from "./bits";

type Track = { key: string; url: string; duration: number; peaks: number[] };

const MAX_BYTES = 160 * 1024 * 1024;

function fmtDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

/** Centre-channel cancellation on plain channels: side + a mono share vs centre. */
function separate(channels: Float32Array[]): { inst: Float32Array[]; voc: Float32Array[] } {
  const left = channels[0];
  const right = channels[1] ?? channels[0];
  const n = left.length;
  const instL = new Float32Array(n);
  const instR = new Float32Array(n);
  const vocL = new Float32Array(n);
  const vocR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mid = (left[i] + right[i]) / 2;
    const side = (left[i] - right[i]) / 2;
    // The backing keeps the side signal plus a share of the summed energy, so
    // the largely mono low end does not collapse; the vocals are the centre.
    instL[i] = side + mid * 0.35;
    instR[i] = -side + mid * 0.35;
    vocL[i] = mid;
    vocR[i] = mid;
  }
  return { inst: [instL, instR], voc: [vocL, vocR] };
}

function DropIcon() {
  return (
    <svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 19V6" />
      <path d="M9.5 11.5 15 6l5.5 5.5" />
      <path d="M4 19.5v3A2.5 2.5 0 0 0 6.5 25h17a2.5 2.5 0 0 0 2.5-2.5v-3" />
    </svg>
  );
}

function SplitterTool({
  t,
  mode,
  example,
}: {
  t: UiStrings;
  mode: "remover" | "karaoke";
  example?: ExamplePair;
}) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ name: string; duration: string; rate: string } | null>(null);
  const [mono, setMono] = useState(false);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const [mp3, setMp3] = useState<Record<string, { url?: string; busy?: boolean }>>({});

  const makeMp3 = useCallback(async (key: string, wavName: string) => {
    if (state === "working") return;
    setMp3((m) => ({ ...m, [key]: { busy: true } }));
    try {
      const track = tracks.find((tr) => tr.key === key);
      if (!track?.url) throw new Error("no-track");
      const ffmpeg = await loadFfmpeg();
      await ffmpeg.writeFile("in.wav", new Uint8Array(await (await fetch(track.url)).arrayBuffer()));
      await ffmpeg.exec(["-i", "in.wav", "-codec:a", "libmp3lame", "-b:a", "192k", "-y", "out.mp3"]);
      const data = await ffmpeg.readFile("out.mp3");
      const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
      const url = URL.createObjectURL(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/mpeg" }),
      );
      await ffmpeg.deleteFile("in.wav").catch(() => {});
      await ffmpeg.deleteFile("out.mp3").catch(() => {});
      const name = `${wavName.replace(/\.wav$/i, "")}.mp3`;
      setMp3((m) => ({ ...m, [key]: { url } }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setMp3((m) => ({ ...m, [key]: {} }));
      setError(t.errorMp3);
    }
  }, [state, tracks, t.errorMp3]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const runId = useRef(0);

  const takeFile = useCallback(
    async (chosen: File) => {
      if (chosen.size > MAX_BYTES) {
        setError(formatMessage(t.errorTooLarge, { limit: "160 MB" }));
        setState("error");
        return;
      }
      runId.current += 1;
      setError("");
      setTracks([]);
      setFile(chosen);
      setMono(false);
      setInfo({ name: chosen.name, duration: "…", rate: "" });
      setState("ready");
      try {
        const decoded = await decodeAudioFile(chosen);
        setInfo({
          name: chosen.name,
          duration: fmtDuration(decoded.duration),
          rate: `${Math.round(decoded.sampleRate / 1000)} kHz`,
        });
        setMono(decoded.numberOfChannels < 2);
      } catch {
        setInfo({ name: chosen.name, duration: "", rate: "" });
      }
    },
    [t],
  );

  const run = useCallback(async () => {
    if (!file) {
      inputRef.current?.focus();
      return;
    }
    if (state === "working") return;
    const id = ++runId.current;
    setError("");
    setTracks([]);
    setState("working");
    setStage(t.stageReading);
    setProgress(6);
    try {
      const decoded = await decodeAudioFile(file);
      if (id !== runId.current) return;
      setInfo({
        name: file.name,
        duration: fmtDuration(decoded.duration),
        rate: `${Math.round(decoded.sampleRate / 1000)} kHz`,
      });
      setMono(decoded.numberOfChannels < 2);
      const channels = channelsOf(decoded);
      setStage(mode === "remover" ? t.stageCancelling : t.karaokeWorking);
      setProgress(22);
      await new Promise((r) => setTimeout(r, 30));
      const { inst, voc } = separate(channels);
      setProgress(55);
      if (id !== runId.current) return;
      setStage(t.stageWriting);
      const defs =
        mode === "remover"
          ? [
              { key: "inst", chans: inst, name: "instrumental.wav" },
              { key: "voc", chans: voc, name: "vocals.wav" },
            ]
          : [
              { key: "karaoke", chans: inst, name: "karaoke.wav" },
              { key: "voc", chans: voc, name: "vocals.wav" },
            ];
      const out: Track[] = [];
      let p = 55;
      for (const def of defs) {
        if (id !== runId.current) return;
        const blob = encodeWav(def.chans, decoded.sampleRate);
        p += 18;
        setProgress(p);
        out.push({
          key: def.key,
          url: URL.createObjectURL(blob),
          duration: decoded.duration,
          peaks: peaksFrom(def.chans, 56),
        });
      }
      if (id !== runId.current) return;
      setProgress(100);
      setTracks(out);
      setState("done");
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    } catch {
      if (id === runId.current) {
        setError(t.errorDecode);
        setState("error");
      }
    }
  }, [file, state, t, mode]);

  const reset = useCallback(() => {
    runId.current += 1;
    audioRefs.current.forEach((a) => {
      a.pause();
      a.removeAttribute("src");
    });
    audioRefs.current.clear();
    tracks.forEach((tr) => URL.revokeObjectURL(tr.url));
    setTracks([]);
    setPlaying(null);
    setFile(null);
    setInfo(null);
    setMono(false);
    setError("");
    setProgress(0);
    setState("idle");
    inputRef.current?.focus();
  }, [tracks]);

  const toggle = useCallback((key: string) => {
    // TrackCard owns play/pause on the same element. A second call to play()
    // here restarts the track before pause can stick.
    audioRefs.current.forEach((a, k) => {
      if (k !== key && !a.paused) a.pause();
    });
  }, []);

  const setVolume = useCallback((key: string, v: number) => {
    setVolumes((prev) => ({ ...prev, [key]: v }));
  }, []);

  useEffect(() => {
    audioRefs.current.forEach((a, k) => {
      a.volume = volumes[k] ?? 0.9;
    });
  }, [volumes, tracks]);

  // Paste an audio file straight into the remover (P46: paste, drag, or pick).
  useEffect(() => {
    if (mode !== "remover") return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("audio/"));
      if (item) void takeFile(item);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile, mode]);

  const copy =
    mode === "remover"
      ? {
          id: "vocal-remover",
          title: t.vocalRemover,
          hint: "",
          action: t.separate,
          notReady: t.separateNotReady,
          working: t.separateWorking,
          restart: t.startOver,
        }
      : {
          id: "karaoke-maker",
          title: t.karaokeTool,
          hint: t.karaokeHint,
          action: t.actionKaraoke,
          notReady: t.actionKaraokeNotReady,
          working: t.karaokeWorking,
          restart: t.startOverKaraoke,
        };

  const vocCopy = {
    label: t.vocals,
    play: t.playVocals,
    pause: t.pauseVocals,
    vol: t.volumeVocals,
    download: t.exportVocalsWav,
    file: "vocals.wav",
    tone: "voc" as const,
  };
  const trackCopy: Record<
    string,
    { label: string; play: string; pause: string; vol: string; download: string; file: string; tone: "inst" | "voc" | "karaoke" }
  > =
    mode === "remover"
      ? {
          inst: {
            label: t.instrumental,
            play: t.playInstrumental,
            pause: t.pauseInstrumental,
            vol: t.volumeInstrumental,
            download: t.exportInstrumentalWav,
            file: "instrumental.wav",
            tone: "inst",
          },
          voc: vocCopy,
        }
      : {
          karaoke: {
            label: t.karaokeTrack,
            play: t.playKaraoke,
            pause: t.pauseKaraoke,
            vol: t.volumeKaraoke,
            download: t.exportKaraokeWav,
            file: "karaoke.wav",
            tone: "karaoke",
          },
          voc: vocCopy,
        };

  return (
    <>
      <ToolSection id={copy.id} state={state} label={copy.title}>
        <div className="ss-tool-head">
          <h3 className="ss-tool-title">{copy.title}</h3>
          {copy.hint ? <p className="ss-tool-hint">{copy.hint}</p> : null}
        </div>
        <ToolAlert message={error} />
        <div
          className="ss-drop"
          data-over={over || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const chosen = e.dataTransfer.files?.[0];
            if (chosen) void takeFile(chosen);
          }}
        >
          {state === "idle" ? (
            <div className="ss-drop-inner">
              <span className="ss-drop-icon">
                <DropIcon />
              </span>
              <PickControl t={t} idle inputId="source" inputRef={inputRef} onPick={(f) => void takeFile(f)} />
              <p className="ss-drop-hint">{t.dropHint}</p>
            </div>
          ) : (
            <div className="ss-fileline">
              <span className="ss-filename">{file?.name}</span>
              {info?.duration ? (
                <span className="ss-filemeta">
                  {info.duration}
                  {info.rate ? ` · ${info.rate}` : ""}
                </span>
              ) : null}
              {mono ? <span className="ss-filemono">{t.monoWarning}</span> : null}
              <PickControl t={t} idle={false} inputId="source" inputRef={inputRef} onPick={(f) => void takeFile(f)} />
            </div>
          )}
        </div>
        <RunButton
          label={copy.action}
          notReady={copy.notReady}
          working={copy.working}
          ready={!!file && state !== "working"}
          busy={state === "working"}
          onRun={() => void run()}
        />
        <SampleExample t={t} onLoad={(f) => void takeFile(f)} />
        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <div ref={outputRef} data-tool-output>
          {tracks.map((track) => {
            const tc = trackCopy[track.key];
            return (
              <TrackCard
                key={track.key}
                t={t}
                tone={tc.tone}
                label={tc.label}
                duration={fmtDuration(track.duration)}
                playing={playing === track.key}
                onToggle={() => toggle(track.key)}
                playLabel={tc.play}
                pauseLabel={tc.pause}
                peaks={track.peaks}
                volumeLabel={tc.vol}
                volume={volumes[track.key] ?? 0.9}
                onVolume={(v) => setVolume(track.key, v)}
                downloadHref={track.url}
                downloadName={tc.file}
                downloadLabel={tc.download}
                mp3Label={t.exportTrackMp3}
                mp3Name={tc.file.replace(/\.wav$/, ".mp3")}
                mp3Href={mp3[track.key]?.url}
                mp3Make={() => void makeMp3(track.key, tc.file)}
                mp3Busy={mp3[track.key]?.busy}
                volId={`vol-${copy.id}-${track.key}`}
                audioRef={(el) => {
                  if (el) audioRefs.current.set(track.key, el);
                  else audioRefs.current.delete(track.key);
                }}
                audioSrc={track.url}
                onAudioEnd={() => setPlaying(null)}
                onPlayingChange={(on) => setPlaying(on ? track.key : (cur) => (cur === track.key ? null : cur))}
              />
            );
          })}
        </div>
        {state === "done" ? (
          <div className="tool-after">
            <button type="button" className="ss-secondary" onClick={reset}>
              {copy.restart}
            </button>
          </div>
        ) : null}
      </ToolSection>
      {example ? <ExampleStrip t={t} example={example} onUse={(f) => void takeFile(f)} /> : null}
    </>
  );
}

export default function VocalRemoverTool({ t, example }: { t: UiStrings; example?: ExamplePair }) {
  return <SplitterTool t={t} mode="remover" example={example} />;
}

export function KaraokeMakerTool({ t }: { t: UiStrings }) {
  return <SplitterTool t={t} mode="karaoke" />;
}
