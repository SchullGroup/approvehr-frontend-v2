# Walkthrough: the org chart

For somebody who has to **use** the org chart, or explain it. No code. Every on-screen label is quoted
exactly as the product shows it.

## In one paragraph

**Org chart** (`/people/org-chart`, under **Core HR**, in its **People** section of the sidebar) shows who is in the company
and how they are arranged, in two ways you switch between. **Reporting lines** draws the company the way
an org chart is normally drawn: a card for each person, joined to their manager, with the top of the
company at the top. **Departments** lists the departments and who is in each. Anybody who can sign in
can open it. Changing anything is a separate matter and needs a permission (step 6). **No pay appears
anywhere on it**, whoever you are: the screen is the one most likely to be put on a projector, and a
department of one would print that person's salary beside their name.

## Words used here

| Word                    | Means                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Reporting lines**     | The view that draws who reports to whom, top-down. It comes from the manager set on each person's own record.                                     |
| **Departments**         | The view that lists departments, each with its people. It is also where **Arrange** works.                                                        |
| **No manager set**      | A dashed card at the top of the chart. People with no manager on their record hang from it, because they cannot honestly be ranked under anybody. |
| **without a manager**   | The count of people whose record has no manager. It is left out when there is only one, because one person at the top is normal.                  |
| **not in a department** | The count of people with no department. They are the last line of **Departments**.                                                                |

## Opening it

The screen opens on **Reporting lines** when anybody in the company has a manager set. When nobody does
it opens on **Departments** instead, because a chart of a company with no reporting lines is one card
over a row of strangers. You can switch either way, and the search box
**Find a person, a job title or a department** works in both.

One line under the title says the company: "68 people", "5 departments", "3 not in a department",
"5 without a manager". A figure that is nought is left out.

## Steps

#### 1. Read the chart

|                |                                                                                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where**      | `/people/org-chart`, **Reporting lines**                                                                                                                                                                     |
| **Who**        | Anybody who can sign in                                                                                                                                                                                      |
| **Click**      | A person's card, which opens their record. For somebody who may not open records, a card is a name and not a link                                                                                            |
| **You'll see** | A card per person with their name, job title, then department and location. Lines join each card to their manager. When some are folded away, a line above says "Showing 14 of 30 people" (the numbers vary) |

It opens on the top person, their direct reports and the level under them. A manager whose people are
hidden carries a chip with how many people are under them, so a closed branch is never mistaken for
somebody with nobody below them. The chip is a button, labelled "Show the 12 people under Ada Obi" and,
once open, "Hide the people under Ada Obi".

A manager with three or more reports who manage nobody does not spread them across the page: those
people hang in one column beneath the manager. A team of seventeen is a tall column, not four thousand
pixels of cards.

On a phone the same tree is a list: tap the arrow to open a person's team, tap the name for their record.

#### 2. Open and close branches

|                |                                                                           |
| -------------- | ------------------------------------------------------------------------- |
| **Where**      | `/people/org-chart`, **Reporting lines**                                  |
| **Click**      | **Expand all**, **Collapse all**, or the chip on any one card             |
| **You'll see** | The drawing reshapes. Opening one card keeps that card under your pointer |

There is one button: **Expand all** while anybody is folded away, **Collapse all** once everybody is
showing. A company small enough to read at a glance has neither.

#### 3. Zoom, fit and move around

|                |                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/people/org-chart`, **Reporting lines**, in the corner of the drawing                                                  |
| **Click**      | **Zoom out**, **Zoom in** (50%, 65%, 80%, 100% and 125%), or **Fit to width**                                           |
| **You'll see** | The percentage between the two buttons changes. **Fit to width** picks the size that makes the whole drawing fit across |

These are there only when the drawing is wider than the page. Drag the background with the mouse to move
around, or focus the drawing and use the arrow keys ("Org chart. Use the arrow keys or drag to see more of it.").

#### 4. Find somebody

|                |                                                                                                                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/people/org-chart`, either view                                                                                                                                                                                                                                     |
| **Click**      | The box **Find a person, a job title or a department**, and type                                                                                                                                                                                                     |
| **You'll see** | On **Reporting lines**: every match highlighted, with the people above each one so nothing floats loose, and "3 matches, with the people above them". On **Departments**: the departments with a match in them, open. Otherwise "Nothing matches" and what you typed |

#### 5. When nobody has a manager, or somebody reports in a circle

|                |                                                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/people/org-chart`, **Reporting lines**                                                                                                                                                                        |
| **You'll see** | More than one person at the top hang from a dashed **No manager set** card, with how many there are. Its information icon says "Set who they report to on their record and they take their place in the chart." |

The fix is on each person's record, not here. If the reporting lines loop back on themselves (A reports
to B and B to A), a line under the search box names the people. They are drawn without a manager until
somebody corrects who they report to.

#### 6. Arrange the departments

|                |                                                                                                                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where**      | `/people/org-chart`. **Arrange** is in the title row of both views, and takes you to **Departments**                                                                                                                                          |
| **Who**        | Anybody who can change the company's structure (settings) or move people between departments (people records). Everybody else gets the screen with no controls                                                                                |
| **Click**      | **Arrange**, then drag a person onto a department to move them, or a department onto another to nest it. The menu at the end of each line does the same without a mouse, and holds **Choose who leads it** and **Hide it**. **Done** finishes |
| **You'll see** | "Each change is saved as you make it." While you drag a department, that line becomes "Drop here to make it a top-level department"                                                                                                           |

A department opens and closes on a press. In a company of up to forty people they all start open; in a
larger one they start closed, so the first thing on the page is the list of departments. A department
shows twenty-five people and then says how many there are.

The department's cost is not on this screen. It is on **Departments** in the sidebar, which somebody
opens on purpose to look at cost.

## When it will not work

| You see                          | Why                                                                                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **The org chart needs the API**  | There is no server. It is built from the departments and the reporting line on everybody's record, which only exist on one. |
| **There is nobody to chart yet** | No people or departments.                                                                                                   |
