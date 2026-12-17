import assert from "node:assert/strict";
import { test } from "node:test";
import { genererCII } from "./facturx/cii";
import {
  PALETTE_ACCENT,
  ajusterLogo,
  conditionsPaiement,
  contrasteSurBlanc,
  couleurOu,
  detecterTypeImage,
  entetePng,
  identiteDepuisLigne,
  mentionEscompte,
  normaliserHex,
  validerCouleurAccent,
  validerEscompte,
  versionLogo,
} from "./identite";
import { mentionsFacture } from "./mentions";
import type { Client, Entreprise, Facture } from "./types";

test("couleur d'accent : palette accessible, format et contraste contrôlés", () => {
  for (const c of PALETTE_ACCENT) assert.ok(contrasteSurBlanc(c.hex) >= 4.5, `${c.nom} : ${contrasteSurBlanc(c.hex)}`);
  assert.equal(contrasteSurBlanc("#000000"), 21);
  assert.equal(contrasteSurBlanc("#ffffff"), 1);
  // Même calcul que contraste_sur_blanc() en SQL (scénario 200)
  assert.equal(contrasteSurBlanc("#1e3a8a"), 10.36);
  assert.equal(contrasteSurBlanc("#ff0000"), 4);
  assert.equal(normaliserHex("#1E3A8A"), "#1e3a8a");
  assert.equal(normaliserHex("13a"), "#1133aa");
  assert.equal(normaliserHex("bleu"), null);
  assert.equal(validerCouleurAccent(""), null);
  assert.equal(validerCouleurAccent(" #0F766E "), "#0f766e");
  assert.throws(() => validerCouleurAccent("#ffcc00"), /trop claire/);
  assert.throws(() => validerCouleurAccent("#ff0000"), /4,00:1/);
  assert.throws(() => validerCouleurAccent("red"), /hexadécimal/);
  // Gabarits : une couleur invalide ou trop claire n'est jamais appliquée
  assert.equal(couleurOu("#ffff00", "#000000"), "#000000");
  assert.equal(couleurOu("javascript:alert(1)", "#000000"), "#000000");
  assert.equal(couleurOu(null, "#111111"), "#111111");
  assert.equal(couleurOu("#9f1239", "#000000"), "#9f1239");
});

