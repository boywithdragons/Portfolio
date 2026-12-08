"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Phone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface PhoneRequestModalProps {
  open: boolean;
  onClose: () => void;
}

type Status = "idle" | "sending" | "success" | "error";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PhoneRequestModal({ open, onClose }: PhoneRequestModalProps) {
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [connect, setConnect] = useState<"Yes" | "No">("Yes");
  const [emailError, setEmailError] = useState("");
  const [formError, setFormError] = useState("");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const autoCloseRef = useRef<number | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => setMounted(true), []);

  const resetForm = () => {
    setStatus("idle");
    setEmail("");
    setCompany("");
    setConnect("Yes");
    setEmailError("");
    setFormError("");
    if (autoCloseRef.current) {
      window.clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
    }
  };

  const handleClose = () => {
    resetForm();
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) {
      resetForm();
      return;
    }
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      if (autoCloseRef.current) window.clearTimeout(autoCloseRef.current);
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailError("");
    setFormError("");

    const trimmedEmail = email.trim();
    const trimmedCompany = company.trim();

    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setEmailError("Please enter a valid email address.");
      return;
    }

    const endpoint = process.env.NEXT_PUBLIC_PHONE_FORM_ENDPOINT;
    if (!endpoint) {
      setStatus("error");
      setFormError("Form unavailable right now. Please email adi.mech.32@gmail.com.");
      return;
    }

    setStatus("sending");
    try {
      // text/plain keeps this a simple CORS request (no preflight), while body remains JSON.
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          email: trimmedEmail,
          company: trimmedCompany,
          connect,
        }),
      });

      const data = (await response.json()) as { status?: string };
      if (!response.ok || data?.status !== "ok") {
        throw new Error("Request failed");
      }

      setStatus("success");
      autoCloseRef.current = window.setTimeout(() => {
        handleClose();
      }, 3000);
    } catch {
      setStatus("error");
      setFormError("Something went wrong. Please email adi.mech.32@gmail.com directly.");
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
            aria-label="Close request phone number form"
            onClick={handleClose}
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
              onClick={handleClose}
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
                Direct contact
              </p>
              <h2 id="phone-modal-title" className="text-2xl font-bold tracking-tight text-ink">
                Request Phone Number
              </h2>
              <p id="phone-modal-copy" className="mt-2.5 text-sm leading-relaxed text-muted">
                Aditya will reach out to you directly.
              </p>

              {!process.env.NEXT_PUBLIC_PHONE_FORM_ENDPOINT && status !== "success" ? (
                <div className="mt-6 rounded-2xl border border-red-400/30 bg-red-500/5 px-4 py-4 text-[13px] leading-relaxed text-red-600 powershell:rounded-[2px] powershell:text-red-300">
                  Form unavailable right now. Please email adi.mech.32@gmail.com.
                </div>
              ) : status === "success" ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-6 rounded-2xl border border-emerald-400/30 bg-emerald-500/5 px-4 py-5 text-center powershell:rounded-[2px]"
                >
                  <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 powershell:text-emerald-300">
                    <Check className="h-5 w-5" aria-hidden />
                  </div>
                  <p className="text-[14px] font-semibold text-ink">? Request sent! Aditya will be in touch.</p>
                  <p className="mt-2 font-mono text-[9px] tracking-[0.08em] text-muted uppercase">This window will close automatically.</p>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-5 grid gap-3" noValidate>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase">
                      Your email <span className="text-accent">*</span>
                    </span>
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailError) setEmailError("");
                      }}
                      placeholder="you@company.com"
                      aria-invalid={emailError ? true : undefined}
                      aria-describedby={emailError ? "phone-email-error" : undefined}
                      className={`w-full rounded-xl border bg-surface-solid px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted/55 transition-colors focus:outline-none powershell:rounded-[2px] ${
                        emailError ? "border-red-400/50 focus:border-red-400/70" : "border-line focus:border-accent/60"
                      }`}
                    />
                    {emailError ? (
                      <p id="phone-email-error" role="alert" className="mt-1.5 text-[11px] leading-relaxed text-red-600 powershell:text-red-300">
                        {emailError}
                      </p>
                    ) : null}
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase">
                      Your company
                    </span>
                    <input
                      name="company"
                      type="text"
                      autoComplete="organization"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Company name (optional)"
                      className="w-full rounded-xl border border-line bg-surface-solid px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted/55 transition-colors focus:border-accent/60 focus:outline-none powershell:rounded-[2px]"
                    />
                  </label>

                  <div className="rounded-xl border border-line bg-surface px-3.5 py-3 powershell:rounded-[2px]">
                    <span className="block text-[13px] leading-relaxed text-ink-soft">
                      Shall I connect with you later anytime?
                    </span>
                    <div className="mt-2.5 inline-flex items-center gap-1 rounded-full border border-line bg-surface-solid p-1 powershell:rounded-[2px]">
                      {(["Yes", "No"] as const).map((option) => {
                        const active = connect === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setConnect(option)}
                            aria-pressed={active}
                            className={`min-w-[64px] rounded-full px-3 py-1.5 text-[11px] font-semibold tracking-wide transition-all powershell:rounded-[2px] ${
                              active
                                ? "bg-accent text-accent-ink shadow-[0_8px_20px_-10px_var(--glow)]"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {option.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={status === "sending"}
                    className="group mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-[12.5px] font-semibold text-accent-ink transition-all hover:brightness-110 hover:shadow-[0_14px_34px_-14px_var(--glow)] disabled:cursor-not-allowed disabled:opacity-70 powershell:rounded-[2px]"
                  >
                    {status === "sending" ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        Sending...
                      </>
                    ) : (
                      "Send Request"
                    )}
                  </button>

                  <AnimatePresence>
                    {formError ? (
                      <motion.p
                        key={formError}
                        initial={{ opacity: 0, y: -6, height: 0 }}
                        animate={{ opacity: 1, y: 0, height: "auto" }}
                        exit={{ opacity: 0, y: -6, height: 0 }}
                        role="status"
                        className="rounded-xl border border-red-400/30 bg-red-500/5 px-3 py-2.5 text-[11.5px] leading-relaxed text-red-600 powershell:rounded-[2px] powershell:text-red-300"
                      >
                        {formError}
                      </motion.p>
                    ) : null}
                  </AnimatePresence>
                </form>
              )}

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
