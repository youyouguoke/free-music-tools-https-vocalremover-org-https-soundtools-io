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
  source: { value: "source", ext: "", label: "Same as source", args: [] },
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

export default function FfmpegTool({ t, mode }: { t: UiStrings; mode: FfmpegMode }) {
  const multi = mode === "join";
  const accept = mode === "extract" ? VIDEO_ACCEPT : AUDIO_ACCEPT;
  const input = useRef<HTMLInputElement | null>(null);
  const input2 = useRef<HTMLInputElement | null>(null);
  const [state, setState] = useState<ToolState>("idle");
  const [dragOver, setDragOver] = useState(false);
  const [items, setItems] = useState<Array<{ file: File; url: string; duration: number }>>([]);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  // Settings
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [fadeInSec, setFadeIn] = useState(0);
  const [fadeOutSec, setFadeOut] = useState(0);
  const [semitones, setSemitones] = useState(2);
  const [tempo, setTempo] = useState(1.25);
  const [format, setFormat] = useState("mp3");
  const [bitrate, setBitrate] = useState("192k");
  const [strength, setStrength] = useState(50);
  // The pitch/speed page shares one engine: the mode select (tool spec input
  // "mode") decides whether the semitones or the tempo control drives it.
  const [modeSelect, setModeSelect] = useState<FfmpegMode>(mode === "speed" ? "speed" : "pitch");

  const duration = items[0]?.duration ?? 0;
  const effMode: FfmpegMode = mode === "pitch" || mode === "speed" ? modeSelect : mode;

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
      const list = Array.from(files).filter((f) => f.size > 0 && f.size < 500 * 1024 * 1024);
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
      setEnd(0);
    },
    [multi],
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
        setEnd((e) => (e > 0 ? e : Math.min(el.duration || 0, el.duration || 0)));
      };
    });
    return () => {
      cancelled = true;
    };
  }, [items]);

  // Default cut window: the whole file once its duration is known.
  useEffect(() => {
    if (mode === "cut" && duration > 0 && end === 0) setEnd(duration);
  }, [mode, duration, end]);

  const removeItem = (index: number) => {
    setItems((prev) => {
      URL.revokeObjectURL(prev[index].url);
      const next = prev.filter((_, i) => i !== index);
      if (!next.length) setState("idle");
      return next;
    });
  };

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
    const srcExt = (items[0]?.file.name.split(".").pop() || "mp3").toLowerCase();
    const outExt = format === "source" ? srcExt : FORMATS[format]?.ext ?? "mp3";
    const outName = `out.${outExt}`;
    try {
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
      const fade =
        mode === "cut" && (fadeInSec > 0 || fadeOutSec > 0) && duration > 1;
      const fadeFilter =
        mode === "cut" && fade
          ? [
              fadeInSec > 0 ? `afade=t=in:st=0:d=${fadeInSec.toFixed(2)}` : "",
              fadeOutSec > 0
                ? `afade=t=out:st=${Math.max(0, end - fadeOutSec).toFixed(2)}:d=${fadeOutSec.toFixed(2)}`
                : "",
            ]
              .filter(Boolean)
              .join(",")
          : "";

      if (effMode === "cut") {
        const losslessCopy =
          !fade &&
          (format === "source" ||
            (format === "mp3" && /\.mp3$/i.test(items[0].file.name)));
        if (losslessCopy) {
          args = [...common, "-ss", start.toFixed(2), "-to", end.toFixed(2), "-i", baseNames[0], "-c", "copy", outName];
        } else {
          const fa = fade ? ["-af", fadeFilter] : [];
          args = [
            ...common,
            "-ss",
            start.toFixed(2),
            "-to",
            end.toFixed(2),
            "-i",
            baseNames[0],
            ...(format === "m4r" ? FORMATS.m4r.args : FORMATS[format]?.args ?? FORMATS.mp3.args).map((a) => (a === "BITRATE" ? bitrate : a)),
            ...fa,
            "-vn",
            outName,
          ];
        }
      } else if (effMode === "pitch" || effMode === "speed") {
        const factor = effMode === "pitch" ? Math.pow(2, semitones / 12) : tempo;
        const filter =
          effMode === "pitch"
            ? `asetrate=44100*${factor.toFixed(6)},aresample=44100,atempo=${(1 / factor).toFixed(6)}`
            : `atempo=${factor.toFixed(4)}`;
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
      } else if (effMode === "join") {
        const inputs: string[] = [];
        baseNames.forEach((name) => inputs.push("-i", name));
        const labels = baseNames.map((_, n) => `[${n}:a]`).join("");
        const target = format === "wav" ? FORMATS.wav.args : FORMATS.mp3.args.map((a) => (a === "BITRATE" ? bitrate : a));
        args = [...common, ...inputs, "-filter_complex", `${labels}concat=n=${baseNames.length}:v=0:a=1[out]`, "-map", "[out]", ...target, outName];
      } else if (effMode === "noise") {
        const nf = String(Math.round(-18 - (strength / 100) * 12));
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
      await ffmpeg.exec(args);
      const data = await ffmpeg.readFile(outName);
      const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data.buffer ?? data);
      if (!bytes.length) throw new Error("empty output");
      setStage(t.fgStageWriting);
      const blob = new Blob([bytes as unknown as BlobPart], {
        type: outExt === "wav" ? "audio/wav" : outExt === "mp3" ? "audio/mpeg" : "audio/mp4",
      });
      const stem = items[0].file.name.replace(/\.[^.]+$/, "").replace(/[^\w\-]+/g, "-").slice(0, 40) || "audio";
      const name = `${stem}${mode === "cut" ? "-cut" : mode === "pitch" ? `-${semitones}semitones` : mode === "speed" ? `-${tempo}x` : mode === "join" ? "-merged" : mode === "noise" ? "-clean" : ""}.${outExt}`;
      if (result) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(blob), blob, name });
      setProgress(1);
      setState("done");
      baseNames.forEach((n) => ffmpeg.deleteFile(n).catch(() => undefined));
      ffmpeg.deleteFile(outName).catch(() => undefined);
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : t.errorTitle);
    }
  };

  const formatOptions = useMemo(() => {
    if (mode === "cut") return ["mp3", "wav", "m4r", "source"];
    if (mode === "convert") return ["mp3", "wav", "m4a", "flac", "ogg"];
    if (mode === "extract") return ["mp3", "wav", "m4a"];
    return ["mp3", "wav"];
  }, [mode]);

  const showFormat = mode !== "pitch" ? true : true; // pitch keeps mp3/wav too

  return (
    <div className="ft-root" data-capability={TOOL_IDS[mode]} data-operation="tool-spec" data-state={state}>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multi}
        className="ft-hidden-input"
        data-tool-input="fp"
        aria-label={t.addFiles}
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {multi ? (
        <input
          ref={input2}
          type="file"
          accept={accept}
          className="ft-hidden-input"
          aria-label={t.addAnother}
          data-tool-input="fp2"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      ) : null}
      <div
        className={`ft-dropzone${dragOver ? " ft-dropzone-over" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={t.addFiles}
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
              <li>
                <button type="button" className="ft-add-another" onClick={(e) => { e.stopPropagation(); input2.current?.click(); }}>
                  + {t.addAnother}
                </button>
              </li>
            ) : null}
          </ul>
        )}
      </div>

      <div className="ft-settings" data-visible="yes">
        {mode === "cut" ? (
          <div className="ft-setting ft-setting-wide">
            <div className="ft-slider-row">
              <label htmlFor="ft-cut-start">{t.startCut}</label>
              <input id="ft-cut-start" data-tool-input="start" type="range" min={0} max={Math.max(1, Math.floor(duration || 600))} step={0.5} value={start} onChange={(e) => { const v = Number(e.target.value); setStart(Math.max(0, end > 0 ? Math.min(v, end - 1) : v)); }} />
              <output htmlFor="ft-cut-start">{fmtTime(start)}</output>
            </div>
            <div className="ft-slider-row">
              <label htmlFor="ft-cut-end">{t.endCut}</label>
              <input id="ft-cut-end" data-tool-input="end" type="range" min={1} max={Math.max(1, Math.ceil(duration || 600))} step={0.5} value={end} onChange={(e) => { const v = Number(e.target.value); setEnd(start > 0 ? Math.max(v, start + 1) : Math.max(0, v)); }} />
              <output htmlFor="ft-cut-end">{fmtTime(end)}</output>
            </div>
            <div className="ft-slider-row">
              <label htmlFor="ft-fade-in">{t.fadeIn} (s)</label>
              <input id="ft-fade-in" data-tool-input="fade-in" type="number" min={0} max={10} step={0.5} value={fadeInSec} onChange={(e) => setFadeIn(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div className="ft-slider-row">
              <label htmlFor="ft-fade-out">{t.fadeOut} (s)</label>
              <input id="ft-fade-out" data-tool-input="fade-out" type="number" min={0} max={10} step={0.5} value={fadeOutSec} onChange={(e) => setFadeOut(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            {format === "m4r" ? <p className="ft-note">{t.ringtoneNote}</p> : null}
          </div>
        ) : null}
        {mode === "pitch" || mode === "speed" ? (
          <div className="ft-setting">
            <div className="ft-slider-row">
              <label htmlFor="ft-mode">Mode</label>
              <select id="ft-mode" data-tool-input="mode" value={modeSelect} onChange={(e) => setModeSelect(e.target.value as FfmpegMode)}>
                <option value="pitch">Pitch (semitones)</option>
                <option value="speed">Speed (0.25x–4x)</option>
              </select>
            </div>
            {modeSelect === "pitch" ? (
              <div className="ft-slider-row">
                <label htmlFor="ft-semitones">{t.semitones}</label>
                <input id="ft-semitones" data-tool-input="semitones" type="range" min={-12} max={12} step={1} value={semitones} onChange={(e) => setSemitones(Number(e.target.value))} />
                <output htmlFor="ft-semitones">{semitones > 0 ? `+${semitones}` : semitones}</output>
              </div>
            ) : (
              <div className="ft-slider-row">
                <label htmlFor="ft-tempo">{t.tempo}</label>
                <input id="ft-tempo" data-tool-input="speed" type="range" min={0.25} max={4} step={0.05} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} />
                <output htmlFor="ft-tempo">{tempo.toFixed(2)}×</output>
              </div>
            )}
          </div>
        ) : null}
        {mode === "noise" ? (
          <div className="ft-setting">
            <div className="ft-slider-row">
              <label htmlFor="ft-strength">{t.strength}</label>
              <input id="ft-strength" data-tool-input="strength" type="range" min={0} max={100} step={5} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
              <output htmlFor="ft-strength">{strength}%</output>
            </div>
          </div>
        ) : null}
        {showFormat ? (
          <div className="ft-setting">
            <label htmlFor="ft-format">{t.outputFormat}</label>
            <select id="ft-format" data-tool-input="format" value={format} onChange={(e) => setFormat(e.target.value)}>
              {formatOptions.map((f) => (
                <option key={f} value={f}>{FORMATS[f].label}</option>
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

      <div className="capability-actions">
        <button
          type="button"
          className="primary"
          aria-disabled={!ready || state === "working"}
          aria-busy={state === "working"}
          onClick={() => {
            if (!ready) input.current?.click();
            else run();
          }}
        >
          {state === "working" ? `${actionLabel}` : actionLabel}
        </button>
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
