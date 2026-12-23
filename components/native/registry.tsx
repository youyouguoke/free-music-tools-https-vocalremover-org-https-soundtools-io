// AUTO-COMPOSED by the per-route native authoring pass — entries are merged
// per route from each accepted patch; hand edits are overwritten.
import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";
import type { PageContent } from "../../lib/content";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import HomePage from "./HomePage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

const routes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
};

export function getRoute(path: string): ComponentType<NativeRouteProps> | undefined {
  return routes[path];
}

export const nativeRoutes = routes;
