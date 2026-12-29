"use client";

// MP3 / audio converter — transcode one file to MP3, WAV, M4A, FLAC or OGG at
// a chosen bitrate, through the same pinned ffmpeg engine the other tools use.
// Harness contract: data-capability="mp3-converter", file input
// data-tool-input="source", format select vfmt, bitrate select vbr,
// primary button in .capability-actions, result into [data-tool-output].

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
  WorkingPanel,
  type ToolState,
} from "./bits";

type Fmt = "mp3" | "wav" | "m4a" | "flac" | "ogg";

const MAX_BYTES = 160 * 1024 * 1024;

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "wav";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

const ENCODER: Record<Fmt, string[]> = {
  mp3: ["-c:a", "libmp3lame"],
  wav: ["-c:a", "pcm_s16le"],
  m4a: ["-c:a", "aac"],
  flac: ["-c:a", "flac"],
  ogg: ["-c:a", "libvorbis"],
};

const MIME: Record<Fmt, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  flac: "audio/flac",
  ogg: "audio/ogg",
};

const LOSSY: Fmt[] = ["mp3", "m4a", "ogg"];

export default function ConverterTool({
  t,
  embedded = false,
}: {
  t: UiStrings;
  embedded?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [fmt, setFmt] = useState<Fmt>("mp3");
  const [bitrate, setBitrate] = useState("192");
  const [sampleRate, setSampleRate] = useState("Original");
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
    () => (file ? file.name.replace(/\.[^.]+$/, "") : "audio"),
    [file],
  );

  const convert = async () => {
    if (!file || !ready) return;
    setState("working");
    setResult(null);
    setError("");
    setProgress(4);
    try {
      setStage(t.engineLoading);
      setProgress(10);
      const ffmpeg = await loadFfmpeg();
      setStage(t.converterDecoding);
      setProgress(22);
      const inName = `in.${extOf(file.name)}`;
      await ffmpeg.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
      const args = ["-i", inName, ...ENCODER[fmt]];
      if (LOSSY.includes(fmt)) args.push("-b:a", `${bitrate}k`);
      if (sampleRate !== "Original") args.push("-ar", sampleRate);
      const outName = `out.${fmt}`;
      args.push("-y", outName);
      setStage(t.converterConverting);
      setProgress(45);
      await ffmpeg.exec(args);
      setStage(t.joinerEncoding);
      setProgress(85);
      const data = await ffmpeg.readFile(outName);
      const bytes =
        typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[fmt] });
      const name = `${sourceName}.${fmt}`;
      const url = URL.createObjectURL(blob);
      const buf = await decodeAudioFile(new File([blob], name, { type: MIME[fmt] }));
      setResult({ url, name, duration: buf.duration, peaks: peaksFrom([buf.getChannelData(0)], 112) });
      setProgress(100);
      setState("done");
      await ffmpeg.deleteFile(inName).catch(() => {});
      await ffmpeg.deleteFile(outName).catch(() => {});
    } catch (err) {
      const message = String(err);
      if (/engine-unavailable|script failed|sha256/.test(message)) {
        try {
          setStage(t.pcmFallback);
          const fb = await pcmFallback(file, { kind: "convert" });
          const name = `${sourceName}-converted.wav`;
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
    <ToolSection id="mp3-converter" state={state} label={t.converterTitle}>
      <div className="ss-tool-inner">
        <div className="tool-file-row">
          <label className="ss-file ss-primary pick-strong">
            {file ? t.changeFile : t.openAudioFile}
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.wma,.aiff"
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

        <div className="tool-fields">
          <div className="tool-field">
            <label htmlFor="vfmt">{t.converterFormat}</label>
            <select
              id="vfmt"
              data-tool-input="format"
              value={fmt}
              onChange={(ev) => setFmt(ev.target.value as Fmt)}
            >
              <option value="mp3">MP3</option>
              <option value="wav">WAV</option>
              <option value="m4a">M4A</option>
              <option value="flac">FLAC</option>
              <option value="ogg">OGG</option>
            </select>
          </div>
        </div>

        <MoreOptions label={t.moreOptions} open={file !== null}>
          <div className="ss-tool-part">
            <div className="tool-fields">
          <div className="tool-field">
            <label htmlFor="vbr">{t.converterBitrate}</label>
            <select
              id="vbr"
              data-tool-input="vbr"
              value={bitrate}
              onChange={(ev) => setBitrate(ev.target.value)}
              title={LOSSY.includes(fmt) ? undefined : "Bitrate applies to MP3, M4A and OGG"}
            >
              <option value="128">128 kbps</option>
              <option value="192">192 kbps</option>
              <option value="256">256 kbps</option>
              <option value="320">320 kbps</option>
            </select>
          </div>
          <div className="tool-field">
            <label htmlFor="vsr">{t.converterSampleRate}</label>
            <select
              id="vsr"
              data-tool-input="vsr"
              value={sampleRate}
              onChange={(ev) => setSampleRate(ev.target.value)}
            >
              <option value="Original">Original</option>
              <option value="44100">44100 Hz</option>
              <option value="48000">48000 Hz</option>
            </select>
          </div>
            </div>
          </div>
        </MoreOptions>

        <RunButton
          label={t.converterRun}
          notReady={file === null ? t.converterNotReadyFile : t.converterRun}
          working={t.working}
          ready={ready}
          busy={state === "working"}
          onRun={() => void convert()}
        />

        <SampleExample t={t} onLoad={pick} />
        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <ToolAlert message={error} />

        {result ? (
          <div data-tool-output>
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
                setVolume(clamp01(v));
                if (audioRef.current) audioRef.current.volume = clamp01(v);
              }}
              downloadHref={result.url}
              downloadName={result.name}
              downloadLabel={formatMessage(t.exportAs, { fmt: fmt.toUpperCase() })}
              audioSrc={result.url}
              audioRef={(el) => {
                audioRef.current = el;
                if (el) el.volume = volume;
              }}
              onAudioEnd={() => setPlaying(false)}
              volId="converter-vol"
            />
          </div>
        ) : null}
      </div>
    </ToolSection>
  );

  return embedded ? tool : tool;
}
