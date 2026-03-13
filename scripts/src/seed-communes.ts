import { db, communesTable } from "@workspace/db";

interface ApiRegion {
  nom: string;
  code: string;
}

interface ApiDepartement {
  nom: string;
  code: string;
  codeRegion: string;
}

interface ApiCommune {
  nom: string;
  code: string;
  codesPostaux: string[];
  codeDepartement: string;
  codeRegion: string;
  centre?: {
    type: string;
    coordinates: [number, number]; // [lng, lat]
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json() as Promise<T>;
}

async function main() {
  console.log("Fetching regions...");
  const regions = await fetchJson<ApiRegion[]>(
    "https://geo.api.gouv.fr/regions?fields=nom,code"
  );
  const regionMap = new Map<string, string>(regions.map((r) => [r.code, r.nom]));
  // Collectivités d'outre-mer (non retournées par /regions)
  regionMap.set("975", "Saint-Pierre-et-Miquelon");
  regionMap.set("977", "Saint-Barthélemy");
  regionMap.set("978", "Saint-Martin");
  regionMap.set("986", "Wallis-et-Futuna");
  regionMap.set("987", "Polynésie française");
  regionMap.set("988", "Nouvelle-Calédonie");
  regionMap.set("989", "Terres australes et antarctiques françaises");
  console.log(`  ${regions.length} regions loaded (+7 collectivités d'outre-mer)`);

  console.log("Fetching departements...");
  const departements = await fetchJson<ApiDepartement[]>(
    "https://geo.api.gouv.fr/departements?fields=nom,code,codeRegion"
  );
  const deptMap = new Map<string, { nom: string; codeRegion: string }>(
    departements.map((d) => [d.code, { nom: d.nom, codeRegion: d.codeRegion }])
  );
  console.log(`  ${departements.length} departements loaded`);

  console.log("Fetching all communes (this may take a moment)...");
  const communes = await fetchJson<ApiCommune[]>(
    "https://geo.api.gouv.fr/communes?fields=nom,codesPostaux,codeDepartement,codeRegion,centre&format=json&geometry=centre"
  );
  console.log(`  ${communes.length} communes loaded`);

  const valid = communes.filter(
    (c) =>
      c.centre &&
      c.codesPostaux &&
      c.codesPostaux.length > 0 &&
      c.codeDepartement &&
      c.codeRegion
  );
  console.log(`  ${valid.length} communes with coordinates and postal codes`);

  const rows = valid.map((c) => {
    const [lng, lat] = c.centre!.coordinates;
    const dept = deptMap.get(c.codeDepartement);
    const regionNom = regionMap.get(c.codeRegion) ?? c.codeRegion;
    const departementNom = dept?.nom ?? c.codeDepartement;

    return {
      nom: c.nom,
      codePostal: c.codesPostaux[0],
      departement: c.codeDepartement,
      departementNom,
      region: c.codeRegion,
      regionNom,
      lat: lat as number,
      lng: lng as number,
    };
  });

  console.log("\nClearing existing communes...");
  await db.delete(communesTable);

  console.log(`Inserting ${rows.length} communes in batches...`);
  const BATCH = 500;
  let inserted = 0;

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await db.insert(communesTable).values(chunk);
    inserted += chunk.length;
    if (inserted % 5000 === 0 || inserted >= rows.length) {
      console.log(`  ${inserted}/${rows.length} inserted`);
    }
  }

  console.log("\nSeed complete!");
  console.log(`Total communes: ${rows.length}`);

  const regionsCount = new Map<string, number>();
  for (const r of rows) {
    regionsCount.set(r.regionNom, (regionsCount.get(r.regionNom) ?? 0) + 1);
  }
  console.log("\nCommunes par région:");
  for (const [nom, count] of [...regionsCount.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${nom}: ${count}`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
