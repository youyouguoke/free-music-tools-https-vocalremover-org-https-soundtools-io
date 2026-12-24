"use client";

// The tempo tools — pitch changer and audio speed changer. One engine:
// WSOLA time-stretch on the decoded channels (pitchShift = stretch then
// resample, tempo untouched; changeSpeed = stretch alone, pitch untouched).
// Both run entirely in the visitor's browser. Harness contract: the section
// carries data-capability / data-operation / data-state ("result" at the
// end) and the inner surface div carries data-tool with the tool state
// ("done" at the end); the
// song input carries data-tool-input="song", the number field
// data-tool-input="semitones" / "tempo"; the primary button sits in
// .capability-actions; the result renders into [data-tool-output] and the
// export link reads "Export WAV".

import { useCallback, useEffect, useRef, useState } from "react";

import { changeSpeed, decodeAudioFile, encodeWav, peaksFrom, pitchShift } from "@/lib/audio-dsp";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  PickControl,
  RunButton,
  ToolAlert,
  ToolSection,
  TrackCard,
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

/** "+2" / "-3" / "0", as the readout prints it. */
function signed(n: number): string {
  return (n > 0 ? "+" : "") + String(n);
}

function StretchTool({ t, kind }: { t: UiStrings; kind: "pitch" | "speed" }) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ name: string; duration: string; rate: string } | null>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [semitones, setSemitones] = useState(2);
  const [tempo, setTempo] = useState(100);
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<{ url: string; duration: number; peaks: number[]; readout: string } | null>(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.9);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runId = useRef(0);

  const value = kind === "pitch" ? semitones : tempo;
  const setValue = (v: number) => {
    if (kind === "pitch") setSemitones(Math.max(-12, Math.min(12, Math.round(v))));
    else setTempo(Math.max(25, Math.min(250, Math.round(v))));
  };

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
      setStage(kind === "pitch" ? t.stageShifting : t.stageStretching);
      const onP = (p: number) => setProgress(Math.min(92, 8 + p * 0.84));
      const out =
        kind === "pitch"
          ? await pitchShift(channels, decoded.sampleRate, semitones, onP)
          : await changeSpeed(channels, decoded.sampleRate, tempo, onP);
      if (id !== runId.current) return;
      setStage(t.stageWriting);
      setProgress(94);
      const blob = encodeWav(out.channels, out.sampleRate);
      if (id !== runId.current) return;
      const duration = out.channels[0].length / out.sampleRate;
      const readout =
        kind === "pitch"
          ? formatMessage(t.pitchReadout, { signed: signed(semitones) })
          : formatMessage(t.speedReadout, { tempo: String(tempo) });
      setProgress(100);
      setResult({ url: URL.createObjectURL(blob), duration, peaks: peaksFrom(out.channels, 56), readout });
      setState("done");
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    } catch {
      if (id === runId.current) {
        setError(t.errorDecode);
        setState("error");
      }
    }
  }, [file, state, t, kind, semitones, tempo]);

  const reset = useCallback(() => {
    runId.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPlaying(false);
    setFile(null);
    setInfo(null);
    setError("");
    setProgress(0);
    setState("idle");
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, result]);

  const copy =
    kind === "pitch"
      ? {
          id: "pitch-changer",
          title: t.pitchTool,
          fieldId: "pitch-semitones",
          fieldLabel: t.semitones,
          fieldInput: "psemitones",
          min: -12,
          max: 12,
          step: 1,
          action: t.actionPitch,
          notReady: t.actionPitchNotReady,
          working: t.stageShifting,
          restart: t.startOverPitch,
          doneLine: t.pitchDone,
        }
      : {
          id: "audio-speed-changer",
          title: t.speedTool,
          fieldId: "speed-tempo",
          fieldLabel: t.tempo,
          fieldInput: "pspeed",
          min: 25,
          max: 250,
          step: 5,
          action: t.actionSpeed,
          notReady: t.actionSpeedNotReady,
          working: t.stageStretching,
          restart: t.startOverSpeed,
          doneLine: t.speedDone,
        };

  return (
    <ToolSection id={copy.id} state={state} label={copy.title}>
      <div className="ss-tool-head">
        <h3 className="ss-tool-title">{copy.title}</h3>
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
            <PickControl t={t} idle inputId="pfile" inputRef={inputRef} onPick={(f) => void takeFile(f)} />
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
            <PickControl t={t} idle={false} inputId="pfile" inputRef={inputRef} onPick={(f) => void takeFile(f)} />
          </div>
        )}
      </div>
      <div className="tool-fieldrow">
        <div className="tool-field">
          <label htmlFor={copy.fieldId}>{copy.fieldLabel}</label>
          <input
            id={copy.fieldId}
            type="number"
            data-tool-input={copy.fieldInput}
            inputMode="numeric"
            min={copy.min}
            max={copy.max}
            step={copy.step}
            value={value}
            onChange={(e) => {
              if (e.target.value === "") return;
              const v = Number(e.target.value);
              if (!Number.isNaN(v)) setValue(v);
            }}
          />
        </div>
      </div>
      <RunButton
        label={copy.action}
        notReady={copy.notReady}
        working={copy.working}
        ready={!!file && state !== "working"}
        busy={state === "working"}
        onRun={() => void run()}
      />
      {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
      <div ref={outputRef} data-tool-output>
        {result ? (
          <>
            <p className="tool-readoutline">{result.readout}</p>
            <TrackCard
              t={t}
              tone="single"
              label={t.resultTrack}
              duration={fmtDuration(result.duration)}
              playing={playing}
              onToggle={() => {
                const audio = audioRef.current;
                if (!audio) return;
                if (audio.paused) {
                  void audio.play();
                  setPlaying(true);
                } else {
                  audio.pause();
                  setPlaying(false);
                }
              }}
              playLabel={t.playResult}
              pauseLabel={t.pauseResult}
              peaks={result.peaks}
              volumeLabel={t.volumeResult}
              volume={volume}
              onVolume={setVolume}
              downloadHref={result.url}
              downloadName={kind === "pitch" ? "pitch-shifted.wav" : "speed-changed.wav"}
              downloadLabel={t.exportWav}
              volId={`vol-${copy.id}`}
              audioRef={(el) => {
                audioRef.current = el;
              }}
              audioSrc={result.url}
              onAudioEnd={() => setPlaying(false)}
            />
            <p className="tool-doneline">{copy.doneLine}</p>
          </>
        ) : null}
      </div>
      {state === "done" ? (
        <div className="tool-after">
          <button type="button" className="ss-secondary" onClick={reset}>
            {copy.restart}
          </button>
        </div>
      ) : null}
    </ToolSection>
  );
}

export function PitchChangerTool({ t }: { t: UiStrings }) {
  return <StretchTool t={t} kind="pitch" />;
}

export function SpeedChangerTool({ t }: { t: UiStrings }) {
  return <StretchTool t={t} kind="speed" />;
}
