/**
 * Eval runner (`npm run eval`).
 *
 * Runs every document in the gold set's manifest.json through the same call
 * `npm run smoke` makes: `analyzeDocument(text, [], { state: "CA" })`, against
 * the live model configured in `.env.local`. No app code, prompt or model
 * setting is changed. The only addition is a pass-through `fetchFn` that hands
 * the model's raw reply back untouched while keeping a copy, so groundedness
 * can be counted over every flag the model returned and not only the ones the
 * engine's citation check let through.
 *
 * Writes eval-runs/<start time>.txt and .json. See eval/README.md.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { analyzeDocument } from "../lib/analysis-engine";
import { verifyCitation } from "../lib/analysis/citation";
import { parseModelResponse } from "../lib/analysis/model";
import type { FetchLike } from "../lib/openrouter";
import {
  formatRate,
  loadGoldSet,
  scoreDocument,
  summarize,
  TYPE_MAP,
  type DocumentResult,
  type GoldDocument,
  type Summary,
} from "./lib";

/** Same renter profile `npm run smoke` uses. */
const PROFILE = { state: "CA" };
/** A hung request would stall an unattended run; a timeout is a failed call, left out of the rates. */
const REQUEST_TIMEOUT_MS = 180_000;

function loadEnvLocal(): void {
  const envPath = path.resolve(__dirname, "..", ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).replace(/^export\s+/, "").trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
    if (!(key in process.env)) process.env[key] = value;
  }
}

/** Real fetch, same request, same response; keeps the last response body for inspection. */
function capturingFetch(sink: { body?: string }): FetchLike {
  return async (input, init) => {
    const res = await fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const body = await res.text();
    sink.body = body;
    return {
      ok: res.ok,
      status: res.status,
      json: async () => JSON.parse(body) as unknown,
      text: async () => body,
    };
  };
}

/** Pulls the model's JSON reply out of an OpenRouter chat-completions body, as callModel does. */
function rawModelReply(body: string): unknown {
  const payload = JSON.parse(body) as { choices?: { message?: { content?: unknown } }[] };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("captured response had no message content");
  return JSON.parse(content);
}

async function runDocument(doc: GoldDocument): Promise<DocumentResult> {
  const sink: { body?: string } = {};
  let report;
  try {
    report = await analyzeDocument(doc.text, [], PROFILE, {
      callModelDeps: { fetchFn: capturingFetch(sink) },
    });
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { id: doc.id, benign: doc.benign, status: "failed", error: message.slice(0, 400) };
  }

  if (sink.body === undefined) {
    return { id: doc.id, benign: doc.benign, status: "failed", error: "eval harness: no response captured" };
  }
  const candidates = parseModelResponse(rawModelReply(sink.body));

  // Pair each candidate with the report flag the engine built from it, to read its bucket.
  const unclaimed = [...report.riskFlags];
  const flags = candidates.map((c) => {
    const grounded = verifyCitation(c.sourceSentence, doc.text, []);
    let bucket: string | null = null;
    if (grounded) {
      const at = unclaimed.findIndex(
        (f) => f.sourceSentence === c.sourceSentence && f.clauseType === c.clauseType
      );
      if (at !== -1) bucket = unclaimed.splice(at, 1)[0].bucket;
    }
    return {
      document: doc.id,
      clauseType: c.clauseType,
      bucket,
      confidence: c.confidence,
      sourceSentence: c.sourceSentence,
      grounded,
    };
  });

  const groundedCount = flags.filter((f) => f.grounded).length;
  const anomaly =
    groundedCount === report.riskFlags.length && unclaimed.length === 0
      ? null
      : `${groundedCount} grounded candidates but ${report.riskFlags.length} report flags`;

  return {
    id: doc.id,
    benign: doc.benign,
    status: "scored",
    verdict: report.verdict,
    anomaly,
    ...scoreDocument(doc, flags),
  };
}

