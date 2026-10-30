# 20: Add an eval suite that runs a labeled gold set through the real pipeline

**What to build:** `npm run eval` runs every document in the gold set's `manifest.json` through the same call `npm run smoke` makes, against the live model in `.env.local`, and reports recall on planted clauses, groundedness of quoted sentences, and flags on documents that should come back clean. Each run is saved under `eval-runs/` as a `.txt` and a `.json`. No app code, prompt or model setting changes. The gold set is copied, not retyped, from the instructor's repo into `eval/gold-set/`. The measures and their limits are written into `PRD.md` under "How we measure it", and the method and decisions into `eval/README.md`.

**Blocked by:** 03, 19

**Status:** done

- [x] `npm run eval` runs all nine gold-set documents and prints recall, groundedness and clean-document results, each rate as count/count and a percentage.
- [x] The gold set's seven clause types are mapped onto this product's, the mapping is written into `eval/README.md`, and the five types the PRD does not flag are listed as out of scope and never counted as misses.
- [x] A planted clause counts as found when a flag quotes an overlapping sentence; whether the flag named the right type is reported separately.
- [x] A document whose model call fails is left out of every denominator, and the run says how many were left out.
- [x] Recall is split by whether the planted sentence contains a curly quote or apostrophe, a non-breaking space, an fi or fl ligature, an em dash, or two spaces in a row.
- [x] Each run is saved to `eval-runs/` as a `.txt` and a `.json` named for its start time, with every flag's document, clause type, bucket, confidence, quoted sentence, groundedness and matched planted clauses.
- [x] A test in the normal suite, with no network, checks that every gold-set sentence appears exactly once in its document.
- [x] `PRD.md` has a "How we measure it" section that states the limit: a model wrote the gold set, so the numbers are an upper bound and never a promise to a reader.

## Comments

The corpus is not made of leases and plants only two of the six ranked clause types, so the first run measures less than the ticket title suggests. `eval/README.md` says so under "What the numbers cannot tell you". A lease gold set with deposit, early-termination, right-of-entry and guest-restriction clauses planted would be the next ticket, not part of this one.
