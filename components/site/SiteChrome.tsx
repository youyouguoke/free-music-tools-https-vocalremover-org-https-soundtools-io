"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { SiteEvents } from "@/components/SiteEvents";

/**
 * The site's chrome: the header (brand, one short nav row, account, a phone
 * menu) and the footer (brand line, the config's footer groups, smallprint).
 * No hairline rules: the footer is a tone step, not a bordered band.
 */

export function SiteHeader({
  config,
  currentPath,
}: {
  config: SiteConfig;
  currentPath?: string;
}) {
  const routePath = usePathname() ?? "/";
  const pathname = currentPath ?? routePath;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <header className="site-header">
      <SiteEvents />
      <div className="ss-container site-header-inner">
        <a className="skip-link" href="#main">Skip to content</a>
        <a className="brand" href="/" aria-label="Music Tools home">
          {config.brandLogo ? (
            <img className="brand-logo" src={config.brandLogo} alt="" width={26} height={26} />
          ) : (
          <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true">
            <rect x="4" y="18" width="8" height="12" rx="4" fill="var(--secondary)" />
            <rect x="18" y="6" width="8" height="36" rx="4" fill="var(--accent)" />
            <rect x="32" y="14" width="8" height="20" rx="4" fill="var(--secondary)" />
          </svg>
          )}
          {config.brandName ?? "Music Tools"}
        </a>
        <nav className="site-nav" aria-label="Main">
          {config.nav.filter((item) => item.href !== pathname && item.href !== "/").map((item) => (
            <a key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="site-header-actions">
          <button
            type="button"
            className="menu-btn"
            aria-expanded={open}
            aria-controls="phone-menu"
            onClick={() => setOpen((v) => !v)}
          >
            <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" fill="currentColor">
              <rect width="16" height="2" rx="1" /><rect y="5" width="16" height="2" rx="1" /><rect y="10" width="16" height="2" rx="1" />
            </svg>
            Menu
          </button>
        </div>
      </div>
      {open ? (
        <div className="ss-container">
          <nav id="phone-menu" className="phone-menu" aria-label="Menu">
            {config.nav.map((item) => (
              <a key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined} onClick={() => setOpen(false)}>
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer">
      <div className="ss-container">
        <div className="footer-grid">
          <div className="footer-brand">
            <a className="brand" href="/" style={{ marginBottom: 12 }}>
              <svg width="24" height="24" viewBox="0 0 48 48" aria-hidden="true">
                <rect x="4" y="18" width="8" height="12" rx="4" fill="var(--secondary)" />
                <rect x="18" y="6" width="8" height="36" rx="4" fill="var(--accent)" />
                <rect x="32" y="14" width="8" height="20" rx="4" fill="var(--secondary)" />
              </svg>
              {config.brandName ?? "Music Tools"}
            </a>
            <p style={{ margin: "12px 0 0" }}>
              A collection of free music tools that run in your browser — the vocal remover is the first. No sign-up, nothing uploaded.
            </p>
          </div>
          {groups.map((group) => (
            <div key={group.title} className="footer-group">
              <h3>{group.title}</h3>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="footer-smallprint">
          {config.footerNote ? <span>{config.footerNote}</span> : null}
        </div>
      </div>
    </footer>
  );
}
