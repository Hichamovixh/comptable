import "server-only";
import { contexte } from "./auth";
import type { Client } from "./types";

export async function listerClients(): Promise<Client[]> {
  const { supabase, entreprise } = await contexte();
  const { data, error } = await supabase.from("clients").select("*").eq("entreprise_id", entreprise.id).order("nom");
  if (error) throw new Error(error.message);
  return (data ?? []) as Client[];
}
