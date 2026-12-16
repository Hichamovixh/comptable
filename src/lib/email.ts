import "server-only";
import { habillerEmail } from "./gabarit-email";

/**
 * Envoi d'emails transactionnels via l'API HTTP de Resend (aucune dépendance).
 * Facultatif : sans RESEND_API_KEY, l'app propose l'envoi depuis la messagerie de l'utilisateur.
 * L'expéditeur doit être sur un domaine vérifié (SPF/DKIM/DMARC), idéalement un sous-domaine dédié.
 * Chaque message part en texte brut et en HTML (même contenu, habillé par gabarit-email.ts : en-tête, pied avec mentions).
 */
export function emailConfigure(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_EXPEDITEUR);
}

export type PieceJointe = { nom: string; contenu: Buffer; type: string };

export async function envoyerEmail(p: {
  a: string;
  sujet: string;
  texte: string;
  repondreA?: string;
  nomExpediteur?: string;
  pieces?: PieceJointe[];
}): Promise<void> {
  const cle = process.env.RESEND_API_KEY;
  const expediteur = process.env.EMAIL_EXPEDITEUR;
  if (!cle || !expediteur) throw new Error("Envoi d'emails non configuré");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.a)) throw new Error("Adresse email du destinataire invalide");

  // « Nom de l'entreprise via App <factures@mail.domaine.fr> » : l'adresse reste celle du domaine vérifié
  const from = p.nomExpediteur ? `${p.nomExpediteur.replace(/[<>"]/g, "").slice(0, 60)} <${expediteur.replace(/^.*<|>.*$/g, "")}>` : expediteur;
  const corps = habillerEmail({ texte: p.texte, nomExpediteur: p.nomExpediteur, repondreA: p.repondreA, site: process.env.NEXT_PUBLIC_SITE_URL });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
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
