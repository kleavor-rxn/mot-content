// Défi du jour — algorithmes de RÉFÉRENCE, partagés entre generate.mjs
// (daily.json), defi-reference.mjs (shared/fixtures/defi-reference.json),
// l'app iOS et l'app Android.
//
// TOUT CE FICHIER EST UN CONTRAT. Chaque fonction a un miroir exact :
//   - iOS     : Mot/Services/DailyChallenge.swift (SeededRNG),
//               Mot/Services/Rotation.swift, Mot/Services/DefiGenerateurs.swift
//   - Android : com.raxoon.mot.daily (plan F)
// Modifier un algorithme, c'est modifier les trois, puis régénérer la
// référence : node content/scripts/defi-reference.mjs

// MARK: - PRNG mulberry32 (identique à SeededRNG côté Swift)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
    return (t ^ (t >>> 14)) >>> 0; // entier 32 bits, PAS un flottant
  };
}

// Tire `count` indices distincts dans [0, poolSize) — même boucle qu'en Swift.
export function pickIndices(rng, count, poolSize) {
  const picked = [];
  while (picked.length < Math.min(count, poolSize)) {
    const idx = rng() % poolSize;
    if (!picked.includes(idx)) picked.push(idx);
  }
  return picked;
}

// Primitives portables. JAMAIS les fonctions aléatoires d'une bibliothèque
// standard : leurs algorithmes diffèrent d'un langage à l'autre. Un tirage
// 32 bits par appel, modulo.
export function entierSous(rng, n) {
  if (!(n > 0)) throw new Error(`entierSous(${n})`);
  return rng() % n;
}
export function entierEntre(rng, min, max) {
  return min + entierSous(rng, max - min + 1);
}
export function booleen(rng) {
  return entierSous(rng, 2) === 1;
}
// Fisher-Yates descendant : i de n−1 à 1, j = entierSous(i + 1), échange.
export function melanger(rng, tableau) {
  for (let i = tableau.length - 1; i >= 1; i--) {
    const j = entierSous(rng, i + 1);
    [tableau[i], tableau[j]] = [tableau[j], tableau[i]];
  }
  return tableau;
}

// MARK: - Dates (numéro de jour UTC, graine yyyymmdd)

export function dateKeyOf(y, m, d) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
// Lance une Error sur une clé malformée (aaaa-mm-jj strict, qui doit survivre
// à l'aller-retour : « 2026-13-01 » est refusée) : dans cet outillage, une
// mauvaise clé doit échouer bruyamment.
export function dayNumberOf(dateKey) {
  const n = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    ? Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86400000)
    : NaN;
  if (Number.isNaN(n) || dateKeyOfDayNumber(n) !== dateKey) {
    throw new Error(`clé de date invalide : ${dateKey}`);
  }
  return n;
}
export function dateKeyOfDayNumber(n) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
// Indulgent, contrairement à dayNumberOf : 0 sur une clé malformée, comme DailyChallenge.contentSeed côté Swift
// (compactMap Int : les morceaux non entiers sont écartés, il en faut trois).
export function contentSeed(dateKey) {
  const parts = dateKey.split("-").filter((p) => /^[+-]?\d+$/.test(p)).map(Number);
  if (parts.length !== 3) return 0;
  const [y, m, d] = parts;
  return y * 10000 + m * 100 + d;
}

// MARK: - Rotation des jeux (identifiants = GameType.rawValue)

export const JEUX_4 = ["sudoku", "motsFleches", "argots", "motCache"];
export const JEUX_9 = [
  "motCache", "sudoku", "pyramide", "suites", "motsFleches",
  "compte", "argots", "calculMental", "taboo",
];
export function segments(bascule9) {
  return [
    { depuis: 0, jeux: JEUX_4 },
    { depuis: bascule9, jeux: JEUX_9 },
  ];
}
export function gameForDayNumber(dayNumber, segs) {
  let s = segs[0];
  for (const seg of segs) if (dayNumber >= seg.depuis) s = seg;
  const n = s.jeux.length;
  const i = dayNumber - s.depuis;
  return s.jeux[((i % n) + n) % n];
}

// MARK: - Pyramide et Mot Interdit : huit manches du jour

