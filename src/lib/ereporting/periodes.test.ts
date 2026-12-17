import assert from "node:assert/strict";
import { test } from "node:test";
import { dateLimite, lirePeriodeER, periodeContenant, periodesEchues, periodesEntre } from "./periodes";
import { frequenceEffective, FREQUENCES_PAR_DEFAUT } from "./regles";

test("décades : 1-10, 11-20, 21 à la fin du mois (février bissextile compris)", () => {
  assert.deepEqual(periodeContenant("2028-02-05", "decade"), { debut: "2028-02-01", fin: "2028-02-10", frequence: "decade", libelle: "1re décade de février 2028" });
  assert.equal(periodeContenant("2028-02-15", "decade").fin, "2028-02-20");
  assert.equal(periodeContenant("2028-02-29", "decade").fin, "2028-02-29");
  assert.equal(periodeContenant("2027-02-21", "decade").fin, "2027-02-28");
  assert.equal(periodeContenant("2027-10-31", "decade").libelle, "3e décade d'octobre 2027");
});

test("mois, bimestres et trimestres", () => {
  assert.deepEqual(periodeContenant("2027-09-17", "mensuelle"), { debut: "2027-09-01", fin: "2027-09-30", frequence: "mensuelle", libelle: "septembre 2027" });
  assert.deepEqual(periodeContenant("2027-10-02", "bimestrielle"), { debut: "2027-09-01", fin: "2027-10-31", frequence: "bimestrielle", libelle: "septembre-octobre 2027" });
  assert.equal(periodeContenant("2027-01-31", "bimestrielle").fin, "2027-02-28");
  assert.deepEqual(periodeContenant("2027-12-31", "trimestrielle"), { debut: "2027-10-01", fin: "2027-12-31", frequence: "trimestrielle", libelle: "4e trimestre 2027" });
  assert.equal(periodeContenant("2027-02-01", "trimestrielle").libelle, "1er trimestre 2027");
  assert.throws(() => periodeContenant("2027-02-30", "mensuelle"), /invalide/);
});

test("périodes entre deux dates et périodes échues", () => {
  const p = periodesEntre("2027-09-25", "2027-10-12", "decade");
  assert.deepEqual(p.map((x) => x.debut), ["2027-09-21", "2027-10-01", "2027-10-11"]);
  assert.deepEqual(periodesEntre("2027-10-12", "2027-09-25", "decade"), []);
  const echues = periodesEchues("2027-09-01", "2027-11-15", "mensuelle");
  assert.deepEqual(echues.map((x) => x.debut), ["2027-09-01", "2027-10-01"], "novembre n'est pas terminé");
  assert.deepEqual(periodesEchues("2027-09-01", "2027-10-01", "mensuelle").map((x) => x.fin), ["2027-09-30"], "période finie la veille");
  assert.deepEqual(periodesEchues("2027-09-01", "2027-09-01", "decade"), []);
  assert.equal(periodesEntre("2020-01-01", "2030-01-01", "decade").length, 361, "nombre de périodes borné");
});

test("date limite, relecture d'une période et fréquences par défaut", () => {
  assert.equal(dateLimite({ fin: "2027-09-30" }), "2027-10-10");
  assert.equal(lirePeriodeER("2027-09-11", "decade")?.fin, "2027-09-20");
  assert.equal(lirePeriodeER("2027-09-12", "decade"), null, "début qui n'est pas un début de période");
  assert.equal(lirePeriodeER("nimporte", "mensuelle"), null);
  assert.equal(frequenceEffective("reel_normal", "transactions", null), "decade");
  assert.equal(frequenceEffective("reel_normal", "transactions", "mensuelle"), "mensuelle");
  assert.equal(frequenceEffective("franchise", "paiements", "hebdomadaire"), FREQUENCES_PAR_DEFAUT.franchise.paiements);
});
