"use client";

// Audio invert — phase inversion ("audio invert online"). One engine call:
// invertPhase negates every sample of the decoded file, so the result plays
// identically but summed with the original it cancels. The page previews the
// original beside the inverted take (A/B) and exports the inverted WAV —
// everything in the browser tab, nothing uploaded.

import { useCallback, useEffect, useRef, useState } from "react";

import { inlineMd } from "@/lib/inline-md";
import { decodeAudioFile, encodeWav, invertPhase, peaksFrom } from "@/lib/audio-dsp";
import { formatMessage, uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { PickControl, RunButton, ToolAlert, ToolSection, TrackCard, WorkingPanel, type ToolState } from "./bits";
import type { NativeRouteProps } from "./registry";
import SampleExample from "./SampleExample";

const MAX_BYTES = 160 * 1024 * 1024;

// The worked example under the tool while it sits idle: the same public-domain
// Maple Leaf Rag recording the home page uses, with the tool's own inverted
// take of it so the A/B is audible before any upload.
type InvertExample = {
  original: string;
  inverted: string;
  title: string;
  artist: string;
  license: string;
  source: string;
};

const EXAMPLE: InvertExample = {
  original: "/examples/original.wav",
  inverted: "/examples/inverted.wav",
  title: "Maple Leaf Rag",
  artist: "United States Air Force Band, Strolling Strings",
  license: "public domain",
  source:
    "https://commons.wikimedia.org/wiki/File:Maple_Leaf_Rag_-_United_States_Air_Force_Band.ogg",
};

function fmtDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function wavName(source: string): string {
  const base = source.replace(/\.[a-z0-9]+$/i, "") || "track";
  return `${base}-inverted.wav`;
}

function isAudioFile(file: File): boolean {
  return (
    file.type.startsWith("audio/") ||
    /\.(mp3|wav|flac|m4a|aac|ogg|oga|opus|webm|aiff?|wma)$/i.test(file.name)
  );
}

export default function AudioInvertTool({ t }: { t: UiStrings }) {
  const [state, setState] = useState<ToolState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ name: string; duration: string; rate: string } | null>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<{ url: string; peaks: number[] } | null>(null);
  const [error, setError] = useState("");
  const [originalUrl, setOriginalUrl] = useState("");
  const [originalPeaks, setOriginalPeaks] = useState<number[] | undefined>(undefined);
  const [playing, setPlaying] = useState<"original" | "inverted" | "ex-orig" | "ex-inv" | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const runId = useRef(0);
  const urls = useRef<string[]>([]);
  const originalAudio = useRef<HTMLAudioElement | null>(null);
  const invertedAudio = useRef<HTMLAudioElement | null>(null);

  const trackUrl = useCallback((url: string) => {
    urls.current.push(url);
    return url;
  }, []);

  const releaseUrls = useCallback(() => {
    for (const url of urls.current) URL.revokeObjectURL(url);
    urls.current = [];
  }, []);

  const takeFile = useCallback(
    async (chosen: File) => {
      if (chosen.size > MAX_BYTES) {
        setError(formatMessage(t.errorTooLarge, { limit: "160 MB" }));
        setState("error");
        return;
      }
      runId.current += 1;
      releaseUrls();
      setError("");
      setResult(null);
      setOriginalPeaks(undefined);
      setPlaying(null);
      const srcUrl = trackUrl(URL.createObjectURL(chosen));
      setOriginalUrl(srcUrl);
      setFile(chosen);
      setInfo({ name: chosen.name, duration: "…", rate: "" });
      setState("ready");
      try {
        const decoded = await decodeAudioFile(chosen);
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
        setOriginalPeaks(peaksFrom(channels));
        setInfo({
          name: chosen.name,
          duration: fmtDuration(decoded.duration),
          rate: `${Math.round(decoded.sampleRate / 1000)} kHz`,
        });
      } catch {
        setInfo({ name: chosen.name, duration: "", rate: "" });
      }
    },
    [releaseUrls, t, trackUrl],
  );

  // Paste an audio file copied in the file manager straight into the tool.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const chosen = event.clipboardData?.files?.[0];
      if (chosen && isAudioFile(chosen)) void takeFile(chosen);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  const run = useCallback(async () => {
    if (!file) {
      inputRef.current?.focus();
      return;
    }
    if (state === "working") return;
    const id = ++runId.current;
    setError("");
    setResult(null);
    setPlaying(null);
    setState("working");
    setStage(t.stageInverting);
    setProgress(6);
    try {
      const decoded = await decodeAudioFile(file);
      if (id !== runId.current) return;
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
      if (!originalPeaks) setOriginalPeaks(peaksFrom(channels));
      const inverted = await invertPhase(channels, decoded.sampleRate, (p) =>
        setProgress(Math.min(96, 8 + p * 0.88)),
      );
      if (id !== runId.current) return;
      const blob = encodeWav(inverted.channels, inverted.sampleRate);
      const url = trackUrl(URL.createObjectURL(blob));
      setProgress(100);
      setResult({ url, peaks: peaksFrom(inverted.channels) });
      setState("done");
    } catch {
      if (id === runId.current) {
        setError(t.errorAnalyse);
        setState("error");
      }
    }
  }, [file, originalPeaks, state, t, trackUrl]);

  const reset = useCallback(() => {
    runId.current += 1;
    releaseUrls();
    setFile(null);
    setInfo(null);
    setResult(null);
    setOriginalUrl("");
    setOriginalPeaks(undefined);
    setError("");
    setProgress(0);
    setPlaying(null);
    setState("idle");
    inputRef.current?.focus();
  }, [releaseUrls]);

  const useExample = useCallback(async () => {
    try {
      const response = await fetch(EXAMPLE.original);
      if (!response.ok) throw new Error("example fetch failed");
      const blob = await response.blob();
      await takeFile(new File([blob], "maple-leaf-rag.wav", { type: "audio/wav" }));
    } catch {
      setError(t.errorExampleLoad);
    }
  }, [takeFile, t]);

  const toggle = useCallback(
    (which: "original" | "inverted" | "ex-orig" | "ex-inv") => {
      // TrackCard owns play/pause. Only stop the other preview so one plays at a time.
      const other =
        which === "original" || which === "ex-orig" ? invertedAudio.current : originalAudio.current;
      other?.pause();
    },
    [],
  );

  const stopped = useCallback((which: "original" | "inverted") => () => {
    setPlaying((current) => (current === which ? null : current));
  }, []);

  return (
    <ToolSection id="audio-invert" state={state} label={t.invertTool}>
      <div className="ss-tool-head">
        <h3 className="ss-tool-title">{t.invertTool}</h3>
        <p className="ss-tool-hint">{t.invertHint}</p>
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
            <SampleExample t={t} onLoad={(f) => void takeFile(f)} />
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
        label={t.actionInvert}
        notReady={t.actionInvertNotReady}
        working={t.stageInverting}
        ready={!!file && state !== "working"}
        busy={state === "working"}
        onRun={() => void run()}
      />
      {state === "working" ? <WorkingPanel stage={stage} progress={progress} /> : null}
      <div data-tool-output>
        {result ? (
          <>
            <p className="tool-metline">{t.invertDone}</p>
            <div className="tool-track-pair">
              <TrackCard
                t={t}
                tone="voc"
                label={t.original}
                duration={info?.duration}
                peaks={originalPeaks}
                playing={playing === "original"}
                onToggle={() => toggle("original")}
                playLabel={t.playOriginal}
                pauseLabel={t.pauseOriginal}
                audioRef={(el) => {
                  originalAudio.current = el;
                }}
                audioSrc={originalUrl}
                onAudioEnd={stopped("original")}
                onPlayingChange={(on) => setPlaying(on ? "original" : (cur) => (cur === "original" ? null : cur))}
                volId="invert-vol-original"
              />
              <TrackCard
                t={t}
                tone="inst"
                label={t.invertedTrack}
                duration={info?.duration}
                peaks={result.peaks}
                playing={playing === "inverted"}
                onToggle={() => toggle("inverted")}
                playLabel={t.playInverted}
                pauseLabel={t.pauseInverted}
                audioRef={(el) => {
                  invertedAudio.current = el;
                }}
                audioSrc={result.url}
                onAudioEnd={stopped("inverted")}
                onPlayingChange={(on) => setPlaying(on ? "inverted" : (cur) => (cur === "inverted" ? null : cur))}
                volumeLabel={t.volumeInverted}
                volume={1}
                onVolume={() => undefined}
                downloadHref={result.url}
                downloadName={wavName(file?.name ?? "track")}
                downloadLabel={t.exportInvertedWav}
                volId="invert-vol-inverted"
              />
            </div>
            <div className="tool-after">
              <button type="button" className="ss-secondary" onClick={reset}>
                {t.startOverInvert}
              </button>
            </div>
          </>
        ) : null}
      </div>
      {state === "idle" ? (
        <div className="tool-example-strip">
          <h4 className="tool-example-heading">{t.exampleHeadingInvert}</h4>
          <p className="tool-example-body">{t.exampleBodyInvert}</p>
          <div className="tool-example-players">
            <TrackCard
              t={t}
              tone="single"
              label={`${t.original}: ${EXAMPLE.title}`}
              playing={false}
              onToggle={() => undefined}
              playLabel={t.playOriginal}
              pauseLabel={t.pauseOriginal}
              audioSrc={EXAMPLE.original}
              volId="invert-ex-orig"
            />
            <TrackCard
              t={t}
              tone="single"
              label={`${t.invertedTrack}: ${EXAMPLE.title}`}
              playing={false}
              onToggle={() => undefined}
              playLabel={t.playInverted}
              pauseLabel={t.pauseInverted}
              audioSrc={EXAMPLE.inverted}
              volId="invert-ex-inv"
            />
          </div>
          <p className="tool-example-actions">
            <button type="button" className="ss-secondary" onClick={() => void useExample()}>
              {t.exampleUseInvert}
            </button>
          </p>
          <p className="tool-metline">
            <span className="tool-metlabel">
              {EXAMPLE.title}
            </span>{" "}
            {EXAMPLE.artist} · {EXAMPLE.license} ·{" "}
            <a className="text-link" href={EXAMPLE.source} target="_blank" rel="noopener noreferrer">
              {t.exampleSource}
            </a>
          </p>
        </div>
      ) : null}
    </ToolSection>
  );
}

