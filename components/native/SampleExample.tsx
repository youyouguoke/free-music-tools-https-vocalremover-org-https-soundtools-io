"use client";

// The tools' sample control: one click builds a short tone clip on the
// visitor's own device and drops it into the tool, so every input can be
// tried without a file at hand. Marked data-shipsite-example with its
// credit, per the QA harness contract.
import { useCallback, useState } from "react";

import { makeSampleFile } from "@/lib/audio-dsp";
import type { UiStrings } from "@/lib/ui-strings";

export default function SampleExample({
  t,
  onLoad,
  name = "sample-clip.wav",
  twice = false,
  credit,
}: {
  t: UiStrings;
  onLoad: (file: File) => void;
  name?: string;
  twice?: boolean;
  /** Override for the credit line, e.g. a short form when the full credit already shows on the page. */
  credit?: string;
}) {
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    try {
      const file = makeSampleFile(name);
      if (twice) {
        onLoad(makeSampleFile(name));
        onLoad(makeSampleFile(name + ".2.wav"));
      } else {
        onLoad(file);
      }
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
        {credit ?? t.exampleCredit}
      </p>
      {failed ? (
        <p className="tool-alert" role="alert">
          {t.exampleLoadFailed}
        </p>
      ) : null}
    </div>
  );
}
