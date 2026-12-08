# Walkthroughs

Documents for people who have to **use** ApproveHR rather than change it — a PM, a new joiner,
somebody running a demo. No code, no database, no jargon left unexplained.

| Walkthrough                        | Covers                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`performance.md`](performance.md) | **Running an appraisal, screen by screen.** Thirty-four numbered steps, with the sub-steps that grew out of them, from setting the scoring up to publishing the scores and reading them afterwards; a relay diagram of who hands what to whom; a card per role; the surprises that are deliberate; every notice the module sends and who is told; and a twenty-minute demo script. |
| [`approvals.md`](approvals.md)     | **Deciding what is waiting on you.** The inbox and its three views, narrowing it by module and date, Approve and Reject with a required reason, Archive and My archive, Approve routine, what happens when the same thing is raised twice, how a bank change is decided as one, and what the person who asked is told.                                                             |
| [`org-chart.md`](org-chart.md)     | **Seeing who is where.** The two views (**Chart** and **By department**), opening and closing branches, zoom and fit, search, what **No manager set** means, and **Arrange** for the people allowed to change the structure. No pay appears anywhere on it.                                                                                                                        |

## The rule these follow

**Every on-screen label is quoted, never paraphrased.** Where the product says something in its own
words — a button, a field, a refusal — the walkthrough reproduces it exactly, so the two cannot
drift apart. If a label in one of these stops matching the product, the document is what is wrong:
fix the document, do not reword the product to match it.

The same rule the codebase applies to itself. `HANDOVER.md` records what happens when a second copy
of a sentence exists: three sets of rating labels, zero importers between them, and the one that
actually rendered was the wrong one.

## Adding one

One file per module, named after the module. Keep the shape: a glossary first, then the map of
doors, then the flow, then numbered steps on a fixed **Where / Who / Click / You'll see** grammar.
The grammar is what makes a walkthrough followable by somebody who has never opened the product —
they learn the shape once and then only read the contents.
