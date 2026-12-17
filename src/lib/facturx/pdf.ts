/**
 * PDF/A-3b Factur-X : facture lisible + XML CII embarqué (factur-x.xml, AFRelationship Alternative)
 * + métadonnées XMP Factur-X. Module pur Node (PDFKit), sans dépendance Next.js.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { contenuEpc } from "../epc";
import { dateFr, eur } from "../format";
import { ajusterLogo, couleurOu, entetePng, logoCompatiblePdfA } from "../identite";
import { matriceQr } from "../qr";
import type { Client, Entreprise, Facture } from "../types";

export type EntreePdf = {
  facture: Facture;
  emetteur: Entreprise;
  client: Client;
  infos: [string, string][];
  mentions: string[];
  xml: string;
  dossierPolices?: string;
  /** Logo PNG préparé à l'envoi (sans transparence) : ignoré s'il n'est pas compatible PDF/A. */
  logo?: Buffer | null;
  /** Couleur d'accent validée (contraste suffisant sur blanc), sinon noir. */
  couleur?: string | null;
};

const NIVEAU_XMP = "EN 16931";

function xmpFacturX(): string {
  return `
<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
  <fx:DocumentType>INVOICE</fx:DocumentType>
  <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
  <fx:Version>1.0</fx:Version>
  <fx:ConformanceLevel>${NIVEAU_XMP}</fx:ConformanceLevel>
</rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
  <pdfaExtension:schemas>
    <rdf:Bag>
      <rdf:li rdf:parseType="Resource">
        <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
        <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
        <pdfaSchema:prefix>fx</pdfaSchema:prefix>
        <pdfaSchema:property>
          <rdf:Seq>
            <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentFileName</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>Name of the embedded XML invoice file</pdfaProperty:description></rdf:li>
            <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentType</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>INVOICE</pdfaProperty:description></rdf:li>
            <rdf:li rdf:parseType="Resource"><pdfaProperty:name>Version</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>Version of the Factur-X XML schema</pdfaProperty:description></rdf:li>
            <rdf:li rdf:parseType="Resource"><pdfaProperty:name>ConformanceLevel</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>Conformance level of the Factur-X XML</pdfaProperty:description></rdf:li>
          </rdf:Seq>
        </pdfaSchema:property>
      </rdf:li>
    </rdf:Bag>
  </pdfaExtension:schemas>
</rdf:Description>`;
}

const nb = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(n);
/** Les espaces insécables fines d'Intl ne sont pas toutes dans la police : on les normalise. */
const txt = (s: string) => s.replace(/[  ]/g, " ");
/** Texte libre saisi (introduction, conclusion) : sans pictogrammes ni caractères hors du plan de base, absents des polices
 *  (un glyphe manquant rendrait le PDF non conforme PDF/A). */
const libre = (s: string) => txt(s.trim()).replace(/[\u{2600}-\u{27BF}\u{FE0F}\u{200D}]|[\u{10000}-\u{10FFFF}]/gu, "");

