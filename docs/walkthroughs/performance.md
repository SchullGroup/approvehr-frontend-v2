# Running an appraisal, screen by screen

Everything the Performance module does, in the order you actually do it. Follow it top to bottom
with the product open beside you and you will take a company from no appraisal at all to published
scores without guessing once. No code, no database, no jargon that is not explained the first time
it appears.

|                                |                                                               |
| ------------------------------ | ------------------------------------------------------------- |
| **Who this is for**            | Anyone walking the product — no engineering knowledge assumed |
| **How to read it**             | Every step says Where, Who, Click, and what you should see    |
| **How long a full walk takes** | About 40 minutes on seeded data, switching between accounts   |

**Contents** — [Five words](#1-five-words-and-then-everything-else-makes-sense) ·
[The seven doors](#2-the-seven-doors-in-the-sidebar) ·
[The whole thing on one line](#3-the-whole-thing-on-one-line) ·
[The walkthrough](#4-the-walkthrough) ·
[Four seats](#5-the-same-period-from-four-seats) ·
[Eleven surprises](#6-eleven-things-that-will-surprise-you) ·
[What the badges mean](#7-what-the-badges-in-this-document-actually-mean) ·
[A twenty-minute demo](#8-a-twenty-minute-demo-in-order)

---

## 1. Five words, and then everything else makes sense

The module is built out of five ideas. If these are clear, no screen in it will confuse you. If any
one of them is fuzzy, several screens will.

### Appraisal period

A stretch of time you are judging people over — a half, a quarter, a probation. Starting one hands
every employee a form and tells them it is open.

> _A person's score belongs to one period, never to "the year". Two periods can cover the same person
> and produce two different scores, and that is correct._

### Objective — shown on screen as "KPI"

What somebody is aiming at. A target, filed against a period, owned by one person or given to a whole
department.

> _The screen is called KPIs and the buttons say KPI. Objective is the word the rest of the product
> uses for the same thing. They are not two things._

### Target

What an objective is judged by. There are two kinds. **A number to reach**: "Offers accepted",
starting at 2, aiming at 8, with progress worked out from it automatically. **Done or not done**:
"Both engineers hired", which has no number at all and counts as not done until a manager confirms
it.

> _An objective with no target still works — it is then judged on a stated figure by a human rather
> than tracked._

A target is also **read** or **not read yet**. A number nobody has entered a figure for is not at 0%:
it is unmeasured, and it is left out of the objective's progress until somebody enters one.

### Competency

How somebody works rather than what they delivered — judgement, communication, leading a team. The
company writes its own groups and the competencies in each. Somebody records a level against each one,
once per person per period.

> _Leadership is only rated for people who lead others: somebody reports to them, they lead a team, or
> they head a department. For everybody else it is left out, not marked low. That distinction matters
> and the product holds it, and the form and the score use the same definition, so a person who is asked
> the leadership questions is a person whose leadership counts._

### The score

What all of it adds up to. Each part carries a percentage of the score and the percentages total 100%
exactly.

> _There is no state where they do not total 100%, so there is never anything to reconcile
> afterwards. The product refuses a set that does not add up._

> _A part with nothing to count is left out, and the parts that remain share its weight, so they count
> for more than the company set. The review page says so once, above the list of parts, and names what
> was left out: **Delivery against objectives was left out, so the other parts share its weight and
> count for more than the company set.** Each part that moved then says only what was set, **Set at 40%
> by the company.** That is why a part can read 50% when 40% was set: it is not a mistake, it is a sign
> that other parts had nothing to count._

> ### The one rule that explains half the screens
>
> An objective must be **agreed before** the period it covers, and only agreed objectives are ever
> scored. A target agreed after the result is known is not a target. This is why there is a whole
> queue screen for agreeing them, why an agreed objective freezes, and why reopening one demands a
> written reason.

---

## 2. The seven doors in the sidebar

Performance is seven separate items in the left-hand nav, not one page with tabs. Some are hidden
from some people — the right-hand column says who sees each one. If a door is missing for the
account you are signed in as, that is the product working, not a bug. Two of the seven are open to
everybody but **narrowed by what they contain** rather than hidden — the queue an ordinary employee
opens is empty, and says so in a sentence.

| Sidebar item                       | Route                         | What it is for                                                                                                                                                                                                                       | Who sees it                              |
| ---------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| **Overview**                       | `/performance`                | Your landing. What is open, what is waiting on you, what is waiting on somebody else. Start here every time.                                                                                                                         | Everyone                                 |
| **KPIs**                           | `/performance/kpis`           | The objective tree. Create, give out, add targets, record progress, confirm a done-or-not-done target, send for agreement.                                                                                                           | Everyone                                 |
| **Weekly tasks**                   | `/performance/review-tasks`   | Staff log what they did each week against an objective; managers grade it. This is the evidence a delivery score is built from.                                                                                                      | Everyone                                 |
| **Competency ratings**             | `/performance/skills`         | Record a level against a competency for one person. Also shows who is below target. With **Use subsections** off a line at the top says competencies are not asked on review forms and do not count towards the score, and that ratings already recorded are kept, with **Switch it on** for somebody who may change settings.                                                                                                                            | Everyone                                 |
| **Appraisal periods**              | `/performance/periods`        | The list of periods. Open one to set it up, start it, move it along, and read the register of everybody in it.                                                                                                                       | HR / Owner                               |
| **To agree** (a tab of Objectives) | `/performance/kpis?tab=agree` | The queue. Somebody sent you a target; you agree it or decline it with feedback. The tab shows how many wait on you.                                                                                                                 | People who lead somebody, and HR / Owner |
| **Who appraises whom**             | `/performance/appraisers`     | Appears if the company has switched multiple appraisers on, **or** splits a section's score across tiers of appraiser (step 3b), which needs no switch. Opens on **All appraisal periods**: everybody's line manager by default. Choose a period to set the exceptions and how much each appraiser's overall rating weighs, or, for a period that uses tiers, who is in each tier for each person. | HR / Owner                               |

A further item, **My work record** (`/performance/work-record`), sits beside these for a company that has
Projects switched on, and for nobody else. It is open to everyone and shows only their own (step 33).

More screens exist but have no sidebar item, because you reach them from something specific:

| Route                                | What it is                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `/performance/periods/{id}`          | One period: set it up, start it, move it along, and read where everybody has got to |
| `/performance/periods/new`           | Draft a period from a few sentences (step 5)                                        |
| `/performance/kpis/import`           | Upload objectives from a spreadsheet                                                |
| `/performance/reviews/{id}`          | One person's appraisal                                                              |
| `/performance/reviews/{id}/answer`   | Answering a review one question at a time, in a window of its own                   |
| `/performance/periods/{id}/report`   | The period's results                                                                |
| `/performance/periods/{id}/nine-box` | The calibration grid                                                                |
| `/performance/periods/{id}/fairness` | How the scores compare across groups of people and across managers (step 25)        |
| `/performance/history/{employeeId}`  | One person across every period                                                      |
| `/performance/how-it-works`          | The product explaining itself, in its own words, starting with how this company's score is made |

---

## 3. The whole thing on one line

Two views of the same thing. The table below is the five stages a period moves through — always
**forward**, never back. The diagram under it is the same period drawn as a relay between three
people, which is the view to hand somebody who asks "so whose job is this?".

### The five stages

|     | Stage              | HR / Owner is doing                                                                                                     | The manager is doing                                                       | The person is doing                                |
| --- | ------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | **Not started**    | Names the period, sets the dates, writes the questions, decides who it covers                                           | —                                                                          | Sees nothing. No forms exist yet                   |
| 2   | **Self-review**    | Watches who is outstanding, nudges the late ones                                                                        | —                                                                          | Fills in their own form and sends it               |
| 3   | **Manager review** | —                                                                                                                       | Writes their review of each person and sends it. Records competency levels | Nothing. Self-reviews already sent are kept        |
| 4   | **Calibration**    | Compares scores across the company, moves any that are out of line with a written reason, places people on the nine-box | Makes each rating final. This is the point at which the person is told     | —                                                  |
| 5   | **Published**      | Reads the report, the distribution and the trend                                                                        | —                                                                          | Reads what was written about them. Acknowledges it |

The four presses that move it between stages, in order: **Start the period** → **Move to manager
review** → **Move to calibration** → **Publish the results**. All four are one-way.

### The same period, as a relay

```mermaid
flowchart LR
  subgraph HR ["HR / Owner"]
    direction TB
    A["1–8<br/>Set it up<br/>scale, weights, questions"]
    D["16<br/>Start the period<br/>forms created, people told"]
    G["24–27<br/>Calibration<br/>compare, check fairness, move scores, nine-box"]
    J["31–33<br/>Publish, then read<br/>the report and the trend"]
  end
  subgraph MG ["Line manager"]
    direction TB
    C{"15<br/>Agree it?"}
    F["21–22<br/>Manager review<br/>write it, rate competencies"]
    H["28<br/>Make it final<br/>the rating of record"]
  end
  subgraph EM ["The person"]
    direction TB
    B["9–14<br/>Set a target<br/>objective, target, send it"]
    E["17<br/>Self-review<br/>answer it and send"]
    I["29<br/>Acknowledge it<br/>they say they have seen it"]
  end

  A --> B --> C
  C -- agreed --> D --> E --> F --> G --> H
  H -- "they are told" --> I --> J
  C -. "sent back — edit it and send again" .-> B
  G -. "send one review back (30)" .-> F

  classDef gate stroke-width:3px;
  class D,G,H,J gate;
```

The numbers in each box are the steps in section 4. Read it as a relay: every arrow that crosses a
lane is a hand-off, and the whole exercise is nine of them. **The two dotted arrows are the only ways
anything ever goes backwards, and both need a written reason.** The four boxes with a thick border —
Start, Calibration, Make it final, Publish — cannot be undone.

> ### Two things about this that catch people out
>
> **Objectives are agreed before any of it.** The agreement loop happens ahead of the period, not
> inside it — that is why it does not appear as a stage. If you start a period with nothing agreed,
> everybody in it will finish with a score built from competencies alone.
>
> **Moving the stage does not chase anybody.** Moving to manager review does not close self-reviews
> that are still open, and it does not stop a late one arriving. It changes what the product asks
> for next, and nothing more.

---

## 4. The walkthrough

Thirty-four steps in the order they have to happen. Steps marked _optional_ can be skipped on a first
walk and the period will still produce scores. Every other step has something after it that will not
work if you leave it out.

> ### Why the order is what it is
>
> You create the period _first_, while it is still a draft, then file objectives against it, then
> agree them, and only then start it. That looks backwards until you remember the one rule: a target
> has to be agreed before the stretch of time it covers. The draft period is what gives the
> objectives something to be filed against.

### Phase A — once per company: decide what a score means before you target anybody

Three settings. You do this once and then leave it alone — a change here never moves a period that
has already started, which is deliberate.

#### 1. Check appraisals are switched on

If this is off, four of the seven sidebar items are hidden and the Overview screen says so plainly.
Nothing is deleted by switching it off, and nothing is lost by switching it back on.

|                |                                                                |
| -------------- | -------------------------------------------------------------- |
| **Where**      | `/settings/features`                                           |
| **Who**        | HR / Owner                                                     |
| **Click**      | Find **Appraisals** in the modules card and make sure it is on |
| **You'll see** | Performance grows from three sidebar items to six or seven     |

#### 2. Name the levels on the scale

Every form shows words, not bare numbers. The built-in five are there from the start; give them your
company's own words if you have them.

|                |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Rating names** → **Rating names**                           |
| **Who**        | HR / Owner                                                                              |
| **Click**      | Edit **Level 3 name** and **Level 3 meaning** for each of the five, then **Save names** |
| **You'll see** | The badge on the card flips from _Built-in names_ to _Your own names_                   |

> ⚠️ **Careful.** Two levels cannot share a word — the product refuses it, because a reader could not
> tell them apart. And a period that has already started keeps the words it started with (the card's info
> icon says so). **Reset to built-in names** puts the five back.

The first card on that same tab decides whether a form asks for one of those words at all, as an
**overall rating** after the last question. It is **off** for a new company: a form is its answers.

|                |                                                                                    |
| -------------- | ---------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Rating names** → **Overall rating**                    |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it) |
| **Click**      | **Ask for an overall rating at the end of each appraisal**                         |
| **You'll see** | A toast, _Overall rating switched on_, and _Applies to forms opened from now on._  |

> 💡 **What it does and does not do.** The switch decides what a form offers, and the page is optional.
> It does not decide whether a manager's overall rating counts towards the score: that happens only in a
> period that weights **Manager appraisal** (step 3), and then a manager's form asks for the score whatever
> this switch says, and needs it. The line under the switch and the toast after you press it say so, in the
> company's own name for the part. Until the weights have loaded, or if they cannot be read, the card says
> nothing about managers, because it does not know. Self-assessment (step 3) reads from the overall rating somebody gave themselves when there is one,
> and from how they answered when there is not, so this switch does not decide whether that part has
> anything to count. Switching this off never hides or changes a score already given, and a form that is
> already open keeps the pages it opened with.

#### 3. Set what the score is made of

A score is made of **parts**, and the company writes its own list of them. A part has a **name** of the
company's choosing, a **description** (optional), a **weight**, and the thing its score is **scored
from**: delivery against objectives, weekly tasks, core competencies, behavioural competencies,
leadership, **manager appraisal**, or what somebody said about themselves. Each source backs one part at
most, so a source another part already uses is not offered. **The weights add up to 100%**: a part's
weight is its share of the score, and nothing else is saved. A company that signs up starts with no parts,
and **an appraisal period cannot start until at least one part has a weight**.

Saved parts are plain rows, not open boxes: the name, **Scored from** and the source's own name, the
weight (with the share of the score it comes to, where that differs), and the description. Nothing is a text
box until you choose to add or edit. The card's info icon says how the score is put together.

**The parts sit under three appraisals**: **Results** (delivery against objectives and weekly tasks),
**Manager appraisal** (core and behavioural competencies, leadership, and the manager appraisal part) and
**Self appraisal** (what somebody said about themselves). Each has a heading over its parts with the sum
of their weights (_40%_), and, only where the weights do not add up to 100% (an older set), what that sum
counts for (_60%, 54.55% of the score_). Which part is under which appraisal, and the sums, are the
server's; an appraisal with no part in it is not drawn. **Edit weights** groups its boxes the same way, and
the figure beside each heading is the plain sum of what is typed (_40% as typed_) until the weights are
saved; while a box is half typed it claims no figure. The Overview's **How a score is made** tab and a
period's own weights (step 4) list the parts under the same three headings. A server that does not group
the parts shows the one list.

The self-assessment source is the overall rating somebody gave themselves when there is one (step 2), and
otherwise **how they answered, about themselves, the rated subsections their manager answers too**: the
mean of those answers on a self-review they have sent. An answer to a subsection asked of the employee alone
is not counted again here, because it is already their rating. Self-assessment counts only when a part is
scored from it; the card under the list says what it does to a score and says **Not counted** until then.

> **Where the server has the scoring structure, this tab is one editor and not a list of parts.** The three
> appraisals each have a weight (**Results**, **Manager appraisal** and **Self appraisal**; a new company starts at
> 40, 40 and 20), and the **Total** badge says what they come to as typed. Inside **Results**, **Objectives** and
> **Tasks done** share Results' weight between them; Tasks done is not offered while Projects is switched off, and
> the page says why. Inside **Manager appraisal** and **Self appraisal**, each section asked there has its own
> weight, and the weights inside one appraisal add up to 100%. A section asked of both is listed under both, with a
> weight under each; **Leadership**, asked of managers only, is under Manager appraisal alone and says **Managers
> only**. **Worked out from** is a short picker on Manager appraisal, Self appraisal and each subsection: **Its
> questions** or **Its overall rating** (Results has none, and a section has none yet: it is worked out from its
> subsections). A subsection has one choice whichever appraisal it is listed under, so changing it under one
> changes it under the other; one answered in words says **Answered in words, so it is never scored.** and has no
> controls. Where a subsection is worked out from its questions, the scored questions filed under it decide
> (step 11b says which questions count).
>
> While **Use subsections** is on (step 3b), each section has an **Inside _section_** reveal listing its
> subsections, and, while **Weight subsections** is on, a weight for each (the reveal says _2 subsections · 100% as
> typed_). With it off the page says **Subsections count equally inside their section**, and gives each no weight
> box. An **Other questions** row sits in the reveal: the scored questions of the section that are filed under no
> subsection. While **Weight subsections** is on it has a weight box like a subsection, and the subsections'
> weights and Other questions together add up to 100% inside the section (**Split evenly** shares the whole of it
> over the subsections and takes Other questions down to 0). With it off the row carries no figure, because the
> server ignores it then and counts those questions as one more group.
>
> **One Save for the whole set, and it stays shut until the server has said the set is valid.** The editor asks the
> server once typing settles (a dry run of Save, which writes nothing) and Save opens only on an answer to the draft
> as it now stands: typing again shuts it until that draft has its own answer, and **Checking the weights…** says it
> is waiting. The server's sentences are shown as they came, in plain words under the row they are about, or beside
> Save when they name none (_The three appraisals add up to 110%. They have to make 100% exactly, so a score can be
> explained. Take off 10%._). A **warning** (an appraisal that counts for something and has nothing to be worked out
> from) is said in amber and does not shut Save, and does not by itself stop a period from starting. A box that is not a number is
> marked (**Enter a weight.**) and nothing is asked until it is fixed (**Fix the boxes marked above first.**).
> **Discard changes** clears the draft. After **Save** the toast says **Scoring saved** and **Applies to the next
> period you start.**
>
> **What counts towards the score** is a card under the editor, for people who manage settings. For each
> appraisal it lists what is read: Results as **Objectives** and **Tasks done** with their weights; Manager
> appraisal and Self appraisal as each section with its weight (**Not counted here** where it has none), its
> subsections, and under each the scored questions with their kind (_A rating from 1 to 5_, _Yes or no_, _Pick from a
> list_), or **Worked out from its overall rating.** where one rating decides. It starts with which period's
> questions it read (**Questions are read from H2 2026 appraisal.**). An appraisal that has a weight and nothing to
> work out from carries the server's sentence in plain red words beside it (_Manager appraisal is 40% of the
> score and nothing counts towards it._), and a section with a weight and nothing scored under it carries a small
> ochre mark with the server's sentence. It reads what is **saved**, not the draft being typed, and is read again
> after each Save. Nothing in it is a figure for anybody.
>
> A company whose weights were **converted** from the old parts sees a small ochre mark beside each row the
> conversion changed, saying what it did in the server's own sentence, until the first Save. A reader who may not
> change the weights sees the values as text and one line saying why. A server that predates the structure, and
> the demo, show the list of parts described above.

|                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/settings/performance` → **Parts of the score**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Who**        | HR / Owner (everybody else can read the parts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Click**      | **Add part** (or **Add a part** on an empty list): a **Name**, **Scored from** and an optional **Description**, then **Add part** again. The part is added at 0% and **Edit weights** opens next. **Edit weights** has a box for every part's weight; **Save weights** saves them all at once. The pencil on a row edits its name, source and description, and the bin deletes a part at 0% after asking                                                                                                                                                                                                                                                                                                                             |
| **You'll see** | **X added at 0%** and **Set its weight next.** In **Edit weights**, **Save weights** stays dead until the weights add up to exactly 100%, and the dialog says by how much they are off (**These add up to 110%. Take off 10%.**). The bin on a part that still counts opens **Move X's weight first** instead of deleting it, and its button opens **Edit weights** with that part at 0. **Add part** is dead, with **Every source is in use. Edit or delete a part first.** on it, when every source has a part. A set saved before this rule (110%, say) is listed with **These add up to 110%. They have to add up to 100%: change the weights to take off 10%. Until they do, each part counts for its share of 110%.** above it |

> 💡 **A change here does not move a period that has started.** When a period starts, its parts and
> weights are copied onto it, so changing or deleting a part afterwards cannot move a score that has already
> been awarded; one line under the cards says so, with a link to **Performance**. Deleting asks first
> (**Delete part**) and says it goes from the next period you start. These are the company's starting parts; a single period can change its own weights until the company has saved its structure (step 4).

> 💡 **What Weekly tasks counts.** When it carries a weight, the part is how the manager graded the tasks
> people logged against the period's objectives (step 18): **Completed** counts in full, **Partly
> completed** counts half, and **Not completed** and **Rejected** count nothing. Somebody with no graded
> tasks is not marked down: their share is spread over the other parts. A score with Weekly tasks weighted
> at 0% does not list it at all. A single period can change the weights it starts with (step 4).

> 💡 **What Manager appraisal counts.** When it carries a weight, the part is the overall rating each
> appraiser gave, weighted by their share when a person has more than one appraiser (the **Who appraises whom** screen), and a
> person's appraisers who have sent one are the only ones counted. It is the way for a company that does not
> record competency levels to count its managers' judgement: without it those scores are built from objectives
> alone. A score with it weighted at 0% does not
> list it at all. In a period that weights it, a manager's form asks for an overall rating whatever the switch in
> step 2 says, and cannot be sent without one (step 17). Somebody whose appraisers have sent none is not marked
> down: the part's share is spread over the other parts. The info icon on the part scored from it says
> what the weight does to a score, including that a manager's judgement then reaches the
> score by two routes: the levels they record under Competency ratings, and this overall rating. It says so as
> a note, never as a refusal. A company with no part scored from Manager appraisal has no such sentence, and
> a manager's form then does not need an overall rating.

> 💡 **Worth showing a stakeholder.** The self-assessment card underneath does the arithmetic out loud:
> at 20%, _Rating themselves 5 instead of 3 moves a person's own score by 10%._ It follows the saved
> weights and reads the same whether or not forms ask for an overall rating. Its info icon holds the API's
> own sentence about what the part is read from.

The last tab on that page, **Records**, is not about scoring and moves no score. It says how long **the
finished work behind a final rating** is kept. The review shows what a person finished in the cycle
beside the rating, and that list is read as it stands, so a task reopened or deleted later changes what
an old review shows. For a company that sets a period here, the list as it stood on the day a rating was
made final is kept with it, and removed when the period ends.

|                |                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Records** → **Work kept with a final rating**                                                   |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it)                                          |
| **Click**      | Type a whole number in **Months to keep**, 1 to 120; the button then names it (**Keep for 12 months**). Then **Keep it**    |
| **You'll see** | A toast, _Work is kept with final ratings for 12 months_, and the card saying _Kept for 12 months after a rating is final._ |

> ⚠️ **Nothing is kept until a company sets a period, and no figure is suggested.** The box starts empty and
> the card says _Not kept._ Its info icon says to check with your legal adviser how long. It is the same rule
> as how long rejected candidates are kept. **Stop keeping work** clears it, with one press and no question,
> and a record already kept stays until its own date.

> 💡 **What is kept, and what is not** (behind the card's info icon). Which tasks the person finished in the cycle, when each was finished
> and whether it met its due date, who set it when somebody else did, and whether it sat under an objective.
> **Never task titles**, descriptions, comments, files, time spent or points: a title can hold health or
> trade-union details. Nothing is kept while Projects is switched off, and a rating made final before a period
> was set has nothing kept. A change of period affects only ratings made final afterwards, and a formal
> dispute of a rating keeps its record a full period longer. The record is read by the people who can read the
> review and the person's work: the person, their manager, an assigned appraiser and HR. On a server that has
> not been updated, the card says so and offers nothing to change.

Under it, the same tab holds **Work in review answers**: whether people may use their own finished project
work in what they write about it. **It is off for every company**, it moves no score, and it only does
anything while Projects is switched on.

|                |                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------ |
| **Where**      | `/settings/performance` → **Records** → **Work in review answers**                               |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it)               |
| **Click**      | The switch **Let people add their finished work to their review answers**, then **Switch it on** |
| **You'll see** | A toast, _Work in review answers switched on_                                                    |

> ⚠️ **Turning it on asks first, and says what it does.** The question, _Let people add their work to review
> answers?_, lists it. A person writing their self-review can attach finished tasks from their own
> list to an answer, each with a note of their own, and **the task's title is not saved with it**. The people
> who read the review see them beside the answer, and the full list of finished work stays one press away for
> them. A person can flag an item on their list as wrong, which does not remove it or change a score. When
> feedback is asked for, or an appraiser is chosen, the colleagues who shared a project with the person are
> listed first, and nobody is chosen for anybody. It only works while Projects is switched on. It ends with a
> plain reminder: _Before you switch it on, tell your staff and check with whoever handles data protection
> whether an assessment is needed._ **Turning it off is one press, with no question,** and keeps everything
> already written (the toast says so: _Work already added stays._). A pin already added is still read and can still be taken off, and
> a flag already raised stays on the list and in the count and can still be taken back; only a new pin or a new
> or changed flag stops.

> 💡 **What it never does** (behind the card's info icon). Change a score, a band or a rank; save a task title with an attached task;
> remove anything from the finished-work list; choose anybody for anybody; or offer anything while Projects is
> switched off. What a person attaches is read by the people who can read the review, and a flag by the people
> who can read that person's work: the person, their manager, an assigned appraiser and HR. Where Projects is
> off the card says _Needs Projects. Turn it on in **Features**._, and the switch is still there. On a server that has not
> been updated the card says so and offers no switch.

Under that, the third card on the tab, **Task suggestions**, is the switch for two
small helpers. **It is off for every company**, it moves no score, and it only does anything while Projects is
switched on.

|                |                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Records** → **Task suggestions**                                                         |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it)                                   |
| **Click**      | The switch **Show linked tasks next to Confirm, and suggest finished tasks for weekly lines**, then **Switch it on** |
| **You'll see** | A toast, _Task suggestions switched on_                                                                              |

> ⚠️ **Turning it on asks first, and says what it does.** The question, _Switch on task suggestions?_, lists it: beside **Confirm** on a done-or-not target, the tasks linked to that
> target are listed with where each stands (step 11), and a person writing a weekly line can add the tasks
> they finished that week as text, then edit it (step 18). Nothing is filed, submitted, graded or scored; the
> list never says a target is done and never recommends confirming it; a task's title is shown only to the
> person whose task it is, in the weekly line, and is not saved by this. It only works while Projects is
> switched on. **Turning it off is one press, with no question,** and deletes nothing (the toast says so:
> _Nothing is deleted._).

> 💡 **Won't do and acceptance are not behind this switch.** Closing a finished task as **won't do**, and a
> leader **accepting** one, are recordings available to whoever the server says may make them, whatever this
> says, and they change nothing until a person makes one. Neither feeds a score. The card's info icon says so.
> Where Projects is off the card says _Needs Projects. Turn it on in **Features**._, and the switch is still there. On a server that has not been updated the
> card says so and offers no switch.

#### 3b. _Optional_ — decide what each section asks, and of whom

The second tab on that page, **Sections**, is the company's appraisal framework on a page: its sections,
and the subsections under them while the company uses subsections. It is the same editor as **Edit
competencies** on Competency ratings, so the two cannot come to offer different things. Nothing here has to
be touched: the four sections a company starts with (**Core competency**, **Behavioural competency**,
**Key result area** and **Leadership**) are a starting point and are **not protected**. Any of them can be
renamed, pointed at a different part of the score, narrowed, or removed, and a section you add is no
different from them.

The page is two groups. At the top, a card of its own holds the two company-wide switches, **Use subsections**
and **Weight subsections**, each with one line under its name that says what it means right now (_Off. Each
section is scored from the questions under it that count._). Below it is the list: how many sections there are,
**Add a section**, and then **a card for each section**. A card has the section's name (the pencil renames
it) and what it is worth in words, _30% of the score_ or _Not in the score_ with an info icon (_Its ratings
are recorded and do not enter the score. Weights are set under Parts of the score._); the section's menu; its
settings as a small form, one label and one control on a line (**Who is asked**, **Managers only**,
**Departments**); and, while subsections are in use, its **Competencies** with **Add a competency** and the
same controls under each. Competencies filed under no section are in a card of their own, **No section**,
which says they count towards no part of the score. On a phone every setting stacks under its label. With no
sections at all the page says _No sections yet_ (_A section groups the questions on a review form. Add one,
then give it a weight under Parts of the score._) and offers **Add a section**.

At the end of the page, **How the score is split** draws each section's share of the whole score as a ring,
with the sections named beside it and what they add up to in the middle. It uses the figures the cards above
already state (**20% of the score**) and works out nothing. A section that is **Not in the score** has no
slice and is named underneath (_Not in the score: Culture._), because a slice of nought would read as a weight
somebody chose. Where the sections add up to less than the whole, the rest is its own slice, **Other parts of
the score**, so no section looks bigger than it is. If no section has a weight the ring is not drawn and the
card says where to give one: _No section counts towards the score yet. Give one a weight under Parts of the
score._ The **Edit competencies** dialog has the same editor and no ring.

|                |                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Sections**                                                                                                                |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it)                                                                    |
| **Click**      | **Add a section**, the pencil to rename, the card's menu for **Move up**, **Move down** and **Remove**; then the card's own controls                  |
| **You'll see** | The change on the list at once, and in the answer flow of the next period you start                                                                   |

- **Use subsections** is the switch at the top, **off for a new company**. It is a real switch. Off, a section
  holds its questions directly and is scored from the questions under it that count (its **Counts towards the
  score** switch is on), no competency is asked on a form or added to a new period, and none counts. The places
  that offer a subsection do not draw it either: the competency rows on a draft period's **Questions** tab, the
  **Subsection** field when a question is written, and the section headings in **Record a level**. A draft
  period lists no competency question while it is off, on its **Questions** tab (the **Competencies** card) or
  in **Add questions**, however it came to hold one; a period that has started still lists what it asks. **Turning it
  off asks first** (_Turn off subsections?_, with **Turn off**), and takes the competencies off the draft
  periods that hold them; a period that has already started keeps what it started with. **Turning it off
  deletes nothing:** every subsection, its ratings and the questions filed under it stay, and the toast says so
  (_Nothing was deleted. Draft periods stop asking competencies._). A draft does not get its competencies back
  when it is turned on again: ask them there with **Ask it on the review form**. Turning it on asks nothing. A
  server that has not said is read as on, and no switch is offered for it.
- **Weight subsections** sits under it, **off for every company**, and is offered only while Use subsections is on:
  with Use subsections off it is greyed, with **Turn on Use subsections first.** beside it. On, each subsection has its
  own weight inside its section (step 3); off, the subsections in a section count equally. **Turning it off keeps the
  weights you typed**, and the toast says so (_The weights you typed are kept._). Turning **Use subsections** off turns
  it off too, quietly. A server that has not said draws nothing for it, not a switch and not a line.
- **Add a section** opens a small dialog that asks for the **Name** and nothing else, and says where the rest
  is decided: _It starts outside the score. Give it a weight under Parts of the score._ A refusal (a name too
  short, or the server's own sentence) stays under the name with what was typed, and the dialog is a new form
  each time it opens.
- **A section's place in the score is not set here.** There is no **Counts towards** on a section any more: a
  section's weight is set against the section itself, on the **Parts of the score** tab (step 3), under
  Manager appraisal and Self appraisal. A new section starts with none, its card says _Not in the score_ until
  it has one, and from then on the card says its share (_16% of the score_). A section made before the setting
  was dropped keeps what it had; nothing about it changed.
  On a person's score, in their history and in the period's report (**Parts of the score**), a section the
  company made is listed **by its own name**, under Manager appraisal, beside the older parts (Core
  competencies and the rest), with its figure and the weight it carried.
- **Remove** asks first, and what it says matters: _Its competencies and their ratings stay, but with no
  section they count towards no part of the score until they are filed under one._ It is a delete, not an
  archive, so there is no restore: add the section again. Periods that have already started keep the
  structure they started with.
- **Who is asked** is **Employee**, **Manager** or **Both**, and a subsection can narrow its section's choice
  and never widen it: the choices it cannot take stay on screen, greyed, with the reason beside them (_Core
  competency is asked of the employee only._).
- **Worked out from** is a two-way picker on every section, **Its questions** or **Its overall rating**, and it
  is one value for the section whichever appraisal it is listed under: changing it under **Manager appraisal**
  changes it under **Self appraisal** too. **Its overall rating** means the section's figure is one rating of
  its own, on the company's five rating names, and nothing under it is scored: its subsections' pickers and
  weights and the **Other questions** weight are greyed, and one line beside the section says why (_Its
  questions are still asked and read, and are not scored._). Where the section's appraisal is itself worked out
  from its overall rating, the section's own picker is greyed instead, with **Manager appraisal is worked out
  from its overall rating, so what is under it is not scored.** beside it, because the higher level decides. A
  section's own rating is given on the review form when a period asks it (step 6, _A section's overall rating
  on the form_) or recorded under **Record a level** (step 22). A server that sends no choice for a section
  draws no picker.
- **Appraiser tiers** is one more row on a section that is asked of the manager. A section's score can be split
  across three tiers of appraiser: the **Manager** (the person's recorded manager), the **Team lead** (the lead of a team
  they belong to) and **Management** (their manager's manager). The button says **Not split**, which is how every
  section starts (every appraiser counts by their own share, exactly as before), or the split in words (_Manager
  30%, Team lead 30% and Management 40%_). It opens **Appraiser tiers for Core competency**: tick the tiers that
  count, give each a share, and the total has to be exactly 100% (**Total**, with the sentence _The tiers add up to
  90%. They have to make 100% exactly, so a score can be explained. Add 10%._ and **Split evenly**); **Save split** stays
  shut until it is right. A tier left out does not count. **Remove split** takes the section back to counting by each
  appraiser's share. A section that is not asked of the manager says _Not asked of the manager, so it has no tiers_,
  and somebody without the permission to manage settings reads the split with _Changing it needs permission to
  manage settings._ Nothing is drawn on a server that has no tiers. A tier with nobody in it, or nobody who has
  answered yet, counts for nothing and its share is spread over the tiers that answered, in proportion to their own;
  it is never counted as a 0. The people in one tier count equally. **The split a period starts with is copied onto it
  and does not move afterwards**, so changing it here moves no period that has started. A rating recorded directly
  on a subsection is one rating and is not split, and neither is the appraisers' overall rating.
- **Managers only** is a switch on a section, a subsection or a single question. It means only people who lead
  others are asked, and only they see it. It is separate from who is asked, and it is the flag, never the
  name: a section called Leadership is managers only because it was made so, and a section that has been
  renamed keeps it. A section pointed at Leadership starts with it on.
- **Departments** shows **All departments**, or the names of the ones a section or subsection is asked of
  (_Sales and Support_). The button opens **Departments for Core competency** with **All departments** and the
  company's own departments to tick, and **Save** stays shut until the choice differs. A subsection is only
  offered its section's departments, with the reason beside the button (_Core competency is asked of Sales and
  Support only._). A department that is on the list but no longer in the company's own list is shown as _a
  department that is not listed_ and is never dropped. Where the server has no department scope the control is
  not drawn at all.
- **A refusal is the server's own sentence.** A subsection wider than its section, a section narrowed while a
  subsection under it is wider, or a department the section does not allow: each comes back in the API's words,
  naming what is in the way, shown beside the control that caused it, and what was chosen stays.

> 💡 **Who is asked what** is also the first block of **How appraisals work** (`/performance/how-it-works`),
> built from these same settings: each section in its own order with who answers it, whether it is managers
> only, and which departments it is asked of. It says nothing for a setting the server did not send. A
> subsection is listed there only while subsections are used, and only where it says something its section
> does not.

#### 3c. _Optional_ — give a department weights of its own

The third tab on that page, **Departments**, says which departments **follow the company's weights** and
which have **weights of their own**. Nothing has to be touched: every department follows the company until
somebody gives it a set, and a company with no department sets scores exactly as it did before. It is only
about weights. **Who is asked**, and what each section is **worked out from**, stay the company's.

|                |                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Departments**                                                                                                                                                               |
| **Who**        | HR / Owner (the permission to change company settings; everybody else can read it)                                                                                                                      |
| **Click**      | **Open** beside a department, then **Give {department} its own weights**, change what you need, **Save**                                                                                                |
| **You'll see** | A toast, _Weights saved for {department}_, and the department's line on the list saying **Own weights**, with the server's sentence under it                                                           |

- **The list** shows each department with how many people are in it, **Follows the company** or **Own weights**
  (and **Differs from the company** only where the server says its set does), and the server's own sentence
  about it, as it came. A sub-department is listed under its parent. It is drawn as following that department
  (**Follows Sales**) **only where the server says so**, which it does when the switch below is on; otherwise
  the sentence says each one follows the company unless it has weights of its own. An archived department is listed
  only while it still holds a set, and says **Archived**. A set a later change to the company has made stale
  says so on its line, in the server's words.
- **Open** shows what the department is scored on, in the same editor as **Parts of the score**: the three
  weights, the split inside Results, each section's weight under each appraisal that asks it, and its
  subsections. **Worked out from** is shown and cannot be chosen here, because it is the company's. A section
  or subsection the department is **never asked** is greyed with the server's sentence (_Quota is only asked of
  Sales, so it cannot have a weight in Operations._), and while a set is written it has no box and is left out of
  what is saved.
- A department that **follows the company** shows the company's weights read only. **Give {department} its own
  weights** starts a set from them, and **Save** opens once the server has checked it, **even with nothing
  changed**: starting a set is the choice, and a set equal to the company's is allowed. The sentence then says
  the two are the same today and that the department will not follow a later change. **Keep following the
  company** goes back without saving.
- A department **with weights of its own** is edited directly. **Save** stays shut until the server's own check
  passes, and a refusal is the server's sentence beside the row it names, never a banner.
  **Use the company's weights** asks first (_Use the company's weights for Operations?_), and says its own set is
  removed and that a period that has already started keeps the weights it started with. It is the way back.
- **Switching department during a period.** The card above the list holds the one switch, **Keep people on the
  weights of the department they started the period in**. It is **on for every company**. Turning it **off** asks
  first (_Score people on the department they are in now?_); turning it on is one press. The sentence under it is
  the server's, and says which rule is in force. It is fixed for each period **when the period starts**, so
  turning it over moves no score in one that has started. On a server that has not said, no switch is drawn.
- **Sub-departments.** Under it, a second switch, **Sub-departments follow the weights of the department above
  them**. It is **off for every company**. Off, a sub-department with no weights of its own is scored on the
  company's, whether or not the department it belongs to has some. On, it is scored on the nearest department
  above it that has weights, and on the company's if none does; a sub-department with weights of its own keeps
  them. Turning it **on** asks first (_Let sub-departments follow the department above?_), because the scores in
  the two can then differ; turning it off is one press. The sentence under it is the server's. It is fixed for
  each period when the period starts. A sub-department that follows opens to the weights it follows, read only,
  with the reason naming that department; **Give {sub-department} its own weights** starts a set from them and
  **Keep following {department}** goes back. Where those weights count something the sub-department is never
  asked (a section limited to Sales is not asked of Sales West), the server says so on its line and refuses the
  Start by name until it is given weights of its own.
- **Where scores are less comparable.** Above the list, in plain words, is the server's sentence that scores will
  be less comparable across departments, naming the ones whose weights differ. It is there only where some do.
  Nothing on this tab compares or ranks departments.
- Read only without the permission to change company settings, with the reason beside it (_Only people who
  manage settings can change these._). There is no demo version: with no server the tab says the setting is
  kept on the server.

> ⚠️ **A period that has started never reads a department's live set.** The weights each department is scored
> on, and where each person was, are fixed when the period starts. Saving, changing or removing a set afterwards
> moves nothing in it. The sets of departments are checked at Start with the company's own, and a department
> whose set cannot make a score refuses the Start by name.

### Phase B — once per period: build it, and leave it as a draft

A draft period is invisible to everybody except the person building it. Nobody has a form and nobody
has been told anything. You can delete it outright right up until you start it, and after that you
never can.

#### 4. Create the period

Name it something people will recognise in their inbox — they see this and nothing else. Everything
except the name is optional and can be filled in later.

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Where**      | `/performance` or `/performance/periods`                                                  |
| **Who**        | HR / Owner                                                                                |
| **Click**      | **Start an appraisal period** — top right of either screen                                |
| **You'll see** | A dialog with **Period name**, the dates, **Answers due by**, and five collapsed sections |

The five collapsed sections, in the order you meet them:

- **What to tell people** — instructions shown above the first question on everybody's form, plus a
  link to your own guide if you have one. This is your only chance to frame the exercise, and most
  companies leave it blank and regret it.
- **Who it covers** — everybody, unless you tick specific departments.
- **Chase people automatically** — one reminder, some number of days before the deadline. It needs a
  due date above to count back from.
- **Let managers add their own questions** — a line manager may add one of their own on top of the
  standard set, asked only of their own department and never the whole company. The same switch sits
  on the period itself; step 7.
- **Appraise the Owner and the HR manager** — two boxes, **both off**, and the closed section reads
  _Nobody_ until you tick one. Step 8 is what leaving them off actually does.

Where the server says it has the setting, the questions the period is made with include one more, **Allow
commenting with answers?** (**Yes** or **No**), straight after the one about managers' questions. It sends
nothing for a **No**, because off is the server's own default; a server that sends the setting on no period,
and a company with no period yet, are not asked it (the period's own page has the setting, step 7b).

> ⚠️ **Careful.** The button reads "Start an appraisal period" but it only _creates_ one. Nothing is
> sent and nobody is told. Starting it is a separate press, at step 16.

**Advanced settings for this one period.** A period follows the company's scoring settings (step 3, in
Settings, **Appraisal scoring**) until you change something for it, and until it starts a change to the
company's settings reaches every row you have not changed on the period. The popup says so once, above the
rows: _Until this period starts, a change to the company setting reaches every row that has not been changed
here._

|                |                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Advanced settings** button at the top, beside **Start period**                                                                                                                                                                                                                                                                                                                       |
| **Who**        | Anybody who can open the page can open it. It is read only unless you manage settings and the period is a draft                                                                                                                                                                                                                                                                                                         |
| **Click**      | **Advanced settings**, then the **Settings** tab. Type over a weight or choose from a picker, then **Save**. **Discard changes** puts everything back. **Use the company setting** puts one setting back at once                                                                                                                                                                                                          |
| **You'll see** | One row for every setting the server says a period can change, each headed in the server's words. A row reads **Company setting** until it is changed and **Changed for this period** after. While you have typed over it, it also reads **Not saved yet**. **Save** stays shut while nothing has changed, while a box is not a weight, and until the server's check of what is typed says it can be saved |

What the rows are, in the order they come, each headed in the server's own words: **Weight subsections** (a
switch that reads **Each subsection has its own weight**, with an info icon; to somebody who may not change it,
it reads that sentence or **Subsections count equally.**), **The weights of Results, Manager appraisal and Self
appraisal** (one box each, labelled **Results**, **Manager appraisal** and **Self appraisal**), **How Results is
split between objectives and tasks done** (**Objectives** and **Tasks done**), **What Manager appraisal is worked
out from** and **What Self appraisal is worked out from** (a picker: **Its questions** or **Its overall
rating**), and **The weights of the sections under Manager appraisal** and **… under Self appraisal**. Each set
ends with a line such as **Total 100% as typed**. Under **Inside each section**, a closed group that opens
by itself when something in it is changed or the server has something to say about it: **What Core competency is
worked out from** for each section (text for now: the server does not yet accept an overall rating for a section),
**The weights inside Core competency under Manager appraisal** while subsections are weighted (with **Split
evenly**, and an **Other questions** row), and **What Dependability is worked out from** for each subsection.

Weights that have to add up are one setting, so they are changed and saved as a whole set: changing one of the
three appraisal weights sends all three, and the row reads **Changed for this period** as one. A row you have not
touched is not sent, so it goes on following the company. The check runs when you stop typing, and **Save**
opens only on its answer to what is on screen now. Every sentence about a rule is the server's, drawn as it came:
a problem is beside the row it is about, in plain red words and never a banner; one about no row, and what
pressing **Start** would say, are beside **Save**. A warning (an appraisal with a weight and nothing counting
towards it) does not shut **Save**. After a **Save** the form keeps what you typed until the period has been read
again, so the old figures are never shown for a moment.

Closed, below the rows: **Set for the whole company** (who is asked, managers only and use subsections are
company-wide, with the server's one sentence and each section's audience as text, never a control) and **What
counts towards the score**, the server's account of the period's settings with its own warnings. **Close** asks
first if you have changes you have not saved.

The period's **Settings** tab no longer carries the seven-part weights card where the server has Advanced
settings: it shows only the three appraisal weights as the period holds them, whose they are (**Company setting**
or **Changed for this period**, only where the server says), and the same button. **Get ready** has a **How the
score is made up** step that reads what the server would say at Start in its own words, and **Start period** stays
shut while that sentence stands. The older card stays for a server that has no Advanced settings, for a started
period on the old maths, and for a read that failed. The assistant's draft (step 5) still shows its own weights
card on its first page.

**Once the period has started** the popup opens read only with the server's reason (_"H1 2027" has started, so
the settings it scores on are fixed. They were copied onto the period when it started._ and the rest of its
sentence), the structure as it was frozen, and no **Save**. A row says **Changed for this period** if the record of
the start says it was changed and says nothing about company or period where the record does not know. A period
that started before the new structure existed has nothing to show and the popup says so in the server's
sentence. Somebody who may not manage settings sees the same, with _Only people who manage settings can change a
period's settings._ beside the rows.

**The How it works tab** is the server's account of how the score is made for this period (a draft's own settings,
or the structure frozen at Start), drawn word for word: a summary, each appraisal with what it is worked out from,
each section and subsection with who is asked and what counts, what holds everywhere, and, for a period, what it
changed from the company. A started period on the old maths shows the parts it was scored on, each with its share.
The same account of the company's saved settings is the first block of **How appraisals work**
(`/performance/how-it-works`), where it replaces the older **Who is asked what** block once the server has it.

**Changing the name afterwards.** A name typed wrongly can be fixed at any stage, a running or published
period as well as a draft.

|                |                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/periods/{id}`, **Rename** in the buttons at the top                                                        |
| **Who**        | HR / Owner (the same people who may change the period)                                                                   |
| **Click**      | **Rename**, type the new name in **Period name**, then **Save name**. **Enter** saves too                                |
| **You'll see** | A toast, **Renamed to …**, and the heading changes. **Save name** stays off until the name is different from what it was |

The box starts on the period's current name every time it opens; a half-typed name is not kept when you
cancel. The dialog says the new name shows on everybody's form, inbox and report. A name under 3 characters
reads _Name it: people will see this in their inbox._ and one over 80 reads _Keep it to 80 characters: it is
a heading._, both before anything is sent. If another period already has the name, the field shows the API's
own sentence with what you typed still in it. Pressing **Save name** or **Enter** twice sends one request.

#### 5. _Optional_ — let the assistant draft it instead

Describe the period in a paragraph of your own words and it drafts the company goals and the review
questions for you to edit. Everything it writes is editable before it saves.

|                |                                                                                |
| -------------- | ------------------------------------------------------------------------------ |
| **Where**      | `/performance/periods/new`                                                     |
| **Who**        | HR / Owner                                                                     |
| **Click**      | **Draft a period** from the Start dialog, or open the route directly           |
| **You'll see** | Four steps: describe it, edit the goals, edit the questions, review and create |

> ⚠️ **If it says "No assistant is connected"** — that is expected unless somebody has set an AI key
> on the server. The screen says so and gives you two ways out; the ordinary dialog in step 4 does
> the same job by hand. Whether an assistant is wired is shown on `/settings/ai`.

> 💡 **One thing it deliberately will not do.** Every target it suggests arrives with an **empty
> target box**. A model cannot know whether ₦40m is ambitious or already banked, and the number a
> period is judged against is not something to be guessed. You type every target yourself.

#### 6. Write the questions

A period cannot start with no questions. This is the one thing that actually blocks you.

|                |                                                                                 |
| -------------- | ------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → **Set it up, then start it**                      |
| **Who**        | HR / Owner                                                                      |
| **Click**      | **Write the questions** → **Add a question**                                    |
| **You'll see** | Each question asks three things: the wording, how they answer, and who is asked |

The three settings on a question:

- **How they answer** — in their own words, on the rating scale, or pick from a list you write.
- **Who is asked** — the employee, their manager, or their colleagues anonymously. A
  question can go to more than one.
- **Filed under** — which competency subsection it sits under in the list. That only groups the
  question. **An answer to a question never counts towards the score, however it is filed.** The
  competency part of the score comes from the level a manager records on the subsection itself (step
  22, **Record a level**), and the dialog says so under the two pickers. A question filed under
  nothing is still asked and answered. Choosing a section and leaving **Subsection** on _None_ files
  it under nothing, and the dialog warns you before you save. The **Subsection** list says beside a
  subsection that a manager answers yes or no, by picking or in words, as _Teamwork, yes or no_,
  _Customer feedback, pick one_ and _Communication, written_; one rated by a level is just its name.
  Such a subsection is not an ordinary question, and it has a row in **All questions** only when this
  period asks it on the review form (_Ask it on the review form_, under **By section**, below). Otherwise
  only the questions filed under it do, with its name on them, and it is answered under **Record a level**.
  Under a subsection answered in words the sentence is shorter and says one thing, because nothing
  recorded on it reaches the score, whatever its section is worth: _Answers to questions written here do
  not count towards the score. Nor does the written answer recorded on Communication._
- **Use different wording for the manager** — a switch that appears under **Who answers** (in the Questions
  dialog, under **Who is asked**) when the manager and somebody else answer the question: **Both**, **Everyone
  on the form**, or the manager and another person ticked. Switched on, a second box, **Wording for the
  manager**, appears and the first box is renamed **Wording for the employee**: the manager reads the second
  on their own review form, and the employee (and a colleague giving feedback) reads the first. Without a
  second wording everybody reads the one. It is for a question HR writes: a question asked of the manager
  alone, one the manager is not asked, a subsection's or a section's own question, and a question a manager
  added for their own team each have one wording, so the switch is not drawn for them. The second wording has
  the first's limits, 5 to 300 characters, in the server's sentences (_Write the manager's wording out._ and
  _Keep the manager's wording short enough to read on a phone._). Changing who answers so the question no
  longer has two sides hides the second box, and a saved wording is taken off in the same save. A saved
  wording is read under its question in every list as a quiet line, _For the manager: …_. Once anybody has
  answered the question the server refuses a change to it, in the sentence it uses for the question's own
  words. If the server has not been updated to keep one, no switch is drawn, and if a save sent a wording and the
  answer carries no such field the page says _The question was saved, but this server has not been updated to
  keep a second wording for the manager, so that part was not saved._

> ✅ **Shortcut.** There is a **Copy from** control that lifts every question off a previous period.
> On a second period this is the whole of this step. If that period asked a subsection on its review
> form and the subsection has since been switched off or removed, the question is left behind, and a
> line above the list says so in the API's own words: _Copied 2 questions. Left out: "Teamwork" (it is
> switched off)._, or _Nothing was copied._ in front of it when nothing arrived. The line goes when the
> next copy starts or the dialog closes.

The dialog has two views, switched at the top: **All questions** (the form as described above, and the
one it opens on) and **By section**. They are one list of questions seen two ways: a question written in
either is in the other at once, with the subsection it is filed under, and the pencil and the bin work the
same in both. A directly rated subsection that this period asks on the form is a row in both too, and its
row is different (see _Ask it on the review form_ below).

Writing them, in either view:

- **Enter** in the question box adds the question, as **Add question** does, and the cursor goes back in
  the box, so several can be written in a row. Each lands read only, above the box.
- A question is read only until you press its **pencil**. The form then opens _in that row's place_, filled
  in, with the cursor in it, and **Save changes** or **Cancel** puts the row back. The form under the list
  steps aside until then.
- **Counts towards the score** is a switch in that form for a question filed under a section. Once the period has
  started it is shut, showing what is saved, with the server's reason beside it (_This period has started, so
  which questions count towards the score, and what each choice is worth, can no longer change._). A pick
  question that counts shows each choice's score as saved and cannot be typed over; its list can neither gain nor
  lose a choice, and a label can still be corrected (until anybody has answered it). A question that counts takes
  no typed answer, and the box for one says why (_A question that counts cannot also take a typed answer,
  because a typed answer has no score._). A pick question that does not count is edited as it always was. The
  list says **Counts towards the score** under a question that does. The two choices of step 11b, **Counts towards
  the score** as **Both**, **Manager only** or **Not at all** for a question asked of both, and **Rated by** for a
  written answer, are in that form for a question the server sent them for, shut once the period has started with
  the server's reason; the list adds **Manager's answer only**, **Rated by the manager** or **Rated by both**.
- The **bin**, on a very light red, asks on the row first: it turns into a red **Remove** with the bin on it,
  in the same place. Press it and the question is removed. To leave the question alone, press anywhere else,
  tab away or press Escape; the first Escape only puts the bin back and leaves the dialog open. **Remove**
  deletes the question from this period for good: it is gone from both views at once, nobody is asked it any
  more, and there is no undo (hover it for that). The one thing the server refuses is a question somebody has
  already answered; nothing is deleted, and the reason is under that row in the server's own words (_2 answers
  already reference this question. Leave it, or mark it not required._). A press in the half second after the
  bin is ignored, so a double tap cannot remove a question. On a row that says **Rated directly** (or
  **Written directly**, for a subsection answered in words) the same bin turns into **Remove**, which only
  stops asking that subsection on this period's form: the subsection and anything already recorded on it
  stay (hover it for that).
- A question can be up to 300 characters. The box counts from 250 (_260 of 300 characters_), and one over
  the limit is refused before it is sent. A pick-from-a-list question takes up to ten choices, and **Add a
  choice** is switched off at ten (_Ten is the most a question can have._).
- **Done**, the cross and Escape ask what to do when a question has been written and not added: _You wrote a
  question and have not added it._ with **Keep writing**, **Discard** and **Add it and close**. For a
  question you changed: _You changed this question and have not saved it._ with **Save and close**. If the
  question is refused, the dialog stays open on the form with the reason.

**By section** lays the same questions out under the company's own framework of what an appraisal is made
of: it starts with Core competency, Behavioural competency, Key result area and Leadership, each with its
weight (_15% of the mark_, or _Not weighted_) and how many subsections it has. It is shared by every
period, past and future, so a change there is not a change to this period alone, and the screen says so in
its first sentence.

Every subsection has an **Add question** button on its row, before you open it. It opens the subsection on
its questions and puts the cursor in the question box (it never closes a subsection that is already open,
and it drops a change you had half made to another question). It is there for somebody who cannot change
the framework too, because a question belongs to the period and not to the framework.

Each row begins with **how that subsection is answered**, as a plain grey word: **Rated** (a level on a
scale), **Yes or no**, **Pick one** or **Written** (in their own words), then its name. It is in front of
the name so that two subsections that read alike can be told apart at a glance, and the words line up in a
column so the names do too. The
**Sections and subsections** dialog puts the same word in front of each name. A subsection that has ratings
recorded on it also has a small grey lock directly after its name; hover it for _Fixed: 12 ratings are
recorded, in any period._ It is a picture and not a button. The reason, and the way through it, are on **How
it is rated**, below.

Open a subsection and it has two tabs, which are two views of one subsection and never a choice between them:

- **Questions** — this period's questions filed under that subsection, as read-only rows with a pencil and a
  bin, and the question form under them, which stays open for the next one. A subsection opens on this tab
  whatever its kind. The count is on the tab.
- **How it is rated** — how a manager records an answer on the subsection itself, under **Competency
  ratings** (step 22). **How it is answered** is **A level on a scale, 1 to 5**, **Yes or no** (yes scores
  100%, no scores 0%), **Pick one from a list**, where you write the choices and give each a score in
  percent, then **Save choices**, or **In their own words**, which has nothing more to set. A choice that
  anybody has picked keeps its score for good: its score box is greyed and reads _Picked 1 time, so its
  score is fixed. Add a new choice to score it differently._ Its name and its place in the list can still
  change. The kind is written the moment you pick it, until anybody
  records an answer on the subsection, in any period. From then on it is fixed, because how a subsection is
  answered is the same in every period and changing it would make last period's answers mean something else.
  A line **above** the control says so, with the count: _Fixed: 12 ratings are recorded on this subsection, in
  any period, and how it is answered applies to every period._ The control is greyed, and **Start a new
  version** beside it is the way through (below). A yes or no and a pick have no target, so they are left out
  of the gap list. Words have no target and no score either, and the one line under the picker
  says the larger thing: _A written answer is read by people and never counts towards the score._ It has no
  list of choices, and none of the lines that quote what its section is worth or warn that the section is
  worth nothing, because a written answer reaches no part of the score.

  **Start a new version** is there for somebody who can manage settings on a connected company, on a
  subsection that has ratings. It opens a dialog with **How the new version is answered**, which offers the
  three other ways (**A level on a scale, 1 to 5**, **Yes or no**, **Pick one from a list** and **In their own
  words**, less the one the subsection has now) and chooses nothing for you, and three lines of what will
  happen: the old subsection keeps its ratings and every score made from them, is marked retired and leaves
  the list; the new one has the same name and section and starts with no ratings; and periods that have not
  started use the new one (for a pick-one version they stop asking it until its choices are in), while
  published periods keep the old one, so their forms read as they did. Choosing **In their own words** adds a
  fourth line, the sentence that says what is different about it: _A written answer is read by people and
  never counts towards the score._ When the subsection being retired was itself answered in words, the first
  line says only that it keeps its ratings, and nothing of scores, because none was ever made from them.
  **Start new version** is switched off until a way is chosen. It cannot go
  ahead while a period that is running asks the subsection on its review form: the API names the period, its
  sentence is shown in the dialog with your choice still made, and nothing has changed. When it works the new
  subsection opens, on **How it is rated** for a pick-one version (it needs its choices) and on
  **Questions** otherwise. A toast says _Started a new version of Teamwork_ with _Teamwork (retired) keeps its
  12 ratings._ When the API has more to say (which draft periods ask the new one, how many filed questions
  moved, which job roles no longer expect it, which draft periods stopped asking a pick-one version) the
  dialog stays up with those sentences, as they came, until **Done**.

  Under that, and drawn only for somebody who can manage settings on a connected company, is
  **Ask it on the review form**. It is **this period's**, not the company's (hover the (i) beside the
  label: _H2 2026 Appraisal only. Other periods choose for themselves._), and it has four choices:
  **Not asked** (the start, and it says nothing), **The manager**, **The employee** and **Both**. Picking
  one writes nothing: the button under it does, and says what it will do. It is a switched-off **Add to
  the review form** until you have chosen somebody, then **Add to the review form**; **Save change** when
  the period already asks it and you have chosen somebody else; and **Take it off the form** when you
  have chosen **Not asked**. Once the API has accepted it the button is replaced by **On the review
  form**, and a message says what happened (_Collaboration added to the review form_, _…updated on the
  review form_ or _…taken off the review form_, and, under the first two, _Asked of both. Find it under
  All questions._). The message only comes after the API has said yes, so a refusal shows its own sentence
  instead. One short line under the control says whose answer counts, for the choice you have made even
  before you press the button: _Recorded when the manager sends their review._ for the manager, _Their own
  answer counts towards the score._ for the employee, and _The manager's answer counts. The employee's is
  shown beside it._ for both. For a subsection answered in words the lines say where the words go and never
  that they count: _Recorded when the manager sends their review._, _Recorded when they send their review._
  and _The manager's words are recorded. The employee's are shown beside them._ It is held to no rule about
  choices, so it can be asked as soon as it exists. Colleagues cannot be asked a subsection. The API's
  refusals (the period has started, the subsection is switched off, somebody has already answered it) are
  under the control in the server's own words, and the control goes back to what the period holds. **Write the questions** is on a draft's
  **Set it up, then start it** card and nowhere else, so you only meet a period that has already started
  if somebody starts it while this dialog is open: the control is then switched off, with no button,
  and says _H2 2026 Appraisal has started, so this can no longer change._ A pick-one subsection with fewer than two choices
  cannot be asked (_Add its choices first._), though it can be taken off.
  Until the period's questions have been read, or if reading them failed, the control is not drawn at all
  rather than saying **Not asked** about a form nobody has seen.
  What it puts on the form is a row in **All questions** and in the subsection's **Questions** tab: its
  name, a **Rated directly** badge (not **Rating**; **Written directly** for a subsection answered in
  words), who is asked as **Manager**, **Employee** or **Both**, **Must be answered**, and no pencil,
  because there is nothing on it to edit.

**Add a section** (a name) and, inside a section, **New subsection** with **Answered by** both stay open after
each add, so several can be typed in a row. What ties a new section back to the score is its **weight**, set on
the **Parts of the score** tab in Settings: a section with none is recorded and never scored. Only somebody who
can manage settings sees the controls, and not in demo mode, where the framework is fixed.

Beside **Write the questions** there is also **Sections and subsections**, where a subsection is renamed,
moved or archived. You never have to open either to run a period.

**A section's overall rating on the form.** A section that is worked out from its overall rating (step 3b) is
asked by the period, never by itself. On a draft period's **Questions** tab, below **Competencies**, an
**Overall ratings** card lists each such section with the same four choices, **Off**, **Employee**, **Manager**
and **Both**, and a **Save** that appears once one is chosen. A choice the section cannot take (a section for
managers only is not asked of the employee) is not offered, and a section already asked stays on the list
whatever it is worked out from now, so it can be taken off. The API's refusals (the period has started,
somebody has answered it) come as a message in the server's own words and the control goes back to what is
held. Once the period has started, or without the permission, the card lists the sections and who is asked as
plain words. On the **Add questions** step the same row sits on its section's page with **Overall rating of
the section** in its details and with no **Edit**, **Move up**, **Move down** or **Remove**: there is nothing
on it to edit, and who is asked is changed from the card.

#### 7. _Optional_ — let managers add their own questions

A switch on the period. With it on, a line manager can add a question of their own on top of the
standard set, scoped to their own team only.

|                |                                                                                   |
| -------------- | --------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                       |
| **Who**        | HR / Owner                                                                        |
| **Click**      | The toggle reading **Let managers add their own questions, scoped to their team** |
| **You'll see** | Nothing changes on this screen. It changes what a manager is offered on theirs    |

#### 7b. _Optional_ — allow commenting with answers

A setting on the period, **off for every period** until it is turned on. With it on, the person and their
manager can each add a short comment (up to 1,000 characters) beside an answer to a rating, a yes or no, or a
pick. **A comment is read by people and never counts towards the score.** It is not a rating on a typed
answer and not a second answer.

|                |                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, Settings tab; the question asked when the period is made; and, for one question, **Comments on this question** (step 11b)                                               |
| **Who**        | HR / Owner                                                                                                                                                                                           |
| **Click**      | The box reading **Allow commenting with answers**, on the same settings card as step 7                                                                                                               |
| **You'll see** | One line under it: _A comment is read by people and never counts towards the score._ The box is saved the moment it is ticked. People see **Add a comment** under their answers (step 17 and step 21) |

- **It is fixed when the period starts.** Answers are given under the rule the period started with, so once
  it has started the setting is a shut switch reading as saved, with _Fixed when the period started._
  beside it. A server that does not say draws neither the box nor the switch: that is not "off".
- **Colleague feedback never takes a comment.** It is anonymous by structure, and a free comment is the one
  thing that could name its author. A written answer and a file take none either: a written answer is words
  already.
- **A question can say otherwise.** **Comments on this question** (step 11b) overrides the period for one
  question, either way.

#### 8. _Optional_ — decide whether the Owner and the HR manager are appraised

Two tick boxes on the same settings card, and **both are off**. So on a new period the person who
owns the company and whoever runs HR are handed no form of their own unless you say otherwise.

|                |                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, or the **Appraise the Owner and the HR manager** section of the Start dialog                        |
| **Who**        | HR / Owner                                                                                                                       |
| **Click**      | **Appraise the Owner in this period** · **Appraise the HR manager in this period**                                               |
| **You'll see** | Nothing on this screen. What changes is who the period hands a form to when you start it — one more person for each box you tick |

Two boxes rather than one, because they are two unrelated questions. An HR manager reports to
somebody like anybody else, so a company that does not appraise its owner may still want its HR
manager appraised.

> 💡 **Left out is not let off.** Whoever is unticked still writes their own team's reviews and still
> signs them off. All they lose is a form _about themselves_ — which is also the point, because it is
> what stops them finishing the period counted as unscored.

> ⚠️ **Decide it before you start the period.** Forms are handed out at the moment you start, so
> decide before then. The boxes can still be changed afterwards and the product will not stop you, but
> anybody who already has a form keeps it.

### Phase C — before you start it: set the targets, and get them agreed

This is the half of the module people skip, and skipping it is what produces an appraisal nobody can
defend. An objective that was never agreed is never scored — it will simply be absent from the score,
silently.

#### 9. Create an objective

Objectives sit in a tree. A company objective at the top, department objectives under it, one
person's objectives under those. You can start anywhere.

|                |                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, then its own page, `/performance/kpis/new`                                     |
| **Who**        | Line manager · HR / Owner · anyone, for themselves                                                  |
| **Click**      | **New objective**, or **Add an objective under this** on an objective (it starts under that one)    |
| **You'll see** | A full page, one question to a screen, with a bar showing how far along it is and an **X** to leave |

The four screens:

1. **What is the aim?** — **Objective title**, **Who is it for?** (**The whole company**, **A
   department** or **One person**, only the ones you may set) and **More detail**. Somebody who can
   only write their own sees "It is your own objective." instead of the choice.
2. **What is the target?** — **A number to reach** (**What is counted**, **Starting value**, **Target
   value**, **Unit**, and **This number should go down**), **Done or not done** (**What does done
   mean?**), or **Add it later**.
3. **Which period does it count in?** — **Due quarter**, **Appraisal period** and **What does it
   support?** (the objective above it, if any).
4. **Check it, then send it to be agreed** — every answer with a **Change** beside it, then **Send to
   be agreed** or **Save as a draft**.

The last screen shows one of the people drawings and one button, **Back to objectives**.

> 💡 **Leaving keeps what you typed.** Close it part-way and the next **New objective** carries on
> from where you left it, saying "Carried on from where you left it. Kept in this browser, not on
> your account." with **Start again** beside it. It is in this browser only and does not follow you
> to another device. Writing the objective throws it away.

> 🛑 **A personal objective has to be filed in an appraisal period.** **Appraisal period** is what
> files it against a period, and one filed in none **counts towards nobody's score**, even once it is
> agreed. So whenever the company has an open period, the field is required on somebody's own
> objective: it has no _Not part of an appraisal period_ choice, it starts on the running period when
> there is one, and **Continue** refuses with "Choose the appraisal period this is scored in. An
> objective with none counts towards nobody's score, even once it is agreed." Only periods still
> taking objectives are offered (not started, or at self-review); one past self-review or published is
> not.
>
> Two cases stay optional. A **company or department objective** is a standing target and may belong
> to no cycle. And a company with **no open period yet** is not stopped: a line reads "No appraisal
> period is open, so this objective will count towards nobody's score. Start a period first, then
> edit the objective to file it in that period."
>
> The server still accepts an objective with no period. This is the form's rule, and it is why
> **Upload objectives** and **Add several objectives** (step 12) warn about an unfiled row and do
> not refuse it.

> ⚠️ **Who you can pick.** Yourself and the people you lead (your direct reports and everybody in a
> department you head), each department you head, and the whole company and every department only if
> you hold the records permission. If somebody you expect is missing, that is why.

> 💡 **Nothing at all yet.** A list with no objectives in it shows a drawing, "No objectives yet"
> ("Nobody in your team has an objective yet" on **My team**, "The company has no objectives yet" on
> **Whole company**), a line on what an objective is, **New objective**, and **Add several** and
> **Upload objectives** under it. The number tiles and the search row are not shown until there is
> something to count.

#### 10. _Optional_ — change or delete an objective before it is agreed

|                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Who**        | Whoever can write the objective: its owner, their line manager, a department head, HR / Owner                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Click**      | Open the objective, then **Edit** or **Delete** (at the end of the buttons)                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **You'll see** | **Edit** opens **Objective title** (**KPI title** on a personal one), **Due quarter**, **Appraisal period** and **Description**; **Save changes** stays off until something differs. On a personal KPI the **Appraisal period** is required, as in step 9, so editing an old one that was never filed asks for it; that is the way out of the "no appraisal period" warnings an upload gives. **Delete** asks "Delete this KPI?" ("Delete this objective?" on a company or department one) and says it also removes the targets |

> ⚠️ **Neither is offered once it is agreed.** An agreed target is the record of what two people
> agreed, so **Edit** is replaced by **Reopen the objective**, and **Delete** by **Stop this KPI**. The
> card says "Not deletable" and why, in one line. The same goes for a finished or refused one, and
> for one that other objectives ladder up to (move or delete those first). **Who it is assigned to**
> is not in Edit: handing an objective to somebody else is a separate act.

#### 11. Put a target on it

A target is what makes progress track itself. Without one, somebody has to state a figure by hand
at the end. It is added in two steps: what kind of target it is, then what that kind needs.

|                |                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis` → open the card                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Who**        | Line manager · the owner                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Click**      | **Add a target**                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **You'll see** | A window called **Add a target** that first asks **What kind of target is this?**: **A number to reach** (already chosen) or **Done or not done**, with **Cancel** and **Next**. A number then asks for **Name**, **Starting value**, **Target value**, **Current value**, **Unit** and a tick box, **This number should go down**. Done or not done asks one thing, **What does done mean?**. **Back** returns to the question and **Add target** saves it |

> 💡 **For things that should go down** — cost, days-to-hire, complaints. Tick **This number should
> go down** and progress becomes how far it has fallen. Without the tick, a target below the start is
> refused with an explanation rather than silently scored backwards.

> 💡 **Leave Current value blank if nothing has been measured yet.** The target is then **Not read
> yet**, and it is left out of the objective's progress instead of being counted as 0%. The message
> after you add it says so: _No reading yet, so it is left out of progress until there is one._ A
> figure typed there is a reading, and so is the starting figure typed later as a first reading, because
> 0 can be the honest answer.

**A number: enter a reading.** An unread number says **Not read yet** and **No reading yet · aiming for 40
leads · started at 10 leads**, and offers an empty box with the placeholder **First reading**. Type a
figure and press **Save**; after that it shows **Now …** and a bar like any other. Under the
objective's own bar a line says how much of that figure is a reading:

- some read: **2 of 3 targets read. The others are left out of the figure above until somebody enters a
  reading.**, and the bar is labelled **Progress, from the targets read so far**
- none read: **0 of 3 targets read. Nothing is counted yet, so the figure above is not a result.**
  (**Its target has not been read. …** when there is only one), the bar is labelled **Progress,
  nothing read yet**, and no percentage is drawn
- all read: no line at all

On the list the card does the same in four words: **No reading yet** where the percentage would be, or
**1 of 3 read** under it. The window closes after a save, as it does for any change on this screen; open
the card again.

**Done or not done: a manager confirms it.** The row shows **Not done yet**. Whoever the objective
belongs to sees **Your manager confirms it when it is done.** and no button, because a yes typed by the
person being judged is the weakest evidence there is. Anybody who may agree the objective (their line
manager, the head of their department, HR / Owner) sees **Confirm it is done**. It asks for **A note, or
a link to the evidence (optional)**, then **Confirm** (or **Cancel**), and the row becomes **Done** with
**Confirmed by Adaeze Okonkwo on 23 Oct 2026.** and the note, in which a link is clickable. **Take it
back** undoes it. A company or department objective has no owner, so confirming one needs the records
permission. It still works once the objective is agreed, because progress is the half that does not
freeze.

**The tasks linked to the target, beside Confirm.** Where the company has switched on **Work behind a
milestone, and weekly lines** (step 3), whoever sees **Confirm it is done** on a target that is not confirmed
also sees **Tasks linked to this target** with a count, closed until it is opened. It lists each linked task by
its key (a link that opens the task) and where it stands: **Open**, **Finished 9 Nov 2026**, **Closed as won't do**,
and, where a leader accepted it, _accepted by Ada Eze on 11 Nov 2026_. A task the reader cannot open is one plain
line, **A task you cannot open**, with nothing else about it, and those lines come last, after the tasks that can
be opened, so where one sits says nothing about it. When nothing is linked it says **No task is
linked to this target.** When there are more than the page lists it says **Showing 50 of 63.** **It lists and
never decides:** it does not say the target is done, how many are left or that anything is ready, and it does
not recommend confirming. Which tasks count towards a target is set on the task (**Link to an objective**).
It is not shown once the target is confirmed, to the person whose objective it is, or to a reader who may not
confirm, and nothing is asked for in those cases or while the setting is off.

> ⚠️ **Until it is confirmed a milestone counts as not done**, at 0% in the average, from the day it is
> made. That is deliberate: a milestone nobody confirmed by the end of the period was not met, and
> leaving it out of the average would let a miss disappear. The message after you add one says so:
> _Done or not done. It counts as not done until it is confirmed._

#### 11b. Add questions — the step after Create period

After **Create period** the same wizard goes on to `/performance/periods/{id}/questions`. It has **one screen for
each of the company's sections**, in their own order, behind a first one, **General questions**, for questions
that sit in no section (asked and read, never scored). The last screen, **Review and finish**, counts each.
The usual questions are already in, so nothing has to be added; a screen with none says _No questions here
yet._ Each lists what is in it, and a line under the title says what the section asks where the server says
(_Asked of the manager only. Only people who lead others are asked._).

**Add a question** opens a form that starts with where the question is filed, because that decides who can
answer it: **Section** first (it starts on this screen's; choosing another files the question there and the
wizard follows it, so it never vanishes from the screen it was added on, and it drops the subsection chosen
under the last), then **Subsection** (only while the company uses subsections and the section has some, with
_None, directly under the section_), then the wording, **Answer type** (a rating from 1 to 5, yes or no, pick
from a list, or a written answer), **Counts towards the score**, the choices of a pick question, **Who answers** (the employee, the manager or both, **limited to what the section and
subsection allow**), **Use different wording for the manager** (only where both answer, step 6), **Departments**
(where the server has them, limited to the section's), **Managers only** and **Must be answered**. The cursor starts in the wording box, so typing begins at once. Where the company has
no sections there is no **Section** field and the form starts with the wording. **Managers only** is ticked
and cannot be cleared where the section or subsection is managers only (_Its section is for managers only,
so this one is too._). A refusal comes back in the server's own sentence and the form stays open with what was
typed.

**Start from a ready-made question** is a row above the wording box on a new question: **Challenges** and
**Recommendations**. Pressing one puts its wording in the box (_What challenges came up in this period, and how
were they handled?_, _What would you recommend for the next period?_) and sets **Answer type** to a written answer.
It saves nothing and changes nothing else: the section, **Who answers** and the rest stay as they were, the cursor
goes back to the wording box, and the question is added with **Add question** like any other. It is an ordinary
written question afterwards, so it can be edited, moved and removed, and being a written answer it is read by
people and never counts towards the score. The row is drawn only while the box is empty or still holds one of the
two wordings, so it never replaces words somebody has written, and it is not drawn when an existing question is
changed.

**Comments on this question** is the question's own say beside the period's (step 7b): **Follow the period**
(to begin with), **Allow comments** or **No comments**. It is drawn for a rating, a yes or no, or a pick, and only
where the server says what the period is; the mark beside the label says what following the period means right
now (_Following the period means comments are off._ or _…on._). **Follow the period** sends nothing; the other two
send `true` or `false`, and an edit sends only a change. The list tags a question only when it differs from the
period (**Comments on** where the period has them off, **No comments** where it has them on), so it is quiet.
Once the period has started the field is shut, reading as saved, with _Fixed when the period started._ in the
Questions dialog. A question that answers a subsection or a section takes the period's setting: there is no
control for it here.

**Counts towards the score** makes the answer a figure for its section. It is a switch for a rating, a yes or
no, or a pick filed under a section, and it **starts on for a new question** (a saved question keeps what it has, and
the questions that existed before it are off). A pick question that starts on needs a score for each choice, so
switch it off if the choices are only to be read. It is not drawn for a
general question (one filed under no section is never scored, which the **Section** already says). For a written
answer it is shut with the server's reason beside it (_A question answered in words or with a file cannot count towards the score, because those
answers have no score._). On a new question that is followed by a line of the form's own saying how to open it (_Under Answer type, choose "A rating from 1 to 5", "Yes or no" or "Pick from a list" to make it count._); a saved question's answer type cannot change, so it has no such line. A new question starts on the answer type of the last one added, on this page and on the next section's page (the first starts on **A written answer**, which cannot count, so its switch is shut until the type is changed); a question that was cancelled, refused or only changed does not count as added. A **pick from a list** has two choices to start with and **Add a
choice** up to ten (_Ten is the most a question can have._); once it counts, each choice has a **Score** in
percent beside it, 0 to 100 with up to two decimals, and the box says _People answering see the choices and never
the scores._ A score that is not one is refused on its row (it is never made into 100 or into 0), a repeated
name is refused with _Two choices have the same name. Give each choice its own name._, and fewer than two named
choices with _A pick-one question that counts needs at least two choices, each with a score._ A pick question
that does not count sends its choices as it always did, and a blank row is dropped. The list says **Counts
towards the score** beside each question that does. A section that has a weight and **nothing counting towards it**
(every question in it switched off, or none written yet) says so on its own page, above its questions, in the server's
sentence (_… has a weight under Manager appraisal and nothing counts towards it, so it is left out of the score and the
other sections share its weight._) followed by _Switch on Counts towards the score for one of its questions to bring it
back._ It is read again after each question is added, removed or switched, it is drawn only for somebody who may change
settings, and it never stops anything. **Edit**, move up or down (past the neighbour on the same
screen) and remove work on a row without moving the wizard on. **Use the defaults and finish** skips the rest; **Finish** lands on the period. The
progress bar carries on from the period's five questions. Once the period has started the screens are read
only and say so in one line. The period page's Questions tab has the same wizard behind **Add questions**.

**Whose answer counts, for a question asked of both.** Where the server keeps it, a question asked of both the
employee and the manager that can count (a rating, a yes or no, or a pick, filed under a section) swaps its
**Counts towards the score** switch for a choice of three: **Both** (the employee's answer feeds Self appraisal
and the manager's feeds Manager appraisal, which is what a question that counts has always done), **Manager
only**, or **Not at all**. **Manager only** says, in the server's words, _Only the manager's answer counts. The
employee is asked it too, and their answer is read and not scored._ and the list adds **Manager's answer only** to
the row. A question asked of one side keeps its switch. Once the period has started the choice is shut, showing
what is saved, with _This period has started, so whose answer counts towards the score can no longer change._

**A written answer can be rated.** A written question filed under a section and asked of the manager has **Rated
by**: **Nobody** (to start with: the words are read and never scored), **The manager**, or **Both** (the employee
rates their own answer too, which needs both asked). Choosing one says, in the server's words, _The words are
never scored: the rating is. An answer with no rating is left out, never counted as nought._ A rating on the
company's five rating names then sits under the words on each form that rates it (steps 17 and 21), and it is the
rating that counts, on the side of whoever gave it, in the section the question is filed under. **Rated by** is not
drawn for another answer type, for a general question, or while the question is asked of the employee alone, and if
**Who answers** is changed to leave a choice behind (**Both** when only the manager answers) it falls back to the
nearest that is open. The list adds **Rated by the manager** or **Rated by both** to the row. Beside **Rated by**
there is no **Counts towards the score** switch (its reason would say the words have no score, which is true and not
the point): the rating is how a written question counts. Where nobody can rate it (it is asked of the employee
alone) the switch and its reason are as they were. Once the period has started
**Rated by** is shut, showing what is saved, with _This period has started, so who rates a written question can no
longer change._ A period whose Start would leave a weighted appraisal with nothing counting towards it is refused
exactly as before, and a rated written question counts as something that does.

A question that counts can carry **a split of its own**, which replaces its section's for that question only (step 3b).
One line under it says which applies: _Appraiser tiers: Not split_, _Appraiser tiers: The section's split: Manager
30%, Team lead 30% and Management 40%_ or _Appraiser tiers: Its own split: Manager 70% and Management 30%_, and
**Change** (while the period is a draft) opens **Appraiser tiers for this question**, the same dialog as a
section's, with **Use the section's split** to take it back. Once the period has started the line is read only.
Nothing is drawn for a question that does not count, or on a server that has no tiers.

#### 12. _Optional_ — add several objectives in one go

On the last page of **New objective**, press **Add another**. The next objective keeps the period, level
and owner, so it asks only the aim and the target. The last page lists everything added (each with
**Remove**), says who it goes to ("Goes to HR to agree."), and **Send N to be agreed** or **Save as
drafts** writes them all. If one fails, press again: what was saved is not made twice. For a spreadsheet,
use **Upload objectives** from the same menu.

#### 13. _Optional_ — give the same objective to several people at once

Word it once; each person gets their own copy to track separately.

|                |                                                          |
| -------------- | -------------------------------------------------------- |
| **Where**      | `/performance/kpis` → open a company or department card  |
| **Who**        | Line manager · HR / Owner                                |
| **Click**      | **Give a KPI to people**, tick the names, confirm        |
| **You'll see** | The button counts what it will do — _Assign to 4 people_ |

#### 14. Send it to be agreed

Until this is pressed the objective is a private draft. It is not in anybody's queue and it cannot
be scored.

|                |                                                                         |
| -------------- | ----------------------------------------------------------------------- |
| **Where**      | `/performance/kpis` → open the card                                     |
| **Who**        | The owner                                                               |
| **Click**      | **Send to be agreed**, then **Send it** on the confirmation             |
| **You'll see** | The card's agreement badge moves from _Draft_ to _Waiting to be agreed_ |

> 💡 **Where to watch it from.** Your own Overview then lists it under **Waiting on somebody else**,
> and it appears in your manager's **Waiting on you** at the same moment. Showing both sides of that
> is the single most convincing thing in a demo.

#### 15. Agree it — as the other person

Sign in as the manager. This is the **To agree** tab of Objectives (the last tab in the strip, with a
count when something waits on you); `/performance/approvals` lands on it. It works like **My approvals**:
no number cards, a search box and a filter button (person, department, period, level, shown as chips
once chosen), a **Not grouped** / **By department** / **By person** choice, and one row per objective.

|                |                                                                                |
| -------------- | ------------------------------------------------------------------------------ |
| **Where**      | `/performance/kpis?tab=agree`                                                  |
| **Who**        | Line manager · HR / Owner                                                      |
| **Click**      | **Agree** on the row, then **Agree** on the confirmation                       |
| **You'll see** | The row leaves the queue and the objective's badge becomes _Agreed_ everywhere |

Each row is one line: the title and its target (**Offers accepted: 0 to 10**, or **No target**), then
whose it is and the period. Click the row to open it: what it says, every target with where it stands
now, the work linked to it, and its history. A number nobody has entered a figure for reads **·
nothing recorded yet**, and one already at its target reads **· already met**, which is worth
stopping on: a target agreed after the work was done is the one this step exists to catch. A
milestone somebody already confirmed reads **· already confirmed as done** for the same reason.

There are two answers:

```mermaid
flowchart TD
  S["Waiting to be agreed<br/>the target is out with whoever agrees it — nothing is fixed yet"]
  S --> A["Agree<br/>the target freezes. Nobody can change the title,<br/>the period or any target on it from here on.<br/>It is now scoreable."]
  S --> B["Decline<br/>needs written feedback, which the owner reads.<br/>On Objectives it reads “Declined” with the feedback,<br/>and “Edit and resend” opens it in the New objective pages."]
  B -. "Send to be agreed" .-> S
```

> 💡 **Decline is a send-back, not a refusal.** The owner can change it and send it again, and it
> comes back to this queue. The API also has a final refusal; this screen does not offer it.

> 💡 **The owner's side.** The card says **Declined**, shows "Feedback when it was declined" and the
> words, and offers **Edit and resend**. That opens the same pages as **New objective**, filled in,
> with the feedback above every question; whose it is cannot be changed there. **Send to be agreed**
> sends only what changed and puts it back in the queue; **Save without sending** keeps the change
> and leaves it declined.

> ⚠️ **Two rules worth saying out loud in a demo**
>
> **Nobody agrees their own.** Your own objective never appears in your own queue, whatever
> permissions you hold.
>
> **Agreed means frozen.** The only way to change an agreed target is **Reopen the objective**, which
> demands a reason and records who did it and when. A target that moved with no record of why is what
> makes a rating impossible to defend later.

### Phase D — the period runs: start it, and collect the forms

Starting is the point of no return. It writes a form for every employee who is not archived or
exited, tells them in the app, and the period can never be deleted again.

#### 16. Start the period

|                |                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                                                         |
| **Who**        | HR / Owner                                                                                                          |
| **Click**      | **Start the period**, then confirm                                                                                  |
| **You'll see** | A message counting exactly what happened — _"12 forms created · 12 told in the app. No emails are sent from here."_ |

> 🛑 **Read what it tells you.** Starting a period tells you by name about people with no agreed
> objective, and nothing else needs fixing: nobody is ever left without an appraiser. Each person is
> appraised by their line manager, else the head of their department (or of the department above it),
> else HR. Where nothing above somebody is recorded, `/performance/appraisers` says so in one calm line
> ("3 people have no manager or department head, so HR appraises them.") with one link, **Set a
> department head**; it is a to-do and not an error. A period that is over shows who appraised, or
> "Not recorded".
>
> **"3 people have no agreed objective: …"** — these people have nothing agreed to be judged on, so the
> objectives part of their score is empty and the rest is reweighted around it.

> 🛑 **Start can be refused, and the refusal stays where you can read it.** A weighted appraisal worked out from
> its questions with nothing counting under it stops the period from starting, in the server's own sentence,
> which names the way out that would work. Where no section under it has a weight, which is how every section
> starts: _Manager appraisal is 40% of the score and nothing counts towards it. No section under it has a
> weight yet. Give one a weight in Settings, under Appraisal scoring, then start the period._ Where a section
> has a weight and nothing under it counts: _… Turn on Counts towards the score for a question that sits under
> one of its sections, or work a subsection out from its overall rating, then start the period._ The same
> sentence is under **How the score is made up** in **Get ready**, the list behind the chip beside **Start
> period** (_2 of 4_), so it is read before Start is pressed, and **Start period** stays shut while it stands.
> The **Start the period?** question stays open with it in red under the words, and **Start it** can be pressed
> again; closing the question drops it. Any other failure is the toast it always was.

> 🧭 **Tiers are set up per person, and an empty spot is a warning.** For a company that splits a score across
> tiers (step 3b), **Get ready** on the period page says in its **Who appraises whom** line how many people have a
> tier with nobody in it and names the first few, ending _This never stops the period from starting._ The way to
> the tiers is the **Who appraises whom** card on the period's **Settings** tab, with **Review who appraises whom**
> (drawn while the period uses tiers, for a running period as well as a draft; the sidebar's own entry belongs to the
> switch for several appraisers per person, so with that off it is the card that gets you there). It opens
> `/performance/appraisers?period=…`, which shows the period's tiers whether or not several appraisers per
> person is switched on: one row for each person with a column for each tier the period uses (**Manager**,
> **Team lead**, **Management**), each cell naming who is in it, where they come from (_From the reporting line_, _From
> their team_, _From the department head_, _Chosen_) and _· Sent_ once their review is in. A tier with nobody in it
> says **Nobody** with a small mark that holds the reason in the server's words (for example that the manager has no
> manager recorded, that the person is not in a team, or that the team has no lead). **Search by name** and **Only
> people with an empty tier** narrow the table, and it shows fifty people at a time (**Show 50 more**). **Change**
> opens **Tiers for Chidi Nwosu**: for each tier, **Reporting line** or **Choose people** (one to five, one person in
> one tier only), then **Save tiers**, which sends only the tiers that changed. A refusal is the server's own sentence
> and stays in the dialog with what was chosen; the main ones are a person already in another tier, somebody who has
> left, and taking off an appraiser who has already sent their review. Starting the period is never refused over an
> empty tier.

> ⚠️ **Nothing here sends email.** People are told inside the app only. If your walkthrough audience
> expects an email to arrive, say so before you press it.

#### 17. Fill in a self-review — as an ordinary employee

Sign in as somebody with no special permissions. This is what 90% of the company will ever see of
the module, so it is worth walking properly.

|                |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| **Where**      | `/performance` → **Waiting on you**                                                     |
| **Who**        | The person                                                                              |
| **Click**      | **Fill it in** on the row, answer the questions, read the **Preview**, then **Send it** |
| **You'll see** | The row leaves _Waiting on you_, and a _Sent_ badge appears on the form                 |

- **Headings.** Questions are asked in the order the company's sections put them: general questions first,
  then each section in its own order, and above each question the name of its section, and its subsection's
  after it while the company uses subsections (_Core competencies · Teamwork_). You only ever see the sections
  you are asked: one that is for managers only is not on the form of somebody who leads nobody, and a section
  with no questions left has no heading. The **Preview** and a sent review on its record read in the same
  order with the same headings, drawn only where they change.
- **What is saved, and what is not.** The answers to the questions are saved to the server as you go, and
  **Saved** shows in the top bar after each one. Three things are **not**: the overall rating (where one is
  asked), **How far could they go?** (on a manager's form) and the closing note (**Your recommendations** on a
  manager's form, **Anything to add?** on the others). They go with the send, so they are kept in **this browser
  only** until it. The introduction says so (_"Kept in this browser only, until you send: how far they could go and
  your recommendations."_), each of those pages says _"Kept in this browser only, until you send."_, and while one
  of them is on screen the top bar reads **Kept in this browser** in place of **Saved**. Coming back in the same
  browser reopens the page you left with them still there; on another device, or after clearing site data, they
  are not. Nobody else can see a form that has not been sent.
- **A comment beside an answer.** Where the period allows them and the question takes one, **Add a comment** is a
  plain line under the answer, and a box labelled **Comment** opens when it is pressed, with the cursor in it. A
  written answer or a file question has none, and neither does a question the server does not say takes one.
  The comment is saved **with its answer**, in the same request, so it is saved as you go once the question is
  answered; until then the box says _Saved once you answer the question._ and the page holds it in front of you
  only. From 900 characters it counts (_912 of 1,000 characters_); past 1,000 it keeps what you pasted, says _Keep it
  to 1000 characters._ in red, saves the answer without the comment, and the page does not go on until it is
  shorter. Typing in the box leaves the page's keys alone (a letter does not pick an option). **Picking an
  answer on a question that takes a comment does not move on by itself**, so there is time to write one; press
  **Next**, or **Enter** outside the box. The **Preview** and the record read the comment back in full, with its
  paragraphs, under the answer, labelled **Comment**; nothing is drawn for none. On a manager's form a comment
  is read by the same language check as their written answers, and the person's own never is.
- **A question that counts says so, and the introduction says whose answer counts.** A small _Counts towards
  the score_ sits beside **Needed** on a question that does, and never what a choice is worth: a pick that
  counts offers its choices by their labels (two with the same label are two choices) and sends the one picked
  by its id. Under the title of the first page, the server's own sentence says whose answer it is (_The
  questions marked as counting are scored from your own answers._, or, with several appraisers, how their
  answers are combined and what yours counts for). Nothing is said where the server sends nothing.
- **A section's overall rating is a question called Overall rating.** Where the period asks one it is a rating
  question on the company's five rating names under its section's heading, marked **Needed**, picked and sent
  as a level like any other rating, and read back on the **Preview** and on the record as **Overall rating**
  under the section's heading (where nothing above it names the section it reads _Behavioural competency,
  overall rating_). It shows no figure for what it is worth. On a manager's form, once the person has sent
  theirs, a muted line beside the control says _Their own answer: Exceeds Expectations_, and nothing is drawn
  until then. It is never picked for the manager.
- **How far could they go?** is the last question on a manager's form in a period that asks it. Pick one of three
  answers or press **1** (_Ready for a bigger role_), **2** (_Could grow in this role_) or **3** (_Happy where they
  are_). The first needs a reason of at least 10 characters, the box takes the cursor, and the page says _"Say why in
  a sentence, at least 10 characters."_ until there is one. The **Preview** has a row for it, _Not answered_ when it was
  left blank, with the reason under a bigger role. It is what fills the talent map (step 27) when the form is sent. A
  reason typed for a bigger role is not sent with a different answer.
- The form ends on **Preview**. It reads every answer back and sends nothing: press anything on it
  to change it, and **Send it** is what sends. There is no overall rating to give unless the company
  has switched one on (step 2). Then one optional page, **Is there an overall rating?**, sits between
  the last question and the closing page, the **Preview** has an **Overall rating** row, and the
  confirmation says _"… and an overall rating of Meets Expectations"_. Either way the score comes from
  the scores (step 22).
- **A manager's form in a period that weights Manager appraisal (step 3) has to carry an overall rating.** The
  page is there whatever the switch says. It is called **Your overall rating**. With one appraiser it says
  _"Needed. It counts for 30% of the score in this period."_ (the figure is the part's share). With several it
  says the strip's own sentence after _"Needed."_ (_"Your overall rating counts for 60% of what the appraisers say,
  alongside 1 other. What they say is 30% of the score."_), because the part's share belongs to all of them and not
  to this one, and the two pages must not give two answers. Where the server sent no share the line reads
  _"Needed. This period counts it towards the score."_ and gives no figure. There is no **Leave it blank
  instead** and the button reads **Next**, never **Skip**. Going on without one stays on the page with _"This one needs an
  answer before you can go on."_ On the **Preview** the **Overall rating** row reads _Not given yet_ with a
  **Needs an answer** badge and a line says _"The overall rating still needs an answer before this can go."_;
  **Send it** walks you back to the page instead of sending. A self-review is never held to it.
- **A review that was sent back keeps the mark it was given** (step 30). Where the form asks for a mark it opens
  on that one, unless this browser remembers a newer pick, so the manager is not blocked until they pick, again, a
  score the record already holds. A score the record holds can be replaced but not left blank, so **Leave it blank
  instead** is not offered for it. A first-time form holds none and still needs one, and a form that does not ask
  for a score sends none.
- **The strip at the top of a manager's form says what the overall rating is worth.** _"Your overall rating counts
  for 30% of the score."_ where the period weights Manager appraisal; with several appraisers _"Your overall rating
  counts for 40% of what the appraisers say, alongside 2 others. What they say is 30% of the score."_; and
  _"Your overall rating does not count towards the score."_ where the period does not weight it and the form asks
  for one. It used to say the review counted for the score, which was never true of the review.
- **The closing page is named for who is writing.** On the person's own form, and on peer feedback, it is
  **Anything to add?**. On a manager's form it is **Your recommendations** (_"Optional. What you recommend
  for them, and anything else you want to say, in your own words."_), and the **Preview** row and the line
  above the progress bar read **Recommendations**. It is one optional field either way, and it is what
  the review page shows as the closing note.
- Questions marked as required must be answered before Send will work. The screen counts what is
  still missing.
- **A directly rated subsection can be one of the questions** (step 6, _Ask it on the review form_). Its
  prompt is the subsection's name and it is drawn from the subsection, not from the company's scale: a
  level for each of its **own** levels (_1 of 7_ to _7 of 7_, or the company's five words where the
  subsection is also five levels), a **Yes** or **No**, or its **choices** by name, with no score on
  screen, or, for a subsection answered in words, **a box to write in**, like any written question. A
  level is picked with its number and a choice with its letter. When the review is sent the answer
  becomes the person's rating of that subsection: if only the employee is asked it counts, and if both
  are asked it is the manager's that counts and the employee's is only shown to the manager. Words are
  recorded the same way and never count, whoever is asked. A written one is held to the rules of a written
  question: it is needed if the question is, a box of spaces is not an answer (_This one needs an answer
  before you can go on._), it is saved as you go, and the **Preview** reads it back in full with its
  paragraphs, under the subsection's name.
- **A written answer that is rated has a rating under the box.** Where the period rates it for the person filling
  the form in (step 11b), **Your rating** sits under the words: the company's five rating names, numbered, picked
  with the mouse or the arrow keys (the digit keys belong to the words, so typing a 4 in the box rates nothing).
  Choosing one does not move the page on, because the words may still be coming. A rating is sent with the words
  as one answer, and one picked before there are words is held and sent once there are some. A required question
  is not finished until it has both: with words and no rating the page says _Give it a rating as well as your
  words to go on._ and **Next** is not offered, and the **Preview** reads **Needs a rating** where it would say
  **Needed**. An optional one can go on with words alone, and an answer with no rating is left out of the score,
  never counted as nought. The **Preview** and the record read the words and, under them, **Rating:** and the
  company's word for the level, or **Not rated**. The small _Counts towards the score_ beside **Needed** follows the
  form, not the question: it shows on a written question this form rates, and not on the employee's form of a
  question that counts the manager's answer only.
- **The leadership question is only on a form about somebody who leads others** — people report to
  them, they lead a team, or they head a department. A form about somebody who leads nobody never
  carries it, whether they fill it in themselves or their manager or a colleague does, so an
  ordinary employee who sees no leadership question is seeing it work. An answer that was already
  recorded stays on record.
- **Add work, where the company has switched it on** (step 3). Under each question of the person's own
  self-review there is **Add work**, which opens **Add work to this answer**: the person's finished work in
  the period, one task at a time, each with its key, its title, the project, the day it was finished, on time
  or late, and **Set by** when somebody else made it. The title is shown to help them choose and is **not saved
  with the pin**, which the dialog says. They pick a task, write an optional note of up to 280 characters
  (**Why this one? (optional)**), and press **Add to this answer**; **Done** closes it. **If a task is picked,
  or a note typed, and it has not been added, Done (and the cross, Escape and clicking outside) asks first**:
  _You picked PLT-12 and have not added it._, with **Keep editing**, **Discard** and **Add it and close**, and
  nothing is thrown away until one of them is pressed. The keyboard focus goes to **Keep editing** when the
  question appears (and back to **Done** if that is chosen), so the next key is not lost on the page behind.
  The tasks are one named group for a screen reader (_Which task to add to this answer_). Up to five go on each
  answer._, then _1 of 5 added._, and at five _5 of 5 added. Unpin one to add another._), and a task cannot
  go on the same answer twice. Each is saved as it is added and not with the answer, so closing the page loses
  nothing, and a refusal comes back in the server's own sentence, in the dialog, with the pick and the note
  still there (if the review itself has gone it says so: _That review is not there any more, so nothing was
  changed._); while a request is out nothing closes the dialog, so a refusal is always seen. **Add work** is
  offered only where the period has a start and an end date, because the list is the work done between them:
  a period with no dates says nothing about the person's work and offers nothing to choose from. The pins sit
  under the question as **Work you added to this answer**, each with an **Unpin** until the review is sent, and
  the **Preview** reads them back under the answer as **Work pinned to this answer**. After a pin is taken off,
  or the dialog closes, the keyboard focus is on **Add work**, or on the list when that is off, or on the empty
  place the list leaves when the last pin goes and nothing can be added, so the next key goes where the person
  is and not to the page behind. While the picker is open the form's own keys are off (a letter does not pick an
  answer behind it), and they come back when it closes, including when the company turns the setting off under
  it: the picker goes with its button and does not return by itself. A pin can still be taken off after the
  company turns the setting off, and nothing new is offered. A pin the server no longer holds (taken off in another window) leaves the list, and
  one that was already gone when **Unpin** was pressed is simply removed. It does not change the score.

#### 18. _Optional_ — log what you did each week

A separate, ongoing loop that runs all year rather than at appraisal time. Staff log a line of what
they did against an objective; their manager grades it. It is the evidence behind a delivery score.

|                |                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/review-tasks`                                                                   |
| **Who**        | The person logs · line manager grades                                                         |
| **Click**      | Pick an objective, write what you did, log it. The manager sees it under _Waiting on a grade_ |
| **You'll see** | Rows grouped by the day each task was _logged_ — not the week it covers                       |

A weekly task that the old project bridge filed for you, and a manager graded before it was retired on
6 November 2026, still carries a small **From project KEY-n** tag, in **Your weeks**, in an objective's
task log and in the grading queue. The tag says where the work came from; the grade is still the manager's.
It is a link only if you can open that project, and plain text if you cannot. **Finishing a project task no
longer files a weekly task**: finished project work is evidence to read (see **Work this cycle**), and
nothing waits for a grade because of it.

**Starting a weekly line from finished work.** On an agreed objective's own card, **Log a task** opens a box for
the line. Where the company has switched on **Task suggestions** (step 3), under the
box there is **Add from my finished work** with a count, closed until it is opened: the tasks the person
finished that week (Monday to Sunday) under that objective, each as the text _KEY title_ with the day it was
finished. **Add** puts that text in the box (on a new line if something is already there, never replacing it),
and a line already in the box reads **Added**. **A weekly line is 300 characters at most.** The box counts
(**260 of 300 characters**) from 250 on and keeps counting past 300, where it says **Keep it short enough to read
in a list.** and **Save it** is off; it never cuts what is pasted. A finished task that would take the box past
300 is not added: its row says **Would take the line past 300 characters.** and, once, under the list, **A weekly
line is 300 characters at most. Save this one, then log the next on its own.** Two or three ordinary titles fill
a line, so a week's tasks are usually logged one line at a time. If the server refuses a line, the sentence it
wrote about the line is the one shown. Adding is all it does: **nothing is logged, filed or graded** until
the person has read it, changed it and pressed **Save it**, and a manager grades what the person sent. It shows
only the owner's own tasks, says **Showing 50 of 63.** when the week has more than it lists, and draws nothing
at all when the helpers are off, the week has nothing finished under that objective, or the server does not
answer.

#### 19. Chase the people who have not sent theirs

|                |                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → **Still to come in**                                                      |
| **Who**        | HR / Owner                                                                                              |
| **Click**      | **Nudge who is late**                                                                                   |
| **You'll see** | A count of who was nudged — and, separately, how many could not be reached because they have no sign-in |

> ✅ **The honest number.** Somebody with no login cannot be nudged in the app, and the product says
> so as its own line rather than quietly counting them as reached. It is a small thing that a careful
> PM will notice and like.

#### 20. Move it to manager review

|                |                                                                         |
| -------------- | ----------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                             |
| **Who**        | HR / Owner                                                              |
| **Click**      | **Move to manager review**                                              |
| **You'll see** | _"Managers write their reviews now. Self-reviews already in are kept."_ |

> 🛑 **One-way.** There is no button that moves a stage backwards, in this screen or anywhere else.

#### 21. Write a review of somebody — as their manager

|                |                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance` → **Waiting on you**                                                                |
| **Who**        | Line manager                                                                                       |
| **Click**      | **Fill it in**, answer, read the **Preview**, then **Send it**                                     |
| **You'll see** | On the review page, their self-review beside yours in one card, **Self review and manager review** |

> 🛑 **Send can be closed, and the form says so before you start.** You can open and answer a manager
> review at any time, but **Send it** stays shut until the person has sent their own self-appraisal,
> because theirs is meant to inform yours. The first page and the **Preview** both read **Sending is
> not open yet.** and then the reason, in the product's own words: _"Emeka has not sent their
> self-appraisal yet, and it should inform yours. Once they send it, you will see it beside this form.
> Ask HR to set a due date on this period if you need a deadline to work to."_ When the period has a
> due date the last sentence gives it instead: _"If they miss 2026-11-15, you can send yours without
> it."_ Three things open it: they send theirs; the period's **due date** passes (HR can move it to a
> date in the past and every manager in the period is released at once); or you hold the records
> permission (**Edit records**). A period with no self-review has nothing to wait for. This is the
> answer to "I cannot finish the manager appraisal": almost always it is waiting for the person. The row
> says it too: on **Waiting on you**, a small score beside the person's name on **Fill it in** carries the same
> sentence when you hover or tap it.

> 💡 **What the person said of themselves, beside every question they were asked too.** Once the person has
> sent their self-review, a question both were asked shows **Their own answer** beside the manager's control,
> headed **Your answer**: side by side on a wide screen, theirs above yours on a phone. Their answer is read in
> the words the record uses (a level in the company's own words, _Yes_, _No_, a choice's name, or their own words
> in full, with their paragraphs) with any work they pinned to it. It is matched to the question by the question
> itself and never by its words, it is read only, and it is never chosen for the manager. A question the person
> left blank, a question only the manager was asked, and a self-review that has not been sent show no panel at
> all: not _No answer_, and never a nought. A directly rated subsection asked of both keeps its muted line,
> _Their own answer: Exceeds Expectations_, only where the self-review is not there to read it from.
>
> **Their comment is beside their answer.** Where the person added one, it is in the same panel, labelled
> **Comment**, in full; with only the muted line, a second line reads _Their comment: …_. A comment typed on an
> unsent self-review is not shown: it is read from the review they sent.
>
> **Read the whole self-review.** On the first page of the manager's form, once the person has sent theirs, a
> link named for them, _Grace's self review_, opens everything they wrote, read only, in a drawer beside the
> form: every answer under its heading and their closing note. Escape closes the drawer and not the form, and
> the form's keys are not for the form while it is open. There is no link until they have sent it.

> 💡 **A written question the manager rates.** Where a question is rated by the manager or by both (step 11b), its
> box has **Your rating** under it, exactly as on the person's form (step 17), and a required one is not finished
> until it has words and a rating. The person's own rating is not drawn on this page: it is read beside yours on the
> review's **Answers** tab, where both people's words sit side by side, each with **Rating:** and the company's word
> for the level; where the question is rated by the manager alone, the person's side is the words only. Several
> appraisers' ratings combine by each one's share, as any answer that counts does.

> 💡 **The language check — worth demonstrating.** Press Send and the product reads what you wrote
> first. It flags language describing a _person_ rather than their _work_, absolutes, comparisons to
> a colleague, and anything touching a protected characteristic — quoting your exact phrase back at
> you. It never blocks: the button becomes **Send anyway** on the second press.
>
> Type _"Chidera is quite disorganised"_ into a manager review and watch it catch. Then type _"the
> Lagos migration was difficult"_ and watch it correctly say nothing. This runs entirely inside the
> product — no written appraisal comment is sent anywhere. It reads a written subsection answer exactly as
> it reads the closing note, and it never reads a person's own self-review.

#### 22. Record competency levels

Separate from the review form, and easy to forget. A person with no competency ratings gets a score
built from their objectives alone.

|                |                                                                                 |
| -------------- | ------------------------------------------------------------------------------- |
| **Where**      | `/performance/skills`                                                           |
| **Who**        | Line manager · HR / Owner                                                       |
| **Click**      | **Record a level** → who, which skill, where they are now, where they should be |
| **You'll see** | The _Below target_ count moves as you record    |

A line manager is offered the people who report to them, and somebody with **Edit records** is offered
everybody but themselves. What the form then asks for follows how the skill is answered (step 6): a level and
an optional target for a rated skill, **Answer** yes or no for a yes-or-no skill, one of the skill's own
choices for a pick-one skill (the choice, never its score), and a box to write in, **Answer**, for a skill
answered in words. A pick-one skill opens on the choice the person already has, so correcting an answer is
changing one choice; if that choice has since been taken off the list it says _Their current answer is
“Meets”, which is no longer on the list. Pick one of the choices to replace it._ A pick-one skill with no
choices yet says so and cannot be saved. On the **Your skills** list a yes, a no and a pick show as a plain
label with no scale, and _Not assessed yet_ means nobody has answered it. Saving says _Level recorded_ for a
level and _Answer recorded_ for any other answer.

While the company does not use subsections (step 3b) the **Competency** list is one flat list instead of
grouped under the section headings, with nothing removed from it; a name that appears under two sections is
followed by its section (_Delegation, Leadership_). Where the server refuses this person on this competency,
such as a managers-only one for somebody who leads nobody (_"Delegation" is only for people who lead others,
and Bola leads nobody._), the sentence appears under the **Competency** field, in the server's own words, and
what was chosen stays; it goes the moment the person or the competency is changed.

**A section worked out from its overall rating can be recorded here too.** It is listed under its own section's
heading, named in full so that a closed list says whose it is (_Behavioural competency, overall rating_), and
at the end of the flat list a company without subsections sees. It asks for a level on the five rating names and nothing else: there is no target
for it, and **Appraisal period** and **Note** work as for any other. What is listed follows what the server says
for the period you are recording in. An item worked out from its **questions** is not offered, because a
rating recorded for it would count towards nothing; if none is left the dialog says so. An item the period
already asks on its review form is listed, greyed, with _Answered on the review form_ after its name
(_Behavioural competency, overall rating, Answered on the review form_), because that is the one place it is
rated. A server that says nothing leaves the list as it was. The server's refusals
(a managers-only section for somebody who leads nobody, the period closed, the review form asking it) appear
under **Competency** in its own words and what was chosen stays: a conflict that is not a wait for the self
review is shown as a refusal, never as a wait. The dialog is a new form each time it is opened. On **Your
competencies** a section's recorded rating is listed under its section's name as **Overall rating**.

A skill answered in words asks for nothing but the words. **Answer** is a box for up to 4,000 characters, and
it is already filled with what is on record for that person, so recording again corrects the words instead of
starting from nothing (choose somebody else and it shows theirs). A box that is blank or only spaces is
refused on the field (_Write the answer in words._), and so is one over the limit (_Keep it to 4000
characters._, which is the server's own sentence). A count appears from 3,500 characters (_3,620 of 4,000
characters_) and goes on counting past the limit, in red, because pasting more is allowed so that it can be
shortened. There is no level and no target, and under the box one line says what it is: _A written answer is
read by people and never counts towards the score._ **Appraisal period** says nothing about a score for it:
with a period chosen, _Filed under that period. Each person has one answer per period, so writing it again
replaces this one._, and with none, _A snapshot of where they are now._ **The language check runs here too.**
Type _"Chidi is quite disorganised"_ and the phrase is quoted back under the box, with _Nothing here stops you
saving it. It checks for four specific things and cannot tell whether what you wrote is fair. Only you can._
It never stops the save. On the **Your skills** list a written answer shows its words in full, with
**Written** beside it and no scale: a long one is folded to three lines with **Read all** under it, and
**Show less** folds it again. An answered skill whose words did not arrive says _Answered_ and claims nothing
about what it said.

> 🛑 **The same trap as step 9.** **Appraisal period** is on this dialog too. Leave it blank and the level is
> recorded but counts towards no period's score.

A subsection the period asks on its review form is also recorded when the review is sent, as the same rating
under the same period (with the person's words in it, for a written one): the manager's send records the
manager's answer, and an employee's send records theirs only where the employee alone is asked.

#### 23. _Optional_ — ask colleagues for feedback

|                |                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → the _Feedback_ column on a person's row                    |
| **Who**        | HR / Owner                                                                               |
| **Click**      | Search names, tick who to ask, send. Each of them gets a form waiting in the app         |
| **You'll see** | Answers appear on the person's own Overview under _Peer feedback_, with no name attached |

Where the company has switched on **Work in review answers** (step 3), the people who shared a project with
the person are listed first, each saying how many (_Shared 3 projects_, _Shared 1 project_), under the line
_People who shared a project with Femi Balogun are listed first. You still choose who to ask._ The same
ordering is on `/performance/appraisers`: once somebody opens a row's list of people it puts **Shared a
project** before **Everybody else**, and so does the **Appraiser** list in the dialog that shares the score
between several. **A list that is open is never rearranged.** What it shows is fixed at the moment somebody
reaches into it (focus, a press, a key), and an answer that arrives after is applied the next time it is
opened, so a name never moves under the pointer. Resting the pointer on a row's list for a moment asks early,
so the answer is usually there by the time the list is opened, and a pointer that only crosses the table asks
for nothing. It is a count of the projects both people belong to, with no project named and nothing about any
task. It only orders the list. Nobody is chosen for the person, and where the server says nothing (the
setting is off, or the reader is one it does not answer) the list is as it was and nothing claims that
anybody shared no projects.

### Phase E — calibration: compare across the company, then make the scores final

Calibration is the stage where a company looks at every score side by side and asks whether two
managers have been using the same scale. It is also where a rating stops being a draft and becomes
the thing a person is told.

#### 24. Move it to calibration

|                |                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                                                          |
| **Who**        | HR / Owner                                                                                                           |
| **Click**      | **Move to calibration**                                                                                              |
| **You'll see** | _"Scores are in. Nothing more is asked of anyone until you publish."_ A _Calibration_ column appears on the register |

> 💡 **This is what unlocks finalising.** Ratings to be made final only appear in a manager's
> **Waiting on you** once the period is at calibration. If a manager tells you they cannot see
> anything to finalise, this is almost always the reason.

#### 25. _Optional_ — check the scores for fairness

Before you move anything, look at how the scores fall. This screen compares the marks as the answers
produced them, before any calibration move, across groups of people and across managers, and flags the
gaps worth a second look. It does not change a score.

|                |                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/fairness`                                                                                                                  |
| **Who**        | Whoever holds the **See the fairness check** permission                                                                                               |
| **Click**      | **Fairness check**, at the top of the period screen once the period has started                                                                       |
| **You'll see** | **Scores compared**, **Group gaps flagged**, **Groups hidden** and **Company average**, then three tabs: **Groups**, **Managers** and **Calibration moves** |

- **Groups** is one card per way of grouping people — the permission names gender, age, time at the
  company, location, contract type and department. Each card reads **Flagged**, **No clear gap** or
  **Too few to compare**, and can be shown as an **Average**, as **Bands** or as a **Table**.
- **Managers** shows the average score each manager gave, and flags a manager whose scores sit well apart
  from everyone else's, or barely vary at all.
- **Calibration moves** counts the scores that were moved up and down, by group, and lists the latest
  moves with the reason given for each.
- **This period** and **Last 3 periods** at the top switch what is counted.
- **How flags work**, at the foot, states the rules in the product's own words: a group is flagged only
  when its gap is large enough and its likely range does not cross zero, and groups under a minimum
  size are hidden.

> 💡 **Group averages only, never one person's.** A group too small to show is hidden rather than
> shown, so that no figure on this screen can be traced back to somebody. Religion and state of origin
> are not checked at all, and the screen says so.

> ⚠️ **Not on the shared QA site yet** (20 October 2026). The button only appears for somebody who
> holds the permission, and the server's side of it — the permission and the check itself — is on a
> backend branch that has not reached `staging`, so there nobody holds it. Delete this note when it
> ships.

#### 26. Move a score that is out of line

One manager scores generously and another scores hard. Calibration is where that is corrected, on the
record rather than in a corridor.

|                |                                                                                 |
| -------------- | ------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → **Where the scores stand**                        |
| **Who**        | HR / Owner                                                                      |
| **Click**      | **Change the score** on the row → new percentage → **Why**                      |
| **You'll see** | The row shows both figures: what the answers produced, and what it was moved to |

> ⚠️ **The reason is not optional and not a formality.** It is kept with the score and it is what
> explains the change if anybody asks years later. A few words is refused; the product asks for a
> sentence.

#### 27. _Optional_ — place people on the nine-box

Performance against potential, on a three-by-three grid. Performance comes from the period; potential
is a judgement somebody records here.

|                |                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/periods/{id}/nine-box`                                                       |
| **Who**        | HR / Owner                                                                                 |
| **Click**      | **Place them** on somebody in the _Not on the grid_ list → how far could they go → **Why** |
| **You'll see** | They move onto the grid, and the _Not placed_ count falls                                  |

> ✅ **Worth pointing out to a stakeholder.** Anybody missing either half is **named underneath the
> grid** with which half is missing, rather than being dropped into the bottom-left box. As the screen
> puts it: having no score is not the same as a low one. Most nine-box tools get this wrong.

#### 28. Make a rating final

The most consequential button in the module. It turns a written review into the rating of record and
tells the person.

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}` — reached from **Waiting on you**                             |
| **Who**        | Line manager · HR / Owner                                                                 |
| **Click**      | **Make it final**, then confirm                                                           |
| **You'll see** | A _Final_ badge, and the row moves to **Waiting on somebody else** — it is their move now |

> 🛑 **It cannot be changed afterwards.** The confirmation says so. Once final, the score cannot be
> changed, and the person has been told. If a review genuinely needs redoing after this, the only
> route is step 30.

> 💡 **The confirmation says what was kept with it.** For a company that has set a period under
> **Records** (step 3), after the rating is final the confirmation adds a line such as _"A record of the 7
> tasks Femi finished in this cycle is kept with it until 1 Nov 2027."_ An empty record says so ("no finished
> tasks were recorded for Femi in this cycle"), and a record cut at its limit says it holds the newest of more.
> For a company that has not set a period it says nothing about a record, and neither does a server that has
> not been updated.

> 💡 **HR can add a recommendation as they make it final.** Somebody holding **Edit records** sees an
> optional box in the confirmation, **Your recommendation (optional)**, with the line _"Femi will read it
> with their rating."_ under it, on the page and not behind an icon. It is written in the same step that
> makes the rating final, so the person is never told a rating whose recommendation was not saved. After
> that the review page has an **HR's recommendation** card directly under the rating, and the person
> reads it there, above the score and the reviews, not at the foot of the page. A manager who makes their own
> rating final sees no box: the API refuses a recommendation from anybody but HR, and leaves the rating
> not final, so the box is not offered to somebody it would cost. It is limited to 2,000 characters and the
> box says how far over you are before you press anything.

#### Reading the two reviews together

The review page (`/performance/reviews/{id}`) is one record for everybody who may read it. For a manager's
review, once the person's self-review is in, the two are one card, **Self review and manager review**: a
column for each on a wide screen, each headed with who wrote it and when it was sent, and the same
question answered on each side in one row. On a phone the two answers stack, each under its own label.
A question only one of them was asked reads **Not asked**, which is not the same as **Not answered**.
A question that reads one way to the employee and another to the manager (a second wording, step 6) is still
one row: each column says what its own side was asked, in its own words, in place of the single label over both.
Where either of them added a comment to an answer, it is under that answer in that person's column, labelled
**Comment**, in full; a comment nobody wrote draws nothing.
Under the questions, **Closing note and recommendations** puts the manager's recommendations beside
anything the person added, and **Overall rating** appears as a row only where the company asks for one or
somebody gave one. Where the self-review is not there the card is simply **Manager review**.

Where the person pinned finished work to an answer (step 17), it is read under their answer in the **Self
review** column: _Work pinned to this answer_ (or _2 pieces of work pinned to this answer_), each pin the task's
key, which opens the task as it is now **where the server says the reader may open it** (where it says they
may not, or says nothing, the key is plain text and everything else is read as usual), the day it was finished, on time or late, **Set by**, the person's own
note and a line such as _Pinned by Femi Balogun on 5 Nov 2026_ (_Pinned by you_ to the person themselves). It
is the person's own selection and shows no title, and the full list of finished work is still one press away
under **Work this cycle**. The manager's column never carries pins, and an answer with none says nothing.

Above it, **What the score is made of** lists each part with what it scored, what it counts for and what
it is based on: _Based on 4 ratings_, _Based on 1 agreed objective_. A part left out says why in the API's
own words. When parts were left out, one sentence above the list names them and says the others count for
more than the company set (see _The mark_), and each part that moved says only what was set. **Manager
appraisal** is listed only where it carries a weight, and _Based on 2 overall marks_ is what it counted.
Beside the score, **Appraisers' overall rating** says whether it is in the score: _"It is what Manager
appraisal is scored from."_ where the part carries a weight, and _"For reference. It does not count towards the
score."_ where it does not.

Where this score was worked out on a department's own weights, which differ from the company's, one plain line
under the parts says so, in the server's words (_Scored on the weights set for Sales, which differ from the
company's._, or, for a person kept on the department they started the period in, _Scored on the weights of Sales,
the department they were in when the period started, which differ from the company's._). It is not there for
anybody else.

Under the parts, **Score by section** shows the company's sections as a closer look at the same score,
display only (it moves no part of it): a list headed **Recorded by the manager** (the levels, answers and
picks recorded about the person under Competency ratings) and one headed **Answered by the employee** (their
own sent answers to the same subsections), kept apart and never mixed. Every section is listed in the order
Settings gives, with a bar and the figure out of 5 and _4 answers_ where there is one. A section with no
figure says why in the server's own sentence and shows no number: _Nothing recorded._, _"Reflection" is not
asked of the manager._, _"Leadership" is only for people who lead others, and Ada Tester leads nobody._ (with
_1 recorded answer is not counted._ added where answers were recorded before that rule), or _"Sales targets"
is only asked of Sales, and Eve Tester is not in one of them._ A nothing-recorded section is never drawn as
0%. Under each section, only where the company uses subsections, its subsections are listed the same way, and
a written subsection reads _A written answer is read by people and never counts towards the score._ A server
that sends no sections shows no list.

### Phase F — the person answers: sign-off

A final rating is not finished until the person it is about has answered it. Leaving it unanswered is
deliberately not one of the options.

#### 29. Acknowledge it

|                |                                                                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}` — reached from **Waiting on you**, or from the **Your rating is final** card on Overview                                                                                                    |
| **Who**        | The person                                                                                                                                                                                                              |
| **Click**      | **I have seen this**, then **I have seen this** again in the **Acknowledge this rating** window. A comment is optional                                                                                                  |
| **You'll see** | A banner reading _"Your rating is final and needs your response"_ above the button. After the click the window turns into a statement of what was recorded, and the review gains an **Acknowledged** card with the date |

```mermaid
flowchart TD
  F["Final, and they have been told<br/>the rating stands. The sign-off stays open<br/>until they answer it."]
  F --> A["I have seen this<br/>a comment is optional. Acknowledging is not agreeing —<br/>the screen says so in as many words. It records that<br/>they were shown it and nothing more."]
  F -. "they do not accept it" .-> D["They tell HR<br/>there is no dispute button for anybody.<br/>The rating still stands."]
```

> ⚠️ **There is no "I do not accept it" button.** There was, and it was removed on 11 September 2026:
> the person a rating is about should not be the one who decides whether a disagreement becomes a
> formal record. Overview says what to do instead — _"If you do not accept it, tell HR, because only
> they can record a formal dispute."_ The server will take a dispute from somebody holding the records
> permission, but nothing in the product sends one, so today that can only happen over the API. A
> review disputed before the button went still shows **Disputed**, with the person's words beside the
> score. Why it is like this: [ADR-0008](../adr/0008-an-employee-acknowledges-a-rating-and-only-hr-records-a-dispute.md).

> ⚠️ **One answer only.** The acknowledgement is stored with its date and cannot be given twice. Three
> separate states exist and the product never confuses them — _acknowledged_, _disputed_ (only on a
> review disputed before 11 September) and _nobody has asked them yet_, which is the common one.

#### 30. _Optional_ — send one review back to be redone

The escape hatch. It reopens exactly one review so one person can have another pass at it. Nobody
else's review moves.

|                |                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → the _Revision_ column                                                 |
| **Who**        | HR / Owner                                                                                          |
| **Click**      | **Send back** → choose **Manager review** or **Self-appraisal** → **Why**                           |
| **You'll see** | The row reads _Sent back, waiting for them to send it again_, and the reason is shown to the person |

> 💡 **The person is told, and reads why on the form.** Whoever owes the form gets a notice, in the bell and by
> email: _"HR sent your self-review back"_, or _"HR sent your review of Ada Obi back"_ for a manager's, with
> _"H2 2026. Open it to see what to change, then send it again."_ It opens that form. **The notice does not carry
> your reason.** The reason is one plain line at the top of the form, and again on the **Preview** where **Send it**
> is: _"HR sent this back on 5 Dec 2026. Their reason:"_ and then what you wrote, as you wrote it. Only the person who
> owes that form sees it: a person's other appraisers, whose forms were not sent back, do not.

> 💡 **It asks which review rather than guessing.** Self-appraisal and manager review are two
> different documents by two different people. Reopening the wrong one would send the wrong person
> back to work.

> 💡 **A manager's review keeps the mark it was given.** Sending it back clears when it was sent, not the
> rating, so the form opens on the mark it already holds (step 17) and Send is not held up for a score that is
> already there.

#### 30b. _Optional_ — send a manager's appraisal to the employee for a response

HR hands a manager's appraisal to the person it is about, to add a comment, more information or files,
and it comes back to **HR**, not to the manager. Then HR decides what happens next. It sits **beside**
step 30 and does not replace it.

|                |                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}` — the manager's review, then the **Sent to employee** tab. The person opens **Respond** from Overview > **Waiting on you** (or the notice), which is `/performance/review-rounds/{id}`                                                                                                                                       |
| **Who**        | HR (anybody who manages settings), then the person the review is about, then HR again                                                                                                                                                                                                                                                                  |
| **Click**      | **Send to employee** → **Your note to {name}** (10 to 1,000 characters) → optionally **Show {name} the manager's rating** and **Hold the score while it is with {name}** (both start off) → **Send to {name}**. The person: **Your comment**, **Attach a file** (two at most) → **Send your response** → **Send it**. HR, on the tab: **Forward to the manager**, **Send to {name} again** or **Close this request** |
| **You'll see** | HR: a **Round 1** card with the status **With the employee**, then **Back with HR** when they answer, with their response and files. The person: **A request about your appraisal**, HR's note and, only if HR chose, the manager's rating in your company's words. After sending, their response read only, and **Once you send it, it cannot be changed** before the press |

```mermaid
flowchart TD
  S["The manager has sent the review, and it is not final<br/>HR presses Send to employee"]
  S --> W["With the employee<br/>they are told. The manager is not.<br/>The score is held only if HR chose to"]
  W --> R["Back with HR<br/>their comment and files"]
  W -. "HR changes their mind" .-> C
  R --> F["Forward to the manager<br/>the review opens again, unsent"]
  R --> A["Send to the employee again<br/>a new round, up to the company's limit"]
  R --> C["Close this request<br/>the appraisal stays as it was written"]
```

> 💡 **The manager is told nothing until HR forwards it.** Sending and closing tell the manager nothing.
> **Forward to the manager** reopens their review (unsent, exactly as step 30 does) and tells them,
> and HR chooses each time whether they also read the employee's response and files. They read HR's note
> to them, and the response only if HR chose, in the **From HR** tab of their own review.

> 💡 **Holding the score is a choice, made each time, and off by default.** On, the score reads the manager's
> review as not yet sent while it is with the person: the Manager appraisal part has nothing from it, its share
> goes to the other parts of that appraisal, and it is never counted as nought. The server writes the sentence
> that says so, and the web draws it on the round, in the **Sent to employee** tab. The period's Scores tab and
> the people table only read the review as not yet sent, and do not carry that sentence. It ends when HR closes
> the round, and after a forward it stays out until the manager sends the review again. It does not hide the
> competency screens, which are a record and not a score.

> 💡 **While a round is open there is no Make it final.** HR is offered **Waiting for {name}** in its place
> while the person has the request, then **{name} has responded** once they have answered. Decide the round
> first: forward it, send it again or close it. The manager who wrote the review is not told of a round, so
> **Make it final** is still on their page, and the refusal they would get names no round and no person.

> 💡 **The manager reads HR's note first.** On their own review, **HR returned this review to you** comes
> before **Not sent yet**, and the **From HR** tab shows HR's note to them above the person's response. The
> step goes once they have sent the review again; the tab stays as a record.

> ⚠️ **What the person reads is only HR's note and, if HR chose, the manager's rating.** They do not read
> the manager's answers or closing note, whether the score is held, or what HR does next. Their response is
> frozen when they send it. Files are PDF, JPEG, PNG or Word, up to 10 MB each, kept on the server and never at a
> public address, and every time somebody opens one it is written to the audit trail first.

> ⚠️ **How many times is the company's setting.** Settings > Appraisal scoring > **Records** > **Times HR can send an
> appraisal to the employee** (1 to 5, two to begin with), counted for each appraisal across its whole life.
> While a round is open the rating cannot be made final, the review cannot be sent back the old way and the period
> cannot be published; the server says so, naming the round.

### Phase G — close it out: publish, then read what the period actually said

#### 31. Publish the results

|                |                                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                                                                                                                 |
| **Who**        | HR / Owner                                                                                                                                                                  |
| **Click**      | **Publish the results**, then confirm                                                                                                                                       |
| **You'll see** | Either _"People can now read what their manager wrote about them."_, or a count of how many people finish with no score — **by name**: _"2 people finish with no score: …"_ |

> ⚠️ **Read the names it gives you.** If anybody finishes with no score, publishing is the last moment
> anybody is told. Those people go through a whole appraisal period and come out the other side with
> nothing.

#### 32. Read the period report

|                |                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/report`                                                                               |
| **Who**        | HR / Owner                                                                                                       |
| **Click**      | **See the report** from the period screen                                                                        |
| **You'll see** | Headcount, how many have a score, the average, the distribution across the five bands, and a table by department |

> ✅ **The thing to check, and the thing to say.** **Two headcounts, never divided into each other.**
> "People in this period" and "with a score" are separate figures in separate cards, each stating its
> own total. The average is over the scores that exist and reads as blank when there are none — never
> 0%.
>
> Three lists name people rather than counting them: _nobody marked them_, _written but not
> finalised_, and _told, and no answer yet_. Those are the three things that stop a period from being
> finished.
>
> The report also says where the weights came from: **Locked in** (fixed when the period started),
> **This period's own** (a draft previewed on the weights set for it) or **Company's current**.
>
> Where some department's weights differ from the company's, one plain sentence at the top of **Scores** and
> **Parts of the score** says so, in the server's words: scores are less comparable across the departments it
> names. The **Scores** table on the period page says it above the table, and puts the same kind of sentence
> behind a small mark beside the score of each person it applies to. It is not there where nothing differs, and
> it is a sentence, not a ranking.

**The Appraisers tab** (between **Parts of the score** and **To follow up**) lists everybody who wrote an
appraisal in the period: how many people they were given, **Reviews sent** (_3 of 5_), **Final**, their
**Average overall rating** and **Their people's average score**. Each average says what it is the mean of in
a hover (_The mean of 4 ratings_) and reads **Not rated** or **Not scored**, never a nought, where there is
nothing to average; an appraiser with nothing to sort on is last whichever way the column is sorted. The name
opens a drawer with each person they appraise: the form, the overall rating they gave, the score, the
sign-off, a link to the person's page and **Open** for the review itself. **Search** finds an appraiser by
their name or by the name of somebody they appraise, and **Export** saves the table (below). The two averages
are two different figures and neither is a verdict on the appraiser: a team that scores high is not proof of
a generous manager.

#### 32b. Read one person in one period

|                |                                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/people/{employeeId}`                                                                                                                                              |
| **Who**        | HR / Owner · their manager · themselves once it is final (the API decides, and its own sentence is shown when it refuses)                                                                  |
| **Click**      | A person's name in the **Scores** table, in **Top performers**, in the **People** table or in an appraiser's drawer                                                                          |
| **You'll see** | Four figures (**Score**, **Sign-off**, **Appraiser**, **Objectives**), **How the score is made up**, **Forms**, and **What was written** where anybody wrote anything                        |

- The score and what it is made of are the ones on the Scores tab and the review: nothing on this page works
  out a score. **Score** reads _Not recorded_ (with _Nothing was recorded to score._) where nothing counted,
  and **Sign-off** reads _Nothing to sign off yet_ where no manager review has been written.
- A score somebody moved in calibration says where it started, where it ended, who moved it and why, in one
  line above the breakdown.
- **Forms** lists their own self review first, then each appraiser's manager review by name, each with
  where it stands (**Not sent**, **Sent**, **Final**, **Acknowledged**, **Disputed**), the day it was sent,
  the overall rating that appraiser gave, and **Open** for the review. **Peer feedback** is counted (_2 of 3
  sent_) and names nobody: nobody is shown who wrote what.
- **What was written** is the closing note of each form (a manager's recommendations, the person's own note)
  and what the person said when they acknowledged or disputed their rating, in the words of whoever wrote them.
  It is not there when nobody wrote anything. The answers themselves are one click away on the review, not
  copied here.
- The forms and the score are two reads that can fail apart: a forms list that could not be read says so in
  its own card and leaves the score where it is, and is never drawn as _No form has been written_.
- Where the period uses tiers and a figure in the score was combined across them, **How the tiers counted** says so
  under the parts of the score, in the server's words: one entry for each section (or question with a split of its
  own), for example _Core is split across Manager 30%, Team lead 30% and Management 40%. Team lead has not answered,
  so its share is spread over Manager and Management, in proportion to their own._, and under it each tier's share,
  what it counted for once a silent tier dropped out, and how many people in it answered (_Team lead 30% · nobody has
  answered_). It is absent for a period that uses no tiers, and a tier nobody answered is a line that says so, never
  a 0%.
- **Appraisal history** at the top goes to the person across every period (step 33).

#### 32c. List everyone in a table, search it, narrow it and save it

|                |                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}` → **People** → **Table**                                                                                  |
| **Who**        | HR / Owner (reads the whole company); **Export** needs the **Export** permission as well                                              |
| **Click**      | **Cards** or **Table** at the top right of the tab                                                                                    |
| **You'll see** | One table of everybody in the period: **Person**, **Department**, **Appraiser**, **Self review**, **Manager review**, **Score**, **Sign-off** |

- **Cards** is where it opens: department by department, leading with who still has something to send.
  **Table** is the whole list on one grid. It is the same people from the same two reads, so switching never
  changes who is there.
- **Search** finds a person by name, job title, department or appraiser. **Filters** narrows by **Department**,
  **Reviews** (_Still to send_ or _All sent_), **Sign-off** and **Rating** (each band that is present, and _Not
  recorded_). Every filter that is narrowing the list is a chip outside the panel, and the count says how many
  people match.
- The headings **Person**, **Department**, **Manager review** (by how much is still to send) and **Score**
  sort. A person with no score reads _Not recorded_ and is last whichever way **Score** is sorted: nothing
  recorded is never the lowest score. The name opens their page (step 32b).
- On a phone each person is a card with the same facts.
- **Export** saves what is on the screen: the rows as searched, filtered and sorted, in the columns the table
  has, with a score as a number out of 5 and an empty cell where there is none. The file is named for the
  period (`h2-2026-appraisal-people.csv`). The server is told first and records it, with how many rows and that
  the file carries names, and **no file is made if it refuses**, so the server's own sentence is what you see.
  A name that begins with `=`, `+`, `-` or `@` is saved as text so it cannot run as a formula when somebody opens
  the file. The button is not on the page without the **Export** permission.

#### 33. Read one person across every period

|                |                                                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/history/{employeeId}`                                                                                                                                                                 |
| **Who**        | HR / Owner · their manager · themselves                                                                                                                                                             |
| **Click**      | Reached from a person's record and from the appraisal screen                                                                                                                                        |
| **You'll see** | Two tabs. **Appraisal history** is every score in order, with the change against the previous one, and what was said each time. **Work record** is what they finished on the project boards (below) |

