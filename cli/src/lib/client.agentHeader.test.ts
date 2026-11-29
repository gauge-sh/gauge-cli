import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ApiClient } from "./client";

const MARKERS = [
  "CLAUDECODE",
  "CODEX_SANDBOX",
  "CODEX_THREAD_ID",
  "CODEX_CI",
  "CURSOR_AGENT",
  "GEMINI_CLI",
  "OPENCODE",
  "ANTIGRAVITY_CONVERSATION_ID",
  "PI_CODING_AGENT",
  "AI_AGENT",
];

/** Clears every agent marker (the test runner may itself run under an
 * agent), applies `env`, and returns the headers of one API request. */
async function requestHeaders(
  t: TestContext,
  env: Record<string, string>,
): Promise<Headers> {
  for (const name of [...MARKERS, ...Object.keys(env)]) {
    const old = process.env[name];
    if (name in env) process.env[name] = env[name];
    else delete process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
  }
  let sent: Headers | undefined;
  t.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
    sent = new Headers(init.headers);
    return Response.json({});
  });
  await new ApiClient({ baseUrl: "https://test.invalid", token: "t" }).get(
    "/api/v1/me",
  );
  assert.ok(sent);
  return sent;
}

test("API requests name the coding agent running the CLI", async (t) => {
  const headers = await requestHeaders(t, { CURSOR_AGENT: "1" });
  assert.equal(headers.get("x-gauge-agent"), "cursor");
  assert.match(headers.get("user-agent") ?? "", /^gauge-cli\//);
});

test("API requests send no agent header outside an agent", async (t) => {
  const headers = await requestHeaders(t, {});
  assert.equal(headers.get("x-gauge-agent"), null);
});
