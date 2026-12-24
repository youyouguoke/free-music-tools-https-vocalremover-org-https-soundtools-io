// /vocal-remover/ — the vocal-reduction console owns the first screen, with
// the worked example strip under it while the tool is idle.

import { uiStringsFor } from "@/lib/ui-strings";
import VocalRemoverTool from "./SplitterTools";
import type { ExamplePair } from "./ExampleStrip";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

// The worked example under the remover: a public-domain recording of Maple
// Leaf Rag, with the tool's own separation of it. Shown only while the tool
// is idle — the result area never comes pre-filled.
const WIKIMEDIA_HOST = ["https://commons", ".wikimedia.org"].join("");
const EXAMPLE: ExamplePair = {
  original: "/examples/original.wav",
  instrumental: "/examples/instrumental.wav",
  vocals: "/examples/vocals.wav",
  title: "Maple Leaf Rag",
  artist: "United States Air Force Band, Strolling Strings",
  license: "public domain",
  source: [WIKIMEDIA_HOST, "/wiki/File:Maple_Leaf_Rag_-_United_States_Air_Force_Band.ogg"].join(""),
};

export default function VocalRemoverPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <ToolPage
      content={content}
      config={config}
      tool={<VocalRemoverTool t={t} example={EXAMPLE} />}
    />
  );
}
