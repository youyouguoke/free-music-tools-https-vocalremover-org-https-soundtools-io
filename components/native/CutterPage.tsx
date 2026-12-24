// /audio-cutter/ — the cutting console owns the first screen.

import { uiStringsFor } from "@/lib/ui-strings";
import CutterTool from "./CutterTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function CutterPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <ToolPage content={content} config={config} tool={<CutterTool t={t} />} />;
}
