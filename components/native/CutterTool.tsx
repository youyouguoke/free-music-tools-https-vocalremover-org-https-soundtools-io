"use client";

// The audio cutter — trim any stretch out of a song, with optional fades, and
// export it as WAV, an iPhone ringtone (m4r) or the source format. The job
// runs through the same pinned ffmpeg engine the other tools use. Harness
// contract: data-capability="audio-cutter", the file input carries
// data-tool-input="source", start/end/fades are cstart/cend/cfi/cfo, the
// format select is cfmt, the primary button sits in .capability-actions and
// the result renders into [data-tool-output].

import { useMemo, useRef, useState } from "react";

import { decodeAudioFile, fmtDuration, peaksFrom, pcmFallback } from "@/lib/audio-dsp";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import SampleExample from "./SampleExample";
import { loadFfmpeg } from "@/lib/ffmpeg-client";
import {
  MoreOptions,
  RunButton,
  ToolAlert,
  ToolSection,
  TrackCard,
  WaveStrip,
  WorkingPanel,
  type ToolState,
} from "./bits";

type Fmt = "source" | "wav" | "m4r";

const MAX_BYTES = 160 * 1024 * 1024;

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "wav";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clampPct(v: number, duration: number | null): number {
  if (!duration || duration <= 0) return 0;
  return clamp01(v / duration) * 100;
}

function timeAt(clientX: number, duration: number | null, el: HTMLElement | null): number {
  if (!el || !duration || duration <= 0) return 0;
  const rect = el.getBoundingClientRect();
  return clamp01((clientX - rect.left) / Math.max(1, rect.width)) * duration;
}

