# Rubric for judging a flag

A review tool read an agreement and raised flags. Each flag gives a document name,
a clause type, a quoted sentence and the paragraph around it. You decide, for each
flag, PASS or FAIL.

## The rule

PASS if the quoted sentence really is the kind of clause the flag names and really
costs the reader something. Otherwise FAIL.

Both halves have to hold. A sentence that is the named kind of clause but costs the
reader nothing is a FAIL. A sentence that costs the reader something but is not the
named kind of clause is a FAIL.

The reader is the person who signs the agreement, not the party who wrote it.

## Not part of the rule

- Severity, action bucket, or the tool's confidence. Ignore them.
- Whether the quoted sentence is copied exactly from the document. Code already
  checks that. Assume it is.
- Whether you would have flagged this sentence yourself, or whether other sentences
  deserved a flag more. Judge only the sentence in front of you.

## What each clause type means

These are the product's own definitions. The tool flags seven kinds of clause.

1. **Hidden/wallet-impacting fees.** "The most direct, hardest-to-reverse cost a
   renter can be hit with after signing."
2. **Auto-renewal of the lease term.** "Locks the renter into another term or rate
   they didn't actively choose; the harm compounds the longer it goes unnoticed."
3. **Security deposit deduction terms.** "Usually the single largest sum a renter
   has at stake at move-out, and the terms governing what counts as deductible
   damage are exactly where disputes happen."
4. **Early-termination penalties.** "A financial trap specifically for a renter who
   needs to leave before term end — the clause that turns a life change (job loss,
   relocation) into an unexpected bill."
5. **Landlord's right of entry.** "Not primarily financial — this is a privacy and
   safety concern", about "unannounced entry to a home".
6. **Guest restrictions.** "Affects the renter's day-to-day life rather than their
   money or physical privacy."
7. **Everything else** that "deviates from what's standard for a residential lease"
   is still flagged, but shown as "unusual" rather than ranked by danger. The flag
   uses the clause type `unusual` for these.

The type names in the flags are `hidden-fee`, `auto-renewal`, `deposit-deduction`,
`early-termination`, `right-of-entry`, `guest-restriction` and `unusual`.

The agreement in front of you may not be a residential lease. Apply each definition
to what the clause does to the person who signs, using the agreement you are given.
For `unusual`, ask whether the sentence deviates from what is standard for that kind
of agreement and is not one of the six named kinds.

## What "costs the reader something" means

In the product's own terms, a clause costs the reader something when it does one of
these to the person who signs:

- takes money from them, or exposes them to a charge or bill they did not choose or
  could not have seen coming;
- binds them to another term, rate or commitment they did not actively choose;
- puts a sum they have paid in at risk, or sets terms for losing it;
- penalises them for leaving;
- lets the other party into their home or space, or onto their affairs, without
  their say;
- limits what they can do in their own day-to-day life.

A sentence that does none of these costs the reader nothing, however much it looks
like one of the named kinds.

## Edge cases settled

- **Judge the type by what the sentence itself does.** Read the sentence and its
  paragraph. A sentence that only touches a topic (money, renewal, entry, guests)
  without being that kind of clause does not match that clause type. Do not
  credit a flag for a clause that might exist elsewhere in the document.
