import type { Command } from "commander";
import { z } from "zod";
import { CliError } from "../lib/client";
import { resolveOutput } from "../lib/context";
import { agentHeaderValue } from "../lib/detectAgent";
import { printJson } from "../lib/output";
import { USER_AGENT } from "../version";

export const ASK_URL = "https://www.withgauge.com/ask";

const TIMEOUT_MS = 60_000;

const summarySchema = z.object({
  "@type": z.literal("SearchSummary"),
  text: z.string().min(1),
  grounding: z.object({ citations: z.array(z.string()) }).optional(),
});
const answerSchema = z.object({ results: z.array(z.unknown()) });
const failureSchema = z.object({ error: z.object({ message: z.string() }) });

export type Answer = { answer: string; sources: string[] };

async function ask(question: string): Promise<Answer> {
  const failed = (reason: string) =>
    new CliError("network", `Could not get an answer: ${reason}`, {
      hint: "Try again, or read `gauge instructions --list` and `gauge <command> --help`.",
    });
  const agent = agentHeaderValue(process.env);
  let res: Response;
  let body: unknown;
  try {
    res = await fetch(ASK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        ...(agent ? { "X-Gauge-Agent": agent } : {}),
      },
      body: JSON.stringify({
        query: { text: question },
        prefer: { mode: "summarize", streaming: false },
        meta: { version: "0.55" },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
  } catch (err) {
    throw failed(
      err instanceof Error && err.name === "TimeoutError"
        ? `no response after ${TIMEOUT_MS / 1000} seconds`
        : err instanceof Error
          ? err.message
          : String(err),
    );
  }
  if (!res.ok) {
    const failure = failureSchema.safeParse(body);
    const message = failure.success ? failure.data.error.message : undefined;
    if (res.status === 400 && message) throw new CliError("usage", message);
    throw failed(message ?? `HTTP ${res.status}`);
  }
  const summary = answerSchema
    .safeParse(body)
    .data?.results.map((result) => summarySchema.safeParse(result).data)
    .find((result) => result !== undefined);
  if (!summary) throw failed("the response had no answer");
  return {
    answer: summary.text.trim(),
    sources: [...new Set(summary.grounding?.citations ?? [])],
  };
}

export function register(program: Command): void {
  program
    .command("ask <question...>")
    .description(
      "Ask a question about Gauge and get an answer with sources from the docs and website. Use it when `gauge instructions` and `gauge <command> --help` do not answer your question. No Gauge account needed. The question is sent to Gauge: do not include secrets",
    )
    .addHelpText(
      "after",
      '\nExample: gauge ask "How do I cancel a running run?"\n',
    )
    .action(async (words: string[], _opts: unknown, cmd: Command) => {
      const question = words.join(" ").trim();
      if (!question)
        throw new CliError("usage", "The question is empty.", {
          hint: 'Run `gauge ask "<question>"`.',
        });
      const result = await ask(question);
      if (resolveOutput(cmd) === "json") {
        printJson(result);
        return;
      }
      console.log(
        [
          result.answer,
          ...(result.sources.length
            ? ["", "Sources:", ...result.sources.map((url) => `- ${url}`)]
            : []),
        ].join("\n"),
      );
    });
}
