"use client";

import { motion } from "framer-motion";
import { SectionHeading } from "@/components/section-heading";

const principles = [
  {
    title: "PII out before the LLM sees it",
    summary: "Data governance as a first-class product requirement.",
    detail:
      "In the Voice of Customer pipeline and the Enterprise AI Copilot, I strip personal data and secrets from every prompt before it reaches the model. It is a product decision that determines what you can collect, log, and audit.",
  },
  {
    title: "Human approval gates for consequential outputs",
    summary: "AI suggests, humans decide.",
    detail:
      "Any output that affects a real user or decision passes a human approval step first. That choice sets your liability surface, your user trust curve, and your ability to correct the model.",
  },
  {
    title: "Append-only audit trails",
    summary: "If you can't reconstruct what happened, you can't improve it.",
    detail:
      "The Enterprise AI Copilot logs every AI draft, approval, rejection, and edit, which makes failures traceable and gives a Team Lead a real oversight view.",
  },
];

const ease = [0.22, 1, 0.36, 1] as const;

export function ProductThinkingSection() {
  return (
    <section id="product-thinking" aria-labelledby="product-thinking-title" className="relative py-20 sm:py-28">
      <div className="container-page">
        <SectionHeading
          eyebrow="// Product thinking"
          id="product-thinking-title"
          title="PRODUCT THINKING"
          accentWord="THINKING"
          description="How I approach AI product design: three principles I build in before shipping anything."
        />

        <div className="mt-10 grid gap-4 md:grid-cols-3 sm:mt-12">
          {principles.map((item, index) => (
            <motion.article
              key={item.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-70px" }}
              transition={{ duration: 0.55, delay: index * 0.06, ease }}
              className="relative overflow-hidden rounded-[24px] border border-line bg-surface/80 p-5 backdrop-blur-md sm:p-6 powershell:rounded-[3px]"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -top-16 -right-10 h-36 w-36 rounded-full blur-3xl"
                style={{ backgroundColor: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
              />
              <div className="relative">
                <p className="font-mono text-[9px] tracking-[0.16em] text-accent uppercase">
                  Principle {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-3 text-lg font-bold tracking-tight text-ink">{item.title}</h3>
                <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-soft">{item.summary}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-muted">{item.detail}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
