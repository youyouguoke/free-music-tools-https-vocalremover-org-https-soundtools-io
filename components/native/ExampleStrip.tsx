"use client";

// A finished separation on a freely licensed track, shown just below the
// vocal remover while it sits idle: three real players (original,
// instrumental, vocals), a one-click way to load the original into the tool,
// and the source line. Everything here is evidence — the files are the
// tool's own output on the same input.

import { useCallback, useRef, useState } from "react";

import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { TrackCard } from "./bits";

export type ExamplePair = {
  original: string;
  instrumental: string;
  vocals: string;
  title: string;
  artist: string;
  license: string;
  source: string;
};

export function ExampleStrip({
  t,
  example,
  onUse,
}: {
  t: UiStrings;
  example: ExamplePair;
  onUse: (file: File) => void;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const refs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const tracks = [
    { key: "orig", label: t.original, src: example.original, playLabel: t.playOriginal, pauseLabel: t.pauseOriginal, tone: "voc" as const },
    { key: "inst", label: t.instrumental, src: example.instrumental, playLabel: t.playExampleInstrumental, pauseLabel: t.pauseExampleInstrumental, tone: "inst" as const },
    { key: "voc", label: t.vocals, src: example.vocals, playLabel: t.playExampleVocals, pauseLabel: t.pauseExampleVocals, tone: "karaoke" as const },
  ];
  const toggle = useCallback((key: string) => {
    const audio = refs.current.get(key);
    if (!audio) return;
    refs.current.forEach((a, k) => {
      if (k !== key && !a.paused) a.pause();
    });
    if (audio.paused) {
      void audio.play();
      setPlaying(key);
    } else {
      audio.pause();
      setPlaying(null);
    }
  }, []);
  const use = useCallback(async () => {
    try {
      const res = await fetch(example.original);
      if (!res.ok) throw new Error("fetch");
      const blob = await res.blob();
      onUse(new File([blob], "sample-original.wav", { type: blob.type || "audio/wav" }));
    } catch {
      setLoadError(true);
    }
  }, [example, onUse]);
  return (
    <div className="example-block">
      <h3 className="example-heading">{t.exampleHeading}</h3>
      <p className="example-body">{t.exampleBody}</p>
      <div className="example-grid">
        {tracks.map((tr) => (
          <TrackCard
            key={tr.key}
            t={t}
            tone={tr.tone}
            label={tr.label}
            playing={playing === tr.key}
            onToggle={() => toggle(tr.key)}
            playLabel={tr.playLabel}
            pauseLabel={tr.pauseLabel}
            volId={`vol-example-${tr.key}`}
            audioSrc={tr.src}
            audioRef={(el) => {
              if (el) refs.current.set(tr.key, el);
              else refs.current.delete(tr.key);
            }}
            onAudioEnd={() => setPlaying(null)}
          />
        ))}
      </div>
      {loadError ? (
        <p className="tool-alert" role="alert">
          {t.exampleLoadFailed}
        </p>
      ) : null}
      <div className="example-foot">
        <button type="button" className="ss-secondary" data-shipsite-example onClick={() => void use()}>
          {t.tryExample}
        </button>
        <p className="example-source" data-shipsite-example-credit>
          {formatMessage(t.exampleSource, { title: example.title, artist: example.artist, license: example.license })}{" "}
          <a href={example.source} target="_blank" rel="noreferrer">
            {t.exampleSourceLink}
          </a>
        </p>
      </div>
    </div>
  );
}
