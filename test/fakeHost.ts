// Fake Peckboard host functions for the tests, installed through the SDK's
// `setHostFunctionsForTesting`, so the tests drive the real plugin code
// paths (`hostCall` → host function → JSON reply). Importing this module
// installs the fake; each test then declares only the host functions it
// cares about. Calls are logged under their `peckboard_*` names.
//
// A handler may throw a string (for example `"denied: …"`) to simulate a
// refusal by the capability guard; an undeclared function answers `{}`.

import { setHostFunctionsForTesting } from "peckboard-plugin-sdk";

/// Every host function this plugin's capabilities give it (manifest.json),
/// plus the always-allowed `caller_scope`.
export const HOST_FUNCTIONS = [
  // store
  "store_put",
  "store_get",
  "store_list",
  "store_delete",
  "store_put_if_absent",
  // sessions-read
  "get_session",
  "list_sessions",
  "list_sessions_brief",
  "session_events",
  "read_session_events",
  "list_all_sessions",
  // sessions-write
  "create_session",
  "session_meta_set",
  "set_session_system_prompt",
  "dispatch_capture",
  "resume_session",
  "deliver_message",
  // files-read
  "list_project_files",
  "read_file",
  "read_file_base64",
  // questions
  "ask_user",
  "get_answer",
  "session_questions",
  "answer_question",
  // always allowed
  "caller_scope",
];

/// Every host call the code under test made, in order.
export const hostCalls: { name: string; input: any }[] = [];

let handlers: Record<string, (input: any) => unknown> = {};

function install(names: string[]): void {
  const table: Record<string, (input: string) => string> = {};
  for (const bare of names) {
    const name = `peckboard_${bare}`;
    table[bare] = (raw: string) => {
      const input = JSON.parse(raw || "{}");
      hostCalls.push({ name, input });
      const h = handlers[name];
      return JSON.stringify(h ? (h(input) ?? {}) : {});
    };
  }
  setHostFunctionsForTesting(table);
}

install(HOST_FUNCTIONS);

/// Replace the declared host functions and clear the call log.
export function setHandlers(
  next: Record<string, (input: any) => unknown>,
): void {
  handlers = next;
  hostCalls.length = 0;
}

/// Install only `names` (as if the manifest requested less): any other call
/// fails in the SDK with "not available".
export function restrictHostFunctions(names: string[]): void {
  install(names);
}

/// Reinstall the full table (undo `restrictHostFunctions`).
export function resetHostFunctions(): void {
  install(HOST_FUNCTIONS);
}

/// Host functions for the plugin document store, backed by a plain object.
/// Keys are `<collection>/<key>`.
export function docStore(seed: Record<string, unknown> = {}): {
  docs: Record<string, unknown>;
  handlers: Record<string, (input: any) => unknown>;
} {
  const docs: Record<string, unknown> = { ...seed };
  return {
    docs,
    handlers: {
      peckboard_store_get: ({ collection, key }: any) => ({
        value: docs[`${collection}/${key}`] ?? null,
      }),
      peckboard_store_put: ({ collection, key, data }: any) => {
        docs[`${collection}/${key}`] = data;
        return {};
      },
      peckboard_store_list: ({ collection }: any) => ({
        items: Object.entries(docs)
          .filter(([k]) => k.startsWith(`${collection}/`))
          .map(([k, value]) => ({
            key: k.slice(collection.length + 1),
            value,
          })),
      }),
    },
  };
}

/// Host functions for the sessions this plugin manages: `create_session`
/// adds a session in `projectId`, `session_meta_set` tags it, and
/// `list_sessions` returns each tagged session with its meta (newest first,
/// like core).
export function sessionWorld(projectId: string | null): {
  sessions: { session: any; meta: any }[];
  handlers: Record<string, (input: any) => unknown>;
} {
  const sessions: { session: any; meta: any }[] = [];
  let seq = 0;
  return {
    sessions,
    handlers: {
      peckboard_create_session: ({ name }: any) => {
        seq += 1;
        const session = {
          id: `s-${seq}`,
          name,
          project_id: projectId,
          last_activity: `2026-12-13T00:00:${String(seq).padStart(2, "0")}Z`,
        };
        sessions.push({ session, meta: null });
        return { session };
      },
      peckboard_session_meta_set: ({ session_id, data }: any) => {
        const s = sessions.find((x) => x.session.id === session_id);
        if (!s) throw `no such session: ${session_id}`;
        s.meta = data;
        return {};
      },
      peckboard_list_sessions: () => ({
        sessions: sessions
          .filter((s) => s.meta !== null)
          .slice()
          .reverse(),
      }),
    },
  };
}
