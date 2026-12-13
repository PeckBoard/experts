// The Peckboard host functions this plugin calls, through the component SDK,
// and the small id/time helpers every other module reaches through.
// `hostCall` throws `HostError` on a capability denial (`denied: …`), a
// failed operation or an `{"error": …}` reply. Host calls stay LAZY (inside
// functions) so the pure modules load under vitest; tests install fake host
// functions with `setHostFunctionsForTesting`.
//
// Capabilities (manifest.json): sessions-read (list_sessions), sessions-write
// (create_session, session_meta_set, dispatch_capture, resume_session),
// files-read (list_project_files), store (store_put / store_get / store_list).

import { hostCall } from "peckboard-plugin-sdk";

export { hostCall };

// ── Typed wrappers for each peckboard_* host function ──────────────────

export function listSessions(input: { project_only: boolean }): any {
  return hostCall("peckboard_list_sessions", input);
}

export function createSession(input: {
  name: string;
  id?: string;
  model?: string;
  effort?: string;
  is_expert?: boolean;
  expert_kind?: string;
}): any {
  return hostCall("peckboard_create_session", input);
}

export function sessionMetaSet(input: {
  session_id: string;
  data: unknown;
}): any {
  return hostCall("peckboard_session_meta_set", input);
}

export function listProjectFiles(input: Record<string, never>): any {
  return hostCall("peckboard_list_project_files", input);
}

export function dispatchCapture(input: {
  session_id: string;
  prompt: string;
}): any {
  return hostCall("peckboard_dispatch_capture", input);
}

export function resumeSession(input: {
  session_id: string;
  text: string;
}): any {
  return hostCall("peckboard_resume_session", input);
}

export function storePut(input: {
  collection: string;
  key: string;
  data: unknown;
}): any {
  return hostCall("peckboard_store_put", input);
}

export function storeGet(input: { collection: string; key: string }): any {
  return hostCall("peckboard_store_get", input);
}

export function storeList(input: { collection: string }): any {
  return hostCall("peckboard_store_list", input);
}

// ── IDs / time ─────────────────────────────────────────────────────────

/// A random id for a new decision: `crypto.randomUUID()` (provided by the
/// SDK on QuickJS). Only called inside a hook, never at module top level.
export function genId(): string {
  return crypto.randomUUID();
}

/// Current realtime clock in milliseconds.
export function nowMs(): number {
  return Date.now();
}