export const MANCHES_SOLO = 8;
export const DECALAGE_PYRAMIDE = 101;
export const DECALAGE_TABOO = 202;

// Filtre d'abord (au moins deux indices, ordre du pool), tire ensuite : un mot
// injouable tiré puis écarté donnerait sept manches à certains. C'est la forme
// publiée dans daily.json.
export function manchesDuJour(pool, seed) {
  const pyramide = pool.pyramide.filter((p) => (p.hints?.length ?? 0) >= 2);
  const taboo = pool.taboo.filter((t) => t.forbidden.length >= 2);
  const rngP = mulberry32((seed + DECALAGE_PYRAMIDE) >>> 0);
  const rngT = mulberry32((seed + DECALAGE_TABOO) >>> 0);
  return {
    pyramideWords: pickIndices(rngP, MANCHES_SOLO, pyramide.length)
      .map((i) => ({ word: pyramide[i].word, hints: pyramide[i].hints })),
    tabooWords: pickIndices(rngT, MANCHES_SOLO, taboo.length)
      .map((i) => ({ word: taboo[i].word, forbidden: taboo[i].forbidden })),
  };
}

// Argots : dix mots sur la graine nue (inchangé depuis la v1.0).
export function argotWordsDuJour(argot, seed) {
  return pickIndices(mulberry32(seed), 10, argot.length).map((i) => argot[i].word);
}

// MARK: - Calcul Mental : quinze questions

export const CALCUL_QUESTIONS = 15;
// Symboles = MathOperation.rawValue (U+2212 pour −, U+00D7 pour ×).
export const OPERATIONS_DEFI = ["+", "−", "×"];

export function questionCalcul(rng, ops) {
  if (ops.length === 0) ops = ["+"]; // repli identique à Swift (addition)
  const op = ops[entierSous(rng, ops.length)];
  switch (op) {
    case "+": {
      const a = entierEntre(rng, 1, 50), b = entierEntre(rng, 1, 50);
      return { a, b, op, reponse: a + b };
    }
    case "−": {
      const a = entierEntre(rng, 10, 99), b = entierEntre(rng, 1, a);
      return { a, b, op, reponse: a - b };
    }
    case "×": {
      const a = entierEntre(rng, 2, 12), b = entierEntre(rng, 2, 12);
      return { a, b, op, reponse: a * b };
    }
    case "÷": {
      const b = entierEntre(rng, 2, 9), r = entierEntre(rng, 2, 12);
      return { a: b * r, b, op, reponse: r };
    }
  }
  throw new Error(`opération inconnue ${op}`);
}

export function calculDuJour(seed) {
  const rng = mulberry32(seed);
  return Array.from({ length: CALCUL_QUESTIONS }, () => questionCalcul(rng, OPERATIONS_DEFI));
}

// MARK: - Le Compte est bon : six plaques et une cible

export const COMPTE_ESSAIS_MAX = 200;

function appliquer(op, a, b) {
  switch (op) {
    case "+": return a + b;
    case "−": return a > b ? a - b : b > a ? b - a : null;
    case "×": return a * b;
    case "÷": {
      const hi = Math.max(a, b), lo = Math.min(a, b);
      return lo > 0 && hi % lo === 0 ? hi / lo : null;
    }
  }
  return null;
}

// Atteignabilité exacte, même sémantique que CompteViewModel.solve : deux
// plaques se combinent en une, résultats entiers strictement positifs.
export function soluble(nombres, cible) {
  if (nombres.includes(cible)) return true;
  if (nombres.length < 2) return false;
  for (let i = 0; i < nombres.length; i++) {
    for (let j = i + 1; j < nombres.length; j++) {
      const a = nombres[i], b = nombres[j];
      const reste = nombres.filter((_, k) => k !== i && k !== j);
      for (const op of ["+", "−", "×", "÷"]) {
        const v = appliquer(op, a, b);
        if (v === null || v === a || v === b) continue;
        if (v === cible || soluble([...reste, v], cible)) return true;
      }
    }
  }
  return false;
}

