// Le fichier de référence commité doit être à jour : un algorithme de
// lib/defi.mjs ou un contenu embarqué modifié sans le régénérer, et iOS comme
// Android rejoueraient une référence périmée.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..");
const racine = join(scripts, "..", "..");
const commite = join(racine, "shared", "fixtures", "defi-reference.json");

// Dans mot-content, ni le script ni la référence n'existent.
const absent = !existsSync(join(scripts, "defi-reference.mjs"));

test("shared/fixtures/defi-reference.json est à jour", { skip: absent }, () => {
  const tmp = mkdtempSync(join(tmpdir(), "mot-reference-"));
  try {
    const sortie = join(tmp, "defi-reference.json");
    execFileSync(process.execPath, [join(scripts, "defi-reference.mjs"), `--sortie=${sortie}`], { stdio: "pipe" });
    assert.ok(existsSync(commite), "référence absente : node content/scripts/defi-reference.mjs");
    assert.equal(readFileSync(sortie, "utf8"), readFileSync(commite, "utf8"),
      "référence périmée : node content/scripts/defi-reference.mjs");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("90 jours consécutifs, 45 de part et d'autre de la bascule, FR et EN", { skip: absent }, () => {
  const ref = JSON.parse(readFileSync(commite, "utf8"));
  assert.equal(ref.schemaVersion, 1);
  assert.equal(ref.jours.length, 90);
  ref.jours.forEach((j, i) => assert.equal(j.dayNumber, ref.jours[0].dayNumber + i));
  assert.equal(ref.jours.filter((j) => j.dayNumber < ref.bascule9).length, 45);
  for (const j of ref.jours) {
    assert.deepEqual(Object.keys(j.contenu), ["fr", "en"]);
    assert.equal(j.calculMental.length, 15);
    assert.equal(j.suites.length, 10);
  }
});
