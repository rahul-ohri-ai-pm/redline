# Hand-labelling ten flags

A small local page for labelling ten flags from the eval by hand. The labels are
yours. Nothing in this folder labels a flag or suggests a label.

## Which run the flags came from

`eval-runs/2026-10-30T17-01-20Z.json`, the newest run record when the flags were
picked. The model was `z-ai/glm-5.3-flash`, with the same renter profile (`CA`)
the eval always uses.

## How the ten were picked

Only flags the reader would be shown are eligible: a flag whose quoted sentence is
not in its document character for character is left out. Then, in this order,
stopping as soon as there are ten:

1. Every flag that matched no planted clause, including flags on the documents
   that should come back clean.
2. Every flag that matched a planted clause but named a different clause type.
   This counts only planted clauses of the two types the product maps (hidden fee
   and auto-renewal). The product has no clause type for the other five gold-set
   types, so there is no "different" type to compare against for those.
3. Flags from the most severe band, then the next band down if that runs out.
   The product has no severity score (ADR 0003 chose action buckets), so the bands
   are its action buckets, ordered `remove-modify`, then `push-on`, then
   `clarify`. `remove-modify` is the strongest action: it is the only bucket that
   carries a drafted counter-offer.

Whichever step supplies the flags, they are taken from as many different documents
as possible: one from each document in turn, documents in alphabetical order, flags
in the order the run record lists them. Whether a flag matched a planted clause is
read from the run record, which stores the same overlap result the eval computed.

`flags.json` holds the ten sorted by document and numbered 1 to 10. Each has its
document, clause type, severity (the action bucket), the quoted sentence copied from
the run record, and the paragraph around it copied from the document. It does not
say which step picked a flag or whether it matched a planted clause. The paragraph
is the line of the document containing the sentence. If a sentence runs over
several lines, it is those lines.

## The rule

PASS if the quoted sentence really is the kind of clause the flag names and really
costs the reader something. Otherwise FAIL.

The page also shows, word for word from `PRD.md`, the sections "What good looks
like" and "My red lines: which clauses, how severely, and why". The server reads
them out of `PRD.md` each time the page loads, so they are never retyped.

## Open the page again

```
npm run label
```

It prints the address, `http://127.0.0.1:4317/` or the next free port above it.
Open that. The page shows whatever `labels.json` already holds, so you can close
it and carry on later. Stop the server with Ctrl+C.

## What gets saved

`labels.json` is rewritten every time you change a label, a note or the closing
box. For each flag it keeps the label, the note and the document. When you change a
label you already gave, the old label and its note move to that flag's `history`
with the time of the change, and the page counts it as a change of mind. Editing a
note alone is not a change of mind.

The browser keeps a second copy. If the server stops, the page says so and offers a
button that copies your labels to the clipboard. When the server is back, whichever
copy was saved last wins.

## Files

- `flags.json`: the ten flags.
- `index.html`: the page. No external scripts or fonts.
- `server.mjs`: Node built-ins only. Listens on `127.0.0.1` only, serves the page,
  `flags.json`, the `PRD.md` sections and `labels.json`, and saves labels.
- `labels.json`: your labels. Created on your first change.
