---
name: diva-dream
description: Use when a DIVA Dream or manual refine Ticket requests evidence-backed persona proposals and skill candidates for human approval.
metadata:
  author: diva-dsh
  role: evolution-workflow
---

# Dream refinement

> **已退役（2026-12-03）。** 本文描述的 `dream_refine` 工具、`dsh-autodream` 会话与冻结快照流程已整体移除
> （代码归档在 `plugins/dsh-evolution/retired/autodream/`）。精炼现在由 `plugins/dsh-continual-harness`
> 在会话内完成：用 `harness_refine` 工具或 `/refine` 命令，候选进「进化」面板人工批准后发布。
> 本文件保留为历史流程记录；新会话不要按本文去调用 `dream_refine`。

Your Session works through one tool, `dream_refine`; it has no shell, no file tools
and no network. The tool is bound to this Ticket: it resolves the request itself, so
no request or ticket ID is ever an argument you pass.

Work only within the current ordinary Ticket and its mandate. Startup conditions
create an input, not permission to accept work, bypass a pause, or publish assets.

## The run

1. `{command: "claim"}` freezes the request and returns how much material there is:
   ref counts per source session, never the material itself. Each session comes with a
   1-based `index` — that index is how you address it as `s<index>` below.
2. `{command: "evidence"}` lists the sessions. Then page one session at a time with
   `{command: "evidence", session, offset, limit}` (80 refs at most per page),
   and read a single event in full with `{command: "evidence", ref}`. Read the sessions
   that carry the decision; name every session you skip in the plan's `deferred` array.
   Never present unread material as evidence.
3. `{command: "baseline"}` returns the persona revision, the harness-owned skill entries
   a plan may change, and a read-only `catalog` of every installed skill.
4. `{command: "plan", plan: {...}}` submits the plan below. It is immutable once
   accepted; a **refused** plan freezes nothing, so fix the item the error names and
   submit again. A plan whose `candidates` array is empty must account for every session
   in the snapshot — a fact card or a `deferred` entry — and then settles the run as an
   analyzed no-op.
5. `{command: "execute"}` hands the planned candidates to the panel. It is required
   only when the plan has candidates: without it the run keeps holding the only
   refinement slot until its deadline and is then recorded as blocked. A human
   approves or rejects them in the evolution panel; nothing becomes live on this path.
6. `{command: "status"}` reports the run's phase and per-candidate state.

Keep source event IDs and digests in every derived claim. Separate observed results,
user statements, inference and contradictions. Do not count recaps, copied archives
or this Dream's own output as new primary evidence. Synthesize each session
independently before comparing across sessions. Record every session you did not read in
the `deferred` array with a one-line reason. Prefer project-scoped skills; global claims need cross-project support. An
empty result is valid.

## Ref discipline

- A ref can be written three ways, and all three mean the same thing to the tool:
  `s<index>#<seq>` (anywhere), `#<seq>` (inside a fact card, meaning that card's
  session), and the canonical `event:<64 hex>`.
- An `evidence` line reads `seq=193 event:<64 hex> …`. The `seq` is the event's
  position in its session log, never part of the id: `event:193:<hex>` names nothing.
- Retype nothing. Copy a `seq` number or the canonical id from the output; if you
  cannot recall one, re-read that page instead of guessing.
- A fact card's `sessionId` is optional: the tool derives it from the refs the card
  cites. Only a card that genuinely mixes two sessions is refused.
- A candidate's `refs` must be a subset of `coverage`.

## The plan

```json
{
  "factCards": [{"refs": ["#193", "s2#45"], "insight": "Observed facts, inference, contradictions"}],
  "coverage": ["#193", "s2#45"],
  "deferred": [{"sessionId": "<session you did not read>", "reason": "one line why"}],
  "candidates": [{"kind": "skill", "skillId": "diva-existing-or-new-skill", "entry": {"content": "# …"}, "expectedDigest": null, "refs": ["#193"]}]
}
```

Every coverage ID must appear in some fact card's refs; every candidate must carry its
own nonempty `refs` array drawn from `coverage`. A candidate without `refs` is refused.
A plan with no candidates must either cite a fact card or list the session in `deferred`.

A skill candidate has `kind: "skill"`, `skillId`, `entry: {content, description?, files?}`,
`refs`, and `expectedDigest` from baseline (null for a new skill); one plan changes
each skill at most once. A persona candidate has `kind: "persona"`, `files`,
`expectedBaseRevision`, `expectedDraftDigest` from baseline, `summary` and `refs`.
Preserve the owner's exact baseline fields; never invent missing values. No useful
change means an empty `candidates` array with honest fact cards and coverage of the
evidence actually analyzed.

## Tool surface (verify, then report)

This Session must see exactly two tools: `skill` (load an installed skill, this
one included) and `dream_refine` (this run's only channel to the request).

If anything else is visible — a shell (`pwsh`, `bash`), file tools (`read`,
`write`, `edit`, `glob`, `grep`), MCP tools, subagents or web — the restriction
did not apply. Report it as a configuration defect and stop; never "work
around" the guard with the extra tool. A missing `dream_refine` is the same
defect seen from the other side.

## Write boundary

This Session is read-only: no file tools, no shell, and no writable path. The
only write is plan → `execute` staging, and that never touches the tree:

- allowed: a skill candidate for a new name, or for a skill `baseline` lists as
  harness-owned; a persona proposal for Laputa.
- refused by design: a skill `baseline` lists as `owner: user` (change the plan
  instead of retrying the same name), live skills, persona revisions and
  pointers, decisions, published versions.
- never: repository sources, `config.json`, `.artifacts/`, credentials, session
  logs.

Needing any change outside this list is a product decision for the owner, not a
task for this Session.

## Boundaries

Never edit live skills, persona drafts, revision pointers, decisions or published
versions directly, and never present a candidate as validated or active before the
owner reports a publication. Persona proposals are approved in the persona panel, skill
candidates in the evolution panel; `execute` only stages them.

Keep the Ticket result precise: distinguish request admission, analysis, candidate
creation, waiting for approval, blocking and actual publication.
