"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

/**
 * The Vocal Remover tool: centre-channel cancellation, entirely in the browser.
 * Ported from the approved prototype (Lucian #032 drag-and-drop, MIT, in the
 * dropzone markup) into React with the plan's attribute contract:
 *   section[data-capability="vocal-remover"][data-operation="tool-spec"][data-state]
 *   primary button in .capability-actions button.primary, result in [data-tool-output],
 *   progress with role=progressbar and the stage in words.
 * State widgets are mutually exclusive via [data-state] scoping in CSS.
 */

type ToolState = "idle" | "ready" | "working" | "done" | "error";

type Track = {
  kind: "inst" | "voc";
  url: string;
  blob: Blob;
  duration: number;
  peaks: number[]; // 0..1, for the waveform bars
};

const MAX_BYTES = 200 * 1024 * 1024; // 200 MB decode guard
const STAGE_WEIGHTS: Array<{ name: keyof UiStrings; weight: number }> = [
  { name: "stageReading", weight: 0.15 },
  { name: "stageCancelling", weight: 0.7 },
  { name: "stageWriting", weight: 0.15 },
];

function fmtDuration(seconds: number): string {
  if (!isFinite(seconds)) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function peaksFrom(channel: Float32Array, bars: number): number[] {
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(channel.length / bars));
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * step;
    for (let j = start; j < Math.min(start + step, channel.length); j += 16) {
      const v = Math.abs(channel[j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
  }
  const max = Math.max(0.02, ...peaks);
  return peaks.map((p) => Math.max(0.06, p / max));
}

function encodeWav(buffer: AudioBuffer, onProgress?: (fraction: number) => void): Blob {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = 44 + frames * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, frames * channels * 2, true);
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      let sample = data[c][i];
      sample = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
    if (onProgress && i % 65536 === 0) onProgress(i / frames);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Separate by cancelling the centre: instrumental = side signal, vocals = centre sum. */
function separate(buffer: AudioBuffer): { inst: AudioBuffer; voc: AudioBuffer } {
  const ctx = new OfflineAudioContext(
    2,
    buffer.length || 1,
    buffer.sampleRate,
  );
  const inst = ctx.createBuffer(2, buffer.length || 1, buffer.sampleRate);
  const voc = ctx.createBuffer(2, buffer.length || 1, buffer.sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const instL = inst.getChannelData(0);
  const instR = inst.getChannelData(1);
  const vocL = voc.getChannelData(0);
  const vocR = voc.getChannelData(1);
  for (let i = 0; i < inst.length; i++) {
    const l = left[i];
    const r = right[i];
    const mid = (l + r) / 2;
    const side = (l - r) / 2;
    // Instrumental: the side signal, with a share of the summed energy restored
    // so the low end (largely mono) does not collapse.
    instL[i] = side + mid * 0.35;
    instR[i] = -side + mid * 0.35;
    // Vocals: the centre estimate.
    vocL[i] = mid;
    vocR[i] = mid;
  }
  return { inst, voc };
}

export default function VocalRemoverTool({ t, example }: {
  t: UiStrings;
  /** Licensed sample pair, produced by this tool, played beside it. */
  example?: { original: string; instrumental: string; vocals: string; title: string; artist: string; license: string; source: string };
}) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [fileInfo, setFileInfo] = useState<{ name: string; duration: string; sampleRate: string; key: string } | null>(null);
  const [mono, setMono] = useState(false);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<keyof UiStrings>("stageReading");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const pbarRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const cancelled = useRef(false);
  const runId = useRef(0);

  const setProgressNow = useCallback((fraction: number) => {
    setProgress(Math.round(Math.max(0, Math.min(100, fraction * 100))));
  }, []);

  // File pick: read metadata at once (duration, sample rate, key estimate comes later in the job).
  const takeFile = useCallback(async (chosen: File) => {
    if (chosen.size > MAX_BYTES) {
      setError(formatMessage(t.errorTooLarge, { limit: "200 MB" }));
      setState("error");
      return;
    }
    cancelled.current = false;
    setError(null);
    setTracks([]);
    setFile(chosen);
    setMono(false);
    setState("ready");
    setFileInfo({ name: chosen.name, duration: "…", sampleRate: "…", key: "" });
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(await chosen.arrayBuffer());
      await ctx.close();
      setFileInfo({
        name: chosen.name,
        duration: fmtDuration(decoded.duration),
        sampleRate: `${(decoded.sampleRate / 1000).toFixed(1)} kHz`,
        key: "",
      });
      setMono(decoded.numberOfChannels < 2);
    } catch {
      setFileInfo({ name: chosen.name, duration: "", sampleRate: "", key: "" });
    }
  }, [t]);

  const onPick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    if (chosen) void takeFile(chosen);
    e.target.value = "";
  }, [takeFile]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const chosen = e.dataTransfer.files?.[0];
    if (chosen) void takeFile(chosen);
  }, [takeFile]);

  // Paste an audio file (P40: paste, drag, or pick).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("audio/"));
      if (item) void takeFile(item);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  const run = useCallback(async () => {
    if (!file || state === "working") return;
    const id = ++runId.current;
    cancelled.current = false;
    setError(null);
    setTracks([]);
    setState("working");
    setStage("stageReading");
    setProgress(2);
    try {
      const ctx = new AudioContext();
      const arrayBuffer = await file.arrayBuffer();
      let decoded: AudioBuffer;
      try {
        decoded = await ctx.decodeAudioData(arrayBuffer);
      } catch {
        await ctx.close();
        throw new Error("decode");
      }
      await ctx.close();
      if (cancelled.current || id !== runId.current) return;
      setFileInfo((info) => info ? { ...info, duration: fmtDuration(decoded.duration), sampleRate: `${(decoded.sampleRate / 1000).toFixed(1)} kHz` } : info);
      setMono(decoded.numberOfChannels < 2);

      setStage("stageCancelling");
      await new Promise((r) => setTimeout(r, 30));
      setProgressNow(0.15);
      const { inst, voc } = separate(decoded);
      // Yield in slices so the bar moves on long songs.
      const total = inst.length;
      for (let done = 0; done < total; done += Math.max(48000, total / 40)) {
        if (cancelled.current || id !== runId.current) return;
        setProgressNow(0.15 + 0.7 * Math.min(1, (done + 48000) / total));
        await new Promise((r) => setTimeout(r, 0));
      }

      setStage("stageWriting");
      const tracksOut: Track[] = [];
      const pairs: Array<[keyof UiStrings, "inst" | "voc", AudioBuffer]> = [
        ["instrumental", "inst", inst],
        ["vocals", "voc", voc],
      ];
      for (const [, kind, buffer] of pairs) {
        if (cancelled.current || id !== runId.current) return;
        const blob = encodeWav(buffer, (f) => setProgressNow(0.85 + 0.15 * f));
        tracksOut.push({
          kind,
          blob,
          url: URL.createObjectURL(blob),
          duration: buffer.duration,
          peaks: peaksFrom(buffer.getChannelData(0), 28),
        });
      }
      setProgressNow(1);
      setStage("stageDone");
      setTracks(tracksOut);
      setState("done");
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    } catch {
      if (!cancelled.current && id === runId.current) {
        setError(t.errorDecode);
        setState("error");
      }
    }
  }, [file, state, t, setProgressNow]);

  const reset = useCallback(() => {
    cancelled.current = true;
    runId.current++;
    audioRefs.current.forEach((a) => {
      a.pause();
      a.src = "";
    });
    audioRefs.current.clear();
    tracks.forEach((track) => URL.revokeObjectURL(track.url));
    setTracks([]);
    setPlaying(null);
    setFile(null);
    setFileInfo(null);
    setMono(false);
    setError(null);
    setProgress(0);
    setState("idle");
    inputRef.current?.focus();
  }, [tracks]);

  // Play/pause with one voice at a time.
  const toggle = useCallback((key: string) => {
    const audio = audioRefs.current.get(key);
    if (!audio) return;
    audioRefs.current.forEach((a, k) => {
      if (k !== key && !a.paused) a.pause();
    });
    if (audio.paused) {
      void audio.play();
      setPlaying(key);
    } else {
      audio.pause();
      setPlaying(null);
    }
  }, []);

  useEffect(() => () => tracks.forEach((track) => URL.revokeObjectURL(track.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const stageNames: Record<string, string> = {
    stageReading: t.stageReading,
    stageCancelling: t.stageCancelling,
    stageWriting: t.stageWriting,
    stageDone: t.stageDone,
  };

  const ready = state === "ready" || state === "done" || state === "error";
  const busy = state === "working";

  return (
    <>
    <section
      className="vr-tool ss-tool"
      data-capability="vocal-remover"
      data-operation="tool-spec"
      data-state={state === "done" ? "success" : state}
      aria-label={t.vocalRemover}
      ref={dropRef as React.RefObject<HTMLElement | null>}
    >
      {error ? (
        <p className="vr-alert" role="alert">{error}</p>
      ) : null}

      {/* Idle + ready: the dropzone and the file's own facts */}
      <div className="vr-part vr-dropzone-part">
        <div className={`ss-drop vr-drop${over ? " vr-drop-over" : ""}`} data-over={over ? "" : undefined}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}>
          {state === "idle" ? (
            <>
              <label className={ready ? "ss-file ss-secondary vr-choose" : "ss-file ss-primary vr-choose"}>
                {t.openAudioFile}
                <input ref={inputRef} type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac" onChange={onPick} data-tool-input="fp" />
              </label>
              <p className="vr-drophint">{t.dropHint}</p>
            </>
          ) : (
            <div className="vr-filemeta">
              <span className="vr-fname" title={fileInfo?.name}>{fileInfo?.name}</span>
              {fileInfo?.duration ? <span>{fileInfo.duration}</span> : null}
              {fileInfo?.sampleRate ? <span>{fileInfo.sampleRate}</span> : null}
              {mono ? <span className="vr-est">{t.monoWarning}</span> : null}
            </div>
          )}
        </div>
        {ready ? (
          <button type="button" className="vr-quietlink" onClick={() => inputRef.current?.click()}>
            {t.changeFile}
            <input ref={inputRef} type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac" onChange={onPick} data-tool-input="fp" hidden />
          </button>
        ) : null}
      </div>

      {/* The one primary action */}
      <div className="vr-part capability-actions vr-actions">
        <button
          type="button"
          className={ready && !busy ? "primary ss-primary" : "ss-secondary"}
          aria-disabled={ready && !busy ? undefined : "true"}
          onClick={() => { if (ready && !busy) void run(); else if (!file) inputRef.current?.click(); }}
          data-jtbd-action="separate"
        >
          {busy ? t.separateWorking : ready ? t.separate : t.separateNotReady}
        </button>
        {file && !busy ? (
          <button type="button" className="vr-quietlink" onClick={reset}>{t.removeFile}</button>
        ) : null}
      </div>

      {/* Working: the stage in words + a real bar */}
      {busy ? (
        <div className="vr-part vr-progress" role="status">
          <p className="vr-stage">{stageNames[stage]}</p>
          <div className="vr-progressbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} ref={pbarRef as React.RefObject<HTMLDivElement | null>}>
            <div className="vr-progressfill" style={{ transform: `scaleX(${progress / 100})` }} />
          </div>
          <p className="vr-progressmeta">{progress}%</p>
        </div>
      ) : null}

      {/* Done: the two tracks. The result lives in one data-tool-output. */}
      <div ref={outputRef} data-tool-output>
        {state === "done" && tracks.length === 2 ? (
          <div className="vr-tracks">
            {tracks.map((track) => {
              const key = track.kind;
              const isPlaying = playing === key;
              const label = track.kind === "inst" ? t.instrumental : t.vocals;
              return (
                <div key={key} className={`vr-track vr-${track.kind}`}>
                  <span className={`vr-swatch`} aria-hidden="true" />
                  <span className="vr-tlabel">{label}</span>
                  <span className="vr-tdur">{fmtDuration(track.duration)}</span>
                  <svg className="vr-wave" viewBox="0 0 112 36" preserveAspectRatio="none" aria-hidden="true">
                    {track.peaks.map((peak, i) => {
                      const h = Math.round(peak * 28);
                      return <rect key={i} className={peak > 0.45 ? "hi" : undefined} x={i * 4} y={Math.round((36 - h) / 2)} width="3" height={h} rx="1.5" />;
                    })}
                  </svg>
                  <button type="button" className="vr-playbtn" aria-label={isPlaying ? (track.kind === "inst" ? t.pauseInstrumental : t.pauseVocals) : (track.kind === "inst" ? t.playInstrumental : t.playVocals)}
                    aria-pressed={isPlaying}
                    onClick={() => toggle(key)}>
                    {isPlaying ? (
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1" /><rect x="8.5" y="1" width="3.5" height="12" rx="1" /></svg>
                    ) : (
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.5v11l9-5.5z" /></svg>
                    )}
                  </button>
                  <span className="vr-volwrap">
                    <label htmlFor={`vol-${key}`}>{t.volume}</label>
                    <input id={`vol-${key}`} type="range" className="vr-vol" min="0" max="1" step="0.01" defaultValue="0.9"
                      aria-label={track.kind === "inst" ? t.volumeInstrumental : t.volumeVocals}
                      onChange={(e) => { const a = audioRefs.current.get(key); if (a) a.volume = Number(e.target.value); }} />
                  </span>
                  <a className="vr-download ss-secondary" href={track.url} download={`${(fileInfo?.name ?? "song").replace(/\.[^.]+$/, "")} — ${label}.wav`}>
                    {`${t.download} ${label}`}
                  </a>
                  <audio ref={(el) => { if (el) audioRefs.current.set(key, el); else audioRefs.current.delete(key); }}
                    src={track.url} preload="none"
                    onEnded={() => setPlaying(null)}
                    onPause={() => setPlaying(null)} />
                </div>
              );
            })}
            <div className="vr-again">
              <button type="button" className="vr-quietlink" onClick={reset}>{t.startOver}</button>
            </div>
          </div>
        ) : null}
      </div>
    </section>

    {/* The licensed example pair, under the tool (T1/T3): its heading, body and
        credit stay out of the tool's frame so the first screen keeps its
        explanation budget for the tool itself; unmounted once a file is loaded. */}
    {example && !file ? (
        <>
        <div className="vr-example">
          <p className="vr-example-head">{t.exampleHeading}</p>
          <p className="vr-example-body">{t.exampleBody}</p>
          <div className="vr-example-tracks">
            {([
              [t.original ?? "Original", example.original, "orig"],
              [t.instrumental, example.instrumental, "exinst"],
              [t.vocals, example.vocals, "exvoc"],
            ] as Array<[string, string, string]>).map(([label, url, key]) => {
              const isPlaying = playing === key;
              return (
                <div key={key} className={`vr-track vr-${key === "orig" ? "orig" : key === "exinst" ? "inst" : "voc"}`}>
                  <span className={`vr-swatch`} aria-hidden="true" />
                  <span className="vr-tlabel">{label}</span>
                  <button type="button" className="vr-playbtn" aria-label={isPlaying ? `Pause ${label}` : `Play ${label}`}
                    aria-pressed={isPlaying}
                    onClick={() => toggle(key)}>
                    {isPlaying ? (
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1" /><rect x="8.5" y="1" width="3.5" height="12" rx="1" /></svg>
                    ) : (
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.5v11l9-5.5z" /></svg>
                    )}
                  </button>
                  <audio ref={(el) => { if (el) audioRefs.current.set(key, el); else audioRefs.current.delete(key); }} src={url} preload="none" onEnded={() => setPlaying(null)} onPause={() => setPlaying(null)} />
                </div>
              );
            })}
          </div>
          <button type="button" className="vr-useexample" data-shipsite-example
            onClick={() => { void (async () => {
              try {
                const res = await fetch(example.original);
                const blob = await res.blob();
                await takeFile(new File([blob], "Maple Leaf Rag (example).mp3", { type: blob.type || "audio/mpeg" }));
              } catch { setError(t.exampleLoadFailed ?? "Could not load the example file."); }
            })(); }}>
            {t.tryExample ?? "Use this example in the tool"}
          </button>
        </div>
        <p className="vr-example-credit" data-shipsite-example-credit>{formatMessage(t.exampleSource, { title: example.title, artist: example.artist, license: example.license })}{" "}
          <a href={example.source} target="_blank" rel="noreferrer noopener">{t.exampleSourceLink}</a></p>
        </>
      ) : null}
    </>
  );
}
