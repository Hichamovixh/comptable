#!/usr/bin/env node
/**
 * Vérification d'un site en ligne, après chaque mise en production :
 *   npm run verifier:prod -- https://mon-site.fr
 * Contrôle /api/sante (base, version du schéma, variables), les en-têtes de sécurité, la redirection HTTP → HTTPS,
 * robots.txt, la page de connexion et la protection des pages privées. Code de sortie 1 si un contrôle échoue.
 * Aucun secret n'est nécessaire ni affiché.
 */
import { pathToFileURL } from "node:url";

/**
 * object-src restreint : 'none', ou uniquement des origines https explicites (l'application autorise l'origine
 * Supabase pour l'aperçu PDF des factures reçues). Refusé : directive absente, *, schémas entiers (https:, data:,
 * blob:), 'self' ou caractère générique dans un hôte.
 */
export function objetRestreint(csp) {
  const directive = csp.split(";").map((d) => d.trim()).find((d) => /^object-src\s/i.test(d));
  if (!directive) return false;
  const sources = directive.split(/\s+/).slice(1);
  if (sources.length === 0) return false;
  if (sources.length === 1 && sources[0] === "'none'") return true;
  return sources.every((s) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s));
}

/** Contrôles des en-têtes de sécurité d'une page HTML. Renvoie [{ ok, nom, detail }]. */
export function controlerEntetes(entetes, https = true) {
  const h = (n) => entetes.get(n) ?? "";
  const csp = h("content-security-policy");
  const hsts = h("strict-transport-security");
  const maxAge = Number(/max-age=(\d+)/i.exec(hsts)?.[1] ?? 0);
  const resultats = [
    { ok: !https || maxAge >= 15552000, nom: "Strict-Transport-Security (HSTS, 180 jours au moins)", detail: hsts || "absent" },
    { ok: h("x-content-type-options").toLowerCase() === "nosniff", nom: "X-Content-Type-Options: nosniff", detail: h("x-content-type-options") || "absent" },
    { ok: /strict-origin|no-referrer|same-origin/i.test(h("referrer-policy")), nom: "Referrer-Policy", detail: h("referrer-policy") || "absent" },
    { ok: /camera=\(\)/.test(h("permissions-policy")), nom: "Permissions-Policy", detail: h("permissions-policy") || "absent" },
    { ok: /default-src/.test(csp) && objetRestreint(csp), nom: "Content-Security-Policy", detail: csp ? `${csp.slice(0, 80)}…` : "absent" },
    {
      ok: /frame-ancestors 'none'|frame-ancestors 'self'/.test(csp) || /deny|sameorigin/i.test(h("x-frame-options")),
      nom: "Protection contre l'intégration dans un cadre (frame-ancestors / X-Frame-Options)",
      detail: h("x-frame-options") || "absent",
    },
    { ok: !h("x-powered-by"), nom: "Pas d'en-tête X-Powered-By", detail: h("x-powered-by") || "absent" },
  ];
  return resultats;
}

/** Contrôles du rapport de /api/sante. */
export function controlerSante(statutHttp, json) {
  if (!json || typeof json !== "object") return [{ ok: false, nom: "/api/sante répond en JSON", detail: `HTTP ${statutHttp}` }];
  const resultats = [
    { ok: statutHttp === 200 && json.statut === "ok", nom: "/api/sante : statut ok", detail: `HTTP ${statutHttp}, statut ${json.statut}` },
    { ok: json.base?.joignable === true, nom: "Base de données joignable", detail: json.base?.joignable ? "oui" : "non" },
    {
      ok: json.base?.a_jour === true,
      nom: "Version du schéma (migrations)",
      detail: `base ${json.base?.version_schema ?? "inconnue"}, attendue ${json.base?.version_attendue ?? "?"}`,
    },
  ];
  for (const [nom, present] of Object.entries(json.variables ?? {})) {
    resultats.push({ ok: present === true, nom: `Variable ${nom}`, detail: present ? "présente" : "MANQUANTE" });
  }
  // Les variables manquantes sont déjà listées ci-dessus
  for (const p of (json.problemes ?? []).filter((x) => !String(x).startsWith("Variable d")))
    resultats.push({ ok: false, nom: "Problème signalé", detail: String(p) });
  return resultats;
}