test("logo : type réel par signature d'octets, en-tête PNG et transparence", () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  assert.equal(detecterTypeImage(png), "png");
  assert.equal(detecterTypeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
  // Un faux « logo.png » (texte, SVG, GIF…) est refusé quel que soit son nom
  assert.equal(detecterTypeImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  assert.equal(detecterTypeImage(Buffer.from("474946383961", "hex")), null);
  assert.equal(detecterTypeImage(Buffer.alloc(0)), null);

  const ihdr = (typeCouleur: number, trns = false) => {
    const blocs = [Buffer.from("89504e470d0a1a0a", "hex")];
    const donnees = Buffer.alloc(13);
    donnees.writeUInt32BE(300, 0);
    donnees.writeUInt32BE(120, 4);
    donnees[8] = 8;
    donnees[9] = typeCouleur;
    const bloc = (type: string, d: Buffer) => {
      const l = Buffer.alloc(4);
      l.writeUInt32BE(d.length);
      return Buffer.concat([l, Buffer.from(type, "latin1"), d, Buffer.alloc(4)]);
    };
    blocs.push(bloc("IHDR", donnees));
    if (trns) blocs.push(bloc("tRNS", Buffer.from([0, 0])));
    blocs.push(bloc("IDAT", Buffer.alloc(2)), bloc("IEND", Buffer.alloc(0)));
    return Buffer.concat(blocs);
  };
  assert.deepEqual(entetePng(ihdr(2)), { largeur: 300, hauteur: 120, transparence: false });
  assert.equal(entetePng(ihdr(6))?.transparence, true);
  assert.equal(entetePng(ihdr(4))?.transparence, true);
  assert.equal(entetePng(ihdr(2, true))?.transparence, true);
  assert.equal(entetePng(Buffer.from([0xff, 0xd8, 0xff])), null);

  assert.deepEqual(ajusterLogo(1000, 400, 170, 60), { largeur: 150, hauteur: 60 });
  assert.deepEqual(ajusterLogo(100, 100, 170, 60), { largeur: 60, hauteur: 60 });
  assert.deepEqual(ajusterLogo(0, 10, 170, 60), { largeur: 0, hauteur: 0 });
  assert.equal(versionLogo(null), "0");
  assert.equal(versionLogo("2026-12-17T10:00:00Z"), "1797501600");
});

test("conditions de paiement : escompte toujours mentionné, mode de règlement", () => {
  assert.equal(mentionEscompte(0, 0), "Pas d'escompte pour paiement anticipé.");
  assert.equal(mentionEscompte(undefined, undefined), "Pas d'escompte pour paiement anticipé.");
  assert.equal(mentionEscompte(2, 0), "Pas d'escompte pour paiement anticipé.");
  assert.equal(mentionEscompte(1.5, 10), "Escompte de 1,5 % pour paiement sous 10 jours à compter de la date de facture.");
  assert.equal(conditionsPaiement(30, ""), "Paiement à 30 jours");
  assert.equal(conditionsPaiement(45, "virement"), "Paiement à 45 jours par virement bancaire");
  assert.equal(conditionsPaiement(30, "inconnu"), "Paiement à 30 jours");
  assert.deepEqual(validerEscompte(2, 8), { escompte_taux: 2, escompte_jours: 8 });
  assert.deepEqual(validerEscompte(0, 15), { escompte_taux: 0, escompte_jours: 0 });
  assert.throws(() => validerEscompte(2, 0), /délai/);
  assert.throws(() => validerEscompte(25, 8), /taux/);
  assert.throws(() => validerEscompte(-1, 8), /taux/);

  const ligne = identiteDepuisLigne({ escompte_taux: "2.00", escompte_jours: 8, mode_reglement: "cheque", couleur_accent: "#ffff00", logo_chemin: "" });
  assert.equal(ligne.escompte_taux, 2);
  assert.equal(ligne.mode_reglement, "cheque");
  assert.equal(ligne.couleur_accent, null, "couleur trop claire ignorée");
  assert.equal(ligne.logo_chemin, null);
  assert.equal(identiteDepuisLigne(null).intro_facture, "");
});

test("mentions légales : escompte et mode figés dans la facture, présents dans le PDF et le XML", () => {
  const e = {
    raison_sociale: "HD Conseil", siren: "552032534", tva_intra: "FR33552032534", adresse: "1 rue", code_postal: "75002", ville: "Paris",
    email: "a@b.fr", iban: "", regime_tva: "reel_simplifie", tva_sur_debits: false, delai_paiement_jours: 30,
    taux_penalites: "3 fois le taux d'intérêt légal",
  } as Entreprise;
  const c = { nom: "ACME", est_professionnel: true, siren: "732829320", tva_intra: "", adresse: "", code_postal: "", ville: "", pays: "France", email: "" } as Client;
  const f = {
    type: "facture", numero: "FA-2026-0001", statut: "emise", date_emission: "2026-11-20", date_echeance: "2026-12-20",
    date_prestation: "", nature: "services", objet: "", notes: "", total_ht: 100, total_tva: 20, total_ttc: 120,
    lignes: [{ designation: "A", quantite: 1, unite: "u", prix_unitaire_ht: 100, taux_tva: 20 }],
    ventilation_tva: [{ taux: 20, base_ht: 100, tva: 20 }], escompte_taux: 2, escompte_jours: 8, mode_reglement: "virement",
  } as Facture;
  const { mentions } = mentionsFacture(f, e, c, null);
  assert.ok(mentions.includes("Paiement à 30 jours par virement bancaire. Escompte de 2 % pour paiement sous 8 jours à compter de la date de facture."));
  assert.ok(mentions.some((m) => /pénalités/.test(m)), "pénalités toujours présentes");
  assert.ok(mentions.some((m) => /40 €/.test(m)), "indemnité forfaitaire toujours présente");
  const xml = genererCII({ facture: f, emetteur: e, client: c, origine: null });
  assert.match(xml, /<ram:Content>Escompte de 2 % pour paiement sous 8 jours à compter de la date de facture\.<\/ram:Content><ram:SubjectCode>AAB<\/ram:SubjectCode>/);
  assert.match(xml, /<ram:Description>Paiement à 30 jours par virement bancaire<\/ram:Description>/);
  // Sans réglage : mentions d'origine inchangées
  const neutre = mentionsFacture({ ...f, escompte_taux: undefined, escompte_jours: undefined, mode_reglement: undefined }, e, c, null);
  assert.ok(neutre.mentions.includes("Paiement à 30 jours. Pas d'escompte pour paiement anticipé."));
  // Avoir : mention d'escompte standard
  assert.ok(mentionsFacture({ ...f, type: "avoir" }, e, c, null).mentions.includes("Pas d'escompte pour paiement anticipé."));
});