export default function CutterTool({
  t,
  embedded = false,
}: {
  t: UiStrings;
  embedded?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState("");
  const [fadeIn, setFadeIn] = useState("0");
  const [fadeOut, setFadeOut] = useState("0");
  const [fmt, setFmt] = useState<Fmt>("wav");
  const [state, setState] = useState<ToolState>("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    url: string;
    name: string;
    duration: number;
    peaks: number[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [sourcePeaks, setSourcePeaks] = useState<number[] | null>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const dragT = useRef<number | null>(null);
  const [volume, setVolume] = useState(0.8);

  const pick = (f: File) => {
    setError("");
    setResult(null);
    if (f.size > MAX_BYTES) {
      setState("error");
      setError(formatMessage(t.fileTooBig, { name: f.name }));
      return;
    }
    setFile(f);
    // Keep start/end the visitor (or a restored preset) already set;
    // only fill the end with the full duration when nothing is set.
    const hadStart = start.trim() !== "";
    const hadEnd = end.trim() !== "";
    if (!hadStart) setStart("0");
    if (hadEnd) {
      setState("ready");
      return;
    }
    // Ready as soon as a file exists: the end defaults to the file's own end
    // (filled in once the length is known), so the run never waits on decode.
    setEnd("");
    setState("ready");
    void decodeAudioFile(f)
      .then((buf) => {
        setDuration(buf.duration);
        setEnd(buf.duration.toFixed(2));
        setSourcePeaks(peaksFrom([buf.getChannelData(0)], 140));
      })
      .catch(() => {
        // Length unknown until ffmpeg runs; the run itself will report.
        setDuration(null);
      });
  };

  const num = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const ready =
    file !== null &&
    state !== "working" &&
    // An empty end means "to the end of the file" and is always runnable.
    (end.trim() === "" || num(end) > num(start));

  const sourceName = useMemo(
    () => (file ? file.name.replace(/\.[^.]+$/, "") : "clip"),
    [file],
  );

  const cut = async () => {
    if (!file || !ready) return;
    setState("working");
    setResult(null);
    setError("");
    setProgress(4);
    try {
      setStage(t.engineLoading);
      setProgress(10);
      const ffmpeg = await loadFfmpeg();
      setStage(t.cutterDecoding);
      setProgress(22);
      const inName = `in.${extOf(file.name)}`;
      await ffmpeg.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
      const s = num(start);
      const e = num(end) || 0;
      const ranged = e > s;
      const fi = num(fadeIn);
      const fo = num(fadeOut);
      const filters: string[] = [];
      if (fi > 0) filters.push(`afade=t=in:st=0:d=${fi}`);
      if (fo > 0) filters.push(`afade=t=out:st=${Math.max(0, e - s - fo)}:d=${fo}`);
      const outName =
        fmt === "wav" ? "out.wav" : fmt === "m4r" ? "out.m4r" : `out.${extOf(file.name)}`;
      const args = ranged ? ["-ss", String(s), "-to", String(e)] : ["-ss", String(s)];
      args.push("-i", inName);
      if (filters.length) args.push("-af", filters.join(","));
      if (fmt === "m4r") args.push("-c:a", "aac", "-b:a", "192k");
      else if (fmt === "source") {
        const ext = extOf(file.name);
        if (ext === "mp3") args.push("-c:a", "libmp3lame", "-b:a", "192k");
        else if (ext === "wav") args.push("-c:a", "pcm_s16le");
        else if (ext === "ogg" || ext === "opus" || ext === "webm")
          args.push("-c:a", "libvorbis", "-q:a", "5");
        else if (ext === "flac") args.push("-c:a", "flac");
        else args.push("-c:a", "aac", "-b:a", "192k");
      } else args.push("-c:a", "pcm_s16le");
      args.push("-y", outName);
      setStage(t.cutterCutting);
      setProgress(45);
      await ffmpeg.exec(args);
      setStage(t.joinerEncoding);
      setProgress(85);
      const data = await ffmpeg.readFile(outName);
      const bytes =
        typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
      const mime =
        fmt === "wav"
          ? "audio/wav"
          : fmt === "m4r"
            ? "audio/mp4"
            : `audio/${extOf(file.name) === "mp3" ? "mpeg" : extOf(file.name)}`;
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime });
      const outExt = fmt === "wav" ? "wav" : fmt === "m4r" ? "m4r" : extOf(file.name);
      const name = `${sourceName}-cut.${outExt}`;
      const url = URL.createObjectURL(blob);
      const buf = await decodeAudioFile(new File([blob], name, { type: mime }));
      setResult({ url, name, duration: buf.duration, peaks: peaksFrom([buf.getChannelData(0)], 112) });
      setProgress(100);
      setState("done");
      await ffmpeg.deleteFile(inName).catch(() => {});
      await ffmpeg.deleteFile(outName).catch(() => {});
    } catch (err) {
      const message = String(err);
      setStage(t.pcmFallback);
      try {
        const blob = await pcmFallback(file, {
          kind: "cut",
          start: Number(start),
          end: num(end) || duration || 0,
          fadeIn: Number(fadeIn),
          fadeOut: Number(fadeOut),
        });
        const name = `${sourceName}-cut.wav`;
        const url = URL.createObjectURL(blob);
        const buf = await decodeAudioFile(new File([blob], name, { type: "audio/wav" }));
        setResult({ url, name, duration: buf.duration, peaks: peaksFrom([buf.getChannelData(0)], 112) });
        setProgress(100);
        setState("done");
        return;
      } catch {
        // fall through to the honest error
      }
      setState("error");
      setError(
        /engine-unavailable|script failed|sha256/.test(message)
          ? t.engineUnavailable
          : formatMessage(t.decodeFailed, { name: file.name }),
      );
    }
  };

  const durText = duration !== null ? fmtDuration(duration) : "";

  const tool = (
    <ToolSection id="audio-cutter" state={state} label={t.cutterTitle}>
      <div className="ss-tool-inner">
        <div className="tool-file-row">
          <label className="ss-file ss-primary pick-strong">
            {file ? t.changeFile : t.openAudioFile}
            <input
              ref={inputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac"
              data-tool-input="source"
              onClick={(e) => {
                e.currentTarget.value = "";
              }}
              onChange={(e) => {
                if (e.target.files?.[0]) pick(e.target.files[0]);
              }}
              className="pick-input"
            />
          </label>
          <p className="tool-file-label">
            {file ? file.name : t.dropHint}
            {durText ? <span className="tool-file-dur">{durText}</span> : null}
          </p>
        </div>

        {sourcePeaks && duration !== null ? (
          <div
            ref={waveRef}
            className="cutter-wave"
            role="application"
            aria-label={t.cutterWave}
            title={t.cutterWave}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              const t0 = timeAt(e.clientX, duration, waveRef.current);
              dragT.current = t0;
              setStart(t0.toFixed(2));
              setEnd(t0.toFixed(2));
            }}
            onPointerMove={(e) => {
              if (dragT.current === null || duration === null) return;
              const t1 = timeAt(e.clientX, duration, waveRef.current);
              setStart(Math.min(dragT.current, t1).toFixed(2));
              setEnd(Math.max(dragT.current, t1).toFixed(2));
            }}
            onPointerUp={() => {
              dragT.current = null;
            }}
          >
            <div
              className="cutter-wave-sel"
              style={{
                left: `${clampPct(num(start), duration)}%`,
                width: `${Math.max(0, clampPct(num(end), duration) - clampPct(num(start), duration))}%`,
              }}
            />
            <WaveStrip peaks={sourcePeaks} />
          </div>
        ) : null}

        <div className="tool-fields">
          <div className="tool-field">
            <label htmlFor="cstart">{t.cutterStart}</label>
            <input
              id="cstart"
              data-tool-input="cstart"
              type="number"
              min="0"
              step="0.1"
              value={start}
              onChange={(ev) => setStart(ev.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="tool-field">
            <label htmlFor="cend">{t.cutterEnd}</label>
            <input
              id="cend"
              data-tool-input="cend"
              type="number"
              min="0"
              step="0.1"
              value={end}
              onChange={(ev) => setEnd(ev.target.value)}
              inputMode="decimal"
              placeholder={duration !== null ? fmtDuration(duration) : ""}
            />
          </div>
        </div>

        <MoreOptions label={t.moreOptions} open={file !== null}>
          <div className="ss-tool-part">
            <div className="tool-fields">
              <div className="tool-field">
                <label htmlFor="cfi">{t.cutterFadeIn}</label>
                <input
                  id="cfi"
                  data-tool-input="cfi"
                  type="number"
                  min="0"
                  step="0.1"
                  value={fadeIn}
                  onChange={(ev) => setFadeIn(ev.target.value)}
                  inputMode="decimal"
                />
              </div>
              <div className="tool-field">
                <label htmlFor="cfo">{t.cutterFadeOut}</label>
                <input
                  id="cfo"
                  data-tool-input="cfo"
                  type="number"
                  min="0"
                  step="0.1"
                  value={fadeOut}
                  onChange={(ev) => setFadeOut(ev.target.value)}
                  inputMode="decimal"
                />
              </div>
              <div className="tool-field">
                <label htmlFor="cfmt">{t.cutterFormat}</label>
                <select
                  id="cfmt"
                  data-tool-input="cfmt"
                  value={fmt}
                  onChange={(ev) => setFmt(ev.target.value as Fmt)}
                >
                  <option value="wav">WAV</option>
                  <option value="m4r">M4R (ringtone)</option>
                  <option value="source">{t.cutterSourceFmt}</option>
                </select>
              </div>
            </div>
          </div>
        </MoreOptions>

        <RunButton
          label={t.cutterRun}
          notReady={
            file === null
              ? t.cutterNotReadyFile
              : num(end) <= num(start)
                ? t.cutterNotReadyRange
                : t.cutterRun
          }
          working={t.working}
          ready={ready}
          busy={state === "working"}
          onRun={() => void cut()}
        />
        <SampleExample t={t} onLoad={pick} />
        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <ToolAlert message={error} />

        {result ? (
          <div data-tool-output>
            <TrackCard
              t={t}
              tone="single"
              label={t.cutterResultLabel}
              duration={fmtDuration(result.duration)}
              playing={playing}
              onToggle={() => {
                const el = audioRef.current;
                if (!el) return;
                if (el.paused) void el.play();
                else el.pause();
              }}
              playLabel={t.play}
              pauseLabel={t.pause}
              peaks={result.peaks}
              volumeLabel={t.volume}
              volume={volume}
              onVolume={(v) => {
                setVolume(clamp01(v));
                if (audioRef.current) audioRef.current.volume = clamp01(v);
              }}
              downloadHref={result.url}
              downloadName={result.name}
              downloadLabel={formatMessage(t.exportAs, { fmt: result.name.split(".").pop()?.toUpperCase() ?? "" })}
              audioSrc={result.url}
              audioRef={(el) => {
                audioRef.current = el;
                if (el) el.volume = volume;
              }}
              onAudioEnd={() => setPlaying(false)}
              volId="cutter-vol"
            />
          </div>
        ) : null}
      </div>
    </ToolSection>
  );

  return embedded ? tool : tool;
}
