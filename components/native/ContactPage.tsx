import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { inlineMd } from "@/lib/inline-md";
import type { NativeRouteProps } from "./registry";
import ContactForm from "./ContactForm";

// The contact page: the working form is the page's first surface, where the
// eye lands — h1, one lead line, the send panel, then what to write about
// and the site's limits below it. No FAQ repeating those sections.
export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  // Sections render in the content file's order (the owner reorders from the
  // Studio without touching code); item sections render as the points list.

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <div className="contact-page">
          <h1>{content.h1}</h1>
          <p className="page-lede">{inlineMd(content.heroText)}</p>
          <div className="contact-panel">
            <h2 className="contact-panel-title">{t.send}</h2>
            <ContactForm t={t} />
          </div>
          {"ctas" in content && content.ctas?.map((cta) => (
            <p key={cta.href} className="contact-back">
              <a className="text-link" href={cta.href}>{cta.label}</a>
            </p>
          ))}
          {content.sections.map((section) => (
            <section className="page-section" id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              {"body" in section && section.body && <p>{inlineMd(section.body)}</p>}
              {"items" in section && section.items && (
                <ul className="points-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong> — {inlineMd(item.body)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
