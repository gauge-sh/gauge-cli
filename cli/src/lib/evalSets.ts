import { browserFromFlag } from "./testBrowser";
import type { CliRuleAuthorInput } from "@withgauge/api-schemas/cli-rules";
import {
  isLocal,
  createLocalMeasurement,
  editLocalMeasurement,
  getLocalMeasurement,
  removeLocalMeasurement,
  localMeasurementView,
  listLocalMeasurements,
} from "./localMeasurements";
import { readFileSync } from "node:fs";
import type { evals } from "@withgauge/api-schemas";
import type { Command } from "commander";
import {
  hasLifecycleFlags,
  lifecyclePatchFromOpts,
  type LifecycleOpts,
} from "./lifecycle";
import { CliError, createClient } from "./client";
import { confirmOrAbort } from "./confirm";
import { creatorLabel } from "./createdBy";
import { resolveOrg, resolveOutput } from "./context";
import { parseAgents, readPromptText } from "./flags";
import { printJson } from "./output";
import {
  cadenceLabel,
  type OwnedConfigCreateOpts,
  type OwnedConfigEditOpts,
  ownedConfigFromOpts,
  ownedConfigPatchFromOpts,
  runOverridesFromOpts,
} from "./ownedConfig";

type EvalSet = evals.EvalSet;
type EvalSetListItem = evals.EvalSetListItem;

function evalSetsPath(org: string): string {
  return `/api/v1/orgs/${encodeURIComponent(org)}/eval-sets`;
}

function evalSetPath(org: string, id: string): string {
  return `${evalSetsPath(org)}/${encodeURIComponent(id)}`;
}

function journeysNeedHosted(): CliError {
  return new CliError(
    "usage",
    "Agent journeys require hosted evals; pass --hosted",
  );
}

function parseCriterion(raw: string): { name: string; rubric: string } {
  const idx = raw.indexOf(":");
  if (idx <= 0 || !raw.slice(idx + 1).trim()) {
    throw new CliError(
      "usage",
      `invalid --criterion "${raw}" (expected "Name: rubric text")`,
    );
  }
  return { name: raw.slice(0, idx).trim(), rubric: raw.slice(idx + 1).trim() };
}

function readCriteriaFile(path: string): evals.CriterionInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8"));
  } catch (e) {
    throw new CliError(
      "usage",
      `could not read --criteria-file: ${e instanceof Error ? e.message : e}`,
    );
  }
  if (!Array.isArray(parsed) || parsed.length === 0)
    throw new CliError(
      "usage",
      "--criteria-file must be a non-empty JSON array of {id?, name, rubric}",
    );
  return parsed as evals.CriterionInput[];
}

function criteriaFromOpts(opts: {
  criterion: string[];
  criteriaFile?: string;
}): evals.CriterionInput[] | undefined {
  if (opts.criterion.length > 0 && opts.criteriaFile !== undefined)
    throw new CliError("usage", "--criterion and --criteria-file conflict");
  if (opts.criteriaFile !== undefined)
    return readCriteriaFile(opts.criteriaFile);
  if (opts.criterion.length > 0) return opts.criterion.map(parseCriterion);
  return undefined;
}

function repoLabel(e: EvalSet): string {
  if (!e.repoUrl) return "(default scaffold)";
  return e.repoRef ? `${e.repoUrl}@${e.repoRef}` : e.repoUrl;
}

function passRateLabel(stats: evals.EvalSetStat): string {
  if (stats.judgedRuns === 0) return "-";
  return `${Math.round((stats.passedRuns / stats.judgedRuns) * 100)}% (${stats.passedRuns}/${stats.judgedRuns})`;
}

export function evalSetRow(e: EvalSetListItem) {
  return {
    id: e.id,
    name: e.name,
    journey: e.journey?.name ?? "-",
    repo: repoLabel(e),
    criteria: e.criteria.length,
    tags: e.tags.join(", "),
    "pass rate": passRateLabel(e.stats),
    runs: e.stats.runCount,
    "created by": creatorLabel(e.createdBy),
  };
}

