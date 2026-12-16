import type { MetadataRoute } from "next";
import { urlAbsolue, urlSite } from "@/lib/vitrine";

const PAGES_PUBLIQUES: { chemin: string; priorite: number; frequence: "weekly" | "monthly" | "yearly" }[] = [
  { chemin: "/", priorite: 1, frequence: "weekly" },
  { chemin: "/tarifs", priorite: 0.9, frequence: "monthly" },
  { chemin: "/inscription", priorite: 0.6, frequence: "yearly" },
  { chemin: "/legal/mentions-legales", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/conditions", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/cgu", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/cgv", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/confidentialite", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/sous-traitance", priorite: 0.2, frequence: "yearly" },
  { chemin: "/legal/cookies", priorite: 0.2, frequence: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = urlSite();
  return PAGES_PUBLIQUES.map((p) => ({ url: urlAbsolue(p.chemin, base), changeFrequency: p.frequence, priority: p.priorite }));
}
