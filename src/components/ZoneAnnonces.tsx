"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type Annoncer = (message: string) => void;

const Contexte = createContext<Annoncer | null>(null);

/**
 * Zone de confirmation qui survit à la revalidation de la page.
 * Une action qui fait disparaître son propre bouton (palier de relance traité, dotations ou IS
 * comptabilisés, exercice clôturé…) perdait son message de succès avec le composant démonté :
 * elle l'annonce ici, dans un composant qui reste monté au-dessus du contenu.
 */
export function ZoneAnnonces({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  return (
    <Contexte value={setMessage}>
      {message && (
        <div className="carte no-print flex items-center gap-3 border-succes text-sm" role="status">
          <span className="mr-auto text-succes">{message}</span>
          <button type="button" className="btn px-2 py-1 text-xs" onClick={() => setMessage("")} aria-label="Masquer la confirmation">×</button>
        </div>
      )}
      {children}
    </Contexte>
  );
}

/** Fonction d'annonce de la zone englobante, ou null hors d'une ZoneAnnonces. */
export function useAnnonce(): Annoncer | null {
  return useContext(Contexte);
}
