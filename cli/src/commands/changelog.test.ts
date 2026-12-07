import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { Command } from "commander";
import { CliError } from "../lib/client";
import { CHANGELOG_URL, compareVersions, parseChangelog, register } from "./changelog";

const CHANGELOG = `# Changelog

## Unreleased

### Added

- Not released yet.

## 0.10.0 — 2026-11-20

### Fixed

- Fixed the crash.

## 0.9.0 — 2026-11-10

- Added a flag.

## 0.8.0 — 2026-11-01

- First.
`;

async function changelog(
  t: TestContext,
  {
    current,
    args = [],
    flags = [],
    respond = () => new Response(CHANGELOG),
  }: {
    current: string;
    args?: string[];
    flags?: string[];
    respond?: () => Response;
  },
): Promise<{ urls: string[]; stdout: string; error?: unknown }> {
  const urls: string[] = [];
  const stdout: string[] = [];
  t.mock.method(console, "log", (line: string) => stdout.push(line));
  t.mock.method(globalThis, "fetch", async (url: string | URL) => {
    urls.push(String(url));
    return respond();
  });
  const program = new Command().option("-o, --output <format>");
  register(program, { current });
  let error: unknown;
  try {
    await program.parseAsync([...args, "changelog", ...flags], { from: "user" });
  } catch (caught) {
    error = caught;
  }
  return { urls, stdout: stdout.join("\n"), error };
}

describe("parseChangelog", () => {
  it("skips Unreleased and reads version, date, and notes", () => {
    const releases = parseChangelog(CHANGELOG);
    assert.deepEqual(
      releases.map((r) => r.version),
      ["0.10.0", "0.9.0", "0.8.0"],
    );
    assert.equal(releases[0].date, "2026-11-20");
    assert.equal(releases[0].notes, "### Fixed\n\n- Fixed the crash.");
  });

  it("compares versions numerically", () => {
    assert.ok(compareVersions("0.10.0", "0.9.0") > 0);
    assert.equal(compareVersions("0.9.0", "0.9.0"), 0);
  });
});

describe("gauge changelog", () => {
  it("shows only releases newer than the installed version", async (t) => {
    const { urls, stdout } = await changelog(t, { current: "0.8.0" });
    assert.deepEqual(urls, [CHANGELOG_URL]);
    assert.match(stdout, /You have 0\.8\.0\. The latest version is 0\.10\.0\./);
    assert.match(stdout, /## 0\.10\.0 — 2026-11-20/);
    assert.match(stdout, /## 0\.9\.0/);
    assert.doesNotMatch(stdout, /## 0\.8\.0|Unreleased|Not released/);
    assert.match(stdout, /gauge update/);
  });

  it("says when the installed version is the latest", async (t) => {
    const { stdout } = await changelog(t, { current: "0.10.0" });
    assert.equal(stdout, "You have the latest version (0.10.0).");
  });

  it("shows every release with --all", async (t) => {
    const { stdout } = await changelog(t, {
      current: "0.10.0",
      flags: ["--all"],
    });
    assert.match(stdout, /## 0\.8\.0/);
    assert.doesNotMatch(stdout, /gauge update/);
  });

  it("prints JSON", async (t) => {
    const { stdout } = await changelog(t, {
      current: "0.9.0",
      args: ["-o", "json"],
    });
    const body = JSON.parse(stdout);
    assert.equal(body.current, "0.9.0");
    assert.equal(body.latest, "0.10.0");
    assert.equal(body.updateAvailable, true);
    assert.deepEqual(
      body.releases.map((r: { version: string }) => r.version),
      ["0.10.0"],
    );
  });

  it("reports a network error with the changelog URL", async (t) => {
    const { error } = await changelog(t, {
      current: "0.9.0",
      respond: () => new Response("", { status: 503 }),
    });
    assert.ok(error instanceof CliError);
    assert.equal(error.code, "network");
    assert.match(error.message, /HTTP 503/);
    assert.equal(error.hint, `Read it at ${CHANGELOG_URL}`);
  });
});
