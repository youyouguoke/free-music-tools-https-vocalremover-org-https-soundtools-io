// The selling funnel's one delegate (platform-owned: the build writes it from
// shared/selling-funnel.ts FUNNEL_RUNTIME_SOURCE every time). It reports paywall_shown and cta_click from the
// data-shipsite-paywall / data-shipsite-cta marks; the first install on a page wins.
export const eventAliases = {};

const seen = new WeakSet();

function propsOf(el) {
  const props = {};
  for (const attr of ["product", "offer", "moment", "variant", "experiment", "where"]) {
    const value = el.getAttribute(`data-shipsite-${attr}`) || el.getAttribute(`data-${attr}`);
    if (value) props[attr] = value;
  }
  return props;
}

function reportShown(root, track, mayReport) {
  root.querySelectorAll("[data-shipsite-paywall]").forEach((el) => {
    if (seen.has(el) || (mayReport && !mayReport())) return;
    seen.add(el);
    track("paywall_shown", propsOf(el));
  });
}

export function installShipsiteFunnel(track, mayReport) {
  const w = window;
  if (w.__shipsiteFunnel) return;
  w.__shipsiteFunnel = true;
  reportShown(document, track, mayReport);
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type !== "childList") continue;
      change.addedNodes.forEach((node) => {
        if (node instanceof Element) reportShown(node.parentElement || node, track, mayReport);
      });
    }
  }).observe(document.documentElement, { subtree: true, childList: true });
  document.addEventListener("click", (event) => {
    const el = event.target instanceof Element && event.target.closest("[data-shipsite-cta]");
    if (!el || (mayReport && !mayReport())) return;
    track("cta_click", propsOf(el));
  }, true);
}
