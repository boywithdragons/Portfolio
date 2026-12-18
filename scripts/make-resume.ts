import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFArray, PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";
import type { PDFFont, PDFPage } from "pdf-lib";

const root = process.cwd();
const dataDir = path.join(root, "data", "knowledge-base");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(dataDir, file), "utf8")) as T;
}

interface ExperienceRole {
  id: string;
  title: string;
  track: string;
  company: string;
  location: string;
  dateLabel: string;
  summary: string;
  bullets: string[];
  tags: string[];
}

interface SkillCategory {
  label: string;
  skills: { name: string }[];
}

const experience = readJson<{ roles: ExperienceRole[] }>("experience.json");
const profile = readJson<{
  credentials: {
    education: { degree: string; school: string; period: string; status: string }[];
    certifications: string[];
  };
  entries: { id: string; answer: string }[];
}>("profile.json");

// ---------------------------------------------------------------------- //
// Tailored for: Associate Program Manager — Learner Success & Program      //
// Operations. Content reframes real experience toward the JD; no roles or  //
// metrics have been invented.                                              //
// ---------------------------------------------------------------------- //
const contact = {
  name: "Aditya Kumar",
  role: "Associate Program Manager Candidate - Learner Success & Program Operations",
  email: "adi.mech.32@gmail.com",
  phone: "+91 75492 37007",
  location: "Hyderabad, India - Open to Bengaluru (HSR Layout)",
  linkedinLabel: "LinkedIn",
  linkedinUrl: "https://www.linkedin.com/in/boywithdragons/",
  githubLabel: "GitHub",
  githubUrl: "https://github.com/boywithdragons/",
};

const summary =
  "Operations and support professional with 4+ years managing high-volume stakeholder interactions, escalations, and service delivery across global teams and time zones. " +
  "Acted as a primary point of contact for 150–200+ issues monthly via tickets, email, and calls; tracked satisfaction and resolution metrics (NSAT, TAT, MTTR) and used SQL, Excel, Power BI dashboards, and generative-AI insights to spot trends, drive proactive interventions, and improve processes. " +
  "BCA completed (2023-2026); quick to pick up LMS, Zoom, Salesforce, and Slack-style tools; open to Bengaluru WFO, rotational 5-day weeks, and US shift timings. Seeking an Associate Program Manager role in online / executive education.";

const coreCompetencies =
  "Learner Engagement & Experience · Program Delivery & Operations · Cohort Support · Induction & User Enablement · Escalation Management · " +
  "Ticket Resolution TAT · Satisfaction Metrics (CSAT / NPS / NSAT) · Retention & Completion Reporting · Stakeholder, Faculty & Cross-functional Coordination · " +
  "1:1 and Group Interactions · LMS & EdTech Tools (fast learner) · Process Improvement · AI-powered Insights · US / Global Time Zones";

const roleById = (id: string) => experience.roles.find((role) => role.id === id)!;