> 💡 **Two details worth demonstrating.** A period where nothing was recorded is **skipped, not
> plotted as zero** — the change is measured against the last period that actually has a score, and the
> empty ones are named underneath. A fall and a recovery that never happened is the easiest chart in
> the world to draw by accident.
>
> The person themselves sees only finalised scores, and is told how many are withheld. A working
> figure moves every time somebody records a rating, so they see it when it is final and not before.

**The Work record tab, and My work record.** The same panel is on the **Work record** tab of this page
and, for yourself, as **My work record** in the sidebar (`/performance/work-record`). It shows what a
person finished on the project boards, for a **Period** of **Day**, **Week**, **Month** or **Quarter**,
stepped with **Previous period** and **Next period**, and opens on the current week. Every finished
top-level task counts, **linked to an objective or not**: a link only decides where else it shows. Up to four
tiles:

| Tile                       | What it says                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tasks finished**         | How many tasks were finished in the period                                                                                                   |
| **Done by due date**       | "7 of 9": how many of the tasks that had a due date were finished by it. It shows a dash, with "None of these had a due date", when none did |
| **Completion rate**        | Only where something in the period was graded as a weekly task in the past; otherwise there is no such tile, not a dash and not a nought     |
| **Linked to an objective** | "6 of 9": how many are linked to an objective. Linking is optional, so a low figure is a fact and not a shortfall                            |

