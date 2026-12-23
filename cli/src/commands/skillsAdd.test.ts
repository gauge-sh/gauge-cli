import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { Command } from "commander";
import { create, list } from "tar";
import { CliError } from "../lib/client";
import { isLocalSkillPath } from "../lib/skillUpload";
import { register } from "./skills";

const ORG = "8c7f0e1a-1111-4222-8333-944455556666";
const SKILL = "---\nname: release-notes\ndescription: Write them.\n---\nBody\n";

/** A temporary working directory holding `files`. */
function workspace(t: TestContext, files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "gauge-skills-"));
  const cwd = process.cwd();
  t.after(() => {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  });
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  process.chdir(root);
  return root;
}

function setEnv(t: TestContext, values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
}

const added = (extra = {}) =>
  Response.json(
    {
      skillId: "skill_1",
      handle: "release-notes",
      label: "2026-01-01.1000",
      unchanged: false,
      ...extra,
    },
    { status: 201 },
  );

async function add(
  t: TestContext,
  args: string[],
  respond: () => Response = added,
) {
  setEnv(t, {
    XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), "gauge-config-")),
    GAUGE_API_TOKEN: "gauge_test",
    GAUGE_API_URL: "https://test.invalid",
  });
  const sent: { path: string; headers: Headers; body: unknown }[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  t.mock.method(console, "log", (line: string) => stdout.push(line));
  t.mock.method(console, "error", (line: string) => stderr.push(line));
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL, init: RequestInit) => {
      const { pathname } = new URL(String(url));
      if (!pathname.includes("/skill")) return Response.json({}, { status: 404 });
      sent.push({
        path: pathname,
        headers: new Headers(init.headers),
        body: init.body,
      });
      return respond();
    },
  );
  const program = new Command()
    .exitOverride()
    .option("--hosted")
    .option("--org <org>")
    .option("-o, --output <format>");
  register(program);
  let error: unknown;
  try {
    await program.parseAsync(["--hosted", "--org", ORG, "skills", "add", ...args], {
      from: "user",
    });
  } catch (caught) {
    error = caught;
  }
  return { sent, stdout, stderr: stderr.join("\n"), error };
}

type Result = Awaited<ReturnType<typeof add>>;

async function uploaded({ sent, error }: Result) {
  assert.equal(error, undefined);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, `/api/v1/orgs/${ORG}/skill-uploads`);
  assert.equal(sent[0].headers.get("content-type"), null);
  assert.ok(sent[0].body instanceof FormData);
  const { archive, ...fields } = Object.fromEntries(sent[0].body);
  assert.ok(archive instanceof File);
  return {
    name: archive.name,
    bytes: Buffer.from(await archive.arrayBuffer()),
    fields,
  };
}

function entries(bytes: Buffer): Record<string, number> {
  const found: Record<string, number> = {};
  list({
    sync: true,
    onReadEntry: (entry) => {
      found[entry.path] = entry.mode ?? 0;
    },
  }).end(bytes);
  return found;
}

function refused(result: Result, message: RegExp, hint?: RegExp) {
  assert.ok(result.error instanceof CliError);
  assert.equal(result.error.code, "usage");
  assert.match(result.error.message, message);
  if (hint) assert.match(result.error.hint ?? "", hint);
  assert.deepEqual(result.sent, []);
}

