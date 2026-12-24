// /join-2-mp3-songs/ — the merge console owns the first screen.

import { uiStringsFor } from "@/lib/ui-strings";
import JoinerTool from "./JoinerTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function JoinTwoSongsPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <ToolPage content={content} config={config} tool={<JoinerTool t={t} />} />;
}