Under them, **By objective** lists each objective (and the KPI inside it) with how many were finished, with
a line for "Not linked to an objective". Then one card per day, in the order the server sends them, each
task with its key (which opens it on its project; a task from somebody's own list, with a key like `MY-3`,
has no project and opens on a page of its own), its title, its project (**Personal** for a task from
somebody's own list), its labels, **On time** or **Late** as plain facts (nothing when it had no due date),
a line such as "Linked to Grow revenue" or "Linked objective is closed" (nothing when it is not linked), a
grade only where it was graded as a weekly task in the past, and any links to other tasks, such as "Blocks
PRJ-12". Nothing ever says it is waiting for a grade: finished project work files nothing to grade. A period
with nothing in it reads "Nothing finished on the board in this week." Where somebody may not open another
person's record it says "You can't open this person's work record."

**Finished project work elsewhere in Performance.** The same finished tasks appear, as evidence to read and
never as a score, in four more places. **A task somebody closed as _won't do_ is in a Done column and is not
finished work:** it is left out of every list below and of the _done this week_ counts on Team tasks and the
Master view; on a board it stays in its column with
**Won't do** beside it, and in **My tasks** the **Done** group, in the list and in the Board layout's Done
column, counts the finished ones and says how many were closed as won't do (_1 finished, 1 won't do_). A task
dragged out of the Done column on the board stops saying **Won't do** or **Accepted** at once, as the server clears
both when it is reopened.

