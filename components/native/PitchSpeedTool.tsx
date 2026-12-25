"use client";

// Pitch & speed changer — shifts an opened track by a number of semitones
// with the tempo left alone, or changes its playback speed by a factor
// between 0.25x and 4x without touching the pitch, all in the browser.
// Harness contract: data-capability="pitch-speed-changer", file input
// data-tool-input="source", number inputs psem and pspeed, primary button in
// .capability-actions, result into [data-tool-output].

import { useRef, useState } from "react";

import {
  changeSpeed,
  decodeAudioFile,
  encodeWav,
  fmtDuration,
  peaksFrom,
  pitchShift,
} from "@/lib/audio-dsp";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import SampleExample from "./SampleExample";
import { RunButton, ToolAlert, ToolSection, TrackCard, WorkingPanel } from "./bits";

const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

export default function PitchSpeedTool({ t, credit }: { t: UiStrings; credit?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [semitones, setSemitones] = useState("0");
  const [speed, setSpeed] = useState("1");
  const [state, setState] = useState<"idle" | "ready" | "working" | "done" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    url: string;
    name: string;
    duration: number;
    peaks: number[];
    signed: string;
    tempo: number;
  } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);

  const pick = (f: File) => {
    setError("");
    setResult(null);
    setFile(f);
    setState("idle");
    void decodeAudioFile(f)
      .then((buf) => {
        setDuration(buf.duration);
        setState("ready");
      })
      .catch(() => {
        setDuration(null);
        setState("error");
        setError(formatMessage(t.decodeFailed, { name: f.name }));
      });
  };

  const ready = file !== null && state !== "working";

  const run = async () => {
    if (!file || !ready) return;
    const speedNum = Number(speed);
    const semNum = Number(semitones);
    if (!Number.isFinite(speedNum) || speedNum < MIN_SPEED || speedNum > MAX_SPEED) {
      setState("error");
      setError(t.pitchSpeedRangeError);
      return;
    }
    setState("working");
    setResult(null);
    setError("");
    setProgress(5);
    try {
      setStage(t.pitchSpeedTitle);
      const buf = await decodeAudioFile(file);
      setProgress(10);
      const channels: Float32Array[] = [];
      for (let c = 0; c < buf.numberOfChannels; c++) channels.push(buf.getChannelData(c));
      let sampleRate = buf.sampleRate;
      let out = channels;
      if (semNum !== 0) {
        setStage(t.pitchSpeedHint);
        const shifted = await pitchShift(out, sampleRate, semNum, (p) =>
          setProgress(10 + p * 0.6),
        );
        out = shifted.channels;
        sampleRate = shifted.sampleRate;
      }
      if (speedNum !== 1) {
        const sped = await changeSpeed(out, sampleRate, speedNum * 100, (p) =>
          setProgress(70 + p * 0.25),
        );
        out = sped.channels;
        sampleRate = sped.sampleRate;
      }
      setProgress(97);
      const blob = encodeWav(out, sampleRate);
      const name = `${file.name.replace(/\.[^.]+$/, "")}-pitch-speed.wav`;
      const url = URL.createObjectURL(blob);
      const outDuration = out[0].length / sampleRate;
      setResult({
        url,
        name,
        duration: outDuration,
        peaks: peaksFrom(out, 112),
        signed: `${semNum > 0 ? "+" : ""}${Number.isInteger(semNum) ? semNum : semNum.toFixed(1)}`,
        tempo: Math.round(speedNum * 100),
      });
      setProgress(100);
      setState("done");
    } catch {
      setState("error");
      setError(formatMessage(t.decodeFailed, { name: file.name }));
    }
  };

  const tool = (
    <ToolSection id="pitch-speed-changer" state={state} label={t.pitchSpeedTitle}>
      <div className="ss-tool-inner">
        <div className="tool-file-row">
          <label className={file ? "ss-file ss-secondary pick-quiet" : "ss-file ss-primary pick-strong"}>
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
            {duration !== null ? (
              <span className="tool-file-dur">{fmtDuration(duration)}</span>
            ) : null}
          </p>
        </div>

        <div className="tool-fields">
          <div className="tool-field">
            <label htmlFor="psem">{t.pitchSpeedSemitones}</label>
            <input
              id="psem"
              type="number"
              inputMode="numeric"
              step="1"
              value={semitones}
              data-tool-input="semitones"
              onChange={(e) => setSemitones(e.target.value)}
            />
          </div>
          <div className="tool-field">
            <label htmlFor="pspeed">{t.pitchSpeedFactor}</label>
            <input
              id="pspeed"
              type="number"
              inputMode="decimal"
              step="0.05"
              min="0.25"
              max="4"
              value={speed}
              data-tool-input="speed"
              onChange={(e) => setSpeed(e.target.value)}
            />
          </div>
        </div>

        <RunButton
          label={t.pitchSpeedRun}
          notReady={file === null ? t.pitchSpeedNotReady : t.pitchSpeedRun}
          working={t.working}
          ready={ready}
          busy={state === "working"}
          onRun={() => void run()}
        />

        <SampleExample t={t} onLoad={pick} credit={credit} />
        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <ToolAlert message={error} />

        {result ? (
          <div data-tool-output>
            <p className="pitch-speed-readout">
              {formatMessage(t.pitchSpeedReadout, {
                signed: result.signed,
                tempo: result.tempo,
                duration: fmtDuration(result.duration),
              })}
            </p>
            <p className="pitch-speed-done">{t.pitchSpeedDone}</p>
            <TrackCard
              t={t}
              tone="single"
              label={result.name}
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
                setVolume(v);
                if (audioRef.current) audioRef.current.volume = v;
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
              volId="pitch-speed-vol"
            />
          </div>
        ) : null}
      </div>
    </ToolSection>
  );

  return tool;
}
