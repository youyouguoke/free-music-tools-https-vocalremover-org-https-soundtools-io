"use client";

// The BPM finder: decodes the song in the visitor's browser, counts the tempo
// from an onset envelope, and draws the counted beat grid over the track's
// own waveform. The readout reads "120 BPM"; there is no download — the
// answer is the number, the grid and the confidence.

import { useCallback, useRef, useState } from "react";

import { decodeAudioFile, detectBpm, peaksFrom, type BpmResult } from "@/lib/audio-dsp";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  BigReadout,
  PickControl,
  RunButton,
  ToolAlert,
  ToolSection,
  WorkingPanel,
  type ToolState,
} from "./bits";

const MAX_BYTES = 160 * 1024 * 1024;

function fmtDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** The track's own waveform with the counted beats laid over it. */
function BeatWave({
  peaks,
  beats,
  duration,
  label,
}: {
  peaks: number[];
  beats: number[];
  duration: number;
  label: string;
}) {
  const W = 320;
  const H = 56;
  const step = W / peaks.length;
  return (
    <svg
      className="tool-beatwave"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {peaks.map((p, i) => {
        const h = Math.max(2, Math.round(p * (H - 10)));
        return (
          <rect
            key={i}
            className="wavebar"
            x={i * step}
            y={(H - h) / 2}
            width={Math.max(1, step - 1.2)}
            height={h}
            rx="1"
          />
        );
      })}
      {beats
        .filter((b) => b >= 0 && b <= duration)
        .map((b, i) => (
          <line
            key={`beat${i}`}
            className={i % 4 === 0 ? "beatline down" : "beatline"}
            x1={(b / duration) * W}
            x2={(b / duration) * W}
            y1="0"
            y2={H}
          />
        ))}
    </svg>
  );
}

export default function BpmFinderTool({ t }: { t: UiStrings }) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ name: string; duration: string; rate: string } | null>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<{
    bpm: number;
    confidence: number;
    beats: number[];
    duration: number;
    peaks: number[];
  } | null>(null);
  const [error, setError] = useState("");

  const inputRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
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
      setResult(null);
      setFile(chosen);
      setInfo({ name: chosen.name, duration: "…", rate: "" });
      setState("ready");
      try {
        const decoded = await decodeAudioFile(chosen);
        setInfo({
          name: chosen.name,
          duration: fmtDuration(decoded.duration),
          rate: `${Math.round(decoded.sampleRate / 1000)} kHz`,
        });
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
    setResult(null);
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
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
      const peaks = peaksFrom(channels, 96);
      setStage(t.stageListening);
      const found: BpmResult = await detectBpm(channels, decoded.sampleRate, (p) =>
        setProgress(Math.min(94, 10 + p * 0.84)),
      );
      if (id !== runId.current) return;
      setProgress(100);
      setResult({
        bpm: Math.round(found.bpm),
        confidence: found.confidence,
        beats: found.gridSeconds,
        duration: decoded.duration,
        peaks,
      });
      setState("done");
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    } catch {
      if (id === runId.current) {
        setError(t.errorAnalyse);
        setState("error");
      }
    }
  }, [file, state, t]);

  const reset = useCallback(() => {
    runId.current += 1;
    setFile(null);
    setInfo(null);
    setResult(null);
    setError("");
    setProgress(0);
    setState("idle");
    inputRef.current?.focus();
  }, []);

  return (
    <ToolSection id="bpm-finder" state={state} label={t.bpmTool}>
      <div className="ss-tool-head">
        <h3 className="ss-tool-title">{t.bpmTool}</h3>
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
            <PickControl t={t} idle inputRef={inputRef} onPick={(f) => void takeFile(f)} />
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
            <PickControl t={t} idle={false} inputRef={inputRef} onPick={(f) => void takeFile(f)} />
          </div>
        )}
      </div>
      <RunButton
        label={t.actionDetectBpm}
        notReady={t.actionDetectBpmNotReady}
        working={t.stageListening}
        ready={!!file && state !== "working"}
        busy={state === "working"}
        onRun={() => void run()}
      />
      {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
      <div ref={outputRef} data-tool-output>
        {result ? (
          <>
            <BigReadout
              value={formatMessage(t.bpmReadout, { bpm: String(Math.round(result.bpm)) })}
              caption={t.bpmGridCaption}
              testPrefix="bpm"
            />
            <BeatWave
              peaks={result.peaks}
              beats={result.beats}
              duration={result.duration}
              label={t.bpmGrid}
            />
            <p className="tool-metline">
              <span className="tool-metlabel">{t.bpmConfidence}</span>{" "}
              {Math.round(result.confidence * 100)}%
            </p>
          </>
        ) : null}
      </div>
      {state === "done" ? (
        <div className="tool-after">
          <button type="button" className="ss-secondary" onClick={reset}>
            {t.startOverBpm}
          </button>
        </div>
      ) : null}
    </ToolSection>
  );
}