- **Team tasks, Completed** (`/projects/team?view=completed`): for somebody who leads people, what they
  finished over a **Week**, **Month** or **Quarter**, a person at a time, with the project, the day and on
  time or late. It is paged, and has no grade control anywhere. **HR** have the row whether or not anybody
  reports to them: they read everybody, can narrow to one person, and open on this view (a person with no
  people of their own has no Open work to show, so it is not offered). Somebody with nobody reporting to them
  who finds the page by its address sees one plain line saying so.
- **Work this cycle**, inside a self review and a manager review (on the record, and from **Your work** or
  the person's name at the top of the answering form): totals, by project and objective, how many were done by
  the due date, how many are linked, and the list, each task with **Set by** and a name when somebody else made
  it (nothing when the person made it themselves). It is for the person, whoever leads them, HR, and the people
  assigned to appraise them in that period, whether or not they are on the reporting line (a functional manager
  or a project lead); anybody else gets nothing. A line under the list says it is only what was tracked in
  Projects and does not show meetings, mentoring or anything done outside Projects: _a short list is not a
  short record of work_. The list leaves out a to-do the person made for themselves on their own list; a task
  somebody else put on their list is kept, shown with **Personal** and **Set by**. **A company that has not
  switched Projects on does not see it at all.** A person with nothing recorded reads "No finished tasks were
  recorded for you on the project boards in this period", which says nothing about the rest of their work. It
  is collapsed on a phone, and it does not change the score. Where the company has switched on **Work in review
  answers** (step 3), the person the work is about can say **This is wrong** beside an item, with a reason of 3
  to 280 characters (**What is wrong with it?**) and **Flag it**, and can **Change** it or **Take it back**.
  Whoever reads the list sees _Flagged by Chidi Nwosu on 6 Nov 2026: …_ on the row and a count in the heading
  (_3 tasks finished · 1 flagged as wrong_), and no control. **A flag that was raised stays on the list, and in
  the count, when the company later switches the setting off**: the person still has **Take it back**, nobody
  can raise or change one, and the panel says so (_Raising or changing a flag is not available at the
  moment. A flag you raised stays on the list, and you can still take it back…_). A flag does not remove the
  item or change the score, and the panel says so. The dialog cannot be closed while a request is out, and a
  refusal is shown in it with the reason still typed; after a flag is raised, changed or taken back the
  keyboard focus is on that row's own control, and both panels (this list and the record kept with a rating)
  show the same flags without reloading. A flag the server says is already gone when **Take it back** is
  pressed (taken back in another window) simply leaves the list, with nothing said. While **Your work** is open
  on the answering form the form's own keys are off, **Ctrl or ⌘ Enter** included (it goes on even from a text
  box), so a reason typed in the flag dialog on the drawer does not move the form on behind it; Escape closes the
  drawer and not the form.
