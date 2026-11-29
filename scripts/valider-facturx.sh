#!/usr/bin/env bash
# Génère les Factur-X de test puis les valide avec Mustang (veraPDF PDF/A-3 + XSD + schematron EN 16931 + règles BR-FR).
# Prérequis : Java 17+ et Maven. Usage : npm run test:facturx
set -euo pipefail
RACINE="$(cd "$(dirname "$0")/.." && pwd)"
OUTILS="$RACINE/.outils/mustang"
SORTIE="$RACINE/.outils/facturx-tests"
VERSION_MUSTANG="2.26.0"

if [ ! -d "$OUTILS/lib" ]; then
  mkdir -p "$OUTILS"
  cat > "$OUTILS/pom.xml" <<POM
<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>
<groupId>local</groupId><artifactId>valid</artifactId><version>1</version>
<dependencies><dependency><groupId>org.mustangproject</groupId><artifactId>validator</artifactId><version>${VERSION_MUSTANG}</version></dependency></dependencies>
</project>
POM
  (cd "$OUTILS" && mvn -q dependency:copy-dependencies -DoutputDirectory=lib)
  cat > "$OUTILS/Valider.java" <<'JAVA'
import org.mustangproject.validator.ZUGFeRDValidator;
public class Valider {
  public static void main(String[] a) throws Exception {
    ZUGFeRDValidator v = new ZUGFeRDValidator();
    String rapport = v.validate(a[0]);
    int erreurs = rapport.split("<error", -1).length - 1;
    int avert = rapport.split("<warning", -1).length - 1;
    System.out.println((v.wasCompletelyValid() ? "VALIDE  " : "INVALIDE") + " erreurs=" + erreurs + " avertissements=" + avert + "  " + a[0]);
    if (!v.wasCompletelyValid() || avert > 0) System.out.println(rapport);
    if (!v.wasCompletelyValid()) System.exit(1);
  }
}
JAVA
fi

rm -rf "$SORTIE"
(cd "$RACINE" && npx tsx scripts/test-facturx.ts "$SORTIE")
STATUT=0
for f in "$SORTIE"/*.pdf; do
  java -cp "$OUTILS/lib/*" "$OUTILS/Valider.java" "$f" 2>/dev/null || STATUT=1
done
exit $STATUT