function printDetail(e: EvalSet): void {
  console.log(`id:       ${e.id}`);
  console.log(`name:     ${e.name}`);
  console.log(`journey:  ${e.journey?.name ?? "(no journey)"}`);
  console.log(`repo:     ${repoLabel(e)}`);
  console.log(`persona:  ${e.profile ? e.profile.name : "(default persona)"}`);
  if (e.browser) {
    const selection = e.browser.kind === "fresh" ? "fresh" : `saved:${e.browser.name}`;
    console.log(`browser:  ${selection}`);
  }
  console.log(`tags:     ${e.tags.join(", ") || "(none)"}`);
  console.log(`cadence:  ${cadenceLabel(e.cadence)}`);
  console.log(`samples:  ${e.sampleCount}`);
  console.log(
    `agents:   ${e.agents.map((agent) => `${agent.agent}${agent.models.length > 0 ? `:${agent.models.join(",")}` : ""}`).join("; ")}`,
  );
  console.log(`skills:   ${e.skillRefs.join(", ") || "(none)"}`);
  console.log(`mcp:      ${e.mcpRefs.join(", ") || "(none)"}`);
  console.log(`conns:    ${e.connectionIds.join(", ") || "(none)"}`);
  console.log(`creator:  ${creatorLabel(e.createdBy)}`);
  console.log(`prompt:   ${e.promptText}`);
  console.log("criteria:");
  for (const c of e.criteria) console.log(`  [${c.id}] ${c.name}: ${c.rubric}`);
}

export async function listEvalSets(
  cmd: Command,
  opts: { agents?: string; models?: string; since?: string; journey?: string },
): Promise<EvalSetListItem[]> {
  if (isLocal(cmd)) {
    if (opts.journey !== undefined) throw journeysNeedHosted();
    if (opts.agents || opts.models || opts.since)
      throw new CliError(
        "usage",
        "Local eval list does not support stats filters yet; use gauge query --local.",
      );
    return listLocalMeasurements(cmd, "eval");
  }
  const res = await createClient().get<evals.ListEvalSetsResponse>(
    evalSetsPath(await resolveOrg(cmd)),
    {
      agents:
        opts.agents === undefined
          ? undefined
          : parseAgents(opts.agents).join(","),
      models: opts.models,
      since: opts.since,
      journey: opts.journey,
    },
  );
  return res.items;
}

export async function getEvalSet(cmd: Command, id: string): Promise<void> {
  const evalSet = isLocal(cmd)
    ? localMeasurementView(getLocalMeasurement(cmd, "eval", id))
    : await createClient().get<EvalSet>(evalSetPath(await resolveOrg(cmd), id));
  if (resolveOutput(cmd) === "json") printJson(evalSet);
  else printDetail(evalSet);
}

export type EvalSetCreateOpts = OwnedConfigCreateOpts & {
  browser?: string;
  name: string;
  text?: string;
  file?: string;
  criterion: string[];
  criteriaFile?: string;
  tag: string[];
  journey?: string;
};

export async function createEvalSet(
  cmd: Command,
  opts: EvalSetCreateOpts,
): Promise<void> {
  if (hasLifecycleFlags(opts) && isLocal(cmd))
    throw new CliError(
      "usage",
      "Lifecycle scripts require hosted execution; pass --hosted",
    );

  const criteria = criteriaFromOpts(opts);
  if (!criteria)
    throw new CliError(
      "usage",
      "at least one --criterion (or --criteria-file) is required",
    );
  const body: evals.CreateEvalSetBodyInput = {
    ...(opts.browser !== undefined && {
      browser: browserFromFlag(cmd, opts.browser),
    }),
    name: opts.name,
    promptText: readPromptText(opts),
    ...ownedConfigFromOpts(opts),
    criteria,
    tags: opts.tag.length > 0 ? opts.tag : undefined,
  };
  if (opts.journey !== undefined) {
    if (isLocal(cmd)) throw journeysNeedHosted();
    body.journey = opts.journey;
  } else if (!isLocal(cmd))
    console.error(
      "note: no --journey — this eval set is in no agent journey. Use `gauge eval journey list`, then `gauge eval edit <id> --journey <journey>` to place it.",
    );
  if (!isLocal(cmd) && opts.repo === undefined)
    console.error(
      "note: no --repo — this eval set will run against the default Gauge scaffold, NOT your repository. Use `gauge eval edit <id> --repo <url>` to retarget.",
    );
  const created = isLocal(cmd)
    ? createLocalMeasurement(cmd, "eval", body)
    : await createClient().post<EvalSet>(
        evalSetsPath(await resolveOrg(cmd)),
        body,
      );
  if (resolveOutput(cmd) === "json") printJson(created);
  else console.log(`Created eval set ${created.id}`);
}

