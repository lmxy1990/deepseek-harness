# DSH Agent Runtime source guide

English | [中文](agent-runtime-source-guide.zh.md)

This tutorial explains DeepSeek Harness from the smallest useful Agent model to its Cordis-based plugin runtime. Read it when you want to trace a user request through Session, AgentLoop, LLM, tools, prompt assembly, compaction, and plugin composition, then verify each explanation against the source and tests.

## Table of Contents

- [0. How to use this guide](#0-how-to-use-this-guide)
- [1. One-page model](#1-one-page-model)
- [2. One task from input to completion](#2-one-task-from-input-to-completion)
- [3. Session and model messages](#3-session-and-model-messages)
- [4. AgentLoop, turns, and steps](#4-agentloop-turns-and-steps)
- [5. System prompt assembly](#5-system-prompt-assembly)
- [6. LLM preparation and streaming](#6-llm-preparation-and-streaming)
- [7. Tools and external actions](#7-tools-and-external-actions)
- [8. Context compaction](#8-context-compaction)
- [9. Cordis and `ctx`](#9-cordis-and-ctx)
- [10. Everything important is a plugin](#10-everything-important-is-a-plugin)
- [11. Cancellation, errors, and recovery](#11-cancellation-errors-and-recovery)
- [12. Profiles, bundles, and application startup](#12-profiles-bundles-and-application-startup)
- [13. A staged source-reading map](#13-a-staged-source-reading-map)
- [14. Tests as executable explanations](#14-tests-as-executable-explanations)
- [Appendix A: terms and events](#appendix-a-terms-and-events)

<a id="0-how-to-use-this-guide"></a>

## 0. How to use this guide

This is a tutorial first and a source index second. Follow the chapters in order once, then use the source locations and questions to revisit one capability at a time.

The recurring method is:

```text
concept → runtime sequence → source symbols → design reason → tests → questions
```

When a source location is named, open the file and search for the symbol rather than relying on a line number. The source remains authoritative when implementation details move.

The guide assumes basic TypeScript and Cordis familiarity. If `ctx`, services, effects, scopes, or waterfall events are unfamiliar, read the [Cordis primer](cordis-primer.md) before chapter 9.

### What to keep separate

Do not collapse these terms into one word:

| Term | Meaning in this guide |
| --- | --- |
| `messages` | The model-visible message list for one request. |
| Session | Durable events and facts from which messages and projections can be reconstructed. |
| State | A current view derived from Session or held temporarily by a live runtime object. |
| `ctx` | The Cordis context that provides services, lifecycle, events, and plugin composition. |
| AgentLoop | The service that drives turns and steps. |

### Questions

1. Which part of the system is durable: `messages`, Session, or the live Agent object?
2. Which object lets a plugin access `llm`, `tools`, and `sessions` without constructing them directly?
3. Why does this guide introduce Cordis after the basic Agent flow?

<a id="1-one-page-model"></a>

## 1. One-page model

The smallest useful Agent can be described as four parts:

```text
messages + model + tools + loop
```

The loop reads the current messages, asks the model for either a final answer or an action, executes actions, appends results, and repeats.

```mermaid
flowchart TD
    M[Messages] --> L[Loop]
    L -->|request| Model[Model]
    Model -->|final answer| Done[Return]
    Model -->|tool call| Tools[Tools]
    Tools -->|tool result| L
    L -->|append response and result| M
```

DSH keeps this semantic core but replaces the in-memory message array with a Session-backed projection and replaces direct object construction with Cordis services.

```mermaid
flowchart TD
    Session[Session events] --> Projection[Projection and deriveMessages]
    Projection --> Loop[AgentLoop]
    Loop --> Prompt[SystemPrompt]
    Prompt --> LLM[ctx.llm]
    LLM -->|final or tool call| Loop
    Loop --> Tools[ctx.tools]
    Tools -->|result| Loop
    Loop -->|append durable events| Session
    Runtime[ Cordis ctx ] -. provides .-> Session
    Runtime -. provides .-> Loop
    Runtime -. provides .-> LLM
    Runtime -. provides .-> Tools
```

The first mental model is therefore:

```text
Session → messages → AgentLoop → LLM → Tools → Session
```

The second model explains why DSH is extensible:

```text
Cordis ctx → services + events + lifecycle → replaceable plugins
```

### Source map

- `packages/core/agent-loop/src/index.ts`: the `AgentLoop` service and Agent creation or resume.
- `packages/core/agent-loop/src/agent.ts`: the live Agent driver, step preparation, model stream, tool execution, and durable writes.
- `packages/core/session/src/index.ts`: Session append, event access, and `deriveMessages()`.
- `packages/llm/llm/src/index.ts`: the LLM service, adapter registration, call preparation, and streaming.
- `packages/core/tools/src/index.ts`: tool registration, resolution, policy, and execution.

### Questions

1. In the first diagram, what causes the loop to continue after a tool call?
2. In the DSH diagram, which arrows represent durable writes rather than ordinary function return values?
3. What does Cordis add that the four-part minimal Agent does not?

<a id="2-one-task-from-input-to-completion"></a>

## 2. One task from input to completion

Read this chapter as the master trace. Later chapters zoom into one box at a time.

```mermaid
sequenceDiagram
    participant App as Web / CLI / SDK
    participant Factory as AgentLoop
    participant Agent
    participant Session
    participant Prompt as SystemPrompt
    participant LLM
    participant Tools

    App->>Factory: create() or resume()
    Factory->>Session: create or open Session
    App->>Agent: send user message
    Agent->>Session: append inbox event
    Agent->>Session: append turn/start
    Agent->>Prompt: assemble(context, modelSelection, toolSet)
    Prompt-->>Agent: prompt assembly
    Agent->>Agent: dispatch agent/pre-step
    Agent->>Session: append step/start
    Agent->>LLM: prepareCall()
    Agent->>Session: deriveMessages()
    Agent->>LLM: stream(request)
    LLM-->>Agent: assistant stream
    alt final response
        Agent->>Session: append assistant/message
    else tool call
        Agent->>Session: append assistant message or attempt
        Agent->>Tools: execute(tool call batch)
        Tools-->>Agent: tool results
        Agent->>Session: append tool/call and tool/result
        Agent->>Agent: start next step
    end
    Agent->>Session: append step/end and turn/end
```

The names in the sequence are deliberate. The model does not directly mutate Session, and a tool does not directly decide whether the turn ends. AgentLoop owns the orchestration while Session records the facts needed by later requests and recovery.

### Runtime reading order

1. Start at `AgentLoop.create()` or `AgentLoop.resume()` in `packages/core/agent-loop/src/index.ts`.
2. Follow the created `ReactLoopAgent` in `packages/core/agent-loop/src/agent.ts`.
3. Read `kick()`, `turn()`, `preStep()`, and `step()` in that order.
4. Follow `prepareRequest()` and `buildRequest()` when the step reaches model preparation.
5. Follow the `ctx.llm` and `ctx.tools` calls into their service implementations.
6. Follow each `session.append()` call back to `Session.commit()` and the relevant event type.

### Why this order matters

The same Agent can have several steps in one turn. A step is one model request and its immediate tool work; a turn is the larger unit that owns input admission and the step sequence. Treating every model request as a new independent conversation hides the reason Session and the loop are coupled.

### Questions

1. Where is the first durable turn marker written?
2. Which component decides whether a tool call starts another step?
3. Which two functions should you read after finding a request-assembly bug?

<a id="3-session-and-model-messages"></a>

## 3. Session and model messages

A direct implementation can keep `messages` in an array. DSH instead treats the Session log as the source of model context and derives the message list for each request.

```mermaid
flowchart LR
    Events[Durable Session events] --> Surface[Session surface]
    Surface --> Projection[Message projection]
    Projection --> Messages[deriveMessages()]
    Messages --> Request[LLM request]
    Events --> Recovery[Resume / fork / repair]
    Events --> UI[Transcript and projections]
```

The important distinction is:

```text
messages = one request's model view
Session  = durable facts from which that view is reconstructed
```

`Session.append()` validates and commits events. `Session.deriveMessages()` projects the current model history from those committed events. `deriveEventMessage()` handles the event-to-message conversion for individual events.

### Core source locations

- `packages/core/session/src/index.ts`: `Session.append()`, `Session.commit()`, `Session.deriveMessages()`, and `Session.deriveEventMessage()`.
- `packages/core/session/src/types.ts`: the `SessionEventMap`, message event types, request records, and surface metadata.
- `packages/core/session/src/surface.ts`: surface replacement and the rules for durable history changes.
- `packages/core/session/src/tool-history.ts`: model-visible tool history and declarations.

### Why Session is more useful than an unqualified state object

A live state object tells you what the current process believes. A Session additionally records how that fact became true, supports a new process reconstructing the same view, and gives forks, transcripts, repair, and projections a common source.

Session is not all runtime state. Abort signals, active promises, network connections, locks, and in-process caches remain live runtime resources. Session stores durable facts and outcomes; projections turn those facts into current views.

### Model-visible means logged

If a prompt, user message, tool declaration, tool result, or other input reaches the model, the Session must contain enough information to reconstruct it. This is why system messages and tool history are not merely local variables assembled once and discarded.

### Questions

1. What is the difference between a Session event and a message returned by `deriveMessages()`?
2. Which runtime values should not be persisted as Session facts?
3. Why does a Session log help a resumed Agent avoid inventing history?

<a id="4-agentloop-turns-and-steps"></a>

## 4. AgentLoop, turns, and steps

`AgentLoop` is the default driver for the standard “call the model, run tools, repeat” lifecycle. It creates or resumes Agents; the live `ReactLoopAgent` drives turns and steps.

```mermaid
flowchart TD
    Input[Inbox input] --> Turn[turn()]
    Turn --> Pre[preStep()]
    Pre -->|enter| Step[step()]
    Pre -->|reject| End[turn ends without model call]
    Step --> Request[prepareRequest and buildRequest]
    Request --> Stream[LLM stream]
    Stream -->|final| StepEnd[step/end]
    Stream -->|tool calls| Execute[tools.execute()]
    Execute --> Step
    StepEnd --> More{more input or tool work?}
    More -->|yes| Pre
    More -->|no| TurnEnd[turn/end]
```

The current source uses these important symbols:

- `AgentLoop` in `packages/core/agent-loop/src/index.ts` provides `create()` and `resume()`.
- `ReactLoopAgent` in `packages/core/agent-loop/src/agent.ts` owns the live driver.
- `kick()` reserves the driver and repeatedly invokes `turn()`.
- `turn()` appends turn boundaries, proposes steps, handles step recovery, and decides when the turn closes.
- `preStep()` claims inbox input, resolves the model selection and tool set, assembles the prompt, and dispatches `agent/pre-step`.
- `step()` opens the step, prepares and freezes the request, consumes the LLM stream, executes tools, and settles durable assistant output.
- `prepareRequest()` resolves the request route and binds the LLM adapter before model-visible input is admitted.
- `buildRequest()` derives the Session messages and creates the immutable request sent to the adapter.

The event listeners around these methods are extension points. They are not an invitation to mutate private loop state: they allow plugins to contribute decisions while the loop retains ownership of ordering, cancellation, and durable settlement.

### Questions

1. Why is `preStep()` separate from `step()`?
2. What makes a turn different from a step?
3. Which method is the right place to inspect if the provider and model are fixed too late?

<a id="5-system-prompt-assembly"></a>

## 5. System prompt assembly

The system prompt is not a string hidden inside `ctx`. `ctx.systemPrompt` is a service that collects ordered sections, runtime contexts, variables, and tool schemas, then assembles a prompt for a proposed step.

```mermaid
flowchart TD
    PluginA[Prompt contribution plugin] --> Service[ctx.systemPrompt]
    PluginB[Runtime context provider] --> Service
    Tools[Resolved tool set] --> Service
    Selection[Provider / model selection] --> Service
    Service --> Assemble[assemble()]
    Assemble --> Refresh[refreshContext()]
    Refresh --> Project[Agent system-prompt projection]
    Project --> Event[Session system/message]
    Event --> Messages[Session.deriveMessages()]
    Messages --> LLM[LLM request]
```

The main source path is:

```text
ReactLoopAgent.preStep()
  → systemPrompt.assemble(...)
  → agent/pre-step waterfall
  → systemPrompt.refreshContext(...)
  → this.systemPrompt.project(...)
  → session.append('system/message', ...)
  → session.deriveMessages()
  → llm.stream()
```

Read `packages/core/system-prompt/src/index.ts` for `section()`, `context()`, `tools()`, `variable()`, `assemble()`, and `refreshContext()`. Read `SystemPromptProjection.project()` in `packages/core/agent-loop/src/runtime-context.ts` for the Agent-owned durable prompt projection. Then read the prompt calls in `packages/core/agent-loop/src/agent.ts`, the `system/message` event in `packages/core/session/src/types.ts`, and message derivation in `packages/core/session/src/index.ts`.

A plugin contributes prompt material through a registration rather than editing AgentLoop. The system prompt service orders contributions deterministically, resolves variables for the current assembly, and can project the selected tool declarations into the model-visible prompt or request representation.

The prompt is recorded because model-visible content must be reconstructable. A process-local string would be insufficient for resume, replay, request reconstruction, or auditing. The Session surface gives the current prompt a durable position while allowing prompt updates to replace the effective system head safely.

### Add one prompt section

```ts ignore-check
ctx.systemPrompt.section({
  name: 'my-plugin:guidance',
  order: 500,
  text: 'Use the repository conventions when editing files.',
})
```

The registration is owned by the plugin scope and is removed with that scope. The section becomes part of the next applicable assembly; the AgentLoop remains unchanged.

### Questions

1. Why does `ctx.systemPrompt` assemble a prompt instead of exposing one mutable string?
2. Which event makes the effective system prompt reconstructable from Session?
3. Where would you look to understand how a custom prompt section is ordered?

<a id="6-llm-preparation-and-streaming"></a>

## 6. LLM preparation and streaming

The AgentLoop does not call a vendor SDK directly. It asks the LLM service to resolve a route and prepare an adapter call, then streams the request through that prepared call.

```mermaid
flowchart LR
    Agent[AgentLoop] --> Prepare[ctx.llm.prepareCall()]
    Prepare --> Route[provider / model adapter]
    Agent --> Assemble[immutable request]
    Route --> Stream[preparedCall.stream()]
    Assemble --> Stream
    Stream --> Chunks[usage / text / tool / finish chunks]
    Chunks --> Agent
```

Read `packages/llm/llm/src/index.ts` in this order:

1. `registerAdapter()` to see how providers become replaceable registrations.
2. `resolveModelInfo()` and `resolveCallConfig()` to see route and capability resolution.
3. `prepareCall()` to see the one-shot adapter binding.
4. `stream()` and the adapter-facing `forAdapter()` path to see dispatch and terminal chunks.

`packages/llm/llm/src/types.ts` defines the request, stream, adapter, content, and capability types. Concrete provider packages such as `packages/llm/llm-deepseek/` and `packages/llm/llm-pi-ai/` implement provider-specific behavior behind those types.

The separation protects the loop from provider details and prevents one request from combining capabilities from different adapter generations. It also gives plugins a stable place to replace or add providers without changing AgentLoop.

### Questions

1. What does `prepareCall()` bind that a later raw `stream()` call should not rediscover?
2. Which package should change when adding a new provider-specific adapter?
3. Why should AgentLoop depend on the LLM service instead of a vendor SDK?

<a id="7-tools-and-external-actions"></a>

## 7. Tools and external actions

A model tool call is an instruction, not an external effect. The tool pipeline validates the call, applies scope and policy, executes it through the selected executor, renders a result, and records the outcome for the next model request.

```mermaid
sequenceDiagram
    participant LLM
    participant Agent
    participant Registry as Tool registry
    participant Policy
    participant Executor
    participant Session

    LLM->>Agent: tool call
    Agent->>Session: assistant message or attempt
    Agent->>Registry: resolve tool set
    Agent->>Policy: pre-execute checks
    Policy-->>Agent: allow / ask / deny
    Agent->>Executor: execute(call batch)
    Executor-->>Agent: canonical result and rendered result
    Agent->>Session: tool/call and tool/result
    Agent->>LLM: next request with result
```

Read `packages/core/tools/src/index.ts` for `register()`, `resolve()`, `definitions()`, `checkGuards()`, and `execute()`. Read the native and PTC executor packages for the two execution strategies. Read `packages/core/session/src/tool-history.ts` for how tool declarations and prior tool activity become model-visible history.

Registering a tool is an extension. The tool definition owns its name, description, input schema, output declaration, and execution body; the registry and executor own discovery, validation, restrictions, concurrency, cancellation, and logging.

```ts ignore-check
ctx.tools.register(defineTool({
  name: 'read_file',
  description: 'Read one text file.',
  parameters: { path: { type: 'string', required: true } },
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  async execute({ path }, exec) {
    return readFile(path, { encoding: 'utf8', signal: exec.signal })
  },
}))
```

A normal tool failure is a result the model can process; it is not automatically a fatal turn error. Unknown outcomes, cancellation, or missing durable results have separate recovery semantics.

### Questions

1. Why is tool registration separate from tool execution?
2. Which component decides whether a tool is visible for the current step?
3. Why must a tool result be written to Session before the next model request?

<a id="8-context-compaction"></a>

## 8. Context compaction

Compaction is the controlled transformation of old Session history into a smaller durable representation. It is not an in-memory `slice(-N)` operation.

```mermaid
flowchart TD
    History[Growing Session surface] --> Meter[Token meter]
    Meter --> Pressure{pressure or overflow?}
    Pressure -->|no| Request[Normal request]
    Pressure -->|yes| Select[select compactable range]
    Select --> Preserve[keep system head and balanced tool history]
    Preserve --> Summarize[summary LLM call]
    Summarize --> Record[compaction events and replacement]
    Record --> Reproject[derive new messages]
    Reproject --> Request
```

Read `packages/compaction/compaction-basic/src/index.ts` for the plugin and its `agent/pre-step`, `agent/request`, and `agent/request-error` listeners. Read `region.ts` for `selectCompactableRange()` and the surface replacement transaction. Read `summarizer.ts` for the auxiliary LLM call and summary framing. Read `packages/llm/token-meter/` for request pricing and pressure measurement.

The compaction plugin protects the effective system head, selects balanced history, records the summary and replacement durably, and retries only when the new Session surface makes a retry reconstructable. A later `system/message` in ordinary history can be treated differently from the system head at surface node zero.

Compaction is a plugin because the loop should own execution order while a separate capability owns retention policy, token measurement, summary generation, and overflow recovery. Other plugins can prune tool results or offload images without rewriting the loop.

### Questions

1. Why is compaction a Session transformation rather than a mutation of an in-memory message array?
2. Which system prompt must remain outside an ordinary compactable range?
3. Which listener handles a provider-confirmed context-window overflow?

<a id="9-cordis-and-ctx"></a>

## 9. Cordis and `ctx`

Cordis supplies the runtime mechanisms; DSH supplies the Agent-domain services and event protocols.

```mermaid
flowchart TD
    Cordis[Cordis] --> Context[ctx]
    Cordis --> Plugin[plugin loading]
    Cordis --> Inject[inject dependencies]
    Cordis --> Effects[effect and disposal]
    Cordis --> Events[typed events]
    Context --> DSH[DSH services]
    DSH --> Session[Session]
    DSH --> Loop[AgentLoop]
    DSH --> LLM[LLM]
    DSH --> Tools[Tools]
    DSH --> Prompt[SystemPrompt]
```

`ctx` is not `messages`, not Session, and not the complete live Agent state. It is the current plugin scope's service context, lifecycle owner, event dispatcher, and composition surface.

`AgentLoop` declares its dependencies in `packages/core/agent-loop/src/index.ts` through its `inject` list. It receives `agents`, `sessions`, `llm`, `tools`, `systemPrompt`, and `sessionProjections` from the context rather than constructing concrete implementations. A plugin can therefore replace a provider while the consumer continues to use the same service definition.

Use `ctx.on()` for event participation and `ctx.effect()` for registrations that need explicit cleanup. Registration effects belong to the plugin scope; unloading the plugin removes its listeners, tools, adapters, and other owned resources.

Read [the Cordis primer](cordis-primer.md), then compare `AgentLoop.inject`, `ctx.systemPrompt.section()`, `ctx.tools.register()`, and `ctx.llm.registerAdapter()` in their owning packages.

### Questions

1. What does Cordis know about an Agent, and what does only DSH define?
2. Why does `inject` make an implementation replaceable?
3. What should happen to a tool registration when its plugin scope unloads?

<a id="10-everything-important-is-a-plugin"></a>

## 10. Everything important is a plugin

“One plugin per capability” does not mean every helper function is independently replaceable. It means major runtime capabilities have service definitions, providers or registrations, consumers, and lifecycle ownership that can be composed through Cordis.

```mermaid
flowchart LR
    Config[Profile and patch config] --> Composition[Plugin composition]
    Composition --> Services[ctx services]
    Services --> Loop[AgentLoop]
    Services --> LLM[LLM provider]
    Services --> Tools[Tool registry and executor]
    Services --> Session[Session store]
    Services --> Compaction[Compaction engine]
    Extension[Custom plugin] -->|register / listen / replace| Services
```

The extension choices are different in weight:

| Goal | First extension point |
| --- | --- |
| Add a tool | `ctx.tools.register()` |
| Add prompt guidance | `ctx.systemPrompt.section()` |
| Add dynamic context | `ctx.systemPrompt.context()` |
| Adjust step admission | `agent/pre-step` |
| Adjust request policy | `agent/request` |
| React to model failure | `agent/request-error` |
| Observe or alter tool execution | `tools/pre-execute`, `tools/execute`, `tools/post-execute` |
| Add or replace a model route | `ctx.llm.registerAdapter()` |
| Add compaction behavior | Compaction service or listeners |
| Replace the entire lifecycle | A custom Agent or AgentLoop |

Prefer the smallest extension point that expresses the behavior. Replacing AgentLoop is possible, but it inherits the obligations of turn and step ordering, Session events, cancellation, recovery, and model-visible reconstruction.

The phrase “everything is a plugin” therefore means:

```text
Cordis provides the mechanism.
DSH defines the Agent semantics.
Plugins provide implementations and contributions.
Profiles choose the composition.
```

### Questions

1. When should a new behavior be an event listener rather than a new AgentLoop?
2. Which replacement is usually lighter: a new LLM adapter or a new AgentLoop?
3. What obligations remain when a plugin replaces a core implementation?

<a id="11-cancellation-errors-and-recovery"></a>

## 11. Cancellation, errors, and recovery

The happy path is only part of the runtime. DSH records settled outcomes and treats cancellation, provider errors, tool failures, and unknown external effects as distinct cases.

```mermaid
flowchart TD
    Work[LLM or tool work] --> Signal{AbortSignal?}
    Signal -->|aborted| Cancel[settle cancellation and preserve known output]
    Signal -->|active| Outcome{outcome}
    Outcome -->|success| Durable[append durable message or result]
    Outcome -->|provider error| Attempt[append assistant/attempt]
    Attempt --> Retry[request-error / retry / compaction]
    Outcome -->|tool failure| ToolResult[append structured tool result]
    Outcome -->|process loss| Unknown[repair as unknown outcome]
```

Read `packages/core/agent-loop/src/agent.ts` for the driver boundary, stream settlement, request errors, and cancellation causes. Read `packages/core/session/src/repair.ts` for conservative repair of tool calls whose results are missing. Read `packages/core/agent-loop/src/assistant-stream.ts` for the durable settlement of streamed assistant output.

A missing tool result does not prove that the tool had no side effect. Recovery therefore distinguishes “not started,” “started without result,” and inherited history after a fork. A retry is safe only when the tool semantics or external verification justify it.

The source and tests are especially valuable here because failure guarantees are part of the Agent contract, not incidental implementation details.

### Questions

1. Why can a missing tool result represent an unknown external state?
2. Which output can be preserved when a streamed assistant response is cancelled?
3. Where should you look for the policy that decides whether a missing result may be retried?

<a id="12-profiles-bundles-and-application-startup"></a>

## 12. Profiles, bundles, and application startup

A Profile is a composition of plugins and configuration; it is not the Agent itself. The supported launcher creates the application context, mounts the selected bundles, and only then makes Agent services available.

```mermaid
flowchart TD
    CLI[dsh --profile web/headless/sdk] --> Profile[profile selection]
    Profile --> Bundles[ordered bundles]
    Bundles --> Patch[cordis patch layers]
    Patch --> Loader[Cordis loader]
    Loader --> Context[application ctx]
    Context --> Services[LLM / Session / Tools / AgentLoop]
    Services --> Agent[Agent instance]
```

Read `docs/architecture.md` for application-launch rules and bundle composition. Then inspect `packages/bundle/base/`, the profile-specific bundles, and `packages/boot/` to see how the runtime is assembled before an Agent is created.

This distinction helps when debugging configuration: a missing tool may be a registration problem, a bundle problem, a profile patch problem, or an Agent scope problem. The source of the failure depends on which layer owns the composition.

### Questions

1. What is the difference between a Profile and an Agent?
2. At which stage does a Cordis plugin become part of the application context?
3. If `ctx.llm` is unavailable, which composition layers should you inspect first?

<a id="13-a-staged-source-reading-map"></a>

## 13. A staged source-reading map

Use the following sequence instead of opening every package at once.

```mermaid
flowchart LR
    A[Minimal model] --> B[Full turn trace]
    B --> C[Session and messages]
    C --> D[AgentLoop]
    D --> E[System prompt]
    E --> F[LLM]
    F --> G[Tools]
    G --> H[Compaction]
    H --> I[Cordis]
    I --> J[Extension and replacement]
    J --> K[Recovery and startup]
```

### Stage 1: establish the vocabulary

Read `docs/architecture.md`, the AgentLoop README, the Session README, the LLM README, and the tools README. Do not attempt to memorize every option; identify each package's service and consumer.

### Stage 2: trace one step

Read `ReactLoopAgent.preStep()`, `turn()`, `step()`, `prepareRequest()`, and `buildRequest()`. Follow the calls into `Session.deriveMessages()`, `Llm.prepareCall()`, `Llm.stream()`, and `Tools.execute()`.

### Stage 3: understand model-visible input

Read `SystemPrompt.assemble()`, `SystemPrompt.refreshContext()`, the Agent prompt projection, `system/message`, and `Session.deriveMessages()`. Then inspect the system-prompt admission and projection tests.

### Stage 4: understand external effects

Read tool registration and resolution, the selected executor, tool history, and tool-call tests. Trace one successful call and one ordinary tool failure.

### Stage 5: understand history reduction

Read the compaction README, `BasicCompactionEngine`, `selectCompactableRange()`, the summarizer, token measurement, and Session surface replacement.

### Stage 6: understand composition

Read the Cordis primer, `AgentLoop.inject`, the service registration sites, lifecycle effects, and profile or bundle configuration.

### Questions

1. Which stage should you complete before studying compaction?
2. Which source symbol is the bridge between the model request and the durable Session history?
3. Why are tests included in the reading sequence instead of left until the end?

<a id="14-tests-as-executable-explanations"></a>

## 14. Tests as executable explanations

Source files explain mechanisms; tests state the behavior that must remain true. For each topic, read one implementation file and one focused test file together.

| Topic | Starting tests |
| --- | --- |
| Session append and derivation | `packages/core/session/tests/append.spec.ts`, `session.spec.ts` |
| Session recovery and forks | `packages/core/session/tests/repair.spec.ts`, `fork.spec.ts` |
| Agent loop | `packages/core/agent-loop/tests/loop.spec.ts`, `resume.spec.ts` |
| Prompt admission | `packages/core/agent-loop/tests/system-prompt-admission.spec.ts` |
| Prompt projection | `packages/core/agent-loop/tests/system-prompt-projection.spec.ts` |
| Request reconstruction | `packages/core/agent-loop/tests/request-reconstruction.spec.ts` |
| Request freezing | `packages/core/agent-loop/tests/request-freeze.spec.ts` |
| Tool calls and ordering | `packages/core/agent-loop/tests/tool-calls.spec.ts`, `tool-order.spec.ts` |
| Cancellation and lifecycle | `packages/core/agent-loop/tests/cancel.spec.ts`, `resource-lifecycle.spec.ts` |
| LLM assembly and streams | `packages/llm/llm/tests/assembler.spec.ts`, `assistant-stream.spec.ts` |
| Compaction | `packages/compaction/compaction-basic/tests/compaction-basic.spec.ts`, `manual-compaction.spec.ts` |

When a test surprises you, treat the surprise as a question about the contract. Find the smallest source function that establishes the behavior, then return to the package README for the public explanation.

### Questions

1. Which test would you read to verify that a prompt change reaches the model-visible request?
2. Which test would you read to understand an interrupted tool call?
3. How can a test reveal a lifecycle guarantee that is not obvious from a type definition?

<a id="appendix-a-terms-and-events"></a>

## Appendix A: terms and events

### Core terms

| Term | Short explanation |
| --- | --- |
| Agent | A live owner of one Session and its turn driver. |
| Turn | A larger unit that admits input and contains one or more steps. |
| Step | One prepared model request and its immediate assistant/tool work. |
| Session | Durable event history and the source for projections and model context. |
| Projection | A derived view folded from committed Session events. |
| Surface | The current visible arrangement of Session history after replacements and forks. |
| Attempt | A settled assistant generation that may or may not become model history. |
| Adapter | A provider-specific implementation behind the LLM service. |
| Compaction | A durable reduction of selected Session history. |

### Important event families

```text
turn/start, turn/end
step/start, step/end
user/message, system/message, developer/message
assistant/message, assistant/attempt
request/header, request/context
 tool/call, tool/result
compaction/start, compaction/summary, compaction/replacement
```

The exact event payloads and compatibility rules belong to the Session types and format documentation. Use this list only to orient the first source search.

### Final review questions

1. Can you explain the path `Session → messages → AgentLoop → LLM → tools → Session` without opening the source?
2. Can you name one place to add a tool, one place to add prompt guidance, and one place to replace a model provider?
3. Can you explain why a custom AgentLoop must preserve Session reconstruction and lifecycle semantics?