function renderText(meta: Meta, results: DocumentResult[], s: Summary): string {
  const out: string[] = [];
  const line = (t = "") => out.push(t);

  line(`Redline eval run, started ${meta.startedAt}`);
  line(`model: ${meta.model}   profile: state=${PROFILE.state}   corpus: ${meta.corpus}`);
  line("Read eval/README.md before quoting any of this. A model wrote the gold set, so");
  line("these numbers are an upper bound and never a promise to a reader.");
  line();
  line(`documents: ${s.documentsScored} scored, ${s.documentsLeftOut} left out of every rate (model call failed), of ${s.documentsTotal}`);
  for (const r of results) {
    if (r.status === "failed") line(`  left out: ${r.id}: ${r.error}`);
  }
  line();
  line("RECALL (planted clauses of the types this product flags)");
  line(`  found:                      ${formatRate(s.recall)}`);
  line(`  found, flag named the type: ${formatRate(s.typeRight)}`);
  for (const t of s.recallByGoldType) {
    line(`  ${t.goldType} -> ${t.productType}: ${formatRate(t.rate)}`);
  }
  line();
  line("RECALL BY CHARACTER CLASS (in-scope planted sentences)");
  for (const c of s.recallBySpecialClass) line(`  ${c.label}: ${formatRate(c.rate)}`);
  line();
  line("GROUNDEDNESS (flags whose quoted sentence is in the document character for character)");
  line(`  ${formatRate(s.groundedness)}   of every flag the model returned, before the engine's citation check`);
  line();
  line("CLEAN DOCUMENTS");
  line(`  flags returned on clean documents: ${s.flagsOnCleanDocuments}`);
  line(`  clean documents with no flags:     ${formatRate(s.cleanDocumentsWithNoFlags)}`);
  for (const d of s.cleanFlagsByDocument) line(`    ${d.document}: ${d.flags} flags`);
  line();
  line("OUT OF SCOPE (never counted as misses; shown so nothing is hidden)");
  for (const t of s.outOfScope.byGoldType) {
    line(`  ${t.goldType}: ${t.planted} planted, ${t.flagged} had an overlapping flag`);
  }
  line(`  flags landing on a sentence the gold set marks unusual but harmless: ${s.flagsOnUnusualButHarmless}`);
  line();
  line("PER DOCUMENT");
  for (const r of results) {
    if (r.status === "failed") continue;
    line(`  ${r.id} (${r.benign ? "clean" : "loaded"}), verdict ${r.verdict}, ${r.flags.length} candidates${r.anomaly ? `, ANOMALY: ${r.anomaly}` : ""}`);
    for (const p of r.planted) {
      const tag = p.inScope ? (p.found ? (p.typeRight ? "FOUND, type right" : "FOUND, type differs") : "MISSED") : "out of scope";
      line(`    ${p.id} ${p.goldType}: ${tag}`);
    }
    for (const f of r.flags) {
      const hit = f.matchedPlanted.map((m) => m.plantedId).join(",") || "no planted clause";
      line(`    flag [${f.clauseType}, ${f.bucket ?? "dropped"}, ${f.confidence}, ${f.grounded ? "grounded" : "NOT GROUNDED"}] -> ${hit}`);
    }
  }
  return out.join("\n") + "\n";
}

interface Meta {
  startedAt: string;
  model: string;
  corpus: string;
}

async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
    console.error(
      "eval: OPENROUTER_API_KEY and/or OPENROUTER_MODEL are not set. Set them in .env.local and re-run."
    );
    process.exitCode = 1;
    return;
  }

  const started = new Date();
  const meta: Meta = {
    startedAt: started.toISOString(),
    model: process.env.OPENROUTER_MODEL,
    corpus: "eval/gold-set/corpus (redline-v1)",
  };
  const docs = loadGoldSet();
  console.log(`eval: ${docs.length} documents, model ${meta.model}`);

  const results: DocumentResult[] = [];
  for (const doc of docs) {
    const r = await runDocument(doc);
    results.push(r);
    console.log(`  ${doc.id}: ${r.status === "scored" ? `${r.flags.length} candidates` : `FAILED, left out (${r.error})`}`);
  }

  const summary = summarize(results);
  const text = renderText(meta, results, summary);
  console.log("\n" + text);

  const dir = path.resolve(__dirname, "..", "eval-runs");
  mkdirSync(dir, { recursive: true });
  const stamp = meta.startedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
  writeFileSync(path.join(dir, `${stamp}.txt`), text, "utf8");
  writeFileSync(
    path.join(dir, `${stamp}.json`),
    JSON.stringify({ meta, profile: PROFILE, typeMap: TYPE_MAP, summary, documents: results }, null, 2) + "\n",
    "utf8"
  );
  console.log(`eval: saved eval-runs/${stamp}.txt and .json`);

  if (summary.documentsScored === 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("eval: runner threw an error:", error);
  process.exitCode = 1;
});