export type EvalSetEditOpts = OwnedConfigEditOpts & {
  browser?: string;
  name?: string;
  text?: string;
  file?: string;
  criterion: string[];
  criteriaFile?: string;
  tag: string[];
  clearTags?: boolean;
  journey?: string;
  clearJourney?: boolean;
};

export async function editEvalSet(
  cmd: Command,
  id: string,
  opts: EvalSetEditOpts,
): Promise<void> {
  if (hasLifecycleFlags(opts) && isLocal(cmd))
    throw new CliError(
      "usage",
      "Lifecycle scripts require hosted execution; pass --hosted",
    );
  const lifecyclePath =
    hasLifecycleFlags(opts) && !opts.clearLifecycle
      ? evalSetPath(await resolveOrg(cmd), id)
      : undefined;
  const existing = lifecyclePath
    ? await createClient().get<EvalSet>(lifecyclePath)
    : undefined;

  const body: evals.UpdateEvalSetBody = ownedConfigPatchFromOpts(
    opts,
    existing?.lifecycle,
  );
  if (opts.browser !== undefined)
    body.browser = browserFromFlag(cmd, opts.browser);
  if (opts.name !== undefined) body.name = opts.name;
  if (opts.text !== undefined || opts.file !== undefined)
    body.promptText = readPromptText(opts);

  const criteria = criteriaFromOpts(opts);
  if (criteria) body.criteria = criteria;

  if (opts.tag.length > 0 && opts.clearTags)
    throw new CliError("usage", "--tag and --clear-tags conflict");
  if (opts.clearTags) body.tags = [];
  else if (opts.tag.length > 0) body.tags = opts.tag;

  if (opts.journey !== undefined && opts.clearJourney)
    throw new CliError("usage", "--journey and --clear-journey conflict");
  if (opts.journey !== undefined || opts.clearJourney) {
    if (isLocal(cmd)) throw journeysNeedHosted();
    body.journey = opts.clearJourney ? null : opts.journey;
  }

  if (Object.keys(body).length === 0)
    throw new CliError("usage", "nothing to change");
  const updated = isLocal(cmd)
    ? editLocalMeasurement(cmd, "eval", id, body)
    : await createClient().patch<EvalSet>(
        lifecyclePath ?? evalSetPath(await resolveOrg(cmd), id),
        body,
      );
  if (resolveOutput(cmd) === "json") printJson(updated);
  else console.log(`Updated eval set ${updated.id}`);
}

export async function removeEvalSet(cmd: Command, id: string): Promise<void> {
  if (isLocal(cmd)) removeLocalMeasurement(cmd, "eval", id);
  else
    await createClient().delete<void>(evalSetPath(await resolveOrg(cmd), id));
  if (resolveOutput(cmd) !== "json") console.log(`Deleted eval set ${id}`);
}

export async function runEvalSet(
  cmd: Command,
  id: string,
  opts: LifecycleOpts & {
    yes?: boolean;
    agent: string[];
    samples?: string;
    cliRules?: CliRuleAuthorInput;
  },
): Promise<evals.RunEvalSetResponse> {
  const org = await resolveOrg(cmd);
  const overrides = {
    ...runOverridesFromOpts(opts),
    ...(opts.cliRules ? { cliRules: opts.cliRules } : {}),
    ...(hasLifecycleFlags(opts)
      ? lifecyclePatchFromOpts(
          opts,
          (await createClient().get<EvalSet>(evalSetPath(org, id))).lifecycle,
        )
      : {}),
  };
  await confirmOrAbort(
    Object.keys(overrides).length > 0
      ? "Run this eval now with these overrides? The stored configuration stays unchanged."
      : "Run this eval's stored configuration now?",
    opts.yes,
  );
  const result = await createClient().post<evals.RunEvalSetResponse>(
    `${evalSetPath(org, id)}/run`,
    overrides,
  );
  if (resolveOutput(cmd) === "json") printJson(result);
  else {
    console.log(
      `Started ${result.runIds.length} run${result.runIds.length === 1 ? "" : "s"} in batch ${result.batchIds[0] ?? ""}`,
    );
    for (const batch of result.batchIds)
      console.log(`Runs: gauge run list --batch ${batch}`);
    if (result.runRequestId)
      console.log(`Wait: gauge --org ${org} run wait ${result.runRequestId}`);
  }
  return result;
}
