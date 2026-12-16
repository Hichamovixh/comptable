import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { MARQUE } from "@/lib/marque";

export const alt = `${MARQUE.nom} : devis, factures électroniques Factur-X, banque, TVA et comptabilité pour indépendants et TPE`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Polices embarquées du dépôt (déjà utilisées pour les PDF) : aucune police téléchargée depuis un domaine tiers.
const [regulier, gras] = await Promise.all([
  readFile(join(process.cwd(), "assets/polices/LiberationSans-Regular.ttf")),
  readFile(join(process.cwd(), "assets/polices/LiberationSans-Bold.ttf")),
]);

const ETAPES = ["Devis accepté", "Facture Factur-X", "Relance", "Virement rapproché"];

export default function ImageOpenGraph() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: "#0d1b3d", color: "#e9eefc", fontFamily: "Liberation Sans" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 20, height: 20, borderRadius: 4, background: "#6f95ff" }} />
          <div style={{ fontSize: 34, fontWeight: 700 }}>{MARQUE.nom}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 66, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1.5, maxWidth: 1000 }}>
            Faites vos factures. La comptabilité se tient pendant ce temps.
          </div>
          <div style={{ fontSize: 28, color: "#b9c6ee", maxWidth: 980 }}>{MARQUE.accroche}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24 }}>
          {ETAPES.map((e, i) => (
            <div key={e} style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, border: "2px solid #6f95ff", borderRadius: 999, padding: "8px 18px" }}>
                <span style={{ color: "#6f95ff", fontWeight: 700 }}>{i + 1}</span>
                <span>{e}</span>
              </div>
              {i < ETAPES.length - 1 && <div style={{ width: 28, height: 2, background: "#6f95ff" }} />}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Liberation Sans", data: regulier, style: "normal", weight: 400 },
        { name: "Liberation Sans", data: gras, style: "normal", weight: 700 },
      ],
    },
  );
}
