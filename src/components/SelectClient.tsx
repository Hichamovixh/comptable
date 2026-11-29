import Link from "next/link";
import type { Client } from "@/lib/types";

export function SelectClient({ clients, valeur }: { clients: Client[]; valeur?: string }) {
  if (clients.length === 0) {
    return (
      <p className="text-sm">
        Aucun client. <Link href="/clients" className="text-accent underline">Créer un client</Link>
      </p>
    );
  }
  return (
    <div>
      <label className="etiquette" htmlFor="client_id">Client</label>
      <select id="client_id" name="client_id" defaultValue={valeur ?? clients[0]?.id} className="champ" required>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>{c.nom} ({c.code})</option>
        ))}
      </select>
    </div>
  );
}