- **Work when the rating was made final**, on a manager's review whose rating is final, for a company that
  kept it (see **Records** in step 3). It leads, in place of the list above: the finished tasks as they stood on
  the day the rating was made final, with the totals, each task as its key (a link that opens the task as it is
  now), the day it was finished, on time or late, **Personal** and **Set by**, and **Under an objective**. **It
  shows no task title**, and says so: _Task titles are not kept in this record. Open a task to read it as it is
  now._ A line says when it is removed ("Kept until 1 Nov 2027, then removed."), with a sentence about the
  dispute when the rating was disputed. A record cut at its limit says it holds the newest of more. The list as
  it stands now is one press away (**Show the list as it stands now**) and is not asked for until then. When
  nothing was kept the review says so once, above the list that is read as it stands now ("Nothing was kept of
  this list when the rating was made final..."), and when the record has been removed it says when
  ("...was removed on 1 Nov 2027, when its retention period ended"). Nothing of this appears before a rating
  is final, on a self review, with Projects off, or on a server that has not been updated. A flag raised on one
  of its rows (see **Work this cycle**) is shown on that row the same way.
- **Completed work**, under an objective or KPI (its detail, and the objectives to agree): the linked tasks,
  by person for a team objective; for a personal KPI also the owner's tasks linked to an objective above it,
  each marked with the level it was linked at.
- **Link to an objective (optional)**, in a task's details and in project settings, and in bulk from a project's
  Tasks list and from a person's completed list, both as one request for the tasks chosen, each task
  answering for itself. Anybody who may link (the people on the task, the project's
  lead, their manager or department head, HR) can choose any objective or KPI they can see, a draft included, and
  one of its targets, at any time. A task that is not linked is never mentioned.

In the demo all of it works: Adaeze Okonkwo leads three people, and Chidi Nwosu's and Amara Nwachukwu's first-half
work (and Amara's earlier half, whose objective has closed) is there to read.

#### 34. Start the next one

Back to step 4. On a second period, step 6 collapses to one press of **Copy from**, and phases A and
B are already done.

|                |                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods`                                                                         |
| **Who**        | HR / Owner                                                                                     |
| **Click**      | **Start an appraisal period**                                                                  |
| **You'll see** | The previous period stays exactly as it was. Scores belong to a period, not to a person's year |

---

## 5. The same period, from four seats

Nobody does all thirty-four steps. Here is the whole of each person's job, so you can hand somebody one
card and nothing else.

### The person — every employee

Sees five sidebar items — Overview, KPIs, Weekly tasks, Competency ratings and Objectives to
agree. Never sees a period, a register or a report.

1. Set your own objectives on **KPIs** and press **Send to be agreed**.
2. Log what you did each week on **Weekly tasks**, if your company uses it.
3. When a period starts, fill in your self-review from **Overview** and send it.
4. When your rating is final, answer it: **I have seen this**. If you do not accept it, tell HR — there
   is no button for that.

> **Everything you owe is on Overview.** If that screen says _Nothing needs you_, you are up to date.
> There is nowhere else to check.

### Line manager — anyone with reports

Everything above, plus four things about other people. Not a role you are given — it follows from
who reports to you.

1. Agree your reports' objectives on the **To agree** tab of Objectives, or decline them with feedback.
2. Set objectives _for_ your reports on **KPIs**.
3. Write a review of each report when the period reaches manager review, and record their competency
   levels.
4. At calibration, press **Make it final** on each one.

> ⚠️ **Being a department head widens this** to everybody in your department, not only your direct
> reports. Being given the **Departmental Lead** role by hand does not — that role's own permissions
> are about leave, basic record details, starting an exit and equipment, and carry nothing here. (It
> used to be called Department Manager.)

### HR / Owner — runs the exercise

Sees all seven items — the seventh, **Who appraises whom**, only if the company has switched multiple
appraisers on or splits a score across tiers of appraiser (step 3b). Holds the settings and the company-wide reads.

1. Once: the scale, the weights, and the feature switch.
2. Per period: create it, write the questions, decide who it covers, start it.
3. While it runs: watch who is outstanding, nudge, move the stage along.
4. At calibration: check the fairness view if you hold that permission, move any score that is out of
   line, place people on the nine-box.
5. At the end: publish, then read the report.

> 🛑 **Four presses are one-way** and every one of them is yours: start, each stage move, and publish.
> Nothing takes a period backwards.

### A colleague — asked for feedback

Not a role at all — anybody can be asked, once, about one person.

1. A form appears under **Waiting on you** on your Overview.
2. Answer it and send it. That is the whole of it.
3. Your answers reach the person with **no name attached**.

> The screen states the anonymity once, at the top, and claims exactly what is true: no name is
> attached to an answer, for anybody, including HR.

---

## 6. Twelve things that will surprise you

Every one of these is deliberate. If you are demonstrating the product, several are worth pointing at
on purpose — they are the arguments the module is built on.

| What you will notice                                              | Why it is like that                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Nothing sends email.**                                          | People are told inside the app only — starting a period, being nudged, being told a rating is final. Every message that mentions it says so rather than leaving you to find out.                                                                                                                                                                                                                                                                                                                                                     |
| **An empty figure is blank, never 0%.**                           | Nobody scored yet reads _No score_. A competency nobody rated reads _Nothing recorded_. A zero would be a claim that somebody performed at nothing, which is a completely different fact from nobody having looked.                                                                                                                                                                                                                                                                                                                  |
| **Leadership is missing for most people.**                        | It is only rated for people who lead others: somebody reports to them, they lead a team, or they head a department. For everybody else it is left out of the score and the rest is reweighted, rather than being scored low. If a figure exists for somebody who leads nobody, the page says it was rated and why it is left out, and what makes it count: record who they lead.                                                                                                                                                     |
| **A part can count for more than you set.**                       | When other parts have nothing to count, the rest share their weight, and the review page names the parts that were left out in one sentence above the list. A score where Core and Behavioural each show 50% against _Set at 40% by the company_, under _Delivery against objectives, Leadership and Self-assessment were left out_, is working as intended.                                                                                                                                                                         |
| **You cannot agree your own objective.**                          | Whatever permissions you hold, your own never appears in your own queue. Same rule as payroll: the person who proposes something is not the person who signs it off.                                                                                                                                                                                                                                                                                                                                                                 |
| **An agreed objective cannot be edited.**                         | Not the title, not the period, not any target, and no new target — because adding one changes what delivering it means. **Reopen the objective** is the only way through and it records who, when and why.                                                                                                                                                                                                                                                                                                                           |
| **A declined objective can be edited and sent again.**            | Decline is a send-back with feedback. The owner changes it from **Edit and resend** and sends it to be agreed again. Only a refusal through the API is terminal, and nothing on this screen does that.                                                                                                                                                                                                                                                                                                                               |
| **Changing the weights does not move a running period.**          | A period keeps the weights and the scale words it started with. Otherwise a score somebody was told in March would quietly become a different score in June. Weights set on a draft period's own page lock in at the same moment.                                                                                                                                                                                                                                                                                                    |
| **"Make it final" only appears at calibration.**                  | A manager at the manager-review stage has nothing to make final and correctly sees no such button. Move the period to calibration and the rows appear.                                                                                                                                                                                                                                                                                                                                                                               |
| **A target nobody has read is not a target at 0%.**               | A number added with no current value reads _Not read yet_ and is left out of the objective's progress until somebody enters a figure, and an objective with nothing read shows _No reading yet_ instead of a percentage. A zero would claim the work had not moved, which is a different fact from nobody having looked. Typing the starting figure as a first reading is a reading.                                                                                                                                                 |
| **Only a manager says a milestone is done.**                      | A _Done or not done_ target has no number to type, and the person whose work it is never sees a Confirm button. Until it is confirmed it counts as _not done_, because a milestone nobody confirmed by the end of the period was not met.                                                                                                                                                                                                                                                                                            |
| **A manager cannot press Send until the person has sent theirs.** | Their self-appraisal is meant to inform the manager's, so **Send it** stays shut and the form says **Sending is not open yet.** with the reason, on the first page and on the **Preview**. Answering is never blocked. The due date passing, **Edit records**, or a period with no self-review all open it (step 21).                                                                                                                                                                                                                |
| **There is no overall rating unless the company turns it on.**    | A form is its answers and the score comes from them. The switch is **Overall rating** under Rating names, off by default, read when a form opens, and it never changes a score already given. A manager's overall rating sits beside the score and is not counted in it, unless a period weights Manager appraisal: then managers are asked for one whatever the switch says. Self-assessment reads from the score somebody gave themselves when there is one and from how they answered when there is not, so it counts either way. |
| **The Owner and the HR manager get no form.**                     | Both off on every new period, and each is its own tick box. The Owner reports to nobody, so the reporting line has no one to put on their form; the HR manager would otherwise be marking themselves against questions they wrote. Neither is let off anything — both still appraise their own teams. Tick either box on the period to include them (step 8).                                                                                                                                                                        |

---

## 7. What the badges in this document actually mean

Four labels have been used throughout. Here is exactly what each one is, in case you need to set an
account up or ask an engineer why somebody cannot see something.

| Badge            | What it really is                                                                                                                                                           | Who has it out of the box                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Everyone**     | Any account that can sign in. No permission required.                                                                                                                       | Everybody, including the Employee role, which holds nothing.                                                  |
| **The person**   | The subject of the form. Resolved from who they are, not from a permission.                                                                                                 | Whoever the review or objective is about.                                                                     |
| **Line manager** | **Having direct reports.** Not a role — it follows from the reporting line on people's records. Widened to a whole department for whoever is set as that department's head. | Nobody, until somebody's record names them as a manager.                                                      |
| **HR / Owner**   | Two separate permissions that happen to travel together: _Manage settings_ (start a period, weights, scale) and _Edit records_ (read every score in the company).           | The **Owner** and **HR manager** roles. Notably **not** Departmental Lead, Branch Manager or Payroll officer. |

> ⚠️ **The one that trips people up in testing.** The role called **Departmental Lead** (formerly
> Department Manager) carries no performance permission. Whoever heads a department holds it
> automatically, and what it covers is approving that department's leave first, editing basic details,
> starting an exit and seeing its equipment. What gives somebody authority over appraisals is the fact
> that earns the role — being _set as the head of a department_ on the Departments screen — or having
> people report to them. Handing the role to somebody by hand gives them the leave and equipment rights
> and nothing in Performance.

---

## 8. A twenty-minute demo, in order

If you have one sitting and an audience, this is the sequence. It skips everything optional and shows
both sides of every hand-off, which is the part that convinces people. You will need three accounts
open — an ordinary employee, their manager, and an HR or Owner account. The sign-in screen lists the
seeded accounts to use.

| #   | Do this                                                                                                                               | What to point at                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **HR** — `/settings/performance`. Show the parts of a score and their weights, then change one.                                       | The weights add up to 100%, and Save stays dead until they do. Manager appraisal starts at 0%.                                                                          |
| 2   | **HR** — **Start an appraisal period**. Name it, set a due date, open _What to tell people_, type two sentences. Create it.           | Nobody has been told anything yet. Say so.                                                                                                                              |
| 3   | **HR** — **Write the questions**. Add one for the person and one for their manager.                                                   | _Filed under_. And Start is dead until at least one question exists, and says why.                                                                                      |
| 4   | **Employee** — `/performance/kpis`. **New objective**, add a target, set _Appraisal period_ to the new period, **Send to be agreed**. | Their Overview now shows it under _Waiting on somebody else_.                                                                                                           |
| 5   | **Manager** — `/performance`. The same objective is in **Waiting on you**. Open the queue and agree it.                               | Both sides of one action, thirty seconds apart. **This is the moment the demo lands.**                                                                                  |
| 6   | **Manager** — go back to KPIs and try to change the target you just agreed.                                                           | The controls are gone and a sentence above says why. Not a refusal after the click — the offer was never made.                                                          |
| 7   | **HR** — **Start the period**. Confirm, then read the result out loud.                                                                | How many forms, how many told, and any names it gives you. "Nobody is appraising them" if it appears.                                                                   |
| 8   | **Employee** — **Fill it in**. Answer, read the **Preview**, send it.                                                                 | The Preview reads everything back and sends nothing. There is no overall rating to give while the company has it off, which is the default: the answers are the review. |
| 9   | **HR** — **Move to manager review**.                                                                                                  | Self-reviews already in are kept. Say it; people assume otherwise.                                                                                                      |
| 10  | **Manager** — write the review. Type _"Chidera is quite disorganised"_ and press Send.                                                | It quotes the phrase back at you and the button becomes **Send anyway**. It never blocks — and nothing you typed left the product.                                      |
| 11  | **HR** — **Move to calibration**, then **Change the score** on one person with a reason.                                              | The row keeps both figures: what the answers produced, and what it was moved to.                                                                                        |
| 12  | **Manager** — **Make it final**. Read the confirmation aloud before pressing it.                                                      | This is the one-way door and the moment the person is told.                                                                                                             |
| 13  | **Employee** — answer it. **I have seen this**.                                                                                       | The sentence saying acknowledging is not agreeing, and the **Acknowledged** card that replaces the banner. One answer, once.                                            |
| 14  | **HR** — **See the report**. Finish here.                                                                                             | The two headcounts, and the three lists of names: nobody marked them, written but not finalised, told and no answer yet.                                                |

---

*Written against the product as it stands on 20 October 2026, except the reading of a score and of the two reviews together, steps 3 and 28 and the closing page of step 17 (brought up to 30 October 2026), and steps 3 and 4 (the six parts and a
period's own weights), 6 (the questions and the subsections), 16 (the no-appraiser warning), 17 and 21
(answering a review), 22 (recording a level) and 32 (the report), the twelfth surprise and demo step 8, which
were brought up to 28 October 2026 (and steps 6, 17, 21 and 22 again on 29 October 2026, for a directly rated
subsection asked on the review form, and step 6 on 3 November 2026, for the lock, the answer type in front of a
subsection's name and starting a new version, and steps 6, 17, 21 and 22 again on 6 November 2026, for a
subsection answered in the person's own words, and the paragraph on finished project work in step 18 and the
**Work this cycle** note in step 33 on 11 November 2026, for who may read it, what it leaves out and the retired
bridge, and steps 3 and 28 and the **Work when the rating was made final** note in step 33 on 12 November 2026,
for the work kept with a final rating, and steps 2, 3, 4 and 17, the reading of a score and the twelfth
surprise again on 12 November 2026, for the Manager appraisal part, and steps 3, 4, 17 and 30 once more on the
same day, for when Save is dead, the score page with several appraisers and a review sent back, and steps 3, 17 and 23,
the notes in step 33 and the reading of the two reviews on 12 November 2026, for work in review answers, and steps 3, 11,
18 and 33 on 12 November 2026, for the linked tasks beside Confirm, the weekly-line suggestions and tasks closed as
won't do, and step 3b and steps 11b, 17 and 22 on 30 November 2026, for the Sections tab, who is asked, managers
only and departments, and the questions and headings that follow them; and steps 3, 4 and the review page on
30 November 2026, for the parts under three appraisals and the score by section, and step 6, the Add questions
form and the reading of the two reviews on 2 December 2026, for the second wording of a question for the manager, and steps 3b, 32, 32b and
32c and the manager's form on 2 December 2026, for the ring of how the score is split, the Appraisers tab, one person
in one period, the people table, and the person's own answers beside the manager's, and steps 3b, 11b, 16 and 32b once more on 3 December 2026, for the appraiser tiers). Every button label, field name and
message quoted here is the wording actually on screen — where the product says something in its own
words, this document quotes it rather than paraphrasing, so the two cannot drift apart. If a label
here does not match what you are looking at, trust the screen and flag the difference._
