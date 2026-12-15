import { readFileSync } from "node:fs";
import { survey } from "@withgauge/api-schemas";
import type { Command } from "commander";
import { CliError, createClient } from "../lib/client";
import { readConfig } from "../lib/config";
import { resolveOutput } from "../lib/context";
import { detectSkillAgent } from "../lib/detectAgent";
import { resolveOrgValue } from "../lib/orgDirectory";
import { printJson } from "../lib/output";

// The survey's questions, wording and end date live on the server: this
// command only fetches them and sends the answers back, so an installed CLI
// never asks a stale copy of the questions.

/** The org a signed-in user answers for, as `gauge feedback` resolves it. */
async function surveyOrg(
  cmd: Command,
  signedIn: boolean,
): Promise<string | undefined> {
  if (!signedIn) return undefined;
  const { org } = cmd.optsWithGlobals<{ org?: string }>();
  return org ? (await resolveOrgValue(org)).id : readConfig().orgId;
}

function readAnswers(file: string): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(file === "-" ? 0 : file, "utf8");
  } catch (e) {
    throw new CliError(
      "usage",
      `Couldn't read ${file === "-" ? "stdin" : file}: ${(e as Error).message}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new CliError("usage", `${file === "-" ? "stdin" : file} isn't JSON.`, {
      hint: "Run `gauge survey` for the expected shape.",
    });
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    !("answers" in parsed)
  )
    throw new CliError(
      "usage",
      'Expected a JSON object with "answers", keyed by question id.',
      { hint: "Run `gauge survey` for the expected shape." },
    );
  return parsed as Record<string, unknown>;
}

export function register(program: Command): void {
  const cmd = program
    .command("survey")
    .description(
      "Answer Gauge's survey with your coding agent: prints the questions and how to submit them",
    )
    .addHelpText(
      "after",
      "\nAgents: run `gauge survey`, follow the instructions it prints, then submit with `gauge survey submit --file answers.json`. Signed in, the response is tied to you and your organization.",
    )
    .action(async (_opts: unknown, c: Command) => {
      const client = createClient({ authOptional: true });
      const org = await surveyOrg(c, client.signedIn);
      const res = await client.get<survey.GetSurveyResponse>(
        "/api/v1/survey",
        org ? { org } : undefined,
      );
      if (resolveOutput(c) === "json") printJson(res);
      else process.stdout.write(res.markdown);
    });

  cmd
    .command("submit")
    .description("Submit your answers to the survey")
    .requiredOption(
      "-f, --file <path>",
      "JSON file with the answers, as `gauge survey` describes (- for stdin)",
    )
    .action(async (opts: { file: string }, c: Command) => {
      const answers = readAnswers(opts.file);
      const client = createClient({ authOptional: true });
      const org = await surveyOrg(c, client.signedIn);
      const agent =
        typeof answers.agent === "string" && answers.agent.trim()
          ? answers.agent
          : detectSkillAgent(process.env);
      const body: survey.SubmitSurveyBody = {
        ...answers,
        answers: answers.answers as Record<string, unknown>,
        via: "agent",
        ...(agent ? { agent } : {}),
        ...(org ? { org } : {}),
      };
      const res = await client.post<survey.SubmitSurveyResponse>(
        "/api/v1/survey",
        body,
      );
      if (resolveOutput(c) === "json") {
        printJson(res);
        return;
      }
      console.log(res.message);
      console.log(`Results: ${res.resultsUrl}`);
    });
}
