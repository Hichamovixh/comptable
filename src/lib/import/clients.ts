/** Import CSV des clients : colonnes attendues, contrôles ligne par ligne, dédoublonnage (module pur). */
import { cleNom, erreurFormule, formuleTableur, sirenValide, valeur, type ChampImport, type Correspondance, type LigneAnalysee } from "./csv";

export const CHAMPS_CLIENTS: ChampImport[] = [
  {
    cle: "nom",
    libelle: "Nom / raison sociale",
    obligatoire: true,
    synonymes: ["raison sociale", "nom", "client", "societe", "denomination", "entreprise", "nom client", "name", "company", "nom complet", "intitule"],
  },
  { cle: "siren", libelle: "SIREN (ou SIRET)", synonymes: ["siren", "siret", "numero siren", "numero siret", "identifiant"] },
  { cle: "tva_intra", libelle: "N° TVA intracommunautaire", synonymes: ["tva intracommunautaire", "numero tva", "tva intra", "tva", "vat", "vat number", "tva intracom"] },
  { cle: "adresse", libelle: "Adresse", synonymes: ["adresse", "adresse 1", "adresse ligne 1", "rue", "address", "voie"] },
  { cle: "code_postal", libelle: "Code postal", synonymes: ["code postal", "cp", "postal", "zip", "zip code"] },
  { cle: "ville", libelle: "Ville", synonymes: ["ville", "commune", "city", "localite"] },
  { cle: "pays", libelle: "Pays", synonymes: ["pays", "country", "code pays"] },
  { cle: "email", libelle: "Email", synonymes: ["email", "e mail", "mail", "courriel", "adresse email", "adresse mail"] },
  { cle: "telephone", libelle: "Téléphone", synonymes: ["telephone", "tel", "phone", "portable", "mobile", "numero telephone"] },
  {
    cle: "categorie",
    libelle: "Particulier / professionnel",
    aide: "« particulier », « P » ou « B2C » : client particulier ; sinon professionnel.",
    synonymes: ["type", "categorie", "particulier", "type client", "nature"],
  },
];

export type ClientImporte = {
  nom: string;
  siren: string;
  tva_intra: string;
  adresse: string;
  code_postal: string;
  ville: string;
  pays: string;
  email: string;
  telephone: string;
  est_professionnel: boolean;
};

export type ClientExistant = { nom: string; siren: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TVA = /^[A-Z]{2}[0-9A-Z]{2,13}$/;

function estParticulier(brut: string): boolean {
  const v = cleNom(brut);
  return /^(p|part|particulier|particuliers|b2c|personne physique|prive|oui|o|x|1|vrai|true)$/.test(v) || v.startsWith("particulier");
}

function tronquer(v: string, max: number, champ: string, avertissements: string[]): string {
  if (v.length <= max) return v;
  avertissements.push(`${champ} tronqué à ${max} caractères`);
  return v.slice(0, max);
}

/** Clé de recherche d'un doublon : SIREN si présent, sinon nom normalisé. */
function chercherDoublon(c: { siren: string; cle: string }, liste: { siren: string; cle: string }[]): number {
  if (c.siren) {
    const i = liste.findIndex((x) => x.siren === c.siren);
    if (i >= 0) return i;
  }
  // Même nom : doublon, sauf si les deux ont un SIREN différent (homonymes)
  return liste.findIndex((x) => x.cle === c.cle && (!x.siren || !c.siren));
}

/**
 * Analyse chaque ligne : erreurs bloquantes (la ligne n'est pas importée), avertissements (importée),
 * doublons dans le fichier (ignorés) et avec les clients existants (ignorés ou mis à jour au choix).
 */
export function analyserClients(lignes: string[][], correspondance: Correspondance, existants: ClientExistant[]): LigneAnalysee<ClientImporte>[] {
  const base = existants.map((e) => ({ siren: e.siren, cle: cleNom(e.nom), nom: e.nom }));
  const vus: { siren: string; cle: string; ligne: number }[] = [];
  return lignes.map((brute, i) => {
    const erreurs: string[] = [];
    const avertissements: string[] = [];
    const v = (cle: string) => valeur(brute, correspondance, cle);

    const nom = tronquer(v("nom").replace(/\s+/g, " "), 200, "Nom", avertissements);
    if (!nom) erreurs.push("Nom vide");

    let siren = v("siren").replace(/[\s. -]/g, "");
    if (/^\d{14}$/.test(siren)) {
      avertissements.push("SIRET : SIREN extrait (9 premiers chiffres)");
      siren = siren.slice(0, 9);
    }
    if (siren && !/^\d{9}$/.test(siren)) erreurs.push(`SIREN invalide « ${v("siren")} » : 9 chiffres attendus`);
    else if (siren && !sirenValide(siren)) erreurs.push(`SIREN invalide « ${siren} » : clé de contrôle incorrecte (faute de frappe ?)`);

    const tva_intra = v("tva_intra").replace(/[\s. -]/g, "").toUpperCase();
    if (tva_intra && !TVA.test(tva_intra)) erreurs.push(`N° de TVA invalide « ${v("tva_intra")} »`);
    else if (tva_intra.startsWith("FR") && siren && tva_intra.slice(4) !== siren) {
      avertissements.push("Le n° de TVA ne correspond pas au SIREN");
    }

    const email = v("email").toLowerCase();
    if (email && (!EMAIL.test(email) || email.length > 200)) erreurs.push(`Email invalide « ${v("email")} »`);

    const valeurs: ClientImporte = {
      nom,
      siren,
      tva_intra,
      adresse: tronquer(v("adresse"), 500, "Adresse", avertissements),
      code_postal: tronquer(v("code_postal"), 20, "Code postal", avertissements),
      ville: tronquer(v("ville"), 200, "Ville", avertissements),
      pays: tronquer(v("pays"), 100, "Pays", avertissements) || "France",
      email,
      telephone: tronquer(v("telephone"), 50, "Téléphone", avertissements),
      est_professionnel: !estParticulier(v("categorie")),
    };
    const libelles: [keyof ClientImporte, string][] = [
      ["nom", "Nom"], ["adresse", "Adresse"], ["code_postal", "Code postal"], ["ville", "Ville"], ["pays", "Pays"],
      ["email", "Email"], ["telephone", "Téléphone"],
    ];
    for (const [cle, libelle] of libelles) {
      const texte = String(valeurs[cle]);
      if (formuleTableur(texte)) erreurs.push(erreurFormule(libelle, texte));
    }
    const resultat: LigneAnalysee<ClientImporte> = { ligne: i + 2, valeurs, erreurs, avertissements };
    if (erreurs.length > 0) return resultat;

    const cle = { siren, cle: cleNom(nom) };
    const dansFichier = chercherDoublon(cle, vus);
    if (dansFichier >= 0) {
      resultat.doublonFichier = vus[dansFichier].ligne;
      return resultat;
    }
    vus.push({ ...cle, ligne: i + 2 });
    const existant = chercherDoublon(cle, base);
    if (existant >= 0) resultat.doublonExistant = base[existant].nom;
    return resultat;
  });
}
