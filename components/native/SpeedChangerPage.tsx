// /audio-speed-changer/ — the pitch & speed changer owns the first screen.

import { uiStringsFor } from "@/lib/ui-strings";
import PitchSpeedTool from "./PitchSpeedTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function SpeedChangerPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <ToolPage content={content} config={config} tool={<PitchSpeedTool t={t} />} />;
}
