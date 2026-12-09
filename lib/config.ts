/**
 * Central site configuration.
 * Update these values (and the files in data/knowledge-base) to make the
 * portfolio yours. Everything else on the page reads from here or the KB.
 */
export const siteConfig = {
  name: "Aditya Kumar",
  firstName: "Aditya",
  role: "AI Product Manager & Builder",
  greeting: "Hey, I'm Aditya",
  intro:
    "I design and build AI products grounded in real operational problems, from RAG pipelines and LLM workflows to PRDs and human-in-the-loop systems. AI PM by orientation, engineer by practice.",
  location: "Hyderabad, Telangana, India",
  timezone: "IST · UTC+5:30",
  email: "adi.mech.32@gmail.com",
  /** WhatsApp username link — no phone number is shipped in the client bundle. */
  whatsapp: "https://wa.me/boywithdragons",
  /** Subject used by the “Request phone number” action. */
  phoneRequestSubject: "Phone number request",
  resumePath: "/resume.pdf",
  socials: {
    github: "https://github.com/boywithdragons/",
    linkedin: "https://www.linkedin.com/in/boywithdragons/",
  },
  /** Optional: create a free Web3Forms key to receive the contact form by email. */
  web3formsKey: process.env.NEXT_PUBLIC_WEB3FORMS_KEY ?? "",
  /**
   * Google Apps Script web app endpoint that appends phone-number requests to the private Google Sheet.
   * Set via NEXT_PUBLIC_PHONE_FORM_ENDPOINT (injected from GitHub Secret at build time). Do NOT put the sheet link here.
   */
  phoneFormEndpoint: process.env.NEXT_PUBLIC_PHONE_FORM_ENDPOINT ?? "",
} as const;

/** Prefix public assets when the site is hosted under a GitHub Pages repo path. */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function asset(path: string): string {
  if (!path.startsWith("/")) return path;
  return `${basePath}${path}`;
}

export function absoluteUrl(path: string): string {
  return `${basePath}${path.startsWith("/") ? path : `/${path}`}`;
}
