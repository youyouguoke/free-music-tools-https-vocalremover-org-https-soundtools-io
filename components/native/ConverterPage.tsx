// /mp3-converter/ — the convert console owns the first screen.

import { uiStringsFor } from "@/lib/ui-strings";
import ConverterTool from "./ConverterTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function ConverterPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <ToolPage content={content} config={config} tool={<ConverterTool t={t} />} />;
}
