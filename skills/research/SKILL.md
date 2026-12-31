---
name: research
description: Research a question with a swarm of background agents over papers, forums, posts, tweets and obscure corners of the web, kept in a ledger so nothing is read twice, then handed to a Carbon planner that turns the corpus into units. Use when the user wants a topic researched, prior art found, docs or API facts gathered, or reading legwork delegated.
---

Research is a swarm, a ledger and a hand-off. A single fact from one known document needs none of it: read the source and answer.

## The folder

Everything lives in one folder: where the repo already keeps research notes, else `research/<topic>/`. Say where it is.

- `question.md`: the question in the user's words, and the angles you split it into.
- `ledger.jsonl`: one row per query run and per source opened.
- `corpus/`: one Markdown note per source worth keeping.
- `findings.md`: the synthesis, every claim cited to a corpus note.

## The ledger

The ledger is what stops two agents, or two sessions a week apart, from doing the same work. Read it before any search; a research folder that already exists is continued, never restarted.

- A query row: `{"kind":"query","where":"arxiv","q":"...","angle":"...","by":"...","at":"...","hits":12}`
- A source row: `{"kind":"source","url":"...","type":"paper|forum|post|tweet|code|talk|other","angle":"...","by":"...","at":"...","status":"kept|thin|dead|paywalled","note":"corpus/<file>.md","says":"one line"}`

An agent appends a row as soon as it opens a source, before reading it in full, and skips any URL or query already there. Rows are appended, never rewritten. Normalise a URL before comparing: no tracking parameters, the arXiv abstract address for any arXiv link.

## The swarm

Start 25 to 50 background agents on DeepSeek (in OpenCode: agent `worker`, model `opencode-go/deepseek-v4.1-flash`), one per angle and kind of place, each with a fresh context. Split angles and places further until there are that many distinct jobs; a narrow question takes the low end. Give each the question, its angle, its places, the folder, and the ledger rule. Favour breadth: many agents in many places beat one agent reading deeply.

Places, and none is optional for an open question:

- **Papers:** arXiv, Semantic Scholar, OpenReview, Google Scholar, ACM and IEEE listings, theses, and each good paper's references and citing papers.
- **Forums:** Hacker News, Reddit, Lobsters, Stack Exchange, mailing lists, project Discourse and Discord archives.
- **Posts:** engineering blogs, personal sites, newsletters, conference talks and their slides.
- **Tweets:** X threads and the replies under them, read through the owner's browser where a login is needed.
- **Code:** repositories, issues, pull request discussions, gists, commit messages, changelogs.
- **Obscure places:** archived pages, abandoned wikis, patents, standards drafts, course notes, pages in other languages, the second and third page of results.

Each agent:

1. Follows a claim back to the source that owns it. A forum post or tweet is a lead to the paper, code or measurement behind it, and is cited as a lead when nothing stands behind it.
2. Writes a corpus note per kept source: what it claims, the evidence it gives (numbers, code, method), its date, who wrote it, and what it points to next.
3. Ends with the leads it did not follow, as ledger rows with status `lead`.

Run rounds. After each, read the ledger, start new agents on the unfollowed leads and on angles the corpus shows are missing. Stop when a round keeps fewer than three new sources, or at the limit the user gave.

## The hand-off

When the swarm stops, write `findings.md`: what is established, what is disputed, what nobody has measured, each with its corpus notes.

Then hand the folder to a planner on Carbon (in OpenCode: a subagent with agent `agy`, model `antigravity/gemini-4-carbon`). Its brief: the user's goal word for word, the folder, and one job: write `plan.md` there, a table of units, each one change with one Done line, the command whose output proves it, and the corpus notes it rests on, riskiest first. The planner reads the corpus, not the web, and names a gap in it as a question instead of filling it by guess.

Show the user `findings.md` and `plan.md`. Running the plan is a separate step (the `orchestrate` skill).
