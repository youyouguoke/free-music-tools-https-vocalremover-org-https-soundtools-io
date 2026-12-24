// /noise-remover/ — the noise-cleaning console owns the first screen.

import { uiStringsFor } from "@/lib/ui-strings";
import NoiseReduceTool from "./NoiseReduceTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function NoiseReducerPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <ToolPage content={content} config={config} tool={<NoiseReduceTool t={t} />} />;
}
