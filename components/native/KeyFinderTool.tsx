"use client";

// The song key finder: decodes the song, reads a chromagram over the whole
// track, correlates it against the Krumhansl–Schmuckler profiles, and shows
// the key with its Camelot code ("C major · 8B"), the note balance it was
// read from, and the neighbouring codes that mix smoothly. No download —
// the answer is the readout and the figure.

import { useCallback, useRef, useState } from "react";

import { decodeAudioFile, detectKey, type KeyResult } from "@/lib/audio-dsp";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { BigReadout, PickControl, RunButton, ToolAlert, ToolSection, WorkingPanel, type ToolState } from "./bits";

const NOTE_LETTERS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

const MAX_BYTES = 160 * 1024 * 1024;

function fmtDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** The three Camelot codes that mix smoothly into `camelot`. */
function neighbours(camelot: string): { soft: string; energy: string; mood: string } {
  const num = parseInt(camelot, 10);
  const letter = camelot.slice(-1);
  const wrap = (x: number) => (x < 1 ? 12 : x > 12 ? 1 : x);
  return {
    soft: `${wrap(num - 1)}${letter}`,
    energy: `${wrap(num + 1)}${letter}`,
    mood: `${num}${letter === "B" ? "A" : "B"}`,
  };
}

/** The twelve note energies the key was read from, drawn from real data. */
function ChromaBars({ chroma, label }: { chroma: number[]; label: string }) {
  const max = Math.max(...chroma, 1e-6);
  return (
    <div className="tool-chroma" role="img" aria-label={label}>
      {NOTE_LETTERS.map((note, i) => (
        <span key={note} className="tool-chroma-col">
          <span className="tool-chroma-bar" style={{ height: `${Math.max(4, Math.round((chroma[i] / max) * 100))}%` }} />
          <span className="tool-chroma-note">{note}</span>
        </span>
      ))}
    </div>
  );
}

export default function KeyFinderTool({ t }: { t: UiStrings }) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ name: string; duration: string; rate: string } | null>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<KeyResult | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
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
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
      setStage(t.stageReadingKey);
      setProgress(14);
      const key = await detectKey(channels, decoded.sampleRate, (p) => setProgress(Math.min(96, 14 + p * 0.82)));
      if (id !== runId.current) return;
      setProgress(100);
      setResult(key);
      setState("done");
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

  const tip = result ? neighbours(result.camelot) : null;

  return (
    <ToolSection id="song-key-finder" state={state} label={t.keyTool}>
      <div className="ss-tool-head">
        <h3 className="ss-tool-title">{t.keyTool}</h3>
        <p className="ss-tool-hint">{t.keyHint}</p>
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
        label={t.actionDetectKey}
        notReady={t.actionDetectKeyNotReady}
        working={t.stageReadingKey}
        ready={!!file && state !== "working"}
        busy={state === "working"}
        onRun={() => void run()}
      />
      {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
      <div data-tool-output>
        {result ? (
          <>
            <BigReadout value={formatMessage(t.keyReadout, { key: result.label, camelot: result.camelot })} testPrefix="key" />
            <p className="tool-metline">
              <span className="tool-metlabel">{t.keyConfidence}</span> {Math.round(result.confidence * 100)}%
            </p>
            <p className="tool-figcaption">{t.keyChroma}</p>
            <ChromaBars chroma={result.chroma} label={t.keyChroma} />
            {tip ? (
              <p className="tool-metline">{formatMessage(t.keyMixTip, { soft: tip.soft, energy: tip.energy, mood: tip.mood })}</p>
            ) : null}
            <div className="tool-after">
              <button type="button" className="ss-secondary" onClick={reset}>
                {t.startOverKey}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </ToolSection>
  );
}
