"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Phone, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { siteConfig } from "@/lib/config";

interface PhoneRequestModalProps {
  open: boolean;
  onClose: () => void;
}

type Status = "idle" | "sending" | "success" | "error";

export function PhoneRequestModal({ open, onClose }: PhoneRequestModalProps) {
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [feedback, setFeedback] = useState("");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setStatus("idle");
      setFeedback("");
    }
  }, [open]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const organisation = String(data.get("organisation") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const shallConnect = data.get("shallConnect") === "on";

    if (!organisation || !email) {
      setStatus("error");
      setFeedback("Please fill in your organisation name and email address.");
      return;
    }

    const endpoint = siteConfig.phoneFormEndpoint;
    if (!endpoint) {
      // Fallback: open mail client with the details prefilled (no sensitive data exposed).
      const subject = encodeURIComponent(siteConfig.phoneRequestSubject);
      const body = encodeURIComponent(
        `Organisation: ${organisation}\nEmail: ${email}\nShall I connect with you in future?: ${shallConnect ? "Yes" : "No"}`
      );
      window.location.href = `mailto:${siteConfig.email}?subject=${subject}&body=${body}`;
      setStatus("success");
      setFeedback("Your mail app should open with the request ready to send.");
      form.reset();
      return;
    }

    setStatus("sending");
    setFeedback("");

    try {
      // Use no-cors friendly submission for Google Apps Script web apps.
      await fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          organisation,
          email,
          shallConnect: shallConnect ? "Yes" : "No",
          timestamp: new Date().toISOString(),
        }),
      });

      setStatus("success");
      setFeedback("Thanks! Your request has been shared. Aditya will get back to you soon.");
      form.reset();
    } catch {
      setStatus("error");
      setFeedback(
        `Something went wrong. Please email ${siteConfig.email} directly and it will still land.`
      );
    }
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[120] flex items-end justify-center p-4 sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.button
            type="button"
            aria-label="Close phone request form"
            onClick={onClose}
            className="absolute inset-0 bg-[#14102e]/45 backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="phone-modal-title"
            aria-describedby="phone-modal-copy"
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 280, damping: 28 }}
            className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-line-strong bg-surface-solid p-6 shadow-[0_40px_120px_-30px_rgba(30,27,75,0.55)] sm:p-7 powershell:rounded-[3px]"
          >
            <div className="ps-window-bar">phone-request.exe</div>
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full bg-accent/20 blur-3xl"
            />

            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink powershell:rounded-[2px]"
            >
              <X className="h-3.5 w-3.5" />
            </button>

            <div className="relative">
              <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent powershell:rounded-[3px]">
                <Phone className="h-5 w-5" aria-hidden />
              </span>

              <p className="mb-2 font-mono text-[10px] tracking-[0.2em] text-accent uppercase">
                Phone request
              </p>
              <h2 id="phone-modal-title" className="text-2xl font-bold tracking-tight text-ink">
                Request a phone connect.
              </h2>
              <p id="phone-modal-copy" className="mt-2.5 text-sm leading-relaxed text-muted">
                Share your details and Aditya will reach out directly.
              </p>

              <form onSubmit={handleSubmit} className="mt-5 grid gap-3">
                <label className="block">
                  <span className="mb-1.5 block font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase">
                    Organisation name
                  </span>
                  <input
                    name="organisation"
                    type="text"
                    required
                    placeholder="Your organisation"
                    className="w-full rounded-xl border border-line bg-surface-solid px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted/55 transition-colors focus:border-accent/60 focus:outline-none powershell:rounded-[2px]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase">
                    Email address
                  </span>
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@company.com"
                    className="w-full rounded-xl border border-line bg-surface-solid px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted/55 transition-colors focus:border-accent/60 focus:outline-none powershell:rounded-[2px]"
                  />
                </label>

                <label className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 text-sm text-ink-soft powershell:rounded-[2px]">
                  <input
                    name="shallConnect"
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-line accent-[var(--accent)]"
                  />
                  <span className="leading-relaxed">Shall I connect with you in future?</span>
                </label>

                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="group mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-[12.5px] font-semibold text-accent-ink transition-all hover:brightness-110 hover:shadow-[0_14px_34px_-14px_var(--glow)] disabled:cursor-not-allowed disabled:opacity-70 powershell:rounded-[2px]"
                >
                  {status === "sending" ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      Sending
                    </>
                  ) : (
                    <>
                      Submit request
                      <Send className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </>
                  )}
                </button>

                <AnimatePresence>
                  {feedback ? (
                    <motion.p
                      key={feedback}
                      initial={{ opacity: 0, y: -6, height: 0 }}
                      animate={{ opacity: 1, y: 0, height: "auto" }}
                      exit={{ opacity: 0, y: -6, height: 0 }}
                      role="status"
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed powershell:rounded-[2px] ${
                        status === "error"
                          ? "border-red-400/30 bg-red-500/5 text-red-600 powershell:text-red-300"
                          : "border-emerald-400/30 bg-emerald-500/5 text-emerald-700 powershell:text-emerald-300"
                      }`}
                    >
                      {status === "error" ? (
                        <span aria-hidden className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current" />
                      ) : (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                      )}
                      {feedback}
                    </motion.p>
                  ) : null}
                </AnimatePresence>
              </form>

              <p className="mt-4 font-mono text-[8.5px] leading-relaxed tracking-[0.06em] text-muted uppercase">
                Your details are sent privately to Aditya and are not shown publicly.
              </p>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
