// The component export `handle` over fake host functions
// (`setHostFunctionsForTesting`, see fakeHost.ts): hook routing, the page,
// the authed PM routes, the agent tools, the `session.user.answer` feed, and
// the errors a narrower grant produces.

import { beforeEach, describe, expect, it } from "vitest";
import {
  docStore,
  hostCalls,
  resetHostFunctions,
  restrictHostFunctions,
  sessionWorld,
  setHandlers,
} from "./fakeHost";
import { handle } from "../src/index";

const PROJECT = "p-1";
const API = "/api/plugin-ui/experts";

let world: ReturnType<typeof sessionWorld>;
let store: ReturnType<typeof docStore>;

function verdict(out: string): any {
  return JSON.parse(out);
}

function http(
  hook: string,
  method: string,
  path: string,
  query = "",
  body = "",
  params: Record<string, string> = {},
): any {
  const v = verdict(
    handle(
      hook,
      JSON.stringify({ method, path, query, body, headers: {}, params }),
    ),
  );
  expect(v.verdict).toBe("allow");
  const p = v.payload;
  const ct = p.headers["content-type"] as string;
  return {
    status: p.status,
    ct,
    body: ct.startsWith("application/json") ? JSON.parse(p.body) : p.body,
  };
}

function tool(name: string, args: unknown, sessionId = "s-worker"): any {
  return verdict(
    handle(
      "mcp.tool.invoke",
      JSON.stringify({
        tool: name,
        arguments: args,
        context: { sessionId, projectId: PROJECT },
      }),
    ),
  );
}

function handlers(): Record<string, (input: any) => unknown> {
  return {
    ...store.handlers,
    ...world.handlers,
    peckboard_list_project_files: () => ({
      files: [
        { path: "src/main.rs", size: 1200 },
        { path: "web/app.ts", size: 800 },
        { path: "README.md", size: 300 },
      ],
      truncated: false,
    }),
  };
}

function calls(name: string): any[] {
  return hostCalls
    .filter((c) => c.name === `peckboard_${name}`)
    .map((c) => c.input);
}

/// Spin up experts and return the ids of the permanent experts.
function spinUp(): { question: string; pm: string } {
  const v = tool("spin_up_experts", { max_experts: 1 });
  expect(v.verdict).toBe("allow");
  return { question: v.payload.question_expert, pm: v.payload.pm_expert };
}

beforeEach(() => {
  resetHostFunctions();
  world = sessionWorld(PROJECT);
  store = docStore();
  setHandlers(handlers());
});