/** robots.txt : interdit l'indexation des routes techniques, annonce le plan du site. */
export function controlerRobots(statutHttp, texte) {
  return [
    { ok: statutHttp === 200, nom: "robots.txt accessible", detail: `HTTP ${statutHttp}` },
    { ok: /Disallow:\s*\/api\//i.test(texte), nom: "robots.txt : /api/ non indexé", detail: "" },
    { ok: /Sitemap:\s*https:\/\//i.test(texte), nom: "robots.txt : plan du site en https (NEXT_PUBLIC_SITE_URL renseignée)", detail: "" },
  ];
}

async function requete(url, options = {}) {
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "verifier-production" }, ...options });
}

async function principal() {
  const argument = process.argv.slice(2).find((a) => !a.startsWith("-"));
  if (!argument) {
    console.error("Usage : npm run verifier:prod -- https://mon-site.fr");
    process.exit(2);
  }
  let base;
  try {
    base = new URL(argument);
  } catch {
    console.error(`Adresse invalide : ${argument}`);
    process.exit(2);
  }
  const origine = base.origin;
  const https = base.protocol === "https:";
  const resultats = [];
  const etape = async (titre, fn) => {
    try {
      resultats.push(...(await fn()));
    } catch (e) {
      resultats.push({ ok: false, nom: titre, detail: e instanceof Error ? e.message : String(e) });
    }
  };

  await etape("/api/sante", async () => {
    const r = await requete(`${origine}/api/sante`);
    let json = null;
    try {
      json = await r.json();
    } catch {
      json = null;
    }
    return controlerSante(r.status, json);
  });

  await etape("Page d'accueil", async () => {
    const r = await requete(`${origine}/`);
    return [{ ok: r.status === 200, nom: "Page d'accueil (HTTP 200)", detail: `HTTP ${r.status}` }, ...controlerEntetes(r.headers, https)];
  });

  if (https) {
    await etape("Redirection HTTP → HTTPS", async () => {
      const r = await requete(`http://${base.host}/`);
      const cible = r.headers.get("location") ?? "";
      return [{ ok: [301, 302, 307, 308].includes(r.status) && cible.startsWith("https://"), nom: "Redirection HTTP → HTTPS", detail: `HTTP ${r.status} ${cible}` }];
    });
  } else {
    resultats.push({ ok: false, nom: "Site en HTTPS", detail: "adresse en http:// : utilisez l'adresse https://" });
  }

  await etape("robots.txt", async () => {
    const r = await requete(`${origine}/robots.txt`);
    return controlerRobots(r.status, await r.text());
  });

  await etape("Page de connexion", async () => {
    const r = await requete(`${origine}/login`);
    const html = await r.text();
    return [{ ok: r.status === 200 && /type="password"/.test(html), nom: "Page de connexion (formulaire affiché)", detail: `HTTP ${r.status}` }];
  });

  await etape("Pages privées", async () => {
    const r = await requete(`${origine}/tableau-de-bord`);
    const cible = r.headers.get("location") ?? "";
    return [{ ok: [302, 303, 307, 308].includes(r.status) && cible.includes("/login"), nom: "Pages privées redirigées vers la connexion", detail: `HTTP ${r.status} ${cible}` }];
  });

  for (const r of resultats) console.log(`${r.ok ? "✓" : "✗"} ${r.nom}${r.detail ? ` — ${r.detail}` : ""}`);
  const echecs = resultats.filter((r) => !r.ok).length;
  console.log(echecs ? `\n${echecs} contrôle(s) en échec : voir docs/MISE-EN-LIGNE.md, section « Dépannage ».` : "\nTout est en ordre.");
  process.exit(echecs ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal();
}
