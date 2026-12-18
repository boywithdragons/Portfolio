import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Urban Company - Discovery to Product Validation",
  description: "Redirecting to the Urban Company case study page.",
};

export default function Page() {
  redirect("/projects/urban-company-case-study/");
}