describe("handle", () => {
  it("skips hooks it does not serve", () => {
    expect(verdict(handle("timer.tick", "{}"))).toEqual({ verdict: "skip" });
  });

  it("tolerates an empty or malformed payload", () => {
    expect(verdict(handle("mcp.tool.invoke", "")).verdict).toBe("cancel");
    expect(
      verdict(handle("http.request.before", "not json")).payload.status,
    ).toBe(404);
    expect(verdict(handle("session.user.answer", "{}"))).toEqual({
      verdict: "skip",
    });
  });

  it("serves the page with inline assets and only its own API prefix", () => {
    const r = http("http.request.before", "GET", "/plugin-api/v1/experts");
    expect(r.status).toBe(200);
    expect(r.ct).toMatch(/^text\/html/);
    expect(r.body).toContain("<title>Experts</title>");
    expect(r.body).not.toMatch(/<script[^>]+src=/);
    expect(r.body).not.toMatch(/<link[^>]+href=/);
    expect(r.body).toContain(`var API = "${API}";`);
    expect(r.body).not.toContain('"/api/plugin-ui/pm');
    expect(hostCalls).toEqual([]);
  });

  it("answers 404 for unknown public and authed paths", () => {
    expect(
      http("http.request.before", "GET", "/plugin-api/v1/experts/x").status,
    ).toBe(404);
    expect(
      http("http.request.authed", "GET", "/api/plugin-ui/pm/decisions"),
    ).toMatchObject({ status: 404 });
  });

  it("spins up knowledge experts plus the permanent question and PM experts", () => {
    const v = tool("spin_up_experts", { max_experts: 2, model: "mock:mcp" });
    expect(v.verdict).toBe("allow");
    expect(v.payload.experts.length).toBeGreaterThan(0);
    const creates = calls("create_session");
    expect(creates.map((c) => c.expert_kind)).toEqual([
      ...v.payload.experts.map(() => "knowledge"),
      "question",
      "pm",
    ]);
    for (const c of creates) {
      expect(c.is_expert).toBe(true);
      expect(c.model).toBe("mock:mcp");
    }
    // Every created session is tagged; knowledge experts and the question
    // expert are primed, the PM expert is not.
    expect(calls("session_meta_set")).toHaveLength(creates.length);
    expect(calls("dispatch_capture").map((c) => c.session_id)).toEqual([
      ...v.payload.experts.map((e: any) => e.session_id),
      v.payload.question_expert,
    ]);

    // A second run reuses the permanent experts.
    setHandlers(handlers());
    const again = tool("spin_up_experts", { max_experts: 1 });
    expect(again.payload.question_expert).toBe(v.payload.question_expert);
    expect(again.payload.pm_expert).toBe(v.payload.pm_expert);
    // Without `model` the sessions get the instance default (no model key).
    expect(calls("create_session").map((c) => "model" in c)).toEqual([false]);
  });

  it("lists experts for the page and the agent", () => {
    spinUp();
    const r = http("http.request.authed", "GET", `${API}/list`);
    expect(r.status).toBe(200);
    expect(r.body.experts.map((e: any) => e.expert_kind).sort()).toEqual(
      ["knowledge", "pm", "question"].sort(),
    );
    expect(tool("list_experts", {}).payload).toEqual(r.body);
  });

  it("asks an expert and relays the reply", () => {
    const { pm } = spinUp();
    setHandlers(handlers());
    const ask = tool("ask_expert", { question: "Who decides?", area: "pm" });
    expect(ask.payload).toMatchObject({ delivered: true, expert_id: pm });
    expect(calls("resume_session")[0]).toMatchObject({ session_id: pm });
    expect(calls("resume_session")[0].text).toContain("Who decides?");

    setHandlers(handlers());
    const reply = tool(
      "ask_expert",
      { answer: "The user.", reply_to_session_id: "s-worker" },
      pm,
    );
    expect(reply.payload).toEqual({
      delivered: true,
      reply_to_session_id: "s-worker",
    });
    expect(calls("resume_session")[0]).toMatchObject({
      session_id: "s-worker",
      text: "[Expert answer]\n\nThe user.",
    });
  });

  it("records and reads a knowledge brief in the expert_briefs collection", () => {
    spinUp();
    const knowledge = world.sessions.find((s) => s.meta?.kind === "knowledge")!;
    const rec = tool(
      "record_expert_brief",
      { brief: "Rust core." },
      knowledge.session.id,
    );
    expect(rec.payload).toMatchObject({ recorded: true, chars: 10 });
    expect(store.docs[`expert_briefs/${knowledge.session.id}`]).toMatchObject({
      session_id: knowledge.session.id,
      brief: "Rust core.",
    });
    const read = tool("read_expert_brief", {});
    expect(read.payload.briefs).toEqual([
      expect.objectContaining({ expert_id: knowledge.session.id }),
    ]);
  });

  it("runs the PM decision flow across tools and authed routes", () => {
    const { pm } = spinUp();
    setHandlers(handlers());

    // A worker records a decision; the PM expert is notified.
    const rec = tool("pm_record_decision", {
      title: "Database",
      decision: "SQLite only",
    });
    const decisionId = rec.payload.decision.id;
    expect(decisionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.docs[`pm_decisions/${decisionId}`]).toMatchObject({
      project_id: PROJECT,
      status: "answered",
      asked_by: "s-worker",
    });
    expect(calls("resume_session")[0]).toMatchObject({ session_id: pm });
    expect(
      tool("pm_check_decisions", { planned_change: "x" }).payload.decisions,
    ).toHaveLength(1);

    // Only the PM expert escalates.
    expect(
      tool("pm_escalate_to_user", { question: "Postgres?" }).payload.error,
    ).toMatch(/only the project's PM expert/);
    const esc = tool("pm_escalate_to_user", { question: "Postgres?" }, pm);
    expect(esc.payload.pending_count).toBe(1);

    // The page shows it pending; the user answers it.
    const board = http(
      "http.request.authed",
      "GET",
      `${API}/pm/decisions`,
      `project_id=${PROJECT}`,
    );
    expect(board.body.pending.map((d: any) => d.id)).toEqual([
      esc.payload.pending_id,
    ]);
    const ans = http(
      "http.request.authed",
      "POST",
      `${API}/pm/answer`,
      "",
      JSON.stringify({
        project_id: PROJECT,
        question_id: esc.payload.pending_id,
        answer: "No",
      }),
    );
    expect(ans).toMatchObject({ status: 200, body: { pending_count: 0 } });
    expect(store.docs[`pm_grants/${PROJECT}`]).toBe(1);

    // The PM expert spends the grant to supersede.
    const sup = tool(
      "pm_record_decision",
      {
        title: "Database",
        decision: "SQLite, no Postgres",
        supersedes_decision_id: decisionId,
      },
      pm,
    );
    expect(sup.payload.decision.status).toBe("answered");
    expect(store.docs[`pm_decisions/${decisionId}`]).toMatchObject({
      status: "superseded",
    });
    expect(store.docs[`pm_grants/${PROJECT}`]).toBe(0);
  });

  it("edits a decision from the page's {title, decision} body", () => {
    spinUp();
    const id = tool("pm_record_decision", { title: "A", decision: "B" }).payload
      .decision.id;
    const r = http(
      "http.request.authed",
      "PUT",
      `${API}/pm/decisions/${id}`,
      "",
      JSON.stringify({ title: "A2", decision: "B2" }),
      { id },
    );
    expect(r.status).toBe(200);
    expect(r.body.decision).toMatchObject({ title: "A2", decision: "B2" });
    expect(store.docs[`pm_decisions/${id}`]).toMatchObject({
      status: "superseded",
      superseded_by: r.body.decision.id,
    });
  });

  it("feeds a user's answer to the project's question expert", () => {
    const { question } = spinUp();
    setHandlers(handlers());
    const v = verdict(
      handle(
        "session.user.answer",
        JSON.stringify({
          asker_session_id: "s-worker",
          project_id: PROJECT,
          qa_text: "Q: tabs?\nA: spaces",
        }),
      ),
    );
    expect(v).toEqual({ verdict: "allow", payload: { fed: 1 } });
    expect(calls("resume_session")).toEqual([
      expect.objectContaining({ session_id: question }),
    ]);
  });

  it("cancels an unknown tool", () => {
    expect(tool("nope", {}).verdict).toBe("cancel");
  });

  it("returns a denied host call as the tool's error", () => {
    setHandlers({
      ...handlers(),
      peckboard_list_sessions: () => {
        throw "denied: capability 'sessions-read' is not granted";
      },
    });
    const v = tool("list_experts", {});
    expect(v.verdict).toBe("allow");
    expect(v.payload.error).toMatch(/^denied: capability 'sessions-read'/);
    // The answer feed must not look like a cancel of the user's answer.
    expect(
      verdict(
        handle(
          "session.user.answer",
          JSON.stringify({ project_id: PROJECT, qa_text: "Q/A" }),
        ),
      ),
    ).toEqual({ verdict: "skip" });
  });

  it("turns a denied store call into a 400 the page shows", () => {
    setHandlers({
      ...handlers(),
      peckboard_store_list: () => {
        throw "denied: capability 'store' is not granted";
      },
    });
    const r = http(
      "http.request.authed",
      "GET",
      `${API}/pm/decisions`,
      `project_id=${PROJECT}`,
    );
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/^denied: capability 'store'/);
  });

  it("reports a host function outside the manifest as unavailable", () => {
    restrictHostFunctions(["caller_scope"]);
    const v = tool("spin_up_experts", {});
    // rc.2 SDK: "… not available"; A10 SDK (per-function imports): "… is not
    // imported by this component".
    expect(v.payload.error).toMatch(/not available|not imported/);
  });
});
