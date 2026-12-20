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
  const whatToWrite = content.sections.find((s) => s.id === "what-to-write");
  const cannotHelp = content.sections.find((s) => s.id === "cannot-help");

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
            {whatToWrite && (
              <section className="page-section" id={whatToWrite.id}>
                <h2>{whatToWrite.title}</h2>
                {whatToWrite.body && <p>{inlineMd(whatToWrite.body)}</p>}
                {"items" in whatToWrite && whatToWrite.items && (
                  <ul className="points-list">
                    {whatToWrite.items.map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}</strong> — {inlineMd(item.body)}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {cannotHelp && (
              <section className="page-section" id={cannotHelp.id}>
                <h2>{cannotHelp.title}</h2>
                <p>{inlineMd(cannotHelp.body)}</p>
              </section>
            )}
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
