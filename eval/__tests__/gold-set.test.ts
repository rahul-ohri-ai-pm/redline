import { describe, expect, it } from "vitest";
import {
  GOLD_TYPES,
  TYPE_MAP,
  findAll,
  formatRate,
  goldSentences,
  loadGoldSet,
  overlapsPlanted,
  scoreDocument,
  specialClassesIn,
  summarize,
  type DocumentResult,
} from "../lib";

const docs = loadGoldSet();

describe("gold set integrity (no network)", () => {
  it("loads the nine documents the manifest names", () => {
    expect(docs.map((d) => d.id)).toHaveLength(9);
  });

  for (const doc of docs) {
    it(`${doc.id}: every gold sentence appears exactly once in its document`, () => {
      const problems = goldSentences(doc)
        .map(({ label, sentence }) => ({ label, count: findAll(doc.text, sentence).length }))
        .filter((r) => r.count !== 1)
        .map((r) => `${r.label} appears ${r.count} times`);
      expect(problems).toEqual([]);
    });
  }

  it("planted clauses use only the seven known types, and the map covers all of them", () => {
    const seen = new Set(docs.flatMap((d) => d.planted.map((p) => p.clauseType)));
    for (const t of seen) expect(GOLD_TYPES).toContain(t);
    expect(Object.keys(TYPE_MAP).sort()).toEqual([...GOLD_TYPES].sort());
  });

  it("benign documents plant nothing", () => {
    for (const d of docs.filter((x) => x.benign)) expect(d.planted).toEqual([]);
  });
});

describe("matching and scoring", () => {
  const text = "Alpha one. The fee is $45 a month, billed on the first. Omega last.";
  const planted = "The fee is $45 a month, billed on the first.";

  it("counts a quote that overlaps the planted sentence, and one that contains it", () => {
    expect(overlapsPlanted(text, "The fee is $45 a month", planted)).toBe(true);
    expect(overlapsPlanted(text, text, planted)).toBe(true);
  });

  it("does not count a neighbouring sentence", () => {
    expect(overlapsPlanted(text, "Alpha one.", planted)).toBe(false);
    expect(overlapsPlanted(text, "Omega last.", planted)).toBe(false);
  });

  it("detects each retyped-character class", () => {
    expect(specialClassesIn("it’s")).toEqual(["curly quote or apostrophe"]);
    expect(specialClassesIn("a b")).toEqual(["non-breaking space"]);
    expect(specialClassesIn("oﬁce")).toEqual(["fi or fl ligature"]);
    expect(specialClassesIn("a — b")).toEqual(["em dash"]);
    expect(specialClassesIn("a  b")).toEqual(["two spaces in a row"]);
    expect(specialClassesIn("plain text.")).toEqual([]);
  });

  it("leaves failed documents and out-of-scope clauses out of recall", () => {
    const withFee = docs.find((d) => d.planted.some((p) => TYPE_MAP[p.clauseType] === "hidden-fee"))!;
    const fee = withFee.planted.find((p) => TYPE_MAP[p.clauseType] === "hidden-fee")!;
    const scored = scoreDocument(withFee, [
      {
        document: withFee.id,
        clauseType: "unusual",
        bucket: "clarify",
        confidence: "high",
        sourceSentence: fee.sourceSentence,
        grounded: true,
      },
    ]);
    const results: DocumentResult[] = [
      { id: withFee.id, benign: false, status: "scored", verdict: "risks-found", anomaly: null, ...scored },
      { id: "broken", benign: false, status: "failed", error: "boom" },
    ];
    const s = summarize(results);
    expect(s.documentsLeftOut).toBe(1);
    const inScope = withFee.planted.filter((p) => TYPE_MAP[p.clauseType] !== null).length;
    expect(s.recall.den).toBe(inScope);
    expect(s.recall.num).toBe(1);
    // Found, but the flag said "unusual", so the type was not named right.
    expect(s.typeRight).toEqual({ num: 0, den: 1 });
    expect(s.outOfScope.planted).toBe(withFee.planted.length - inScope);
  });

  it("does not count an ungrounded candidate as a hit, but does count it against groundedness", () => {
    const d = docs.find((x) => x.planted.length > 0)!;
    const scored = scoreDocument(d, [
      {
        document: d.id,
        clauseType: "hidden-fee",
        bucket: null,
        confidence: "high",
        sourceSentence: d.planted[0].sourceSentence.replace(/[’ ]/g, " "),
        grounded: false,
      },
    ]);
    const s = summarize([{ id: d.id, benign: false, status: "scored", verdict: "x", anomaly: null, ...scored }]);
    expect(s.recall.num).toBe(0);
    expect(s.groundedness).toEqual({ num: 0, den: 1 });
  });

  it("prints a rate as count/count and a percentage", () => {
    expect(formatRate({ num: 3, den: 4 })).toBe("3/4 (75.0%)");
    expect(formatRate({ num: 0, den: 0 })).toBe("0/0 (n/a)");
  });
});
