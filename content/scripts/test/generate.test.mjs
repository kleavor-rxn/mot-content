// generate.mjs publie dans daily.json, pour chaque jour, les huit manches de
// Pyramide et de Mot Interdit. Le script tourne sur une COPIE du dossier
// content/ : il écrit dans public/ et fige le calendrier des mots fléchés, ce
// qu'un test ne doit jamais faire dans le vrai dépôt. (Dans la copie,
// Mot/Resources n'existe pas : les écritures embarquées sont sautées.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { contentSeed, manchesDuJour } from "../lib/defi.mjs";

const content = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function generer(locale) {
  const tmp = mkdtempSync(join(tmpdir(), "mot-generate-"));
  try {
    cpSync(content, join(tmp, "content"), { recursive: true });
    const args = [join(tmp, "content", "scripts", "generate.mjs"), "2026-11-03"];
    if (locale !== "fr") args.push(`--locale=${locale}`);
    execFileSync(process.execPath, args, { stdio: "pipe" });
    const sortie = locale === "fr" ? join(tmp, "public") : join(tmp, "public", locale);
    const poolDir = locale === "fr" ? join(content, "pool") : join(content, "pool", locale);
    return {
      daily: JSON.parse(readFileSync(join(sortie, "daily.json"), "utf8")),
      pool: {
        pyramide: JSON.parse(readFileSync(join(poolDir, "pyramide.json"), "utf8")),
        taboo: JSON.parse(readFileSync(join(poolDir, "taboo.json"), "utf8")),
      },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

for (const locale of ["fr", "en"]) {
  test(`daily.json (${locale}) : schemaVersion 1, huit jours, champs historiques intacts`, () => {
    const { daily } = generer(locale);
    assert.equal(daily.schemaVersion, 1);
    assert.equal(daily.days.length, 8);
    assert.equal(daily.days[0].date, "2026-11-02");
    for (const day of daily.days) {
      assert.deepEqual(Object.keys(day),
        ["date", "sudoku", "crosswordId", "argotWords", "pyramideWords", "tabooWords"]);
      assert.equal(day.argotWords.length, 10);
    }
  });

  test(`daily.json (${locale}) : les manches publiées sont le repli de l'app`, () => {
    const { daily, pool } = generer(locale);
    for (const day of daily.days) {
      const attendu = manchesDuJour(pool, contentSeed(day.date));
      assert.deepEqual(day.pyramideWords, attendu.pyramideWords, day.date);
      assert.deepEqual(day.tabooWords, attendu.tabooWords, day.date);
      assert.equal(day.pyramideWords.length, 8);
      assert.equal(day.tabooWords.length, 8);
      for (const p of day.pyramideWords) {
        assert.deepEqual(Object.keys(p), ["word", "hints"]);
        assert.ok(p.hints.length >= 2);
      }
      for (const t of day.tabooWords) {
        assert.deepEqual(Object.keys(t), ["word", "forbidden"]);
        assert.ok(t.forbidden.length >= 2);
      }
    }
  });
}
