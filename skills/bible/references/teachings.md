# Teachings — The Universal Format

One format for every teaching document: sermon messages, topical studies,
chapter readings, structural analyses. What a document is _for_ is a
frontmatter tag (`kind`), never a change in shape. Organization is **by
topic**, not by type.

The format is built for how Cristian uses the page: he preaches **the Bible**,
**glances** at the note to form the next thought while speaking, and moves
through it **in any order**. Ellen White and the pioneers are how the Bible
threads are found; they are not on the page. Every rule below serves those
uses. The page is a set of cards, never a rail.

## When to use

Any request for preaching/teaching content that isn't a Sabbath School weekly
outline (→ `references/sabbath-school.md`, which keeps its class mechanics
and takes the Bible-only rule from here).

## The two-phase workflow

**Phase 1 — Gather the cloud of witnesses.** Before writing a word:

1. Pull every Bible passage via `manna verse "<ref>" --json` — the source
   verses (if regenerating from a source, **all** of them) plus the
   cross-references you intend to thread.
2. Gather EGW + pioneer testimony on each movement of the argument:
   `manna egw search` → `manna egw lookup`. Read them in context: they
   set the doctrinal frame and point to the verses that carry each idea.
3. For each witness, find the Bible thread under it: the verses that say
   the same thing. An idea with no verse to carry it stays out of the note.
4. For large documents, fan the gathering out (one gatherer per theme);
   never write from memory.

Full command surface: `references/source-material.md`. Hermeneutic:
`references/hermeneutic.md` — Miller's 14 Rules, literal historicism, **historic pioneer Adventism, not modern Adventism**.

**Phase 2 — Write two files:** the note (Bible only, the grammar below) and
its sources file (the witnesses, see **Sources file**).

## Line grammar

The left edge of every line is its retrieval handle. Mid-sentence, one
second, eyes down: the eye finds the ref, reads the verse, takes the gloss.

### Scripture — ref first, gloss after

```markdown
- _Eze 28:14._ "Thou art the anointed cherub that covereth; and I have set
  thee so" — the title is a station, not a compliment
```

- Italic ref, trailing period, then the KJV text, then **em-dash + gloss**.
- **The verse text is there to be read aloud**: the whole verse, or one
  contiguous clause of it. No ellipses.
- **The gloss is the payload** — what this verse says to the card's claim
  and the document's burden, telegraphic, one line. A gloss that only
  restates the verse, or makes a point off the subject, is rewritten. A verse bullet without a gloss is unfinished.
  An idea that came from a witness lives here, in plain words, with no name
  and no refcode.
- **3–5 verse bullets per card.** A verse that is true but off the card's
  one claim goes to a thread.

### Threads — tangents he may pull

```markdown
- ↗ whose servant
  - _Rom 6:16._ "Know ye not, that to whom ye yield yourselves servants to obey, his servants ye are to whom ye obey; whether of sin unto death, or of obedience unto righteousness?" — what I obey owns me: the mastery question
  - _John 8:36._ "If the Son therefore shall make you free, ye shall be free indeed." — the help of Hos 13:9 by name: the Son breaks the mastery
```

- A bullet `- ↗` with a 2–4 word name; under it, indented, 2–3 verse
  bullets in the Scripture form, each verse **quoted in full**.
- **The gloss brings the tangent home**: it says what the verse adds to
  this card's claim or the document's burden, so he can pull the thread
  and land back on the subject.
- Each thread leaves the card's claim and can be dropped without loss.
  0–3 per card, after the verse bullets and `Ask:`.

### Ties — how cards relate

```markdown
▸ builds on: The door opened, and most stayed
⇄ Why our youth stay · The same excuses
```

- `⇄` is the card's last line: the titles of the 1–3 cards it touches,
  exactly as their headings read.
- `▸ builds on:` appears only where a card cannot be taught before
  another. Most cards have none.

### Other lines

| Line     | Use                                                                 |
| -------- | ------------------------------------------------------------------- |
| `?`      | Anticipated objection and its answer on one line: `? … → … — refs`  |
| `Ask:`   | One question to put to the audience                                 |
| table    | A contrast (type/antitype, then/now): 2–3 columns, ≤4 words a cell  |

No other markers. Retired: MAP, the `[Q]` index, `[WB]`, `[→]`,
`[Aside]`, `[TANGENT]` and ref-only chains (now `↗` with full verses), `[RQ]` (now `Ask:`), section
numbers, section blockquote burdens, bold cluster headlines, and
`[SOP]`/`[PIONEER]` lines in the note.

## Document anatomy

```markdown
---
created_at: '2026-07-25T14:00:00Z'
topic: great-controversy
title: 'Origin, History, and Destiny of Satan'
kind: reading # reading | study | message | analysis — a tag only
series: bible-readings # optional
chapter: 102 # optional
---

# [Title]

**[Burden — ONE bold sentence. The whole document, sayable from memory.]**

Opening Hymn — [n Name] · or [n Name] · or [n Name]

Closing Hymn — [n Name] · or [n Name] · or [n Name]

Central verse:

- _Ref._ "the verse in full" — the whole message in one line

---

## [Card title — a short claim]

- _Ref._ "verse read aloud" — gloss
- _Ref._ "verse" — gloss
- _Ref._ "verse" — gloss

Ask: [question to the audience]

- ↗ [thread name]
  - _Ref._ "the verse in full" — what it adds to this card's claim
  - _Ref._ "the verse in full" — gloss

? [objection]? → [answer gist] — Ref; [second move] — Ref
▸ builds on: [Card title]
⇄ [Card title] · [Card title]

---

## Appeal

- decision language, pressed home — Ref
- _Ref._ "closing scripture" — gloss
```

