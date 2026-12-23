import type { skills } from "@withgauge/api-schemas";
import type { Command } from "commander";
import { CliError, createClient } from "../lib/client";
import { hostedOnly, resolveOrg, resolveOutput } from "../lib/context";
import { printItems, printJson } from "../lib/output";
import {
  formatSize,
  isLocalSkillPath,
  localPathHint,
  readSkillUpload,
  summarize,
} from "../lib/skillUpload";

function skillsPath(org: string): string {
  return `/api/v1/orgs/${encodeURIComponent(org)}/skills`;
}

function skillPath(org: string, ref: string): string {
  return `${skillsPath(org)}/${encodeURIComponent(ref)}`;
}

function sourceLabel(s: skills.SkillSourceWire | null): string {
  if (!s) return "";
  const path = s.subpath ? `/${s.subpath}` : "";
  return `${s.repoFullName}${path}#${s.ref}${s.autoIngest ? " (auto)" : ""}`;
}

export type SkillEditOpts = {
  rename?: string;
  note?: string;
  clearNote?: boolean;
  source?: string;
  clearSource?: boolean;
  autoIngest?: string;
};

export async function buildSkillEditBody(
  opts: SkillEditOpts,
  fetchCurrentSource: () => Promise<skills.SkillSourceWire | null>,
): Promise<Record<string, unknown>> {
  if (opts.note !== undefined && opts.clearNote)
    throw new CliError("usage", "--note and --clear-note conflict");
  if (opts.source !== undefined && opts.clearSource)
    throw new CliError("usage", "--source and --clear-source conflict");
  if (opts.autoIngest !== undefined && opts.clearSource)
    throw new CliError("usage", "--auto-ingest and --clear-source conflict");
  let autoIngest: boolean | undefined;
  if (opts.autoIngest !== undefined) {
    if (opts.autoIngest !== "true" && opts.autoIngest !== "false")
      throw new CliError("usage", "--auto-ingest expects true or false");
    autoIngest = opts.autoIngest === "true";
  }

  const body: Record<string, unknown> = {};
  if (opts.rename !== undefined) body.name = opts.rename;
  if (opts.clearNote) body.note = null;
  else if (opts.note !== undefined) body.note = opts.note;
  if (opts.clearSource) body.source = null;
  else if (opts.source !== undefined) {
    const m = opts.source.match(/^([^#]+\/[^#/]+)#([^/]+)(?:\/(.+))?$/);
    if (!m)
      throw new CliError(
        "usage",
        'invalid --source (expected "owner/repo#branch" or "owner/repo#branch/subpath")',
      );
    body.source = {
      repoFullName: m[1],
      ref: m[2],
      subpath: m[3],
      autoIngest,
    };
  } else if (autoIngest !== undefined) {
    const current = await fetchCurrentSource();
    if (!current)
      throw new CliError(
        "usage",
        "this skill has no tracked source — set one first with --source owner/repo#branch",
      );
    body.source = {
      repoFullName: current.repoFullName,
      ref: current.ref,
      subpath: current.subpath || undefined,
      autoIngest,
    };
  }
  if (Object.keys(body).length === 0)
    throw new CliError("usage", "nothing to change");
  return body;
}

type SkillAddOpts = {
  as?: string;
  label?: string;
  skill?: string;
  note?: string;
  track?: boolean;
};

async function addFromGithub(
  org: string,
  reference: string,
  opts: SkillAddOpts,
): Promise<skills.AddSkillResponse> {
  const hint = localPathHint(reference);
  // A GitHub reference always has a slash between owner and repo.
  if (hint && !reference.replace(/\/+$/, "").includes("/"))
    throw new CliError(
      "usage",
      `"${reference}" is not a GitHub reference (owner/repo)`,
      { hint },
    );
  try {
    return await createClient().post<skills.AddSkillResponse>(skillsPath(org), {
      reference,
      handle: opts.as,
      label: opts.label,
      skill: opts.skill,
      note: opts.note,
      trackSource: opts.track,
    });
  } catch (error) {
    if (
      hint &&
      error instanceof CliError &&
      ["not_found", "invalid_request", "internal"].includes(error.code)
    )
      throw new CliError(error.code, error.message, {
        hint,
        needsAccount: error.needsAccount,
      });
    throw error;
  }
}

async function addFromDisk(
  org: string,
  reference: string,
  opts: SkillAddOpts,
): Promise<skills.AddSkillResponse> {
  const upload = await readSkillUpload(reference, opts.as);
  console.error(
    `Uploading ${reference}: ${upload.fileCount} file${upload.fileCount === 1 ? "" : "s"}, ${formatSize(upload.size)}`,
  );
  if (upload.leftOut.length > 0)
    console.error(`Not included: ${summarize(upload.leftOut)}`);
  const form = new FormData();
  const fields: skills.UploadSkillFields = {
    handle: opts.as,
    label: opts.label,
    note: opts.note,
  };
  for (const [key, value] of Object.entries(fields))
    if (value !== undefined) form.set(key, value);
  form.set("archive", new Blob([upload.bytes]), upload.fileName);
  try {
    return await createClient().post<skills.AddSkillResponse>(
      `/api/v1/orgs/${encodeURIComponent(org)}/skill-uploads`,
      form,
    );
  } catch (error) {
    // The API explains its own 404s; a bare one means it has no such endpoint.
    if (
      error instanceof CliError &&
      error.code === "not_found" &&
      error.message.startsWith("API request failed")
    )
      throw new CliError(
        "not_found",
        "This Gauge server doesn't support uploading skills yet.",
        { hint: "Add the skill from GitHub, or upload it in the web app." },
      );
    if (error instanceof CliError && error.code === "conflict")
      throw new CliError("conflict", error.message, {
        hint: "Use --as for a different skill name, or --label for a different version label.",
      });
    throw error;
  }
}

export function register(program: Command): void {
  const group = hostedOnly(program.command("skills"))
    .description("Manage agent skills used by eval and preference runs");

  group
    .command("list")
    .description("List the org's skills with their newest version")
    .action(async (_opts: unknown, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const res = await createClient().get<skills.ListSkillsResponse>(
        skillsPath(org),
      );
      if (resolveOutput(cmd) === "json") printJson(res.items);
      else
        printItems(
          res.items.map((s) => ({
            name: s.name,
            latest: s.latestVersion?.label ?? "",
            versions: s.versionCount,
            source: sourceLabel(s.source),
            note: s.note ?? "",
          })),
          "table",
        );
    });

  group
    .command("get <ref>")
    .description("Show one skill: source, note, every version")
    .action(async (ref: string, _opts: unknown, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const skill = await createClient().get<skills.SkillDetail>(
        skillPath(org, ref),
      );
      if (resolveOutput(cmd) === "json") {
        printJson(skill);
        return;
      }
      console.log(`name:    ${skill.name}`);
      console.log(`id:      ${skill.id}`);
      console.log(`note:    ${skill.note ?? "(none)"}`);
      console.log(`source:  ${sourceLabel(skill.source) || "(untracked)"}`);
      console.log("versions:");
      for (const v of skill.versions)
        console.log(
          `  ${skill.name}@${v.label}  ${v.contentDigest.slice(0, 19)}  ${v.createdAt}`,
        );
    });

  group
    .command("add <source>")
    .description("Add a skill from GitHub, or from a local folder or archive")
    .addHelpText(
      "after",
      `
Sources:
  owner/repo[/skill][#ref]   a GitHub reference, or a github.com URL
  ./path, ../path, /path, ~/path
                             a folder containing SKILL.md, or a .zip or
                             .tar.gz of one

Only a source that starts with ./, ../, / or ~/ is read from disk. owner/repo
always means GitHub, even when a folder with that name exists.

A folder is uploaded without .git, node_modules and similar files. Symbolic
links are not followed. Files that may hold secrets, such as .env, stop the
upload.

Examples:
  gauge skills add acme/skills/release-notes
  gauge skills add ./release-notes
  gauge skills add ./release-notes.zip --as notes --label v2`,
    )
    .option(
      "--as <handle>",
      "the skill's name (default: its folder or archive name)",
    )
    .option(
      "--label <label>",
      "version label (a typed label always mints; omitted dedups by digest)",
    )
    .option(
      "--skill <name>",
      "select one skill from a GitHub source holding several",
    )
    .option("--note <text>", "note shown on the index")
    .option(
      "--track",
      "track the GitHub branch for auto re-ingest (reference must name a branch)",
    )
    .action(
      async (source: string, opts: SkillAddOpts, cmd: Command) => {
        const local = isLocalSkillPath(source);
        for (const flag of ["skill", "track"] as const)
          if (local && opts[flag] !== undefined)
            throw new CliError(
              "usage",
              `--${flag} only works with a GitHub source, not a local path`,
            );
        const org = await resolveOrg(cmd);
        const result = await (local ? addFromDisk : addFromGithub)(
          org,
          source,
          opts,
        );
        if (resolveOutput(cmd) === "json") {
          printJson(result);
          return;
        }
        console.log(
          result.unchanged
            ? `Already current: ${result.handle}@${result.label} carries this content`
            : `Ingested ${result.handle}@${result.label}`,
        );
        console.error(
          `Attach it to an eval: gauge eval edit <id> --skill ${result.handle}@${result.label}`,
        );
      },
    );

  group
    .command("edit <ref>")
    .description("Rename, note, or repoint a skill's tracked source")
    .option("--rename <handle>", "new handle (name@label refs must be updated)")
    .option("--note <text>", "replace the note")
    .option("--clear-note", "remove the note")
    .option(
      "--source <owner/repo#branch[/subpath]>",
      "set the tracked source branch",
    )
    .option("--clear-source", "stop tracking the source")
    .option(
      "--auto-ingest <bool>",
      "true|false — auto re-ingest on new commits",
    )
    .action(async (ref: string, opts: SkillEditOpts, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const client = createClient();
      const body = await buildSkillEditBody(opts, async () => {
        const skill = await client.get<skills.SkillDetail>(skillPath(org, ref));
        return skill.source;
      });
      const updated = await client.patch<skills.SkillDetail>(
        skillPath(org, ref),
        body,
      );
      if (resolveOutput(cmd) === "json") printJson(updated);
      else console.log(`Updated skill ${updated.name}`);
    });

  group
    .command("reingest <ref>")
    .description("Pull the tracked source now (no-op when already current)")
    .action(async (ref: string, _opts: unknown, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const result = await createClient().post<skills.ReingestSkillResponse>(
        `${skillPath(org, ref)}/reingest`,
        {},
      );
      if (resolveOutput(cmd) === "json") printJson(result);
      else
        console.log(
          result.unchanged
            ? "Already current — nothing new upstream"
            : `Ingested new version ${ref}@${result.label}`,
        );
    });

  group
    .command("rm <ref>")
    .description(
      "Remove a skill; the handle stays reserved and finished runs keep their snapshot",
    )
    .action(async (ref: string, _opts: unknown, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const result = await createClient().delete<{
        referencedBatches: number;
        referencedRuns: number;
      }>(skillPath(org, ref));
      if (resolveOutput(cmd) === "json") printJson(result);
      else
        console.log(
          `Deleted skill ${ref} (${result.referencedRuns} finished run(s) referenced it)`,
        );
    });

  group
    .command("runs <ref>")
    .description("Recent sessions that staged this skill")
    .option("--limit <n>", "max runs (default 10, cap 50)")
    .action(async (ref: string, opts: { limit?: string }, cmd: Command) => {
      const org = await resolveOrg(cmd);
      const res = await createClient().get<skills.ListSkillRunsResponse>(
        `${skillPath(org, ref)}/runs`,
        { limit: opts.limit },
      );
      if (resolveOutput(cmd) === "json") {
        printJson(res.items);
        return;
      }
      printItems(
        res.items.map((r) => ({
          id: r.runId,
          agent: r.agent,
          version: r.versionLabel ?? "",
          turns: r.turns ?? "",
          cost: r.costUsd == null ? "" : `$${r.costUsd.toFixed(2)}`,
          finished: r.finishedAt ?? "(running)",
        })),
        "table",
      );
    });
}
