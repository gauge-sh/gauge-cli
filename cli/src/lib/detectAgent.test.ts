import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agentHeaderValue,
  detectAgent,
  detectSkillAgent,
} from "./detectAgent";

test("agent header carries only a fixed agent name", () => {
  assert.equal(agentHeaderValue({ CLAUDECODE: "1" }), "claude-code");
  assert.equal(agentHeaderValue({ CODEX_SANDBOX: "seatbelt" }), "codex");
  assert.equal(agentHeaderValue({ OPENCODE: "1" }), "opencode");
  assert.equal(
    agentHeaderValue({ ANTIGRAVITY_CONVERSATION_ID: "conversation-id" }),
    "antigravity",
  );
  // Pi sets both markers; the specific one wins over the generic AI_AGENT.
  assert.equal(
    agentHeaderValue({ PI_CODING_AGENT: "true", AI_AGENT: "pi" }),
    "pi",
  );
  assert.equal(agentHeaderValue({ CLINE_ACTIVE: "1" }), undefined);
  assert.equal(agentHeaderValue({ AI_AGENT: "my-custom-agent" }), "other");
  assert.equal(agentHeaderValue({ CLAUDECODE: "" }), undefined);
  assert.equal(agentHeaderValue({}), undefined);
});

test("any agent marker means agent, even on a TTY", () => {
  for (const name of [
    "CLAUDECODE",
    "CODEX_SANDBOX",
    "CODEX_THREAD_ID",
    "CODEX_CI",
    "CURSOR_AGENT",
    "GEMINI_CLI",
    "OPENCODE",
    "ANTIGRAVITY_CONVERSATION_ID",
    "PI_CODING_AGENT",
    "AI_AGENT",
  ])
    assert.equal(detectAgent({ [name]: "1" }, true), "agent", name);
});

test("an empty marker does not count", () => {
  assert.equal(detectAgent({ CLAUDECODE: "" }, true), "human");
});

test("without markers, a TTY is a human and a pipe is an agent", () => {
  assert.equal(detectAgent({}, true), "human");
  assert.equal(detectAgent({}, false), "agent");
  assert.equal(detectAgent({}, undefined), "agent");
});

test("maps agent markers to skills installer names", () => {
  assert.equal(detectSkillAgent({ CLAUDECODE: "1" }), "claude-code");
  assert.equal(detectSkillAgent({ CODEX_THREAD_ID: "x" }), "codex");
  assert.equal(
    detectSkillAgent({ ANTIGRAVITY_CONVERSATION_ID: "x" }),
    "antigravity",
  );
  assert.equal(detectSkillAgent({ PI_CODING_AGENT: "true" }), "pi");
  assert.equal(detectSkillAgent({ AI_AGENT: "1" }), undefined);
  assert.equal(detectSkillAgent({}), undefined);
});
