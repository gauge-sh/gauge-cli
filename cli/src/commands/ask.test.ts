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

const page = (name: string, ...texts: string[]) => ({
  "@type": "WebPage",
  url: `https://docs.withgauge.com/${name}`,
  name,
  description: texts[0] ?? "",
  score: 0.9,
  grounding: {
    evidence: texts.map((text) => ({
      url: `https://docs.withgauge.com/${name}`,
      name,
      section: name,
      text,
    })),
  },
});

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
    assert.equal(
      JSON.parse(String(requests[0].init.body)).prefer.mode,
      "summarize",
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

  it("prints the top passages when there is no written answer", async (t) => {
    const { stdout, error } = await ask(
      t,
      ["cancel a run"],
      reply([
        page("a", "First.", "Second."),
        page("empty"),
        page("b", "Third."),
        page("c", "Fourth."),
        page("d", "Fifth."),
      ]),
    );
    assert.equal(error, undefined);
    assert.equal(
      stdout,
      [
        "No written answer was available. These are the closest passages from the docs and website:",
        "[1] a\nSource: https://docs.withgauge.com/a",
        "First.",
        "[2] b\nSource: https://docs.withgauge.com/b",
        "Third.",
        "[3] c\nSource: https://docs.withgauge.com/c",
        "Fourth.",
      ].join("\n\n"),
    );
  });

  it("prints passages as JSON with a null answer", async (t) => {
    const { stdout } = await ask(
      t,
      ["cancel a run", "-o", "json"],
      reply([page("a", "First.")]),
    );
    const url = "https://docs.withgauge.com/a";
    assert.deepEqual(JSON.parse(stdout), {
      answer: null,
      sources: [url],
      passages: [{ title: "a", url, text: "First." }],
    });
  });

  it("lists every passage without a notice in list mode", async (t) => {
    const respond = reply([
      page("a", "First.", "Second."),
      page("b", "Third."),
      page("c", "Fourth."),
      page("d", "Fifth."),
    ]);
    const { requests, stdout } = await ask(
      t,
      ["cancel a run", "--mode", "list"],
      respond,
    );
    assert.equal(
      JSON.parse(String(requests[0].init.body)).prefer.mode,
      "list",
    );
    assert.match(stdout, /^\[1\] a\n/);
    for (const text of ["First.", "Second.", "Third.", "Fourth.", "Fifth."])
      assert.ok(stdout.includes(text), text);
    t.mock.restoreAll();

    const json = await ask(
      t,
      ["cancel a run", "--mode", "list", "-o", "json"],
      respond,
    );
    const result = JSON.parse(json.stdout);
    assert.equal(result.answer, null);
    assert.equal(result.passages.length, 5);
    assert.equal(result.sources.length, 4);
  });

  it("prints one passage per page when both copies of a page match", async (t) => {
    const { stdout } = await ask(
      t,
      ["cancel a run", "-o", "json"],
      reply([
        page("a.md", "First."),
        page("a", "Copy."),
        page("b/", "Second."),
        page("b.md", "Copy."),
        page("c", "Third."),
      ]),
    );
    assert.deepEqual(
      JSON.parse(stdout).passages.map(({ text }: { text: string }) => text),
      ["First.", "Second.", "Third."],
    );
  });

  it("titles passages by section, or by URL when the page has no title", async (t) => {
    const url = "https://docs.withgauge.com/runs";
    const { stdout } = await ask(
      t,
      ["cancel a run", "--mode", "list"],
      reply([
        {
          "@type": "WebPage",
          url,
          name: "Runs | Docs",
          grounding: {
            evidence: [
              { section: "Runs | Docs > Runs > Stop a run", text: "First." },
              { section: "Runs | Docs", text: "Second." },
            ],
          },
        },
        {
          "@type": "WebPage",
          url: `${url}.md`,
          name: "Markdown",
          grounding: { evidence: [{ section: "Markdown", text: "Third." }] },
        },
      ]),
    );
    assert.equal(
      stdout,
      [
        `[1] Runs > Stop a run\nSource: ${url}`,
        "First.",
        `[2] Runs | Docs\nSource: ${url}`,
        "Second.",
        `[3] ${url}.md`,
        "Third.",
      ].join("\n\n"),
    );
  });

  it("reports a search with no match as not found", async (t) => {
    const message = "No relevant documentation matched your query.";
    const { error, stdout } = await ask(t, ["q"], () =>
      Response.json({ error: { code: "NO_RESULTS", message } }),
    );
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "not_found");
    assert.equal(error.message, message);
    assert.doesNotMatch(error.hint ?? "", /Try again/);
    assert.equal(stdout, "");
  });

  it("does not print passages when the answer is that nothing was found", async (t) => {
    const { stdout } = await ask(
      t,
      ["pizza"],
      reply([
        {
          "@type": "SearchSummary",
          text: "I could not find that.",
          grounding: { citations: [], evidence: [] },
        },
        page("a", "First."),
      ]),
    );
    assert.equal(stdout, "I could not find that.");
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
      [reply([page("empty")]), /no answer/],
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
