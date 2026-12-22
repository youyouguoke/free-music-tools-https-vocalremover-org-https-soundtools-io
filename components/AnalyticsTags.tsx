"use client";

import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type WindowWithAnalytics = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

function configuredId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Loads the owner's analytics tags from lib/site-config.json on the
 * production build only. Renders nothing. Every script address this file
 * creates is one of the vendor loaders named in the site's measurement plan.
 */
export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;
    const head = document.head;
    const w = window as WindowWithAnalytics;

    const ga4 = configuredId(tags.ga4);
    if (ga4 && !head.querySelector(`script[src*="gtag/js?id=${ga4}"]`)) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer?.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", ga4);
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${ga4}`;
      head.appendChild(script);
    }

    const clarity = configuredId(tags.clarity);
    if (clarity && !head.querySelector(`script[src="https://www.clarity.ms/tag/${clarity}"]`)) {
      w.clarity =
        w.clarity ||
        function () {
          (w.clarity!.q = w.clarity!.q || []).push(arguments);
        };
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${clarity}`;
      head.appendChild(script);
    }

    const gtm = configuredId(tags.gtm);
    if (gtm && !head.querySelector(`script[src*="gtm.js?id=${gtm}"]`)) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtm.js?id=${gtm}`;
      head.appendChild(script);
    }

    const cloudflare = configuredId(tags.cloudflare);
    if (cloudflare && !head.querySelector('script[src*="cloudflareinsights.com/beacon.min.js"]')) {
      const script = document.createElement("script");
      script.defer = true;
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflare }));
      head.appendChild(script);
    }

    const plausibleSrc = tags.plausible?.src;
    const plausibleDomain = configuredId(tags.plausible?.domain);
    if (plausibleSrc && plausibleDomain && !head.querySelector(`script[data-domain="${plausibleDomain}"]`)) {
      let allowed = false;
      try {
        allowed = new URL(plausibleSrc).protocol === "https:";
      } catch {
        allowed = false;
      }
      if (allowed) {
        const script = document.createElement("script");
        script.defer = true;
        script.src = plausibleSrc;
        script.setAttribute("data-domain", plausibleDomain);
        head.appendChild(script);
      }
    }
  }, []);

  return null;
}
