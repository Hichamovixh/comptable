import "server-only";
import { headers } from "next/headers";
import { adresseSite } from "./adresse-site";

/** URL publique du site : NEXT_PUBLIC_SITE_URL, obligatoire en production (erreur explicite sinon). */
export async function origine(): Promise<string> {
  const production = process.env.NODE_ENV === "production";
  if (process.env.NEXT_PUBLIC_SITE_URL || production) return adresseSite(process.env.NEXT_PUBLIC_SITE_URL, production);
  const h = await headers();
  return adresseSite(undefined, false, { hote: h.get("x-forwarded-host") ?? h.get("host"), proto: h.get("x-forwarded-proto") });
}

/** Adresse IP du visiteur (preuve d'acceptation d'un devis). */
export async function ipVisiteur(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64);
}