/** An uncompressed zip, enough for a reader of its directory. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [path, body] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = Buffer.from(body);
    const local = Buffer.alloc(30);
    local.write("PK\x03\x04", "latin1");
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.write("PK\x01\x02", "latin1");
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(entry, name);
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe("telling a local path from a GitHub reference", () => {
  for (const source of [".", "..", "./x", "../x", "/x/y", "~", "~/x", "./a/b"])
    it(`reads ${source} from disk`, () => assert.ok(isLocalSkillPath(source)));
  for (const source of [
    "acme/skills",
    "acme/skills/notes#main",
    "acme/skills@notes",
    "https://github.com/acme/skills",
    "git@github.com:acme/skills.git",
    ".github/skills",
    "notes.zip",
    "~acme/skills",
  ])
    it(`does not read ${source} from disk`, () =>
      assert.ok(!isLocalSkillPath(source)));
});

describe("gauge skills add <github reference>", () => {
  it("sends the reference unchanged, even when a folder has that name", async (t) => {
    workspace(t, { "acme/skills/SKILL.md": SKILL });
    const { sent, stdout, error } = await add(t, [
      "acme/skills",
      "--as",
      "notes",
      "--label",
      "v1",
      "--skill",
      "one",
      "--note",
      "n",
      "--track",
    ]);
    assert.equal(error, undefined);
    assert.equal(sent[0].path, `/api/v1/orgs/${ORG}/skills`);
    assert.equal(sent[0].headers.get("content-type"), "application/json");
    assert.deepEqual(JSON.parse(String(sent[0].body)), {
      reference: "acme/skills",
      handle: "notes",
      label: "v1",
      skill: "one",
      note: "n",
      trackSource: true,
    });
    assert.deepEqual(stdout, ["Ingested release-notes@2026-01-01.1000"]);
  });

  it("points at the local folder when GitHub has no such skill", async (t) => {
    workspace(t, { "acme/skills/SKILL.md": SKILL });
    const { error } = await add(t, ["acme/skills"], () =>
      Response.json(
        { error: { code: "invalid_request", message: "no such repo" } },
        { status: 400 },
      ),
    );
    assert.ok(error instanceof CliError);
    assert.equal(error.message, "no such repo");
    assert.match(error.hint ?? "", /gauge skills add \.\/acme\/skills/);
  });

  it("explains how to upload a bare folder name", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    refused(
      await add(t, ["notes/"]),
      /not a GitHub reference/,
      /gauge skills add \.\/notes\//,
    );
  });
});

describe("gauge skills add <folder>", () => {
  it("packs the folder, keeping executable bits", async (t) => {
    const root = workspace(t, {
      "release-notes/SKILL.md": SKILL,
      "release-notes/scripts/collect.sh": "#!/bin/sh\n",
      "release-notes/@odd.md": "x",
    });
    chmodSync(join(root, "release-notes/scripts/collect.sh"), 0o755);
    const result = await add(t, ["./release-notes"]);
    const { name, bytes, fields } = await uploaded(result);
    assert.equal(name, "release-notes.tar.gz");
    assert.deepEqual(fields, {});
    const modes = entries(bytes);
    assert.deepEqual(Object.keys(modes).sort(), [
      "./@odd.md",
      "./SKILL.md",
      "./scripts/collect.sh",
    ]);
    assert.equal(modes["./scripts/collect.sh"] & 0o111, 0o111);
    assert.equal(modes["./SKILL.md"] & 0o111, 0);
    assert.match(result.stderr, /Uploading \.\/release-notes: 3 files, \d+ B/);
    assert.deepEqual(result.stdout, ["Ingested release-notes@2026-01-01.1000"]);
  });

  it("sends the name, label and note", async (t) => {
    workspace(t, { "my notes/SKILL.md": SKILL });
    const { fields } = await uploaded(
      await add(t, [
        "./my notes",
        "--as",
        "notes",
        "--label",
        "v2",
        "--note",
        "For releases",
      ]),
    );
    assert.deepEqual(fields, {
      handle: "notes",
      label: "v2",
      note: "For releases",
    });
  });

  it("names the current folder", async (t) => {
    const root = workspace(t, { "release-notes/SKILL.md": SKILL });
    process.chdir(join(root, "release-notes"));
    const { name } = await uploaded(await add(t, ["."]));
    assert.equal(name, "release-notes.tar.gz");
  });

  it("leaves out version control, dependencies and links, and says so", async (t) => {
    const root = workspace(t, {
      "notes/SKILL.md": SKILL,
      "notes/.git/config": "x",
      "notes/node_modules/dep/server.key": "x",
      "outside/private.md": "x",
    });
    symlinkSync(join(root, "outside"), join(root, "notes/linked"));
    symlinkSync(join(root, "outside/private.md"), join(root, "notes/link.md"));
    const result = await add(t, ["./notes"]);
    const { bytes } = await uploaded(result);
    assert.deepEqual(Object.keys(entries(bytes)), ["./SKILL.md"]);
    assert.match(
      result.stderr,
      /Not included: \.git, link\.md \(symbolic link\), linked \(symbolic link\), node_modules/,
    );
  });

  for (const secret of [
    ".env",
    ".env.local",
    "config/prod.env",
    "certs/server.key",
    ".ssh/config",
    "ID_RSA",
  ])
    it(`refuses a folder holding ${secret}`, async (t) => {
      workspace(t, { "notes/SKILL.md": SKILL, [`notes/${secret}`]: "x" });
      const result = await add(t, ["./notes"]);
      refused(result, /may hold secrets/, /Remove or rename/);
      assert.ok((result.error as Error).message.includes(secret));
    });

  it("allows an example env file", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL, "notes/.env.example": "KEY=" });
    await uploaded(await add(t, ["./notes"]));
  });

  it("refuses a folder without SKILL.md", async (t) => {
    const root = workspace(t, {
      "notes/README.md": "x",
      "linked/README.md": "x",
      "SKILL.md": SKILL,
    });
    refused(await add(t, ["./notes"]), /\.\/notes has no SKILL\.md/);
    symlinkSync(join(root, "SKILL.md"), join(root, "linked/SKILL.md"));
    refused(await add(t, ["./linked"]), /no SKILL\.md/, /symbolic link/);
  });

  it("refuses a folder that also holds other skills", async (t) => {
    workspace(t, {
      "pack/SKILL.md": SKILL,
      "pack/skills/one/SKILL.md": SKILL,
    });
    refused(
      await add(t, ["./pack"]),
      /holds other skills too: skills\/one\/SKILL\.md/,
    );
  });

  it("asks for a name when the folder's cannot be one", async (t) => {
    workspace(t, { "my notes/SKILL.md": SKILL });
    refused(await add(t, ["./my notes"]), /"my notes"/, /--as <name>/);
  });
});

describe("gauge skills add <archive>", () => {
  it("sends a zip as it is", async (t) => {
    const root = workspace(t);
    const bytes = zip({ "SKILL.md": SKILL, "a/b.md": "x" });
    writeFileSync(join(root, "release-notes.zip"), bytes);
    const result = await add(t, ["./release-notes.zip"]);
    const sent = await uploaded(result);
    assert.equal(sent.name, "release-notes.zip");
    assert.deepEqual(sent.bytes, bytes);
    assert.match(result.stderr, /Uploading \.\/release-notes\.zip: 2 files, /);
  });

  it("sends a tar.gz as it is", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    await create({ gzip: true, file: "notes.tar.gz" }, ["notes"]);
    const result = await add(t, ["./notes.tar.gz"]);
    assert.equal((await uploaded(result)).name, "notes.tar.gz");
    assert.match(result.stderr, /: 1 file, /);
  });

  it("refuses an archive holding secrets", async (t) => {
    const root = workspace(t, { "notes/SKILL.md": SKILL, "notes/.env": "x" });
    writeFileSync(
      join(root, "notes.zip"),
      zip({ "notes/SKILL.md": SKILL, "notes/.env": "x" }),
    );
    refused(await add(t, ["./notes.zip"]), /may hold secrets: notes\/\.env/);
    await create({ gzip: true, file: "notes.tar.gz" }, ["notes"]);
    refused(await add(t, ["./notes.tar.gz"]), /may hold secrets: notes\/\.env/);
  });

  it("refuses files that are not a skill", async (t) => {
    const root = workspace(t, {
      "notes.md": "x",
      "SKILL.md": SKILL,
      "bad.zip": "PK nope",
      "bad.tar.gz": "nope",
    });
    writeFileSync(join(root, "big.zip"), Buffer.alloc(8 * 1024 * 1024));
    refused(await add(t, ["./missing"]), /No such file or folder/);
    refused(await add(t, ["./notes.md"]), /not a skill folder/);
    refused(await add(t, ["./SKILL.md"]), /not a skill/, /folder that contains/);
    refused(await add(t, ["./bad.zip"]), /holds no files/);
    refused(await add(t, ["./bad.tar.gz"]), /holds no files/);
    refused(await add(t, ["./big.zip"]), /up to 7\.9 MiB/);
  });
});

describe("gauge skills add <local path>", () => {
  for (const flag of [["--skill", "one"], ["--track"]])
    it(`refuses ${flag[0]}`, async (t) => {
      workspace(t, { "notes/SKILL.md": SKILL });
      refused(
        await add(t, ["./notes", ...flag]),
        new RegExp(`${flag[0]} only works with a GitHub source`),
      );
    });

  it("prints only the result as JSON", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    const { stdout } = await add(t, ["./notes", "-o", "json"]);
    assert.deepEqual(JSON.parse(stdout.join("\n")), {
      skillId: "skill_1",
      handle: "release-notes",
      label: "2026-01-01.1000",
      unchanged: false,
    });
  });

  it("reports content that is already current", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    const { stdout } = await add(t, ["./notes"], () =>
      added({ unchanged: true }),
    );
    assert.match(stdout[0], /^Already current: release-notes@/);
  });

  it("explains a name that is taken", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    const { error } = await add(t, ["./notes"], () =>
      Response.json(
        { error: { code: "conflict", message: "already called notes" } },
        { status: 409 },
      ),
    );
    assert.ok(error instanceof CliError);
    assert.equal(error.message, "already called notes");
    assert.match(error.hint ?? "", /--as/);
  });

  it("explains a server without uploads", async (t) => {
    workspace(t, { "notes/SKILL.md": SKILL });
    const { error } = await add(
      t,
      ["./notes"],
      () => new Response("<html>", { status: 404, statusText: "Not Found" }),
    );
    assert.ok(error instanceof CliError);
    assert.match(error.message, /doesn't support uploading skills yet/);
  });
});
