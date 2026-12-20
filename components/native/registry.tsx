import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import { AcapellaExtractorPage } from "./ToolPages";
import { AudioConverterPage } from "./ToolPages";
import { AudioJoinerPage } from "./ToolPages";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import { ExtractAudioPage } from "./ToolPages";
import { Mp3CutterPage } from "./ToolPages";
import { NoiseRemoverPage } from "./ToolPages";
import { PitchChangerPage } from "./ToolPages";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import { SpeedChangerPage } from "./ToolPages";
import TermsPage from "./TermsPage";
import { VocalRemoverPage } from "./ToolPages";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/acapella-extractor/": AcapellaExtractorPage,
  "/audio-converter/": AudioConverterPage,
  "/audio-joiner/": AudioJoinerPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/extract-audio-from-video/": ExtractAudioPage,
  "/mp3-cutter/": Mp3CutterPage,
  "/noise-remover/": NoiseRemoverPage,
  "/pitch-changer/": PitchChangerPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/speed-changer/": SpeedChangerPage,
  "/terms/": TermsPage,
  "/vocal-remover/": VocalRemoverPage,
};