export function tirageCompte(rng) {
  let plaques = [];
  let cible = 0;
  for (let essai = 0; essai < COMPTE_ESSAIS_MAX; essai++) {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 50, 75, 100];
    melanger(rng, pool);
    plaques = pool.slice(0, 6);
    cible = entierEntre(rng, 101, 999);
    if (soluble(plaques, cible)) break;
  }
  return { plaques, cible };
}

export function compteDuJour(seed) {
  return tirageCompte(mulberry32(seed));
}

// MARK: - Suites Logiques : dix questions

export const SUITES_QUESTIONS = 10;

// Familles dans l'ordre de DefiGenerateurs.questionSuites ; chacune rend
// { termes, reponse } en tirant ses paramètres dans l'ordre écrit.
const FAMILLES = [
  (r) => { // 0 — arithmétique : +d
    const d = entierEntre(r, 2, 15), a = entierEntre(r, 1, 30);
    return { termes: [0, 1, 2, 3, 4].map((k) => a + d * k), reponse: a + d * 5 };
  },
  (r) => { // 1 — géométrique : ×q
    const q = entierEntre(r, 2, 3), a = entierEntre(r, 1, 6);
    const t = [a];
    for (let k = 0; k < 4; k++) t.push(t[t.length - 1] * q);
    return { termes: t, reponse: t[t.length - 1] * q };
  },
  (r) => { // 2 — alternée : +x, −y
    const x = entierEntre(r, 5, 12), y = entierEntre(r, 1, 4), a = entierEntre(r, 1, 20);
    const t = [a];
    for (let k = 0; k < 4; k++) t.push(t[t.length - 1] + (k % 2 === 0 ? x : -y));
    return { termes: t, reponse: t[t.length - 1] + x };
  },
  (r) => { // 3 — écarts croissants : +s, +2s…
    const s = entierEntre(r, 1, 4), a = entierEntre(r, 1, 15);
    const t = [a];
    for (let k = 1; k <= 4; k++) t.push(t[t.length - 1] + s * k);
    return { termes: t, reponse: t[t.length - 1] + s * 5 };
  },
  (r) => { // 4 — carrés décalés : n² + c
    const c = entierEntre(r, -2, 5), debut = entierEntre(r, 1, 4);
    const t = [0, 1, 2, 3, 4].map((k) => (debut + k) * (debut + k) + c);
    const n = debut + 5;
    return { termes: t, reponse: n * n + c };
  },
  (r) => { // 5 — Fibonacci : somme des deux précédents
    const a = entierEntre(r, 1, 5), b = entierEntre(r, 1, 7);
    const t = [a, b];
    for (let k = 0; k < 3; k++) t.push(t[t.length - 1] + t[t.length - 2]);
    return { termes: t, reponse: t[4] + t[3] };
  },
  (r) => { // 6 — doublement décalé : ×2 ± c
    const c = entierEntre(r, 1, 3), a = entierEntre(r, 2, 6), plus = booleen(r);
    const t = [a];
    for (let k = 0; k < 4; k++) t.push(t[t.length - 1] * 2 + (plus ? c : -c));
    return { termes: t, reponse: t[t.length - 1] * 2 + (plus ? c : -c) };
  },
];

export function questionSuites(rng) {
  const famille = entierSous(rng, FAMILLES.length);
  const { termes, reponse } = FAMILLES[famille](rng);
  const ecart = Math.abs(reponse - termes[termes.length - 1]);
  const demi = Math.max(1, Math.trunc(ecart / 2));
  const candidats = [
    reponse + demi, reponse - demi, reponse + 1, reponse - 1,
    reponse + ecart, reponse - ecart, reponse + 2, reponse + 3,
  ];
  const choix = [reponse];
  for (const c of candidats) {
    if (choix.length >= 4) break;
    if (c !== reponse && c > 0 && !choix.includes(c)) choix.push(c);
  }
  let bump = 4;
  while (choix.length < 4) {
    const c = reponse + bump;
    if (!choix.includes(c)) choix.push(c);
    bump += 3;
  }
  melanger(rng, choix);
  return { famille, termes, reponse, choix };
}

export function suitesDuJour(seed) {
  const rng = mulberry32(seed);
  return Array.from({ length: SUITES_QUESTIONS }, () => questionSuites(rng));
}
