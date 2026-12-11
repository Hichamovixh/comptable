"""
Cohérence code ↔ base (sans base de données) : vérifie, d'après les migrations SQL,
- chaque appel .rpc("fonction", {params}) : fonction existante, paramètres connus, obligatoires fournis ;
- chaque .from("table") : table existante, colonnes de .select() (y compris jointures) et des filtres/tris existantes.
Usage : python3 scripts/verifier-coherence.py   (code de sortie 1 en cas d'erreur)
"""
import glob
import re
import sys

sql = "\n".join(open(f, encoding="utf-8").read() for f in sorted(glob.glob("supabase/migrations/*.sql")))

# ---- Fonctions : dernière signature ----
fonctions = {}
for m in re.finditer(r"create (?:or replace )?function public\.(\w+)\s*\((.*?)\)\s*returns", sql, re.S | re.I):
    params = []
    for a in [x.strip() for x in m.group(2).split(",") if x.strip()]:
        params.append((a.split()[0], "default" in a.lower()))
    fonctions[m.group(1)] = params

# ---- Tables, colonnes et clés étrangères ----
colonnes, fk = {}, {}
for m in re.finditer(r"create table (?:if not exists )?public\.(\w+)\s*\((.*?)\n\);", sql, re.S | re.I):
    t = m.group(1)
    colonnes[t] = set()
    for ligne in m.group(2).split("\n"):
        ligne = ligne.strip()
        mm = re.match(r"(\w+)\s+(uuid|text|numeric|integer|smallint|boolean|date|timestamptz|jsonb|bigint)", ligne)
        if mm and mm.group(1) not in ("primary", "unique", "check", "constraint"):
            colonnes[t].add(mm.group(1))
            r = re.search(r"references public\.(\w+)", ligne)
            if r:
                fk.setdefault(t, {})[mm.group(1)] = r.group(1)
for m in re.finditer(r"alter table public\.(\w+)\s+(.*?);", sql, re.S | re.I):
    for c in re.findall(r"add column if not exists (\w+)", m.group(2)):
        colonnes.setdefault(m.group(1), set()).add(c)
    r = re.search(r"add constraint \w+ foreign key \((\w+)\) references public\.(\w+)", m.group(2))
    if r:
        fk.setdefault(m.group(1), {})[r.group(1)] = r.group(2)
# Vue des écritures
colonnes["ecritures"] = {"entreprise_id", "journal_code", "journal_lib", "date_ecriture", "piece_ref", "piece_date", "source_id",
                         "ordre", "compte_num", "aux_num", "aux_lib", "libelle", "debit", "credit"}


def table_liee(depuis, cible):
    """Résout une jointure PostgREST : nom de table, ou colonne FK (alias:colonne)."""
    if cible in colonnes:
        return cible
    return fk.get(depuis, {}).get(cible)


def analyser_select(table, texte, fichier, erreurs):
    i, n = 0, len(texte)
    jeton = ""
    profondeur = 0
    morceaux = []
    for ch in texte:
        if ch == "(":
            profondeur += 1
        elif ch == ")":
            profondeur -= 1
        if ch == "," and profondeur == 0:
            morceaux.append(jeton.strip())
            jeton = ""
        else:
            jeton += ch
    if jeton.strip():
        morceaux.append(jeton.strip())
    for m in morceaux:
        if not m or m == "*":
            continue
        j = re.match(r"(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$", m, re.S)
        if j:
            cible = table_liee(table, j.group(2))
            if not cible:
                erreurs.append(f"{fichier}: jointure inconnue {table} → {j.group(2)}")
                continue
            if j.group(2) == cible:
                # jointure par nom de table : ambiguë si plusieurs clés étrangères relient les deux tables
                liens = sum(1 for v in fk.get(table, {}).values() if v == cible) + sum(1 for v in fk.get(cible, {}).values() if v == table)
                if liens > 1 and "!" not in m:
                    erreurs.append(f"{fichier}: jointure ambiguë {table} ↔ {cible} ({liens} clés étrangères) : préciser la colonne")
            analyser_select(cible, j.group(3), fichier, erreurs)
            continue
        nom = m.split(":")[-1].split("::")[0].strip()
        if nom not in colonnes.get(table, set()):
            erreurs.append(f"{fichier}: colonne inconnue {table}.{nom}")


erreurs, nb_rpc, nb_from = [], 0, 0
for f in glob.glob("src/**/*.ts*", recursive=True):
    src = re.sub(r"\$\{[^}]*\}", "X", open(f, encoding="utf-8").read())
    for m in re.finditer(r'\.rpc\(\s*"(\w+)"\s*(?:,\s*\{([^}]*)\})?', src):
        nb_rpc += 1
        nom, corps = m.group(1), m.group(2) or ""
        if nom not in fonctions:
            erreurs.append(f"{f}: fonction inconnue {nom}")
            continue
        cles = set(re.findall(r"(p_\w+)\s*:", corps))
        attendus = {n for n, _ in fonctions[nom]}
        obligatoires = {n for n, d in fonctions[nom] if not d}
        if cles - attendus or obligatoires - cles:
            erreurs.append(f"{f}: {nom} paramètres inconnus={sorted(cles - attendus)} manquants={sorted(obligatoires - cles)}")
    for m in re.finditer(r'\.from\("(\w+)"\)((?:\s*\.\w+\((?:[^()]|\([^()]*\))*\))*)', src):
        table, chaine = m.group(1), m.group(2)
        if table in ("justificatifs", "factures") and ".upload(" in chaine + src[m.end(): m.end() + 30]:
            continue  # stockage de fichiers
        nb_from += 1
        if table not in colonnes:
            if ".download(" in chaine or ".upload(" in chaine or ".remove(" in chaine or ".createSignedUrl(" in chaine:
                continue
            erreurs.append(f"{f}: table inconnue {table}")
            continue
        sel = re.search(r'\.select\(\s*"([^"]*)"', chaine)
        if sel:
            analyser_select(table, sel.group(1), f, erreurs)
        for col in re.findall(r'\.(?:eq|neq|gt|gte|lt|lte|is|in|order|like|ilike)\(\s*"(\w+)"', chaine):
            if col not in colonnes[table]:
                erreurs.append(f"{f}: filtre/tri sur colonne inconnue {table}.{col}")

for e in sorted(set(erreurs)):
    print("ERREUR", e)
print(f"{nb_rpc} appels de fonctions et {nb_from} requêtes de tables vérifiés — {len(set(erreurs))} erreur(s)")
sys.exit(1 if erreurs else 0)
