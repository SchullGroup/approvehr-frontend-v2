# Running an appraisal, screen by screen

Everything the Performance module does, in the order you actually do it. Follow it from top to bottom with the product open
beside you and you can take a company from no appraisal at all to published scores without guessing. No code and no database
are involved, and a word that is not plain English is explained the first time it appears.

|                   |                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who this is for   | Anyone walking the product: HR administrators, testers, people giving a demo. No engineering knowledge is assumed.                                         |
| How to read it    | Every step in section 4 says where to go, who does it, what to click and what you should see.                                                              |
| What it describes | The product as it is today, signed in to a company that has Appraisals switched on. A step that needs Projects, a permission or a company setting says so. |

Contents: [Five words](#1-five-words-and-then-everything-else-makes-sense) · [Where to find things](#2-where-to-find-things) ·
[The whole thing on one line](#3-the-whole-thing-on-one-line) · [The walkthrough](#4-the-walkthrough)

The seven phases of the walkthrough:
[A, once per company](#phase-a--once-per-company-decide-what-a-score-means-before-you-target-anybody) ·
[B, once per period](#phase-b--once-per-period-build-it-and-leave-it-as-a-draft) ·
[C, targets and agreement](#phase-c--before-you-start-it-set-the-targets-and-get-them-agreed) ·
[D, the period runs](#phase-d--the-period-runs-start-it-and-collect-the-forms) ·
[E, score review](#phase-e--score-review-compare-across-the-company-then-make-the-scores-final) ·
[F, sign-off](#phase-f--the-person-answers-sign-off) ·
[G, publish and read](#phase-g--close-it-out-publish-then-read-what-the-period-actually-said)

After the walkthrough: [Four seats](#5-the-same-period-from-four-seats) · [Things that will surprise you](#6-things-that-will-surprise-you) ·
[Who is told what, and when](#7-who-is-told-what-and-when) · [What the badges mean](#8-what-the-badges-in-this-document-mean) ·
[A twenty-minute demo](#9-a-twenty-minute-demo-in-order)

---

## 1. Five words, and then everything else makes sense

The module is built out of five ideas. If these are clear, no screen in it will confuse you. If one of them is fuzzy, several
screens will.

### Appraisal period

A stretch of time you are judging people over: a half, a quarter, a probation. It has a name, dates and a due date, and it
covers the whole company or the departments you choose. Starting one gives everyone it covers a form and tells them it is open.
A person's score belongs to one period, never to "the year": two periods can cover the same person and produce two different
scores, and that is correct.

### Objective

What somebody is aiming at in a period. It belongs to one person, to a department or to the whole company, it is filed against
a period, and it has targets that measure it. An objective is agreed before the work it measures, and only agreed objectives are
scored (see the rule at the end of this section).

### Target

What an objective is measured by. There are two kinds, and the New objective wizard describes them in its own words:

- **A number to reach**: _"Revenue of ₦40m, 12 hires, cost down to ₦300k."_ Its progress is worked out from the figures somebody enters.
- **Done or not done**: _"Finished or not. A manager confirms it when it is done."_ It has no number, and its row reads **Not done yet** until a manager confirms it. The owner never confirms their own.

A third choice, **Add it later**, leaves the objective without a target for now.

A target nobody has entered a figure for reads **Not recorded** on its row, and the objective's card says **No reading yet**. It
is not at 0%. It is left out of the objective's progress until somebody enters a figure.

### Competency

How somebody works rather than what they delivered: judgement, communication, leading a team. The company writes its own
sections and the competencies inside them (step 3b). Somebody records a level for a person against a competency (step 22).

A section can be marked **Managers only**, and Leadership is the usual example. It is asked only of people who lead others:
somebody reports to them, they lead a team, or they head a department. For everybody else it is left out of their score, not
marked low. The form and the score use the same definition of who leads others, so a person who is asked the questions is a
person whose answers count.

### Score

What all of it adds up to for one person in one period. It is made of three appraisals, **Results**, **Manager appraisal** and
**Self appraisal**, each with a weight, and the three weights add up to exactly 100% (step 3). A final score is read as one line:
the rating name and a figure from 1.0 to 5.0, for example Exceeds Expectations · 4.1.

A rating is one level on the company's five-point scale, such as Meets Expectations (step 2). A score is what the weights make of
everything recorded in a period. The two words are not interchangeable.

> ⚠️ A part with nothing to count is left out, and the parts that remain share its weight, so they count for more than the company set.
> The review page says so once, above the list of parts, and names what was left out, for example _"Delivery against objectives was left out, so the other parts share its weight and count for more than the company set."_
> Each part that moved then says only what was set, for example _"Set at 40% by the company."_
> That is why a part can read 50% when 40% was set. It is not a mistake: other parts had nothing to count.

> ⚠️ An objective has to be agreed before the work it measures. A period takes new objectives and new agreements while it is a draft
> and during Self-review. From Manager review on it takes none and says _"File this against the next period."_ That is why there is a
> queue for agreeing objectives, why an agreed objective is frozen, and why reopening one takes a written reason.

---

## 2. Where to find things

Performance is up to five doors in the left-hand menu, not one page with tabs. In the menu, **Performance** is a single row;
pressing it opens a level with these doors under a back arrow. Some doors are hidden from some people, and the last column says
who sees each one. If a door is missing for the account you are signed in as, that is the product working, not a bug.

| Door in the menu       | Route                     | What it is for                                                                                                                                                                                                                                                                                                                                                                      | Who sees it                                                                                                    |
| ---------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Overview**           | `/performance`            | Your landing. What it shows depends on who you are (see below). Start here every time.                                                                                                                                                                                                                                                                                              | Everyone                                                                                                       |
| **Objectives**         | `/performance/kpis`       | What people are aiming at. One button, **New objective**, opens a menu of **New objective** and **Upload objectives**. For anybody who agrees objectives there is a second tab, **To agree**, with a count of what waits on you.                                                                                                                                                    | Everyone                                                                                                       |
| **Competency ratings** | `/performance/skills`     | Record a level against a competency for one person, and see who is below target. The tabs are **Your competencies** and, for HR and managers while somebody is below target, **Below target**. **Edit competencies** opens the editor of step 3b in a dialog.                                                                                                                       | Everyone, while Appraisals (step 1) and Use subsections are on                                                                      |
| **Who appraises whom** | `/performance/appraisers` | Everybody's appraiser, period by period. It opens on **All appraisal periods**: each person's appraiser as a period starting now would give it (their own setting, else the rule for their team, job role or department, else their recorded manager, else the head of their department), with **Rules for groups** above the people. Choose a period to set the exceptions for it. | People who hold **Edit people**, while **More than one appraiser per person** is on (step 1). Greyed at first. |
| **Fairness check**     | `/performance/fairness`   | How a period's scores compare across groups of people and across managers (step 25).                                                                                                                                                                                                                                                                                                | People who hold **See the fairness check**, while Appraisals is on. Greyed at first.                           |

A greyed door is a row you cannot press, with the tooltip _"Opens once your first appraisal starts."_ It opens as soon as the
company has made its first appraisal period.

What the **Overview** shows depends on the seat:

- For HR and owners (anybody who holds **Change company settings**): the appraisal periods as large cards under the tabs **Open** and **History** and, for somebody who can change company settings, **Archived** (step 31c), then their own appraisal. A link, **Change how scores are made up**, reopens the set-up questions of step 3, and the header button **New appraisal period** starts a period (step 4). A company that has set nothing up yet sees a single card, **Set up appraisals**, with the button **Get started**.
- For somebody who holds **Edit people** but not **Change company settings**: the same period cards, with the four tabs below them.
- For everybody else: four tabs, **This period**, **Waiting on you**, **Waiting on somebody else** and **How a score is made**, with a count on the two that wait. The first and last are there only while Appraisals is on.

More screens exist that have no door, because you reach them from something specific:

| Route                                           | What it is                                                                          | How you reach it                                                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `/performance/periods/{id}`                     | One period: set it up, start it, move it along, see where everybody is              | A period card on the Overview                                                                              |
| `/performance/periods/new`                      | Draft a period from a few sentences (step 5)                                        | **Draft it from a description**, on the first screen of **New appraisal period**, when the assistant is on |
| `/performance/periods/{id}/questions`           | **Add questions**, one group at a time (step 4b)                                    | Straight after a period is made, and the **Add questions** link on a period that has not started           |
| `/performance/periods/{id}/people/{employeeId}` | One person's appraisal in one period (step 32b)                                     | A person's row on the period page or in the report                                                         |
| `/performance/periods/{id}/report`              | The period's results (step 32)                                                      | **Report**, in the **More for this period** menu of a period                                               |
| `/performance/results`                          | How the whole company came out in one period, on one page (step 32e)                | **Results**, in the sidebar or on a period's page, for **Edit people**                                     |
| `/performance/periods/{id}/nine-box`            | **Talent map**, the nine-box (step 27)                                              | The same menu                                                                                              |
| `/performance/periods/{id}/fairness`            | The fairness check for one period (step 25)                                         | The same menu, or an icon beside it while any score is flagged                                             |
| `/performance/kpis/new`                         | The New objective wizard (Phase C)                                                  | **New objective** on Objectives                                                                            |
| `/performance/kpis/import`                      | **Upload objectives** from a spreadsheet (Phase C)                                  | The same menu                                                                                              |
| `/performance/reviews/{id}`                     | One appraisal: the record of a rating (steps 28 and 29)                             | A row on the Overview, a notice, or a person's page                                                        |
| `/performance/reviews/{id}/answer`              | Answering a review one question at a time, in a window of its own (steps 17 and 21) | **Start** or **Continue** on your appraisal card, or a row under **Waiting on you**                        |
| `/performance/review-rounds/{id}`               | A request from HR about your appraisal (step 30b)                                   | A row under **Waiting on you**                                                                             |
| `/performance/history/{employeeId}`             | One person across every period (step 33)                                            | A person's name in the report, on the period page and on their record under People                         |
| `/performance/how-it-works`                     | The product explaining itself, starting with how this company's score is made       | Nothing links to it. Use the search box in the top bar, or type the address                                |
| `/settings/performance`                         | **Appraisal scoring**, the screen of steps 2 to 3d                                  | **Settings**, then **Appraisal scoring**                                                                   |

Three old addresses still work and land elsewhere: `/performance/periods` and `/performance/appraisals` open the Overview, and
`/performance/approvals` opens the **To agree** tab of Objectives.

---

## 3. The whole thing on one line

Two views of the same thing. The table below is the five stages a period moves through, always forward. The diagram under it is
the same period drawn as a relay between three seats, which is the view to hand somebody who asks "so whose job is this?".

### The five stages

The product names them **Not started**, **Self-review**, **Manager review**, **Score review** and **Published**. The bar on a
period card says the same in four words: Self, Manager, Final and Acknowledged. The stage that older guides and the server call
calibration is **Score review** on screen.

|     | Stage              | HR / Owner is doing                                                                                                   | The manager is doing                                                                                                          | The person is doing                                                           |
| --- | ------------------ | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | **Not started**    | Names the period, sets the dates and the questions, decides how its score is made up and who it covers (steps 4 to 8) | Agrees the objectives people send them (step 15)                                                                              | Writes objectives and sends them to be agreed (steps 9 to 14). Has no form    |
| 2   | **Self-review**    | Starts it (step 16), watches who has not sent a form and reminds them (step 19)                                       | Can write reviews already, but cannot send one until the person's self-review is in, unless the due date has passed (step 21) | Fills in their own form and sends it (step 17)                                |
| 3   | **Manager review** | Reminds whoever is late                                                                                               | Writes and sends their review of each person, and records competency levels (steps 21 and 22)                                 | Nothing new is asked. A late self-review can still be sent                    |
| 4   | **Score review**   | Compares scores, checks fairness, moves a score that is out of line, places people on the talent map (steps 24 to 27) | Makes each rating final. HR can too (step 28)                                                                                 | Is told when a rating is final, reads it and says they have seen it (step 29) |
| 5   | **Published**      | Reads the report and each person's history (steps 32 and 33)                                                          | Nothing                                                                                                                       | Reads what their manager wrote about them                                     |

The four presses that move a period on, in order: **Start period**, **Move to manager review**, **Move to score review** and
**Publish**. All four are one-way, and each asks first.

### The same period, as a relay

```mermaid
flowchart LR
  subgraph HR ["HR / Owner"]
    direction TB
    A["1-8<br/>Set it up<br/>scale, weights, questions"]
    D["16<br/>Start the period<br/>forms created, people told"]
    G["24-27<br/>Score review<br/>compare, check fairness, move scores, talent map"]
    J["31-33<br/>Publish, then read<br/>the report and the history"]
  end
  subgraph MG ["Line manager"]
    direction TB
    C{"15<br/>Agree it?"}
    F["21-22<br/>Manager review<br/>write it, rate competencies"]
    H["28<br/>Make it final<br/>the rating of record"]
  end
  subgraph EM ["The person"]
    direction TB
    B["9-14<br/>Set a target<br/>objective, target, send it"]
    E["17<br/>Self-review<br/>answer it and send"]
    R["30b<br/>Reply to HR<br/>a comment and up to two files"]
    I["29<br/>Acknowledge it<br/>they say they have seen it"]
  end

  A --> B --> C
  C -- agreed --> D --> E --> F --> G --> H
  H -- "they are told" --> I --> J
  C -. "declined: edit it and send again" .-> B
  G -. "send one review back (30), or forward a reply (30b)" .-> F
  G -. "ask the employee to respond (30b)" .-> R
  R -. "the reply comes back to HR" .-> G

  classDef gate stroke-width:3px;
  class D,G,H,J gate;
```

The numbers in each box are the steps in section 4. Read it as a relay: every arrow that crosses a lane is a hand-off. The dotted
arrows are the only ways anything goes backwards, and each needs something written: feedback when an objective is declined, a
reason when a review is sent back, a note when HR asks the employee to respond. The four boxes with a thick border (Start, Score
review, Make it final, Publish) each ask first. The period's stage never goes back: _"It cannot be moved back."_ The one way back
is for a single review. Until the period is published, HR can send one review back from the Scores table (step 30), even after its
rating is final, and its submission, final state and acknowledgement are cleared.

> ⚠️ Objectives are agreed before the work they measure, so the agreement loop sits ahead of the period and not inside it. If you start a period with nothing agreed, the objectives have nothing to count for anybody, and everyone finishes with a score built from the other parts alone (section 1).

> ⚠️ Moving the stage does not chase anybody. It does not close self-reviews that are still open and does not stop a late one arriving. What it does is change the stage everybody sees, stop new objectives being added or agreed, and it cannot be moved back.

## 4. The walkthrough

Thirty-four numbered steps, in the order they have to happen. Some steps have a second screen, marked with a letter after the
number (step 3b, step 4b), and you walk it straight after its number. Steps marked _Optional_ can be skipped on a first walk and
the period will still produce scores. Every other step has something after it that will not work if you leave it out.

> 💡 Why the order is what it is. You create the period first, while it is still a draft, then file objectives against it, then agree them, and only then start it. That looks backwards until you remember the rule of section 1: an objective has to be agreed before the work it measures. The draft period is what gives the objectives something to be filed against.

### Phase A — once per company: decide what a score means before you target anybody

Seven screens, steps 1 to 3e. You do most of this once and then leave it alone. Almost everything here is copied onto a period
when it starts, so changing it later never moves a period that has already started, and the toast after a save says _"Applies to the next period you start."_
Three things act from now on instead: the overall-rating switch (step 2), the Records tab (step 3d) and Notifications (step 3e).

#### 1. Check appraisals are switched on (and Projects)

Appraisals is the switch for the scored half of Performance: periods, scores and competency ratings. Objectives and the Overview
work without it. Nothing is deleted by switching it off, and nothing is lost by switching it back on. Projects is a separate
switch in the same list, and a few things in this guide need it.

|                |                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/features`, **Modules** tab                                                                                           |
| **Who**        | HR / Owner (the permission **Change company settings**)                                                                         |
| **Click**      | Find **Appraisals** and make sure its switch is on. Find **Projects** too if tasks should count towards scores (steps 3 and 3d) |
| **You'll see** | A toast says it is on, and the **Performance** row of the menu gains doors (section 2)                                          |

- The **Appraisals** row reads _"Scored reviews inside an appraisal period, on top of shared goals."_
- A third switch on the **More detail** tab, **More than one appraiser per person**, adds the **Who appraises whom** door. It cannot be turned on while Appraisals is off, and its row says _"Turn appraisals on first: this changes how an appraisal period works, and there are no appraisal periods without them."_

> ⚠️ Switched off, three of the five doors go: Competency ratings, Who appraises whom and Fairness check. Overview and Objectives stay. A person who cannot change settings reads _"Your company does not run formal appraisals. Objectives still work."_ on the Overview, and the **To agree** tab says _"Appraisals are switched off"_.

> 💡 What needs Projects: **Tasks done**, a part of Results (step 3), the two switches on the Records tab that use finished project work (step 3d), and the list of finished project work that sits beside a review. Without Projects the Tasks done row is replaced by one sentence, and the two Records switches are not drawn at all. One that is already on stays, so it can still be turned off.

#### 2. Name the levels on the scale; the overall rating switch

Every form shows words, not bare numbers. The five built-in names are there from the start: Exceptional (5), Exceeds Expectations
(4), Meets Expectations (3), Below Expectations (2) and Unsatisfactory (1). Give them your company's own words if you have them.
The same tab holds a switch that decides whether a form ends with one overall rating.

|                |                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Rating names**                                                                                                                                   |
| **Who**        | HR / Owner (**Change company settings**; everybody else can read the names)                                                                                                  |
| **Click**      | The pencil beside a rating (`Edit rating 3`), then **Name**, **Meaning** and **Save**. For the switch: **Ask for an overall rating at the end of each appraisal**            |
| **You'll see** | A toast, **Rating names saved**, with _"Applies to the next period you start."_ For the switch, **Overall rating switched on** with _"Applies to forms opened from now on."_ |

1. Open the **Rating names** tab. The first line is the overall-rating switch. Under it are the five ratings, highest first, each with its number and its name.
2. Press the pencil on a rating. The dialog is titled `Rating 3` (or whichever you chose) and has two fields: **Name**, up to 40 characters, and **Meaning**, optional, up to 300.
3. Change the words and press **Save**. The whole set is saved at once, so there is no page of ten boxes and no Save button waiting at the foot. Renaming never rewrites a score already given: a period that has started keeps the names it started with.
4. To go back, open the menu `More actions for rating names` and choose **Reset to built-in names**. It asks _"Reset to the built-in names?"_ and the button is **Reset**. The menu is there only once the company has saved names of its own.

> ⚠️ Two ratings cannot share a name, because a reader could not tell them apart. If a Name is empty, or is the same as another rating's (capitals ignored), its box is marked and **Save** stays off.

> 💡 The switch decides what a form offers, and the page is optional. It is off for a new company: a form is its answers. _"It applies to forms opened from now on. A rating already given never changes."_ A form that is already open keeps the pages it opened with.

> 💡 A manager's form can still ask for one overall rating with the switch off. Where Manager appraisal is worked out from its overall rating (step 3), the manager has to give it, and the toast for switching the rating off says so: _"Overall rating switched off, except for managers in periods that weight ..."_ and then the part's name.

#### 3. Set what the score is made of

A score is made of three appraisals. **Results** is what somebody delivered: their agreed objectives and the tasks they finished.
**Manager appraisal** is how their manager rates them, section by section. **Self appraisal** is how they rate themselves. Each
has a weight, and the three weights add up to exactly 100%. A new company starts at 40, 40 and 20, with Results made of
objectives alone. Each section the company writes (step 3b) gets its own weight here, under the appraisal that asks it.

|                |                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Parts of the score**                                                                 |
| **Who**        | HR / Owner (**Change company settings**). Everybody else reads the weights as text                               |
| **Click**      | Type a weight in a box, choose **Worked out from** where there is a choice, then **Save**                        |
| **You'll see** | The **Total** badge reading 100%, and a toast, **Scoring saved**, with _"Applies to the next period you start."_ |

1. The top card shows **Total**, the sum of the three appraisal weights as you type them, and the line _"Each appraisal's weight is its share of the score. Inside Manager appraisal and Self appraisal, each section has its own weight, and the weights inside one add up to 100%."_
2. Under it is one card for each appraisal, with its weight box (`Results, weight`). A card opens while its weight is above 0 and folds when it is 0. Press its chevron to change that, or **Expand all** or **Collapse all** above the cards, which appear when more than one card has something inside. The line under a folded card still says what is in it, for example "3 sections · 100% as typed" or "Not counted · 3 sections". A card that holds something the server has flagged stays open.
3. Inside **Results**, **Objectives** and **Tasks done** share Results' weight. With Projects off, the Tasks done row is replaced by _"Tasks done is not counted while Projects is switched off, so Objectives is all of Results."_
4. Inside **Manager appraisal** and **Self appraisal** is a row for each section asked there, with its own weight (`Core competency, weight under Manager appraisal`). A section asked of both the employee and the manager is listed under both, with a weight under each. A **Managers only** badge marks one that is only for people who lead others.
5. **Worked out from** is a short picker on Manager appraisal, Self appraisal, every section and every subsection: **Its questions** or **Its overall rating**. The info icon on its heading says _"Its overall rating: one rating decides the figure. Its questions: the scored answers decide."_ Results has no choice. A subsection answered in words says _"Answered in words, so it is never scored."_ and has no controls.
6. While **Use subsections** is on (step 3b), a section has a reveal titled "Inside" and its name, listing its subsections and a row **Other questions**, the scored questions that sit under no subsection. With **Weight subsections** on each has a weight, the reveal reads for example "2 subsections · 100% as typed", they add up to 100% inside the section, and **Split evenly** shares it equally. With it off the page says _"Subsections count equally inside their section. Turn on Weight subsections, under Sections, to give each its own weight."_
7. Press **Save**. It stays shut until the server has checked the whole set, and the bar beside it says why: _"Nothing has changed yet."_, _"Checking the weights…"_, _"Fix the boxes marked above first."_ or _"The check did not run, so these weights cannot be saved yet."_ **Discard changes** clears what you typed.

What the server insists on, in its own sentences next to the row they are about, or beside **Save** when they name none:

- The three appraisals add up to 100%: _"They have to make 100% exactly, so a score can be explained."_ It then says how much to add or take off.
- Inside Results, Objectives and Tasks done add up to 100%. Under an appraisal that counts and is worked out from its questions, its sections add up to 100%. With subsections weighted, each section's subsections and Other questions add up to 100%.
- A section can carry a weight only under an appraisal that asks it (who is asked is set in step 3b).
- An appraisal that has a weight and nothing to count is a warning, _"... of the score and nothing counts towards it."_ It does not shut **Save**, but a period will not start until it is put right.

> 💡 What Tasks done counts. It is the share of a person's project tasks that were done, among the tasks linked to the period's agreed objectives (a task's own objective, else its project's). A task done by the period's last day counts as done. One that is due by then and still open counts against the person. A task with no due date, or due later, counts for nothing either way, and so do a task closed as won't do and somebody's own to-do. Nobody with nothing counted is scored 0: the part is left out and the others share its weight. Once the period is published the tally is frozen.

> 💡 What counts towards the score is a card under the editor, shown to people who may change settings. For each appraisal it lists what is read: sections with their weight (**Not counted here** where they have none), their subsections, and the scored questions with their kind. It starts with which period's questions it read, for example _"Questions are read from ..."_ followed by the period's name. It reads what is saved, not what you are typing, and is read again after each save.

> ⚠️ A period that has started keeps the weights it started with: they are copied onto it at Start. Somebody who may not change settings reads the weights as text with _"Only people who manage settings can change these."_ A company whose weights were converted from an older set sees a small ochre icon beside each row the conversion changed, with the server's sentence, until the first save.

> 💡 The quick way in. The first time, HR can write the same set one question to a screen. On the Overview the card **Set up appraisals** has **Get started**, and later the link **Change how scores are made up** opens the same questions. They are _"What counts towards someone's score?"_ (tick the appraisals), _"How much does each count?"_ (a box for each, and the last is worked out so the total is always 100; **Split evenly** shares it), then, while Use subsections is on, _"What do you rate under ..."_ for each section (add competency names with **Add one** and **Add**), then **Save**, and _"All set"_ with **Start an appraisal** and **Later**. Nothing is written until **Save**.

#### 3b. Optional: decide what each section asks, and of whom

The second tab, **Sections**, is the company's appraisal framework on a page: its sections and, while the company uses
subsections, the competencies under them. It is the same editor as **Edit competencies** on Competency ratings, so the two cannot
offer different things. Nothing here has to be touched. A company that signs up starts with no sections and writes its own. One
set up earlier, or seeded for testing, may start with four: Core competency, Behavioural competency, Key result area and
Leadership. They are ordinary sections and not protected: any of them can be renamed, narrowed or removed.

|                |                                                                                    |
| -------------- | ---------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Sections**                                             |
| **Who**        | HR / Owner (**Change company settings**; everybody else can read it)               |
| **Click**      | **Add a section**; on a card, the pencil to rename, its menu, and its own controls |
| **You'll see** | The change on the page at once, and in the next period you start                   |

- **Use subsections** is the first switch, at the top, off for a new company. On, its line reads _"Sections can hold subsections, such as Communication under Behavioural competency."_ Off, it reads _"Off. Each section is scored from the questions under it that count."_ and no competency is asked on a form or added to a new period, none counts, and the places that offer a subsection are hidden. A draft period then lists no competency question either.
- Turning it off asks first, _"Turn off subsections?"_, with **Turn off**, and the toast says **Subsections are off** with _"Nothing was deleted. Draft periods stop asking competencies."_ A period that has started keeps what it started with, and a draft does not get its competencies back when you turn it on again. Turning it on asks nothing: the toast is **Subsections are on**.
- **Weight subsections** is the second switch, off for every company. It is greyed, with _"Turn on Use subsections first."_, while Use subsections is off. On, each subsection has its own weight inside its section (step 3); off, a section counts its subsections equally. Turning it off keeps the weights you typed, and the toast **Subsections count equally** says _"The weights you typed are kept."_ Turning Use subsections off turns it off too, quietly.
- **Add a section** opens a small dialog, titled **Add a section**, with one field, **Name**, and the line _"It starts outside the score. Give it a weight under Parts of the score."_ The buttons are **Cancel** and **Add section**. A name that is too short stays under the field as _"Give the section a name."_
- A section's card shows its name (the pencil is `Rename Core competency`) and what it is worth: _"30% of the score"_, or **Not in the score** with an info icon, _"Its ratings are recorded and do not enter the score. Weights are set under Parts of the score."_ Its menu, `More actions for Core competency`, has **Move up**, **Move down** and **Remove**.
- Under the name, each setting is a label and its control: **Who is asked** (**Employee**, **Manager** or **Both**), **Managers only** (a switch, with the info _"Only people who lead others are asked, and only they see it. It is separate from who is asked."_), **Departments** (a button reading **All departments** or the names, opening _"Choose the departments it is asked of. None chosen means every department."_ with **All departments** and a box for each, then **Save**), and **Appraiser tiers**.
- **Appraiser tiers** splits a section's score across the **Manager**, the **Team lead** and **Management**. The button says **Not split**, or the split in words. Its dialog, `Appraiser tiers for Core competency`, has a box to tick each tier you want and a share for it (`Share for Manager`), a **Total** badge, **Split evenly**, **Remove split**, **Cancel** and **Save split**. **Save split** stays shut until the shares add up to exactly 100%. A section not asked of the manager says _"Not asked of the manager, so it has no tiers."_
- **Competencies** (while Use subsections is on) lists the section's competencies with a count and **Add a competency**: a name box opens in the list, Enter adds it and the next can follow. Each row has a pencil, a tag for how it is answered, its name, an **Everybody** badge on a core competency, "1 rating" or "N ratings", the same **Who is asked**, **Managers only** and **Departments** controls, and a menu with **Move to another section**, **How it is answered** (step 6) and **Archive**. Competencies filed under no section are a card of their own, **No section**.
- At the end of the page, **How the score is split** draws each section's share of the whole score as a ring, with _"No section counts towards the score yet. Give one a weight under Parts of the score."_ when none has a weight, and _"Not in the score: ..."_ naming the sections that are outside it.

> ⚠️ A section you add is **Not in the score** until it has a weight on **Parts of the score** (step 3). Its ratings are recorded and left out. On a person's score a section the company made is listed under its own name.

> 🛑 **Remove** asks first, _"Its competencies and their ratings stay, but with no section they count towards no part of the score until they are filed under one."_ It is a delete, not an archive: add the section again to get one back. **Archive** on a competency keeps its ratings (_"Its ratings are kept."_). A period that has started keeps the structure it started with.

> ⚠️ A competency can narrow its section's **Who is asked** and never widen it. The choices it cannot take stay on screen, greyed, with the reason, for example _"Core competency is asked of the employee only."_ Every other refusal (a section narrowed under a wider competency, a department the section does not allow) is the server's own sentence, shown beside the control, and what you chose stays.

> 💡 A section's tiers: _"A section's score can be split across the manager, the team lead and management. A tier with nobody in it, or nobody who has answered, counts for nothing and its share is spread over the others."_ The split a period starts with is copied onto it. A rating recorded directly on a competency is one rating and is not split, and neither is the appraisers' overall rating.

#### 3c. Optional: give a department weights of its own

The third tab, **Departments**, says which departments follow the company's weights and which have weights of their own.
Nothing has to be touched: every department follows the company until somebody gives it a set, and a company with no department
sets scores exactly as it would without this tab. It is only about weights. Who is asked, and what each section is worked out
from, stay the company's.

|                |                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Departments**                                                                      |
| **Who**        | HR / Owner (**Change company settings**; everybody else can read it)                                           |
| **Click**      | **Open** beside a department, then **Give Operations its own weights**, change what you need, **Save**         |
| **You'll see** | A toast, _"Weights saved for ..."_ and the department's name, and its line on the list reading **Own weights** |

- The list opens with _"A department is scored on weights of its own if it has them."_ and, only where some sets differ, the server's sentence that scores will be less comparable across departments, naming them. Each row shows the department with how many people are in it ("3 people" or "Nobody in it"), **Follows the company** or **Own weights** (and **Differs from the company** only where the server says so), and the server's own sentence. A sub-department is listed under its parent. An archived department is listed only while it still holds a set, and says **Archived**. A set that a later change to the company has made stale says so on its line.
- **Open** replaces the list with that department's weights, in the same editor as step 3, with **All departments** to go back. **Worked out from** is shown and cannot be chosen, because it is the company's. A section the department is never asked is greyed with the server's sentence, and while a set is being written it has no box and says **Not asked here**.
- A department that follows the company shows the company's weights read only. **Give Operations its own weights** starts a set from them, and **Save** opens once the server has checked it, even with nothing changed: starting a set is the choice, and a set equal to the company's is allowed. The sentence then says the two are the same today and that the department will not follow a later change. **Keep following the company** goes back without saving.
- The exception is a department that is never asked one of the sections. That section starts at nothing, so the others under the same appraisal no longer make 100%, and the editor says so, for example _"The sections under Manager appraisal add up to 70%. They have to make 100% exactly, so a score can be explained. Add 30%."_ **Save** stays shut until you have shared the difference out between the sections that are left.
- A department with weights of its own is edited directly, and **Save** stays shut until the server's check passes. **Use the company's weights** is the way back: it asks _"Use the company's weights for ..."_ and then the name, says the department's own set is removed, and the toast says the department follows the company again.
- The department's line and its editor carry the server's warnings too. Until something that counts has been set up under an appraisal (the questions of a period that count towards the score, for example), the line reads _"Manager appraisal is 45% of the score and nothing counts towards it."_ It is a warning, in amber, and it does not stop **Save**.
- **Keep people on the weights of the department they started the period in** is the first switch, on for every company. Turning it off asks first, _"Score people on the department they are in now?"_, with **Switch it off**. The sentence under it is the server's and says which rule is in force.
- **Sub-departments follow the weights of the department above them** is the second switch, off for every company. Off, a sub-department with no weights of its own is scored on the company's, whether or not its department has some. On, it is scored on the nearest department above it that has weights, and on the company's if none does. Turning it on asks first, _"Let sub-departments follow the department above?"_, with **Switch it on**. A sub-department that follows reads **Follows Sales** on its line and opens to the weights it follows, read only, with a reason that names that department; **Keep following Sales** backs out of starting its own.
- With no departments the tab says **No departments yet** and offers **Open departments**.

> ⚠️ A period that has started never reads a department's live set. The weights each department is scored on, who follows whom, and where each person was are fixed when the period starts, so saving, changing or removing a set afterwards moves nothing in it. Both switches are fixed for each period at Start too, and their toasts say _"Applies to the next period you start."_

> ⚠️ A sub-department that follows a department can be refused at Start by name. A section limited to Sales is not asked of Sales West, so Sales West cannot follow a Sales set that weighs it. The server says so on the sub-department's line before anybody presses Start, and the way out is to give it weights of its own.

#### 3c2. Optional: decide how an appraiser rule reaches people

The fourth tab, **Appraisers**, holds two choices about the rules written on **Who appraises whom** (step 8b), for a team, a
job role or a department. Nothing has to be touched: both start where they have always been, and nobody's appraiser moves
until somebody chooses. A rule itself is not written here.

|                |                                                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Appraisers**, or **Open Appraisers** under **Rules for groups** (step 8b)                                                                                          |
| **Who**        | HR / Owner (**Change company settings**). For everybody else the tab reads _"Only people who manage settings can see and change these choices."_                                               |
| **Click**      | Turn on **A department's rule also covers the departments below it**, or choose from **When a team rule and a job role rule name different appraisers**                                        |
| **You'll see** | A question that says what it does, then a toast, _"Department rules now reach sub-departments"_ or _"The team's rule wins when they disagree"_, with _"Applies to the next period you start."_ |

- The tab opens with one line, _"Two choices about how an appraiser rule reaches people. A rule is written on Who appraises whom, for a team, a job role or a department."_
- **A department's rule also covers the departments below it** is a switch, off for every company. Off, a rule written for a department gives an appraiser to the people whose own department it is, and to nobody in a sub-department. On, it also covers the sub-departments, and the nearest department with a rule decides, so a sub-department with a rule of its own keeps it. If the nearest rule cannot be used for somebody (it names them, or somebody it names has left) they go to their reporting line and not to a rule further up. Turning it on asks first, _"Let department rules reach sub-departments?"_, with **Turn on**. Turning it off is one press.
- **When a team rule and a job role rule name different appraisers** is a list. **Use neither, and list the person** is what every company has: neither rule is used, the person is listed on **Who appraises whom** as an exception to resolve, and they fall back to the department's rule and then the reporting line. **The team's rule wins** and **The job role's rule wins** use that level's rule and set the other aside. Choosing either asks first, _"Let the team's rule win?"_ or _"Let the job role's rule win?"_, with **Choose**, and going back to using neither is one press. Two team rules that disagree, or two job role rules, are always listed for you to resolve, whatever is chosen. Where the level chosen has no rule for somebody, the other level is read as it always was.
- Under each control is the server's own sentence for what it does today and how many people it changes (for example _"Turned on, 3 people in the departments below one that has a rule would be appraised by it."_), and under both, _"A period reads this when it starts. One that is running keeps the appraisers it was given."_ Nothing on the page works out who a rule reaches.
- A refusal is the server's own sentence under the control that asked, and the control stays where it was. Changing either moves the appraiser of whoever it newly reaches, so the same guard as writing a rule applies to those people: nobody changes their own appraiser, nobody changes the appraiser of somebody who appraises them, and only the Owner changes the HR manager's. The sentence names "the group this setting changes".
- With no server the tab says _"This setting is kept on the server."_, and on a server that does not have the settings yet, _"This server doesn't offer this setting yet."_ Neither draws a control.

> ⚠️ A period that has started keeps the appraisers it was given. Both choices are read when a period starts, so changing one moves nobody in a period that is running.

#### 3d. Optional: decide how finished work is kept, used and sent

The last tab, **Records**, is one card of four company decisions, each in its own row. None is on until HR chooses: nothing is
kept, two switches are off, and one number starts at two. "Work" here means tasks finished on the project boards, so two of the
four need Projects (step 1).

|                |                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/performance` → **Records**                                                                               |
| **Who**        | HR / Owner (**Change company settings**; everybody else can read the tab)                                           |
| **Click**      | **Save** under **Months to keep**; either switch; **Save** under **Times HR can send an appraisal to the employee** |
| **You'll see** | A toast for each change, and the row holding the new value                                                          |

- **Months to keep** is how long the list of tasks a person finished in the period stays with their rating once it is made final (step 28). The box starts empty and reads **Not kept**, and no figure is suggested: how long to hold personal data about somebody's work is for the company and its legal adviser. The info icon says what is kept (which tasks, when, whether on time, who set them), _"Never kept: task titles, descriptions, comments or files."_ and ends _"Check with your legal adviser how long to keep it."_ It takes a whole number from 1 to 120 and otherwise says _"Enter a whole number from 1 to 120."_ **Save** appears once the box differs from what is saved. A period asks first, _"Keep work with final ratings for ..."_ and the number of months, with **Keep it**. Emptying the box and pressing **Save** stops keeping at once and asks nothing, because it keeps less. The toasts read _"Work is kept with final ratings for ..."_ with _"Applies to ratings made final from now on."_, and **Work is no longer kept with final ratings** with _"Records already kept stay until their own date."_
- **Let people add their finished work to their review answers** is a switch, off, and not drawn while Projects is off (one that is already on stays, so it can be turned off). On, an employee writing a self-review can add up to five of their own finished tasks to an answer, each with a short note (**Add work**, step 17), can flag a wrong item on their list, and colleagues who shared a project are listed first when feedback is asked for (step 23). Its info icon says _"Task titles aren't saved, and it never changes a score."_ and ends with the advice to tell staff and to check whether a data protection assessment is needed. Turning it on asks _"Let people add their work to review answers?"_ with **Switch it on**. Turning it off is one press. The toasts are **Work in review answers switched on** (_"People can add their finished work to their answers from now on."_) and **Work in review answers switched off** (_"Work already added stays."_).
- **Show linked tasks next to Confirm** is a switch on the same terms, off. On, a manager about to confirm a done-or-not target sees a link reading "3 linked tasks" above **Confirm**, and it opens the tasks linked to the target with where each stands (step 11). _"Only people who may confirm see that list, not the person whose objective it is."_ Turning it on asks _"Switch on task suggestions?"_ with **Switch it on**. The toasts are **Task suggestions switched on** (_"Nothing is filed or graded by them."_) and **Task suggestions switched off** (_"Nothing is deleted."_). Closing a task as won't do and accepting one are not behind it: _"Closing a task as won't do, and accepting one, aren't affected by this switch."_
- **Times HR can send an appraisal to the employee** is a number from 1 to 5, and it starts at 2, so it is never empty. It is how many times HR can send one manager's appraisal to the person it is about, for a comment or files (step 30b): _"This is how many times HR can do that for one appraisal."_ **Save** appears once the number has changed, and a number outside the range is refused under the box with _"Enter a whole number from ..."_ and the range. The toast reads _"HR can send an appraisal to the employee ..."_ followed by "once" or "3 times", with _"It changes no round already sent."_
- Somebody without **Change company settings** reads the two number rows with _"Only people who manage settings can change this."_ under them, and the switches are greyed. If the settings did not load, the number rows say _"This setting didn't load. Reload the page to try again."_ and the switches are not drawn.

> ⚠️ Nothing here changes a score, and nothing is copied onto a period: each row acts from the moment it is saved. **Months to keep** touches only ratings made final afterwards, and the number touches only sends from then on.

> 🛑 The record behind a rating can only be made on the day the rating is made final, and only if a period was set that day, Projects was on and the period has dates. A rating made final before that has none, and setting a period later does not give it one: its page reads _"Nothing was kept of this list when the rating was made final, so it is read as it stands now and may differ from what the appraiser read."_ A formal dispute of the rating moves the removal date to the same number of months after the dispute, if that is later.

> 💡 Turning a switch off, or emptying **Months to keep**, deletes nothing. Work already added to an answer stays with it, and a record already kept stays until its own date.

#### 3e. Optional: choose which Performance notices go by email

Performance tells people as things happen: an objective to agree, a form to write, a rating made final. Settings lists each kind of notice as a rule, in plain words, with an **Email** switch and an **In app** switch. Nothing has to be touched. Every rule starts with the bell on, and all but five start with email on. Section 7 lists who is told what, and when.

|                |                                                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/settings/notifications`, reached from **Settings**, under **System**, the card **Notifications**                     |
| **Who**        | HR / Owner (**Change company settings**). Anybody else reads **You cannot manage notifications**                       |
| **Click**      | The **Email** or **In app** switch on a row (`Email for Objective agreed`, `In-app notification for Objective agreed`) |
| **You'll see** | The switch stays where you put it. A row with both off gets the badge **Silent**                                       |

- The page opens with **Notifications on this device**, which belongs to whoever is looking at it, and then the **Events** card (_"Changes save as you make them."_): a table with the columns **Event**, **Recipients**, **Email** and **In app**. It lists every rule the company has, not only Performance's. Performance's thirty-five are written the first time anybody opens the page, before the first notice has been sent, so a company can switch one off before it ever fires. A change applies to the next notice of that kind, and a switch that did not save goes back with the toast **That did not save**.
- The list follows each notice's internal name, so it is not grouped by module: Performance's notices sit together, and **Rating made final** and **Reminder before the due date**, which have older names, sit after them.
- **Recipients** is read only. You choose the channels, never the people. It says who gets each notice, for example _"Whoever can agree it: the manager, else the department head, else HR"_ for **Objective sent to be agreed**.
- The thirty-five, in four groups:
  - Objectives: **Objective given to a person**, **Draft objective added for a person**, **Objective shared**, **Objective sent to be agreed**, **Objective agreed**, **Objective declined**, **Objective not agreed**, **Objective reopened**, **Target met**, **Target confirmed done**, **Objective marked done**, **Objective stopped** and **Task graded**.
  - Periods and forms: **Self-review opens**, **Reviews to write**, **Reminder to send a self-review**, **Forms still to send**, **Reminder before the due date**, **Self-review sent**, **Feedback asked from a colleague**, **Review sent back**, **Appraiser added**, **Appraisals to write**, **Appraiser removed** and **Forms past the due date**.
  - After the manager sends: **Rating made final**, **Rating waiting for sign-off**, **All appraisers have sent**, **Rating seen**, **Rating disputed** and **Review ready to read**.
  - Sending an appraisal to the employee (step 30b): **Appraisal sent to the employee**, **Employee replied**, **Reply forwarded to the manager** and **Request closed**.
- Email starts off for five of them: **Target met**, **Target confirmed done**, **Task graded**, **Employee replied** and **Request closed**.
- Email leaves only where the server has a mail service set up, and only for a row whose **Email** switch is on. A push goes to each device a person has allowed under **Notifications on this device**, where the server has push set up, with every notice that is made.
- When rows are silent and none of them is a bank or statutory rule (those get a warning of their own), a note above the **Events** card reads _"... events are silent"_ with the number in front of it, and the sentence behind its icon is _"Nothing is sent for these. They still happen and are still recorded: people just have to come looking."_

> ⚠️ **In app** on its own does nothing while **Email** is on. A notice is dropped only when both are off, and then nothing is made at all: no bell row, no email, no push. With **In app** off and **Email** on, the notice is still written to the bell, because the bell row is the one copy that lasts. To stop one kind, switch both off.

> ⚠️ A notice says that something happened and where to read it, never what somebody wrote. The reason for declining an objective, a comment on a rating and the grounds of a dispute stay on the page behind the sign-in. Nobody is written to who cannot read it: an archived account, a person who has not yet accepted their invitation and an account whose staff record is archived are skipped.

### Phase B — once per period: build it, and leave it as a draft

A draft period has no forms, and nobody has been told anything. You can delete it outright until you start it (step 4c); after that you never can. The steps below are done while the period is a draft. Each one says what can still change once it has started.

#### 4. Create the period

Say which period it is, when answers are due and who it covers, and where its first questions come from. Creating a period sends nothing and tells nobody. Starting it is a separate press, in step 16.

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance`, **New appraisal period** at the top right. A company with no period yet also has a large card with **Start an appraisal** |
| **Who**        | HR / Owner: somebody who may change company settings, while Appraisals is switched on                                                     |
| **Click**      | **New appraisal period**, answer each screen, then **Create period**                                                                      |
| **You'll see** | A full-page wizard, one question to a screen, with a progress bar and an X to close it. Then the new period's page, or **Add questions**  |

A company that has never set appraisals up sees a card that says **Set up appraisals** instead. Its **Get started** button opens that set-up (step 3), and afterwards the card reads **Start your first appraisal**.

The screens, in order:

1. **Which period is this for?** Pick the year with the arrows, then **Q1**, **Q2**, **Q3**, **Q4**, **H1**, **H2** or **Full year**. The dates and the **Name** fill in, for example "Q4 2026 appraisal". These are calendar quarters and halves. For any other dates tick **Use custom dates** and set **From** and **To**. **Continue** stays shut until there are two dates, the end is not before the start and the name has three characters. A sentence beside it says which is missing, for example _"Choose a quarter, or set both dates, to continue."_
2. **When should reviews be in by?** **Due date** is already filled in: 14 days after the period ends, or 14 days from today if it has ended. **Due time (company time)** sits beside it, off until there is a date, and starts at 11:59 pm, the end of the day: change it to make forms due earlier, for example 17:00. It is the company's own clock for everybody, wherever they read it, and the period shows it everywhere it shows the date (for example _Due 14 Jan 2027, 5:00 pm_). **Message to staff (optional)** is the introduction people read above the first question of their own self-review.
3. **Is this for the whole company?** **Yes** moves on at once. **No, some departments** shows a box for each department. Tick at least one, or the screen says _"Choose at least one department, or switch to the whole company."_ Where the server supports limiting a period to a group, the second choice reads **No, only some people** and, under the departments, offers **Only people who lead others**, **Only these job roles** and **Only these teams**. Each choice narrows the others, so a person has to match every one you set, and within a list any one is enough. Tick at least one, or the screen says _"Choose who it is for, or switch to the whole company."_ Under **No, some departments** and **No, only some people** two more boxes follow, **Appraise the HR manager in this period** and **Appraise the Owner in this period**, off unless ticked. They are the two people a period leaves out of its own appraisal by default, and a round for the HR team needs the first, because the HR manager is the one person it would otherwise skip and a period that covers nobody cannot start. Neither counts as a limit, so ticking one alone does not let you go on, and choosing **Yes** after ticking one sends neither. A company whose first period this is does not see the three extra choices here, because nothing has yet shown the server supports them: set them on the draft's **Settings** tab (step 8a).
4. **Remind people who haven't finished?** **Yes** or **No**, and either moves on at once. **Yes** sets one reminder 3 days before the due date. You can change that in step 4c.
5. **Can managers add their own questions?** **Yes** or **No**. Step 7 says what it does.
6. **Allow commenting with answers?** Asked only once an earlier period shows that the server keeps the setting, so a company's first period is not asked: its **Settings** tab has the same box (step 7b). **Yes** or **No**, with the line under it: _"A comment is read by people and never counts towards the score."_ Step 7b says what it does.
7. **What should people be asked?** Choose one. **Use the questions from** the newest earlier period that has questions (the button names it, it is not offered when there is none, and it is already chosen when it is offered). **Use our standard questions**. **Write our own questions**. The button now reads **Create period**.

> 💡 What each choice does. **Use our standard questions** adds six written questions: _Key achievements this period_, _Key challenges this period_ and _Why did you rate yourself this way?_ for the employee, and _Achievements you observed_, _Areas for improvement_ and _Overall assessment_ (optional) for the manager. Copying takes the earlier period's questions with their settings, and a pick question keeps its scores. None of them is protected: in **Add questions** you can reword, move or remove an ordinary question (step 4b).

> 💡 Where you land. With **Write our own questions**, the **New appraisal period** button takes you straight to **Add questions** (step 4b). Every other way, **Start an appraisal** included, ends on the period's own page (step 4c). If copying or adding the standard questions fails, the period is still created and you land on its page with no questions.

> ⚠️ While **Use subsections** is on, a new period is created already asking the competencies of every weighted section, of the employee and the manager. **Use the questions from** replaces them with the competency questions of the period you copy, read again from today's competencies: one that has since been switched off or removed is left behind. Step 6 says where to change them.

> ⚠️ Who the period covers is decided here and nowhere else: the period's **Settings** tab shows it (**Covers people in**) and cannot change it. If another period already has the name, nothing is created and the wizard says so under the buttons (_"... already exists."_).

#### 4b. Add questions, the step after Create period

One full-page screen for each section of the company, so every question is filed where it counts. Whatever you chose in step 4, this is where you write the rest.

|                |                                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/questions`. You arrive from **Create period** when you chose **Write our own questions**. Later: **Add questions** in **Get ready**, or the pencil **Edit the questions** on a draft's **Questions** tab |
| **Who**        | HR / Owner                                                                                                                                                                                                                          |
| **Click**      | **Add a question**, fill in the form, **Add question**, then **Continue** to the next section and **Finish**                                                                                                                        |
| **You'll see** | A screen headed **General questions** (questions in no section), then one for each section in the company's own order, then **Review and finish**, which counts each                                                                |

The walk, on each screen:

1. Read the title (the section's name) and the line under it, where the section says who it asks: _"Asked of the manager only."_ or _"Only people who lead others are asked."_ A screen with none says _"No questions here yet."_
2. Each question shows its wording, then a grey line made of its answer type, who answers it, **Must be answered** or **Optional**, and then whichever apply: **Managers only**, **Counts towards the score**, **Manager's answer only**, **Rated by the manager**, **Rated by both**, a comments tag, the departments it is asked of, the competency it asks, and **Overall rating of the section**. Beside it are two arrows (**Move up** and **Move down**, past the neighbour on this screen only), **Edit** and a bin. A competency question and a section's own overall rating are listed without buttons: they are changed on the **Questions** tab (step 6).
3. A question that counts can carry a split of its own across the tiers of appraiser. A line under it says _Appraiser tiers: Not split_, or the section's split, or its own, with **Change** while the period is a draft (step 3b has the section's split). Nothing is drawn for a question that does not count.
4. **Add a question** opens the form below. **Add question** saves it, and so does Enter in the wording box. **Edit** opens the same form, filled in, ending in **Save question**.
5. **Continue** goes to the next section. **Use the defaults and finish** leaves the rest as they are. **Review and finish** lists each screen with its number of questions, and **Finish** lands on the period's page.

The form, in the order the fields appear:

| Field                                     | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Section**                               | Where the question is filed. It starts on this screen's section; choose another and the question is filed there and the wizard follows it. Drawn only where the company has sections. **None, a general question** files it under no section: it is asked and read and never scored.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Subsection**                            | Only while **Use subsections** is on and the section has some: **None, directly under the section**, or one of them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Start from a ready-made question**      | **Challenges** or **Recommendations**. Each puts its wording in the question box and sets the answer type to **Written answer**. It saves nothing. Drawn only on a new question, and only while the box is empty or still holds one of the two.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Question**                              | The wording, 5 to 300 characters (_"Write the question out."_ and _"Keep the question short enough to read on a phone."_). A count appears from 250. The cursor starts here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Answer type**                           | **A rating from 1 to 5**, **Yes or no**, **Pick from a list**, **Written answer** or **A file as evidence**. Only on a new question: a saved question keeps its type. Choosing the file says beside it _"They attach one PDF, image or Office document, up to 10 MB. Colleagues are never asked for a file, because their feedback is anonymous."_ It is asked of the employee, the manager or both, never of colleagues, and it never counts towards the score. A person answers it with **Choose a file**; the name and size show, **Remove** takes it back until it is saved, and once saved it can be replaced with **Choose a different file** but not taken off. The employee, their manager, an appraiser and HR can read it with **Open**. |
| **Counts towards the score**              | Makes the answer a figure for its section. A switch, on to start with, for a rating, a yes or no or a pick filed under a section. Shut for a **Written answer**, with the server's reason beside it (_"A question answered in words or with a file cannot count towards the score, because those answers have no score."_) and a line from the form saying to choose another answer type to make it count. Not drawn for a general question. For a question asked of both it is a choice of three: **Both**, **Manager only** or **Not at all**. For a written answer asked of the manager, **Rated by** replaces it.                                                                                                                              |
| **Choices**                               | For **Pick from a list**: two to start, **Add a choice** up to ten (_"Ten is the most a question can have."_). Once the question counts, each choice also has a box for its score, 0 to 100 with up to two decimals, and the box says _"Each choice is worth a score from 0% to 100%. People answering see the choices and never the scores."_ A repeated name is refused: _"Two choices have the same name. Give each choice its own name."_                                                                                                                                                                                                                                                                                                      |
| **Who answers**                           | **The employee**, **The manager** or **Both**, limited to what the section and subsection allow: under a section asked of the manager only, only **The manager** is open. A new question starts on **Both** where that is open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Use different wording for the manager** | A switch under **Who answers**, drawn only where the manager and the employee both answer. On, a second box, **Wording for the manager**, appears and **Question** is renamed **Wording for the employee**. The second wording has the first's limits (_"Write the manager's wording out."_ and _"Keep the manager's wording short enough to read on a phone."_). A saved wording shows under the question as _For the manager: ..._                                                                                                                                                                                                                                                                                                               |
| **Rated by**                              | For a **Written answer** asked of the manager and filed under a section: **Nobody** (to start with: the words are read and never scored), **The manager**, or **Both** (which needs **Both** under **Who answers**). Choosing one says _"The words are never scored: the rating is. An answer with no rating is left out, never counted as nought."_ and puts a rating under the words on each form that rates it.                                                                                                                                                                                                                                                                                                                                 |
| **Departments**                           | A button reading **All departments** or the names, opening a small window with a box for each department. A question can narrow its section's departments and never widen them. Drawn only where the server has department scope.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Managers only**                         | Ticked and fixed where the section or subsection is managers only (_"Its section is for managers only, so this one is too."_). Otherwise your choice: only people who lead others are asked it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Must be answered**                      | Ticked to start. A required question has to be answered before the form can be sent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Comments on this question**             | **Follow the period** (to start with), **Allow comments** or **No comments**. Drawn for a rating, a yes or no or a pick, and only where the server says what the period's setting is. Step 7b says what it means.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

> 💡 A new question starts on the answer type of the last one you added, on this screen and on the next (a file is the exception: it is asked for once, and the next question does not start as one). The very first starts on **Written answer**, which cannot count, so its **Counts towards the score** switch is shut until you change the type.

> 💡 **Challenges** puts _"What challenges came up in this period, and how were they handled?"_ in the box and **Recommendations** puts _"What would you recommend for the next period?"_ Edit the words before you add the question if you like. What is saved is an ordinary written question: it can be edited, moved and removed, and it is read by people and never counts.

> ⚠️ A section with a weight and nothing counting towards it says so above its questions, once it has at least one, but only to somebody who may change company settings. The sentence is the server's (_"... and nothing counts towards it, so it is left out of the score and the other sections share its weight."_) and the page adds how to bring it back: _"Switch on Counts towards the score for one of its questions to bring it back."_ It never stops anything.

> 🛑 Once the period has started this page is read only: opening it sends you to the **Questions** tab instead (step 6). While **Use subsections** is off, competency questions are not listed here at all. Nothing is deleted.

#### 4c. Set the period up on its own page

A period has one page. A draft's is where you get it ready: a short list of what is still to do, its dates, its message to staff and its reminder. It is also where you rename it or delete it.

|                |                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`: click the period's card on `/performance` (tabs **Open** and **History**)                                 |
| **Who**        | HR / Owner. The page opens for people who hold **Edit people**; changing anything needs **Change company settings**                    |
| **Click**      | The ring beside **Start period** (**Get ready**), then the **Settings** tab                                                            |
| **You'll see** | The period's name with its dates, the **Get ready** ring, and two tabs, **Questions** and **Settings**. A draft opens on **Questions** |

The walk:

1. The title is the period's name. A pencil beside it, **Rename this period**, is there until the period is published. Under the title: the dates ("1 Oct – 31 Dec 2026"), **Due** and the date, and "2 departments" where the period is scoped.
2. The buttons: **Advanced settings** (step 4d), **Results** (step 32e, once the period has started), the **Get ready** ring, **Start period** (step 16), and a menu, **More for this period**. The menu holds **Who appraises whom** (step 8b), **End early** (while the period is at self-review or manager review, step 31b), **Archive period** (a draft or a published period, step 31c), **Delete period** (a draft only) and, once the period has started, **Talent map**, **Report** and **Fairness check** (the last only for somebody who may see it).
3. Press the ring, which reads like "2 of 4". A window titled **Get ready** lists four rows, the next one highlighted, each with what it is set to and a button:

| Row                          | Counts as done when                                                                                                                                                              | Button                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Objectives**               | the company has at least one objective. It is a needed row only while objectives carry weight in the score; at 0% it reads _"Optional. Add them if you want them in the score."_ | **Set company objectives**, then **Ask everyone to set objectives** (step 9) |
| **Who appraises whom**       | unless the period covers nobody: the line starts with how many people get a form, and a period that covers nobody is not ready                                                   | **Review** (step 8b), or **Open settings** when nobody is covered            |
| **Questions**                | the period has at least one question                                                                                                                                             | **Add questions** (step 4b)                                                  |
| **How the score is made up** | the server says Start would not refuse it                                                                                                                                        | **Review**, which opens **Advanced settings** (step 4d)                      |

4. **Start period** stays shut while a needed row is not done. Hover it and it says _"Finish the steps first"_.
5. The **Settings** tab holds, top to bottom, a card for each of these. **Dates**: **Period starts**, **Period ends**, **Answers due**, **Answers due at (company time)** (off without a due date; an emptied box puts it back to 11:59 pm; clearing the date clears it), **Save dates**, and under them **Covers people in**. **Message to staff**: **Message**, **Link to the company's guide (optional)** and **Save message**. **Reminder**: **Remind them** (**Not at all**, or 1, 2, 3, 5, 7 or 14 days before the due date). **How the score is made up** (step 4d). **Who appraises whom**, only where the period uses tiers (step 8b). Then the boxes of steps 7, 7b and 8.
6. Rename: the pencil opens **Rename this period** with one box, **Period name**, and **Save name**, which stays shut until the name differs. Enter saves too. A name is 3 to 80 characters (_"Use at least 3 characters."_ and _"Keep it to 80 characters."_). A name another period has comes back as the server's sentence under the box. The toast reads **Renamed to** and the new name.
7. Delete: **More for this period**, **Delete period**, then the question **Delete this period?** and **Delete it**. A draft can be put away instead, without deleting it, with **Archive period** (step 31c).

> 💡 The **Message to staff** card says where it is read: _"Shown above the first question of each person's own self-review. It is not shown on a manager's form or on feedback about a colleague."_ It is not on everybody's form, whatever step 4 first suggested.

> ⚠️ The **Reminder** card is sent once, to everybody who still owes a review. It counts back from the due date, so without one the box is shut and says _"A reminder counts back from the answers-due date, and this period has none. Set it under Dates first."_ Dates, message and reminder stay editable while the period runs; only a published period locks them.

> ⚠️ **Dates** takes both dates or neither: _"A period needs a start and an end. Set both, or clear both."_ and _"The period would end before it starts."_ A period with no dates cannot offer the finished work a person may pin beside an answer (step 17).

> 🛑 **Delete it** cannot be undone, and it removes the questions too (_"... yet. Deleting it removes its questions too, and this cannot be undone."_). A period that has started can be renamed but never deleted, because it is a record of what people were asked: the server's refusal ends _"... It cannot be deleted."_

#### 4d. Change how the score is made up, for this one period

A period follows the company's scoring settings (step 3) until you change something for it. **Advanced settings** is where you change them for this period only, and where you read how its score will be made.

|                |                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`: **Advanced settings** at the top of the page, or the button of the same name on the **How the score is made up** card of the **Settings** tab   |
| **Who**        | Anybody who can open the page can open it. It is read only unless you may change company settings and the period is a draft                                                  |
| **Click**      | **Advanced settings**, the **Settings** tab, type over a weight or choose from a picker, then **Save**. **Discard changes** puts everything back                             |
| **You'll see** | One row for every setting the server says a period can change, each headed in the server's words. **Company setting** until it is changed, **Changed for this period** after |

The walk:

1. The window is titled **Advanced settings**, with the period's name under it and two tabs, **Settings** and **How it works**. One line sits above the rows: _"Until this period starts, a change to the company setting reaches every row that has not been changed here."_
2. The rows, in the server's order. **Weight subsections**: a switch, **Each subsection has its own weight** (greyed, with _"Use subsections is off for the company, so there is nothing to weight."_ while that switch is off). **The weights of Results, Manager appraisal and Self appraisal**: one box each. **How Results is split between objectives and tasks done**: **Objectives** and **Tasks done**. **What Manager appraisal is worked out from**, and the same for Self appraisal: a picker, **Its questions** or **Its overall rating**. **The weights of the sections under Manager appraisal**, and under Self appraisal.
3. A closed group, **Inside each section**, opens by itself when something in it is changed or the server has something to say about it. It holds what each section and each subsection is worked out from (a section's own is shown as text and is changed in Settings, step 3b), and **The weights inside** each section under each appraisal, with **Split evenly** and an **Other questions** row.
4. Type over a box, or choose from a picker. The row adds **Not saved yet**. A set of weights is one setting, so it is sent whole: change one of the three appraisal weights and all three go, and the row reads **Changed for this period** as one. A row you have not touched is not sent, so it keeps following the company.
5. **Save** sends what changed (toast **Saved for this period**). On a row that has been changed, **Use the company setting** puts that setting back at once (toast **Using the company setting**, with the setting's name).
6. Two more closed groups sit below the rows. **Set for the whole company** says who is asked, managers only and use subsections are company-wide, with the server's sentence _"Who is asked, Managers only and Use subsections are set for the whole company in Settings, under Appraisal scoring. A period follows them."_ **What counts towards the score** is the server's account of this period's settings, with its own warnings.
7. **Close** asks first if something is unsaved: _"Close without saving?"_ with **Close without saving** and **Keep editing**.
8. The **How it works** tab is the server's account of how this period's score is made, word for word: a summary, what the period changed from the company, each appraisal with what it is worked out from, each section and subsection with who is asked and what counts, and **What holds everywhere**. The company's own account is the first block of **How appraisals work** (`/performance/how-it-works`).

> 💡 The server's own sentence for each rule is drawn as it came, in plain red words beside the row it is about. One about no row, and what pressing **Start period** would say, sit beside **Save**.

> ⚠️ **Save** stays shut while nothing has changed (_"Nothing has changed yet."_), while a box is not a number (_"Fix the boxes marked above first."_) and until the server's check of what you typed says it can be saved (_"Checking the settings…"_ while it waits). A warning, such as an appraisal with a weight and nothing counting towards it, does not shut **Save**. A blocker does.

> 🛑 Once the period has started this window opens read only, with the server's reason: _"... has started, so the settings it scores on are fixed. They were copied onto the period when it started."_ A period that started before the new structure existed has nothing to show, and the window says so under **Nothing to show for this period**. Somebody who may not change settings sees the same rows with _"Only people who manage settings can change a period's settings."_

#### 5. Optional: let the assistant draft it instead

Describe the period in a paragraph and the assistant drafts company objectives and review questions for you to edit. It is an alternative to steps 4 and 4b, and it exists only where an assistant is connected.

|                |                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/new`, or the link **Draft it from a description** on the first screen of step 4                   |
| **Who**        | HR / Owner (anybody else sees _"Not yours to run"_)                                                                     |
| **Click**      | **Draft it from a description**, fill in the first page, **Draft it**                                                   |
| **You'll see** | Four pages, **Step 1 of 4** to **Step 4 of 4**: describe it, edit the objectives, edit the questions, review and create |

The walk:

1. **Describe the period**: **Period name** (required), **Answers due** (optional: _"Optional. It is what the reminders count back from."_), **Answers due at (company time)** (11:59 pm unless changed, off without a date) and **What the period is about** (required, at least 20 characters, in your own words: _"Your own words. The assistant reads this as background, not as instructions."_). A company whose scoring has not been saved in Settings (step 3) also sees the older weights card here. **Draft it** stays shut until the name and 20 characters are there; **Cancel** leaves. A progress panel shows while it works.
2. **The company goals**: _"Edit anything. Delete what you would not have written. Each target needs a figure from you. A target without a figure is not created."_ Each objective has a title, **What delivering it looks like** and its targets, each with a **Figure** box. **What this was drafted from** lists the facts the draft was built on. **Back**, **Next: the questions**.
3. **What the form asks**: _"Everybody answers these about their own work, and their manager answers the same ones about it. More can be added on the period itself."_ Each question is a box you can edit or delete. **Back**, **Next: review it**.
4. **Review it** counts the **Period**, **Answers due** (with its time), **Company goals**, **Targets with a figure** and **Questions**. The button reads **Create** and the period's name.

Nothing is written until that last button. Then the period is created, then each company objective, then each target that has a figure, then each question, and you land on the period's page (step 4c) with the toast _"Nobody has been asked anything yet: starting it is the next screen."_

> 💡 You type every figure yourself. The assistant leaves each target's **Figure** box empty, a target left empty is not created, and the review page counts them under _"Some targets have no figure"_.

> ⚠️ With no assistant connected the page says _"No assistant is connected, so the period is set up by hand."_ and opens the wizard of step 4 at once. **Assistant** under Settings (`/settings/ai`) says **On** or **Off**. The key is set on the server, so there is no field for it on that page.

> ⚠️ The drafted period carries its name, its due date and nothing else. It has no start and end dates (set them on the **Settings** tab, step 4c). Each question is created as a rating on the company scale, asked of everyone on the form and filed under no section, because the draft carries only the wording. A saved question's answer type cannot be changed in **Add questions**, so to make one a written answer, remove it and add it again (step 4b).

> 🛑 If the last page fails part way, what was created stays, and the toast says _"The period was created, but not everything on it was"_. You are sent to the period rather than left on a page whose button would make a second one.

#### 6. Change what a period asks

The period's **Questions** tab shows the form as people will see it. On a draft it is where you choose which competencies and overall ratings the form asks. Once the period has started it is the way to a short list for changing or removing a question nobody has answered yet.

|                |                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Questions** tab                                                                                |
| **Who**        | HR / Owner. The tab is drawn only for somebody who may change company settings, and for a started period only if it has questions |
| **Click**      | The pencil **Edit the questions**. On a draft, a choice in **Competencies** or **Overall ratings**, then **Save**                 |
| **You'll see** | Up to three cards: the questions written for this period, **Competencies** and **Overall ratings**                                |

The walk:

1. The first card lists the period's own questions: the wording, a line _For the manager: ..._ where there is a second wording, and on the right who is asked (**Employee**, **Manager**, **Employee and manager**, **Colleagues** or **Everyone**). With none, a draft shows **No questions yet** and **Add questions**. On a draft the pencil opens **Add questions** (step 4b). Once the period has started it opens the **Questions** window, below.
2. **Competencies**, on a draft and only while **Use subsections** is on: every active competency of the company under its section's name, each with a picker, **Off**, **Employee**, **Manager** or **Both**, and **Save** once you have chosen. The toast reads _X added to the form_, _X taken off the form_ or _X updated_ with the competency's name. A pick-from-a-list competency with fewer than two choices is left out of the list unless it is already asked, where only **Off** is open.
3. **Overall ratings**: a section that is worked out from its overall rating (step 3b) is asked here, never by itself, with the same four choices and **Save**. A section for managers only does not offer **Employee**. The card is drawn only when some section is worked out that way or is already asked.
4. Once the period has started both cards read as plain text.

The **Questions** window, for a period that has started:

1. It is titled **Questions** and closes with **Done**. Each row has a grip to drag it (this reorders the form until the period is published), the wording, a grey line (who is asked, then **Counts towards the score**, **Manager's answer only** or **Rated by the manager** where they apply), a pencil and a bin. You cannot add a question here.
2. The pencil opens the form in the row's place: **Question**, **How they answer** (**In their own words**, **A rating on the company scale**, **Yes or no**, **Pick from a list** or **A file, a report, a dashboard, a screenshot**), **Who is asked** (**Everyone on the form** or **Only certain people**, then **Their manager** and the others), a second wording where it applies, **It must be answered before the form can be sent**, **Comments on this question**, **Save** and **Cancel**. A file question cannot be asked of everyone or of colleagues, because peer feedback is anonymous: _"Say who is asked for a file. Left as everyone it would include ..."_
3. The bin turns into a red **Remove** in the same place, and one more press removes the question for good. Escape, a press elsewhere or tabbing away puts the bin back. A press in the first half second is ignored, so a double tap cannot remove one.
4. **Done**, the X and Escape with something unsaved ask _"You changed this question and have not saved it."_ with **Keep editing**, **Discard** and **Save and close**.

> 💡 A new period starts out asking the company's competencies of **Both**, so **Off** here takes one off this period only. It does not touch the company's competencies (steps 3b and 6b).

> ⚠️ Until somebody has answered a question you can change or remove it. After that the server says that its wording and its choices are fixed, and that _"... You can still change whether it is required and who is asked."_ For removal it says that some answers _"... already reference this question. Leave it, or mark it not required."_ Each sentence shows under the row it is about. Which questions count, whose answer counts and who rates are shut: _"This period has started, so which questions count towards the score, and what each choice is worth, can no longer change."_

> ⚠️ While **Use subsections** is off the **Competencies** card is not drawn on a draft and competency questions are not listed. Nothing is deleted, and a period that has started keeps what it started with.

> 🛑 Once the period is published the tab is read only: the pencil is gone.

#### 6b. Optional: start a new version of a competency whose answer type is locked

How a competency is answered (a level, a yes or no, a pick, or words) belongs to the company and is the same in every period. The first rating recorded on it, in any period, locks that. A new version is the way through: the old competency keeps its ratings and the new one starts empty.

|                |                                                                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | Settings, **Appraisal scoring**, **Sections** (`/settings/performance?tab=sections`, while **Use subsections** is on), or **Edit competencies** on Competency ratings (`/performance/skills`) |
| **Who**        | HR / Owner                                                                                                                                                                                    |
| **Click**      | The menu on the competency's row, **How it is answered**, **Start a new version**, choose how, **Start new version**                                                                          |
| **You'll see** | A toast, **Started a new version of** and the name, and the old row gone from the list                                                                                                        |

The walk:

1. Each competency's row begins with a grey word for how it is answered (**Rated**, **Yes or no**, **Pick one** or **Written**), then its name, and a badge such as "12 ratings" once it has any. The menu on the row is **More actions for** and the name; choose **How it is answered**.
2. A window titled with the competency's name shows **How it is answered**: **A level on a scale, 1 to 5**, **Yes or no**, **Pick one from a list** or **In their own words**. Once any rating exists the picker is greyed. The reason is behind the information icon beside the label: _"Fixed: ... recorded on this subsection, in any period, and how it is answered applies to every period."_ So a competency rated yes or no in a finished period cannot be a level in the next one.
3. **Start a new version** sits beside the picker, for somebody who may change settings, on a competency that has ratings. It opens **Start a new version of** the name, with **How the new version is answered** (the other three ways, nothing chosen for you), **Cancel** and **Start new version**, which stays shut until a way is chosen.
4. The icon beside the label says what will happen: the old competency keeps its ratings and every score made from them, is marked retired and leaves the list; _"The new version has the same name and section and starts with no ratings. It is the one used from now on."_ Periods that have not started use the new version, and _"Published periods keep the old one, so their forms read as they did."_ A pick-one version waits for its choices before a period asks it again. **In their own words** adds that a written answer is read by people and never counts.
5. When the server has more to say (which draft periods moved, which job roles no longer expect it) the toast carries its sentences. Otherwise it says the old one keeps its ratings.

> ⚠️ A running period that asks the competency on its form blocks it. The server names the period, the window stays open with your choice still made, and nothing changes.

> 🛑 Nothing is deleted. The retired competency leaves the lists, but its ratings, and every score made from them, stay as they were.

#### 7. Optional: let managers add their own questions

A line manager can add a question of their own to the form while the period is still a draft. HR / Owner decides, period by period, whether managers may.

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | HR / Owner: `/performance/periods/{id}`, the **Settings** tab. Manager: `/performance`, the **This period** tab                           |
| **Who**        | HR / Owner switches it on. A line manager, somebody with people reporting to them, adds the question                                      |
| **Click**      | HR / Owner: **Let managers add their own questions, scoped to their team**. Manager: **Add your own question**, then **Add the question** |
| **You'll see** | The toast **Question added**, with _"Asked only of your own team."_                                                                       |

The walk:

1. HR / Owner opens the **Settings** tab of a draft. The second card under the weights holds up to three boxes, and the first is **Let managers add their own questions, scoped to their team**. Tick it. It saves the moment you tick it, and a refusal shows the toast **That did not save** with the server's sentence. The wizard asks the same thing on its fifth screen (step 4). The box is not drawn once the period has started.
2. A manager opens `/performance`. On the **This period** tab the card of the period shows a button, **Add your own question**. It is there only while the box is ticked, the period is a draft, and that draft is the period the page is about: the running one, or the newest when none is running.
3. The window is titled **Add your own question** and says _"On top of the standard questions, and asked only of your own team."_ It holds **The question**, **How it is answered** (**A rating on the company scale**, **In their own words**, **Yes or no** or **A file, a report, a dashboard, a screenshot**) and **Who answers it** (**Their manager (you)** or **The employee**). The wording has the limits of step 4b: 5 to 300 characters, with a count from 250.
4. **Add the question** saves it. The window empties and closes, and the toast reads **Question added**.
5. HR / Owner finds it with the period's other questions, under **General questions** in **Add questions** (step 4b), where it can be reworded, moved or removed like any other.

> 💡 The same card holds **Managers say how far each person could go**, ticked to start with and saved at once like the other boxes. Ticked, a manager's form ends by asking it, with the answers **Ready for a bigger role**, **Could grow in this role** and **Happy where they are**, and the first needs a reason of at least 10 characters. The answers fill the Talent map (steps 21 and 27). Unticked, the form does not ask.

> ⚠️ _"Asked only of your own team"_ is not what the server does. It records the department on the manager's employee record and does not use it to narrow who is asked, so the question is on every form of the audience chosen: **Their manager (you)** puts it on every manager's form in the period, and **The employee** on every employee's self-review. A manager with no department on their record is refused: _"You have no department to scope a question to."_

> ⚠️ A manager's question never counts towards the score, because it has no section. Copying questions from an earlier period (step 4) turns it into an ordinary company question in the new period, with no department recorded on it.

> 🛑 Once the period has started a manager cannot add one: the server refuses, because it would leave the reviews already sent incomplete. If HR never ticked the box, the refusal says _"... is not open to manager-added questions. Ask HR to turn that on."_

#### 7b. Optional: allow comments with answers

A comment is a short note beside an answer. It is read by people and never counts towards the score. A period decides whether answers can carry one, and a single question can differ.

|                |                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Settings** tab, and the field **Comments on this question** in **Add questions** (step 4b) |
| **Who**        | HR / Owner sets it. Employees and managers write the comments (steps 17 and 21)                                               |
| **Click**      | Tick **Allow commenting with answers**. On a question, choose **Follow the period**, **Allow comments** or **No comments**    |
| **You'll see** | Under an answer, a link **Add a comment**, which opens a box labelled **Comment**                                             |

The walk:

1. The period's setting is off for every period until somebody turns it on. Choose it on the wizard's question **Allow commenting with answers?** (step 4), or tick **Allow commenting with answers** in the second card of a draft's **Settings** tab, which says _"A comment is read by people and never counts towards the score."_ The box saves at once. It is drawn only where the server has the setting.
2. A question has its own say. **Comments on this question** has three choices, **Follow the period** (to start with), **Allow comments** and **No comments**, and the question's own choice wins over the period's. The field is drawn for a rating, a yes or no or a pick, never for a written answer or a file, and only where the server says what the period's setting is. Its help icon says whether following the period means comments are on or off right now.
3. The list of questions marks only a question that differs from its period: **Comments on** or **No comments**.
4. A person or a manager writes a comment under an answer: the link **Add a comment** opens a box labelled **Comment**. It takes up to 1,000 characters. A count shows from 900, and past the limit the page says _"Keep it to 1000 characters."_ and holds you back until it is shorter. _"Saved once you answer the question."_ shows until the question has an answer.
5. Whoever may read an answer reads the comment on it (steps 21 and 28).

> 💡 Only the person and their manager comment. Colleague feedback never takes one: _"Colleague feedback is anonymous, so an answer to it cannot carry a comment."_ A written answer and a file never take one either: _"... is answered in words already, so it takes no comment."_

> ⚠️ Both settings are fixed when the period starts. The box on the **Settings** tab reads as a shut switch with _"Fixed when the period started."_, a question's field is shut with the same line, and the server refuses a change: _"... has started, so whether answers can carry a comment is fixed. People have already answered under the rule it started with."_ Copying questions from an earlier period (step 4) carries each question's own choice, but not the period's setting.

> 💡 A comment can name a colleague, so it is kept out of the audit trail, the notifications and the logs. Only the fact that a setting changed is recorded.

#### 8. Optional: whether the Owner and the HR manager are appraised

A period leaves two people out as subjects of an appraisal unless you say otherwise: the Owner and the HR manager. Each can be put in, one at a time, for one period.

|                |                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Settings** tab of a draft, the card **Who is appraised**       |
| **Who**        | HR / Owner                                                                                        |
| **Click**      | Tick **Appraise the Owner in this period** or **Appraise the HR manager in this period**          |
| **You'll see** | The box ticked, saved at once. At Start (step 16) each person ticked is given a form of their own |

The walk:

1. On a draft's **Settings** tab, the first of the two cards under the weights is headed **Who is appraised**. The information icon beside the heading says _"Off for both by default. Whoever is left out still appraises their own team. They just do not get a form of their own, so they are not left with no score."_
2. The card has two boxes, **Appraise the Owner in this period** and **Appraise the HR manager in this period**. Each saves the moment you tick it, and a refusal shows the toast **That did not save** with the server's sentence. They are separate decisions: a period can appraise its HR manager and not its Owner, or the other way round. The Start dialog offers the same two boxes (step 4, under who the period is for).
3. Nothing about who writes reviews changes. A person left out still writes the reviews of their own team and signs them off. What they lose is a form about themselves.
4. The card is drawn only while the period is a draft. Start (step 16) writes a form for everybody the period covers, so the two boxes decide whether these two people get one.
5. Where the server supports limiting a period to a group, the same card has three more settings (step 8a).

#### 8a. Limit a period to a group: managers, job roles, teams

| What           | Detail                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Settings** tab of a draft, the card **Who is appraised**. Or the Start wizard, step 3  |
| **Who**        | HR / Owner                                                                                                                |
| **Click**      | Tick **Appraise only the people who lead others**, or open **Only these job roles** or **Only these teams** and tick some |
| **You'll see** | The box ticked, or the list's header reading **2 chosen**, saved at once. At Start only the group is given a form         |

The walk:

1. Under the two boxes for the Owner and the HR manager sit **Appraise only the people who lead others**, then two closed lists, **Only these job roles** and **Only these teams**, and one line: _"Each choice narrows the others: a person has to match every one that is set. Within a list, matching any one is enough."_ Under the first box a line says what a manager is: _"A manager is anybody somebody reports to, who leads a team, or who heads a department. Everybody else gets no form in this period."_
2. A list's header shows **Any job role** or **Any team** while nothing is chosen, and **2 chosen** (any number) once something is. Each tick saves the moment you make it, sending the whole list, and a refusal shows the toast **That did not save** with the server's sentence. The list stays open after a tick, so a second role or team can be ticked at once; closing it is your act, and the two lists are kept apart.
3. A job role or team you chose that has since been archived is listed as **A job role that is not listed** (or **A team that is not listed**), ticked, so you can take it off. The period never reads as covering fewer people than it holds.
4. The three choices are drawn only while the period is a draft, and only where the server sends them. Once the period has started they cannot change, because forms were written for the people it covered. The **Settings** tab then holds a card, **Who is appraised**, in place of the switches: **People in** (the departments, or _"The whole company"_), **Limited to** (the group, in words, for example _"Only people who lead others, team Platform"_; absent where the server sends no group), **The Owner** and **The HR manager** (_Appraised_ or _Left out_), and the line _"Who a period appraises was fixed when it started, because forms were written for the people it covered. Start another period to appraise a different group."_

> 💡 Combine them: managers in one team, or one job role inside one department. They cannot be a union (HR _and_ managers in one period). Run two periods.

> ⚠️ A person who already has a form in the period stays in it, whatever the group says, so nobody is dropped from a review they are halfway through.

> 🛑 If nobody matches the group, Start refuses and names what is doing it, for example _"Nobody matches who this period is for (only people who lead others, one job role). Widen it, or add the people it names first."_ After Start, a change to the group is refused: _"Who this period appraises was fixed when it started..."_

> 💡 Who is the Owner and who is the HR manager is read from the two built-in roles of those names, **Owner** and **HR manager**, on a person's sign-in. Job titles do not count.

> ⚠️ The exclusion applies only to somebody who has no form in the period. A role given after Start does not hide a person who is already halfway through a review.

> 🛑 If nobody is left to appraise, Start refuses. With both boxes ticked it says _"There is nobody to review. Add people to the company first."_ Otherwise it names the person or people the period leaves out, and says to change that for this period or to add somebody else first.

#### 8b. Optional: choose who appraises whom, for everybody or for one period

By default nothing is needed: when you start a period (step 16) each person is given their recorded manager as their only appraiser. This page is where you change that for everybody in a team, a job role or a department (a rule), for one person in every period (their own setting), or for one person in one period, and where you read how each tier of appraiser is filled.

|                |                                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/appraisers`. For one period: **Who appraises whom** in its **More for this period** menu, or **Review** in its **Get ready** list (`/performance/appraisers?period={id}`) |
| **Who**        | Somebody who holds **Edit people** reads it. Changing an appraiser needs **Change company settings**                                                                                    |
| **Click**      | Open a department, choose the period, then pick a person in the **Appraiser** column of their row                                                                                       |
| **You'll see** | A table of people and their appraisers. A pick saves at once, and a toast names the new appraiser                                                                                       |

The walk:

1. The sidebar row **Who appraises whom** is drawn while **More than one appraiser per person** is on (Settings, **Turn on more features**, the tab **More detail**) and only for somebody who holds **Edit people**. Until the company has a first period the row is greyed, with the hover hint _"Opens once your first appraisal starts."_ The period's own menu and **Get ready** list reach the same page at any time.
2. Without that switch the page says **One appraiser per person, today**: _"This company has not turned on more than one appraiser per person, so there is nothing to map or weight."_ Somebody who may change settings gets the button **Turn on more than one appraiser**. A company that splits a section's score across tiers (steps 3b and 4b) gets the tiers table instead (item 8).
3. Opened from the sidebar, the page shows **Rules for groups** (item 9) and, under it, a card for each department with its number of people. Open one (**All departments** brings you back). Its **Appraisal period** list starts on **All appraisal periods**, and you see a block for each appraiser, with the columns **Person** and **Appraises as**, where the answer is **Line manager**, **Head of department**, **HR**, **Set for them** (the person's own setting) or _Rule for the Platform team_. A person with several appraisers reads, for example, _Line manager and 1 more_. It is what a period starting now would give each person, read from the server. While it is on its way nothing is drawn, and if it fails the page says so with **Try again**: it never shows a guess in its place. A small mark after a name carries what is wrong, in the server's words, for example two rules that name different appraisers. A server that has no such read shows the older view, worked out from the staff list.
4. Choose one period in the **Appraisal period** list: the period's name, a comma and its stage. Opened from a period's own page, the cards are that period's people and the list starts on it. A period that has not started shows a list in the **Appraiser** column and, under it, **From the reporting line** where the default is the person's manager or the head of their department.
5. Pick a person in that list. It saves at once, with no confirmation, as the only appraiser at 100%. The toast reads like _Adaeze Okonkwo now appraises Chidi Nwosu_, with _"In Q4 2026 appraisal, as the only appraiser. Change it any time."_ A refusal shows under the list in the server's own words. Where the company allows work in review answers, the people who shared a project with the person are listed first.
6. For several appraisers, press the small settings icon at the end of the row. The window **Who appraises Chidi Nwosu** says _"Everybody who has a say, and how much each one's overall rating weighs against the others'. The shares have to make 100%."_ It asks for the **Appraiser**, **As their** (**Line manager**, **Functional manager**, **Project lead** or **Skip-level**) and **Share %**, with **Add an appraiser**, **Split evenly** and **Remove**. **Save the mapping** stays shut until the shares make 100%. A row with several appraisers then shows their names and shares as text.
7. Once the period has started the **Rating** column appears, with what the appraisers' ratings come to. A published period is read only and lists the appraisers as recorded.
8. A period that uses tiers shows another table: a line on how it splits scores, the splits of each section, **Person** and a column for each tier in use (**Manager**, **Team lead**, **Management**). Each cell names the people and where they come from (**From the reporting line**, **From their team**, **From the department head** or **Chosen**). An empty tier reads **Nobody** with a small icon that holds the server's warning. **Only people with an empty tier** narrows the table, and **Show 50 more** extends it. **Change** opens **Tiers for** the person: each tier is **Reporting line** or **Choose people**, up to five, saved with **Save tiers**.
9. **Rules for groups** is a card above the department cards, on **All appraisal periods** only (a period has its own mapping). It says _"Who appraises everybody in a team, a job role or a department, in every period. Set once and read when a period starts. A person's own setting beats a rule, and a rule beats the reporting line."_ Each rule shows its kind (**Team**, **Job role** or **Department**), the group, its appraisers (with their shares when there are several) and _Applies to 3 of 5 people_, which is how many it is the rule for out of how many the group holds (the rest have a setting of their own, are named by the rule, or are in a conflict). A small mark says what is wrong: the group was archived, so the rule applies to nobody; an appraiser has left; or people in it are also covered by a rule that names different appraisers, so neither rule is used for them. With no rules it reads _"No rules yet. Everybody follows their own setting or the reporting line."_ Under the list, for people who can change settings, one line says that two choices about how a rule reaches people are company settings (whether a department's rule covers the departments below it, and which rule wins when a team rule and a job role rule disagree), with the link **Open Appraisers** (step 3c2). A server with no rules draws no card.
10. For somebody who holds **Change company settings** the card has **Add a rule**, and each rule has **Change** and **Remove**. **Add a rule** asks for the **Kind of group** (**Team**, **Job role** or **Department**) and the group, listing only groups in use that have no rule yet, then the appraisers as in item 6. **Add the rule** stays shut until a group is chosen (_"Choose the team this rule is for."_) and the shares make 100%. **Remove** asks first (_"Remove the rule for Platform?"_): its people follow their own setting or the reporting line from the next period that starts, and a period that is already running keeps what it has. Nobody listed and **Save the rule** also removes it.
11. The same people see a small settings icon at the end of a person's row on **All appraisal periods**, **Change who appraises Chidi Nwosu in every period**. Its window opens on what they have now, says it is kept once and read when a period starts, and has **Save for every period**. Saving nobody removes their own setting, and they follow the rule for their group or the reporting line again.

> 💡 Who a person's appraiser is, in order: their own setting; then a team or job role rule; then a department rule (their own department only, not a sub-department); then their recorded manager; then the head of their department. A rule is read when a period starts and never moves anybody in a period that is already running, and the appraiser's row says which rule wrote it, for example _Rule for the Platform team_. Nobody is appraised by their own rule (Ngozi can be on the team she appraises), and the Owner is given none, because the Owner is reviewed outside ApproveHR. Two rules at the same level that disagree about a person (a team that names Ngozi and a job role that names Dan) are not guessed between: neither is used for that person, they fall through to the next level, and the page says which two disagreed. Two that name the same people agree.

> 💡 A person nobody is set for is given, at Start, their recorded manager as **Line manager** at 100%, else the head of their own department, else nobody. A running period then keeps following the reporting line on its own, on every hourly sweep and whenever its map is opened: somebody who joins, or whose manager changes, gets the new appraiser and the form with them, unless somebody chose the appraiser or the old one has already sent. There is no button for this any more.

> ⚠️ For somebody with no manager and no head the screen and Start disagree. The page says _"1 person has no manager or department head, so HR appraises them."_ and shows **HR**, but nobody appraises them: they get no form, and right after Start the period's page counts them (_"... nobody to appraise them yet. Set a department head."_). The fix is the link the line offers, **Set a department head**. The screen also looks up the department tree for a head, and Start looks only at the person's own department.

> ⚠️ A change to a running period takes effect at once. A person added is told and gets the form, and a person taken off loses an unsent form. Somebody who has already sent a review cannot be taken off: _"... You cannot take an appraiser off after they have answered — change their weight instead."_ Once a manager's rating of the person is final in a period that counts the appraisers' overall ratings, the mapping is fixed until the final review is sent back for revision.

> ⚠️ Nobody uses these controls on their own appraisal. The server refuses, in these words: _"You cannot choose your own appraiser. Ask somebody else who can change appraisers."_; for a group you are in, _"You are one of the people this applies to, so you cannot choose your own appraiser. Ask somebody who is not in the Platform team."_; for somebody who appraises you, _"Ngozi Eze appraises you, so you cannot change who appraises them. ..."_; and for the HR manager, _"Only the Owner can change who appraises the HR manager."_ (a rule for a group that includes the HR manager needs the Owner too). A person's own setting for the Owner is refused: _"The Owner is reviewed outside ApproveHR, so nobody is set as their appraiser here."_ These apply to a period's own write as well.

> 🛑 A published period is read only. Reading the page needs **Edit people** and saving needs **Change company settings**, so somebody with only the first sees the lists and the server refuses their pick.

### Phase C — before you start it: set the targets, and get them agreed

An objective is what somebody aims at in a period, with a target that shows how far along it is. It is written, sent and
agreed before the work it covers, so nobody can set a target after the result is known. That is the half of the module
people skip, and skipping it is what produces an appraisal nobody can defend.

Two rules explain most of what follows. The objectives part of a person's score is built from that person's own objectives
that are agreed and filed in the period; one that is not agreed is left out of the score and is never counted as nought. And
tasks in Projects count against an objective only once it is agreed. Objectives ladder: a department's sits under the
company's and a person's under their department's (**What does it support?**), but the page lists them flat, by title, and
only a person's own objective has an owner.

#### 9. Create an objective

You write an objective on a page of its own, one question to a screen. Nothing is saved until the last screen.

|                |                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/kpis`, then its own page, `/performance/kpis/new`                                                                                                                      |
| **Who**        | Employee, for themselves · Line manager, also for their reports · Department head, also for their department · HR / Owner, also for the company and any department                   |
| **Click**      | **New objective** in the page header, then **New objective** in the menu it opens; or **Add an objective under this** on an objective, which starts the new one under that objective |
| **You'll see** | A full page with a progress bar and an X (**Close**) at the top, one question, and **Back** and **Continue** underneath                                                              |

The four screens:

1. **What is the aim?** Give it an **Objective title** of at least three characters (the field says
   _"Say it the way you would to the person doing it."_). **Who is it for?** offers **The whole company**
   (_"Everyone sees it. Nobody owns it."_; it needs Edit people), **A department**
   (_"A target the whole department shares."_; a department you head, or any department with Edit people) and **One person**
   (_"Their own, scored in their appraisal."_; yourself, the people who report to you and anybody in a department you head).
   You are offered only the ones you may set; when there is only one, nothing is asked, and a person writing for themselves
   reads _"It is your own objective."_ After **A department** you choose a **Department**; after **One person**, when you
   lead people, **Whose objective** offers **Mine** or a name with a job title. **More detail** is optional.
2. **What is the target?** Under **What kind of target is this?** choose **A number to reach**
   (_"Revenue of ₦40m, 12 hires, cost down to ₦300k."_), **Done or not done**
   (_"Finished or not. A manager confirms it when it is done."_) or **Add it later**. A number asks for **What is counted**,
   **Starting value**, **Target value** and an optional **Unit**, with a tick box, **This number should go down**. Done or
   not done asks one thing, **What does done mean?**
3. **Which period does it count in?** **Due quarter** starts on the current quarter; the list runs from one quarter back to
   three ahead. **Appraisal period** files the objective against a period (see the note on periods below).
   **What does it support?** names the objective above it, or **Nothing above it**.
4. **Check it, then send it to be agreed.** Every answer is in a row (**Objective**, **Whose**, **Target**, **Due**,
   **Appraisal period**, **Supports**) with **Change** beside it. A line says who it goes to, for example
   _"Goes to HR to agree."_ Then **Send to be agreed** or **Save as a draft**. **Add another** (step 12) is a quiet link
   beneath them.

When it is sent or saved, the page says so and has one button, **Back to objectives**. Started under another objective with
the assistant switched on, the first screen also offers **Suggest objectives under this one** (step 5); **Use this** puts a
suggestion in the title and detail boxes and saves nothing.

> 💡 What you type is kept in this browser as you go, so leaving loses nothing. The next **New objective** carries on where
> you were and says _"Carried on from where you left it. Kept in this browser, not on your account."_ with **Start again**
> beside it. It does not follow you to another device, and writing the objective throws the draft away.

> 🛑 A personal objective has to be filed in an appraisal period, or it counts towards nobody's score even once it is agreed.
> While a period is still taking objectives (not started yet, or at self-review; a later or published one is not offered),
> **Appraisal period** is required on somebody's own objective, with no **Not part of an appraisal period** choice, and
> **Continue** refuses with _"Choose the appraisal period this is scored in. ..."_ A company or department objective may
> belong to no period. With no period open at all you are not stopped: a line reads
> _"No appraisal period is open, so this objective will count towards nobody's score. ..."_ The server itself still accepts
> an objective with no period; the rule is the form's.

> 💡 An objective written for somebody else arrives in their own list as a draft, and they are told in the bell:
> _"A draft objective was added for you"_. They send it to be agreed (step 14).

> ⚠️ A target is not required. With **Add it later** the objective has nothing to read, and an agreed objective with nothing
> read is left out of the score until a target is added and read (step 11) or the objective is marked done (step 9b). The
> card for **Add it later** says _"Until there is one, it is scored on a figure somebody states by hand."_, but no screen
> offers a place to state a figure.

#### 9b. Read the Objectives page, and open an objective

This is the page you land on after step 9, and the page steps 10 to 15 start from. What it shows depends on who is reading.

|                |                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`; **Performance** in the sidebar, then **Objectives**                                                              |
| **Who**        | Everybody, each seat reading it differently                                                                                           |
| **Click**      | **Objectives**, then a card to open it                                                                                                |
| **You'll see** | A card for each department (HR / Owner), or one list of cards (everybody else); a window with the objective's targets and its buttons |

| Seat                          | What the page shows                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HR / Owner                    | One large card per department: **Whole company** first, then each department by name, then **No department** when an objective sits there. Each says how many it holds. A card opens that department alone: **All departments** to go back, **New objective** (it starts on that department), **Department objectives** as cards and **Team members** as a table (**Objective**, **Owner**, **Progress**, **Agreed**, **Status**). This view has no search box or filters |
| Line manager, department head | One list of cards, by title: the company's objectives, their team's and their own (a head also sees the objectives of the departments they head). A search box and **Filters** (**Any agreement**, **Any progress**, **Any period**, **Anybody**) narrow it, and **Clear the filters** appears when nothing matches                                                                                                                                                       |
| Employee                      | The same list: the company's objectives, their own department's and their own                                                                                                                                                                                                                                                                                                                                                                                             |

When appraisals are on and you may agree anybody's objectives, two tabs at the top read **Objectives** and **To agree**
(step 15). Objectives still work with appraisals off, without the second tab.

Each card shows the title; the progress, which is the average of the targets that have been read, with **No reading yet** in
its place when none has (a count such as 1 of 3 read sits under the figure when only some have); whose it is (**Everyone**
for the company's, the department's name, or the owner's name); the agreement badge (**Draft**, **Waiting to be agreed**,
**Agreed** or **Declined**); and a progress badge (**On track**, **At risk**, **Off track** or **Done**). **On track** is
drawn only once the objective is agreed and something has been read; the others appear whenever somebody has set them. A
declined card also shows its feedback and **Edit and resend** (step 15b).

Click a card to open its window: the title; who it belongs to and its period (its due quarter when it has none); a
**Progress** bar, which is not drawn while nothing has been read; the feedback it was declined with, if any; each target;
and **Completed work**, a closed section listing finished tasks linked to the objective, drawn only when there is something
to list. At the foot sit at most two buttons, and everything else is under **More for this objective** (the three dots).
Which are offered depends on where the objective stands:

- not yet sent: **Add a period** (only when it has neither a period nor a quarter) and **Send to be agreed**;
- declined: **Edit and resend**;
- agreed: **Reopen the objective**, and **Plan work** where the assistant and Projects are on;
- any that is not done: **Mark done** (never on a declined or refused one), **Stop this objective**;
- before it is agreed: **Add a target**, **Edit**, and **Delete** where nothing blocks it;
- always: **Add an objective under this**; on a company or department objective, **Give an objective to people**; once it
  has a due quarter and a target, **Tell the people affected**.

**Mark done** asks you to confirm, says how many targets are not met, and sets progress to 100%. **Stop this objective**
asks **Why are you stopping it** and records the objective as off track, keeping it on file. **Tell the people affected**
tells the owner, and the owner of the objective above, that it exists. Steps 10 to 15 cover the rest.

> 💡 With nothing on the page it shows a drawing and the line _"The company has no objectives yet"_
> (_"Nobody in your team has an objective yet"_ for a manager, _"No objectives yet"_ for an employee), a button
> (**Set a company objective** for HR / Owner, **New objective** for the others) and, for people who may upload,
> **Upload objectives** (step 12b). The search box and filters wait until there is something to count.

> 💡 On that empty page HR / Owner, when they may change company settings, sees **Ask everyone to set theirs** as well,
> once there is a period that is not published. It puts _"Set your objectives"_ in the bell of everybody the period covers
> who has not yet sent one, once a day each, and the toast says _"Everyone has been asked"_ with how many were asked and how
> many already have objectives. It sends no email. The period's own **Get ready** list has the same request as
> **Ask everyone to set objectives** (step 16).

> ⚠️ The window does not hide what you may not use. Everybody who can open an objective sees its buttons, and the server
> refuses what is not yours with its own sentence, for example
> _"That goal is somebody else's. You can change your own and your reports'."_

#### 10. Optional: change or delete an objective before it is agreed

Fix the words of an objective, or throw it away, while nobody has agreed it.

|                |                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, then open the objective and **More for this objective**                                                                                     |
| **Who**        | Whoever may write the objective: its owner, their line manager, the head of their department, HR / Owner (a department's own objective: its head and HR / Owner) |
| **Click**      | **Edit**, or **Delete**                                                                                                                                          |
| **You'll see** | A window; **Save changes** stays off until something differs, and **Delete** asks first                                                                          |

1. **Edit** opens a window titled "Edit this objective" with the objective's title under it. It has **Objective title**,
   **Period** and **Description** (optional). **Period** stands in for both the quarter and the appraisal period: choosing
   one also dates an objective that has no quarter to the quarter the period starts in, and one that already has a quarter
   keeps it. With no appraisal period to choose, the field is **Due quarter** instead.
2. On somebody's own objective **Period** is required, with no **None** choice, so editing an old one that was never filed
   asks for it (_"Choose a period."_). A title under three characters says _"Give it a title of at least three characters."_
3. **Save changes** stays off until something differs, and only what changed is sent. The toast says **Changes saved**.
4. **Delete** asks in a window titled "Delete this objective?" and says what goes with it: its targets, and that it cannot
   be undone. **Cancel** keeps it; the red button deletes it.

> ⚠️ **Edit** and **Add a target** go once an objective is agreed, and **Reopen the objective** takes their place (step 15).
> **Delete** is not offered either, and nothing explains why: an agreed objective is the record of an agreement, so the way
> out is **Stop this objective**. The same goes for one that is done, one that was refused, and one that other objectives
> sit under (move or delete those first).

> ⚠️ **Edit** does not change a target, or who the objective is for. A target can be changed only on the New objective
> pages, which **Edit and resend** opens for an objective that was declined (step 15b); there is no control to remove one.
> Handing an objective to somebody else is a separate act (step 13).

> 💡 An objective with neither a period nor a due quarter cannot be sent, so its window offers **Add a period** (it opens
> **Edit**) where **Send to be agreed** would be.

#### 11. Put a target on it

A target is what makes progress count itself. Without one there is nothing to read, and an agreed objective with nothing
read is left out of the score. It is added in two steps: what kind of target it is, then what that kind needs.

|                |                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, then open the objective                                                                |
| **Who**        | Whoever may write the objective, as in step 10                                                              |
| **Click**      | **Add a target**, choose a kind, **Next**, fill it in, **Add target**                                       |
| **You'll see** | A toast naming the target and the objective; the target appears in the window, with nothing read against it |

1. In the window press **Add a target** (a button, or under **More for this objective**). It is not offered once the
   objective is agreed.
2. **What kind of target is this?** offers **A number to reach** (already chosen) and **Done or not done**, with **Cancel**
   and **Next**.
3. A number asks for **What**, **From**, **To** and an optional **Unit**. The direction is read from the figures: a **To**
   below **From** is a target that counts down (cost, days to hire, complaints), and progress is how far it has fallen.
4. Done or not done asks one thing, **What does done mean?** **Back** returns to the question and **Add target** saves.
5. A new number target has no reading. Open the objective, type the first figure in the box under the target's name and
   press **Save** (whoever may write the objective can record it: the owner, their manager, HR / Owner); a second box (_What
   moved it (optional)_) takes a note. After that the target shows its percentage like any other.

> 💡 An unread target is not 0%. The card says **No reading yet** where the percentage would be, and the window draws no bar.
> Nothing is counted: an agreed objective none of whose targets has been read is left out of the objectives part of the
> score and the other parts share its weight. Where the score lists its parts, the information icon beside them
> (**About this score**) says so:
> _"Their objectives are agreed, but none has been read yet, so delivery is left out rather than scored 0."_ Typing the
> starting figure as the first reading is a reading: 0 can be the honest answer.

> ⚠️ A target has to move. A **To** equal to **From** is refused
> (_"That is the same as the starting number, so there is nothing to measure."_), and so is anything that is not a plain
> number (_"Use a plain number with at most four decimal places."_). In the New objective pages direction is a tick box,
> **This number should go down**, and a target below the start without it is refused
> (_"The target is below the starting number. Tick the box if it is meant to come down."_).

> ⚠️ A declined objective, and a refused one, take no readings and cannot be marked done. The window says
> _"It was declined, so it takes no readings until it is agreed. Edit and resend it to change it."_ A draft, and an
> objective waiting to be agreed, do take readings, and so does an agreed one until its period is published: progress is the
> half that does not freeze.

#### 11c. Confirm a done-or-not-done target, as a manager

A done-or-not-done target has no number to type: somebody above the owner says whether it happened. Until they do, it counts
as not done.

|                |                                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, then open the objective                                                                                                                                |
| **Who**        | The owner's line manager, the head of their department, or HR / Owner; never the owner. A company or department objective has no owner, so confirming one needs Edit people |
| **Click**      | **Confirm** under the target, add a note or a link if you like, then **Confirm** again                                                                                      |
| **You'll see** | The badge changes from **Not done yet** to Done with your name and the date, and the note appears under it                                                                  |

1. The target's row shows its name and the badge **Not done yet**.
2. **Confirm** opens a box, _A note, or a link to the evidence (optional)_, with **Confirm** to save and **Cancel** to put
   it away. A link in the note is clickable afterwards.
3. The badge becomes, for example, "Done · Adaeze Okonkwo, 23 Oct 2026" and a toast says the target is confirmed as done.
   The owner is told in the bell.
4. **Take it back** undoes it: the target is back to not done and the toast says so. It is a plain link under the row.

> ⚠️ The owner is never offered **Confirm**, and the row says nothing to explain its absence: a yes typed by the person
> being judged is the weakest evidence there is, and the server refuses it. Confirming works after the objective is agreed,
> because progress is the half that does not freeze, and until its period is published. It is refused on a declined or
> refused objective, like any other reading.

> ⚠️ Until it is confirmed a done-or-not-done target counts as not done, at 0% in the objective's average, from the day it
> is made. That is deliberate: a milestone nobody confirmed by the end of the period was not met, and leaving it out of the
> average would let a miss disappear. A number nobody has read is different (step 11): that one is left out.

> 💡 Where the company has switched on **Show linked tasks next to Confirm** (Settings, **Appraisal scoring**, **Records**,
> step 3; it needs Projects), the row of somebody who may confirm also shows a link such as "3 linked tasks", closed until
> it is opened. It lists each linked task by its key, which opens the task, and where it stands: **Open**, "Finished 9 Nov
> 2026", **Closed as won't do**, and "accepted by Ada Eze on 11 Nov 2026" where a leader accepted it. A task the reader may
> not open is one plain line, **A task you cannot open**, listed last; past fifty tasks it says "Showing 50 of 63." It lists
> and never decides: it does not say the target is done or recommend confirming. It is absent for the owner, once the target
> is confirmed, when nothing is linked, and with the setting off. A task is linked to an objective from the task itself
> (**Link to an objective**).

#### 12. Optional: add several objectives in one go

Write one objective, then another and another, and send them together.

|                |                                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Where**      | The last page of the New objective pages (step 9)                                                                 |
| **Who**        | Whoever is writing the first one                                                                                  |
| **Click**      | **Add another**, answer the aim and the target again, then send them all or save them all as drafts               |
| **You'll see** | The page starts again at **What is the aim?**, with one screen fewer; the last page lists everything added so far |

1. On **Check it, then send it to be agreed** press **Add another**. If something on that objective still needs fixing, the
   page takes you back to it first.
2. The next objective keeps the due quarter, the appraisal period, who it is for and whose it is, so it asks only
   **What is the aim?** and **What is the target?** (the progress bar has three screens, not four). Where the first screen
   asked who it was for, it says "Whose:" and the name.
3. The last page lists the objectives already added, each with **Remove**, then this one's rows. **Add another** again for a
   third.
4. The main button counts them (_Send 2 to be agreed_, then _Send 3 to be agreed_), and **Save as drafts** keeps them all as
   drafts. The page that follows says, for example, _2 objectives sent to be agreed_ and who they went to ("Sent to Adaeze
   Okonkwo to agree."), or that they are saved as drafts:
   _"Nobody is asked to agree them until they are sent. Send each from its card on Objectives."_

> 💡 They are written one at a time, in order: the objective, its target, then its send. If one fails the page says which,
> and what is saved ("... is saved as a draft, but it was not sent to be agreed: ..."). Press the button again and it
> carries on from there; nothing already written is made twice.

> ⚠️ The later objectives share the first one's due quarter, appraisal period, level and owner, and stay under the objective
> the pages were started under, if any. **Change** beside **Due**, **Appraisal period** and **Supports** on their last page
> does nothing, so give an objective a different period by writing it on its own. For a spreadsheet use step 12b.

#### 12b. Optional: upload objectives from a spreadsheet

A team's whole quarter, from one file. Every row arrives as a draft for its owner to send; nothing is agreed on anybody's
behalf.

|                |                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis/import`                                                                                                         |
| **Who**        | Anybody who leads somebody (somebody reports to them, or they head a department), or who holds Edit people or Import a spreadsheet |
| **Click**      | **New objective**, then **Upload objectives**; **Download the template**, fill it in, **Choose a file**                            |
| **You'll see** | One step at a time: the columns (only when one needs you), what needs fixing, then **Ready to import**                             |

1. Press **Download the template** (an Excel workbook with a dropdown for **Lower is better** and, where the company has
   any, for **Department** and **Appraisal period**). The menu at the top right has **Template as CSV**. The two required
   columns are **Objective title** and **Due quarter** (like 2026-Q4; Q4 2026 is read too). The others are optional:
   **Assigned to (work email)**, **Department**, **Appraisal period**, **Parent objective**, **Description**, **Measure**,
   **Starting value**, **Target value**, **Unit** and **Lower is better**. A row has a target when it has both **Measure**
   and **Target value**; **Starting value**, **Unit** and **Lower is better** are optional beside them, and a row with a
   target figure and no **Measure** is refused.
2. **Choose a file** (an Excel workbook or a CSV; your headings can be called anything). A file made from the template goes
   straight to the check. Otherwise **Are these right?** shows the columns that had to be guessed and the ones that were not
   recognised; change anything wrong, or choose **Leave it out**. **Guess the columns again** is in the menu. The button
   counts the rows, for example _Check 12 rows_.
3. Whatever needs a person is asked one kind at a time, for example _Due quarter looks wrong in 1 row_. Type the right value
   and press **Check again**, or **Leave 1 row out**. Then **Ready to import** says what will happen, with **Download** and
   **Fix** beside the rows left out. The button that saves says what it will do, for example _Add 3 objectives, leave 1
   out_.
4. The result counts the objectives added, the rows left out and the targets added. **Fix those 3** sends only the rows that
   did not go in back through the check.

> ⚠️ A row is checked with the authority of whoever uploads: a department head may file for their department and the people
> in it, a line manager for their reports, HR / Owner for anyone, and a row that is not yours says why.
> **Assigned to (work email)** is a work email, not a name; blank, with no parent objective, makes a department or company
> objective, which needs Edit people. The **Parent objective** has to exist already and be named by its exact title, so
> upload the top of the ladder first. A title already on file for the same person under the same parent is skipped, never
> changed.

> 💡 A row with no **Appraisal period** takes its parent's period if that is still open. One that ends up with none still
> imports and counts towards nobody's score; the check says how many, and Edit on a draft is the way to file it. Objectives
> arrive as drafts: whoever each is assigned to sends it to be agreed (step 14), and the page says
> _"Tasks in Projects count against an objective only once it is agreed."_ Somebody who may not upload sees
> _"Uploading objectives is for people who lead a team"_.

#### 13. Optional: give the same objective to several people at once

Word it once; each person gets their own copy to track separately.

|                |                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, then open a company objective or a department's                                                                         |
| **Who**        | Line manager, for their reports · department head, for their department · HR / Owner, for anybody                                            |
| **Click**      | **Give an objective to people** under **More for this objective**, tick the names, then the button, which counts them (_Assign to 2 people_) |
| **You'll see** | A toast naming who got one; each person finds a draft in their own objectives                                                                |

1. Open an objective that has no owner (the company's or a department's). **Give an objective to people** is offered only on
   such an objective, and only when you lead at least one person it could go to.
2. The window names the objective in its title. **Objective title** starts as that title (change it if you want).
   **Due quarter** is asked only when the objective above has none. **Assigned to** lists the people you may give it to,
   grouped by department, with **Select all** or **Clear** for each group.
3. **Assign** stays off until the title has three characters and a name is ticked. Its label then counts what it will do:
   **Assign to 1 person**, then _Assign to 4 people_.
4. The toast names who got one (up to three names, then a count), says each has their own copy to update and send to be
   agreed, and names anybody who already had it. When nobody new got one it says **No new objective made**.

> 💡 Each person gets their own objective under the shared one, with their own targets and their own score; it is not one row
> shared by several people. It takes the shared objective's due quarter and appraisal period, and it arrives as a draft:
> assigning is not agreeing, so the person sends it to be agreed (step 14). They are told in the bell
> (_"You have a new objective"_).

> ⚠️ Somebody who already has an objective with that title under this one is skipped, not given a second.

#### 14. Send it to be agreed

Until this is pressed an objective is a private draft: it is in nobody's queue and it cannot be scored.

|                |                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/kpis`, then open the objective (or the last page of the New objective pages, step 9)                       |
| **Who**        | Whoever may write the objective (step 10), usually its owner                                                             |
| **Click**      | **Send to be agreed**, then **Send it**                                                                                  |
| **You'll see** | The window turns into **Sent to be agreed**; the card's agreement badge moves from **Draft** to **Waiting to be agreed** |

1. Open the objective and press **Send to be agreed** (a button, or under **More for this objective**). The window asks
   whether to send it, by name. When something is missing it says so in one muted line and still lets you send:
   _"No target yet."_, _"No appraisal period yet."_ or _"No target and no appraisal period yet."_
2. **Send it** sends; **Cancel** does not. The same window then reads **Sent to be agreed**: the objective, whose it is, the
   period and how many targets it has, how many people it went to (_Sent to 1 person._), and **Done**.
3. From the New objective pages, **Send to be agreed** on the last page does the same, after a line saying who it goes to.

Who it goes to, and who may agree it:

| Objective                        | Told first                                                                                        | May agree it                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A person's                       | Their line manager; if none, the head of their department; if none, everybody who may edit people | Their line manager, the head of their department, anybody who may edit people; never the owner |
| The company's, or a department's | Everybody who may edit people                                                                     | The same people (it has no owner)                                                              |

Whoever is told first gets _"An objective needs agreeing"_ in the bell, which opens the **To agree** tab (step 15).

> ⚠️ When nobody else could be asked, the window closes and a warning says so:
> _"Nobody else was asked to agree it. Anybody who can will find it under To agree, on Objectives."_ The objective is still
> waiting to be agreed.

> ⚠️ Sending is refused for an objective filed in a period that has moved past self-review: such a period takes no new
> objectives and no new agreements (see step 15).

> 💡 Where to watch it from. Before it is sent, the owner's Overview lists it under **Waiting on you**
> (_"1 objective of yours has not been sent to be agreed"_, with **Open your objectives**). Once it is sent it moves to
> **Waiting on somebody else** for the owner (1 objective of yours is waiting to be agreed, with **See them**) and appears
> under **Waiting on you** for the approver (1 objective is waiting for you to agree it, with **Open To agree**) at the same
> moment.

#### 15. Agree it, as the other person

Sign in as the person it went to. Agreeing is what fixes the target and lets the objective count.

|                |                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis?tab=agree`; `/performance/approvals` and the bell notice both land there                                                       |
| **Who**        | Line manager (anybody with direct reports) · HR / Owner; never the owner of the objective                                                         |
| **Click**      | **To agree**, then **Agree** on the row, then **Agree** on the question                                                                           |
| **You'll see** | A card above the queue saying the objective is agreed and fixed; the row leaves the queue and the objective's badge becomes **Agreed** everywhere |

1. Open **Objectives**. While appraisals are on and you may agree anybody's objectives, two tabs read **Objectives** and
   **To agree**, and **To agree** carries a count in brackets when anything is waiting on you. A link to the tab from
   somebody who may agree nothing opens their own objectives instead.
2. The queue is grouped by department, with a heading such as "Engineering · 2" over its rows ("The company" for the
   company's own objectives, "No department" for people with none), the oldest objective first. It has no search or filter.
   With nothing waiting it says _"Nothing waiting to be agreed"_, or, for somebody nobody reports to,
   _"You agree nobody's objectives"_.
3. A row is one line: the title and its target (for example Offers accepted: 0 to 10, or **No target**), then whose it is
   and the period, and "reopened once" when it has been. **Agree** and **Decline** sit beside it.
4. Click the title to open the row: its description; **Targets**, each with where it stands (nothing recorded yet, now 5,
   already met, already confirmed as done, not done yet); **Completed work**, closed until it is opened; and **History**
   (when it was sent, whether it was reopened) with _"Feedback it was given before"_ when it has been declined.
5. **Agree** asks a question that says whose objective it is and which period they will be judged on it for, and:
   _"It is fixed from now on. Progress can still change, but changing the objective itself needs a revision that records who changed it and why."_
   **Agree** confirms; **Cancel** does not.
6. The card above the queue names the objective as agreed, says whose it is, the period and how many targets, and
   _"It is fixed. Progress still moves."_ It stays until the next decision or until **Close**. There is no undo.

```mermaid
flowchart TD
  S["Waiting to be agreed<br/>the target is out with whoever agrees it; nothing is fixed yet"]
  S --> A["Agree<br/>the target freezes: the title, the period and every target.<br/>It can now count towards a score."]
  S --> B["Decline<br/>needs written feedback, which the owner reads.<br/>The card says Declined and shows it; Edit and resend opens it again (step 15b)."]
  B -. "Send to be agreed (step 14)" .-> S
  A -. "Reopen the objective, with a reason" .-> S
```

> 💡 Decline is a send-back, not a refusal. **Decline** asks for **Feedback** (at least three characters) and the toast says
> the objective was sent back with the reason kept with it; the owner can change it and send it again, and it returns to
> this queue. The server also has a final refusal (the badge **Not agreed**); this screen does not offer it.

> ⚠️ Two rules to say out loud in a demo. Nobody agrees their own: an objective never appears in its owner's queue, whatever
> they hold. And agreed means fixed: the only way to change an agreed target is **Reopen the objective**, which asks **Why**
> (its button is **Reopen it**), records who did it and when, and puts the objective back under **Waiting to be agreed**, to
> be agreed again, with the other side told. A target that moved with no record of why would make a rating impossible to
> defend.

> 🛑 Once a period moves on from self-review to manager review, and on to score review, it takes no new objectives and no new
> agreements: the server refuses **Agree** (and sending, and creating), saying the period is past self-review and to file
> the objective against the next period. Agree before the period moves on.

> ⚠️ **To agree** is offered to HR / Owner and to people who have somebody reporting to them. A department head with nobody
> reporting to them is not offered the tab, although the server tells them when an objective in their department has no
> manager to go to.

#### 15b. Optional: edit and resend an objective that was declined, as its owner

Declining is not the end. The owner reads why, changes the objective and sends it again.

|                |                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/kpis`, or the bell notice, which opens `/performance/kpis/new` on that objective                                               |
| **Who**        | The owner, or whoever may write the objective (step 10)                                                                                      |
| **Click**      | **Edit and resend** on the declined card or in its window, change what the feedback asks for, then **Send to be agreed**                     |
| **You'll see** | The same pages as step 9, filled in, with the feedback above every question; at the end the objective is back under **Waiting to be agreed** |

1. The owner is told in the bell ("was declined", with _"Open it to read why, change it and send it again."_). The card on
   **Objectives** says **Declined** and shows _"Feedback when it was declined"_ with who declined it and when; an objective
   declined more than once also has "1 earlier decline" or "2 earlier declines" folded under it.
2. **Edit and resend** opens the New objective pages filled in from the objective. Whose it is cannot be changed. A target
   can: the target page shows each one with **What is counted**, **Starting value**, **Target value**, **Unit** and
   **This number should go down** (or **What does done mean?**), the one place a target of an unagreed objective can be
   changed.
3. On the last page **Send to be agreed** sends only what changed and puts the objective back in the queue;
   **Save without sending** keeps the change and leaves it **Declined**, and the page then says
   _"It stays declined until it is sent to be agreed again. Send it from its card on Objectives."_

> 💡 The approver who gets it again sees _"Feedback it was given before"_ in the row's detail: every earlier decline, newest
> first, each with who wrote it and when. A declined objective takes no readings and cannot be marked done until it is
> agreed again (step 11).

> ⚠️ An objective that is already agreed, or done, cannot be changed on these pages: they say
> _"This objective cannot be changed here"_ and, for an agreed one,
> _"It is agreed, so it is fixed. To change it, reopen it from its card on Objectives."_

### Phase D — the period runs: start it, and collect the forms

Phase D is where people start writing. You start the period (step 16) and fix what Start leaves open (step 16b). Employees answer about themselves (step 17) and you chase anybody who is late (step 19). Once the self-reviews are in, you move the period on (step 20) and managers write about their people (steps 21 and 22). Colleagues can be asked for feedback along the way (step 23). Step 18 no longer exists; it says where its job went.

#### 16. Start the period

Starting writes a form for everybody the period covers, tells them, and fixes the scoring settings the period began with. It is one-way: a started period is never deleted and never goes back to a draft.

|                |                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, on a draft period                                                                                                          |
| **Who**        | HR / Owner. Anybody who holds **Edit people** can open the page; **Start period** is drawn only for somebody who also holds **Change company settings** |
| **Click**      | The ring beside **Start period** to read **Get ready**, then **Start period**, then **Start it**                                                        |
| **You'll see** | A toast with two counts, and the stage bar at **Self**                                                                                                  |

1. Open the draft period. Beside **Start period** a ring reads how many steps are done, for example "3 of 4". Press it to open **Get ready**.
2. Read the four rows below. A row that is done has no button. The first one still to do has a filled button, and any other has a plain one.
3. Fix what is not done, then press **Close**. **Start period** stays grey until every row that is not optional is done. Hover it and it says _"Finish the steps first"_.
4. Press **Start period**. The question **Start the period?** says how many people get a form: _"9 people get their form today, and the questions cannot be changed once it starts, so add any more first."_ (_"1 person gets…"_ for one). Where the count is not known to you it says _"Everyone gets their form today…"_, or _"Everyone it covers gets their form today…"_ for a period that is limited. **Start period** stays shut while the period covers nobody, so you never reach the question for it Press **Start it**, or **Cancel**.
5. Read the toast, for example _"19 forms created · 10 told in the app, and by email where email is set up."_

| Row in **Get ready**         | Done when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Button, drawn only while the row is not done                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Objectives**               | at least one objective exists. The row is optional while Delivery is weighted at 0%                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **Set company objectives**, which opens `/performance/kpis/new`                                 |
| **Who appraises whom**       | unless the period covers nobody. The line under it says how many people get a form (_"9 people get a form."_, or _"3 people get a form, as limited under Who is appraised on the Settings tab."_ where the period is limited), then where the appraisers come from, or, in a period that uses tiers, names up to three people with nobody in a tier and ends _"This never stops the period from starting."_ For a period that covers nobody it reads _"Nobody would get a form. Nobody matches who this period is for. The HR manager and the Owner are left out unless you switch them on, under Who is appraised on the Settings tab."_ and its button is **Open settings** | **Open settings** when nobody is covered, otherwise none. Open it from **More for this period** |
| **Questions**                | the period has at least one question                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | **Add questions**, which opens `/performance/periods/{id}/questions`                            |
| **How the score is made up** | the server has nothing to refuse a start for. If it has, its sentence is the line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **Review**, which opens the period's **Advanced settings**                                      |

What Start does:

- It covers everybody who is not archived and has not left, in the departments the period names, or everybody if it names none. The Owner and the HR manager follow step 8. A period that uses tiers first gives each person their team lead and their management from the reporting line (steps 3b and 4).
- It writes one self-review for each person covered and one manager form for each person and appraiser pair on the map. A person nobody is mapped to gets no manager form (step 16b).
- It tells each covered person who has a sign-in _"Your self-review for H2 2026 Appraisal is open"_, and each appraiser _"2 reviews to write for H2 2026 Appraisal"_ (for one form, _"You have 1 review to write for H2 2026 Appraisal"_). You are told too if you are an appraiser. Each goes to the bell, and to email where email is set up, unless the company switched that notice off (step 3e).
- It freezes the weights, the sections and subsections, who is asked what, each department's own weights and how a section is split across tiers. **Advanced settings** still opens, and reads them.

> 💡 The two counts are not the same thing. Forms are the self-reviews plus the manager forms, so in a company of ten where nine people have an appraiser the toast says 19. _Told_ counts the people with a sign-in who got the notice; somebody with no sign-in has a form and is not counted.

> ⚠️ A refusal stays in the question, in red words, and **Start it** can be pressed again once you fix it. The two you will meet are _"Add at least one question before you start this cycle."_ and, when a weighted appraisal has nothing counting towards it, a sentence from the **How the score is made up** row that ends _"Fix that in Settings, under Appraisal scoring, then start the period."_

> 🛑 After Start there is no **Delete period** (the menu item is drawn only on a draft), the period never goes back to a draft, and a new question is refused. Step 6 says what a started period's questions still allow.

#### 16b. Optional: fix what Start left open

Start can leave two groups short: people with no objective, and people nobody appraises. Neither stops the period. Both change what ends up in a score.

|                |                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| **Where**      | the period page, `/performance` on the **This period** tab, and `/performance/appraisers?period={id}` |
| **Who**        | HR / Owner                                                                                            |
| **Click**      | **Set a department head**, or the person's own list in **Who appraises whom**                         |
| **You'll see** | The person mapped, their appraiser told, and a form on the appraiser's list                           |

1. Right after Start, under the stage bar, read the lines. For example _"2 people have no objective yet. Add them if you want them in the score."_ and _"1 person has nobody to appraise them yet. Set a department head."_ The page keeps them only until you reload it.
2. On `/performance`, the **This period** tab keeps a line for people nobody appraises for as long as the period runs, with the link **Set a department head**, which opens `/people/departments`.
3. To give a person an appraiser, do one of three things. Record their manager on their record. Set the head of their own department. Or open `/performance/appraisers?period={id}`, choose the period in **Appraisal period**, and pick a name in the list called **Appraiser for Chidi Nwosu**.
4. The first two take effect by themselves. A running period follows the reporting line each time somebody opens the map and once an hour: the person is mapped, a form is written, and the appraiser gets _"You have an appraisal to write"_. The third writes the form at once.
5. For a person with no objective, go back to steps 9 to 15. Objectives can still be added and agreed while the period is at **Self**; step 20 ends that.

> 💡 Who stands in for a person with no manager recorded: their own department's head, if that head is somebody else with a live record and the department is not archived. It does not look at the department above. With no head either, nobody is mapped.

> ⚠️ A person with nobody mapped gets no manager form and finishes the period with no score. The server does not make HR their appraiser, though the Overview line reads _"...no manager or department head, so HR appraises them."_ The **All appraisal periods** view of **Who appraises whom** reads what the server would give each person and draws **HR** where it would give nobody, which is a label and not an appraiser. Trust a started period's own map.

#### 17. Fill in a self-review, as an employee

Each person the period covers answers about themselves in a window of their own, one question to a page. Nothing is sent until you press **Send it**.

|                |                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance`, then **Fill it in** under **Waiting on you**. The form is `/performance/reviews/{id}/answer` |
| **Who**        | Employee                                                                                                     |
| **Click**      | **Fill it in**, **Start**, answer each page, read the **Preview**, then **Send it**                          |
| **You'll see** | _"Your self-review is sent"_, and the review becomes a read-only record                                      |

1. Open the **Waiting on you** tab. The row **Self-review** shows the period, its due date and the badge **Not sent**. Press **Fill it in**. (**Open the record** goes to the record page instead.) The bell notice _"Your self-review for H2 2026 Appraisal is open"_ opens the same form.
2. The first page is called **Your self-review** and carries a line such as _"6 questions · due 15 Dec"_. If the company wrote instructions or a guide, **Read the instructions** opens them. **Your work** opens a drawer of what you finished in the period (step 18). Press **Start**. A form you left half done says **Continue** and opens where you stopped.
3. Each question has its own page. A small line above it names its section, and its subsection while the company uses subsections, for example "Behavioural competency · Communication". **Needed** marks a question you cannot skip. **Counts towards the score** marks one whose answer is scored. Your form says "you" where the question says "they".
4. Answer it, as the table says. Picking an answer moves on after a moment, unless the question takes a comment (step 17b).
5. If the company switched on an overall rating (step 2), a page called **Is there an overall rating?** follows the questions. Then comes **Anything to add?**, which is optional.
6. Read the **Preview**. Each question is a row; press a row to go back to it. A row says **Needed** or **Needs a rating** when something is missing. With answers still to give, the right-hand control is a link such as "2 to answer" instead of **Send it**.
7. Press **Send it**. The screen says how many answers went, and offers **Back to performance** and **See what you sent**.

| The question is       | You answer with                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| a rating              | numbered buttons on the company's rating names. Press the number                                                                               |
| yes or no             | **Yes** or **No**. Press Y or N                                                                                                                |
| a pick from a list    | a card for each choice, with a letter. Press the letter                                                                                        |
| in words              | a box that says _"Type your answer here"_. Near the limit it counts, for example "3,512 of 4,000 characters"                                   |
| a file                | **Attach a file**: a report, a dashboard, a screenshot (PDFs, images and Office documents)                                                     |
| in words and a rating | the box, then **Your rating** under it. A required question with words and no rating says _"Give it a rating as well as your words to go on."_ |

> 💡 Answers to questions are saved as you go: a second after you stop typing, when you change page, when the tab is hidden and when you close. The header says **Saving**, **Saved** or **Not saved** (with **Try again** and **Leave anyway**). The overall rating and the closing note are not saved to the server. Their pages say _"Kept in this browser only, until you send."_ and the header shows no **Saved** there.

> ⚠️ Sending is deliberate. Enter and Ctrl Enter take you to the **Preview** and never past it; only the **Send it** button sends, and a key held down does nothing after its first press. A sent review cannot be changed: _"You can read it again, but it cannot be changed now."_

> 💡 An answer you saved cannot be taken back, only replaced. If you empty its box the page says _"Your saved answer stands until you write a new one."_ and the **Preview** shows the saved answer, not the empty box.

> ⚠️ If HR sent your form back, its first page and the **Preview** open with _"HR sent this back on ... Their reason:"_ followed by what HR wrote. Step 30 covers the send-back.

#### 17b. Optional: add a comment beside an answer

A comment is a few words next to an answer to a rating, a yes or no, or a pick. It is drawn only for a period that allows comments.

|                |                                                                                 |
| -------------- | ------------------------------------------------------------------------------- |
| **Where**      | a question page of a self-review, or of a manager's form                        |
| **Who**        | Employee, and the manager on theirs                                             |
| **Click**      | **Add a comment**                                                               |
| **You'll see** | A box called **Comment**, and the comment under the answer once it is read back |

1. Answer the question. Under the answer a plain link reads **Add a comment**. It is never there for an answer in words or a file.
2. Press it. A box called **Comment** opens with the cursor in it. From 900 characters it counts, for example "950 of 1,000 characters".
3. Move on. The comment is saved with the answer. Until the question has an answer a line under the box says _"Saved once you answer the question."_

> 💡 The server decides, question by question. The period's setting **Allow commenting with answers** (step 7b) and a question's own choice under **Comments on this question** decide whether the link is there. The period's setting is fixed once it starts: _"Fixed when the period started."_

> ⚠️ A comment is read by people and never counts towards the score: _"A comment is read by people and never counts towards the score."_

> ⚠️ Picking an answer does not move on by itself on a question that takes a comment; press Enter or **Next**. A comment over 1,000 characters is not cut. The box says _"Keep it to 1000 characters."_ and the page will not go on until you shorten it.

#### 17c. Optional: put your finished work beside an answer

You can pin tasks you finished in Projects to an answer, so the people who read your review see what stands behind it.

|                |                                                                              |
| -------------- | ---------------------------------------------------------------------------- |
| **Where**      | a question page of your own self-review, before you send it                  |
| **Who**        | Employee                                                                     |
| **Click**      | **Add work**, pick a task, write a **Note** if you want one, then **Add**    |
| **You'll see** | A chip with the task's key, and your note if you wrote one, under the answer |

1. Press **Add work**, the small + under the answer. The dialog is called **Add work** and shows the question's own words under its title.
2. Pick one task from the list. Each row shows the key, the title and the facts, for example "Finished 9 Nov 2026 · On time". A task already on this answer says _"Already on this answer"_.
3. Write a **Note** if there is something to say. It is optional, up to 280 characters.
4. Press **Add**, or **Cancel**. The pin is saved as it is added, so closing the page loses nothing.
5. To take one off, press the small x on its chip, which is named **Unpin PLT-12** for that task. You can do that until you send.
6. To say an item in **Your work** is wrong, open the row's menu **More actions for PLT-12**, choose **This is wrong**, write what is wrong under **What is wrong with it?** and press **Flag it**. **Change** and **Take it back** are in the same menu. A flag removes nothing and moves no score; whoever reads the list sees it.

> 💡 What readers see: _"The people who read your review see what you add beside this answer: the task's key, the day it was finished and your note. The title is shown here to help you choose and is not saved. It does not change your score."_ Up to five tasks go on one answer.

> ⚠️ **Add work** is not there until the company turns on **Work in review answers**, under **Records** in Appraisal scoring (step 3), and that needs Projects. It is also absent while you have finished nothing in the period, and once an answer holds five pins.

> 🛑 After you send, pins can no longer be added or taken off. A key opens its task only for a reader who may open it. For everybody else it is plain text.

#### 18. Gone: log what you did each week

Nobody logs a weekly line any more, and the screen that listed them is gone. Its job went three places. Tasks finished in Projects count by themselves for Tasks done, when the period gives that part a weight: _"Tasks done is part of the score only when the period gives it a weight."_ The finished work is read beside the answers, under **Your work** in the answer window (step 17) and as **Chidi's work** on a manager's form (step 21). And you can pin tasks to your answers (step 17c).

> 💡 Finished tasks are for reading and are not graded: _"Finished tasks are there to read beside the answers. They are not graded and they do not change the score."_ Without Projects there is no list.

#### 19. Chase the people who have not sent theirs

While forms are open, the period page says how many people still owe one and reminds them in one press. A reminder can also be set to go out once by itself.

|                |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`; the **People** tab shows who                               |
| **Who**        | HR / Owner. **Remind** is drawn only for somebody who holds **Change company settings** |
| **Click**      | **Remind** on the card, then **Remind** in the question                                 |
| **You'll see** | A toast, for example _"Reminded 3 people"_                                              |

1. Open the running period. Under the stage bar a card reads for example _"3 still to send"_. The number counts people, not forms: an appraiser who owes five forms counts once.
2. Press **Remind**. The question reads _"Remind 3 people?"_, lists who gets a reminder by name, and may add a line about colleagues, for example _"Also the colleagues who owe 4 pieces of peer feedback."_ Press **Remind**, or **Cancel**.
3. The toast reads _"Reminded 3 people"_. If somebody has no sign-in it adds _"1 person has no sign-in, so the reminder did not reach them."_ If nobody was late it reads _"Nobody is late"_.
4. To see who is behind, open the **People** tab. **Waiting** lists the people with something to send and **Everyone** lists them all. Open a person to see **Their own review** and each **Review by** line, with **Sent** and **Open**.

Each late person gets one notice however many forms they owe, titled for example _"2 forms still to send for H2 2026 Appraisal"_, with _"Open Performance and send what is left."_ and the due date. It opens the form when there is one, and the Overview when there are several. It goes to the bell. An earlier reminder that is still unread is refreshed, and the email, where email is set up, goes only to people who did not already have one waiting.

> 💡 Colleagues asked for feedback are counted and not named, because peer feedback is anonymous. A person with a self-review and a manager form to send is named once.

> ⚠️ **Remind** is drawn only while somebody owes something. Once nobody does, the card turns into the move to the next stage (step 20). While somebody does owe, that move is in the **More for this period** menu.

> 💡 A reminder can go out by itself. On the period's **Settings** tab, **Reminder** has **Remind them** with a choice from **Not at all** to 14 days before the due date, and it needs a due date under **Dates**. It is _"Sent once, to everybody who still owes a review. Nobody who has sent theirs is reminded."_ The notice reads _"H2 2026 Appraisal closes on 15 Dec 2026"_ and _"You have not sent your form yet."_

> 💡 The day after the due date HR gets one notice, for example _"3 forms are still to send for H2 2026 Appraisal"_, with _"Open the period to see who."_ Nobody else is nagged a second time.

#### 20. Move it to manager review

When the self-reviews are in, you move the period on. It changes the stage everybody sees. It opens nothing new, because managers can already write their reviews in any running period.

|                |                                                 |
| -------------- | ----------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                     |
| **Who**        | HR / Owner, holding **Change company settings** |
| **Click**      | **Move to manager review**, then **Move it**    |
| **You'll see** | A toast, and the stage bar at **Manager**       |

1. When nobody owes a form, the card under the stage bar reads _"Everyone has finished this stage"_ and has the button **Move to manager review**. While somebody still owes one, the same item is in the **More for this period** menu, so you can still close the stage for a person who is on leave.
2. The question **Move to manager review?** says _"Managers can already write their reviews in any running period, so this opens nothing new. It changes the stage everybody sees."_ and then _"Nobody can add or agree objectives for this period from then on. It cannot be moved back."_ Press **Move it**, or **Cancel**.
3. The toast is headed with the period's name and the words "moved to manager review", and reads _"The stage is now manager review. Reviews already sent are kept."_

> 🛑 It cannot be undone. A period only moves forward, and from here nobody can add or agree an objective for it, so finish steps 9 to 15 first.

> 💡 Self-reviews that are not in yet can still be sent. The move does not close them; it only changes the stage.

#### 21. Write a review of somebody, as their manager

A manager writes one form for each person they appraise, in the same window as a self-review (step 17). Everything that is the same is said there; this step says what is different.

|                |                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance`, **Waiting on you**, then `/performance/reviews/{id}/answer`                                           |
| **Who**        | Line manager. In a period that uses tiers, also a team lead or a management appraiser; anybody chosen as an appraiser |
| **Click**      | **Fill it in**, **Start**, answer each page, read the **Preview**, then **Send it**                                   |
| **You'll see** | _"Your review of Chidi Nwosu is sent"_, then **Next: Emeka Anyanwu** if you have another                              |

1. On **Waiting on you** each person you appraise is a row, for example **Manager review · Chidi Nwosu**, with **Fill it in** and **Open the record**. The notice from Start (step 16) opens the form, or the Overview if you have several.
2. The first page is called _"Manager review for Chidi Nwosu"_. It shows how many questions and the due date. **Chidi's self review** and **Chidi's work** open drawers (steps 21b and 18). Where the period names whose answers count, it says so, for example _"The questions marked as counting are scored from your answers."_ **Read the instructions** shows the period, the company's guide where there is one, and the note you were given as appraiser.
3. Answer each question as in step 17. Where HR wrote a second wording for the manager, you read it in place of the original. A written question the form rates has **Your rating** under the box, as in step 17. Where Chidi answered the same question, **Their own answer** sits beside **Your answer**.
4. Where the period counts the appraisers' overall rating, a page called **Your overall rating** follows, marked **Needed**. Otherwise, if the company switched overall ratings on, it is **Is there an overall rating?** and you can skip it.
5. Where the period asks it, which it does by default, the next page asks **How far could Chidi go?** with **Ready for a bigger role**, **Could grow in this role** and **Happy where they are**. The first needs **Your reason**, a sentence of at least 10 characters.
6. **Your recommendations** is optional: _"Optional. What you recommend for them, and anything else you want to say, in your own words."_ Where the company has the assistant, **Suggest development areas** offers notes from competencies below target, and **Add to my notes** copies one in. Chidi never sees them.
7. Read the **Preview**: it has rows for **Overall rating**, **Recommendations** and the answer to "How far could Chidi go?" where they are asked. Press **Send it**.

> ⚠️ **Sending is not open yet.** You can answer at any time, but Send waits for the employee's self-review: _"Chidi has not sent their self-appraisal yet, and it should inform yours. Once they send it, you will see it beside this form. ..."_ The sentence is on the first page, on the **Preview** and as a small icon beside the name on **Waiting on you**, and **Send it** is not drawn while it stands. It lifts when Chidi sends theirs, when the due date has passed, or if you hold **Edit people**.

> 💡 A quiet note beside **Your recommendations** reads your words and says how many phrases are worth a second look, for example _"One phrase here is worth a second look"_. **See** opens each phrase under a label: **About the person**, **Cannot be shown**, **Not about performance** or **Against a colleague**. It never stops you sending, and the self-review does not get it.

> 💡 In a period that uses tiers you may appraise as somebody's team lead or from their management. You answer the same questions, and your notice says which, for example _"You have an appraisal to write"_ with "as their team lead". How much your answers count is the company's split for each section (step 3b). A tier that has not answered is left out and its share goes to the others, never counted as nought.

> 💡 You are told when Chidi sends theirs: _"Chidi Nwosu sent their self-review"_. Sending your review tells Chidi nothing; they hear when the rating is made final (step 28). Where Chidi has several appraisers, the last to send tells HR and Chidi's line manager: _"All appraisers have sent their reviews of Chidi Nwosu"_.

#### 21b. Optional: read the person's own answers beside yours

While you write, you can read what the person wrote about themselves, once they have sent it.

|                |                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------ |
| **Where**      | the first page and each question page of a manager's form                                        |
| **Who**        | Line manager, or any appraiser                                                                   |
| **Click**      | **Chidi's self review**                                                                          |
| **You'll see** | A drawer with their whole self-review, and **Their own answer** on each question both were asked |

1. On the first page press **Chidi's self review**. A drawer titled the same opens with their sent self-review, read only.
2. On a question page, where Chidi answered the very same question, a panel called **Their own answer** sits beside **Your answer** on a wide screen and above it on a phone. It reads the answer as the record does, with the work they pinned to it (step 17c) and any comment.
3. For a directly rated subsection or section the line reads _"Their own answer"_ followed by their answer, and _"Their comment"_ if they wrote one.

> ⚠️ Where they have not sent, or left a question blank, there is nothing: no "No answer" and no nought. The question is shown on its own. Matching is by the question, not by its words.

#### 21c. Optional: appraise again when HR returned your review

HR can send your manager's appraisal to the employee for a response and return it to you (step 30b). Your review opens again.

|                |                                                                 |
| -------------- | --------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`, the **From HR** tab                |
| **Who**        | The manager who wrote the review                                |
| **Click**      | **Read HR's note**, then **Fill it in**, then **Send it** again |
| **You'll see** | The review sent again                                           |

1. The bell says _"HR returned your review of Chidi Nwosu to you"_. Open it. The record page has a card, _"HR returned this review to you"_, with _"Read HR's note, then appraise again."_
2. Press **Read HR's note**. The **From HR** tab says _"HR returned this to you"_ with the date, shows **HR's note to you**, and, only if HR chose, **Their response**.
3. The form is open again: _"Not sent yet"_ with **Fill it in**. Change what needs changing, read the **Preview**, and press **Send it**.

> 💡 Where the form asks for an overall rating, a returned review keeps the one it had. The page opens on it, and you can replace it but not leave it blank. Step 28 says what a round does to **Make it final**.

#### 22. Record competency levels

**Competency ratings** is the second door for an answer a manager gives. A level recorded here and an answer given on the review form are one judgement, so this window offers only the items a period does not already ask on its form.

|                |                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/skills`                                                                         |
| **Who**        | Line manager, for the people who report to them. HR / Owner, for anybody. Never for yourself  |
| **Click**      | **Record a level**, pick the **Person** and the **Competency**, give the level, then **Save** |
| **You'll see** | A toast, _"Level recorded"_, and the answer on the person's own list                          |

1. Open **Competency ratings** in the sidebar. The header has **Edit competencies** (only for somebody who holds **Change company settings**) and **Record a level**. The tabs are **Your competencies**, which is what has been recorded about you, and **Below target** with a count, for HR and managers, while somebody is below.
2. Press **Record a level**. **Person** lists your direct reports, grouped by department; HR is offered everybody. You are never in the list.
3. Pick the **Competency**. While the company uses subsections (step 3b) the list is grouped under each section's name; otherwise it is flat. A competency the period works out from its questions is not listed. One the period asks on its review form is greyed and ends _"Answered on the review form"_. If nothing can be recorded, the window says why: _"Nothing here is worked out from an overall rating, so there is nothing to record."_
4. Give the answer the competency asks for. A level shows **Level**: the company's rating names, numbered, or "4 of 7" where the competency has a scale of its own. A yes or no and a pick show **Answer**, with **Yes** and **No** or the choices. A competency answered in words shows **Answer** as a box that says _"Write the answer"_, with the same count as step 17 and a language check beneath it that works as in step 21.
5. **More** opens **Target** (for a level only), **Period** and **Note**. The period starts as the open one. If several are open and none is clearly current, **Period** is asked in the open and says _"Pick a period"_. With no open period the level is a snapshot, and **Period** is not asked.
6. Press **Save**. The toast says _"Level recorded"_, or _"Answer recorded"_ for anything that is not a level.

> 💡 One answer per period. Recording again for the same person, competency and period corrects it. With no period each recording is kept as a reading in time, which is what lets you see whether somebody improved.

> ⚠️ A refusal is the server's own sentence, shown under the **Competency** list. For example _"... is worked out from its questions, so a rating recorded here would count towards nothing. Answer its questions on the review form, or switch it to its overall rating in Settings first."_ For a draft period while Use subsections is off, the sentence says to switch it on under Appraisal scoring, Sections.

> ⚠️ Only the person's recorded manager, or somebody who holds **Edit people**, may record. A team lead or a management appraiser who is not the recorded manager gets a toast headed _"That did not work"_ with the server's sentence, which begins _"You can rate the people who report to you."_

> 💡 Sending a manager's form (step 21) also records the directly rated answers on it, as the same levels. A level for a directly rated subsection and a rating for a section rated as a whole are written when the review is sent.

#### 22b. Optional: rate a whole section

A section can be worked out from one overall rating of its own (step 3b). It is rated in the same window.

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Where**      | `/performance/skills`, **Record a level**                                                 |
| **Who**        | Line manager, for the people who report to them. HR / Owner, for anybody                  |
| **Click**      | **Competency**, then the section's own line, then **Level**, then **Save**                |
| **You'll see** | A toast, _"Level recorded"_, and a row called **Overall rating** under the section's name |

1. Open **Record a level**. A section worked out from its overall rating is listed by its name followed by "overall rating", for example "Behavioural competency, overall rating". It leads its own heading while subsections are in use, and comes last in a flat list.
2. Pick it. The window asks for a **Level** only. There is no target, and **Target** does not appear under **More**.
3. Press **Save**. On **Your competencies** the recorded rating is a row called **Overall rating** under the section's name.

> 💡 If the period also asks the section's question on its review form (the **Overall rating** question under the section's heading on the form), the line is greyed and ends _"Answered on the review form"_, because the form is where it is rated.

#### 23. Optional: ask colleagues for feedback

A colleague's feedback is anonymous and is read, never scored. You choose who is asked, once the period is running.

|                |                                                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Where**      | the period's **Scores** tab, then the row's menu; or a manager's own review of the person, `/performance/reviews/{id}` |
| **Who**        | HR / Owner, or the person's recorded manager                                                                           |
| **Click**      | **Ask colleagues**, tick the names, then **Ask**                                                                       |
| **You'll see** | A toast such as _"2 asked about Chidi Nwosu"_                                                                          |

1. On the **Scores** tab, open the row's menu **More for Chidi Nwosu** and choose **Ask colleagues**. A manager writing a review of Chidi has the same button, **Ask colleagues**, at the top of their record page while the period runs.
2. The window is called _"Who should give feedback on Chidi Nwosu?"_ and has a search, _"Search by name or job title"_. Neither Chidi nor you is offered. A person who already appraises Chidi is labelled _"Also appraises Chidi Nwosu"_ and can still be asked. Where the company switched on **Work in review answers**, people who shared a project with Chidi come first, each marked for example "Shared 3 projects".
3. Tick the colleagues. The footer counts them: _"Nobody chosen yet"_, then for example _"2 colleagues will be asked"_. Press **Ask 2**, or **Cancel**.
4. The toast reads _"2 asked about Chidi Nwosu"_ and then _"Each of them has a form waiting in the app."_ If somebody has no sign-in it says how many were told and that the rest have no sign-in yet.
5. Each colleague is told _"You are asked for feedback on Chidi Nwosu"_ and gets a row **Peer feedback · Chidi Nwosu** on **Waiting on you**. The form is the answer window of step 17: the first page says _"This is anonymous. Nobody is told who wrote it."_ and the screen after sending says _"Your feedback for Chidi Nwosu is sent"_.

> ⚠️ The feedback reaches Chidi only after the period is published, in the **Peer feedback** section on `/performance`, pooled with no names and never in the order people wrote it. Until three people have answered, it says _"Peer feedback appears once 3 people have answered."_ and shows nothing else. In step 19 the colleagues who owe feedback are counted and never named.

> 💡 Asking the same colleague twice is safe: they get one form. Asking a colleague who has left, or the person themselves, does nothing, and if nobody asked is here the server refuses: _"None of those colleagues are here to ask. Somebody cannot review themselves."_

> ⚠️ It counts for nothing in the score, and the web gives the person no door to nominate their own colleagues, although the server allows it: _"You can ask for feedback on yourself, or on the people who report to you."_ An appraiser who is not the recorded manager is refused.

### Phase E — score review: compare across the company, then make the scores final

Score review is the stretch of a period where a company reads every score side by side and asks whether its
managers used the same scale. It is also where a rating stops being a draft and becomes what a person is told. HR teams
often call this calibration, and the server still does; on screen the stage is called score review.

#### 24. Move it to score review

The move is the point where the period stops being about writing and starts being about reading. Make it when the
managers have sent their reviews, or when the ones still missing can be left to catch up.

|                |                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the card under the progress bar                                                                  |
| **Who**        | HR / Owner. "Edit people" opens the page and "Change company settings" moves it                                               |
| **Click**      | **Move to score review**, then **Move it**                                                                                    |
| **You'll see** | A toast saying the period moved to score review. The word **Final** turns bold. The percentage follows the work, not the move |

1. Open **Overview**, the **This period** tab, and press **Who is outstanding**. The period opens on its **People**
   tab.
2. Read the card under the **Progress** bar. The bar has four sections (**Self**, **Manager**, **Final**, **Acknowledged**), and
   each fills by what has been done in it: self-reviews in out of the forms there are, manager reviews in out of the manager
   reviews there are, ratings made final out of the people in the period, and ratings answered out of the ones made final. The
   percentage is the average of the four, so a form coming in moves it and pressing the move does not. A stage with nothing to
   count yet is empty, never drawn full. Somebody who may not see the company's figures sees the bar by stage alone. While somebody still owes a form it says _"... still to send"_ and
   offers **Remind**, and the move waits in the **More for this period** menu. When nobody owes anything it says
   _"Everyone has finished this stage"_ and offers **Move to score review**.
3. Press **Move to score review**. The question **Move to score review?** says what the move does. Press **Move it**.

> 💡 Nothing opens or closes for managers. Reviews not yet sent can still be sent after the move, and nothing is
> shared with anybody until the results are published (step 31). What changes is the stage everybody sees, the
> **Change the score** item on the **Scores** tab (step 26) and the prompt on a manager's **Waiting on you**. The toast
> says as much: _"Reviews not yet sent can still be sent. Nothing is shared until you share the results."_

> ⚠️ The question ends _"Nobody can add or agree objectives for this period from then on. It cannot be moved back."_
> Both halves are true: the server refuses a new objective once the period is past self-review, and refuses to go
> back to an earlier stage.

> 💡 The prompt waits for this stage; the act does not. A manager's **Waiting on you** lists
> _"... rating is written and not final"_ only once the period is at score review, but **Make it final** works at any
> running stage, from **Reviews you have written** (step 28).

#### 25. Optional: check the scores for fairness

Before moving anything, look at how the scores fall. The fairness check compares scores across groups of people and
across managers, and lists the individual scores that sit far from the evidence behind them. Only its decisions
change anything.

|                |                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/fairness`, or `/performance/periods/{id}/fairness`                                                                      |
| **Who**        | Whoever holds the "See the fairness check" permission. Changing a score or sending a review back also needs "Change company settings" |
| **Click**      | **Fairness check**, in the Performance menu or in **More for this period**, then a tab                                                |
| **You'll see** | Three tabs, **Groups**, **Managers** and **People to review**, and a **This period** and **Last 3 periods** switch on the first two   |

- The **Fairness check** row in the Performance menu is greyed out until the company has an appraisal period, and opens
  on the period in play, with an **Appraisal period** picker when there is more than one. A period's own page links to
  the same check: an icon in its header carrying the number flagged, or **Fairness check** in **More for this period**
  when nothing is flagged.
- **Groups** has a card for each way of grouping people where a gap was found (gender, age, time at the company, work
  location, contract type, department): a dot for each group's average, a faint line for its likely range, a line for
  the company's average, and an amber line naming each flagged gap. With nothing to show it says _"No gaps flagged"_
  or _"No scores yet"_. After scores are moved (step 26), **Score changes** counts the moves by group.
- **Managers** has **Average score given, by manager**, as an **Average** chart or a **Table** with **Manager**,
  **Rated**, **Average**, **Vs others** and **Spread**. A manager is flagged when their average sits far from the
  others', or when their scores barely vary. A manager who rated too few people is left out, and the card says so.
- An info icon beside the title says _"Scores are compared before the score review."_ and gives the rules: when a gap
  is flagged, that small groups are hidden, and that religion and state of origin are not checked.
- **People to review** opens first whenever anybody is flagged. Under **Below their record** and **Above their record**
  each person shows the size of their gap, a tick once decided and a clock while the manager has been asked (on a
  phone, a **Jump to a person** menu), and **Previous** and **Next** walk the list. A person shows their score, the
  evidence figure and the gap, a **Summary** written by the assistant where one is switched on (otherwise
  _"No summary available."_), the decision, and **See what this is based on**, which opens **Patterns that apply**,
  **What each side wrote** and **How the evidence figure is worked out**. The last is a small bar chart with one bar for each
  source that has a figure (**Objectives**, **Peer feedback**, **Previous periods**) and no bar and no line for a source that
  has none; with none at all the section is not there, because the headline already says "not enough evidence". A review
  with nothing to compare against carries no **Can't tell** badge beside its title.
- The decision is one of three. **Score stands** asks for an optional note, **Why it stands (optional)**.
  **Change the score** opens the dialog of step 26. **Send back**, in the **More for Chidi** menu, asks the manager to
  add the work or reconsider, starting from
  _"Please add the work this score is based on, or reconsider it before the score review."_
  **Reopen** takes a **Score stands** decision back.

> 💡 A person is in **People to review** when their score is 10 points or more above or below an evidence figure the
> manager did not set: targets, colleagues' feedback once at least 3 have answered, and earlier periods. Without a
> measured target or 3 answers the screen cannot tell, and says _"... more can’t be checked, not enough evidence."_

> ⚠️ Publishing waits for these decisions. Until every flagged score has been let stand or changed, the period's card
> offers **Review** and the server refuses to publish. A person who was sent back counts as undecided until the manager
> has sent again. A **Score stands** decision belongs to the score it was made on: if the score changes afterwards,
> the person is open again.

> 💡 **Groups** and **Managers** show averages only, and small groups are hidden so no figure traces to one person.
> **People to review** names people and shows each person's own score, so give the permission only to people who
> should read that.

#### 26. Move a score that is out of line

One manager scores generously and another scores hard. Score review is where that is corrected on the record, with a
reason, instead of in a corridor.

|                |                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Scores** tab, the **More for Chidi Nwosu** menu on a row |
| **Who**        | HR / Owner ("Change company settings")                                                      |
| **Click**      | **Change the score**, then **New score**, **Why** and **Save**                              |
| **You'll see** | The row shows the new score with **Moved from** and the earlier figure under it             |

1. Open the **Scores** tab. Its columns are **Person**, **Score** and **Sign-off**.
2. On the person's row open **More for Chidi Nwosu** and choose **Change the score**. The item is there only at score
   review, only for somebody who has a score, and only for somebody who may change company settings. For a score
   that was already moved it reads **Change the moved score**.
3. Type the **New score**, a whole percentage from 0 to 100, and **Why**. **Save** stays shut until the reason has at
   least 10 characters. The table reads a score out of 5 and the dialog works in percent: 0% is 1.0 and 100% is 5.0,
   so 50% is 3.0.
4. **Put it back**, offered once a score has been moved, returns the score to what the answers produced.

> ⚠️ The reason is kept with the score, and every move and every **Put it back** is added to a history. **Score changes**
> is that history: a card under the table, for somebody who holds the "See the fairness check" permission, drawn once
> something has been moved. It lists the latest 20, newest first, with **Employee**, **Score**, **By** and **Reason**.

> 💡 A moved score stands on top of its parts. The parts under it still say what the answers produced, and the moved
> figure sits above them with its reason. Nothing is worked out again from the parts.

> ⚠️ Move scores before making ratings final (step 28). Nothing stops a score being moved afterwards, and the person
> then reads the moved score without being told.

> 🛑 A published period cannot be changed. The server refuses a move, and a **Put it back**, once the results are shared.

#### 27. Optional: place people on the talent map

The talent map crosses how somebody did this period (across) with how far they could go (up), on a three-by-three
grid. How they did comes from their score. How far they could go is a judgement somebody records, with their name on
it. It is also called the nine-box.

|                |                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/nine-box`, from **More for this period**, then **Talent map** |
| **Who**        | HR / Owner ("Edit people")                                                               |
| **Click**      | **Place them**, answer for each person, or open a cell and press **Change**              |
| **You'll see** | People move onto the grid and the count on the banner falls                              |

The grid, row by row, with the name each cell carries:

|                             | Below what was agreed | Meets what was agreed | Above what was agreed |
| --------------------------- | --------------------- | --------------------- | --------------------- |
| **Ready for a bigger role** | Not yet delivering    | Growing               | Ready for more        |
| **Could grow here**         | Falling short         | Solid                 | Strong performer      |
| **Happy in their role**     | Needs a conversation  | Dependable            | Trusted specialist    |

1. In the period's header open **More for this period** and choose **Talent map**. It is there once the period has
   started. A cell shows its name, the faces in it and how many people it holds.
2. Press a cell that has people in it. A window titled with the cell's name opens with one line on what to do about
   it (for the top right cell, _"Plan their next role"_) and each person with **Change**. **Close** closes it.
3. Press **Place them** on the banner, which reads _"1 person isn't on the map yet"_ or "N people aren't on the map
   yet". It asks about one person at a time: "How far could Chidi Nwosu go?", with **Ready for a bigger role**,
   **Could grow in this role**, **Happy where they are** and **Skip for now**. The first answer asks for **Why** first,
   at least 10 characters, and then **Place them**. At the end the screen reads **Everyone is on the map**, with
   **See the map**.
4. **Change** opens one person: the three choices, **Why** for the first, **Save**, **Take off the map** and **Cancel**.

> 💡 Nobody is placed by default. Somebody with a score and no placement is counted on the banner and is in no box.
> Somebody with no score is listed by name under **No score yet**. Having no score is never read as a low one, and
> having no placement is never read as low potential.

> 💡 A manager can place somebody at the end of their own review (step 21), while the period setting
> **Managers say how far each person could go** is on. It sits on the period's **Settings** tab and can be changed only
> while the period is a draft. A placement belongs to one period.

> ⚠️ Only somebody who may see every employee's record can open the map. Anybody else reads
> _"The talent map covers everyone in the company, so it is only open to people who can see every employee's record."_
> A line manager has no map of their own team.

#### 28. Make a rating final

The most consequential button in the module. It turns a written review into the rating of record, and tells the
person.

|                |                                                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`. HR: the **Scores** tab, **Open** in the **Sign-off** column. The manager: **Overview**, **Waiting on you**, **Open it**                  |
| **Who**        | The manager who wrote the review, or HR / Owner ("Edit people")                                                                                                       |
| **Click**      | **Make it final**, then **Make it final** again in the question                                                                                                       |
| **You'll see** | The window becomes a statement that the rating is final, with **Done**. The header badge reads **Final**, and the manager's row moves to **Waiting on somebody else** |

1. Open the manager's review once it has been sent. A card at the top reads _"Ready to make final"_ with
   **Make it final**. A manager can reach their own review at any running stage too: **Overview**,
   **Reviews you have written**, **Open it**.
2. The question, **Make Chidi Nwosu's rating final?**, says the person _"will be told their rating"_ in the company's
   words and as a figure out of 5, _"as it stands now."_ That is the period's score, with any move from step 26 in it.
   Where the appraiser gave an overall rating of their own, the question adds that it _"stays with the review"_. It
   ends _"This cannot be changed."_
3. HR can write **Your recommendation (optional)**, up to 2,000 characters. The field says the person
   _"will read it with their rating."_
4. Press **Make it final**. The window becomes the statement. If the person has no sign-in it adds
   _"... could not be told in the app. Tell them yourself."_ Press **Done**.
5. The person is told: a notice, _"Your rating is final"_, in the bell and by email, which opens the review (step 29).
   Section 7 says where a company switches a notice off.

> 🛑 _"This cannot be changed."_ means there is no undo on this page. HR can still send the review back (step 30) until
> the period is published, which clears **Final** and **Acknowledged**, and nothing tells the person that a rating they
> were told is open again.

> ⚠️ While a manager's appraisal is with the person for a response (step 30b), HR is not offered **Make it final**. The
> card reads "Waiting for Chidi", then "Chidi has responded", and the button is back once HR closes the request. A
> forward reopens the review, so it can be made final only after the manager has sent it again. The manager who wrote
> the review is never told of a round, so for them the button stays, and a refusal says only
> _"This rating cannot be made final right now. Ask HR."_

> ⚠️ With several appraisers, in a period that counts the appraisers' overall rating, the server refuses until every one
> of them has sent. The refusal comes as a toast, **That did not work**, and names who is missing. When the last one
> sends, HR and the person's manager are told _"All appraisers have sent their reviews of ..."_

> 💡 HR's recommendation is part of what the person is told. It is saved in the same step that makes the rating final,
> so a rating is never told without it, and it shows as plain text under the rating with no heading of its own. A
> manager who makes their own rating final sees no box, because the server refuses a recommendation from anybody but
> HR.

#### 28b. Read the two reviews side by side

The review page is one record for everybody who may read it, and what it shows follows who is reading. Its **Answers**
tab is where the person's self review and the manager's review are read together, one question to a row.

|                |                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`, the **Answers** tab                                                                                   |
| **Who**        | The manager who wrote it, HR / Owner, and the person once the rating is final                                                      |
| **Click**      | **Answers**                                                                                                                        |
| **You'll see** | One card with a column for each review, **Self review** and **Manager review**, each headed with who wrote it and when it was sent |

The page has up to five tabs, and only those with something in them are drawn: **Rating** (step 28c), **Answers**,
**Work** (what was finished in the period, there when the company has Projects switched on or connected tools have work
to show), **HR** (the score against the evidence, for somebody who holds "See the fairness check" and is neither the
person nor the author) and, for HR, **Sent to employee** or, for the manager, **From HR** (step 30b). The page opens on
**Answers** while the manager's form is still being written, and on **Rating** after that.

- A question is matched across the two reviews by the question itself, never by its words or its place. One that only
  one side was asked reads **Not asked**, which is not **Not answered**. A question with a second wording for the
  manager is still one row, and each column says what its own side was asked.
- Sections are headings, in the order Settings gives. A subsection's name sits under them only while Use subsections
  is on.
- A comment sits under the answer it belongs to, in that person's column, labelled **Comment** and read in full.
  Nothing is drawn where nobody wrote one. A written answer that the form rates carries **Rating:** and the level in
  the company's words, or **Not rated**.
- Finished work the person pinned to an answer is a chip under it in the **Self review** column: the task's key and
  their own note, if they wrote one. The key opens the task where the server says this reader may open it, and is
  plain text otherwise. The **Manager review** column never carries pins.
- After the questions come an **Overall rating** row, only where the company asks for one or somebody gave one
  (**Not recorded** for an empty side), and a **Note** row (**Nothing added** where empty). Where only the manager's
  review is shown the note is called **Recommendations**.
- On a phone the two answers stack, each under its own label. Where the self review has not been sent, or cannot be
  read, the card shows the manager's review alone and says nothing about why.

> 💡 A comment never moves a score: _"A comment is read by people and never counts towards the score."_ A pin is the
> person's own selection, never the whole of what they did. The finished work is one tab away, under **Work**.

> ⚠️ The person reads these answers only once the rating is final. Then their own answers sit beside the manager's,
> and the manager's overall rating, where there is one, is a row in the card. The **Rating** tab gives them one answer
> and no working (step 28c).

#### 28c. Read what the score is made of

The **Rating** tab says what the rating is and where it came from, so a score can be explained to the person it is
about and, if it is challenged, to anybody else.

|                |                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`, the **Rating** tab                                                 |
| **Who**        | The manager who wrote it and HR / Owner, in full. The person, one answer only                   |
| **Click**      | **Rating**                                                                                      |
| **You'll see** | The rating in the company's words with its figure out of 5, and under it the parts of the score |

- Once the rating is final the headline is the period's score in the company's words and as a figure out of 5, such as
  "Meets Expectations · 3.1". Before that, a **Score** row heads the parts instead. One small line says who wrote the
  review and when it was sent and made final. The person's comment follows it, then HR's recommendation, both as plain
  text.
- The parts are grouped under **Results**, **Manager appraisal** and **Self appraisal**, each with a bar, its figure out
  of 5 and its weight. An info icon, **About this score**, names any part that was left out, with the server's reason,
  and says the others count for more than the company set: _"... weight and count for more than the company set."_
  One plain line says when the score was worked out on a department's own weights.
- **Score by section** lists **Recorded by the manager** and **Answered by the employee**: each section with a bar and
  a count of answers, or with the server's own sentence and no figure, for example _"Nothing recorded."_ A section is
  never drawn as 0%, and a written subsection reads
  _"A written answer is read by people and never counts towards the score."_
- **How the tiers counted** appears where the period uses tiers: the server's sentence for each section or question
  whose split was used, and under it each tier's share, what it counted for and how many answered, or
  _"nobody has answered"_ for a tier that was silent. A silent tier is never drawn as 0%.

> ⚠️ The person reads one answer, not the working. On their own review the headline is the period's score and the
> **Rating** tab shows none of the parts, the sections or the tiers. Those are for the people who decide.

> 💡 For a company that chose a retention period under Settings, **Appraisal scoring**, **Records**, a rating made
> final keeps the work as it stood that day, and the **Work** tab reads that record:
> _"Task titles are not kept in this record. Open a task to read it as it is now."_

### Phase F — the person answers: sign-off

A final rating is not finished until the person it is about has seen it. Nothing forces them to answer, and silence is
never read as agreement. Until they answer, the rating stays **Final** on HR's **Scores** tab and sits in the
manager's **Waiting on somebody else**.

#### 29. Acknowledge it

|                |                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`, from the notice, or from **Overview**, the card above the tabs, **Read it and answer**                                           |
| **Who**        | The person the rating is about                                                                                                                                |
| **Click**      | **I have seen this**, then **I have seen this** again in the **Acknowledge this rating** window. The comment is optional                                      |
| **You'll see** | The window closes and a toast reads **Acknowledged**. The header badge reads **Acknowledged**, and the line under the rating adds "acknowledged" and the date |

1. The notice, _"Your rating is final"_, says
   _"Open it to read your rating and mark that you have seen it. If you disagree, talk to HR, who can record it."_
   On **Overview** the same fact is a card above the tabs with a count such as "1 to answer" and one row for each
   rating, with no heading and no sentence of its own: the period and the rating, "Final on 5 Dec 2026 · from Adaeze Okonkwo", and
   **Read it and answer**.
2. On the review a line reads _"Your rating is final"_, with a small icon that explains
   _"This records that you saw it, not that you agree."_ and the button **I have seen this**.
3. The window **Acknowledge this rating** has one field, **Anything to add (optional)**, and **I have seen this**
   records it. **Cancel** leaves the rating unanswered.

> ⚠️ There is no button to dispute, for anybody. The notice says what to do instead (_"If you disagree, talk to HR, who can
> record it."_); the card on **Overview** no longer says it. The server will record a dispute
> from somebody who holds "Edit people", but nothing in the product sends one, so today that can only happen over the
> API. A review disputed before the button was removed still shows **Disputed**, with the person's words.

> ⚠️ One answer only. The acknowledgement is stored with its date and cannot be given twice: the server says
> _"This rating has already been acknowledged."_ Three states exist and are never confused: acknowledged, disputed
> (only on a review disputed earlier) and not asked yet, which is the common one.

> 💡 The person's comment sits as plain text under their rating, where the manager and HR read it. It is not in the
> notice. Whoever made the rating final is told _"... has seen their rating"_ and, where there is a comment,
> _"They added a comment. Open the review to read it."_

> 💡 HR sees the rating move from **Final** to **Acknowledged** in the **Sign-off** column of the **Scores** tab, and
> the manager's row leaves **Waiting on somebody else**.

#### 30. Optional: send one review back to be redone

The escape hatch. It reopens one review so one person can have another pass at it. Nobody else's review moves.

|                |                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **Scores** tab, the **More for Chidi Nwosu** menu on the row  |
| **Who**        | HR / Owner ("Change company settings")                                                         |
| **Click**      | **Send back**, then **Which review** where it is offered, **Why** and **Send back**            |
| **You'll see** | A toast reading "Sent back to Chidi Nwosu", and **Sent back** in the row's **Sign-off** column |

1. Open **More for Chidi Nwosu** and choose **Send back**. It is there for a running period, not a draft and not a
   published one, and not for a row that already says **Sent back**.
2. **Which review** is asked only once the manager's review has been sent: **Manager review** or **Self-appraisal**.
   Before that, it is the person's own review that goes back.
3. **Why** is required. **Send back** stays shut until it has at least 10 characters, and the server's sentence is
   _"Say why in a sentence. A review sent back with no reason is not feedback."_
4. Press **Send back**. The same dialog opens from **People to review** (step 25), with the reason already started.

> 💡 The author is told. Whoever owes the form gets a notice, in the bell and by email: _"HR sent your self-review back"_,
> or _"HR sent your review of ... back"_ for a manager's, with
> _"Open it to see what to change, then send it again."_ It opens that form.

> 💡 The notice does not carry the reason, because it is HR's feedback on somebody's work. The reason is one plain line
> at the top of the form, and again on the **Preview** where **Send it** is: _"HR sent this back on ... Their reason:"_
> and then what HR wrote, as written. Only the person who owes that form reads it. The person's other appraisers do
> not.

> ⚠️ It reaches finished work too. It clears when the review was sent and, if the rating was final or acknowledged,
> that as well, until the period is published. The review keeps the overall rating it was given, and nothing tells the
> person that a rating they were told is open again.

> 💡 It goes to the author and to nobody else. To put a manager's appraisal in front of the person it is about, for a
> comment or files that come back to HR, use step 30b.

#### 30b. Optional: send a manager's appraisal to the employee for a response

HR hands a manager's appraisal to the person it is about, for a comment, more information or files. The answer comes
back to HR, not to the manager, and HR decides what happens next. It sits beside step 30 and does not replace it. The
person's side is step 30c.

|                |                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/reviews/{id}`, the manager's review: **Send to employee** in the header, then the **Sent to employee** tab                                                                                |
| **Who**        | HR ("Change company settings")                                                                                                                                                                          |
| **Click**      | **Send to employee**, **Your note to Chidi**, **Send to Chidi**. Later, on the tab: **Forward to the manager**, **Send to Chidi again** or **Close this request**                                       |
| **You'll see** | A **Round 1** card with the status **With the employee**, then **Back with HR** once Chidi answers. HR's decision ends it as **Forwarded to the manager**, **Sent to the employee again** or **Closed** |

1. Open a manager's review that has been sent and is not final, and press **Send to employee**. The dialog,
   **Send to Chidi**, asks for **Your note to Chidi** (10 to 1,000 characters, counted) and offers two choices, both
   off: **Show Chidi the manager's rating**, only when the review carries an overall rating, and
   **Hold the score while it is with Chidi**. It says _"... is told when you send it. The manager is not told."_
   Press **Send to Chidi**.
2. When Chidi has answered (step 30c), a card above the tabs reads "Chidi has responded" with **Read the response**.
   On the **Sent to employee** tab the response and its files are on the round, each file with **Download**.
3. The open round offers three things. **Forward to the manager** opens the manager's review again, unsent, and tells
   them. HR chooses whether they also read the response and files, and may add **A note to the manager (optional)**.
   **Send to Chidi again** starts a new round, up to the company's limit. **Close this request** asks **Why? (optional)**,
   is confirmed with **Close it**, and leaves the appraisal as it was written.

> 💡 The manager is told nothing until HR forwards it. Sending and closing tell the manager nothing. On their own unsent
> review a card, "HR returned this review to you", with **Read HR's note**, comes before "Not sent yet", and the
> **From HR** tab shows HR's note above the person's response. The card goes once they have sent the review again, and
> the tab stays as the record.

> 💡 Holding the score is a choice made each time, and off by default. On, the score reads the manager's review as not
> yet sent while it is with the person: the manager appraisal part has nothing from it and its share goes to the other
> parts of that appraisal, never counted as nought. The server's sentence about it is drawn on the round. The hold ends
> when HR closes the round or sends it again without one. After a forward it stays until the manager sends again.

> ⚠️ While a round is open there is no **Make it final** (step 28), the old **Send back** (step 30) is refused for that
> manager review and the period cannot be published: the server says
> _"... with the people they are about for a response, or waiting on HR to decide what to do with one. Forward or close ..., then publish."_

> ⚠️ **Send to employee** is drawn only where the server says HR may send: a sent manager review that is not final, a
> running period, a person with a sign-in, no open round and the company's limit not reached. The limit is under
> Settings, **Appraisal scoring**, **Records**, **Times HR can send an appraisal to the employee**, from 1 to 5, and two
> where nothing was chosen. It counts each appraisal's rounds across its whole life, so a forward and a new send by the
> manager do not start it again. The page does not say which condition is missing, except on a round that is back with
> HR at the limit, which says _"... which is the most this company allows ..."_

#### 30c. Respond to a request about your appraisal, as the employee

When HR sends a manager's appraisal to the person it is about (step 30b), that person answers once, with a comment,
files or both.

|                |                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/review-rounds/{id}`, from **Overview**, **Waiting on you**, **Respond**                        |
| **Who**        | The person the appraisal is about                                                                            |
| **Click**      | **Your comment**, **Attach a file**, **Attach it**, **Send your response**, then **Send it**                 |
| **You'll see** | A toast, **Response sent**, then the response read only: "Sent on 5 Dec 2026." and _"It cannot be changed."_ |

1. The person is told by a notice, _"HR has asked for your comments on your appraisal"_. On **Overview** the row in
   **Waiting on you** reads _"HR asked you about your appraisal"_, with the period, a reference such as RR-4F2A91 and
   **Respond**.
2. The page is titled **A request about your appraisal**. **From HR** carries HR's note and, only if HR chose, the
   manager's rating in the company's words. Nothing else of the manager's appraisal is on it.
3. **Your response** has **Your comment**, up to 4,000 characters, counted, and **Attach a file**: up to two files,
   each uploaded as soon as **Attach it** is pressed. **Send your response** stays shut until there is a comment or a
   file, and the line beside it says _"Once you send it, it cannot be changed."_
4. The question **Send your response?** says _"It goes to HR, and you cannot change it after you send it."_ Press
   **Send it**.

> 💡 What the person reads is only HR's note and, if HR chose, the manager's rating. They do not read the manager's
> answers or closing note, whether the score is held, or what HR does next. HR and the manager, if they open this
> address, read _"This request is read on the appraisal it belongs to."_ with **Open the appraisal**.

> ⚠️ Files are PDF, JPEG, PNG or Word (.docx), up to 10 MB each and two at most. A text file or a HEIC picture is
> refused in the server's words:
> _"That file is not one this can hold. Attach a PDF, a JPEG or PNG picture, or a Word document."_ They are kept on the
> server, never at a public address, and every time somebody opens one it is written to the audit trail first.

> 🛑 The response is frozen when it is sent. The server refuses a second one:
> _"That request has already been answered. A response cannot be changed once it is sent."_

> 💡 If HR closes the request before the person has answered, they are told _"HR closed your request"_ and the page
> reads _"You did not send a response, and nothing more is needed from you."_

### Phase G — close it out: publish, then read what the period actually said

#### 31. Publish the results

Publishing is HR's last act on a period. It lets every person read the manager review written about them, it fixes who the period marked, and it cannot be undone.

|                |                                                                                                           |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                                               |
| **Who**        | HR / Owner (Change company settings)                                                                      |
| **Click**      | **Publish**, then **Publish** again in the question _"Publish the results?"_                              |
| **You'll see** | A toast headed with the period's name and "published", and the period under **History** on `/performance` |

1. Move the period to **Score review** (step 24). **Publish** is offered at that stage and no other.
2. Settle what is waiting. A score the fairness check flagged needs a decision first (step 25), and a review that is out with its person must be forwarded or closed (step 30b).
3. Look at the card at the top of the period page. With nobody still owing a form it reads **Ready to publish**, with **Publish** beside it. While forms are still owed it reads _N still to send_ with **Remind** (step 19), and **Publish** waits in the **More for this period** menu.
4. Press **Publish**. The question says what happens: _"Everybody in ... will be able to read what their manager wrote about them. This cannot be undone, and anybody with no score finishes with none."_
5. Press **Publish** again. Each person with a sent manager review is told once (section 7).

> 💡 Publishing also fixes who the period marked and, where the score includes Tasks done, each person's count of finished tasks. Somebody who leaves later, or a task that is reopened later, never changes a published score or who is in its report.

> ⚠️ Read the names the toast gives you. A form nobody sent does not stop publishing, because people leave mid-period. But a person with no score finishes with none, and the toast names them: _2 people finish with no score: Ngozi Eze, Musa Ibrahim._ Without any, it reads _"People can now read what their manager wrote about them."_

> ⚠️ Two things stop it, and the server's own sentence appears in a toast headed **That did not work**. One is a flagged score still waiting for a decision (_"... a decision: let it stand, move it, or ask the manager."_). The other is a review out with the person it is about (_"... with the people they are about for a response, or waiting on HR to decide what to do with one."_), and that sentence ends by telling you to forward or close it, then publish. Somebody who does not hold **See the fairness check** is not shown the first beforehand, so they meet it as a refusal.

> 🛑 The stage cannot move back. After publishing, the **Settings** tab and the rename pencil are gone from the period, and no stage move is offered. The period's questions, weights and appraisers stay as they were, as a record.

#### 31b. Optional: end a period before score review

Publishing is offered at **Score review** and nowhere earlier. **End early** is the same act reached sooner, for a period that has to end now: it publishes from what has been sent and leaves out what has not.

|                |                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`                                                                         |
| **Who**        | HR / Owner (Change company settings)                                                                |
| **Click**      | **More for this period**, then **End early**, then **End and publish**                              |
| **You'll see** | The question _"End ... now?"_, then a toast headed with the period's name and "ended and published" |

1. **End early** is in the menu while the period is at **Self-review** or **Manager review**. At **Score review** the step is **Publish** (step 31). Before the start and after the end there is nothing to end.
2. The question says what it does. First: _"This publishes the results now, from what has been sent. It cannot be undone."_ Then who has not sent everything, for example _"3 people have not sent everything they owe. Their forms that are not sent are left out. Nobody can fill them in after this, and they count towards nobody's score."_ A reader who cannot see who owes what is told that any form not sent by now is left out, and no number is given. Last: _"Everybody whose manager has sent a review is told it is ready to read. Anybody with no score finishes with none."_
3. **End and publish** publishes. It is the same act as **Publish**, so everything in step 31 is true of it: the same notices, the same toast naming who finishes with no score, and no way back.
4. The server can refuse, and its sentence appears in red inside the question, which stays open. A flagged score nobody has decided on stops it before score review: _"The fairness check flagged 2 marks. Move the period to calibration and decide on each one before publishing."_ Decide those (step 25), or move the period on (step 24), then end it.

> ⚠️ A form nobody sent is left out, never deleted. It stays on record as not sent, counts towards nobody's score, and drops out of everybody's list of things to do, because nobody can send it once the period is published. The people who owed it get no reminder either.

#### 31c. Optional: archive a period, and get it back

An archived period leaves the list of periods and nothing else changes. It is for an old period, or a draft that was started for a test and dropped.

|                |                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`. The list of them is the **Archived** tab of the periods on `/performance`     |
| **Who**        | HR / Owner (Change company settings)                                                                       |
| **Click**      | **More for this period**, then **Archive period**, then **Archive**                                        |
| **You'll see** | A toast _"... archived"_, and on the period an **Archived** word, the date and a **Restore period** button |

1. **Archive period** is offered for a draft that was never started and for a period that has been published. A running period is not offered it: end it first (step 31b), then archive it. The server says the same to anything that asks: _"... is still running, so it cannot be archived. End it first (publish its results), then archive it."_
2. The question says what it does: _"It leaves the list of periods and nothing else changes. Its forms and scores are kept, a link to it still opens it, and you can restore it from Archived on the Periods tab."_
3. After it, the period is gone from **Open** and **History** and from the picker on **Results** (step 32e). It is under **Archived**, a third tab for people who can change company settings. Anybody else does not see the tab.
4. A link to it still works: its page, its report, and each person's own history, which still counts it. Only the list changes.
5. **Restore period** is a button on the period. It brings it back at once, with no question, and the toast reads _"... is back in the list"_.
6. An archived draft cannot be started until it is restored (_"... is archived. Restore it before you start it."_) and has no **Delete period**. Its name stays taken: making or renaming another period to that name is refused with _"... already exists in the archive. Restore that period, or choose another name."_

#### 32. Read the period report

The report answers "how did the period come out". It is one page for the whole company, read afterwards by somebody who has to explain a decision.

|                |                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/report`                                                                                                                                               |
| **Who**        | HR / Owner (Edit people). Anybody else sees _"This page covers the whole company"_ and a button **Your own rating**                                                              |
| **Click**      | **More for this period** on the period page, then **Report**                                                                                                                     |
| **You'll see** | **Report**, with the stage beside the title, and the tabs **Scores**, **Parts of the score**, **Appraisers** and, when anybody needs following up, **To follow up** with a count |

**Scores** has three things.

- **By department**: a row for each department with **People**, **With a score** (_3 of 4_) and **Average**. A department where nobody has a score reads _No scores yet_.
- **Top performers**: the five highest scores, each name linking to that person's page (step 32b).
- **The spread of scores**: a column for each of the five bands, then a line for each band with the range it covers, what it means, the people in it, and _2 of 5_, which is out of the people who have a score.

**Parts of the score** is a table with a row for each part that carries a weight, and for each section of the company's own that does: **Weight**, **Counted for** (_3 of 4_), **Average for those people** and **Left out because**. It reads _Nothing to average_ where nobody counted and _Nobody left out_ where everybody did. Each exclusion is the server's sentence with how many people it applies to, for example _"They manage nobody, so leadership is not rated for them."_

**To follow up** holds up to four lists, each headed with how many are on it: **No score**, **Written**, **Final** and **Disputed**. Each person has the server's sentence and **Their trend**, which goes to step 33. **Disputed** adds what the person wrote and **Open the rating**. A list with nobody on it is not drawn, and the tab is absent when all four are empty.

> 💡 Where some department's weights differ from the company's, one plain sentence sits above **Scores** and **Parts of the score**, in the server's words. It says scores are less comparable across the departments it names, and it ranks nobody.

> ⚠️ **To follow up** is the list of what stops a period from being finished. Its sentences are the server's, for example _"... has not acknowledged or disputed their rating yet."_ and _"... review has been written but not finalised, so they have not been told their rating."_ A few of these sentences still say "mark" and "cycle", because the server writes them.

> 💡 Every figure has its own population beside it. The average is over the people who have a score and never over everybody, and a figure with nothing behind it reads in words, never as 0%.

#### 32b. Read one person in one period

This is the page to open to explain a result: everything about one person's appraisal in one period, on one page, without the answers themselves.

|                |                                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}/people/{employeeId}`                                                                                                                             |
| **Who**        | HR / Owner (Edit people), the person's direct manager, an appraiser assigned to them in this period, and the person themselves once their rating is final                   |
| **Click**      | A person's name in the **Scores** table, in **Top performers**, in the **People** table (step 32c) or in an appraiser's drawer (step 32d)                                   |
| **You'll see** | Four figures (**Score**, **Sign-off**, **Appraiser**, **Objectives**), then **How the score is made up**, **Forms** and, where anybody wrote anything, **What was written** |

- The title is the person's name, with their job title and department and a badge such as _Stage: Score review_. **Appraisal history** at the top goes to step 33.
- The server decides who may open it and its own sentence is shown when it refuses. A person who opens their own page before their rating is final is told so, in the server's words.
- Nothing on the page works out a score. **Score** reads _Not recorded_, with _Nothing was recorded to score._ beneath it, where nothing counted. **Sign-off** reads _Nothing to sign off yet_ until a manager review is written, then **Written**, **Final**, **Acknowledged** or **Disputed** with the day. **Objectives** reads, for example, _2 agreed_ with _1 not agreed yet_ under it.
- A score moved in score review has one line above the breakdown with where it started, where it ended, who moved it, when and why, for example _Moved from 3.1 to 3.4 by Amara Nwachukwu on 14 Nov 2026._ and then the reason.
- **How the score is made up** is the list of parts (step 3), then **Score by section** (**Recorded by the manager** and **Answered by the employee**), then, only where the period uses tiers and a figure was combined across them, **How the tiers counted**. A department's own weights add one sentence when they differ from the company's.
- **Forms** lists the person's own self review first, then each appraiser's manager review by name. Each row says where it stands (**Not sent**, **Sent**, **Final**, **Acknowledged** or **Disputed**), the day it was sent, **Overall rating** where that appraiser gave one, and **Open**. **Peer feedback** is counted (_2 of 3 sent_) and its row says **Colleagues are not named**.
- **What was written** gives the closing note of each form, labelled for example _Adaeze Okonkwo, recommendations_ or _Chidi Nwosu, own note_, and what the person said when they acknowledged their rating (_Their comment on the rating_) or disputed it (_Their reason for disputing the rating_). It is not drawn when nobody wrote anything.
- The score and the forms are two reads that can fail apart. A forms list that could not be read says so in its own card and leaves the score where it is. It never reads _No form has been written about them in this period._ unless that is the answer.

> 💡 When a figure was combined across tiers of appraiser, **How the tiers counted** says so in the server's words, for example: _Core is split across Manager 30%, Team lead 30% and Management 40%. Team lead has not answered, so its share is spread over Manager and Management, in proportion to their own._ Under it each tier's share is listed, what it counted for once a silent tier dropped out, and how many answered (_Team lead 30% · nobody has answered_). A tier nobody answered is a line that says so, never a 0%.

> ⚠️ The answers are not copied here. They are one click away on the review, because a second copy of a form drifts until it shows a question the form has stopped asking.

#### 32c. List everyone in a table, search it, narrow it and save it

|                |                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/periods/{id}`, the **People** tab, then **Table**                                                                               |
| **Who**        | HR / Owner (Edit people reads the whole company). **Export** also needs the **Export** permission                                             |
| **Click**      | **Table**, in the switch at the end of the controls the tab opens with (**Cards** is where it opens)                                          |
| **You'll see** | One table of everybody in the period: **Person**, **Department**, **Appraiser**, **Self review**, **Manager review**, **Score**, **Sign-off** |

The **People** tab is there once the period has started. The switch between **Cards** and **Table** is drawn when the period has people in it.

- **Cards** opens department by department, leading with who still has something to send. Two buttons, **Waiting** and **Everyone**, each with a count, narrow the list, and **Find a person** searches it. A department card says _2 of 5 still waiting_ or _5 people, all in_ and opens in place, with **All departments** to go back. A person opens to _Their own review_ and _Review by Adaeze Okonkwo_, each with **Sent** where it is, and **Open**.
- **Table** is the whole list on one grid. It is the same people from the same reads, so switching never changes who is there.
- **Search people** finds a person by name, job title, department or appraiser. **Filters** narrows by **Department** (_Every department_ to _No department_), **Reviews** (**All**, _Still to send_, _All sent_), **Sign-off** (**Any**, _Nothing to sign off yet_, **Written**, **Final**, **Acknowledged**, **Disputed**) and **Rating** (**Any**, each band that is present, and _Not recorded_).
- Each filter that is narrowing the list is a chip outside the panel, and the count above the table says how many people match (_3 people match_). **Clear all** appears once more than one is applied. A search that finds nobody reads _Nobody matches that_ with **Clear the filters**.
- The headings **Person**, **Department**, **Self review**, **Manager review** (by how much is still to send) and **Score** sort. **Appraiser** and **Sign-off** do not.
- A person nothing was recorded for reads _Not recorded_ and is last whichever way **Score** is sorted. Nothing recorded is never the lowest score. The name opens their page (step 32b).
- On a phone each person is a card with the same facts.
- **Export** saves what is on the screen: the rows as searched, filtered and sorted, with the columns Name, Job title, Department, Appraiser, Self review, Manager review, Score out of 5, Rating and Sign-off. A score is a number out of 5 and a person with none is an empty cell. The file is named for the period, for example `h2-2026-appraisal-people.csv`.

> ⚠️ The server is told before the file is made, and records how many rows are in it and that it carries names. If it refuses, no file is made and the toast headed **Nothing was downloaded** gives the server's sentence. The button is not on the page without the **Export** permission.

> 💡 A name that begins with `=`, `+`, `-` or `@` is saved as text, so it cannot run as a formula when somebody opens the file.

#### 32d. Read how each appraiser did

Read this table to see how many reviews each appraiser has sent, what they gave, and how the people they appraise scored. It has its own search, sort, drawer and export.

|                |                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/performance/periods/{id}/report`, the **Appraisers** tab                                                                                                                           |
| **Who**        | HR / Owner (Edit people). **Export** also needs the **Export** permission                                                                                                            |
| **Click**      | **Appraisers** on the report (step 32)                                                                                                                                               |
| **You'll see** | A row for each person who was given an appraisal: **Appraiser**, **People**, **Reviews sent** (_3 of 5_), **Final**, **Average overall rating** and **Their people's average score** |

- Before the period starts the tab reads _Nobody has been given an appraisal yet_ and _Appraisals are handed out when the period starts._
- **Search appraisers** finds an appraiser by name or job title, or by the name of somebody they appraise. **Appraiser**, **People**, **Reviews sent**, **Average overall rating** and **Their people's average score** sort. An appraiser with nothing to sort on is last whichever way a column is sorted.
- Each average says what it is the mean of in a hover (_The mean of 4 ratings_). It reads _Not rated_ or _Not scored_ where there is nothing to average, never a nought.
- The name opens a drawer with each person they appraise: whether they sent the form (**Sent** or **Not sent**, with the sign-off), the overall rating they gave, the person's score, a link to the person's page (step 32b) and **Open** for the review itself. An appraiser who has since left reads _Has left_ beside their job title.
- **Export** saves the table as searched and sorted, with the columns Appraiser, Job title, People, Reviews sent, Reviews final, Average overall rating and Average score out of 5. The file is named for the period (`h2-2026-appraisal-appraisers.csv`) and follows the same rule as step 32c: the server is told first.

> ⚠️ The two averages are two different figures and neither is a verdict on the appraiser. **Average overall rating** is the mean of the overall ratings the appraiser sent. **Their people's average score** is the mean of the scores of the people they appraise who have one. A team that scores high is not proof of a generous manager.

#### 32e. Read how the whole company came out, on one page

|                |                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/results`                                                                                                    |
| **Who**        | HR / Owner (Edit people). Anybody else sees _"This page covers the whole company"_ and a button **Your own rating**       |
| **Click**      | **Results**, in the sidebar under Performance, or **Results** in the header of a period (below)                           |
| **You'll see** | **Results**, a picker for the period, **Full report**, three figures, then **By part of the score** and **By department** |

1. It opens on the latest period whose results have been shared, or on the newest running one when none has. The picker beside the title offers every period that has started and is not archived, and a link ending `?period=` opens on the one it names. A company with nothing started reads _"No results yet"_.
2. Three figures. **Company average**, out of 5, with how many people it is over. **People with a score**, for example _3 of 4_, with how many have none. **Where the period stands**. A period nobody has a score in reads _No score yet_, never an average of nothing.
3. A running period carries one line: _"This period is still running, so these averages move as reviews are sent and made final."_
4. **By part of the score** is a bar for each part that carries a weight, out of 5, with how many people it counted for, for example _Delivery (12 of 14)_. A part that counted for nobody reads _Nothing recorded_ on an empty dashed track, never a bar at 0.
5. **By department** is a bar for each department, A to Z, with how many of its people have a score, for example _Finance (2 of 3)_. Nobody is ranked above another. A department where nobody has a score reads _Nothing recorded_. People with no department are listed last as _No department_.
6. **Each part of the score, by department** is closed until opened. It is a table of every part against every department, with an **Overall** column. A cell where nothing counted is a dash.
7. **Full report** goes to the period's own report (step 32), which has the same figures in more detail, and the names.
8. From a period: open it from **Open** or **History** on the Performance page, then press **Results** in its header. The page opens on that period, with it already chosen in the picker. The button is there once the period has started, for anybody who holds **Edit people**, and it is not there for a draft, which has no scores, or for a period that has been archived. Those two are left out of the picker, so a link to them would open on a different period under this one's name. A period that has been archived keeps its report, in **More for this period**.

> 💡 Every average is of scores the server already worked out, over the people who have one. Nothing here scores anybody, and a person with no score is counted as having none and left out of every average. Where some department's weights differ from the company's, one plain sentence in the server's words says the averages are less comparable across those departments.

#### 33. Read one person across every period

The history is one person's appraisals across every period, newest first, as one card each. It is what makes appraisal more than a form once a year.

|                |                                                                                                                                                                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/performance/history/{employeeId}`                                                                                                                                                                                                                                                                                     |
| **Who**        | HR / Owner (Edit people), the person's direct manager, and the person themselves                                                                                                                                                                                                                                        |
| **Click**      | **Their appraisal history** on the person's record (`/people/{id}`; **My appraisal history** on your own), **Previous scores** on a review (**My previous scores** on your own), **Appraisal history** on the person's page in a period (step 32b), or **Their trend** in the report's **To follow up** lists (step 32) |
| **You'll see** | The person's name with their job title and department, then a card for each period                                                                                                                                                                                                                                      |

1. Read a card. It has the period's name, a line such as _Due 31 Dec 2026 · Final_ (the due date and how far the period got, in the one word each stage has: Self, Manager, Final or Acknowledged), and the score in words, for example _Meets Expectations · 3.1_, or _No score yet_.
2. Open a card that has a breakdown. A drawer opens with the period's name and the same line, then the parts of that score: the part, a thin bar, the score out of 5 and the weight it carried. Where the period was scored on the weights it started with, it says so: _"This period was scored with the weights it started with. Changing the company's weights later does not change it."_
3. A person nobody has appraised yet reads _No appraisal period has covered them yet_.

> 💡 The page holds up to twelve periods, newest first. A period where nothing was recorded reads _No score yet_ and is never drawn as a zero.

> ⚠️ The person themselves sees only final scores, and a line above the cards says how many are held back: _1 cycle is not shown because your rating for it is not final yet. You will be told when it is._ They read a score when it is final and not before, so a provisional figure never reaches them. Their manager and HR read every period.

> 🛑 An appraiser who is not the person's manager cannot open this page, even for a period they appraised, and neither can a department head who is not their manager. Appraising somebody in one period is not permission to read every period.

#### 33b. Find a person's finished work

There is no page that lists a person's whole work record, and the history page above is scores only. What a person finished on the project boards is read in the places below, and each needs Projects to be switched on for the company.

|                |                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | A review (`/performance/reviews/{id}`), the answering window, an objective, and `/projects/team`                                       |
| **Who**        | The person, whoever leads them, HR, and anybody assigned to appraise them in that period. Anybody else is shown nothing, not a refusal |
| **Click**      | **Work** on a review, **Your work** in the answering window, **Completed work** on an objective, **Completed** on **Team tasks**       |
| **You'll see** | A list of finished tasks, never a score                                                                                                |

- A review has a **Work** tab, which lists what the person finished in the period. In the answering window the same list is behind **Your work** (for a manager it carries the person's first name, for example _Chidi's work_).
- Each row has the task's key and title, then a line such as _Finished 3 Sep · On time_, with **Personal** for a task from somebody's own list and _Set by Adaeze Okonkwo_ where somebody else made it.
- **Completed work** is a closed section under an objective, on **Objectives** and on the **To agree** tab. It lists the finished tasks people linked to that objective, grouped by person for a team objective.
- **Team tasks** (`/projects/team`) has a switch with **Open work** and **Completed**. **Completed** reads what each person finished over a **Week**, **Month** or **Quarter**, a person at a time, and you step back and forward with the arrows. HR open on **Completed** and can narrow to one **Person**.

> 💡 A finished task is evidence to read beside the answers. It is never graded and never changes the score. Behind the info icon beside the list it says so: _"For reading beside the answers; it does not change the score."_

> ⚠️ A short list is not a short record of work. The same info icon says: _"Only what was tracked in Projects is here, not meetings, mentoring or work done elsewhere, so a short list is not a short record of work."_ A person with nothing recorded reads _Not recorded_.

> 💡 For a company that chose to keep it, a rating that is final reads the list as it stood on the day it was made final, with each task's key and no title. That is set under **Records** in Settings, Appraisal scoring (step 3).

#### 34. Start the next one

Back to step 4. Phases A and B are mostly done: the company's settings stay, and a new period can start from the questions of the last one.

|                |                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------- |
| **Where**      | `/performance`                                                                           |
| **Who**        | HR / Owner (Change company settings)                                                     |
| **Click**      | **New appraisal period** in the page header                                              |
| **You'll see** | A question to a screen, ending in **What should people be asked?** and **Create period** |

1. Press **New appraisal period**. The first question is **Which period is this for?** (step 4).
2. At **What should people be asked?** the first choice is **Use the questions from** followed by the name of the latest earlier period that has questions. It is chosen for you. **Use our standard questions** and **Write our own questions** are the other two.
3. Press **Create period**. The period is a draft. With either of the first two choices it opens on its page; with **Write our own questions** it opens on `/performance/periods/{id}/questions`. Start it when its **Get ready** list is done (step 16).

> 💡 The earlier period stays exactly as it was. Scores belong to a period, not to a person's year, and a period that has started keeps the weights and the questions it started with.

> ⚠️ A copied question starts as HR's own question in the new period, whoever wrote it, and a new period starts with answer comments off. A question that was the answer to a subsection is read again from the subsection as it is now, and one whose subsection has since been switched off is left behind. The wizard does not list what was left behind, so read the **Questions** tab of the new period before you start it.

---

## 5. The same period, from four seats

Nobody does every step. Here is the whole of each seat's job, so you can hand somebody one card and nothing else.

### The employee: every account that can sign in

Sees **Overview**, **Objectives** and, while appraisals and **Use subsections** are on, **Competency ratings** under Performance. Never sees the list of periods, the register or the report. The **This period** tab on the Overview shows only the period that is running.

1. Write your own objectives on **Objectives** and press **Send to be agreed** (steps 9 to 14).
2. When a period starts, your form is under **Waiting on you**. Press **Fill it in**, or **Start** or **Continue** on the **Your appraisal** card. Answer, read the **Preview** and press **Send it** (step 17).
3. If HR sends your manager's appraisal to you, it shows as **HR asked you about your appraisal** with **Respond** (step 30b).
4. When your rating is final, a card with a count such as "1 to answer" appears above the tabs. Read it, then press **I have seen this** (step 29). There is no button to dispute it: the notice says to talk to HR.
5. Later, read what was said about you under **What was said about you**, and your scores over time under **My appraisal history** on your record (step 33).

> 💡 Everything you owe is on the Overview. **Waiting on you** reads _"Nothing needs you"_ when nothing is waiting there, but a final rating you have not answered is the card above the tabs, so look for that card too.

### The line manager: anyone with people reporting to them

Not a role. It follows from who is recorded as reporting to you. Beside the plain **Employee** role, the top bar and your profile show a **Line manager** badge for somebody who has people reporting to them. Everything above, plus:

1. Agree your reports' objectives on the **To agree** tab of **Objectives**, or **Decline** them with feedback (step 15).
2. While the period is at self-review or manager review, the **Your team** list on the Overview shows where each report's appraisal stands. A report who has not sent their self-review has **Remind** (step 19).
3. Write a manager review of each report and record their competency levels (steps 21 and 22). Your review waits for their self-review: until they send it, the form says **Sending is not open yet.**
4. Press **Make it final** on each review once it is sent (step 28).

> ⚠️ Being a department head widens who you lead: you agree the objectives of everybody in your department, not only your direct reports, and the finished work you can read widens with it. It does not open their reviews or their history. Those follow the reporting line and the appraisers assigned to a period, and a wider read needs **Edit people**. A department head is also given as appraiser anybody in their department with no manager recorded (step 16).

> ⚠️ The **Departmental Lead** role does not change this. Its permissions are about leave, basic record details, starting an exit and equipment, and carry nothing in Performance. Heading a department gives somebody the role by itself. Handing it to somebody by hand gives them the leave and equipment rights and nothing here.

### HR / Owner: runs the exercise

Holds **Change company settings** to set up, start and publish, and **Edit people** to read every score. The Owner and HR manager roles hold both. Sees the same three doors as everybody, plus **Who appraises whom** where the company has switched on more than one appraiser for a person, and **Fairness check** for somebody who holds **See the fairness check**. Both extra doors are dimmed while the company has no appraisal period at all, with the hover _"Opens once your first appraisal starts."_ A draft period is enough to open them. Who appraises whom is also in the **More for this period** menu of every period. Opens on the period cards, not on **Waiting on you**.

1. Once: the scale, the parts of the score, the sections, the departments and the switches (steps 1 to 3e).
2. Per period: **New appraisal period**, add the questions, decide who is appraised, start it (steps 4 to 8 and 16).
3. While it runs: **Remind**, and move the stage with **Move to manager review** and **Move to score review** (steps 19, 20 and 24).
4. At score review: the **Fairness check** if you hold **See the fairness check**, **Change the score** where one is out of line, **Send back** a form, and place people on the **Talent map** (steps 25 to 27).
5. At the end: **Publish**, then **Report** (steps 31 and 32).

> 🛑 Three acts are one-way and all of them are HR's: **Start it**, each stage move (**Move it**) and **Publish**. Nothing takes a period backwards.

### A colleague: asked for feedback

Not a role. Anybody can be asked, once, about one person.

1. A form appears under **Waiting on you**, as a row such as _Peer feedback · Ngozi Eze_ with **Fill it in** (step 23).
2. Answer it and press **Send it**. That is the whole of it.
3. Your answers reach the person with no name attached, and only once three people have answered.

> 💡 The form says it at the top and again once it is sent: _"This is anonymous. Nobody is told who wrote it."_ The person's Overview says _"Anonymous. No name is attached to an answer."_ Nobody is shown who wrote what, HR included.

---

## 6. Things that will surprise you

Every one of these is deliberate. If you are demonstrating the product, several are worth pointing at on purpose, because they are the arguments the module is built on.

| What you will notice                                            | Why it is like that                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People are told in the app, and by email where email is set up. | A notice says that something happened and where to read the details. It never carries what a person wrote. Each kind has its own **Email** and **In app** switch in Settings, Notifications (step 3e). Section 7 lists every notice.                                                                                                                                                                                                                                       |
| An empty figure is blank, never 0%.                             | _Not recorded_ on the **Scores** table and on a person's page, _No score yet_ on a history card, _Nothing to average_ in the report, _Not rated_ and _Not scored_ on the **Appraisers** tab. A zero would claim somebody performed at nothing, which is a different fact from nobody having looked: _"Nothing was recorded against this, so it is left out rather than scored 0."_                                                                                         |
| Leadership is missing for most people.                          | It is rated only for people who lead others: somebody reports to them, they lead a team or they head a department. For everybody else it is left out and the other parts share its weight. Where a figure exists for somebody who leads nobody, the page says _"Leadership was rated, but nobody reports to them and they do not lead a team or head a department, so it is left out of the mark. Record who they lead and it will count."_                                |
| A part can count for more than you set.                         | When other parts have nothing to count, the rest share their weight. One tooltip beside the parts says so, for example _Delivery against objectives, Leadership and Self-assessment were left out, so the other parts share their weight and count for more than the company set._ and each part that counts for something else says _Set at 40% by the company._                                                                                                          |
| You cannot agree your own objective.                            | Whatever you hold, your own never appears in your own **To agree** queue, and the server refuses with _"You cannot agree your own objective"_. The person who proposes something is not the person who signs it off. An Owner needs a second administrator to agree theirs.                                                                                                                                                                                                |
| An agreed objective cannot be edited.                           | **Edit** and **Add a target** are no longer in its menu, and the page says _"It is fixed. Progress still moves."_ **Reopen the objective** is the only way through. It needs a reason and records who reopened it and when.                                                                                                                                                                                                                                                |
| A declined objective can be edited and sent again.              | **Decline** needs feedback and sends the objective back. The owner changes it from **Edit and resend**. Until it is agreed again it takes no readings: _"It was declined, so it takes no readings until it is agreed. Edit and resend it to change it."_                                                                                                                                                                                                                   |
| A target nobody has read is not a target at 0%.                 | A target added with no current value reads _Not recorded_ and is left out of the objective's progress until somebody types a first reading. An objective with nothing read shows _No reading yet_ instead of a percentage. Typing the starting figure counts as a reading.                                                                                                                                                                                                 |
| Only a manager says a milestone is done.                        | A _Done or not done_ target has no number to type, and the person whose work it is never sees **Confirm**. The server refuses with _"You cannot confirm your own measure."_ Until it is confirmed it counts as not done.                                                                                                                                                                                                                                                   |
| Changing the weights does not move a running period.            | A period keeps the weights and the structure it started with, so a score somebody was told in March does not quietly become a different score in June. The server says _"The weights were fixed when this period started."_ Changes to the parts, the sections and a department's own weights apply to periods that have not started.                                                                                                                                      |
| **Make it final** is not only for score review.                 | It is on a manager's review as soon as the review is sent, at any stage. The Overview waits until the period reaches score review before it asks: then the row for the review says _"The scores are being reviewed. Making it final tells them their rating, and it cannot be changed after that."_                                                                                                                                                                        |
| A manager cannot press Send until the person has sent theirs.   | Their self-review is meant to inform the manager's, so **Send it** stays shut and the form says **Sending is not open yet.** on the first page and on the **Preview**, with the reason. Answering is never blocked. It opens when the person sends theirs, when the due date has passed (on the due day itself **Send it** is still shut), when the person has no self-review in the period, or when the appraiser holds **Edit people** (step 21).                        |
| There is no overall rating unless the company asks for one.     | A form is its answers, and the score comes from them. **Ask for an overall rating at the end of each appraisal** under **Rating names** is off by default and is read when a form opens. In a period that weights Manager appraisal, a manager's form asks for an overall rating and needs one whatever the switch says.                                                                                                                                                   |
| The rating a person reads is the period's score.                | On a final review the headline is the score, in words and as a figure, for example _Meets Expectations · 3.1_. A manager's own overall rating, where one was given, is theirs and sits beside it (_you rated Exceeds Expectations_ under **Reviews you have written**). It is not what the person is told.                                                                                                                                                                 |
| Peer feedback appears only after three people answer.           | With fewer, the person's Overview says _Peer feedback appears once 3 people have answered._ With two respondents, anonymous is a coin toss.                                                                                                                                                                                                                                                                                                                                |
| The Owner and the HR manager get no form.                       | Both are off on every new period, each with its own tick box on a draft's **Settings** tab. The Owner reports to nobody, and the HR manager would be marking themselves against the questions they wrote. Neither is let off anything else: both still appraise their own teams. The tooltip says _"Off for both by default. Whoever is left out still appraises their own team. They just do not get a form of their own, so they are not left with no score."_ (step 8). |
| A person can be left with nobody to appraise them.              | Somebody's appraiser is the manager recorded on their record, else the head of their department, else nobody, and the period names who is left (_2 people have nobody to appraise them yet. Set a department head._). An appraiser recorded after the period started is picked up on its own, within the hour or when somebody opens **Who appraises whom**, and is told.                                                                                                  |
| An administrator's Overview has no **Waiting on you**.          | For somebody who holds **Change company settings** the Overview is the period cards (**Open** and **History**) and **New appraisal period**. **Waiting on you** and **Waiting on somebody else** are for everybody else. An administrator finds their own objectives to agree under **To agree**, their own form on the **Your appraisal** card, and a rating of theirs to answer through the notice _Your rating is final_, which opens the review.                       |
| A person has no button to dispute a rating.                     | The notice says _"If you disagree, talk to HR, who can record it."_ The card on the Overview carries no sentence about it. No screen in the product records a dispute for HR either, so a rating disputed earlier still reads **Disputed** and nothing new can be added on screen.                                                                                                                                                                                         |
| The language check never stops a review being sent.             | On a manager's **Your recommendations** page a muted line says _"One phrase here is worth a second look"_ with **See** to read the quoted words. It runs in the browser, and **Send it** still sends on the first press.                                                                                                                                                                                                                                                   |

---

## 7. Who is told what, and when

A notice is a row in the bell and, where the company has email set up and the kind's **Email** switch is on, an email. A person who has allowed notifications on a device also gets it there as a push, where push is set up. The toast after **Start it** says it in one line: _"in the app, and by email where email is set up"_.

What every notice follows:

- A notice says that something happened and where to read the details. It never carries what a person wrote. A reason for declining an objective, a comment on a rating, a grounds for a dispute and a note on a task are read on the page behind the sign-in, because an email lands in another inbox.
- Its title links to the record it is about. The column **Opens** says which page.
- Only people who can sign in are told. An archived account, an invitation nobody has taken up and an account whose staff record is archived are skipped, and the screens say how many were reached (the toast after **Remind** says _"... no sign-in, so the reminder did not reach them."_).
- An email has the notice's title as its subject and a button **Open it in ApproveHR**. Its footer says _"You are receiving this because of something that happened in ApproveHR. Which emails you get is set under Settings → Notifications."_
- A reminder is emailed only to somebody who has no unread one already. While the first is unread, a second one only refreshes the bell row.
- In a title, {cycle} is the period's name (for example H2 2026 appraisal), {name} is a person's full name and {title} an objective's title.

Each kind can be switched off. Settings, Notifications (`/settings/notifications`, for somebody who holds **Change company settings**; step 3e) lists every kind below under **Event**, by the plain name in the first column of each table here, with **Recipients**, **Email** and **In app** beside it. It lists them all from the first visit, before the first notice is ever sent. A kind with both switches off reads **Silent**: nothing is sent for it, and the act it describes still happens and is still recorded. The last column of each table is the setting a company starts with.

> ⚠️ **In app** on its own does not silence a kind. While **Email** is on, the server still keeps the bell row, so that nothing is lost. A kind goes quiet only when both switches are off.

### Objectives

| In Settings it is called               | Who gets it, and when                                                                                                                  | The title it carries                                                                                | Opens                                                                               | Email |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----- |
| **Objective given to a person**        | Each person given an objective under a company or department one, when HR or a manager gives it                                        | _You have a new objective_                                                                          | `/performance/kpis`                                                                 | On    |
| **Draft objective added for a person** | The owner, when somebody else creates an objective for them or uploads one                                                             | _A draft objective was added for you_                                                               | `/performance/kpis`                                                                 | On    |
| **Objective shared**                   | The owner, and the owner of the objective above it, when somebody presses **Tell the people affected**                                 | _An objective was shared with you_, or _An objective now ladders up to "{title}"_ for the one above | `/performance/kpis`                                                                 | On    |
| **Objective sent to be agreed**        | Whoever can agree it (the owner's manager, else their department head, else HR), when the owner sends it                               | _An objective needs agreeing_                                                                       | `/performance/kpis?tab=agree`                                                       | On    |
| **Objective agreed**                   | The owner, when somebody else agrees it                                                                                                | _"{title}" was agreed_                                                                              | `/performance/kpis`                                                                 | On    |
| **Objective declined**                 | The owner, or whoever sent a company or department objective, when it is declined. The reason is on the objective, never in the notice | _"{title}" was declined_                                                                            | `/performance/kpis/new?edit={id}` for the owner, `/performance/kpis` for a sender   | On    |
| **Objective not agreed**               | The owner, when an objective is refused outright. No screen does that: **Decline** sends it back                                       | _"{title}" was not agreed_                                                                          | `/performance/kpis`                                                                 | On    |
| **Objective reopened**                 | The owner, when somebody else reopens it, or whoever must agree it again, when the owner does                                          | _"{title}" was reopened_                                                                            | `/performance/kpis`, or `/performance/kpis?tab=agree` for the one who must agree it | On    |
| **Target met**                         | The owner, when somebody else records the reading that meets a target                                                                  | _Target met: "{label}"_                                                                             | `/performance/kpis`                                                                 | Off   |
| **Target confirmed done**              | The owner, when a manager confirms a done-or-not-done target                                                                           | _"{label}" was confirmed done_                                                                      | `/performance/kpis`                                                                 | Off   |
| **Objective marked done**              | The owner, when somebody else marks it done                                                                                            | _"{title}" was marked done_                                                                         | `/performance/kpis`                                                                 | On    |
| **Objective stopped**                  | The owner, when somebody else stops it                                                                                                 | _"{title}" was stopped_                                                                             | `/performance/kpis`                                                                 | On    |
| **Task graded**                        | The person whose task was graded. No screen grades a task now                                                                          | _Your task was graded_, _Your task was marked partly done_ or _Your task was rejected_              | `/performance/kpis`                                                                 | Off   |

One more is not in Settings, because it has no switch: _Set your objectives_. It goes to everybody the period covers who has no objective sent or agreed, when somebody with **Change company settings** presses **Ask everyone to set objectives** in a period's **Get ready** list, or **Ask everyone to set theirs** on an empty company Objectives page. It is sent once a day for each person, in the bell only, and opens `/performance/kpis/new?period={id}`.

### The period and its forms

| In Settings it is called            | Who gets it, and when                                                                                                                                                                                       | The title it carries                                                                | Opens                                                 | Email                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Self-review opens**               | Everybody the period covers, when HR presses **Start it**                                                                                                                                                   | _Your self-review for {cycle} is open_                                              | their self-review, `/performance/reviews/{id}/answer` | On                                                                                           |
| **Reviews to write**                | Every appraiser, when the period starts                                                                                                                                                                     | _You have 1 review to write for {cycle}_, or _{n} reviews to write for {cycle}_     | the form for one, `/performance` for several          | On. In the bell only for a manager who was also told **Self-review opens** in the same start |
| **Reminder to send a self-review**  | The person who has not sent a self-review, when a manager who appraises them or HR presses **Remind** beside their name under **Your team**, or **Nudge** in **Record a level**. Once a day for each person | _Your self-review for {cycle} has not been sent_                                    | their self-review                                     | On                                                                                           |
| **Forms still to send**             | Each person with a form still to send, when HR presses **Remind** on the period page                                                                                                                        | _1 form still to send for {cycle}_, or _{n} forms still to send for {cycle}_        | the form for one, `/performance` for several          | On                                                                                           |
| **Reminder before the due date**    | Each person with a form still to send, once for the whole period, when the day set under **Reminder** on the period's **Settings** tab (**Remind them**) arrives. The server checks every hour              | _{cycle} closes on {date}_                                                          | `/performance`                                        | On                                                                                           |
| **Self-review sent**                | The people mapped to appraise the person, when they send their self-review                                                                                                                                  | _{name} sent their self-review_                                                     | the appraiser's own form of that person               | On                                                                                           |
| **Feedback asked from a colleague** | Each colleague asked, at **Ask colleagues**                                                                                                                                                                 | _You are asked for feedback on {name}_                                              | their form                                            | On                                                                                           |
| **Review sent back**                | The author of a form HR sent back with **Send back**. The reason is on the form above its first question, never in the notice                                                                               | _HR sent your self-review back_, or _HR sent your review of {name} back_            | the form, `/performance/reviews/{id}/answer`          | On                                                                                           |
| **Appraiser added**                 | A person chosen to appraise somebody on a period that is running                                                                                                                                            | _You are appraising {name}_                                                         | the form                                              | On                                                                                           |
| **Appraisals to write**             | An appraiser given forms after the period started, from the reporting line                                                                                                                                  | _You have an appraisal to write_, or _You have {n} appraisals to write_             | `/performance`                                        | On                                                                                           |
| **Appraiser removed**               | An appraiser taken off somebody on a running period                                                                                                                                                         | _You are no longer appraising {name}_                                               | `/performance`                                        | On                                                                                           |
| **Forms past the due date**         | HR (everybody who holds **Edit people** and can sign in), once, after the due day has gone by, while any form is still unsent                                                                               | _1 form is still to send for {cycle}_, or _{n} forms are still to send for {cycle}_ | `/performance/periods/{id}`                           | On                                                                                           |

### After a manager sends

| In Settings it is called        | Who gets it, and when                                                                                                                           | The title it carries                                                         | Opens                                         | Email |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------- | ----- |
| **Rating made final**           | The person the rating is about, when **Make it final** is pressed                                                                               | _Your rating is final_                                                       | the review, `/performance/reviews/{id}`       | On    |
| **Rating waiting for sign-off** | HR, when a rating is final and the period asks for an HR sign-off. No screen sets that option yet                                               | _{name}'s rating is final and waiting for your sign-off_                     | the review                                    | On    |
| **All appraisers have sent**    | HR and the person's manager, when the last of two or more appraisers sends                                                                      | _All appraisers have sent their reviews of {name}_                           | the review                                    | On    |
| **Rating seen**                 | Whoever made the rating final, when the person presses **I have seen this**                                                                     | _{name} has seen their rating_                                               | the review                                    | On    |
| **Rating disputed**             | Whoever made the rating final and whoever wrote the review, in one notice if that is one person. A dispute can only be recorded through the API | _{name}'s rating was disputed_, or _The rating you gave {name} was disputed_ | the review                                    | On    |
| **Review ready to read**        | Each person with a sent manager review, once, when HR presses **Publish**                                                                       | _Your {cycle} review is ready_                                               | the review that is final, else the first sent | On    |

### Sending an appraisal to the person it is about

| In Settings it is called           | Who gets it, and when                                                                                       | The title it carries                               | Opens                             | Email |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------- | ----- |
| **Appraisal sent to the employee** | The person whose appraisal HR sent for a response, and again if HR sends it again                           | _HR has asked for your comments on your appraisal_ | `/performance/review-rounds/{id}` | On    |
| **Employee replied**               | The HR person who sent it, or everybody who holds **Change company settings** if that person cannot be told | _{name} replied to your request_                   | the review                        | Off   |
| **Reply forwarded to the manager** | The manager who wrote the review, when HR forwards the reply                                                | _HR returned your review of {name} to you_         | the review's answer page          | On    |
| **Request closed**                 | The person, only if they had not answered when HR closed it                                                 | _HR closed your request_                           | `/performance/review-rounds/{id}` | Off   |

> 💡 Recording a competency level or a section's rating sends no notice at all. A person is told a rating once, when it is final.

> ⚠️ Some kinds have no button that sends them today. **Objective not agreed** and **Task graded** have no screen, **Rating disputed** can only be recorded through the API, and **Rating waiting for sign-off** needs a period option no screen sets. They are listed in Settings all the same, because the rule exists.

---

## 8. What the badges in this document mean

The **Who** row of each step names a seat. A seat is either a fact about a person or a permission on their role, and the two are not the same thing. Keep this table beside you when you set an account up, or when you have to say why somebody cannot see something.

| Seat            | What it really is                                                                                                                                                                                                                                                                                                                                                                                      | Who has it out of the box                                                                                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Employee        | Any account that can sign in. When a form or an objective is about somebody, "the person" is that employee. It is worked out from who they are, not from a permission. The built-in **Employee** role holds no Performance permission.                                                                                                                                                                 | Everybody.                                                                                                                                                                                                        |
| Line manager    | Having people recorded as reporting to you. Not a role: it follows from the reporting line on people's records. Beside the plain **Employee** role, the top bar and your profile show a **Line manager** badge.                                                                                                                                                                                        | Nobody, until somebody's record names them as their manager.                                                                                                                                                      |
| Department head | Being set as the head of a department on the Departments screen. That gives the built-in **Departmental Lead** role by itself. In Performance it widens who you lead to the whole department (section 5).                                                                                                                                                                                              | Whoever is set as a department's head.                                                                                                                                                                            |
| An appraiser    | Being assigned to appraise one person in one period. Out of the box that is the manager recorded on their record, else the head of their department. It can be changed on **Who appraises whom**.                                                                                                                                                                                                      | Whoever the period's appraiser map names.                                                                                                                                                                         |
| A colleague     | Somebody asked for feedback on one person in one period, with **Ask colleagues**.                                                                                                                                                                                                                                                                                                                      | Anybody who is asked.                                                                                                                                                                                             |
| HR / Owner      | Two permissions that usually travel together. **Change company settings** sets up, starts, moves and publishes a period, and decides the weights, the scale and the notifications. **Edit people** reads every score in the company and every manager review behind it. A step that needs another says so: **See the fairness check** for the fairness check, **Export** for saving a table as a file. | The **Owner** role holds every permission. The **HR manager** role holds all four. **Departmental Lead**, **Branch Manager** and **Employee** hold none of them, and a **Payroll officer** holds only **Export**. |

> 💡 The server reads a person's permissions when it issues their sign-in, so a change to somebody's role reaches them at their next refresh, not at once.

> ⚠️ A control that is not on the screen was never offered. A control that is on the screen can still be refused, in the server's own words, if the server disagrees. The screens decide what to offer and the server decides what is allowed.

---

## 9. A twenty-minute demo, in order

If you have one sitting and an audience, this is the sequence. It skips everything optional and shows both sides of every hand-off, which is the part that convinces people. You need three accounts open: an ordinary employee, their line manager, and an HR / Owner account. In the examples Amara Nwachukwu is HR / Owner, Adaeze Okonkwo is the line manager and Chidi Nwosu is the employee who reports to her.

| #   | Do this                                                                                                                                                                                                                                | What to point at                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | HR / Owner: Settings, Appraisal scoring (`/settings/performance`), tab **Parts of the score**. Press **Edit weights**, then **Cancel**.                                                                                                | The dialog says _"They must add up to 100%."_ and **Save weights** is shut until they do. The score is a company decision, made before anybody is asked anything.                                                                                                                            |
| 2   | HR / Owner: `/performance`, **New appraisal period**. Choose a quarter, check the **Due date**, write two sentences under **Message to staff (optional)**, choose **Write our own questions** at the end, and press **Create period**. | Nobody is told about the period when it is created. Say so.                                                                                                                                                                                                                                  |
| 3   | HR / Owner: on **Add questions**, press **Add question** once for a question the employee answers and once for a question the manager answers (**Who answers**), then **Finish**.                                                      | On the period page **Start period** is shut until a question exists, and its hover says _"Finish the steps first"_.                                                                                                                                                                          |
| 4   | Employee: `/performance/kpis`, **New objective**. Write it, add a target, choose the new period and press **Send to be agreed**.                                                                                                       | The employee's Overview now lists it under **Waiting on somebody else**, with **See them**.                                                                                                                                                                                                  |
| 5   | Line manager: `/performance`. **Waiting on you** says _"1 objective is waiting for you to agree it"_. Press **Open To agree**, then **Agree**.                                                                                         | Both sides of one action, thirty seconds apart.                                                                                                                                                                                                                                              |
| 6   | Line manager: open the objective you just agreed and look for **Edit**.                                                                                                                                                                | It is gone, and so is **Add a target**. The page says _"It is fixed. Progress still moves."_ The offer was never made, so there is no refusal after the click.                                                                                                                               |
| 7   | HR / Owner: on the period page press **Start period**, then **Start it**. Read the toast aloud.                                                                                                                                        | It gives the forms created and how many people were told, _"in the app, and by email where email is set up"_. The employee's bell now holds _Your self-review for H2 2026 appraisal is open_ (section 7). If it appears, read the line that names anybody left with nobody to appraise them. |
| 8   | Employee: **Waiting on you**, **Fill it in**. Answer, read the **Preview**, press **Send it**.                                                                                                                                         | The **Preview** reads everything back and sends nothing. There is no overall rating to give while the company has it off, which is the default: the answers are the review.                                                                                                                  |
| 9   | HR / Owner: press **Move to manager review**, then **Move it**.                                                                                                                                                                        | The toast says _"The stage is now manager review. Reviews already sent are kept."_ Say it, because people assume otherwise. From now on nobody can add or agree objectives for the period.                                                                                                   |
| 10  | Line manager: under **Your team** press **Start** beside Chidi Nwosu. On the last page, **Your recommendations**, type _Chidi is quite disorganised_.                                                                                  | A muted line says _"One phrase here is worth a second look"_ and **See** quotes the phrase back. It never blocks: **Send it** still sends on the first press, and the check runs in the browser. **Send it** is open because Chidi has sent his own review.                                  |
| 11  | HR / Owner: press **Move to score review**, then **Move it**. On the **Scores** tab open the row menu (**More for** and the name), choose **Change the score**, set a **New score**, give a reason under **Why** and press **Save**.   | The score keeps both figures: where the answers put it and where it was moved to, with who moved it and why (step 26).                                                                                                                                                                       |
| 12  | Line manager: on **Waiting on you** the row _Chidi Nwosu's rating is written and not final_ has **Open it**. On the review press **Make it final**, and read the question aloud before you press **Make it final** again.              | The dialog ends _"... This cannot be changed."_ This is the one-way door, and the moment Chidi is told.                                                                                                                                                                                      |
| 13  | Employee: on the card above the tabs press **Read it and answer**, then **I have seen this**, and **I have seen this** again in the dialog.                                                                                            | The icon beside **Your rating is final** on the review says _"This records that you saw it, not that you agree."_ One answer, once. There is no button to dispute: the notice says to talk to HR.                                                                                            |
| 14  | HR / Owner: on the period page press **Publish**, then **Publish** in the question. Then **More for this period**, **Report**. Finish on **Scores**, **Parts of the score** and **To follow up**.                                      | The report names everybody who has no score, no final rating or no answer yet, and every figure says who it is the average of (step 32).                                                                                                                                                     |

---

_Written against web `dev` at `77e74053` and backend `staging` at `1262bed` as of 3 December 2026. Every button label, field name and message quoted here is the wording on screen; where the product says something in its own words, this document quotes it. If a label does not match what you are looking at, trust the screen and flag the difference._
