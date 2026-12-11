import "server-only";
import { headers } from "next/headers";

/** URL publique du site (variable NEXT_PUBLIC_SITE_URL en production, sinon en-têtes de la requête). */
export async function origine(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  const hote = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (hote.startsWith("localhost") ? "http" : "https");
  return `${proto}://${hote}`;
}

/** Adresse IP du visiteur (preuve d'acceptation d'un devis). */
export async function ipVisiteur(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64);
}
