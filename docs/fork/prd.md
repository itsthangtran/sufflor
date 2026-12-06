# Sufflor meeting agent: product requirements

**Status:** Confirmed product direction. It describes the target behaviour, not what Sufflor does today. Sufflor gets capture, transcription and post-meeting notes from Yogurt, and the meeting agent is in development ([architecture](architecture.md)). §8 records the decisions made since, including where the first proof of concept deliberately does less than this document.

## 1. Product goal

Help someone participating in an engineering meeting follow the conversation, understand references to an unfamiliar codebase, and decide what to say. After the meeting, let them recover decisions and ask questions with sources. The app is a **private assistant to the participant**, not another attendee or an automated speaker.

The experience combines three ideas: Granola-style direct audio capture and post-meeting notes; an [Oh My Pi](https://github.com/can1357/oh-my-pi) / AgentKit-style orchestrator and observable subagents; and [hoangthoughts.com](https://hoangthoughts.com/)-inspired navigation from a selected item to its related branch. These are interaction references, not clone requirements.

## 2. Before the meeting: workspace and permissions

1. Create or open a named meeting workspace, then start from its folder or workspace entry. A workspace holds editable Markdown context: purpose, agenda, glossary, links to allowed repositories and response preferences. The user can prepare it before the call; they should not have to paste it again at Start.
2. Each capture creates a distinct session, with a stable identity and the context/profile used for that session. A recurring workspace may contain several sessions; opening one must not implicitly load another session's transcript, evidence or agent state. Shared workspace Markdown is intentional input, not permission to import previous meetings.
3. A profile selects AI provider and model and configures rules, lifecycle hooks, skills, subagent roles and approved MCP tools or AgentKit capabilities. Support user-selected providers, including a compatible custom endpoint; expose the actual destination. Let the user configure how suggestions sound, such as concise, natural, spoken English. Keep credentials in secure storage, not in Markdown, exported context or trace.
4. Before Start, show the meeting, audio source scope, readable roots, enabled capabilities and destinations permitted to receive data. The user starts capture explicitly after obtaining any required permission. A trusted profile may automate actions and send data within the shown grant without per-tool approval. Without such a grant, do not send transcript or code; block or ask before widening scope. Do not inherit ambient permissions from the user's workstation or another harness profile.

## 3. During the meeting: listen and assist in parallel

1. Capture system playback directly on the device. Do not join the meeting as a bot, use a bot participant, or silently broaden capture beyond what the user authorized. Make capture state and Stop clear. Speech silence alone is not transport loss; detect actual source/permission loss separately and indicate transcript gaps. No cloud audio or retained raw audio is required for this product.
2. Show transcript incrementally while audio is being captured. A slow, failed or unavailable model or scout must not block transcript display or turn an excerpt into a claim of complete coverage.
3. An orchestrator follows the discussion and uses the workspace context plus eligible transcript. It can delegate to scout/research subagents as technical topics arise, without requiring the user to restate a question or select a repo for each search. Live research is read-only within approved roots/capabilities. Agent output may identify the topic, explain a technical point, offer a sayable answer or ask a concise clarifying question. When grounded, cite the supporting transcript and code. When not grounded, label assumptions or distinguish genuinely competing interpretations; never present a keyword hit as verification.
4. Track references across turns and topic changes. For example, after discussion of the revenue report, “What about the slicer?” can refer to that report's slicer. After a topic switch to inventory, do not automatically resolve “it” back to revenue. Reconnect to an older topic when the speaker clearly refers back to it. Show a useful transcript-based reply or clarification without waiting for code research.
5. **Stop** ends capture and live agent work, revokes new live tool calls and outbound requests, and ignores stale completions. Handle window close and source loss explicitly rather than allowing capture or live work to continue invisibly. Stop cannot recall data already sent. Post-meeting analysis is a separate operation on the saved session, not a continuation of its live grant.

## 4. Two linked panels

The **main panel** is the live transcript and meeting-facing view: topics, explanations, possible answers and follow-up questions. The **trace panel** is the corresponding execution branch: orchestrator, subagent, delegated task, observable progress, tool call, redacted input, outcome and evidence. Show meaningful failures and cancellations as well as successes.

- From a transcript passage, topic or suggestion, select the relevant trace branch. From a trace evidence node, navigate back to its related main-panel item or source passage. A suggestion may link to multiple branches and sources; opening it must not show an unrelated global trace.
- Keep selections stable while new transcript and tool events arrive. Trace detail is inspectable on demand; it must not make the meeting-facing content unreadable.
- Use actual execution events for tool names, inputs, status and results. Optional public agent progress or decision summaries may explain what an agent is checking, but label them separately from execution events. Do not expose or require private chain-of-thought. Redact credentials and material outside the approved viewing scope. Distinguish local reads from content sent to a provider or MCP destination.
- Define persistent links between session, transcript spans, topics/suggestions, agent tasks, calls and evidence. Exact layout, left/right placement, visible graph edges, styling and framework are left to a later UI brainstorm. Two coordinated views and bidirectional navigation are requirements; a free-form graph canvas is not.

Illustrative navigation (synthetic):

```text
10:42 “What about the slicer?” → Revenue report / Slicer → Suggested reply
                                        ↕
Orchestrator → Code Scout → search("revenue slicer") → read("reports/Slicer.ts:42–65")
                                                 └── Evidence: reports/Slicer.ts:42
```

## 5. After the meeting

Reopen a completed session to see its transcript, trace, summary, decisions and action items. Ask follow-up questions against that session's authorized transcript, context and evidence; cite passages or evidence when available, and distinguish unsupported claims. Do not silently use another meeting, a changed repository file as if it were the original evidence, or a fresh cloud destination. Apply the session's approved policy or ask for new approval if needed. The app does not speak, post a response, message attendees or modify repositories on the user's behalf.

## 6. Privacy and extension boundaries

The app owns data permissions, session separation and cancellation. The runtime, prompts, rules, hooks, skills, subagents and MCP servers do not grant themselves authority. Enforce read roots and allowed tools independently of what agents are told; enforce disclosure at each provider/tool boundary, including subprocesses and MCP. Show the destination and safe record of what was sent. A provider failure never triggers a silent switch to another destination. No agents should gain unrestricted workstation access merely because they can read meeting context.

## 7. Acceptance scenarios

| Scenario | Pass condition |
|---|---|
| Workspace isolation | Start two sessions from one named workspace with distinct synthetic transcript markers; reopen each and verify context, transcript, trace and Q&A use only the selected session plus its intentionally configured workspace input. |
| Capture without a bot | In a consented test meeting, authorized system playback appears in the app without a new participant. Silence with valid audio frames does not stop capture; source/permission loss is visible and does not silently continue ingesting. |
| Parallel live UX | Delay a synthetic scout and introduce more speech. The later transcript appears before the scout completes; a scout/provider failure does not erase it. |
| Conversation continuity | Replay a revenue/Slicer follow-up, switch to inventory, then explicitly return to revenue. Resolve clear references correctly, do not carry the old topic over by default, and show a useful clarification when ambiguous. |
| Technical grounding | Use two synthetic repositories with similarly named features. Cite the corresponding source when there is sufficient evidence and mark unsupported or ambiguous explanations instead of fabricating an answer. Verify at least two configured response styles affect wording without changing the cited facts. |
| Real trace and panel links | From a suggestion, open the correct subagent/tool branch and return from evidence to the related main item. Verify tool input/outcome against recorded runtime events, not generated prose; verify that live updates do not change a selection being read. |
| Scoped automation | Run a trusted in-scope search without repeated approval. Attempt denied reads, denied tools and unauthorized sends through ordinary tools, hooks, skills and MCP. Observe zero out-of-scope reads or sends and no credential leaks in trace. |
| Stop and stale work | Stop while a scout or outbound request is in flight. Capture ends, no new live requests are dispatched, and late results do not mutate the stopped or next session. |
| Post-meeting use | Close and reopen a completed fixture session, read its summary and decisions, ask a supported and an unsupported question, and verify cited sources or an explicit uncertainty response. |

## 8. Implementation decisions

- **Platform, capture and ASR:** decided. Sufflor is a hard fork of Yogurt for macOS ([ADR-002](../decisions/ADR-002-hard-fork.md)): Electron, on-device capture without a bot, and Yogurt's local ASR, whose final lines feed the agent ([ADR-001](../decisions/ADR-001-asr.md)).
- **Runtime:** decided. The agent runs on the user's installed Oh My Pi over RPC, read-only by approval ([ADR-003](../decisions/ADR-003-agent-runtime.md)). The app keeps ownership of session and trace links.
- **Provider:** providers, model roles and credentials come from the user's Oh My Pi setup, which covers §2.3's user-selected providers and custom endpoints. Settings → Agent picks the main agent's model.
- **Read scope:** relaxed from §6. The agent may read outside the project's repositories and fetch public URLs with OMP's `read`, but it cannot write or run commands; data can reach only the model provider, those URLs and MCP tools the user allowlists.
- **Workspace:** a project is a folder's Markdown context the user writes (purpose, glossary, repositories to read). A folder is the project: its page holds that context, and each meeting uses the folder it was recorded in, or one the user picks in the note's Agent tab.
- **When cards appear:** the main agent looks at each batch of new final lines and creates a card only for a new technical topic or a technical question; the same topic updates its card; otherwise it stays silent.
- **UI:** an Agent tab in the note, next to Transcript and My notes. It works as a prompter: what was asked (the question quoted verbatim), then an English line to say. When the agent has to look in the code, it first shows what was asked with a holding sentence, then fills in the answer. Rows under each card show the main agent and any scouts; clicking one opens that whole session, as OMP shows it, in a pane on the right.
- **Deferred in the proof of concept:** post-meeting questions that read repositories (§5), Windows and Linux, and running without Oh My Pi installed.
- **Quality:** Synthetic acceptance does not prove real capture isolation, provider policy compatibility or useful latency during a live call. Measure latency on the real app; the proof of concept targets 15 s p50 from speech to card.
