---
name: stoplight
description: Reorganise the atoms of a compress report into a graph of facts, interpretations and suppositions linked by reasonings, find the gaps where the source jumps or is silent, propose completions for the gaps, and connect by itself the claims left isolated. Claims and reasonings are both typed F (the source says it entirely), I (partly) or S (it lacks it), and each I or S says whether the user or the AI made it. Use after compress, to see how the pieces of a source fit together and what the source leaves out.
---

# Stoplight

`compress` finds the atoms of information in a source and keeps them faithful. You take those atoms and reorganise them, then go further: you find what the source leaves out, help the user complete it, and connect the claims that nothing yet links. What you add is never mixed with what the source says: every claim and reasoning carries its type.

Reply in the user's language. JSON keys stay in English. Types, fields and writing rules are in `rules.md` next to this file: read it before writing.

## Rules

- Short answers, one point at a time. No quizzes unless asked.
- Say where the source states something and where you are adding.
- Gaps: the user decides each completion, line by line. Nothing proposed for a gap enters the report before they confirm it.
- Isolated claims: you connect them yourself (step 5). Your insertions enter the report at once, marked `by: ai`. No approval is needed, and the user may correct them later.
- Grilling (`mattpocock-skills:grilling`) only for a point you cannot settle yourself, asked as direct questions to the user. Do not grill every proposal.
- An idea the user voices is not a claim until they make it theirs.
- Every claim gets one to three `keys`: words or short phrases that appear verbatim in its text and carry it. You choose them yourself, with no approval; the user may change them later.

## The input

A `compress` report (`<source-name>_compresso.json`): `data.atoms` are the F claims. Without one, run `compress` first. Read the report's `goal`: it says what the graph must answer.

## A session

1. **Reorganise.** Turn the atoms into F claims, ordered as the goal asks. Each F claim names the atoms it holds in `atoms`; `build` fills its `cite` from their places. Link them with **F reasonings** wherever the source states the link, with its place. If the source states a reason that is not an event, add it as an F claim.
2. **Find the gaps.** A gap is an interpretation or supposition with no reasoning entering it (a conclusion without premises), or a jump between two atoms. A plain fact is not a gap just because nothing enters it. Show the gaps in one table: where, what is missing.
3. **Propose.** For each gap, one to three completions, of two kinds: a **new claim** with the reasonings that link it, or a **reasoning alone** between two existing claims. For a conclusion without premises, write the completion **backward**: start from the claim, ask what would explain it, and add those premises as a reasoning with `dir: back`. Both are typed:
   - **I** if the source gives a partial basis: quote the sentence and place;
   - **S** if the source lacks it entirely, whether from the AI's knowledge or from reasoning: say which (`by: ai`).
   Say in one line what you add. Outside knowledge is always S or I, with its origin, never F.
4. **The user decides** each completion: confirm, correct, write their own (`by: user`) or drop. A dropped gap stays a gap and is listed as open.
5. **Connect the isolated claims.** A claim is isolated when no reasoning enters or leaves it. For each one, in this order:
   a. Look for a reasoning that links it to an existing claim that the statements support. Try both directions: **forward**, where the claim is a premise and you look at what it leads to; **backward**, where the claim is a conclusion and you look at what explains it (`dir: back`). Start with the direction the claim lacks: a claim with no reasoning entering it is explained backward first. Prefer links to existing claims.
   b. If none fits, add a new claim (I or S, `by: ai`) with the reasoning that links it, provided it contradicts no existing claim.
   c. If a choice cannot be settled by you (two links equally good, or a contradiction), ask the user with `mattpocock-skills:grilling`, on that point only.
   d. If nothing fits, record it in `data.attempts` with a one-line reason, and add a line to `data.open` naming the claim.
   Make one pass per session: do not repeat it over the links it just created.
6. **Write** `<source-name>_compresso_stoplight.json` next to the `compress` report, leaving that report untouched. Before overwriting an existing report, say so and ask.
7. **Build**: `python3 ../compress/tools/compress-tools.py build "<report>.json"` (path relative to this skill). Fix every error it prints. If it notes atoms that are in no F claim, say so to the user: it is allowed, but they should know. Tell the user the path of the `.html` file, the gaps still open and the claims that stayed isolated with their reason.

The page draws the claims as rows of cards, and the reasonings as arrows from the premise down to the conclusion, in the colour of their type (a supposition dashed):

- The bar under a card counts the reasonings behind it, each once: one segment per reasoning, up to eight, and no bar when there is none.
- The keys of a claim are in bold, in its card and in the premises of the popup.
- Clicking a card focuses it and shows the sources of the cards involved in its reasonings.
- A reasoning written backward is marked `↺ spiegazione all'indietro` in its popup.
- Passing over an arrow shows its premises' text. A click pins the popup: one at a time, a click on another arrow replaces it, a click on empty space or Esc closes it. Inside a pinned popup, a premise with its own reasonings opens them with a click.
- The isolated claims are kept out of the graph and listed at the bottom, each with its attempt.

## The report

```json
{"title": "", "date": "YYYY-MM-DD", "goal": "",
 "from": "<source-name>_compresso.json",
 "visualization": "stoplight",
 "data": {"claims": [], "reasonings": [], "open": ["gaps still open"],
          "attempts": [{"claim": "S3", "reason": "why no link fits"}]}}
```

`data.open` lists the gaps still open, and one line per isolated claim that step 5 could not connect. `data.attempts` holds the reason for each of those claims. Before overwriting an existing report, say so and ask.

For typing statements in conversation, with no report, use `stoplight-live`.
