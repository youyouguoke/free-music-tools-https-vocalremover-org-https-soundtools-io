"use client";

// The audio joiner — the collection's flagship console. Decodes every file the
// visitor adds, joins them in the chosen order with Web Audio and exports one
// WAV. Harness contract: data-capability="audio-joiner", the multiple file
// input carries data-tool-input="source", the primary button sits in
// .capability-actions, the result renders into [data-tool-output].

import { useCallback, useMemo, useRef, useState } from "react";

import { decodeAudioFile, encodeWav, fmtDuration, peaksFrom } from "@/lib/audio-dsp";
import { loadFfmpeg } from "@/lib/ffmpeg-client";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import SampleExample from "./SampleExample";
import {
  PickControl,
  RunButton,
  ToolAlert,
  ToolSection,
  TrackCard,
  WorkingPanel,
  type ToolState,
} from "./bits";

type Clip = { id: number; file: File; name: string };

let clipSeq = 0;

const MAX_BYTES_PER_FILE = 160 * 1024 * 1024;

/** Encode joined stereo s16 PCM as MP3 through the site's pinned ffmpeg engine. */
async function encodeJoinedMp3(
  chans: Float32Array[],
  sampleRate: number,
): Promise<Blob> {
  const wav = encodeWav(chans, sampleRate);
  const ffmpeg = await loadFfmpeg();
  await ffmpeg.writeFile("joinIn.wav", new Uint8Array(await wav.arrayBuffer()));
  try {
    await ffmpeg.exec(["-i", "joinIn.wav", "-b:a", "192k", "-y", "merged.mp3"]);
    const data = await ffmpeg.readFile("merged.mp3");
    const bytes =
      typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/mpeg" });
  } finally {
    await ffmpeg.deleteFile("joinIn.wav").catch(() => {});
    await ffmpeg.deleteFile("merged.mp3").catch(() => {});
  }
}

