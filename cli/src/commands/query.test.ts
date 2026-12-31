import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { register } from "./query";
import { openLocalStore } from "../lib/localStore";

test("query command routes local metadata, filters and reports without hosted credentials", async () => {
  const root = mkdtempSync(join(tmpdir(), "gauge-query-command-"));
  const cwd = process.cwd();
  const log = console.log;
  const error = console.error;
  const output: string[] = [];
  const run = async (...args: string[]) => {
    output.length = 0;
    const program = new Command()
      .option("--local")
      .option("--hosted")
      .option("-o, --output <format>");
    register(program);
    await program.parseAsync(["node", "gauge", "-o", "json", ...args]);
    return JSON.parse(output.join("\n"));
  };
  try {
    writeFileSync(join(root, "gauge.json"), '{"version":2,"inputs":{}}');
    process.chdir(root);
    console.log = (...args) => {
      output.push(args.join(" "));
    };
    console.error = () => {};
    const store = openLocalStore(join(root, ".gauge"));
    store.upsertSession({
      id: "run",
      batchId: "batch",
      measurementId: "eval_one",
      measurementKind: "eval",
      measurementRevision: 1,
      case: null,
      agent: "codex",
      model: "gpt-6",
      attempt: 1,
      outcome: "completed",
      endedBy: "session",
      turns: 2,
      createdAt: "2026-10-01T00:00:00.000Z",
      endedAt: "2026-10-01T00:01:00.000Z",
    });
    store.close();
    assert.deepEqual(
      (await run("--local", "query", "datasets")).map(
        (row: { name: string }) => row.name,
      ),
      ["runs", "findings"],
    );
    const query = await run(
      "--local",
      "query",
      "--metrics",
      "run_count",
      "--eval",
      "eval_one",
    );
    assert.equal(query.rows[0].run_count, 1);
    const fields = await run(
      "--local",
      "query",
      "fields",
      "--dataset",
      "findings",
    );
    assert.ok(
      fields.metrics.some(
        (field: { name: string }) => field.name === "affected_runs",
      ),
    );
    await assert.rejects(
      () =>
        run(
          "--local",
          "query",
          "--metrics",
          "run_count",
          "--where",
          "language=ts",
        ),
      /not supported/,
    );
    await assert.rejects(
      () => run("--hosted", "query", "search", "authentication"),
      /not supported by the hosted query backend/,
    );
    await assert.rejects(
      () =>
        run(
          "--local",
          "query",
          "--metrics",
          "run_count",
          "--order-by",
          "run_count:random",
        ),
      /Invalid --order-by/,
    );
  } finally {
    process.chdir(cwd);
    console.log = log;
    console.error = error;
    rmSync(root, { recursive: true, force: true });
  }
});

test("website datasets read hosted Gauge without --hosted, and refuse --local", async () => {
  const root = mkdtempSync(join(tmpdir(), "gauge-query-website-"));
  const cwd = process.cwd();
  const { fetch } = globalThis;
  const { log, error } = console;
  const saved = {
    GAUGE_API_TOKEN: process.env.GAUGE_API_TOKEN,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
  };
  const org = "00000000-0000-4000-8000-000000000001";
  const requests: { url: string; body: unknown }[] = [];
  const stderr: string[] = [];
  const run = async (...args: string[]) => {
    const program = new Command()
      .option("--local")
      .option("--hosted")
      .option("--org <org>")
      .option("-o, --output <format>");
    register(program);
    await program.parseAsync(["node", "gauge", "--org", org, ...args]);
  };
  try {
    process.chdir(root);
    process.env.GAUGE_API_TOKEN = "gauge_test";
    process.env.XDG_CONFIG_HOME = root;
    console.log = () => {};
    console.error = (...args) => {
      stderr.push(args.join(" "));
    };
    globalThis.fetch = (async (input: string | URL | Request, init) => {
      const url = String(input instanceof Request ? input.url : input);
      requests.push({
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return Response.json({
        columns: [{ key: "requests", kind: "metric" }],
        rows: [{ requests: 3 }],
        freshness: { watermark: null, pending: 0, available: true },
        dateRange: {
          since: "2026-12-01T00:00:00.000Z",
          until: "2026-12-31T00:00:00.000Z",
        },
      });
    }) as typeof globalThis.fetch;

    const query = ["query", "--dataset", "agent_traffic", "-m", "requests"];
    await run(...query, "--where", "status=404");
    const sent = requests.find(({ url }) => url.endsWith("/query"));
    assert.deepEqual(sent?.body, {
      dataset: "agent_traffic",
      metrics: ["requests"],
      where: [{ dimension: "status", op: "eq", value: "404" }],
    });
    assert.ok(
      stderr.includes(
        "Dates (UTC): 2026-12-01T00:00:00.000Z to 2026-12-31T00:00:00.000Z",
      ),
    );

    requests.length = 0;
    await assert.rejects(
      () => run("--local", ...query),
      /only available from hosted Gauge/,
    );
    assert.equal(requests.length, 0);
  } finally {
    globalThis.fetch = fetch;
    console.log = log;
    console.error = error;
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
});

test("website dataset errors name the real problem, not local mode", async () => {
  const root = mkdtempSync(join(tmpdir(), "gauge-query-errors-"));
  const cli = fileURLToPath(new URL("../../", import.meta.url));
  const org = "00000000-0000-4000-8000-000000000001";
  const messageFor = (...args: string[]) =>
    new Promise<string>((resolve, reject) => {
      execFile(
        join(cli, "node_modules/.bin/tsx"),
        [
          "--tsconfig",
          join(cli, "tsconfig.json"),
          join(cli, "src/index.ts"),
          "query",
          ...args,
          "-o",
          "json",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            XDG_CONFIG_HOME: root,
            GAUGE_API_TOKEN: "",
            GAUGE_API_URL: "http://127.0.0.1:1",
            GAUGE_TELEMETRY_DISABLED: "1",
          },
          timeout: 30_000,
        },
        (_error, _stdout, stderr) => {
          try {
            resolve(JSON.parse(stderr).error.message);
          } catch {
            reject(new Error(`Unexpected output: ${stderr}`));
          }
        },
      );
    });
  const query = ["--dataset", "website_agent", "-m", "queries"];
  try {
    assert.match(
      await messageFor("--local", ...query),
      /only available from hosted Gauge. Remove --local/,
    );
    assert.match(await messageFor(...query), /No organization selected/);
    for (const args of [query, ["fields", "--dataset", "agent_traffic"]])
      assert.match(await messageFor("--org", org, ...args), /Not logged in/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
