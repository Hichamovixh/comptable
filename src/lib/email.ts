import "server-only";
import { createHash } from "node:crypto";
import { choisirTransport, formaterExpediteur, type TransportEmail } from "./email-transport";
import { habillerEmail, type HabillageEmail } from "./gabarit-email";
import { supabaseAdmin } from "./supabase/admin";

/**
 * Envoi d'emails transactionnels via l'API HTTP de Resend (aucune dépendance).
 * Facultatif : sans RESEND_API_KEY, l'app propose l'envoi depuis la messagerie de l'utilisateur.
 * L'expéditeur doit être sur un domaine vérifié (SPF/DKIM/DMARC), idéalement un sous-domaine dédié.
 * Chaque message part en texte brut et en HTML (même contenu, habillé par gabarit-email.ts : en-tête, pied avec mentions).
 * Tests : EMAIL_TRANSPORT=journal enregistre les emails dans journal_emails (voir email-transport.ts).
 */
function transport(): TransportEmail {
  return choisirTransport({
    EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_EXPEDITEUR: process.env.EMAIL_EXPEDITEUR,
  });
}

export function emailConfigure(): boolean {
  return transport().type !== "aucun";
}

export type PieceJointe = { nom: string; contenu: Buffer; type: string };

type Email = {
  a: string;
  sujet: string;
  texte: string;
  repondreA?: string;
  nomExpediteur?: string;
  pieces?: PieceJointe[];
  /** Logo et couleur d'accent de l'entreprise expéditrice (version HTML). */
  habillage?: HabillageEmail;
};

/** Transport « journal » : trace complète de l'email (pièces jointes décrites par leur empreinte), aucun envoi. */
async function journaliser(from: string, p: Email): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("journal_emails")
    .insert({
      expediteur: from,
      destinataire: p.a,
      repondre_a: p.repondreA || null,
      sujet: p.sujet.slice(0, 200),
      texte: p.texte,
      pieces: (p.pieces ?? []).map((x) => ({
        nom: x.nom,
        type: x.type,
        taille: x.contenu.length,
        sha256: createHash("sha256").update(x.contenu).digest("hex"),
      })),
    });
  if (error) throw new Error(`Journal des emails : ${error.message}`);
}

export async function envoyerEmail(p: Email): Promise<void> {
  const t = transport();
  if (t.type === "aucun") throw new Error(t.raison);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.a)) throw new Error("Adresse email du destinataire invalide");

  // « Nom de l'entreprise via App <factures@mail.domaine.fr> » : l'adresse reste celle du domaine vérifié
  const from = formaterExpediteur(t.expediteur, p.nomExpediteur);
  if (t.type === "journal") {
    await journaliser(from, p);
    return;
  }
  const corps = habillerEmail({ texte: p.texte, nomExpediteur: p.nomExpediteur, repondreA: p.repondreA, site: process.env.NEXT_PUBLIC_SITE_URL, habillage: p.habillage });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${t.cle}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      from,
      to: [p.a],
      subject: p.sujet.slice(0, 200),
      text: corps.texte,
      html: corps.html,
      reply_to: p.repondreA || undefined,
      attachments: p.pieces?.map((x) => ({ filename: x.nom, content: x.contenu.toString("base64"), content_type: x.type })),
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Envoi refusé par le service d'email (${res.status}) ${detail.slice(0, 200)}`);
  }
}
