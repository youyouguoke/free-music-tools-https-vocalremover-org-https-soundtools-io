"use client";

// The tools' sample control: one click builds a short tone clip on the
// visitor's own device and drops it into the tool, so every input can be
// tried without a file at hand. Marked data-shipsite-example with its
// credit, per the QA harness contract.
import { useCallback, useEffect, useState } from "react";

import { makeSampleFile, peaksFrom } from "@/lib/audio-dsp";
import type { UiStrings } from "@/lib/ui-strings";
import { WaveStrip } from "./bits";

export default function SampleExample({
  t,
  onLoad,
  name = "sample-clip.wav",
  twice = false,
}: {
  t: UiStrings;
  onLoad: (file: File) => void;
  name?: string;
  twice?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<{ url: string; peaks: number[]; seconds: number } | null>(null);
  // A short synthetic preview is drawn on load, so the example has a result
  // to check before anyone presses the button. The button still builds the
  // clip the tool can use; it never writes into the visitor's file list.
  useEffect(() => {
    const rate = 44100;
    const secs = 3;
    const n = rate * secs;
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const tSec = i / rate;
      const env = Math.min(1, tSec * 4) * Math.min(1, (secs - tSec) * 2);
      left[i] = Math.sin(2 * Math.PI * 330 * tSec) * 0.35 * env;
      right[i] = Math.sin(2 * Math.PI * 440 * tSec) * 0.35 * env;
    }
    setPreview({
      url: URL.createObjectURL(makeSampleFile(name)),
      peaks: peaksFrom([left, right], 48),
      seconds: secs,
    });
  }, [name]);
  const load = useCallback(() => {
    try {
      const file = makeSampleFile(name);
      if (twice) {
        onLoad(makeSampleFile(name));
        onLoad(makeSampleFile(name + ".2.wav"));
      } else {
        onLoad(file);
      }
      const rate = 44100;
      const secs = 3;
      const n = rate * secs;
      const left = new Float32Array(n);
      const right = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const tSec = i / rate;
        const env = Math.min(1, tSec * 4) * Math.min(1, (secs - tSec) * 2);
        left[i] = Math.sin(2 * Math.PI * 330 * tSec) * 0.35 * env;
        right[i] = Math.sin(2 * Math.PI * 440 * tSec) * 0.35 * env;
      }
      const url = URL.createObjectURL(file);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, peaks: peaksFrom([left, right], 48), seconds: secs };
      });
    } catch {
      setFailed(true);
    }
  }, [name, twice, onLoad]);
  return (
    <div className="sample-example">
      <button type="button" className="ss-secondary" data-shipsite-example onClick={load}>
        {t.exampleLoad}
      </button>
      <p className="sample-credit" data-shipsite-example-credit>
        {t.exampleCredit}
      </p>
      {preview ? (
        <div className="sample-output" data-example-output aria-live="polite">
          <WaveStrip peaks={preview.peaks} className="sample-wave" />
          <p className="sample-output-meta">
            {name} · {preview.seconds.toFixed(1)}s
          </p>
          <audio className="sample-player" controls preload="none" src={preview.url} />
        </div>
      ) : null}
      {failed ? (
        <p className="tool-alert" role="alert">
          {t.exampleLoadFailed}
        </p>
      ) : null}
    </div>
  );
}
