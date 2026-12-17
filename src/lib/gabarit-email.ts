/**
 * Habillage des emails transactionnels (module pur) : version HTML sobre, lisible sur mobile et en mode sombre,
 * avec en-tête (entreprise expéditrice) et pied (service utilisé, éditeur), plus le même pied en texte brut.
 * Le contenu rédigé (devis, facture, relance) n'est pas modifié.
 */
import { couleurOu } from "./identite";
import { MARQUE, estACompleter } from "./marque";

export type EmailHabille = { texte: string; html: string };

function echapper(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Texte échappé, adresses http(s) transformées en liens, retours à la ligne conservés. */
function enHtml(texte: string): string {
  return texte
    .split(/(https?:\/\/[^\s<>"']+)/g)
    .map((morceau, i) => {
      if (i % 2 === 1) {
        const url = morceau.replace(/[.,;:!?)]+$/, "");
        const reste = morceau.slice(url.length);
        return `<a href="${echapper(url)}" style="color:#1f5eff;word-break:break-all">${echapper(url)}</a>${echapper(reste)}`;
      }
      return echapper(morceau);
    })
    .join("")
    .replace(/\r?\n/g, "<br>");
}

function paragraphes(texte: string): string {
  return texte
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((p) => `<p style="margin:0 0 14px">${enHtml(p)}</p>`)
    .join("");
}

/** Logo (adresse absolue servie par le site après validation du jeton du document) et couleur d'accent de l'expéditeur. */
export type HabillageEmail = { logoUrl?: string | null; couleur?: string | null };

export function habillerEmail(p: {
  texte: string;
  nomExpediteur?: string;
  repondreA?: string;
  site?: string;
  habillage?: HabillageEmail;
}): EmailHabille {
  const expediteur = p.nomExpediteur?.trim() || MARQUE.nom;
  const accent = couleurOu(p.habillage?.couleur, "#1f5eff");
  const logoUrl = p.habillage?.logoUrl && /^https?:\/\/[^\s"'<>]+$/.test(p.habillage.logoUrl) ? p.habillage.logoUrl : null;
  const logo = logoUrl
    ? `<img src="${echapper(logoUrl)}" alt="${echapper(expediteur)}" height="48" style="display:block;height:48px;max-width:220px;width:auto;border:0;margin:0 0 8px">`
    : "";
  const site = p.site?.replace(/\/+$/, "");
  const editeur = MARQUE.editeur.raisonSociale;

  const piedTexte = [
    p.nomExpediteur ? `Message envoyé par ${expediteur} avec ${MARQUE.nom}${site ? ` (${site})` : ""}.` : `${MARQUE.nom}${site ? ` (${site})` : ""}`,
    p.repondreA ? `Pour répondre à ${expediteur}, répondez simplement à cet email.` : "",
  ].filter(Boolean);

  const piedHtml = [
    p.nomExpediteur
      ? `Message envoyé par ${echapper(expediteur)} avec ${site ? `<a href="${echapper(site)}" style="color:#5d6470">${echapper(MARQUE.nom)}</a>` : echapper(MARQUE.nom)}, logiciel de facturation et de comptabilité.`
      : echapper(MARQUE.accroche),
    p.repondreA ? `Pour répondre à ${echapper(expediteur)}, répondez simplement à cet email.` : "",
    estACompleter(editeur) ? "" : `${echapper(MARQUE.nom)} est édité par ${echapper(editeur)}.`,
  ].filter(Boolean);

  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${echapper(expediteur)}</title>
</head>
<body style="margin:0;padding:0;background:#f6f7f9;color:#16181d;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #dfe3e8;border-radius:8px">
<tr><td style="padding:20px 28px;border-bottom:3px solid ${accent};font-size:18px;font-weight:600;color:#16181d">${logo}${echapper(expediteur)}</td></tr>
<tr><td style="padding:24px 28px 10px;font-size:15px;line-height:1.6;color:#16181d">${paragraphes(p.texte)}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #dfe3e8;font-size:12px;line-height:1.5;color:#5d6470">${piedHtml.join("<br>")}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { texte: `${p.texte.trimEnd()}\n\n--\n${piedTexte.join("\n")}\n`, html };
}
