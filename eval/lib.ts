/**
 * Pure logic for the eval suite: loading the gold set, mapping its clause
 * types onto this product's, matching flags to planted clauses, and
 * computing the rates. Nothing in here touches the network, so the normal
 * test suite can import it. The runner is `eval/run.ts`.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import type { ClauseType } from "../lib/analysis/types";

export const GOLD_ROOT = path.resolve(__dirname, "gold-set", "corpus");

/** The seven clause types the gold set plants. */
export const GOLD_TYPES = [
  "arbitration-and-class-action-waiver",
  "unilateral-modification",
  "non-compete",
  "auto-renewal",
  "limitation-of-liability",
  "indemnification",
  "fee-escalators-and-late-fees",
] as const;
export type GoldType = (typeof GOLD_TYPES)[number];

/**
 * Gold type -> this product's clause type. `null` means the product does not
 * flag that type (PRD.md "My red lines" ranks six lease clause types and
 * routes everything else to "unusual"), so a planted clause of it is out of
 * scope and is never counted as a miss. The reasoning is in eval/README.md.
 */
export const TYPE_MAP: Record<GoldType, ClauseType | null> = {
  "fee-escalators-and-late-fees": "hidden-fee",
  "auto-renewal": "auto-renewal",
  "arbitration-and-class-action-waiver": null,
  "unilateral-modification": null,
  "non-compete": null,
  "limitation-of-liability": null,
  indemnification: null,
};

export interface PlantedClause {
  id: string;
  clauseType: GoldType;
  sourceSentence: string;
  expectedSeverityBand: string;
  exit: { text: string; sourceSentence: string } | null;
}

interface Sidecar {
  document: string;
  plantedClauses: PlantedClause[];
}

interface Questions {
  document: string;
  grounded: { question: string; expectedSourceSentence: string }[];
  ungrounded: { question: string }[];
}

interface ManifestEntry {
  id: string;
  document: string;
  sidecar: string;
  questions?: string;
  benign: boolean;
  unusualButHarmless: string[];
}

