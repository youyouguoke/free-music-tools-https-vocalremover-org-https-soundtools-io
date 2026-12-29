// /join-2-mp3-songs/ — the merge console owns the first screen.

import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function JoinTwoSongsPage({ content, config }: NativeRouteProps) {
  // This route is the guide for the task; the merge console lives on its own
  // page (/audio-joiner/), so the tool is kept in one place and the guide
  // hands the reader there with its own call to action.
  return <ToolPage content={content} config={config} />;
}