Rules that make it work live:

- **A card is one claim.** Its heading says the claim in a few words, with
  no number and no ref, and it stands alone: a cold landing on any card
  must work. Folded in Apple Notes, the headings alone are the overview.
- **One screen for a card's own verses** (its bullets, table and `Ask:`);
  the threads sit below them. A card whose own verses outgrow a screen
  becomes two cards tied with `⇄`.
- **Line order inside a card:** verse bullets, table, `Ask:`, `↗`,
  `?`, `▸`, `⇄`. The eye learns where each kind sits.
- **Bold is only the burden** in the source. `manna export` styles the note
  itself: a verse bullet's reference bold, its gloss muted grey italic, the
  verse text plain, each `?`, `▸` and `⇄` line on its own line, and each
  marker in its own muted colour (thread names teal, `?` amber, `Ask:`
  green, `▸` and `⇄` violet).
  Keep the `_Ref._ "verse" — gloss` form exactly; the styling and
  `manna check` both read it.
- **Hymns and central verse** (`kind: message`): three opening and three
  closing hymns to choose from, each confirmed with `manna hymns get`,
  and one central verse quoted in full. Studies and readings may omit them.
- **The Appeal** is the last card: decision lines with their refs and a
  closing scripture. It carries no threads.

## Sources file

Beside every note: `<slug>.sources.md`, with no frontmatter. It is never
exported. It holds each witness read for the note, and the card and verses
that carry its idea:

```markdown
[SOP PK 598.1] "The great majority of the Israelites had chosen to remain in the land of their exile" — why they stayed

- Bible thread: The door opened, and most stayed — Ezra 2:64; Est 3:8

[PIONEER Haskell, SDP 14.2] "the captivity of Judah is an object lesson to people of the last generation" — why we trace the cause

- Bible thread: What destroys us — Matt 24:15
```

- `[SOP REFCODE]` for Ellen White; `[PIONEER Name, REFCODE]` for
  pioneers; the quote verbatim from `manna egw lookup`, ≤30 words, one
  contiguous clause, no ellipses.
- A witness whose idea has no Bible thread is listed with
  `- Bible thread: none found`, and its idea is not in the note.
- `manna check <slug>.sources.md` must print `0 problems` too.

## Scripture rules

- **Regenerating from a source** → every source verse appears (as a verse
  bullet on a card or under a thread — present, always).
- KJV. Verse text verbatim from `manna verse` — never memory.
- Every doctrinal claim carries a ref on its own line.
- Strong's / Greek is auxiliary confirmation as a sub-bullet under its
  verse — a point that _needs_ the Greek isn't established yet.

## Output location

```
outputs/teachings/<topic-slug>/<slug>.md
```

Topic slugs are kebab-case doctrinal topics (`great-controversy`,
`sanctuary`, `law-and-gospel`, `second-coming`, `state-of-the-dead`, …).
Reuse an existing topic dir before minting a new one (`ls outputs/teachings`).

Series members prefix the filename with the series number so they sort and
track: `reading-102-origin-history-destiny-of-satan.md` (matching the
`series`/`chapter` frontmatter).

Legacy files in `outputs/{messages,studies,readings,analyses}/` stay where
they are (their note IDs are live).
New and regenerated documents go in the teachings tree.

## Export — folder per topic

```bash
manna check outputs/teachings/great-controversy/<slug>.md   # must report 0 problems
manna check outputs/teachings/great-controversy/<slug>.sources.md   # must report 0 problems
manna export -f outputs/teachings/great-controversy/<slug>.md --folder "Great Controversy"
```

Folder = the topic, Title-Cased. A regenerated legacy document keeps its
`apple_note_id` — `manna export -f <file>` then updates the existing note in
place (`manna sync` is DB-only).

## Anti-patterns

- **Don't write before gathering** — the witnesses are read, and their
  Bible threads found, before composition starts.
- **Don't put a witness in the note** — no EGW or pioneer quote, name or
  refcode; the idea goes in a gloss and the quote in the sources file.
- **Don't carry an idea no verse carries** — the note is the Bible's own
  case.
- **Don't put the ref at the end of the line** — ref first, always.
- **Don't quote a verse without a gloss** — the em-dash connection is the
  document's whole value.
- **Don't rail cards together** — no numbers, no "next" lines; `▸` only
  where the order is real.
- **Don't crowd a card with tangents** — the off-claim verse is a thread.
- **Don't leave a contrast in bullets** — contrasts are tables.
- **Don't let prose in** — every line is a verse, a thread, a tie, an
  objection, a question or a table row.
- **Don't soften the historicist / pioneer position** — historic Adventism
  is the voice; factual and citation fixes only, never tone softening.
- **Don't spiritualize the plain text** — literal unless the text marks a
  figure; figures interpreted by the Bible's own usage (Miller's Rules 6-12).
- **Don't organize by output type** — topic dirs, topic Notes folders,
  `kind` is only a tag.
