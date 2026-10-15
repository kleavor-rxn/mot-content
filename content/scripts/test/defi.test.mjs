// Tests des algorithmes partagés du défi (lib/defi.mjs).
// Les « valeurs d'or » sont les MÊMES que dans MotTests/GenerateursTests.swift,
// MotTests/DefiContenuTests.swift et les tests Android (plan F) : si l'une
// change, les plateformes ont divergé.
//
//   node --test content/scripts/test/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../lib/defi.mjs";

test("mulberry32 : valeurs d'or", () => {
  const r = D.mulberry32(20261014);
  assert.deepEqual([r(), r(), r()], [840802199, 3845536253, 324460659]);
});

test("primitives portables : valeurs d'or", () => {
  let r = D.mulberry32(20261014);
  assert.deepEqual([D.entierEntre(r, 1, 50), D.entierEntre(r, 1, 50), D.entierEntre(r, 1, 50)], [50, 4, 10]);
  r = D.mulberry32(42);
  assert.deepEqual(D.melanger(r, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), [1, 3, 9, 5, 2, 8, 4, 0, 7, 6]);
  r = D.mulberry32(7);
  assert.deepEqual(Array.from({ length: 6 }, () => D.booleen(r)), [false, false, false, false, true, false]);
});

test("entierEntre accepte une borne négative", () => {
  const r = D.mulberry32(1);
  for (let i = 0; i < 200; i++) {
    const v = D.entierEntre(r, -2, 5);
    assert.ok(v >= -2 && v <= 5, `${v}`);
  }
});

test("dates : numéro de jour et graine", () => {
  assert.equal(D.dayNumberOf("2026-11-03"), 20760);
  assert.equal(D.dateKeyOfDayNumber(20760), "2026-11-03");
  assert.equal(D.contentSeed("2026-11-03"), 20261103);
});

test("rotation : le segment à quatre jeux est inchangé avant la bascule", () => {
  const avec = D.segments(20760);
  const sans = [avec[0]];
  for (let n = 20000; n < 20760; n++) {
    assert.equal(D.gameForDayNumber(n, avec), D.gameForDayNumber(n, sans), `jour ${n}`);
  }
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => D.gameForDayNumber(20760 + i, avec)), D.JEUX_9);
});

test("générateurs : valeurs d'or du 2026-11-03", () => {
  const seed = 20261103;
  const calcul = D.calculDuJour(seed);
  assert.deepEqual(calcul.slice(0, 3), [
    { a: 11, b: 3, op: "×", reponse: 33 },
    { a: 7, b: 9, op: "×", reponse: 63 },
    { a: 50, b: 2, op: "+", reponse: 52 },
  ]);
  assert.deepEqual(calcul.map((q) => q.reponse), [33, 63, 52, 20, 37, 64, 4, 8, 38, 13, 45, 100, 70, 72, 13]);
  assert.deepEqual(D.compteDuJour(seed), { plaques: [75, 1, 7, 100, 3, 6], cible: 420 });
  const suites = D.suitesDuJour(seed);
  assert.deepEqual(suites.slice(0, 2), [
    { famille: 1, termes: [6, 12, 24, 48, 96], reponse: 192, choix: [240, 144, 193, 192] },
    { famille: 2, termes: [4, 12, 10, 18, 16], reponse: 24, choix: [24, 25, 20, 28] },
  ]);
  assert.deepEqual(suites.map((q) => q.reponse), [192, 24, 37, 35, 16, 53, 36, 69, 40, 65]);
});

test("suites : quatre propositions distinctes et positives, dont la réponse", () => {
  const r = D.mulberry32(1);
  for (let i = 0; i < 500; i++) {
    const q = D.questionSuites(r);
    assert.equal(q.choix.length, 4);
    assert.equal(new Set(q.choix).size, 4);
    assert.ok(q.choix.includes(q.reponse));
    assert.ok(q.choix.every((c) => c > 0));
  }
});

