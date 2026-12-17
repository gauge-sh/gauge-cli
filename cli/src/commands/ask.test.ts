import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { Command } from "commander";
import { CliError } from "../lib/client";
import { USER_AGENT } from "../version";
import { ASK_URL, register } from "./ask";

const DOC = "https://docs.withgauge.com/agents/guides/cli";

const reply = (results: unknown[]) => () => Response.json({ results });
const answered = reply([
  { "@type": "WebPage", url: "https://example.com", name: "Page" },
  {
    "@type": "SearchSummary",
    text: "Run `gauge run cancel <run-id>`.",
    grounding: { citations: [DOC, DOC] },
  },
]);

async function ask(
  t: TestContext,
  args: string[],
  respond: () => Response = answered,
) {
  const requests: { url: string; init: RequestInit }[] = [];
  const stdout: string[] = [];
  t.mock.method(console, "log", (line: string) => stdout.push(line));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    return respond();
  });
  const program = new Command().option("-o, --output <format>");
  register(program);
  let error: unknown;
  try {
    await program.parseAsync(["ask", ...args], { from: "user" });
  } catch (caught) {
    error = caught;
  }
  return { requests, stdout: stdout.join("\n"), error };
}

describe("gauge ask", () => {
  it("prints the answer and its unique sources", async (t) => {
    const { requests, stdout } = await ask(t, ["How do I cancel a run?"]);
    assert.equal(
      stdout,
      `Run \`gauge run cancel <run-id>\`.\n\nSources:\n- ${DOC}`,
    );
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, ASK_URL);
    const headers = requests[0].init.headers as Record<string, string>;
    assert.equal(headers["User-Agent"], USER_AGENT);
    assert.equal(headers.Authorization, undefined);
    assert.equal(
      JSON.parse(String(requests[0].init.body)).query.text,
      "How do I cancel a run?",
    );
  });

  it("accepts an unquoted question", async (t) => {
    const { requests } = await ask(t, ["cancel", "a", "run"]);
    assert.equal(
      JSON.parse(String(requests[0].init.body)).query.text,
      "cancel a run",
    );
  });

  it("prints JSON", async (t) => {
    const { stdout } = await ask(t, ["cancel a run", "-o", "json"]);
    assert.deepEqual(JSON.parse(stdout), {
      answer: "Run `gauge run cancel <run-id>`.",
      sources: [DOC],
    });
  });

  it("omits Sources when the answer cites none", async (t) => {
    const { stdout } = await ask(
      t,
      ["pizza"],
      reply([{ "@type": "SearchSummary", text: "I do not know." }]),
    );
    assert.equal(stdout, "I do not know.");
  });

  it("rejects an empty question without a request", async (t) => {
    const { requests, error } = await ask(t, [" "]);
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "usage");
    assert.equal(requests.length, 0);
  });

  it("reports a rejected question as a usage error", async (t) => {
    const { error } = await ask(t, ["long"], () =>
      Response.json({ error: { message: "Query is too long." } }, { status: 400 }),
    );
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "usage");
    assert.equal(error.message, "Query is too long.");
  });

  it("reports server failures and replies without an answer", async (t) => {
    for (const [respond, message] of [
      [() => new Response("down", { status: 503 }), /HTTP 503/],
      [() => new Response("<html>"), /no answer/],
      [reply([]), /no answer/],
    ] as const) {
      const { error, stdout } = await ask(t, ["q"], respond);
      t.mock.restoreAll();
      assert.ok(error instanceof CliError);
      assert.equal(error.code, "network");
      assert.match(error.message, message);
      assert.equal(stdout, "");
    }
  });
});
