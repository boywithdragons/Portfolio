import { ContactSection } from "@/components/contact";
import { ExperienceSection } from "@/components/experience";
import { Hero } from "@/components/hero";
import { ProductThinkingSection } from "@/components/product-thinking";
import { ProjectsSection } from "@/components/projects";
import { SiteFooter } from "@/components/site-footer";
import { SkillsSection } from "@/components/skills";

export default function HomePage() {
  return (
    <>
      <main id="main">
        <Hero />
        <ProjectsSection />
        <ProductThinkingSection />
        <SkillsSection />
        <ExperienceSection />
        <ContactSection />
      </main>
      <SiteFooter />
    </>
  );
}
