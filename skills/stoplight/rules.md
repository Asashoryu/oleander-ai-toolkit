# stoplight: data and writing rules

A directed graph of claims and reasonings. Both are typed by how far the source supports them.

## Types, for claims and for reasonings

| Type | Colour | Meaning |
|---|---|---|
| **F** fact | green | The source says it entirely: a summary of what the text states. |
| **I** interpretation | yellow | It comes partly from the source: the text gives a basis, not the whole. |
| **S** supposition | red, dashed for a reasoning | The source lacks it: a reinterpretation by the user or the AI. |

A claim and the reasoning that leads to it can have different types. A fact stays a fact while it has its citation.

## Data

```json
{"claims": [
   {"id": "F1", "type": "F", "text": "One sentence", "atoms": ["atom-id"], "keys": ["word or phrase in the text"]},
   {"id": "I1", "type": "I", "text": "One sentence", "basis": "Source sentence and place", "by": "ai"},
   {"id": "S1", "type": "S", "text": "One sentence", "basis": "none", "by": "user"}],
 "reasonings": [
   {"id": "R1", "type": "F", "from": ["F1"], "to": "F2", "text": "How the source links them", "cite": "Source, page"},
   {"id": "R2", "type": "I", "from": ["F2"], "to": "I1", "text": "How the premise leads to it", "basis": "Source sentence and place", "by": "ai"}],
 "open": ["gaps still open, and one line per isolated claim that could not be connected"],
 "attempts": [{"claim": "S3", "reason": "one line: what was tried and why no link fits"}]}
```

- `atoms`: required on an F claim: the ids of the `compress` atoms it holds. `build` writes its `cite` from their places.
- `cite`: required on an F reasoning: the exact place where the source states the link.
- `basis`: required on an I claim or reasoning (the sentence that partly supports it). On an S, write `none` or the weak hint.
- `by`: `ai` or `user`, required on every I and S, claim or reasoning.
- `attempts`: optional. One entry per isolated claim that step 5 could not connect. `claim` is an existing claim id; `reason` is required.
- `keys`: optional on a claim, one to three words or short phrases, each present verbatim in its `text` (the build checks it). The AI chooses them, marking nothing: they only decide what is in bold.
- `dir`: optional on a reasoning, `fwd` (the default) or `back`. A `fwd` reasoning leads from premises to a new conclusion. A `back` reasoning explains a claim that already exists: its `to` is that claim, its `from` is the explanation added after it. The data is the same for both; `dir` tells the reader how it was written.

## Rules

- Ids are numbered once for the whole report: F1…, I1…, S1…, R1….
- A reasoning joins one or more premises to a claim. A claim may have none. A completion may be a new claim with its reasonings or a reasoning alone between two existing claims.
- An F claim is made of atoms from the `compress` report and says no more than they do. Never invent a source or a quote.
- An idea the user voices is not a claim until the user makes it theirs.
- If the source contradicts itself, one node holds both versions with both places.
- A cause the source states and that is not an event (a stated reason) becomes an F claim.
- A new claim that contradicts an existing one, while proposing gaps (step 3): stop, show both, ask how to resolve.
- While connecting isolated claims (step 5): a contradicting claim is not inserted. Ask the user on that point with grilling.
- A backward reasoning (`dir: back`) is I or S, unless the source states that exact link: then it is F with its cite, like any F reasoning. An explanation the source does not give is never F, even when the claim it explains is F.
- An I or S claim with no reasoning entering it is a conclusion without premises: list it among the gaps. A fact that is a plain atom has no premises by nature and is not a gap.
- Explanations form no cycle: a claim may not be explained, through any chain, by itself. The build refuses it.
- Isolated claim: a claim with no reasoning entering it and none leaving it. The page computes this; it is never stored.
- An insertion made by step 5 is `by: ai`, enters the report at once and needs no approval. The user may correct or remove it later.
