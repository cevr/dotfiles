# Sabbath School — Guided Weekly Session

## When to use

User asks for a Sabbath School outline for a specific week, or "this week's
Sabbath School", or "process Q2 W5 2026". Output is a guided teaching session in the card format: the quarterly's
own days and titles, each brought to the present-truth subjects where its
text opens to them.
The official lesson PDF + EGW Notes PDF supply the subject and readings.

There is no `manna sabbath-school process` AI command anymore — the agent
fetches the PDFs and generates the outline directly.

## Quarter / week calculation

| Quarter | Months    | Weeks |
| ------- | --------- | ----- |
| Q1      | Jan – Mar | 1–13  |
| Q2      | Apr – Jun | 1–13  |
| Q3      | Jul – Sep | 1–13  |
| Q4      | Oct – Dec | 1–13  |

Each quarter starts on the first Saturday of its first month. To find the
current week: count Sabbaths from the quarter start.

If the user just says "this week" or "today", calculate from the current
date.

## Source material commands

```bash
# Fetch the Teachers PDF + EGW Notes PDF (cached locally)
manna sabbath-school fetch -y 2026 -q 2 -w 5 --json
```

JSON shape:

```json
{
  "weeks": [
    {
      "year": 2026,
      "quarter": 2,
      "week": 5,
      "lessonPdf": "/abs/path/2026-Q2-W5-lesson.pdf",
      "egwPdf": "/abs/path/2026-Q2-W5-egw.pdf",
      "lessonUrl": "https://absg.adventist.org/...",
      "egwUrl": "https://www.sabbath.school/..."
    }
  ]
}
```

Then **read both PDFs** with the `Read` tool to extract the week's lesson
content + EGW supporting passages.

```bash
# Pull related verses + EGW commentary as you build the outline
manna verse "<key verse from the lesson>" --json
manna egw lookup "<refcode cited by the lesson>" --json
```

## Output shape — the quarterly's days as cards

A balancing act. The class studied the quarterly at home, so the page keeps
what they know: the week's lesson title, and one card for each day under
the quarterly's own day title. From that familiar ground each card brings
the class's attention to the present-truth subjects:

- the sanctuary and the 2300 days
- the commandments of God and the faith of Jesus
- righteousness by faith
- character, and the fruit of the Spirit

(Early Writings 63; Haskell, _The Cross and Its Shadow_.)

**Natural, never forced.** A subject goes on a day only where that day's
own text opens to it. Read the day's passages first and ask what they say;
a present-truth subject enters where the text itself reaches it, usually
as the card's claim or as a `↗` thread. A day whose text opens to none of
them is taught on its own text and tied (`⇄`) to a day that does. Never
bend a text to carry a subject, and never drop a day.

**Finding the week's burden.** Read the lesson and EGW Notes PDFs, then
ask where this week's subject meets Christ our righteousness and the truth
for this hour. The answer is one bold sentence under the title; every card
serves it.

**Guided, not open-ended.** Every `Ask:` has its `→` answer in a verse
already on the card. The class reads the verses aloud; the teacher says
the gloss, asks, confirms, and moves on.

The card grammar (verse bullets, gloss, `Ask:`, `↗` threads, `?`
objections, `⇄` ties) is the universal teaching format,
`references/teachings.md`; the interpretive method is
`references/hermeneutic.md`: **Miller's 14 Rules** and the **EGW +
SDA-pioneer corpus — historic pioneer Adventism, not modern Adventism**.
Where the quarterly's reading and the pioneer reading diverge, teach the
pioneer position from Scripture, charitably, with the verses on the table.

Gather before writing (Phase 1 of `references/teachings.md`): pull every
verse via `manna verse`, and hunt EGW + pioneer witnesses for each day
via `manna egw search`/`lookup` — the 1888 periodicals (1893 Bulletin,
Present Truth, Signs, Review) as well as the books.

```markdown
# Sabbath School — Q[QUARTER] W[WEEK] ([YEAR])

## [The quarterly's lesson title, unchanged]

_Quarterly: [lesson title] · [dates] · Read: [the lesson's readings]_

**[ONE bold sentence: the week's burden, the present truth the class leaves with.]**

Memory verse:

- _Book X:Y._ "[verse text]" — gloss

---

## Sabbath · [the quarterly's lesson title] — [the card's claim]

- _Ref._ "the verse in full" — gloss
- _Ref._ "verse" — gloss

Ask: [question] → [the answer, from a verse just read]

- ↗ [thread phrase]
  - _Ref._ "verse" — what it adds

⇄ [Day · title] · [Day · title]

---

## Sun · [the quarterly's Sunday title] — [the card's claim]

... (Mon, Tue, Wed, Thu, Fri: same shape, each under the quarterly's own title)

? [a predictable objection] → [one-line answer with refs]
⇄ [Day · title]

---

## Appeal

- [what to believe or take today, one line] — Ref
- [another, from another day's card] — Ref
- _Ref._ "closing scripture" — gloss
```

Rules of the shape:

- **Seven day cards and an Appeal.** Each heading is the day, the
  quarterly's own title for it, then the card's claim after a dash. The
  titles are never renamed.
- **Bible only on the page.** The witnesses read for the week (a pioneer of
  the 1888 message where one carries the point, otherwise SOP) go in the
  sources file `references/teachings.md` describes; their ideas reach the
  page as verses and glosses.
- **Every `Ask:` has its `→` answer**, in a verse already read. No open
  discussion prompts.
- **A present-truth subject appears only where the day's text opens to
  it.** Across the week the subjects should be met, but no card is made to
  carry one its text does not reach.
- No time guides, no prose paragraphs.
- Worked example: `outputs/sabbath-school/2026-Q4-W11.md`.

## Frontmatter

```yaml
---
created_at: '2026-05-08T14:00:00Z'
year: 2026
quarter: 2
week: 5
title: '[Lesson title]'
theme: '[The week's burden, as a title]'
topic: righteousness-by-faith
---
```

After export, `apple_note_id: "..."` is appended.

## Output location

```
outputs/sabbath-school/YYYY-QX-WY.md
```

Example: `2026-Q2-W5.md`.

## Export

```bash
manna check outputs/sabbath-school/2026-Q2-W5.md     # must report 0 problems
manna export -f outputs/sabbath-school/2026-Q2-W5.md --folder "sabbath school"   # the existing Notes folder; never create another
```

## Updates

```bash
# edit file in place, then re-export: it re-checks and updates the linked note
manna export -f outputs/sabbath-school/2026-Q2-W5.md
```

## Anti-patterns

- **Don't generate without fetching the PDFs first** — the lesson + EGW
  Notes PDFs are where the week's subject and readings come from.
- **Don't rename or drop the quarterly's days** — the class studied them;
  keep each title and teach from it.
- **Don't force a subject onto a day** — a present-truth subject goes only
  where that day's own text opens to it.
- **Don't ask a question you haven't answered** — every `Ask:` carries its
  `→` answer from a verse on the table.
- **Don't put a witness on the page** — the quote goes in the sources file.
- **Don't write prose paragraphs** — verse bullets, asks and threads only.
- **Don't paraphrase EGW from the EGW Notes PDF** — quote with the refcode.
- **Don't skip the memory verse** — it opens the page.
- **Don't fabricate quarter/week numbers** — calculate from today's date or
  ask the user.
