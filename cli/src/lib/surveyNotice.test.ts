import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Command } from "commander";
import { register as status } from "../commands/status";
import { register as survey } from "../commands/survey";
import { register as instructions } from "../commands/instructions";
import { register as changelog } from "../commands/changelog";
import { formatRootHelp } from "./rootHelp";
import { createClient } from "./client";
import { updateConfig } from "./config";
import { registerSurveyNotice } from "./surveyNotice";

test("hosted survey offers are server-controlled and scoped to a login and organization", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "gauge-notice-"));
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  const orgId = "11111111-2222-4333-8444-555555555555";
  process.env.XDG_CONFIG_HOME = dir;
  process.env.GAUGE_API_TOKEN = "gauge_person";
  process.env.GAUGE_API_URL = "https://example.test";
  updateConfig({ backend: "hosted", orgId });
  let now = Date.parse("2026-12-15T00:00:00Z");
  t.mock.method(Date, "now", () => now);
  let header: string | null = "alg2026-500";
  let hidden: string | null = null;
  let requested: string | null = null;
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    if (String(url).includes("CHANGELOG.md")) return new Response("## 0.37.0");
    hidden = new Headers(init.headers).get("X-Gauge-Survey-Hidden");
    requested = new Headers(init.headers).get("X-Gauge-Survey-Org");
    return Response.json(
      { hasAnyRuns: false },
      { headers: header ? { "X-Gauge-Survey": header } : {} },
    );
  });
  let text = "";
  t.mock.method(console, "log", (...args: unknown[]) => {
    text += args.join(" ") + "\n";
  });
  t.mock.method(process.stdout, "write", (chunk: string) => {
    text += chunk;
    return true;
  });
  async function run(...args: string[]) {
    text = "";
    const cmd = new Command()
      .name("gauge")
      .option("--local")
      .option("--hosted")
      .option("--org <id>")
      .option("-o, --output <format>");
    registerSurveyNotice(cmd);
    cmd.command("launch").action(async () => {
      await createClient().post("/api/v1/orgs/demo/run", {});
    });
    for (const register of [status, survey, instructions, changelog])
      register(cmd);
    if (!args.length) return formatRootHelp(cmd, cmd.createHelp());
    await cmd.parseAsync(args, { from: "user" });
    return text;
  }
  const promo = /State of Agent-Led Growth/;
  assert.doesNotMatch(await run(), promo);
  assert.deepEqual(JSON.parse(await run("status", "-o", "json")), {
    hasAnyRuns: false,
  });
  assert.equal(requested, orgId);
  assert.match(await run(), promo);
  assert.match(await run("instructions"), /500 extra credits/);
  assert.ok((await run("instructions", "--org", orgId)).includes(`gauge --org ${orgId} survey`));
  assert.match(await run("changelog"), promo);
  assert.doesNotMatch(await run("changelog", "-o", "json"), promo);
  assert.doesNotMatch(await run("instructions", "--local"), promo);
  assert.doesNotMatch(await run("instructions", "--list"), promo);
  assert.doesNotMatch(
    await run("instructions", "--org", orgId.replace("111", "222")),
    promo,
  );
  assert.match(await run("status"), promo);
  assert.doesNotMatch(await run("status"), promo);
  process.env.GAUGE_API_TOKEN = "gauge_another";
  assert.doesNotMatch(await run(), promo);
  delete process.env.GAUGE_API_TOKEN;
  assert.doesNotMatch(await run(), promo);
  process.env.GAUGE_API_TOKEN = "gauge_sk_key";
  await run("status");
  assert.equal(requested, null);
  process.env.GAUGE_API_TOKEN = "gauge_person";
  now += 3600001;
  assert.doesNotMatch(await run(), promo);
  header = "alg2026";
  await run("status");
  assert.match(await run(), promo);
  assert.doesNotMatch(await run(), /500 extra/);
  header = "untrusted server text";
  await run("status");
  assert.doesNotMatch(await run(), /untrusted|State of Agent/);
  header = "alg2026-500";
  now += 86400000;
  assert.match(await run("status"), promo);
  await run("launch");
  assert.equal(hidden, null);
  await run("launch", "-o", "json");
  assert.equal(hidden, "1");
  await run("survey", "dismiss");
  await run("launch");
  assert.equal(hidden, "1");
  await run("status");
  assert.equal(requested, null);
  assert.doesNotMatch(await run(), promo);
  process.env.GAUGE_API_TOKEN = "gauge_another";
  now = Date.parse("2027-01-01T07:59:00Z");
  assert.match(await run("status"), promo);
  now += 60000;
  assert.doesNotMatch(await run(), promo);
});
