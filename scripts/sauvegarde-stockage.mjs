// Copie tous les fichiers de Supabase Storage dans un dossier
// local, pour la sauvegarde de chaque nuit (.github/workflows/sauvegarde.yml, docs/SAUVEGARDE.md).
// Usage : SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/sauvegarde-stockage.mjs <dossier>
// Lecture seule : n'écrit rien chez Supabase.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// La page « Data API » de Supabase montre l'adresse avec /rest/v1 : on ne garde que la racine.
const url = (process.env.SUPABASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/(rest|storage)\/v1$/, "");
const cle = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const dossier = process.argv[2];

if (!url || !cle || !dossier) {
  console.error(
    "Usage : SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/sauvegarde-stockage.mjs <dossier>",
  );
  process.exit(2);
}

// La clé publique (« anon » ou « sb_publishable_… ») ne voit aucun seau privé : la copie
// finirait « 0 fichier » sans erreur. On la refuse d'emblée.
function verifierCle(valeur) {
  if (valeur.startsWith("sb_publishable_"))
    return "clé publique (sb_publishable_…)";
  if (valeur.startsWith("eyJ")) {
    try {
      const charge = JSON.parse(
        Buffer.from(valeur.split(".")[1], "base64url").toString(),
      );
      if (charge.role !== "service_role") return `clé « ${charge.role} »`;
    } catch {
      return "clé illisible";
    }
  }
  return null;
}
const refus = verifierCle(cle);
if (refus) {
  console.error(
    `SUPABASE_SERVICE_ROLE_KEY contient une ${refus} : il faut la clé service_role (ou sb_secret_…), voir docs/SAUVEGARDE.md.`,
  );
  process.exit(1);
}

// Ancienne clé « service_role » (un JWT, « eyJ… ») : en-têtes apikey et Authorization. Nouvelle
// clé secrète (« sb_secret_… ») : apikey seulement, Supabase la convertit lui-même.
const entetes = cle.startsWith("eyJ")
  ? { Authorization: `Bearer ${cle}`, apikey: cle }
  : { apikey: cle };
const PAGE = 1000;
const EN_PARALLELE = 4;

async function appel(chemin, options = {}) {
  for (let essai = 1; ; essai++) {
    const r = await fetch(`${url}/storage/v1${chemin}`, {
      ...options,
      headers: { ...entetes, ...options.headers },
    });
    if (r.ok) return r;
    if (essai >= 3 || r.status < 500) {
      throw new Error(
        `${options.method ?? "GET"} ${chemin} : ${r.status} ${await r.text()}`,
      );
    }
    await new Promise((fin) => setTimeout(fin, 2000 * essai));
  }
}

const encoder = (cheminObjet) =>
  cheminObjet.split("/").map(encodeURIComponent).join("/");

/** Tous les objets d'un seau, sous-dossiers compris. */
async function listerObjets(seau, prefixe = "") {
  const objets = [];
  for (let decalage = 0; ; decalage += PAGE) {
    const r = await appel(`/object/list/${encodeURIComponent(seau)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prefix: prefixe,
        limit: PAGE,
        offset: decalage,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    const entrees = await r.json();
    for (const e of entrees) {
      const complet = prefixe ? `${prefixe}/${e.name}` : e.name;
      // Un dossier n'a pas d'id : on descend dedans.
      if (e.id === null) objets.push(...(await listerObjets(seau, complet)));
      else objets.push(complet);
    }
    if (entrees.length < PAGE) return objets;
  }
}

async function telecharger(seau, cheminObjet) {
  const destination = path.join(dossier, seau, ...cheminObjet.split("/"));
  // Garde-fou : un nom d'objet ne doit jamais sortir du dossier de sauvegarde.
  const relatif = path.relative(
    path.resolve(dossier),
    path.resolve(destination),
  );
  if (relatif.startsWith("..") || path.isAbsolute(relatif)) {
    throw new Error(`Nom d'objet refusé : ${seau}/${cheminObjet}`);
  }
  const r = await appel(
    `/object/${encodeURIComponent(seau)}/${encoder(cheminObjet)}`,
  );
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, Buffer.from(await r.arrayBuffer()));
}

const seaux = await (await appel("/bucket")).json();
let total = 0;
for (const { id: seau } of seaux) {
  const objets = await listerObjets(seau);
  console.log(`${seau} : ${objets.length} fichier(s)`);
  for (let i = 0; i < objets.length; i += EN_PARALLELE) {
    await Promise.all(
      objets.slice(i, i + EN_PARALLELE).map((o) => telecharger(seau, o)),
    );
  }
  total += objets.length;
}
console.log(`Storage : ${total} fichier(s) dans ${seaux.length} seau(x).`);
