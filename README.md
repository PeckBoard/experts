# PeckBoard Experts Plugin

The **experts** feature of Peckboard — knowledge / question / PM experts, their
MCP tools, data, and authenticated UI endpoints — packaged as a WebAssembly
component plugin written in **TypeScript** on the Peckboard component SDK
(`peckboard-plugin-sdk`). Core carries no experts logic; it loads and
dispatches to this plugin.

## What This Plugin Provides

- **MCP tools** (`mcp_tools` in `manifest.json` + the `mcp.tool.invoke` hook):
  `spin_up_experts`, `list_experts`, `ask_expert`, `read_expert_brief`,
  `record_expert_brief`, `pm_record_decision`, `pm_check_decisions`,
  `pm_escalate_to_user`.
- **The Experts page** (sidebar item, `http.request.before`,
  `GET /plugin-api/v1/experts`) and its **authenticated endpoints**
  (`http.request.authed`, run under the user's authority), all under
  `/api/plugin-ui/experts/`: `GET list`, `GET pm/decisions`,
  `POST pm/answer`, `PUT pm/decisions/:id`.
- **`session.user.answer`**: feeds the project's question expert when a user
  answers a worker's question.

"Expert-ness" is the plugin's own per-session metadata (kind / area / scope /
summary), never a core column. PM decisions, the one-shot supersession grants
and the knowledge briefs live in the plugin's document store (`pm_decisions`,
`pm_grants`, `expert_briefs`).

## Capabilities

`store`, `sessions-read` (list its experts), `sessions-write` (create, tag,
prime and resume experts), `files-read` (the file listing `spin_up_experts`
partitions), `questions` (the `session.user.answer` payload), `user-authority`
(the page's endpoints). See `manifest.json`.

## Layout

```
DESIGN.md         Migration design & open questions
manifest.json     The plugin manifest (tools, hooks, capabilities, routes, UI)
src/index.ts      Component entry (`handle`)
src/lib.ts        Hook dispatch
src/host.ts       Host-function wrappers (peckboard_* through the SDK's hostCall)
src/experts.ts    Knowledge experts: spin-up, partitioning, list, resolve
src/ask.ts        ask_expert (consult / reply)
src/brief.ts      record_expert_brief / read_expert_brief
src/pm.ts         PM expert: tools, decision store, authorization grants
src/http.ts       Served Experts page + authenticated /api/plugin-ui/experts endpoints
src/verdict.ts    allow / cancel / skip / response helpers
test/             vitest: pure logic, the manifest, and `handle` over fake host functions
```

## Build

```bash
npm ci
npm test            # vitest
npm run build       # peck-plugin-build -> dist/experts.wasm
```

`peck-plugin-build` needs the `peck-plugin` tool (on `PATH`, or `PECK_PLUGIN`).
CI builds and releases through `.github/workflows/release.yml`.
