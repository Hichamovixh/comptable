import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_ENTREPRISE } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Ecriture } from "@/lib/types";

const COLONNES = [
  "JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib",
  "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit",
  "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise",
];

const date = (d: string) => d.slice(0, 10).replaceAll("-", "");
const montant = (n: number) => Number(n).toFixed(2).replace(".", ",");
/** Champ FEC : pas de tabulation ni de saut de ligne ; caractères hors Latin-1 remplacés. */
const champ = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/[\t\r\n|]+/g, " ")
    .replace(/€/g, "EUR")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/œ/g, "oe").replace(/Œ/g, "OE")
    .replace(/[^\u0000-ÿ]/g, "?")
    .trim();

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return new NextResponse("Non authentifié", { status: 401 });

  const re = /^\d{4}-\d{2}-\d{2}$/;
  const debut = request.nextUrl.searchParams.get("debut") ?? "";
  const fin = request.nextUrl.searchParams.get("fin") ?? "";
  if (!re.test(debut) || !re.test(fin) || fin < debut) return new NextResponse("Période invalide", { status: 400 });

  const { data: adhesions } = await supabase.from("membres").select("entreprise_id").eq("user_id", userId);
  const ids = ((adhesions ?? []) as { entreprise_id: string }[]).map((a) => a.entreprise_id);
  // Paramètre « entreprise » (espace cabinet) : export d'une entreprise précise, sous réserve d'en être membre ;
  // sinon entreprise courante (cookie), comme dans le reste de l'application.
  const demandee = request.nextUrl.searchParams.get("entreprise");
  let entrepriseId: string | undefined;
  if (demandee !== null) {
    entrepriseId = ids.find((i) => i === demandee);
    if (!entrepriseId) return new NextResponse("Entreprise inaccessible", { status: 403 });
  } else {
    const voulu = (await cookies()).get(COOKIE_ENTREPRISE)?.value;
    entrepriseId = ids.find((i) => i === voulu) ?? ids[0];
  }
  if (!entrepriseId) return new NextResponse("Aucune entreprise", { status: 403 });

  const [{ data: ent }, { data: comptes }, { data: banques }] = await Promise.all([
    supabase.from("entreprises").select("siren").eq("id", entrepriseId).single(),
    supabase.from("plan_comptes").select("numero, libelle"),
    supabase.from("comptes_bancaires").select("compte_num, libelle").eq("entreprise_id", entrepriseId),
  ]);
  const lib = new Map(((comptes ?? []) as { numero: string; libelle: string }[]).map((c) => [c.numero, c.libelle]));
  // CompteLib des comptes 512xxx : libellé du compte bancaire de l'entreprise (un CompteNum par compte bancaire)
  for (const b of (banques ?? []) as { compte_num: string; libelle: string }[]) lib.set(b.compte_num, `Banque ${b.libelle}`);

  const ecritures: Ecriture[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase
      .from("ecritures")
      .select("*")
      .eq("entreprise_id", entrepriseId)
      .gte("date_ecriture", debut)
      .lte("date_ecriture", fin)
      .order("date_ecriture")
      .order("journal_code")
      .order("piece_ref")
      .order("source_id")
      .order("ordre")
      .range(page * 1000, page * 1000 + 999);
    if (error) return new NextResponse(error.message, { status: 500 });
    ecritures.push(...((data ?? []) as Ecriture[]));
    if (!data || data.length < 1000) break;
  }

  // À-nouveaux : soldes d'ouverture au premier jour de la période (comptes de bilan + résultat antérieur en 120000)
  const { data: ouverture, error: eAn } = await supabase.rpc("soldes_ouverture", { p_entreprise: entrepriseId, p_date: debut });
  if (eAn) return new NextResponse(eAn.message, { status: 500 });
  const lignesAN = ((ouverture ?? []) as { compte_num: string; debit: number; credit: number }[]).map((o) =>
    [
      "AN", "À-nouveaux", "AN000001", date(debut), o.compte_num,
      lib.get(o.compte_num) ?? (o.compte_num === "120000" ? "Résultat en attente d'affectation" : o.compte_num),
      "", "", `AN-${debut.slice(0, 4)}`, date(debut), "Reprise des soldes à l'ouverture",
      montant(o.debit), montant(o.credit), "", "", date(debut), "", "",
    ].map(champ).join("\t"),
  );

  // Numérotation continue par journal, une pièce = un numéro
  const compteurs = new Map<string, number>();
  // Les à-nouveaux calculés occupent AN000001 : les écritures du journal AN de la période (reprise de balance,
  // saisie manuelle) sont numérotées à la suite, jamais en double.
  if (lignesAN.length > 0) compteurs.set("AN", 1);
  const numeros = new Map<string, string>();
  const lignes = ecritures.map((e) => {
    const cle = `${e.journal_code}|${e.source_id}|${e.date_ecriture}`;
    if (!numeros.has(cle)) {
      const n = (compteurs.get(e.journal_code) ?? 0) + 1;
      compteurs.set(e.journal_code, n);
      numeros.set(cle, `${e.journal_code}${String(n).padStart(6, "0")}`);
    }
    return [
      e.journal_code, e.journal_lib, numeros.get(cle), date(e.date_ecriture), e.compte_num,
      lib.get(e.compte_num) ?? e.compte_num, e.aux_num ?? "", e.aux_lib ?? "", e.piece_ref,
      date(e.piece_date), e.libelle, montant(e.debit), montant(e.credit), "", "",
      date(e.date_ecriture), "", "",
    ].map(champ).join("\t");
  });

  const contenu = [COLONNES.join("\t"), ...lignesAN, ...lignes].join("\r\n") + "\r\n";
  const siren = (ent as { siren: string } | null)?.siren ?? "000000000";
  return new NextResponse(new Uint8Array(Buffer.from(contenu, "latin1")), {
    headers: {
      "Content-Type": "text/plain; charset=ISO-8859-1",
      "Content-Disposition": `attachment; filename="${siren}FEC${date(fin)}.txt"`,
      "Cache-Control": "no-store",
    },
  });
}