test("compte : le tirage du jour est soluble sur 120 jours", () => {
  for (let n = 20700; n < 20820; n++) {
    const { plaques, cible } = D.compteDuJour(D.contentSeed(D.dateKeyOfDayNumber(n)));
    assert.equal(plaques.length, 6);
    assert.ok(cible >= 101 && cible <= 999);
    assert.ok(D.soluble(plaques, cible), `insoluble le jour ${n}`);
  }
});

test("manches : filtre AVANT de tirer — valeurs d'or sur un pool synthétique", () => {
  const pool = {
    pyramide: Array.from({ length: 12 }, (_, i) => ({
      word: `P${i}`,
      hints: i % 3 === 0 ? ["seul"] : [`p${i}a`, `p${i}b`, `p${i}c`],
    })),
    taboo: Array.from({ length: 12 }, (_, i) => ({
      word: `T${i}`,
      forbidden: i % 4 === 0 ? [] : [`t${i}a`, `t${i}b`],
    })),
  };
  const m = D.manchesDuJour(pool, 20261103);
  assert.deepEqual(m.pyramideWords.map((p) => p.word), ["P5", "P10", "P8", "P7", "P1", "P11", "P4", "P2"]);
  assert.deepEqual(m.tabooWords.map((t) => t.word), ["T6", "T1", "T3", "T9", "T5", "T11", "T2", "T10"]);
  assert.deepEqual(m.pyramideWords[0], { word: "P5", hints: ["p5a", "p5b", "p5c"] });
  assert.deepEqual(m.tabooWords[0], { word: "T6", forbidden: ["t6a", "t6b"] });
});

test("manches : graines décalées, indépendantes d'Argots", () => {
  const mots = Array.from({ length: 40 }, (_, i) => `P${i}`);
  const pool = {
    pyramide: mots.map((word) => ({ word, hints: ["a", "b"] })),
    taboo: mots.map((word) => ({ word, forbidden: ["a", "b"] })),
  };
  const m = D.manchesDuJour(pool, 20261103);
  assert.deepEqual(m.pyramideWords.map((p) => p.word), [27, 22, 5, 6, 20, 24, 31, 35].map((i) => `P${i}`));
  assert.deepEqual(m.tabooWords.map((t) => t.word), [15, 36, 3, 2, 32, 12, 38, 13].map((i) => `P${i}`));
  assert.deepEqual(D.argotWordsDuJour(mots.map((word) => ({ word })), 20261103),
    [32, 22, 13, 16, 19, 38, 2, 1, 3, 37].map((i) => `P${i}`));
});

test("parité Swift : clé de date malformée, jours de référence, jours négatifs", () => {
  assert.equal(D.contentSeed("pas-une-date"), 0);
  for (const k of ["pas-une-date", "2026-13-01", "2026-1-5"]) {
    assert.throws(() => D.dayNumberOf(k), new RegExp(k));
  }
  assert.equal(D.dayNumberOf("1970-01-01"), 0);
  assert.equal(D.dayNumberOf("1970-01-02"), 1);
  assert.equal(D.dayNumberOf("2026-07-28"), 20662);
  assert.equal(D.dayNumberOf("2026-07-25"), 20659);
  const seg = [{ depuis: 0, jeux: D.JEUX_4 }];
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => D.gameForDayNumber(n, seg)), ["sudoku", "motsFleches", "argots", "motCache", "sudoku"]);
  assert.equal(D.gameForDayNumber(-1, seg), "motCache");
  assert.equal(D.gameForDayNumber(-4, seg), "sudoku");
  assert.equal(D.gameForDayNumber(D.dayNumberOf("2026-07-28"), seg), "argots");
});

test("questionCalcul : liste d'opérations vide = addition (comme Swift)", () => {
  const q = D.questionCalcul(D.mulberry32(3), []);
  assert.equal(q.op, "+");
  assert.equal(q.reponse, q.a + q.b);
});
