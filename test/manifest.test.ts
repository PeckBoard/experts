import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// manifest.json is static (embedded into the component by `peck-plugin
// pack`); these tests keep it in step with the code it describes.
const manifest = JSON.parse(
  readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
);
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

describe("manifest", () => {
  it("carries the required identity fields", () => {
    expect(manifest.id).toBe("experts");
    expect(manifest.name).toBe("Experts");
    expect(manifest.description).toBeTruthy();
    expect(manifest.concurrency).toBe(1);
  });

  it("declares the hooks the dispatcher serves", () => {
    expect(manifest.hooks).toEqual([
      "mcp.tool.invoke",
      "http.request.before",
      "http.request.authed",
      "session.user.answer",
    ]);
  });

  it("requests exactly the capabilities the code uses", () => {
    expect([...manifest.capabilities].sort()).toEqual(
      [
        "store", // PM decisions, grants, briefs
        "sessions-read", // list_sessions (the plugin's experts)
        "sessions-write", // create, tag, prime, resume experts
        "files-read", // list_project_files for spin_up_experts
        "questions", // session.user.answer payload (hooks_only)
        "user-authority", // the authenticated page routes
      ].sort(),
    );
    expect(manifest.network).toBeUndefined();
    expect(manifest.settings).toBeUndefined();
    expect(manifest.secrets).toBeUndefined();
  });
  it("marks questions hooks_only: it calls none of its functions", () => {
    expect(manifest.hooks_only).toEqual(["questions"]);
  });

  it("keeps every authed route under the plugin's own prefix", () => {
    expect(manifest.routes.public).toEqual([
      { method: "GET", path: "/plugin-api/v1/experts" },
    ]);
    expect(manifest.routes.authed).toEqual([
      { method: "GET", path: "/api/plugin-ui/experts/list" },
      { method: "GET", path: "/api/plugin-ui/experts/pm/decisions" },
      { method: "POST", path: "/api/plugin-ui/experts/pm/answer" },
      { method: "PUT", path: "/api/plugin-ui/experts/pm/decisions/:id" },
    ]);
    expect(manifest.ui.items).toEqual([
      expect.objectContaining({
        kind: "sidebar",
        id: "experts",
        path: "/plugin-api/v1/experts",
      }),
    ]);
  });

  it("names the eight MCP tools", () => {
    expect(manifest.mcp_tools.map((t: any) => t.name)).toEqual([
      "spin_up_experts",
      "list_experts",
      "ask_expert",
      "read_expert_brief",
      "record_expert_brief",
      "pm_record_decision",
      "pm_check_decisions",
      "pm_escalate_to_user",
    ]);
  });

  it("matches package.json's version", () => {
    expect(manifest.version).toBe(pkg.version);
    expect(manifest.version).toBe("1.0.1");
  });
});
