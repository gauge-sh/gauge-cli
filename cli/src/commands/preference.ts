import { type Command, Option } from "commander";
import { CliError } from "../lib/client";
import { hostedOnly, resolveOutput } from "../lib/context";
import { filterByCreator } from "../lib/createdBy";
import { collect } from "../lib/flags";
import { printItems, printJson } from "../lib/output";
import {
  addRunSettingsCreateOptions,
  addRunSettingsEditOptions,
} from "../lib/ownedConfig";
import {
  addScenario,
  createPreferencePrompt,
  editPreferencePrompt,
  getPreferencePrompt,
  KIND_CHOICES,
  listPreferencePrompts,
  listScenarios,
  markets,
  type PreferenceCreateOpts,
  type PreferenceEditOpts,
  preferencePromptRow,
  removePreferencePrompt,
  removeScenario,
} from "../lib/preferencePrompts";
import {
  setPromptsTracked,
  setTracking,
  showTracking,
  type TrackingSetOpts,
} from "../lib/preferenceTracking";

type ListOpts = { createdBy?: string; tracked?: boolean; untracked?: boolean };

export function register(program: Command): void {
  const preference = program
    .command("preference")
    .description(
      "Manage preference prompts: which product agents choose. Launch one with `gauge run --preference <id>`",
    );

  preference
    .command("list")
    .description("List preference prompts")
    .option("--created-by <email|me>", "only prompts created by this user")
    .option("--tracked", "only prompts on the org's preference schedule")
    .option("--untracked", "only prompts that run on demand")
    .action(async (opts: ListOpts, cmd: Command) => {
      if (opts.tracked && opts.untracked)
        throw new CliError("usage", "--tracked and --untracked conflict");
      const items = (
        await filterByCreator(await listPreferencePrompts(cmd), opts.createdBy)
      ).filter((item) =>
        opts.tracked
          ? item.tracked === true
          : opts.untracked
            ? item.tracked !== true
            : true,
      );
      if (resolveOutput(cmd) === "json") printJson(items);
      else printItems(items.map(preferencePromptRow), "table");
    });

  const tracking = hostedOnly(
    preference
      .command("tracking")
      .description(
        "When tracked preference prompts run and the models they run on. Rankings count only these runs",
      ),
  );

  tracking
    .command("show", { isDefault: true })
    .description("Show the schedule, the tracked models, and how many prompts are tracked")
    .action(async (_opts: unknown, cmd: Command) => {
      await showTracking(cmd);
    });

  tracking
    .command("set")
    .description(
      "Change the schedule or the tracked models for every tracked prompt. Omitted flags keep their value",
    )
    .option("--cadence <cadence>", "daily | weekly")
    .option("--day <weekday>", "weekly run day, such as monday")
    .option(
      "--agent <agent[:m1,m2]>",
      "a tracked agent and its models (repeatable; replaces the whole list; see `gauge models`)",
      collect,
      [] as string[],
    )
    .option("--no-agents", "track no models, which stops scheduled runs")
    .action(async (opts: TrackingSetOpts, cmd: Command) => {
      await setTracking(cmd, opts);
    });

  hostedOnly(
    preference
      .command("track <ids...>")
      .description(
        "Put preference prompts on the org's schedule. Each scheduled run spends credits",
      ),
  ).action(async (ids: string[], _opts: unknown, cmd: Command) => {
    await setPromptsTracked(cmd, ids, true);
  });

  hostedOnly(
    preference
      .command("untrack <ids...>")
      .description("Take preference prompts off the org's schedule"),
  ).action(async (ids: string[], _opts: unknown, cmd: Command) => {
    await setPromptsTracked(cmd, ids, false);
  });

  preference
    .command("get <id>")
    .description("Show one preference prompt")
    .action(async (id: string, _opts: unknown, cmd: Command) => {
      await getPreferencePrompt(cmd, id);
    });

  addRunSettingsCreateOptions(
    preference
      .command("create")
      .option("--browser <selection>","hosted test browser: fresh, saved:<name>, or none")
      .description("Create a preference prompt")
      .requiredOption("--name <name>", "name")
      .option("--text <text>", "prompt text inline")
      .option("--file <path>", 'prompt text from a file ("-" for stdin)')
      .option(
        "--repo <url>",
        "the first scenario's repository (default: empty project)",
      )
      .option("--ref <ref>", "branch, tag, or commit (with --repo)")
      .option(
        "--persona <profileId>",
        "the persona every repository runs as (default persona if omitted)",
      ),
    { cadence: false },
  )
    .addOption(new Option("--cadence <cadence>").hideHelp())
    .option("--kind <kind>", KIND_CHOICES.join(" | "))
    .option("--brand-a <name>", "first brand (head-to-head)")
    .option("--brand-b <name>", "second brand (head-to-head)")
    .option("--branded", "an open-ended prompt that names a brand")
    .option(
      "--market <marketId>",
      "tracked market id (see `gauge preference markets`)",
    )
    .option(
      "--tag <name>",
      "user tag name, create-on-type (repeatable)",
      collect,
      [] as string[],
    )
    .option(
      "--tracked",
      "run on the org's preference schedule and spend credits (default: not tracked)",
    )
    .option("--no-tracked", "run only on demand (the default)")
    .action(async (opts: PreferenceCreateOpts, cmd: Command) => {
      await createPreferencePrompt(cmd, opts);
    });

  addRunSettingsEditOptions(
    preference
      .command("edit <id>")
      .option("--browser <selection>","hosted test browser: fresh, saved:<name>, or none")
      .description(
        "Update a preference prompt. Omitted flags keep their value.",
      )
      .option("--name <name>", "rename it")
      .option("--text <text>", "replace the prompt text inline")
      .option(
        "--file <path>",
        'replace the prompt text from a file ("-" stdin)',
      ),
    { cadence: false },
  )
    .addOption(new Option("--cadence <cadence>").hideHelp())
    .option("--brand-a <name>", "first brand")
    .option("--brand-b <name>", "second brand")
    .option("--branded", "mark branded (open-ended only)")
    .option("--organic", "mark organic (open-ended only)")
    .option("--market <marketId>", "set the measured market")
    .option("--clear-market", "unscope from any market")
    .option(
      "--tag <name>",
      "replace the user tag set (repeatable)",
      collect,
      [] as string[],
    )
    .option("--clear-tags", "remove all user tags")
    .option(
      "--tracked",
      "run on the org's preference schedule and spend credits",
    )
    .option("--no-tracked", "stop scheduled runs; run only on demand")
    .option(
      "--persona <profileId>",
      "the persona every repository runs as",
    )
    .option("--default-persona", "run as the default persona")
    .action(async (id: string, opts: PreferenceEditOpts, cmd: Command) => {
      await editPreferencePrompt(cmd, id, opts);
    });

  preference
    .command("rm <id>")
    .description("Delete a preference prompt (run history stays)")
    .action(async (id: string, _opts: unknown, cmd: Command) => {
      await removePreferencePrompt(cmd, id);
    });

  const scenarios = preference
    .command("scenarios")
    .description(
      "The repositories a preference prompt runs in, all as the prompt's persona",
    );

  scenarios
    .command("list <id>")
    .description("List a preference prompt's scenarios")
    .action(async (id: string, _opts: unknown, cmd: Command) => {
      await listScenarios(cmd, id);
    });

  scenarios
    .command("add <id>")
    .description("Add one repository scenario")
    .option("--repo <url>", "repository URL (default: empty project)")
    .option("--ref <ref>", "branch, tag, or commit (with --repo)")
    .addOption(new Option("--persona <profileId>").hideHelp())
    .action(
      async (
        id: string,
        opts: { repo?: string; ref?: string; persona?: string },
        cmd: Command,
      ) => {
        await addScenario(cmd, id, opts);
      },
    );

  scenarios
    .command("rm <id>")
    .description("Remove one scenario")
    .requiredOption("--scenario <scenarioId>", "scenario id to remove")
    .action(async (id: string, opts: { scenario: string }, cmd: Command) => {
      await removeScenario(cmd, id, opts.scenario);
    });

  preference
    .command("markets")
    .description(
      "List tracked and addable markets for preference prompts, or track one with --add",
    )
    .option("--add <marketId>", "track a published market")
    .action(async (opts: { add?: string }, cmd: Command) => {
      await markets(cmd, opts);
    });
}
