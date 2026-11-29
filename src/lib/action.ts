import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { messageErreur } from "./auth";
import type { EtatAction } from "./types";

/** Exécute une mutation, rafraîchit l'UI, renvoie l'erreur lisible (les redirect() passent). */
export async function executer(fn: () => Promise<EtatAction | void>): Promise<EtatAction> {
  try {
    const res = await fn();
    revalidatePath("/", "layout");
    return res ?? { ok: "Enregistré" };
  } catch (e) {
    unstable_rethrow(e);
    return { erreur: messageErreur(e) };
  }
}
