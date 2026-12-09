"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Loader2, Phone, PhoneCall, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface PhoneRequestModalProps {
  open: boolean;
  onClose: () => void;
  /** When provided, the modal opens directly in the success/unlocked state (no form). */
  unlockedNumber?: string | null;
}

type Status = "idle" | "sending" | "success" | "error";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_PHONE = "+917549237007";
const DISPLAY_PHONE = "+91 75492 37007";
const STORAGE_SUBMITTED = "phone_request_submitted";
const STORAGE_NUMBER = "phone_number_unlocked";

function safeGetLocalStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocalStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function PhoneRequestModal({ open, onClose, unlockedNumber }: PhoneRequestModalProps) {
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [connect, setConnect] = useState<"Yes" | "No">("Yes");
  const [emailError, setEmailError] = useState("");
  const [formError, setFormError] = useState("");
  const [phoneCopied, setPhoneCopied] = useState(false);
  const [revealedNumber, setRevealedNumber] = useState(DISPLAY_PHONE);
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 768;
  });
  const [countdown, setCountdown] = useState(3);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const copyTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const redirectTimerRef = useRef<number | null>(null);
  const hasRedirectedRef = useRef(false);
  const mobileFlowStartedRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => setMounted(true), []);

  const clearCountdown = () => {
    if (countdownIntervalRef.current) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (redirectTimerRef.current) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
  };

  const resetForm = () => {
    setStatus("idle");
    setEmail("");
    setCompany("");
    setConnect("Yes");
    setEmailError("");
    setFormError("");
    setPhoneCopied(false);
    setCountdown(3);
    setRevealedNumber(DISPLAY_PHONE);
    hasRedirectedRef.current = false;
    mobileFlowStartedRef.current = false;
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    clearCountdown();
  };

  const handleClose = () => {
    hasRedirectedRef.current = true;
    clearCountdown();
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    resetForm();
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) {
      resetForm();
      return;
    }

    clearCountdown();
    mobileFlowStartedRef.current = false;
    setEmail("");
    setCompany("");
    setConnect("Yes");
    setEmailError("");
    setFormError("");
    setPhoneCopied(false);
    setCountdown(3);
    hasRedirectedRef.current = false;

    const mobile = window.innerWidth < 768;
    setIsMobile(mobile);

    // If opened as already-unlocked, show success immediately (no form, no fetch).
    if (unlockedNumber) {
      const stored = safeGetLocalStorage(STORAGE_NUMBER) || unlockedNumber || DEFAULT_PHONE;
      setRevealedNumber(stored === DEFAULT_PHONE ? DISPLAY_PHONE : stored);
      setStatus("success");
    } else {
      setRevealedNumber(DISPLAY_PHONE);
      setStatus("idle");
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
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unlockedNumber]);

  // Mobile success behavior: auto-copy + countdown + redirect (only for active success state).
  useEffect(() => {
    const unlocked = status === "success" || !!unlockedNumber;
    if (!open || !unlocked || !isMobile) return;
    if (mobileFlowStartedRef.current) return;
    mobileFlowStartedRef.current = true;

    // Auto-copy on mobile (best effort).
    try {
      navigator.clipboard.writeText(DEFAULT_PHONE).catch(() => {});
    } catch {
      // ignore
    }

    setCountdown(3);
    hasRedirectedRef.current = false;
    clearCountdown();

    countdownIntervalRef.current = window.setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);

    redirectTimerRef.current = window.setTimeout(() => {
      if (hasRedirectedRef.current) return;
      hasRedirectedRef.current = true;
      clearCountdown();
      window.location.href = "tel:+917549237007";
    }, 3000);

    return () => {
      clearCountdown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, status, unlockedNumber, isMobile]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      clearCountdown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyPhone = async () => {
    try {
      await navigator.clipboard.writeText(DEFAULT_PHONE);
      setPhoneCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setPhoneCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setPhoneCopied(false);
    }
  };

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

      safeSetLocalStorage(STORAGE_SUBMITTED, "true");
      safeSetLocalStorage(STORAGE_NUMBER, DEFAULT_PHONE);
      setRevealedNumber(DISPLAY_PHONE);
      setPhoneCopied(false);
      setCountdown(3);
      clearCountdown();
      mobileFlowStartedRef.current = false;
      setStatus("success");
    } catch {
      setStatus("error");
      setFormError("Something went wrong. Please email adi.mech.32@gmail.com directly.");
    }
  };

  if (!mounted) return null;

  const isUnlockedSuccess = status === "success" || (open && !!unlockedNumber);
  const displayNumber = (unlockedNumber && unlockedNumber.trim()) ? (unlockedNumber === DEFAULT_PHONE ? DISPLAY_PHONE : unlockedNumber) : revealedNumber;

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

              {!process.env.NEXT_PUBLIC_PHONE_FORM_ENDPOINT && !isUnlockedSuccess ? (
                <div className="mt-6 rounded-2xl border border-red-400/30 bg-red-500/5 px-4 py-4 text-[13px] leading-relaxed text-red-600 powershell:rounded-[2px] powershell:text-red-300">
                  Form unavailable right now. Please email adi.mech.32@gmail.com.
                </div>
              ) : isUnlockedSuccess ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-6 grid gap-3"
                >
                  <p className="text-[13px] leading-relaxed text-emerald-700 powershell:text-emerald-300">
                    {isMobile ? "✅ Request sent!" : "✅ Request sent! Aditya will be in touch."}
                  </p>

                  {isMobile ? (
                    <>
                      <div className="rounded-2xl border border-line bg-surface-strong px-4 py-5 text-center powershell:rounded-[2px]">
                        <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Phone number</p>
                        <a
                          href="tel:+917549237007"
                          className="mt-3 inline-flex items-center justify-center gap-2 text-2xl font-bold text-ink transition-colors hover:text-accent"
                        >
                          <span aria-hidden>📞</span>
                          <span>{displayNumber}</span>
                        </a>
                        <p className="mt-4 font-mono text-sm text-muted">
                          Redirecting to your dialler in {countdown}…
                        </p>
                        <p className="mt-2 text-[11px] text-muted">Number copied to clipboard.</p>
                      </div>
                      <p className="font-mono text-[9px] leading-relaxed tracking-wide text-muted">
                        This number is shared only with you. Please keep it private.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="rounded-2xl border border-line bg-surface-strong px-4 py-3 powershell:rounded-[2px]">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent powershell:rounded-[2px]">
                            <PhoneCall className="h-5 w-5" aria-hidden />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-[9px] tracking-[0.14em] text-muted uppercase">Phone number</p>
                            <a
                              href="tel:+917549237007"
                              className="mt-0.5 block text-xl font-bold text-ink transition-colors hover:text-accent"
                            >
                              {displayNumber}
                            </a>
                          </div>
                          <button
                            type="button"
                            onClick={copyPhone}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-[9px] tracking-wide text-ink-soft transition-colors hover:border-accent/40 hover:text-accent powershell:rounded-[2px]"
                          >
                            {phoneCopied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                            {phoneCopied ? "Copied!" : "Copy"}
                          </button>
                        </div>
                      </div>

                      <p className="font-mono text-[9px] leading-relaxed tracking-wide text-muted">
                        This number is shared only with you. Please keep it private.
                      </p>
                      <p className="font-mono text-[9px] tracking-wide text-muted opacity-60">
                        Press Esc or click outside to close.
                      </p>
                    </>
                  )}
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