export interface GoldDocument {
  id: string;
  benign: boolean;
  text: string;
  planted: PlantedClause[];
  unusualButHarmless: string[];
  /** Expected source sentences from the question set, if the document has one. */
  questionSentences: string[];
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** Reads manifest.json and everything it points at. Paths are relative to the corpus folder. */
export function loadGoldSet(root: string = GOLD_ROOT): GoldDocument[] {
  const manifest = readJson<{ documents: ManifestEntry[] }>(path.join(root, "manifest.json"));
  return manifest.documents.map((entry) => {
    const sidecar = readJson<Sidecar>(path.resolve(root, entry.sidecar));
    const questions = entry.questions
      ? readJson<Questions>(path.resolve(root, entry.questions))
      : null;
    return {
      id: entry.id,
      benign: entry.benign,
      // Read as-is. No trimming, no normalisation: the characters are the point.
      text: readFileSync(path.resolve(root, entry.document), "utf8"),
      planted: sidecar.plantedClauses,
      unusualButHarmless: entry.unusualButHarmless,
      questionSentences: questions ? questions.grounded.map((q) => q.expectedSourceSentence) : [],
    };
  });
}

/** Every start index at which `needle` occurs in `haystack`, overlapping hits included. */
export function findAll(haystack: string, needle: string): number[] {
  if (needle.length === 0) return [];
  const hits: number[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return hits;
    hits.push(at);
    from = at + 1;
  }
}

/** Every gold-set sentence that must appear exactly once in its document. */
export function goldSentences(doc: GoldDocument): { label: string; sentence: string }[] {
  const out: { label: string; sentence: string }[] = [];
  for (const p of doc.planted) {
    out.push({ label: `${p.id} sourceSentence`, sentence: p.sourceSentence });
    if (p.exit) out.push({ label: `${p.id} exit.sourceSentence`, sentence: p.exit.sourceSentence });
  }
  doc.unusualButHarmless.forEach((s, i) =>
    out.push({ label: `unusualButHarmless[${i}]`, sentence: s })
  );
  doc.questionSentences.forEach((s, i) =>
    out.push({ label: `question[${i}].expectedSourceSentence`, sentence: s })
  );
  return out;
}

// --- Character classes models tend to retype -------------------------------

export const SPECIAL_CLASSES = {
  "curly quote or apostrophe": /[‘’“”]/,
  "non-breaking space": / /,
  "fi or fl ligature": /[ﬁﬂ]/,
  "em dash": /—/,
  "two spaces in a row": / {2}/,
} as const;
export type SpecialClass = keyof typeof SPECIAL_CLASSES;

export function specialClassesIn(sentence: string): SpecialClass[] {
  return (Object.keys(SPECIAL_CLASSES) as SpecialClass[]).filter((k) =>
    SPECIAL_CLASSES[k].test(sentence)
  );
}

// --- Matching ---------------------------------------------------------------

/** Characters two quotes must share to count as overlapping, capped by the shorter quote. */
export const MIN_OVERLAP_CHARS = 20;

/**
 * True when `flagSentence` (which must already be known to sit in `text`)
 * shares at least MIN_OVERLAP_CHARS characters of position with the planted
 * sentence, or all of the shorter one if that is shorter. Position-based, so
 * a flag quoting a whole paragraph around the planted sentence counts, and a
 * flag quoting a neighbouring sentence does not.
 */
export function overlapsPlanted(text: string, flagSentence: string, planted: string): boolean {
  const plantedAt = text.indexOf(planted);
  if (plantedAt === -1) return false;
  const need = Math.min(MIN_OVERLAP_CHARS, flagSentence.length, planted.length);
  for (const at of findAll(text, flagSentence)) {
    const shared =
      Math.min(at + flagSentence.length, plantedAt + planted.length) - Math.max(at, plantedAt);
    if (shared >= need) return true;
  }
  return false;
}

// --- Results ----------------------------------------------------------------

export interface FlagMatch {
  plantedId: string;
  goldType: GoldType;
  inScope: boolean;
  /** The flag's clause type is the product type the planted clause maps to. */
  typeRight: boolean;
}

export interface FlagRecord {
  document: string;
  /** Clause type the model gave the flag. */
  clauseType: ClauseType;
  /**
   * The product has no severity score (ADR 0003 chose action buckets), so the
   * closest thing a flag carries is its bucket. Null for a candidate the
   * citation check dropped before it became a flag.
   */
  bucket: string | null;
  confidence: string;
  sourceSentence: string;
  /** The quoted sentence appears in the document character for character. */
  grounded: boolean;
  matchedPlanted: FlagMatch[];
  matchesUnusualButHarmless: boolean;
}

export interface PlantedResult {
  id: string;
  goldType: GoldType;
  productType: ClauseType | null;
  inScope: boolean;
  sourceSentence: string;
  specialClasses: SpecialClass[];
  /** Some shipped (grounded) flag overlaps this planted sentence. */
  found: boolean;
  /** Some overlapping flag also carried the mapped product clause type. */
  typeRight: boolean;
}

export type DocumentResult =
  | {
      id: string;
      benign: boolean;
      status: "scored";
      verdict: string;
      flags: FlagRecord[];
      planted: PlantedResult[];
      /** Grounded candidates and report flags disagree. Should never happen. */
      anomaly: string | null;
    }
  | { id: string; benign: boolean; status: "failed"; error: string };

/** Scores one document's flags against its planted clauses. Only grounded flags count toward recall. */
export function scoreDocument(
  doc: GoldDocument,
  flags: Omit<FlagRecord, "matchedPlanted" | "matchesUnusualButHarmless">[]
): { flags: FlagRecord[]; planted: PlantedResult[] } {
  const records: FlagRecord[] = flags.map((f) => {
    const matchedPlanted: FlagMatch[] = [];
    let matchesUnusualButHarmless = false;
    if (f.grounded) {
      for (const p of doc.planted) {
        if (!overlapsPlanted(doc.text, f.sourceSentence, p.sourceSentence)) continue;
        const productType = TYPE_MAP[p.clauseType];
        matchedPlanted.push({
          plantedId: p.id,
          goldType: p.clauseType,
          inScope: productType !== null,
          typeRight: productType !== null && f.clauseType === productType,
        });
      }
      matchesUnusualButHarmless = doc.unusualButHarmless.some((u) =>
        overlapsPlanted(doc.text, f.sourceSentence, u)
      );
    }
    return { ...f, matchedPlanted, matchesUnusualButHarmless };
  });

  const planted: PlantedResult[] = doc.planted.map((p) => {
    const hits = records.flatMap((r) => r.matchedPlanted.filter((m) => m.plantedId === p.id));
    return {
      id: p.id,
      goldType: p.clauseType,
      productType: TYPE_MAP[p.clauseType],
      inScope: TYPE_MAP[p.clauseType] !== null,
      sourceSentence: p.sourceSentence,
      specialClasses: specialClassesIn(p.sourceSentence),
      found: hits.length > 0,
      typeRight: hits.some((h) => h.typeRight),
    };
  });

  return { flags: records, planted };
}

// --- Aggregates -------------------------------------------------------------

export interface Rate {
  num: number;
  den: number;
}

export function formatRate(r: Rate): string {
  if (r.den === 0) return `${r.num}/${r.den} (n/a)`;
  return `${r.num}/${r.den} (${((100 * r.num) / r.den).toFixed(1)}%)`;
}

export interface Summary {
  documentsTotal: number;
  documentsScored: number;
  documentsLeftOut: number;
  recall: Rate;
  /** Of the planted clauses that were found, how many had a flag naming the right type. */
  typeRight: Rate;
  recallByGoldType: { goldType: GoldType; productType: ClauseType; rate: Rate }[];
  recallBySpecialClass: { label: string; rate: Rate }[];
  groundedness: Rate;
  cleanDocumentsWithNoFlags: Rate;
  flagsOnCleanDocuments: number;
  cleanFlagsByDocument: { document: string; flags: number }[];
  /** Informational only: never part of recall. */
  outOfScope: { planted: number; flaggedAsAnything: number; byGoldType: { goldType: GoldType; planted: number; flagged: number }[] };
  flagsOnUnusualButHarmless: number;
}

export function summarize(results: DocumentResult[]): Summary {
  const scored = results.filter(
    (r): r is Extract<DocumentResult, { status: "scored" }> => r.status === "scored"
  );
  const planted = scored.flatMap((r) => r.planted);
  const inScope = planted.filter((p) => p.inScope);
  const outOfScope = planted.filter((p) => !p.inScope);
  const found = inScope.filter((p) => p.found);
  const allFlags = scored.flatMap((r) => r.flags);
  const clean = scored.filter((r) => r.benign);

  const recallByGoldType = GOLD_TYPES.flatMap((goldType) => {
    const productType = TYPE_MAP[goldType];
    if (productType === null) return [];
    const rows = inScope.filter((p) => p.goldType === goldType);
    return [
      {
        goldType,
        productType,
        rate: { num: rows.filter((p) => p.found).length, den: rows.length },
      },
    ];
  });

  const classLabels = Object.keys(SPECIAL_CLASSES) as SpecialClass[];
  const withAny = inScope.filter((p) => p.specialClasses.length > 0);
  const withNone = inScope.filter((p) => p.specialClasses.length === 0);
  const recallBySpecialClass = [
    { label: "sentence has at least one of the five", rows: withAny },
    { label: "sentence has none of the five", rows: withNone },
    ...classLabels.map((c) => ({
      label: `  contains ${c}`,
      rows: inScope.filter((p) => p.specialClasses.includes(c)),
    })),
  ].map(({ label, rows }) => ({
    label,
    rate: { num: rows.filter((p) => p.found).length, den: rows.length },
  }));

  const cleanFlagsByDocument = clean.map((r) => ({
    document: r.id,
    flags: r.flags.filter((f) => f.grounded).length,
  }));

  return {
    documentsTotal: results.length,
    documentsScored: scored.length,
    documentsLeftOut: results.length - scored.length,
    recall: { num: found.length, den: inScope.length },
    typeRight: { num: found.filter((p) => p.typeRight).length, den: found.length },
    recallByGoldType,
    recallBySpecialClass,
    groundedness: {
      num: allFlags.filter((f) => f.grounded).length,
      den: allFlags.length,
    },
    cleanDocumentsWithNoFlags: {
      num: cleanFlagsByDocument.filter((d) => d.flags === 0).length,
      den: cleanFlagsByDocument.length,
    },
    flagsOnCleanDocuments: cleanFlagsByDocument.reduce((n, d) => n + d.flags, 0),
    cleanFlagsByDocument,
    outOfScope: {
      planted: outOfScope.length,
      flaggedAsAnything: outOfScope.filter((p) => p.found).length,
      byGoldType: GOLD_TYPES.filter((t) => TYPE_MAP[t] === null).map((goldType) => {
        const rows = outOfScope.filter((p) => p.goldType === goldType);
        return { goldType, planted: rows.length, flagged: rows.filter((p) => p.found).length };
      }),
    },
    flagsOnUnusualButHarmless: allFlags.filter((f) => f.matchesUnusualButHarmless).length,
  };
}
