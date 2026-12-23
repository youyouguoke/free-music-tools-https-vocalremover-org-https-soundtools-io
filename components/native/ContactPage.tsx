import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { inlineMd } from "@/lib/inline-md";
import type { NativeRouteProps } from "./registry";
import ContactForm from "./ContactForm";

// The contact page: the way in is the form, right where the eye lands.
// The owner's promise about response is the hero; the lists tell the visitor
// what to send and what this one-person site cannot help with.
export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  // Sections render in the content file's order (the owner reorders from the
  // Studio without touching code); item sections render as the points list.

  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="page-main">
        <div className="contact-layout">
          <div className="contact-intro">
            <h1>{content.h1}</h1>
            <p className="page-lede">{inlineMd(content.heroText)}</p>
            {"ctas" in content && content.ctas?.map((cta) => (
              <p key={cta.href}>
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
          <div className="contact-panel">
            <h2 className="contact-panel-title">{t.send}</h2>
            <ContactForm t={t} />
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
