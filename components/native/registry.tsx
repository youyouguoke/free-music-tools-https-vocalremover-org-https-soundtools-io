import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import CutterPage from "./CutterPage";
import HowToMergeAudioPage from "./HowToMergeAudioPage";
import { AudioInvertToolPage } from "./AudioInvertTool";
import JoinerPage from "./JoinerPage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import ConverterPage from "./ConverterPage";
import NoiseReducerPage from "./NoiseReducerPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import VocalRemoverPage from "./VocalRemoverPage";
import SpeedChangerPage from "./SpeedChangerPage";
import JoinTwoSongsPage from "./JoinTwoSongsPage";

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
  "/audio-cutter/": CutterPage,
  "/audio-invert/": AudioInvertToolPage,
  "/audio-joiner/": JoinerPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/mp3-converter/": ConverterPage,
  "/noise-remover/": NoiseReducerPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/vocal-remover/": VocalRemoverPage,
  "/speed-changer/": SpeedChangerPage,
  "/join-2-mp3-songs/": JoinTwoSongsPage,
  "/how-to-merge-audio-files/": HowToMergeAudioPage,
};

