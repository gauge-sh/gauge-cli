import { type Command, Option } from "commander";
import { z } from "zod";
import { CliError } from "../lib/client";
import { resolveOutput } from "../lib/context";
import { agentHeaderValue } from "../lib/detectAgent";
import { printJson } from "../lib/output";
import { USER_AGENT } from "../version";

export const ASK_URL = "https://www.withgauge.com/ask";

const TIMEOUT_MS = 60_000;
const MAX_FALLBACK_PASSAGES = 3;

const MODES = ["summarize", "list"] as const;
type Mode = (typeof MODES)[number];

const summarySchema = z.object({
  "@type": z.literal("SearchSummary"),
  text: z.string().min(1),
  grounding: z.object({ citations: z.array(z.string()) }).optional(),
});
const pageSchema = z.object({
  "@type": z.literal("WebPage"),
  url: z.string().min(1),
  name: z.string(),
  grounding: z.object({
    evidence: z.array(
      z.object({ text: z.string(), section: z.string().optional() }),
    ),
  }),
});
const answerSchema = z.object({ results: z.array(z.unknown()) });
const failureSchema = z.object({
  error: z.object({ code: z.string().optional(), message: z.string() }),
});

export type Passage = { title: string; url: string; text: string };
export type Answer =
  | { answer: string; sources: string[] }
  | { answer: null; sources: string[]; passages: Passage[] };

function passageTitle(name: string, section: string, url: string): string {
  // The index titles every Markdown copy of a page "Markdown".
  if (!name || name === "Markdown") return url;
  return section.startsWith(`${name} > `)
    ? section.slice(name.length + 3)
    : name;
}

function pageKey(url: string): string {
  return url.replace(/\/$/, "").replace(/\.md$/, "");
}

function closestPassages(pages: Passage[][]): Passage[] {
  const byPage = new Map<string, Passage>();
  for (const [best] of pages) {
    const key = pageKey(best.url);
    if (!byPage.has(key)) byPage.set(key, best);
  }
  return [...byPage.values()].slice(0, MAX_FALLBACK_PASSAGES);
}

function pagePassages(results: unknown[]): Passage[][] {
  return results
    .map((result) => {
      const page = pageSchema.safeParse(result).data;
      if (!page) return [];
      return page.grounding.evidence
        .map(({ text, section = "" }) => ({
          title: passageTitle(page.name, section, page.url),
          url: page.url,
          text: text.trim(),
        }))
        .filter(({ text }) => text);
    })
    .filter((passages) => passages.length);
}

function formatAnswer(result: Answer, mode: Mode): string {
  if (result.answer === null)
    return [
      ...(mode === "summarize"
        ? [
            "No written answer was available. These are the closest passages from the docs and website:",
          ]
        : []),
      ...result.passages.map(
        ({ title, url, text }, i) =>
          `[${i + 1}] ${title === url ? url : `${title}\nSource: ${url}`}\n\n${text}`,
      ),
    ].join("\n\n");
  return [
    result.answer,
    ...(result.sources.length
      ? ["", "Sources:", ...result.sources.map((url) => `- ${url}`)]
      : []),
  ].join("\n");
}

async function ask(question: string, mode: Mode): Promise<Answer> {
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
        prefer: { mode, streaming: false },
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
  const failure = failureSchema.safeParse(body).data?.error;
  if (failure?.code === "NO_RESULTS")
    throw new CliError("not_found", failure.message, {
      hint: "Ask in different words, or read `gauge instructions --list` and `gauge <command> --help`.",
    });
  const results = answerSchema.safeParse(body).data?.results ?? [];
  const summary =
    mode === "summarize"
      ? results
          .map((result) => summarySchema.safeParse(result).data)
          .find((result) => result !== undefined)
      : undefined;
  if (!summary) {
    const pages = pagePassages(results);
    const passages = mode === "list" ? pages.flat() : closestPassages(pages);
    if (!passages.length)
      throw failed(
        `the response had no ${mode === "list" ? "passages" : "answer"}`,
      );
    return {
      answer: null,
      sources: [...new Set(passages.map(({ url }) => url))],
      passages,
    };
  }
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
    .addOption(
      new Option(
        "--mode <mode>",
        "summarize: a written answer with sources, best for a direct question. list: the top matching passages in full with their sources and no written answer, best when you want to read the source text and draw your own conclusions",
      )
        .choices(MODES)
        .default("summarize"),
    )
    .addHelpText(
      "after",
      `
Examples:
  gauge ask "How do I cancel a running run?"
  gauge ask "How do I cancel a running run?" --mode list
`,
    )
    .action(async (words: string[], { mode }: { mode: Mode }, cmd: Command) => {
      const question = words.join(" ").trim();
      if (!question)
        throw new CliError("usage", "The question is empty.", {
          hint: 'Run `gauge ask "<question>"`.',
        });
      const result = await ask(question, mode);
      if (resolveOutput(cmd) === "json") {
        printJson(result);
        return;
      }
      console.log(formatAnswer(result, mode));
    });
}
