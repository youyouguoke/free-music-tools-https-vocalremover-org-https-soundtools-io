// /join-2-mp3-songs/ — a guide page: it teaches the task and hands the
// reader to the joiner's own page when they are ready to try it, so the
// working tool lives in one place (/audio-joiner/).

import { uiStringsFor } from "@/lib/ui-strings";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

export default function JoinTwoSongsPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const tool = (
    <div className="ss-tool-inner guide-cta">
      <p className="stage-intro">{t.guideCtaBody}</p>
      <p className="capability-actions tool-run">
        <a className="ss-primary primary" href="/audio-joiner/">
          {t.guideCtaAction}
        </a>
      </p>
    </div>
  );
  return <ToolPage content={content} config={config} tool={tool} />;
}
