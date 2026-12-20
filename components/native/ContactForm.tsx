"use client";

import { useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

export default function ContactForm({ t }: { t: UiStrings }) {
  const [status, setStatus] = useState<"" | "sending" | "sent" | "failed">("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const text = String(data.get("message") ?? "").trim();
    const name = String(data.get("name") ?? "").trim();
    if (!email.includes("@") || !text || !name) {
      setStatus("failed");
      setMessage(t.fillEverything);
      return;
    }
    setStatus("sending");
    setMessage(t.sending);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          message: text,
          path: "/contact/",
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        stored?: boolean;
      };
      if (response.ok && payload.stored) {
        setStatus("sent");
        setMessage(t.contactSent);
        form.reset();
      } else {
        setStatus("failed");
        setMessage(t.contactFailed);
      }
    } catch {
      setStatus("failed");
      setMessage(t.contactFailed);
    }
  }

  return (
    <form className="contact-form" onSubmit={onSubmit} data-shipsite-contact>
      <div className="field">
        <label htmlFor="contact-name">{t.yourName}</label>
        <input id="contact-name" name="name" type="text" autoComplete="name" required />
      </div>
      <div className="field">
        <label htmlFor="contact-email">{t.yourEmail}</label>
        <input id="contact-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="contact-message">{t.yourMessage}</label>
        <textarea id="contact-message" name="message" rows={7} required />
      </div>
      <button className="btn btn-primary" type="submit" disabled={status === "sending"} aria-busy={status === "sending"}>
        {status === "sending" ? t.sending : t.send}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className={`contact-status contact-${status || "idle"}`}>
        {message}
      </p>
    </form>
  );
}
