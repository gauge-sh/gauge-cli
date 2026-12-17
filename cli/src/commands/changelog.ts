import { surveyNotice } from "../lib/surveyNotice";
import type { Command } from "commander";
import { CliError } from "../lib/client";
import { resolveOutput } from "../lib/context";
import { printJson } from "../lib/output";
import { CLI_VERSION, USER_AGENT } from "../version";

export const CHANGELOG_URL =
  "https://raw.githubusercontent.com/gauge-sh/gauge-cli/main/cli/CHANGELOG.md";

export type Release = { version: string; date?: string; notes: string };

export function parseChangelog(text: string): Release[] {
  return text
    .split(/^## /m)
    .slice(1)
    .flatMap((section) => {
      const [heading, ...body] = section.split("\n");
      const match = /^(\d+\.\d+\.\d+)\s*(?:—\s*(\S+))?/.exec(heading.trim());
      if (!match) return [];
      return [
        {
          version: match[1],
          ...(match[2] ? { date: match[2] } : {}),
          notes: body.join("\n").trim(),
        },
      ];
    });
}

export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    (/^(\d+)\.(\d+)\.(\d+)/.exec(v) ?? []).slice(1).map(Number);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

async function fetchChangelog(): Promise<string> {
  const failed = (reason: string) =>
    new CliError("network", `Could not read the changelog: ${reason}`, {
      hint: `Read it at ${CHANGELOG_URL}`,
    });
  let res: Response;
  try {
    res = await fetch(CHANGELOG_URL, {
      headers: { "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    throw failed(err instanceof Error ? err.message : String(err));
  }
  if (!res.ok) throw failed(`HTTP ${res.status}`);
  return res.text();
}

export function register(
  program: Command,
  { current = CLI_VERSION }: { current?: string } = {},
): void {
  program
    .command("changelog")
    .description(
      "Show what changed in CLI versions newer than the installed one. Run it before you report a problem: a newer version may fix it",
    )
    .option("--all", "show every release, not only newer ones")
    .action(async (opts: { all?: boolean }, cmd: Command) => {
      const releases = parseChangelog(await fetchChangelog());
      const latest = releases.reduce<string | undefined>(
        (max, r) =>
          !max || compareVersions(r.version, max) > 0 ? r.version : max,
        undefined,
      );
      const newer = releases.filter(
        (r) => compareVersions(r.version, current) > 0,
      );
      const shown = opts.all ? releases : newer;
      const updateAvailable = newer.length > 0;

      if (resolveOutput(cmd) === "json") {
        printJson({ current, latest, updateAvailable, releases: shown });
        return;
      }
      const notice = surveyNotice(cmd);
      if (notice) console.log(notice + "\n");
      if (!updateAvailable && !opts.all) {
        console.log(`You have the latest version (${current}).`);
        return;
      }
      const lines = [
        updateAvailable
          ? `You have ${current}. The latest version is ${latest}.`
          : `You have the latest version (${current}).`,
        ...shown.map(
          (r) =>
            `\n## ${r.version}${r.date ? ` — ${r.date}` : ""}\n\n${r.notes}`,
        ),
      ];
      if (updateAvailable) lines.push("", "Update with `gauge update`.");
      console.log(lines.join("\n"));
    });
}
