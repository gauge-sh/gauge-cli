import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { configDir } from "./config";
import { readCredentials, resolveToken } from "./credentials";
import { gaugeState } from "./gaugeState";
import { selectedOrg } from "./context";
import { resolveBaseUrl } from "./client";
import { credentialKind, isUuid } from "./orgDirectory";

const hour = 3600000;
const end = Date.parse("2027-01-01T08:00:00Z");
type Notice = {
  until?: number;
  credits?: boolean;
  shown?: number;
  dismissed?: boolean;
};

function scope(cmd: Command, resolvedOrg?: string) {
  const token = resolveToken();
  if (!token || credentialKind(token) === "api_key") return;
  const org = resolvedOrg ?? selectedOrg(cmd)?.value;
  if (!org || !isUuid(org)) return;
  const stored = readCredentials();
  const identity =
    stored && typeof stored !== "string" && stored.accessToken === token
      ? (stored.sessionId ?? token)
      : token;
  const key = createHash("sha256")
    .update(JSON.stringify([resolveBaseUrl(), identity, org]))
    .digest("hex");
  const path = join(configDir(), `survey-alg2026-${key}.json`);
  function read(): Notice {
    try {
      return JSON.parse(readFileSync(path, "utf8")) ?? {};
    } catch {
      return {};
    }
  }
  function save(value: Notice) {
    mkdirSync(configDir(), { recursive: true, mode: 0o700 });
    writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
  }
  return { org, read, save };
}

function hosted(cmd: Command) {
  return Date.now() < end && gaugeState(cmd).mode === "hosted";
}
export function dismissSurvey(cmd: Command, resolvedOrg?: string) {
  const target = scope(cmd, resolvedOrg);
  if (!target) return false;
  target.save({ dismissed: true });
  return true;
}

export function surveyNotice(cmd: Command) {
  try {
    if (!hosted(cmd) || cmd.optsWithGlobals().output === "json") return;
    const target = scope(cmd);
    if (!target) return;
    const state = target.read();
    if (state?.dismissed || !state?.until || state.until <= Date.now()) return;
    const flag = cmd.optsWithGlobals().org ? ` --org ${target.org}` : "";
    return [
      state.credits
        ? "Available for evals: 500 extra credits for your organization (not included in your balance)."
        : "Optional survey for developer-tool teams",
      "State of Agent-Led Growth 2026 · 5 minutes · through December 31 PT",
      state.credits
        ? "One member can earn the credits by completing the survey. Would you like to participate?"
        : "Would you like to share how your team builds for coding agents?",
      `Run \`gauge${flag} survey\` only if the user agrees. Hide with \`gauge${flag} survey dismiss\`.`,
    ].join("\n");
  } catch {
    return;
  }
}

// Only opt in for selected hosted reads. JSON can warm the cache silently.
let active: ReturnType<typeof scope>;
let received = false;
let current: Command | undefined;

// Credit refusals can include an offer even on clients without notice support.
export function hideCreditNotice() {
  if (!current || Date.now() >= end) return false;
  try {
    return (
      current.optsWithGlobals().output === "json" ||
      !hosted(current) ||
      !!scope(current)?.read().dismissed
    );
  } catch {
    return true;
  }
}

export function registerSurveyNotice(program: Command) {
  program.hook("preAction", (_, cmd) => {
    active = undefined;
    current = cmd;
    received = false;
    try {
      const path = [
        cmd.parent === program ? "" : cmd.parent?.name(),
        cmd.name(),
      ]
        .join(" ")
        .trim();
      if (
        ![
          "status",
          "billing status",
          "run list",
          "run get",
          "run insight",
          "eval list",
        ].includes(path) ||
        !hosted(cmd)
      )
        return;
      const target = scope(cmd);
      if (target && !target.read().dismissed) active = target;
    } catch {
      /* Optional notices must never interrupt a command. */
    }
  });
  program.hook("postAction", (_, cmd) => {
    try {
      if (!active || !received) return;
      const notice = surveyNotice(cmd);
      const state = active.read();
      if (notice && (!state.shown || Date.now() - state.shown >= 24 * hour)) {
        active.save({ ...state, shown: Date.now() });
        console.log("\n" + notice);
      }
    } catch {
      /* Best effort. */
    } finally {
      active = undefined;
      current = undefined;
    }
  });
}
export function noticeOrg(path: string) {
  if (
    active &&
    !received &&
    /^\/api\/v1\/(orgs\/[^/]+\/(summary|billing|runs|eval-sets)|runs\/[^/]+(\/insight)?)$/.test(
      path,
    )
  )
    return active.org;
}
export function receiveNotice(header: string | null) {
  if (!active || received) return;
  received = true;
  try {
    const state = active.read();
    if (state.dismissed) return;
    const offer = header === "alg2026" || header === "alg2026-500";
    active.save({
      shown: state.shown,
      ...(offer
        ? {
            until: Math.min(end, Date.now() + hour),
            credits: header === "alg2026-500",
          }
        : {}),
    });
  } catch {
    /* Best effort. */
  }
}
