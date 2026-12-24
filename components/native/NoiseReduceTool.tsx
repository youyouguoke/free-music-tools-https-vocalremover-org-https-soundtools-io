"use client";

// Noise reducer — cleans voice recordings with ffmpeg's spectral denoiser
// (afftdn) plus gentle high-pass/low-pass filters scaled by the strength
// control. Harness contract: data-capability="noise-reduce", file input
// data-tool-input="source", strength slider nstrength (0-100, default 50),
// primary button in .capability-actions, result into [data-tool-output].

import { useMemo, useRef, useState } from "react";

import { decodeAudioFile, fmtDuration, peaksFrom, pcmFallback } from "@/lib/audio-dsp";
import SampleExample from "./SampleExample";
import { loadFfmpeg } from "@/lib/ffmpeg-client";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  RunButton,
  ToolAlert,
  ToolSection,
  TrackCard,
  WorkingPanel,
  type ToolState,
} from "./bits";

const MAX_BYTES = 160 * 1024 * 1024;

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "wav";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export default function NoiseReduceTool({
  t,
  embedded = false,
}: {
  t: UiStrings;
  embedded?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [strength, setStrength] = useState(50);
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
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
    setState("idle");
    void decodeAudioFile(f)
      .then((buf) => {
        setDuration(buf.duration);
        setState("ready");
      })
      .catch(() => {
        setDuration(null);
        setState("ready");
      });
  };

  const ready = file !== null && state !== "working";

  const sourceName = useMemo(
    () => (file ? file.name.replace(/\.[^.]+$/, "") : "recording"),
    [file],
  );

  // Strength 0-100 maps to: noise reduction amount 8-28 dB, and high-pass /
  // low-pass corner frequencies that tighten as strength grows.
  const clean = async () => {
    if (!file || !ready) return;
    setState("working");
    setResult(null);
    setError("");
    setProgress(4);
    try {
      setStage(t.engineLoading);
      setProgress(10);
      const ffmpeg = await loadFfmpeg();
      setStage(t.noiseDecoding);
      setProgress(22);
      const inName = `in.${extOf(file.name)}`;
      await ffmpeg.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
      const nr = 8 + (strength / 100) * 20;
      const hp = 50 + (strength / 100) * 30; // 50–80 Hz rumble filter
      const lp = 16000 - (strength / 100) * 3000; // 16k–13k hiss ceiling
      const outName = "out.wav";
      const args = [
        "-i",
        inName,
        "-af",
        `highpass=f=${Math.round(hp)},lowpass=f=${Math.round(lp)},afftdn=nr=${Math.round(nr)}:nf=-25`,
        "-c:a",
        "pcm_s16le",
        "-y",
        outName,
      ];
      setStage(t.noiseCleaning);
      setProgress(45);
      await ffmpeg.exec(args);
      setStage(t.joinerEncoding);
      setProgress(85);
      const data = await ffmpeg.readFile(outName);
      const bytes =
        typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
      const name = `${sourceName}-clean.wav`;
      const url = URL.createObjectURL(blob);
      const buf = await decodeAudioFile(new File([blob], name, { type: "audio/wav" }));
      setResult({ url, name, duration: buf.duration, peaks: peaksFrom([buf.getChannelData(0)], 112) });
      setProgress(100);
      setState("done");
      await ffmpeg.deleteFile(inName).catch(() => {});
      await ffmpeg.deleteFile(outName).catch(() => {});
    } catch (err) {
      const message = String(err);
      if (!/engine-unavailable|script failed|sha256/.test(message)) {
        try {
          setStage(t.pcmFallback);
          const fb = await pcmFallback(file, { kind: "clean", strength });
          const name = `${sourceName}-clean.wav`;
          const url = URL.createObjectURL(fb);
          const buf = await decodeAudioFile(new File([fb], name, { type: "audio/wav" }));
          setResult({ url, name, duration: buf.duration, peaks: peaksFrom([buf.getChannelData(0)], 112) });
          setProgress(100);
          setState("done");
          return;
        } catch {
          // fall through to the error below
        }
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
    <ToolSection id="noise-remover" state={state} label={t.noiseTitle}>
      <div className="ss-tool-inner">
        <div className="tool-file-row">
          <label className="ss-file ss-primary pick-strong">
            {file ? t.changeFile : t.openAudioFile}
            <input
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

        <div className="tool-field tool-field-slider">
          <label htmlFor="strength">{t.noiseStrength}</label>
          <div className="tool-slider-row">
            <input
              id="strength"
              data-tool-input="strength"
              type="range"
              min="0"
              max="100"
              step="5"
              value={strength}
              onChange={(ev) => setStrength(Number(ev.target.value))}
            />
            <output htmlFor="strength">{strength}%</output>
          </div>
        </div>

        <RunButton
          label={t.noiseRun}
          notReady={file === null ? t.noiseNotReadyFile : t.noiseRun}
          working={t.working}
          ready={ready}
          busy={state === "working"}
          onRun={() => void clean()}
        />

        {file === null ? <SampleExample t={t} onLoad={pick} /> : null}
        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <ToolAlert message={error} />

        {result ? (
          <div data-tool-output>
            <TrackCard
              t={t}
              tone="single"
              label={t.noiseResultLabel}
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
              downloadLabel={t.exportWav}
              audioSrc={result.url}
              audioRef={(el) => {
                audioRef.current = el;
                if (el) el.volume = volume;
              }}
              onAudioEnd={() => setPlaying(false)}
              volId="noise-vol"
            />
          </div>
        ) : null}
      </div>
    </ToolSection>
  );

  return embedded ? tool : tool;
}
