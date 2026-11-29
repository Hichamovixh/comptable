"use client";

export function BoutonImprimer() {
  return (
    <button type="button" className="btn-primaire" onClick={() => window.print()}>
      Imprimer / PDF
    </button>
  );
}
