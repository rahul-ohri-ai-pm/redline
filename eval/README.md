# Eval suite

`npm run eval` runs every document in `eval/gold-set/corpus/manifest.json`
through the live model and reports three things: recall on planted clauses,
groundedness of quoted sentences, and flags on documents that should come
back clean. Each run is saved to `eval-runs/<start time>.txt` and `.json`.

It needs `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in `.env.local`, the same
as `npm run smoke`. The definitions of the three measures are in `PRD.md`,
"How we measure it". This file records how the suite was built and the
decisions made along the way, with the reason for each.

**Read this before quoting a number.** A model wrote the gold set, and its
documents are not residential leases (see "What the numbers cannot tell you").
Treat every rate as an upper bound. None belongs in copy a reader sees.

## What runs

For each document the runner calls `analyzeDocument(text, [], { state: "CA" })`,
which is the call `scripts/smoke.ts` makes, with the same profile. No app code,
prompt or model setting was changed. The model and key come from `.env.local`.

The one addition is a pass-through `fetchFn` handed to `analyzeDocument` through
its existing `callModelDeps` seam. It sends the same request, returns the same
response, and keeps a copy of the reply. The engine drops any flag whose quote is
not in the document before it builds the report, so the report alone can never
show an ungrounded flag. The copy is how groundedness gets counted over every
flag the model returned.

## Clause type mapping

The gold set plants seven clause types. `PRD.md` "My red lines" ranks six lease
clause types and routes everything else to a catch-all, "unusual".

| Gold set type | This product's type | In scope |
|---|---|---|
| `fee-escalators-and-late-fees` | `hidden-fee` | yes |
| `auto-renewal` | `auto-renewal` | yes |
| `arbitration-and-class-action-waiver` | none | no |
| `unilateral-modification` | none | no |
| `non-compete` | none | no |
| `limitation-of-liability` | none | no |
| `indemnification` | none | no |

The four product types with no gold counterpart (`deposit-deduction`,
`early-termination`, `right-of-entry`, `guest-restriction`) have no planted
clause, so the suite cannot measure recall on them at all.

Out of scope, and why: the five unmapped types are not among the six clause types
the PRD says this product flags. They are contract-law terms from consumer and
employment agreements, and a lease can only reach them through the "unusual"
catch-all, which the PRD does not promise to find any particular clause. Counting
them would score the product against a brief it does not have. They are never
counted as misses. The run prints how many of them an overlapping flag landed on,
labelled informational, so the exclusion hides nothing.

`fee-escalators-and-late-fees` maps to `hidden-fee` because the PRD's first
category is "hidden/wallet-impacting fees", and late charges and fee escalators
are charges the renter pays that the base price does not show. The closer
alternatives, `early-termination` and `deposit-deduction`, are about leaving the
agreement and getting money back, not about extra charges while it runs.

## Matching a flag to a planted clause

A planted clause counts as found when a flag that reached the report quotes a
sentence sharing at least 20 characters of position in the document with the
planted sentence, or all of the shorter one if it is shorter than 20. Position,
not wording, because the engine already guarantees every shipped quote is a
verbatim substring. A flag that quotes a whole paragraph around the planted
sentence counts. A flag that quotes the neighbouring sentence does not. One flag
can match two adjacent planted clauses; that leniency is deliberate and small.

Whether the flag named the right type is reported separately: found clauses where
at least one overlapping flag carried the mapped product type, out of found.

Only flags that reached the report count toward recall. A flag dropped by the
citation check never reaches a renter, so it cannot be a hit.

## Decisions made without asking

- **Branch base.** The repo has no `main`; the default branch is `master`.
  `add-eval-suite` was cut from it.
- **No eval existed.** No `eval` script in `package.json`, no eval ticket under
  `.scratch/`, no run-record folder. The only "eval" in the repo was a line in
  `README.md` listing it as future work, and `.scratch/flush-eval/`, which tests
  the `flush` skill's trigger and has nothing to do with Redline.
- **The document-type gate is bypassed**, as it is in `npm run smoke`, because
  both call `analyzeDocument` directly. The gate would refuse every gold-set
  document, since none is a lease.
- **State is CA** for every document, copied from smoke. The gold documents name
  no state; a fixed profile keeps runs comparable.
- **"Severity" is saved as `bucket` plus `confidence`.** The product has no
  severity score; ADR 0003 chose action buckets over one. The gold set's
  `expectedSeverityBand` is not scored.
- **Failed calls.** A document whose model call throws or times out (180 s, set in
  the runner) is left out of every denominator and the run prints how many. There
  is no retry, because a retry would hide the failure rate.
- **Exit code.** The run exits non-zero if the key is missing or no document was
  scored, never because a rate is low. It is a measurement, not a gate.
- **Character classes.** Curly quotes are U+2018, U+2019, U+201C, U+201D. Ligatures
  are U+FB01 and U+FB02 only. Recall is printed for sentences with any of the five
  classes, sentences with none, and each class on its own.
- **Run records are committed.** They hold model output on synthetic documents and
  no secrets. `eval-runs/` is not ignored.
- **`.gitattributes` marks `eval/gold-set/**` as `-text`.** The machine has
  `core.autocrlf=true`, which would rewrite line endings in files whose bytes the
  suite compares character for character.
- **The gold set was copied untouched**, with `cp`, and checked identical with
  `diff -r` against the clone. Its two READMEs describe the instructor's own repo
  (`npm run verify:corpus`, `scripts/eval/`, `src/`), which does not exist here.
  They were left as they are so the copy stays byte for byte the source.
- **No dependency was added.** `tsx` and `vitest` were already present.
- **Run-to-run variance is large and not yet measured.** The task asked for one
  run. A first run was discarded because the gold set had been copied with CRLF
  line endings by a clone under `core.autocrlf=true`; it was recopied as LF and
  the run record removed. That discarded run scored recall 13/15 and groundedness
  69/74, against 9/15 and 55/57 on the kept run, on text that differed only in
  line endings. Earlier smoke runs on one fixture returned 1, 16, 19 and 13 flags.
  Read any single run's rates as one draw, not as the value.

## What the numbers cannot tell you

- **The documents are not leases.** They are a gym membership, a SaaS plan, an
  offer letter, a storage rental, a phone plan, an internship, a garden licence, a
  library volunteer sheet and a swim registration. The product's prompt tells the
  model it is reviewing a residential lease. Recall here says how well the model
  finds fee and renewal language in other consumer contracts under a lease prompt,
  not how well it reads leases. The clean-document figure has the same limit.
- **Few instances.** In scope there are 15 planted clauses: 6 auto-renewal, 9 fee.
  The character-class split rests on 4 sentences carrying any of the five classes.
  Every rate prints its counts for that reason.
- **A model wrote the corpus**, so the clauses are hidden the way a model thinks
  they hide, and the phrasing is likely to be recognisable to one. Real leases
  will be harder, not easier.
- **Four of the six product types are not measured at all.**

## Files

- `run.ts`: the runner behind `npm run eval`.
- `lib.ts`: gold-set loading, the type map, matching, and the rates. No network.
- `__tests__/gold-set.test.ts`: runs with `npm test`, no network. Checks that every
  planted sentence, exit sentence, unusual-but-harmless sentence and
  question-answer sentence appears exactly once in its document, and tests the
  matching and counting.
- `gold-set/`: the instructor's corpus and fixtures, copied from
  `https://github.com/ankitvirmani/redline` at `tests/corpus` and `tests/fixtures`.
