// Small shared visuals and scaffolding for the home page's tools: the amber
// meter-tick strip (the site's signature mark, drawn cell by cell — never a
// gradient), the result waveform strip drawn from the tool's real peaks, and
// the console pieces every tool on the page shares (section shell, file pick,
// primary action, working panel, result track card).

import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { formatMessage, type UiStrings } from "@/lib/ui-strings";

export type ToolState = "idle" | "ready" | "working" | "done" | "error";

/** The amber tick meter: twelve cells, lit from the left as the job advances. */
export function MeterTicks({ progress, label }: { progress: number; label?: string }) {
  const lit = Math.max(0, Math.min(12, Math.round((progress / 100) * 12)));
  return (
    <div
      className="meter-ticks"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      aria-label={label}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={i < lit ? "lit" : undefined} />
      ))}
    </div>
  );
}

/** A waveform strip drawn from the tool's real peak data. */
export function WaveStrip({ peaks, className }: { peaks?: number[]; className?: string }) {
  const W = 224;
  const H = 36;
  if (!peaks?.length) return null;
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((peak, i) => {
        const h = Math.max(2, Math.round(peak * (H - 6)));
        return (
          <rect
            key={i}
            className={peak > 0.45 ? "hi" : undefined}
            x={i * 4}
            y={Math.round((H - h) / 2)}
            width="3"
            height={h}
            rx="1.5"
          />
        );
      })}
    </svg>
  );
}

/** The tool's console shell: one section per tool, state on the section. */
export function ToolSection({
  id,
  state,
  label,
  children,
}: {
  id: string;
  state: ToolState;
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      className="ss-tool"
      data-capability={id}
      data-operation="tool-spec"
      data-state={state === "done" ? "result" : state}
      aria-label={label}
    >
      {/* Two DOM hooks on one machine. The capability root carries
          data-capability / data-operation and states the platform outcome
          ("result" at the end). The inner surface carries data-tool and the
          tool's own machine state, ending at literal "done" — the value the
          acceptance samples wait for on [data-tool]. display:contents keeps
          this wrapper transparent for layout. */}
      <div className="ss-tool-surface" data-tool={id} data-state={state}>
        {children}
      </div>
    </section>
  );
}

/** A tool's error, always rendered next to the control that caused it. */
export function ToolAlert({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="tool-alert" role="alert">
      {message}
    </p>
  );
}

/** The file picker: one real input, always mounted, labelled as a button. */
export function PickControl({
  t,
  idle,
  inputRef,
  onPick,
  inputId = "song",
}: {
  t: UiStrings;
  idle: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (file: File) => void;
  inputId?: string;
}) {
  return (
    <label className={idle ? "ss-file ss-primary pick-strong" : "ss-file ss-secondary pick-quiet"} role="button">
      {idle ? t.openAudioFile : t.changeFile}
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac"
        data-tool-input={inputId}
        onClick={(e) => {
          // Let the same file be picked again on a later open; never clear in
          // onChange — the input must keep the file the visitor chose.
          e.currentTarget.value = "";
        }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
        }}
        className="pick-input"
      />
    </label>
  );
}

/** The one primary action, in all four states the one-path rule draws. */
export function RunButton({
  label,
  notReady,
  working,
  ready,
  busy,
  onRun,
}: {
  label: string;
  notReady: string;
  working: string;
  ready: boolean;
  busy: boolean;
  onRun: () => void;
}) {
  return (
    <div className="capability-actions tool-run">
      <button
        type="button"
        className="ss-primary primary"
        disabled={!ready || busy}
        onClick={onRun}
      >
        {busy ? working : ready ? label : notReady}
      </button>
    </div>
  );
}

/** The working moment: tick meter, the stage in words, the percentage. */
export function WorkingPanel({ stage, progress }: { stage: string; progress: number }) {
  return (
    <div className="tool-working" role="status">
      <MeterTicks progress={progress} label={stage} />
      <div className="tool-working-line">
        <p className="tool-stage-line" aria-live="polite">
          {stage}
        </p>
        <p className="tool-progressmeta">{Math.round(progress)}%</p>
      </div>
    </div>
  );
}

export function PlayIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
      <path d="M3 1.5v11l9-5.5z" />
    </svg>
  );
}

export function PauseIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
      <rect x="2" y="1" width="3.5" height="12" rx="1" />
      <rect x="8.5" y="1" width="3.5" height="12" rx="1" />
    </svg>
  );
}