const tailoredRoles: ExperienceRole[] = [
  {
    ...roleById("wipro"),
    track: "Program Operations · Stakeholder Support · AI Insights",
    bullets: [
      "Act as the primary point of contact for cross-functional teams, translating business questions and internal policies into clear, actionable guidance with generative AI and prompt engineering.",
      "Track and report TAT, NSAT, and MTTR; studied resolution trends and root-cause patterns to bring average resolution time from 8 hours down to 6 hours.",
      "Use SQL and Excel to analyze ticket trends and recurring issue patterns, enabling preventive interventions that cut repeat incidents by 40%.",
      "Build stakeholder dashboards and recurring KPI reports that make service quality, satisfaction, and resolution performance visible to leadership.",
      "Provide infrastructure support across IT operations, coordinating with teams to keep systems stable and users productive.",
    ],
    tags: ["Stakeholder Communication", "Escalation Resolution", "TAT / NSAT", "KPI Dashboards", "Generative AI"],
  },
  {
    ...roleById("ahana"),
    track: "Global Stakeholder Support · Service Operations",
    location: "Electronic City, Bengaluru, India",
    bullets: [
      "Resolved 200+ hardware and software issues monthly for global teams across multiple time zones through tickets, email, and phone — building rapport and resolving concerns with empathy.",
      "Maintained 99.2% SLA compliance by monitoring resolution metrics, reporting consistently, and adhering to process discipline.",
      "Managed IT asset inventory for 5,000+ devices and supported hardware lifecycle planning with structured tracking and reporting.",
      "Improved issue-resolution workflows and reporting visibility with internal teams; prepared daily compliance and support reports.",
    ],
    tags: ["Global Stakeholder Support", "SLA Compliance", "1:1 & Group Interactions", "Process Improvement", "Reporting"],
  },
  {
    ...roleById("vserv"),
    track: "Floor and Remote Support - User Enablement & Training",
    location: "Kolkata, West Bengal, India",
    bullets: [
      "Resolved 150+ technical issues monthly while maintaining strong service quality, documentation standards, and a calm, empathetic approach to user concerns.",
      "Trained junior engineers on documented troubleshooting practices and support workflows — hands-on experience with induction-style enablement and user onboarding.",
      "Supported infrastructure installation and troubleshooting for 500+ users, sustaining average resolution time below 4 hours.",
      "Created recurring compliance and operational reports used by service-management leads for decisions.",
    ],
    tags: ["User Enablement", "Induction & Training", "Documentation", "SLA Support", "Reporting"],
  },
];

const tailoredSkills: SkillCategory[] = [
  {
    label: "Program & Learner Operations",
    skills: [
      { name: "Stakeholder Communication" }, { name: "1:1 & Group Interactions" },
      { name: "Escalation Resolution" }, { name: "Ticket Resolution (TAT)" },
      { name: "CSAT / NSAT Reporting" }, { name: "SLA Compliance" },
      { name: "Process Improvement" }, { name: "User Enablement & Training" },
    ],
  },
  {
    label: "Metrics & Reporting",
    skills: [
      { name: "KPI Dashboards" }, { name: "TAT / MTTR / NSAT" },
      { name: "SQL" }, { name: "Excel" }, { name: "Power BI" },
      { name: "Tableau" }, { name: "DAX" }, { name: "Google Sheets" },
    ],
  },
  {
    label: "AI & Insights",
    skills: [
      { name: "Generative AI" }, { name: "Prompt Engineering" }, { name: "RAG" },
      { name: "ChatGPT" }, { name: "Microsoft Copilot" }, { name: "AI-assisted Trend Detection" },
    ],
  },
  {
    label: "Collaboration Tools",
    skills: [
      { name: "Ticketing Systems" }, { name: "Email & Phone Support" },
      { name: "Cross-functional Coordination" }, { name: "Documentation" },
      { name: "LMS / Zoom / Salesforce / Slack (fast learner)" },
    ],
  },
  {
    label: "Languages & Web",
    skills: [
      { name: "Python" }, { name: "SQL" }, { name: "JavaScript" },
      { name: "TypeScript" }, { name: "HTML5" }, { name: "CSS3" },
    ],
  },
];


const selectedProjects = [
  {
    title: "Urban Company - From Customer Discovery to Product Validation",
    meta: "2026 | Product Discovery | Gemini | React/Vite | Node.js | Apify | Google Sheets",
    detail: "End-to-end AI PM case study: multi-source VoC discovery (YouTube, Reddit, Play, App Store + internal docs) synthesized with Gemini into an Opportunity Solution Tree, plus a rule-based 90-day Home Care Planner MVP. Two live builds, one story.",
  },
  {
    title: "RAG based ChatBot for Mutual Funds",
    meta: "2025 | Python | RAG | ChromaDB | Groq | Streamlit",
    detail: "A facts-only RAG assistant over 5 HDFC mutual fund schemes - answers in <=3 sentences, cites one source, and refuses to advise. 72/72 eval questions passed.",
  },
  {
    title: "Enterprise Customer Support AI Copilot",
    meta: "2026 | Python | FastAPI | React | SQLite",
    detail: "PRD-driven prototype: grounded draft replies, PII masking, human approval gate, and an append-only audit trail. Includes RICE-scored feature backlog.",
  },
  {
    title: "Fake News Detection with ML",
    meta: "2024 | Python | Scikit-learn | NLP | Pandas",
    detail: "End-to-end fake news classifier with TF-IDF, multiple model comparison, and a production-ready Python script alongside the Jupyter notebook.",
  },
];
const A4 = { width: 595.28, height: 841.89 };
const margin = 44;
const bottomLimit = 56;