/** The /audio-invert/ page: the invert console on the first screen, the page
 *  copy under it, the FAQ last with one action back to the tool. */
export function AudioInvertToolPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq: ReadonlyArray<{ question: string; answer: string }> = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <section className="tool-stage" id="tool" aria-labelledby="page-title">
          <div className="ss-container">
            <h1 id="page-title" className="stage-title">
              {content.h1}
            </h1>
            <AudioInvertTool t={t} />
            <p className="stage-intro">{inlineMd(content.heroText)}</p>
          </div>
        </section>

        <article className="page-article">
        {content.sections.map((section) => {
          const steps = "steps" in section ? section.steps : undefined;
          const items = "items" in section ? section.items : undefined;
          const headingId = `${section.id}-title`;
          return (
            <section className="page-section" id={section.id} key={section.id} aria-labelledby={headingId}>
              <div className="ss-container">
                <div className="section-inner">
                  <h2 id={headingId}>{section.title}</h2>
                  <p className="section-lede">{inlineMd(section.body)}</p>
                  {steps ? (
                    <ol className="how-steps">
                      {steps.map((step) => (
                        <li key={step.title}>
                          <h3>{step.title}</h3>
                          <p>{inlineMd(step.body)}</p>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {items ? (
                    <ul className="points-list">
                      {items.map((item) => (
                        <li key={item.title}>
                          <h3>{item.title}</h3>
                          <p>{inlineMd(item.body)}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </section>
          );
        })}

        <section className="page-section" id="faq" aria-labelledby="faq-title">
          <div className="ss-container">
            <div className="section-inner">
              <h2 id="faq-title">{t.faqTitle}</h2>
              <div className="faq-list">
                {faq.map((item) => (
                  <details key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{inlineMd(item.answer)}</p>
                  </details>
                ))}
              </div>
              <p className="home-end">
                <a className="text-link" href="#tool">
                  {t.actionInvertNotReady}
                </a>
              </p>
            </div>
          </div>
        </section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
