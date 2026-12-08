import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Enterprise Customer Support AI Copilot - Live Showcase",
  description: "Live showcase status for Enterprise Customer Support AI Copilot.",
};

export default function Page() {
  return (
    <main className="min-h-[100svh] flex items-center justify-center px-6 py-16 bg-[var(--canvas)] text-[var(--ink)]">
      <div className="max-w-xl w-full text-center rounded-[28px] border border-[var(--line)] bg-[var(--surface-solid)] p-10 shadow-[var(--shadow-soft)] powershell:rounded-[4px]">
        <p className="text-5xl mb-5" aria-hidden="true">??</p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
          Aditya is working on it.
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[var(--muted)]">
          A LinkedIn post URL will be made available in short time.
        </p>
        <p className="mt-6 font-mono text-[10px] tracking-[0.16em] uppercase text-[var(--accent)]">
          Enterprise Customer Support AI Copilot
        </p>
      </div>
    </main>
  );
}