// Standard PDF fonts drop en/em dashes; normalise them for reliable ATS parsing.
const clean = (text: string) =>
  text.replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u2026/g, "...").replace(/\u00a0/g, " ");

const drawText = (
  page: PDFPage,
  text: string,
  options: Parameters<PDFPage["drawText"]>[1],
) => page.drawText(clean(text), options);

const color = {
  ink: rgb(0.118, 0.106, 0.294),
  body: rgb(0.255, 0.231, 0.416),
  muted: rgb(0.384, 0.361, 0.537),
  accent: rgb(0.427, 0.157, 0.851),
  accent2: rgb(0.859, 0.153, 0.475),
  gold: rgb(0.706, 0.325, 0.035),
  line: rgb(0.918, 0.902, 0.984),
  white: rgb(1, 1, 1),
  soft: rgb(0.937, 0.929, 0.996),
};

async function main() {
  const doc = await PDFDocument.create();
  doc.setTitle("Aditya Kumar — Associate Program Manager Resume");
  doc.setAuthor("Aditya Kumar");
  doc.setSubject("Associate Program Manager · Learner Success & Program Operations");
  doc.setKeywords([
    "Associate Program Manager", "Learner Success", "Program Operations", "Online Education",
    "Executive Education", "EdTech", "Customer Success", "Learner Engagement", "Cohort Support",
    "Induction", "Escalation Resolution", "Ticket Resolution TAT", "CSAT", "NPS", "Retention",
    "Completion Rate", "SLA Compliance", "Stakeholder Management", "LMS", "Zoom", "Salesforce",
    "Slack", "US Time Zones", "Generative AI", "Data Analytics", "SQL", "Power BI", "Python",
  ]);
  doc.setCreator("Portfolio OS resume generator");
  doc.setProducer("pdf-lib");

  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
  };

  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  let y = 0;
  let pageNumber = 1;

  const addPage = () => {
    page = doc.addPage([A4.width, A4.height]);
    pageNumber += 1;
    y = A4.height - margin - 10;
    drawText(page,contact.name, {
      x: margin,
      y: A4.height - 40,
      size: 8,
      font: fonts.bold,
      color: color.muted,
    });
    drawText(page,contact.role, {
      x: A4.width - margin - fonts.regular.widthOfTextAtSize(clean(contact.role), 8),
      y: A4.height - 40,
      size: 8,
      font: fonts.regular,
      color: color.muted,
    });
    page.drawLine({
      start: { x: margin, y: A4.height - 48 },
      end: { x: A4.width - margin, y: A4.height - 48 },
      thickness: 0.6,
      color: color.line,
    });
  };

  const ensure = (needed: number) => {
    if (y - needed < bottomLimit) addPage();
  };

  const wrap = (text: string, font: PDFFont, size: number, width: number) => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > width && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  const paragraph = (
    text: string,
    options: {
      size?: number;
      font?: PDFFont;
      color?: ReturnType<typeof rgb>;
      x?: number;
      width?: number;
      lineHeight?: number;
      gapAfter?: number;
    } = {},
  ) => {
    const size = options.size ?? 8.8;
    const font = options.font ?? fonts.regular;
    const tint = options.color ?? color.body;
    const x = options.x ?? margin;
    const width = options.width ?? A4.width - margin * 2;
    const lineHeight = options.lineHeight ?? size * 1.42;
    const lines = wrap(text, font, size, width);
    ensure(lines.length * lineHeight + (options.gapAfter ?? 0));
    for (const line of lines) {
      drawText(page,line, { x, y, size, font, color: tint });
      y -= lineHeight;
    }
    if (options.gapAfter) y -= options.gapAfter;
  };

  const section = (title: string) => {
    ensure(34);
    y -= 6;
    drawText(page,title.toUpperCase(), {
      x: margin,
      y,
      size: 9,
      font: fonts.bold,
      color: color.accent,
    });
    const labelWidth = fonts.bold.widthOfTextAtSize(title.toUpperCase(), 9);
    page.drawLine({
      start: { x: margin + labelWidth + 10, y: y + 3 },
      end: { x: A4.width - margin, y: y + 3 },
      thickness: 0.7,
      color: color.line,
    });
    y -= 14;
  };

  const bullet = (text: string) => {
    const size = 8.6;
    const x = margin + 12;
    const width = A4.width - margin * 2 - 12;
    const lineHeight = size * 1.4;
    const lines = wrap(text, fonts.regular, size, width);
    ensure(lines.length * lineHeight);
    page.drawCircle({ x: margin + 3.5, y: y + 3.3, size: 1.5, color: color.gold });
    for (const line of lines) {
      drawText(page,line, { x, y, size, font: fonts.regular, color: color.body });
      y -= lineHeight;
    }
    y -= 1.4;
  };

  // ------------------------------------------------------------------ //
  // Header banner                                                       //
  // ------------------------------------------------------------------ //
  const bannerHeight = 118;
  page.drawRectangle({
    x: 0,
    y: A4.height - bannerHeight,
    width: A4.width,
    height: bannerHeight,
    color: color.ink,
  });
  page.drawRectangle({
    x: 0,
    y: A4.height - bannerHeight,
    width: A4.width,
    height: 4,
    color: color.accent,
  });
  page.drawCircle({
    x: A4.width - 68,
    y: A4.height - 34,
    size: 54,
    color: rgb(0.337, 0.235, 0.729),
    opacity: 0.35,
  });
  page.drawCircle({
    x: A4.width - 22,
    y: A4.height - 108,
    size: 30,
    color: rgb(0.859, 0.153, 0.475),
    opacity: 0.22,
  });

  drawText(page,contact.name, {
    x: margin,
    y: A4.height - 52,
    size: 25,
    font: fonts.bold,
    color: color.white,
  });
  drawText(page,contact.role, {
    x: margin,
    y: A4.height - 70,
    size: 10,
    font: fonts.regular,
    color: rgb(0.867, 0.847, 1),
  });
  drawText(page,"4+ years · Stakeholder Support · Program Operations · CSAT / TAT · SQL · Power BI · AI Insights", {
    x: margin,
    y: A4.height - 84,
    size: 8,
    font: fonts.mono,
    color: rgb(0.749, 0.714, 0.965),
  });

  const contactLine = `${contact.email}   ·   ${contact.phone}   ·   ${contact.location}`;
  drawText(page,contactLine, {
    x: margin,
    y: A4.height - 104,
    size: 8,
    font: fonts.regular,
    color: rgb(0.867, 0.847, 1),
  });
  // Clickable LinkedIn / GitHub labels (text hyperlinks, not full URLs)
  const linkSep = "   -   ";
  const linkedinWidth = fonts.regular.widthOfTextAtSize(contact.linkedinLabel, 8);
  const githubWidth = fonts.regular.widthOfTextAtSize(contact.githubLabel, 8);
  const sepWidth = fonts.regular.widthOfTextAtSize(linkSep, 8);
  const totalLinkWidth = linkedinWidth + sepWidth + githubWidth;
  const linkX = A4.width - margin - totalLinkWidth;
  const linkY = A4.height - 104;
  drawText(page, contact.linkedinLabel, {
    x: linkX, y: linkY, size: 8, font: fonts.regular, color: rgb(0.749, 0.714, 0.965),
  });
  page.drawLine({ start: { x: linkX, y: linkY - 1.2 }, end: { x: linkX + linkedinWidth, y: linkY - 1.2 }, thickness: 0.4, color: rgb(0.749, 0.714, 0.965) });
  drawText(page, linkSep, { x: linkX + linkedinWidth, y: linkY, size: 8, font: fonts.regular, color: rgb(0.749, 0.714, 0.965) });
  drawText(page, contact.githubLabel, { x: linkX + linkedinWidth + sepWidth, y: linkY, size: 8, font: fonts.regular, color: rgb(0.749, 0.714, 0.965) });
  page.drawLine({ start: { x: linkX + linkedinWidth + sepWidth, y: linkY - 1.2 }, end: { x: linkX + linkedinWidth + sepWidth + githubWidth, y: linkY - 1.2 }, thickness: 0.4, color: rgb(0.749, 0.714, 0.965) });
  const addLinkAnnotation = (url: string, x: number, yPos: number, w: number, h: number) => {
    const link = doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [x, yPos - 1.5, x + w, yPos + h],
        Border: [0, 0, 0],
        A: { S: "URI", URI: url },
      }),
    );
    const annotsKey = PDFName.of("Annots");
    const existing = page.node.get(annotsKey);
    if (existing && existing instanceof PDFArray) { existing.push(link); }
    else { page.node.set(annotsKey, doc.context.obj([link])); }
  };
  addLinkAnnotation(contact.linkedinUrl, linkX, linkY, linkedinWidth, 9);
  addLinkAnnotation(contact.githubUrl, linkX + linkedinWidth + sepWidth, linkY, githubWidth, 9);

  y = A4.height - bannerHeight - 24;

  // ------------------------------------------------------------------ //
  // Summary                                                             //
  // ------------------------------------------------------------------ //
  section("Professional Summary");
  paragraph(summary, { gapAfter: 4 });

  section("Core Competencies");
  paragraph(coreCompetencies, { size: 8.3, gapAfter: 4 });

  // ------------------------------------------------------------------ //
  // Experience                                                          //
  // ------------------------------------------------------------------ //
  section("Professional Experience");

  tailoredRoles.forEach((role, index) => {
    ensure(74);
    drawText(page,role.title, {
      x: margin,
      y,
      size: 10.5,
      font: fonts.bold,
      color: color.ink,
    });
    const dateWidth = fonts.bold.widthOfTextAtSize(role.dateLabel, 7.4);
    drawText(page,role.dateLabel, {
      x: A4.width - margin - dateWidth,
      y: y + 1,
      size: 7.4,
      font: fonts.bold,
      color: color.gold,
    });
    y -= 12;

    const company = `${role.company} · ${role.location}`;
    drawText(page,company, {
      x: margin,
      y,
      size: 8.4,
      font: fonts.bold,
      color: color.accent,
    });
    y -= 10;
    drawText(page,role.track, {
      x: margin,
      y,
      size: 8,
      font: fonts.italic,
      color: color.muted,
    });
    y -= 11;

    role.bullets.forEach(bullet);
    drawText(page,role.tags.join("  ·  "), {
      x: margin,
      y,
      size: 7.2,
      font: fonts.mono,
      color: color.muted,
    });
    y -= 16;

    if (index < tailoredRoles.length - 1) {
      ensure(10);
      page.drawLine({
        start: { x: margin, y: y + 5 },
        end: { x: A4.width - margin, y: y + 5 },
        thickness: 0.5,
        color: color.line,
      });
      y -= 6;
    }
  });

  // Force page 2 for Technical Skills so page 1 ends cleanly at Experience.
  addPage();

  // ------------------------------------------------------------------ //
  // Skills                                                              //
  // ------------------------------------------------------------------ //
  section("Technical Skills");
  {
    const labelSize = 8.2;
    const labelColWidth = Math.max(...tailoredSkills.map((c) => fonts.bold.widthOfTextAtSize(`${c.label}:`, labelSize))) + 10;
    tailoredSkills.forEach((category) => {
      ensure(16);
      const label = `${category.label}:`;
      drawText(page, label, { x: margin, y, size: labelSize, font: fonts.bold, color: color.ink });
      const rest = category.skills.map((skill) => skill.name).join("  -  ");
      const lines = wrap(rest, fonts.regular, labelSize, A4.width - margin * 2 - labelColWidth);
      lines.forEach((line, lineIndex) => {
        drawText(page, line, {
          x: margin + labelColWidth,
          y: y - lineIndex * 10.8,
          size: labelSize,
          font: fonts.regular,
          color: color.body,
        });
      });
      y -= Math.max(lines.length, 1) * 10.8 + 3;
    });
  }

  // ------------------------------------------------------------------ //
  // Selected Projects                                                   //
  // ------------------------------------------------------------------ //
  section("Selected Projects");
  selectedProjects.forEach((project, index) => {
    ensure(34);
    drawText(page, project.title, { x: margin, y, size: 9.2, font: fonts.bold, color: color.ink });
    const metaWidth = fonts.regular.widthOfTextAtSize(clean(project.meta), 7.2);
    drawText(page, project.meta, {
      x: A4.width - margin - metaWidth,
      y: y + 1,
      size: 7.2,
      font: fonts.regular,
      color: color.muted,
    });
    y -= 11;
    paragraph(project.detail, { size: 8.2, x: margin, width: A4.width - margin * 2, gapAfter: index === selectedProjects.length - 1 ? 2 : 6 });
  });

  // ------------------------------------------------------------------ //
  // Education & certifications                                          //
  // ------------------------------------------------------------------ //
  section("Education");
  profile.credentials.education.forEach((item) => {
    ensure(24);
    drawText(page, item.degree, { x: margin, y, size: 8.8, font: fonts.bold, color: color.ink });
    const period = `${item.period} - ${item.status}`;
    drawText(page, period, {
      x: A4.width - margin - fonts.regular.widthOfTextAtSize(clean(period), 7.3),
      y: y + 1,
      size: 7.3,
      font: fonts.regular,
      color: color.muted,
    });
    y -= 10.5;
    drawText(page, item.school, { x: margin, y, size: 8.2, font: fonts.regular, color: color.body });
    y -= 12;
  });

  section("Certifications");
  const certs = profile.credentials.certifications;
  const half = Math.ceil(certs.length / 2);
  const columnWidth = (A4.width - margin * 2 - 12) / 2;
  const leftCerts = certs.slice(0, half);
  const rightCerts = certs.slice(half);
  ensure(leftCerts.length * 11.5 + 6);

  const renderCertColumn = (items: string[], x: number, startY: number) => {
    let cursor = startY;
    items.forEach((cert) => {
      const lines = wrap(cert, fonts.regular, 7.8, columnWidth - 10);
      page.drawCircle({ x: x + 3, y: cursor + 2.8, size: 1.4, color: color.gold });
      lines.forEach((line) => {
        drawText(page,line, { x: x + 9, y: cursor, size: 7.8, font: fonts.regular, color: color.body });
        cursor -= 10;
      });
      cursor -= 1.5;
    });
    return cursor;
  };

  const leftY = renderCertColumn(leftCerts, margin, y);
  const rightY = renderCertColumn(rightCerts, margin + columnWidth + 12, y);
  y = Math.min(leftY, rightY) - 4;

  // Footer on every page
  const pages = doc.getPages();
  pages.forEach((currentPage, index) => {
    currentPage.drawLine({
      start: { x: margin, y: 40 },
      end: { x: A4.width - margin, y: 40 },
      thickness: 0.5,
      color: color.line,
    });
    currentPage.drawText(`${contact.name} - Resume`, {
      x: margin,
      y: 30,
      size: 7,
      font: fonts.regular,
      color: color.muted,
    });
    const pageLabel = `${index + 1} / ${pages.length}`;
    currentPage.drawText(pageLabel, {
      x: A4.width - margin - fonts.regular.widthOfTextAtSize(pageLabel, 7),
      y: 30,
      size: 7,
      font: fonts.regular,
      color: color.muted,
    });
  });

  const bytes = await doc.save();
  const output = path.join(root, "public", "resume.pdf");
  writeFileSync(output, bytes);
  console.log(`Resume written to ${output} (${pages.length} page${pages.length === 1 ? "" : "s"})`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