export function genererPdfFacturX(p: EntreePdf): Promise<Buffer> {
  const { facture: f, emetteur: e, client: c } = p;
  const polices = p.dossierPolices ?? path.join(process.cwd(), "assets", "polices");
  const avoir = f.type === "avoir";
  const franchise = e.regime_tva === "franchise";
  const nomDoc = avoir ? "Avoir" : f.est_acompte ? "Facture d'acompte" : "Facture";
  const titre = `${nomDoc} ${f.numero}`;
  const date = f.emise_le ? new Date(f.emise_le) : new Date(`${f.date_emission}T12:00:00Z`);

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 42, bottom: 42, left: 42, right: 42 },
    pdfVersion: "1.7",
    subset: "PDF/A-3b",
    lang: "fr-FR",
    tagged: false,
    displayTitle: true,
    bufferPages: true,
    info: {
      Title: titre,
      Author: e.raison_sociale,
      Subject: `${titre} - ${c.nom}`,
      Creator: "Compta",
      Producer: "Compta (PDFKit)",
      Keywords: "Factur-X, EN 16931",
      CreationDate: date,
      ModDate: date,
    },
  });

  doc.registerFont("R", readFileSync(path.join(polices, "LiberationSans-Regular.ttf")));
  doc.registerFont("B", readFileSync(path.join(polices, "LiberationSans-Bold.ttf")));
  doc.appendXML(xmpFacturX());

  const morceaux: Buffer[] = [];
  doc.on("data", (b: Buffer) => morceaux.push(b));
  const fin = new Promise<Buffer>((ok, ko) => {
    doc.on("end", () => ok(Buffer.concat(morceaux)));
    doc.on("error", ko);
  });

  // Pièce jointe XML (AFRelationship = Alternative, profil EN 16931)
  doc.file(Buffer.from(p.xml, "utf-8"), {
    name: "factur-x.xml",
    type: "text/xml",
    description: "Factur-X invoice (EN 16931)",
    creationDate: date,
    modifiedDate: date,
    relationship: "Alternative",
  } as PDFKit.Mixins.PDFAttachmentOptions & { relationship: string });

  const G = 42;
  const L = doc.page.width - 2 * G;
  const NOIR = "#111111";
  const GRIS = "#555555";
  const ACCENT = couleurOu(p.couleur, NOIR);

  // En-tête : logo (proportions conservées, 170 × 60 pt au plus) puis coordonnées de l'émetteur
  let yEmetteur = G;
  const logo = p.logo && logoCompatiblePdfA(p.logo) ? p.logo : null;
  const dimLogo = logo ? entetePng(logo) : null;
  if (logo && dimLogo) {
    const t = ajusterLogo(dimLogo.largeur, dimLogo.hauteur, 170, 60);
    doc.image(logo, G, G, { width: t.largeur, height: t.hauteur });
    yEmetteur = G + t.hauteur + 8;
  }
  doc.fillColor(NOIR).font("B").fontSize(14).text(e.raison_sociale, G, yEmetteur, { width: L / 2 });
  doc.font("R").fontSize(9).fillColor(GRIS);
  for (const l of [e.adresse, `${e.code_postal} ${e.ville}`.trim(), e.email, e.telephone]) if (l) doc.text(l, { width: L / 2 });
  const yGauche = doc.y;

  doc.fillColor(ACCENT).font("B").fontSize(f.est_acompte ? 16 : 20).text(nomDoc.toUpperCase(), G + L / 2, G, { width: L / 2, align: "right" });
  doc.fillColor(NOIR).font("B").fontSize(10).text(`N° ${f.numero}`, { width: L / 2, align: "right" });
  doc.font("R").fontSize(9).text(`Date : ${dateFr(f.date_emission)}`, { width: L / 2, align: "right" });
  for (const [k, v] of p.infos) doc.text(txt(`${k} : ${v}`), { width: L / 2, align: "right" });
  let y = Math.max(yGauche, doc.y) + 16;

  // Client
  const xC = G + L / 2;
  const lignesClient = [
    c.adresse,
    `${c.code_postal} ${c.ville}`.trim(),
    c.pays && c.pays !== "France" ? c.pays : "",
    c.siren ? `SIREN : ${c.siren}` : "",
    c.tva_intra ? `TVA : ${c.tva_intra}` : "",
  ].filter(Boolean);
  const hC = 22 + lignesClient.length * 11;
  doc.roundedRect(xC, y, L / 2, hC, 3).strokeColor("#bbbbbb").lineWidth(0.7).stroke();
  doc.fillColor(NOIR).font("B").fontSize(10).text(c.nom, xC + 8, y + 7, { width: L / 2 - 16 });
  doc.font("R").fontSize(9);
  for (const l of lignesClient) doc.text(l, { width: L / 2 - 16 });
  y += hC + 16;

  if (f.objet) {
    doc.font("B").fontSize(9.5).text("Objet : ", G, y, { continued: true }).font("R").text(f.objet, { width: L });
    y = doc.y + 8;
  }
  if (f.texte_intro?.trim()) {
    doc.font("R").fontSize(9.5).fillColor(NOIR).text(libre(f.texte_intro), G, y, { width: L });
    y = doc.y + 8;
  }

  // Tableau des lignes
  const cols = franchise
    ? [{ t: "Désignation", w: L - 250 }, { t: "Qté", w: 70 }, { t: "PU HT", w: 85 }, { t: "Total HT", w: 95 }]
    : [{ t: "Désignation", w: L - 295 }, { t: "Qté", w: 70 }, { t: "PU HT", w: 80 }, { t: "TVA", w: 50 }, { t: "Total HT", w: 95 }];
  const basPage = doc.page.height - 120;

  const entete = () => {
    let x = G;
    doc.font("B").fontSize(8.5).fillColor(NOIR);
    cols.forEach((col, i) => {
      doc.text(col.t.toUpperCase(), x + 3, y, { width: col.w - 6, align: i === 0 ? "left" : "right" });
      x += col.w;
    });
    y += 13;
    doc.moveTo(G, y).lineTo(G + L, y).strokeColor(ACCENT).lineWidth(1).stroke();
    y += 5;
  };
  entete();

  doc.font("R").fontSize(9);
  for (const l of f.lignes) {
    const totalLigne = Math.round(Number(l.quantite) * Number(l.prix_unitaire_ht) * 100) / 100;
    const cellules = [
      l.designation,
      txt(`${nb(Number(l.quantite))} ${l.unite}`.trim()),
      txt(eur(l.prix_unitaire_ht)),
      ...(franchise ? [] : [txt(`${nb(Number(l.taux_tva))} %`)]),
      txt(eur(totalLigne)),
    ];
    const h = Math.max(...cellules.map((t, i) => doc.heightOfString(t, { width: cols[i].w - 6 }))) + 6;
    if (y + h > basPage) {
      doc.addPage();
      y = G;
      entete();
      doc.font("R").fontSize(9);
    }
    let x = G;
    cellules.forEach((t, i) => {
      doc.fillColor(NOIR).text(t, x + 3, y, { width: cols[i].w - 6, align: i === 0 ? "left" : "right" });
      x += cols[i].w;
    });
    y += h;
    doc.moveTo(G, y - 2).lineTo(G + L, y - 2).strokeColor("#dddddd").lineWidth(0.5).stroke();
  }

  // Totaux
  const totaux: [string, string, boolean][] = [[franchise ? "Total" : "Total HT", eur(f.total_ht), false]];
  if (!franchise) {
    for (const v of f.ventilation_tva.filter((x) => Number(x.taux) > 0)) {
      totaux.push([`TVA ${nb(Number(v.taux))} % (base ${eur(v.base_ht)})`, eur(v.tva), false]);
    }
    totaux.push(["Total TTC", eur(f.total_ttc), true]);
  }
  if (y + totaux.length * 15 + 20 > basPage) {
    doc.addPage();
    y = G;
  }
  y += 8;
  const xT = G + L - 240;
  for (const [k, v, gras] of totaux) {
    if (gras) {
      doc.moveTo(xT, y - 2).lineTo(G + L, y - 2).strokeColor(ACCENT).lineWidth(1).stroke();
      y += 2;
    }
    doc.font(gras ? "B" : "R").fontSize(gras ? 11 : 9.5).fillColor(gras ? ACCENT : NOIR);
    doc.text(txt(k), xT, y, { width: 150 });
    doc.text(txt(v), xT + 150, y, { width: 90, align: "right" });
    y += gras ? 17 : 14;
  }

  // QR code de virement SEPA (EPC) : scanné par l'application bancaire du client
  const epc = !avoir ? contenuEpc({ beneficiaire: e.raison_sociale, iban: e.iban, bic: e.bic, montant: Number(f.total_ttc), reference: String(f.numero) }) : null;
  if (epc) {
    const cote = 74;
    if (y + cote + 20 > basPage) {
      doc.addPage();
      y = G;
    }
    const m = matriceQr(epc);
    const pas = cote / m.taille;
    const yQr = y + 10;
    doc.save().fillColor("#000000");
    for (let j = 0; j < m.taille; j++) {
      for (let i = 0; i < m.taille; i++) if (m.noir(i, j)) doc.rect(G + i * pas, yQr + j * pas, pas, pas);
    }
    doc.fill().restore();
    doc.font("B").fontSize(8.5).fillColor(NOIR).text("Payer par virement", G + cote + 10, yQr + 8, { width: 200 });
    doc.font("R").fontSize(8).fillColor(GRIS).text("Scannez ce code avec votre application bancaire : bénéficiaire, IBAN, montant et référence sont pré-remplis.", { width: 200 });
    y = Math.max(y, yQr + cote);
  }

  if (f.notes) {
    doc.font("R").fontSize(9).fillColor(NOIR).text(f.notes, G, y + 10, { width: L });
    y = doc.y;
  }
  if (f.texte_conclusion?.trim()) {
    doc.font("R").fontSize(9).fillColor(NOIR).text(libre(f.texte_conclusion), G, y + 10, { width: L });
    y = doc.y;
  }

  // Pied : mentions légales
  const pied = [
    ...p.mentions,
    e.iban ? `Règlement par virement - IBAN : ${e.iban}${e.bic ? ` - BIC : ${e.bic}` : ""}` : "",
    [
      `${e.raison_sociale}, ${e.forme_juridique} au capital de ${eur(e.capital)}`,
      `SIREN ${e.siren}`,
      e.rcs_ville ? `RCS ${e.rcs_ville}` : "",
      e.tva_intra && !franchise ? `TVA ${e.tva_intra}` : "",
      e.code_ape ? `APE ${e.code_ape}` : "",
    ].filter(Boolean).join(" - "),
    e.mentions_libres,
    "Facture électronique au format Factur-X (EN 16931) : données structurées jointes (factur-x.xml).",
  ].filter(Boolean).map(txt);
  doc.font("R").fontSize(7.5);
  const BAS = 30; // réserve pour la pagination
  const hPied = pied.reduce((s, l) => s + doc.heightOfString(l, { width: L }) + 1, 0);
  let yPied = doc.page.height - G - BAS - hPied;
  if (yPied < y + 12) {
    doc.addPage();
    yPied = doc.page.height - G - BAS - hPied;
  }
  doc.moveTo(G, yPied - 6).lineTo(G + L, yPied - 6).strokeColor("#bbbbbb").lineWidth(0.5).stroke();
  doc.fillColor(GRIS);
  for (const l of pied) {
    doc.text(l, G, yPied, { width: L, lineBreak: true });
    yPied = doc.y + 1;
  }

  // Pagination (écrite sous la marge basse : on la neutralise pour éviter un saut de page)
  const plage = doc.bufferedPageRange();
  for (let i = 0; i < plage.count; i++) {
    doc.switchToPage(plage.start + i);
    const marge = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("R").fontSize(7.5).fillColor(GRIS)
      .text(`${titre} - page ${i + 1}/${plage.count}`, G, doc.page.height - G + 8, { width: L, align: "right", lineBreak: false });
    doc.page.margins.bottom = marge;
  }
  doc.flushPages();

  doc.end();
  return fin;
}
