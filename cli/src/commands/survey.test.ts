import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { Command } from "commander";
import { CliError } from "../lib/client";
import { register } from "./survey";

const ORG = "8c7f0e1a-1111-4222-8333-944455556666";

type Sent = { url: URL; method: string; headers: Headers; body?: unknown };

function setEnv(t: TestContext, values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    const old = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
}

async function runSurvey(
  t: TestContext,
  {
    token,
    args,
    respond,
    env = {},
  }: {
    token?: string;
    args: string[];
    respond: () => Response;
    env?: Record<string, string | undefined>;
  },
): Promise<{
  sent: Sent[];
  stdout: string[];
  written: string;
  dir: string;
  error?: unknown;
}> {
  const dir = mkdtempSync(join(tmpdir(), "gauge-survey-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  setEnv(t, {
    XDG_CONFIG_HOME: dir,
    GAUGE_API_TOKEN: token,
    GAUGE_API_URL: "https://test.invalid",
    CLAUDECODE: undefined,
    ...env,
  });
  const sent: Sent[] = [];
  const stdout: string[] = [];
  let written = "";
  t.mock.method(console, "log", (line: string) => stdout.push(line));
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL, init: RequestInit) => {
      sent.push({
        url: new URL(String(url)),
        method: init.method ?? "GET",
        headers: new Headers(init.headers),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      return respond();
    },
  );
  const program = new Command()
    .option("--org <org>")
    .option("-o, --output <format>");
  register(program);
  let error: unknown;
  try {
    await program.parseAsync(
      args.map((a) => a.replace("$DIR", dir)),
      { from: "user" },
    );
  } catch (caught) {
    error = caught;
  }
  return { sent, stdout, written, dir, error };
}

const instructions = (personal: boolean) => () =>
  Response.json({
    markdown: "# The survey\n",
    personal,
    organizationName: personal ? "Acme" : null,
    creditOffer: null,
  });

const saved = () =>
  Response.json(
    {
      id: "resp_1",
      message: "Thanks! Your response was saved.",
      resultsUrl: "https://test.invalid/p/survey/results/abc",
      results: {},
    },
    { status: 201 },
  );

describe("gauge survey", () => {
  it("prints the server's instructions, anonymously when signed out", async (t) => {
    const { sent, written, error } = await runSurvey(t, {
      args: ["--org", ORG, "survey"],
      respond: instructions(false),
    });
    assert.equal(error, undefined);
    assert.equal(sent[0].url.pathname, "/api/v1/survey");
    assert.equal(sent[0].url.searchParams.get("org"), null);
    assert.equal(sent[0].headers.get("authorization"), null);
    assert.equal(written, "# The survey\n");
  });

  it("asks for the member's own survey when signed in", async (t) => {
    const { sent, written } = await runSurvey(t, {
      token: "gauge_test",
      args: ["--org", ORG, "survey"],
      respond: () => Response.json({
        markdown: "gauge survey submit --file answers.json",
        personal: true,
      }),
    });
    assert.equal(written, `gauge --org ${ORG} survey submit --file answers.json`);
    assert.equal(sent[0].headers.get("authorization"), "Bearer gauge_test");
    assert.equal(sent[0].url.searchParams.get("org"), ORG);
  });
});

describe("gauge survey submit", () => {
  it("says when the answers file can't be read", async (t) => {
    const { sent, error } = await runSurvey(t, {
      args: ["survey", "submit", "--file", "$DIR/missing.json"],
      respond: saved,
    });
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "usage");
    assert.match(error.message, /Couldn't read .*missing\.json/);
    assert.equal(sent.length, 0);
  });

  it("submits a file's answers", async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gauge-survey-answers-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "answers.json");
    writeFileSync(
      path,
      JSON.stringify({
        via: "web",
        email: "dev@acme.test",
        answers: { role: { value: "Engineering", source: "user" } },
      }),
    );
    const { sent, stdout, error } = await runSurvey(t, {
      token: "gauge_test",
      env: { CLAUDECODE: "1" },
      args: ["--org", ORG, "survey", "submit", "--file", path],
      respond: saved,
    });
    assert.equal(error, undefined);
    assert.equal(sent[0].method, "POST");
    assert.equal(sent[0].url.pathname, "/api/v1/survey");
    assert.deepEqual(sent[0].body, {
      via: "agent",
      agent: "claude-code",
      org: ORG,
      email: "dev@acme.test",
      answers: { role: { value: "Engineering", source: "user" } },
    });
    assert.deepEqual(stdout, [
      "Thanks! Your response was saved.",
      "Results: https://test.invalid/p/survey/results/abc",
    ]);
  });

  it("keeps the agent's own name and sends no org when signed out", async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gauge-survey-answers-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "answers.json");
    writeFileSync(
      path,
      JSON.stringify({ agent: "Codex 1.2", company: "Acme", answers: {} }),
    );
    const { sent } = await runSurvey(t, {
      env: { CLAUDECODE: "1" },
      args: ["--org", ORG, "survey", "submit", "--file", path],
      respond: saved,
    });
    assert.equal(sent[0].headers.get("authorization"), null);
    assert.deepEqual(sent[0].body, {
      via: "agent",
      agent: "Codex 1.2",
      company: "Acme",
      answers: {},
    });
  });

  it("rejects a file without answers before sending anything", async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gauge-survey-answers-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "answers.json");
    writeFileSync(path, JSON.stringify({ role: "Engineering" }));
    const { sent, error } = await runSurvey(t, {
      args: ["survey", "submit", "--file", path],
      respond: saved,
    });
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "usage");
    assert.match(error.message, /"answers"/);
    assert.equal(sent.length, 0);
  });

  it("passes on every problem the server found", async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gauge-survey-answers-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "answers.json");
    writeFileSync(path, JSON.stringify({ answers: {} }));
    const message =
      'Fix these and submit again: "role" needs an answer. Add "company" or "email", so we know who answered.';
    const { error } = await runSurvey(t, {
      args: ["survey", "submit", "--file", path],
      respond: () =>
        Response.json(
          { error: { code: "invalid_request", message } },
          { status: 400 },
        ),
    });
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "invalid_request");
    assert.equal(error.message, message);
  });
});
