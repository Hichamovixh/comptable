import assert from "node:assert/strict";
import { test } from "node:test";
import { decoder, lireCsv, lireDate, lireMontant, lireOfx, lireQif, lireReleve } from "./releve";

test("montants", () => {
  assert.equal(lireMontant("1 234,56"), 1234.56);
  assert.equal(lireMontant("-1.234,56 €"), -1234.56);
  assert.equal(lireMontant("1,234.56"), 1234.56);
  assert.equal(lireMontant("12.5"), 12.5);
  assert.equal(lireMontant("+45,00"), 45);
  assert.equal(lireMontant("1.234"), 1234);
  assert.equal(lireMontant("1.234.567,8"), 1234567.8);
  assert.equal(lireMontant("(10,00)"), -10);
  assert.equal(lireMontant("10,00-"), -10);
  assert.equal(lireMontant(" 1 000,00 "), 1000);
  assert.equal(lireMontant(""), null);
  assert.equal(lireMontant("abc"), null);
});

test("dates", () => {
  assert.equal(lireDate("20/11/2026"), "2026-11-20");
  assert.equal(lireDate("5/1/26"), "2026-01-05");
  assert.equal(lireDate("2026-11-20"), "2026-11-20");
  assert.equal(lireDate("20.11.2026"), "2026-11-20");
  assert.equal(lireDate("20261120120000[+1:CET]"), "2026-11-20");
  assert.equal(lireDate("31/02/2026"), null);
  assert.equal(lireDate("Date"), null);
});

test("CSV débit/crédit séparés, préambule, Windows-1252", () => {
  const csv = [
    "Compte courant n° 123;;;;",
    "Solde au 30/11/2026;1 500,00;;;",
    "",
    "Date opération;Date valeur;Libellé;Débit;Crédit",
    "20/11/2026;20/11/2026;VIR SEPA ACME FA-2026-0001;;1 869,09",
    '21/11/2026;21/11/2026;"PRLV OVH; hébergement";12,00;',
    "21/11/2026;21/11/2026;CB AMAZON;-36,00;",
    "22/11/2026;22/11/2026;LIGNE SANS MONTANT;;",
  ].join("\r\n");
  const octets = new Uint8Array([...csv].map((c) => (c === "é" ? 0xe9 : c === "°" ? 0xb0 : c.charCodeAt(0))));
  const r = lireReleve(octets);
  assert.equal(r.format, "csv");
  assert.equal(r.operations.length, 3);
  assert.equal(r.ignorees, 1);
  assert.deepEqual(
    r.operations.map((o) => [o.date, o.montant, o.libelle]),
    [
      ["2026-11-20", 1869.09, "VIR SEPA ACME FA-2026-0001"],
      ["2026-11-21", -12, "PRLV OVH; hébergement"],
      ["2026-11-21", -36, "CB AMAZON"],
    ],
  );
});

test("CSV montant signé, séparateur virgule, doublons du même jour distincts", () => {
  const r = lireCsv("Date,Description,Amount\n2026-11-20,Coffee,-3.50\n2026-11-20,Coffee,-3.50\n2026-11-21,Salary,2500.00\n");
  assert.equal(r.operations.length, 3);
  assert.notEqual(r.operations[0].empreinte, r.operations[1].empreinte);
  // Réimport identique → mêmes empreintes (dédoublonnage)
  const r2 = lireCsv("Date,Description,Amount\n2026-11-20,Coffee,-3.50\n2026-11-20,Coffee,-3.50\n2026-11-21,Salary,2500.00\n");
  assert.deepEqual(r2.operations.map((o) => o.empreinte), r.operations.map((o) => o.empreinte));
});

test("CSV sans colonnes reconnues", () => {
  assert.throws(() => lireCsv("a;b;c\n1;2;3"), /En-têtes introuvables/);
});

test("OFX SGML", () => {
  const ofx = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261120<TRNAMT>1869.09<FITID>A1<NAME>VIR ACME<MEMO>FA-2026-0001
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261121<TRNAMT>-12.00<FITID>A2<NAME>PRLV OVH
</BANKTRANLIST><LEDGERBAL><BALAMT>3357.09<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const r = lireOfx(ofx);
  assert.equal(r.operations.length, 2);
  assert.equal(r.operations[0].libelle, "VIR ACME - FA-2026-0001");
  assert.equal(r.operations[1].montant, -12);
  assert.equal(r.solde, 3357.09);
  assert.equal(lireReleve(new TextEncoder().encode(ofx)).format, "ofx");
});

test("décodage UTF-8 avec BOM", () => {
  assert.equal(decoder(new Uint8Array([0xef, 0xbb, 0xbf, 0x63, 0xc3, 0xa9])), "cé");
});

test("OFX : compte du relevé (BANKACCTFROM)", () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR
<BANKACCTFROM><BANKID>30006<BRANCHID>00001<ACCTID>12345678901<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261121<TRNAMT>-12.00<FITID>A2<NAME>PRLV OVH
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  assert.deepEqual(lireOfx(ofx).identifiant, { compte: "12345678901", banque: "30006", guichet: "00001" });
  const avecIban = ofx.replace("<ACCTID>12345678901", "<ACCTID>FR1420041010050500013M02606");
  assert.deepEqual(lireOfx(avecIban).identifiant, { iban: "FR1420041010050500013M02606" });
  assert.equal(lireOfx(ofx.replace(/<BANKACCTFROM>.*<\/BANKACCTFROM>/, "")).identifiant, null);
});

test("CSV : IBAN du préambule", () => {
  const csv = ["Relevé du compte;FR76 3000 6000 0112 3456 7890 189 EUR", "Date;Libellé;Montant", "20/11/2026;VIR ACME;100,00"].join("\n");
  assert.deepEqual(lireCsv(csv).identifiant, { iban: "FR7630006000011234567890189" });
  assert.deepEqual(lireCsv("Compte n° 000 1234 5678;\nDate;Libellé;Montant\n20/11/2026;X;1,00").identifiant, { compte: "00012345678" });
  assert.equal(lireCsv("Date;Libellé;Montant\n20/11/2026;VIR FR7630006000011234567890189;1,00").identifiant, null);
});

test("QIF", () => {
  const qif = ["!Type:Bank", "D20/11/2026", "T1 869,09", "PVIR ACME", "MFA-2026-0001", "^", "D21/11/2026", "T-12.00", "PPRLV OVH", "^", "D32/13/2026", "T5", "^"].join("\r\n");
  const r = lireReleve(new TextEncoder().encode(qif));
  assert.equal(r.format, "qif");
  assert.deepEqual(r.operations.map((o) => [o.date, o.montant, o.libelle]), [
    ["2026-11-20", 1869.09, "VIR ACME - FA-2026-0001"],
    ["2026-11-21", -12, "PRLV OVH"],
  ]);
  assert.equal(r.ignorees, 1);
  assert.equal(r.identifiant, null);
  assert.deepEqual(lireQif(qif).operations.map((o) => o.empreinte), r.operations.map((o) => o.empreinte));
  assert.throws(() => lireQif("!Type:Bank\n"), /QIF/);
});
