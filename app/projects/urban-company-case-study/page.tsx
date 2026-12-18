import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Urban Company - Discovery to Product Validation",
  description:
    "End-to-end AI Product Management case study: VoC discovery, Opportunity Solution Tree, and a rule-based 90-day Home Care Planner MVP.",
};

export default function Page() {
  return (
    <main className="min-h-[100svh] flex items-center justify-center px-6 py-16 bg-[var(--canvas)] text-[var(--ink)]">
      <div className="max-w-xl w-full text-center rounded-[28px] border border-[var(--line)] bg-[var(--surface-solid)] p-10 shadow-[var(--shadow-soft)] powershell:rounded-[4px]">
        <p className="text-5xl mb-5" aria-hidden="true">🧭</p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
          Urban Company Case Study
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[var(--muted)]">
          From customer discovery to product validation &mdash; a unified case study with two live builds:
          the Discovery Dashboard (VoC + Opportunity Solution Tree) and the Home Care Planner MVP.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href="https://boywithdragons.github.io/UC-NL-AI-Product-case-study/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110 transition"
          >
            Open Live Case Study
          </a>
          <a
            href="https://github.com/boywithdragons/UC-NL-AI-Product-case-study"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-full border border-[var(--line-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-soft)] hover:text-[var(--accent)] transition"
          >
            View Source
          </a>
        </div>
        <p className="mt-6 font-mono text-[10px] tracking-[0.16em] uppercase text-[var(--accent)]">
          Discovery Dashboard · Home Care Planner
        </p>
      </div>
    </main>
  );
}
