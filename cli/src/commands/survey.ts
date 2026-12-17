import { dismissSurvey } from "../lib/surveyNotice";
import { readFileSync } from "node:fs";
import { survey } from "@withgauge/api-schemas";
import type { Command } from "commander";
import { CliError, createClient } from "../lib/client";
import { resolveOutput, selectedOrg } from "../lib/context";
import { detectSkillAgent } from "../lib/detectAgent";
import { isUuid, resolveOrgValue } from "../lib/orgDirectory";
import { printJson } from "../lib/output";

// The survey's questions, wording and end date live on the server: this
// command only fetches them and sends the answers back, so an installed CLI
// never asks a stale copy of the questions.

/** Use the same organization as the invitation, including a project selection. */
async function surveyOrg(
  cmd: Command,
  signedIn: boolean,
): Promise<string | undefined> {
  if (!signedIn) return undefined;
  const org = selectedOrg(cmd)?.value;
  return org ? (await resolveOrgValue(org)).id : undefined;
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
      else {
        const explicit = c.optsWithGlobals().org && org && isUuid(org);
        process.stdout.write(
          explicit
            ? res.markdown.replaceAll("gauge survey submit", `gauge --org ${org} survey submit`)
            : res.markdown,
        );
      }
    });

  cmd
    .command("dismiss")
    .description("Hide the invitation for this login and organization")
    .action(async (_opts, c: Command) => {
      const org = await surveyOrg(c, createClient({ authOptional: true }).signedIn);
      if (!dismissSurvey(c, org))
        throw new CliError("usage", "Sign in and select an organization first.");
      if (resolveOutput(c) === "json") printJson({ dismissed: true });
      else console.log("Survey invitation hidden.");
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
      try {
        dismissSurvey(c, org);
      } catch {
        // The server has already accepted the response.
      }
      if (resolveOutput(c) === "json") {
        printJson(res);
        return;
      }
      console.log(res.message);
      console.log(`Results: ${res.resultsUrl}`);
    });
}