/** One result track: label, duration, real waveform, play, volume, export. */
export function TrackCard({
  t,
  tone,
  label,
  duration,
  playing,
  onToggle,
  playLabel,
  pauseLabel,
  peaks,
  volumeLabel,
  volume,
  onVolume,
  downloadHref,
  downloadName,
  downloadLabel,
  mp3Href,
  mp3Name,
  mp3Label,
  mp3Make,
  mp3Busy,
  audioRef,
  audioSrc,
  onAudioEnd,
  onPlayingChange,
  volId,
}: {
  tone: "inst" | "voc" | "karaoke" | "single";
  t: UiStrings;
  label: string;
  duration?: string;
  playing: boolean;
  onToggle: () => void;
  playLabel: string;
  pauseLabel: string;
  peaks?: number[];
  volumeLabel?: string;
  volume?: number;
  onVolume?: (v: number) => void;
  downloadHref?: string;
  downloadName?: string;
  downloadLabel?: string;
  mp3Href?: string;
  mp3Name?: string;
  mp3Label?: string;
  mp3Make?: () => void;
  mp3Busy?: boolean;
  audioRef?: (el: HTMLAudioElement | null) => void;
  audioSrc?: string;
  onAudioEnd?: () => void;
  /** Fired when the element actually starts or stops, so the button matches playback. */
  onPlayingChange?: (playing: boolean) => void;
  volId: string;
}) {
  const elRef = useRef<HTMLAudioElement | null>(null);
  // The button follows the element, not the parent flag. A second press must
  // pause even when the parent still thinks playback has not started.
  const [live, setLive] = useState(playing);
  const setBoth = (next: boolean) => {
    setLive(next);
    onPlayingChange?.(next);
  };
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const onPlay = () => setBoth(true);
    const onStop = () => setBoth(false);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onStop);
    el.addEventListener("ended", onStop);
    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onStop);
      el.removeEventListener("ended", onStop);
    };
  }, [audioSrc, onPlayingChange]);
  const toggle = () => {
    const el = elRef.current;
    if (!el || !el.src) {
      onToggle();
      setBoth(!live);
      return;
    }
    // Own the element here. Parent onToggle handlers must not call play() on
    // a second press: that restarts the track before pause can stick.
    if (el.paused) {
      const started = el.play();
      if (started && typeof started.then === "function") {
        started.then(() => setBoth(true)).catch(() => setBoth(false));
      } else {
        setBoth(true);
      }
    } else {
      el.pause();
      setBoth(false);
    }
  };
  return (
    <div className={`tool-track tone-${tone}`}>
      <div className="tool-track-head">
        <span className="tool-track-swatch" aria-hidden="true" />
        <span className="tool-track-label">{label}</span>
        {duration ? <span className="tool-track-dur">{duration}</span> : null}
      </div>
      <WaveStrip peaks={peaks} className="tool-wave" />
      <div className="tool-track-actions">
        <button
          type="button"
          className="ss-secondary tool-play"
          aria-label={live ? pauseLabel : playLabel}
          aria-pressed={live}
          onClick={toggle}
        >
          {live ? <PauseIcon /> : <PlayIcon />}
          <span>{live ? t.pause : t.play}</span>
        </button>
        {volume !== undefined && onVolume ? (
          <span className="tool-volwrap">
            <label className="tool-vol-label" htmlFor={volId}>
              {volumeLabel}
            </label>
            <input
              id={volId}
              type="range"
              className="tool-vol"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={(e) => onVolume(Number(e.target.value))}
            />
            <output className="tool-vol-out" htmlFor={volId}>
              {Math.round(volume * 100)}%
            </output>
          </span>
        ) : null}
        {downloadHref && downloadLabel ? (
          <a className="ss-secondary tool-export" href={downloadHref} download={downloadName ?? "result.wav"}>
            {downloadLabel}
          </a>
        ) : null}
        {mp3Href && mp3Label ? (
          <a className="ss-secondary tool-export" href={mp3Href} download={mp3Name ?? "result.mp3"}>
            {mp3Label}
          </a>
        ) : mp3Make && mp3Label ? (
          <button
            type="button"
            className="ss-secondary tool-export"
            aria-busy={mp3Busy || undefined}
            onClick={mp3Make}
          >
            {mp3Busy ? t.mp3Preparing : mp3Label}
          </button>
        ) : null}
      </div>
      {audioSrc ? (
        <audio
          ref={(el) => {
            elRef.current = el;
            audioRef?.(el);
          }}
          src={audioSrc}
          preload="metadata"
          onPlay={() => setBoth(true)}
          onEnded={() => {
            setBoth(false);
            onAudioEnd?.();
          }}
          onPause={() => setBoth(false)}
        />
      ) : null}
    </div>
  );
}

/** A finished readout for the analysis tools, set large and tabular. */
export function BigReadout({
  value,
  caption,
  testPrefix,
}: {
  value: string;
  caption?: string;
  testPrefix: string;
}) {
  return (
    <div className="tool-readout">
      <p className="tool-readout-value" data-readout={testPrefix}>
        {value}
      </p>
      {caption ? <p className="tool-readout-caption">{caption}</p> : null}
    </div>
  );
}

/** "＋2" / "−3" for the pitch readout, the site's sign convention. */
export function signedSemitones(n: number): string {
  return formatMessage(n > 0 ? "+{n}" : "{n}", { n });
}

/** Fine tuning that waits behind a closed, labelled disclosure until needed. */
export function MoreOptions({
  label,
  open,
  children,
}: {
  label: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <details className="ss-tool-more" open={open}>
      <summary>{label}</summary>
      {children}
    </details>
  );
}