export default function JoinerTool({
  t,
  embedded = false,
}: {
  t: UiStrings;
  embedded?: boolean;
}) {
  const [clips, setClips] = useState<Clip[]>([]);
  const [state, setState] = useState<ToolState>("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<
    { url: string; name: string; duration: number; peaks: number[] } | null
  >(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);

  const totalText = useMemo(
    () => formatMessage(t.joinerCount, { n: clips.length }),
    [clips.length, t],
  );

  const addFiles = useCallback(
    (files: File[] | FileList) => {
      const list = Array.from(files as ArrayLike<File>);
      setError("");
      const next: Clip[] = [];
      for (const file of list) {
        if (file.size > MAX_BYTES_PER_FILE) {
          setError(formatMessage(t.fileTooBig, { name: file.name }));
          continue;
        }
        next.push({ id: ++clipSeq, file, name: file.name });
      }
      if (next.length) {
        setClips((prev) => [...prev, ...next]);
        setState("idle");
        setResult(null);
      }
    },
    [t],
  );

  const move = (index: number, delta: number) => {
    setClips((prev) => {
      const next = [...prev];
      const to = index + delta;
      if (to < 0 || to >= next.length) return prev;
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  const remove = (id: number) => setClips((prev) => prev.filter((c) => c.id !== id));

  const join = async () => {
    if (!clips.length || state === "working") return;
    setState("working");
    setResult(null);
    setError("");
    setProgress(4);
    try {
      const buffers: AudioBuffer[] = [];
      let totalFrames = 0;
      let sampleRate = 44100;
      let channels = 2;
      for (let i = 0; i < clips.length; i++) {
        setStage(formatMessage(t.joinerDecoding, { name: clips[i].name }));
        setProgress(5 + (i / clips.length) * 60);
        const buffer = await decodeAudioFile(clips[i].file);
        buffers.push(buffer);
        totalFrames += buffer.length;
        if (i === 0) {
          sampleRate = buffer.sampleRate;
          channels = Math.max(2, buffer.numberOfChannels);
        }
      }
      setStage(t.joinerStitching);
      setProgress(70);
      const joined = new AudioBuffer({
        length: totalFrames,
        numberOfChannels: channels,
        sampleRate,
      });
      let offset = 0;
      for (const buffer of buffers) {
        for (let c = 0; c < channels; c++) {
          const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
          joined.getChannelData(c).set(src, offset);
        }
        offset += buffer.length;
      }
      setStage(t.joinerEncoding);
      setProgress(88);
      const chans = Array.from({ length: channels }, (_, c) =>
        joined.getChannelData(c).slice(),
      );
      const peaks = peaksFrom(chans, 112);
      const blob = await encodeJoinedMp3(chans, sampleRate);
      const url = URL.createObjectURL(blob);
      setResult({ url, name: "merged.mp3", duration: joined.duration, peaks });
      setState("done");
      setProgress(100);
      setStage("");
    } catch (err) {
      setError(
        err instanceof Error && err.message === "engine-unavailable"
          ? t.engineUnavailable
          : formatMessage(t.decodeFailed, { name: clips[0]?.name ?? "" }),
      );
      setState("error");
    }
  };

  const togglePlay = () => {
    // TrackCard owns play/pause on the same element. Calling play() here on a
    // second press restarts the track before pause can stick.
  };

  const ready = clips.length >= 1;

  const tool = (
    <ToolSection
      id="audio-joiner"
      state={state}
      label={t.joinerTitle}
    >
      <div className="ss-tool-inner">
        <label className="ss-drop">
          <span className="ss-drop-icon" aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 19V6" />
              <path d="M9.5 11.5 15 6l5.5 5.5" />
              <path d="M4 19.5v3A2.5 2.5 0 0 0 6.5 25h17a2.5 2.5 0 0 0 2.5-2.5v-3" />
            </svg>
          </span>
          <span className="ss-drop-text">
            {clips.length ? totalText : t.joinerDropEmpty}
          </span>
          <span className="ss-file ss-primary pick-strong">
            {t.openAudioFile}
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac"
              data-tool-input="source"
              onClick={(e) => {
                e.currentTarget.value = "";
              }}
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
              }}
              className="pick-input"
            />
          </span>
        </label>

        {clips.length > 0 ? (
          <ol className="joiner-list" aria-label={t.joinerOrderLabel}>
            {clips.map((clip, i) => (
              <li key={clip.id} className="joiner-clip">
                <span className="joiner-pos" aria-hidden="true">{i + 1}</span>
                <span className="joiner-name" title={clip.name}>{clip.name}</span>
                <span className="joiner-actions">
                  <button type="button" className="ss-icon-btn" aria-label={formatMessage(t.moveUp, { name: clip.name })} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="ss-icon-btn" aria-label={formatMessage(t.moveDown, { name: clip.name })} disabled={i === clips.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="ss-icon-btn" aria-label={formatMessage(t.removeClip, { name: clip.name })} onClick={() => remove(clip.id)}>✕</button>
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        <RunButton
          label={t.joinerRun}
          notReady={clips.length ? t.joinerRun : t.joinerNotReady}
          working={t.working}
          ready={ready}
          busy={state === "working"}
          onRun={() => void join()}
        />

        <SampleExample t={t} onLoad={(f) => addFiles([f])} twice />

        {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
        <ToolAlert message={error} />

        {result ? (
          <div data-tool-output>
            <TrackCard
              t={t}
              tone="single"
              label={t.joinerResultLabel}
              duration={fmtDuration(result.duration)}
              playing={playing}
              onToggle={togglePlay}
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
              downloadLabel={t.downloadMerged}
              audioSrc={result.url}
              audioRef={(el) => {
                audioRef.current = el;
                if (el) el.volume = volume;
              }}
              onAudioEnd={() => setPlaying(false)}
              onPlayingChange={setPlaying}
              volId="joiner-vol"
            />
          </div>
        ) : null}
      </div>
    </ToolSection>
  );

  if (embedded) return tool;
  return (
    <>
      {tool}
    </>
  );
}
