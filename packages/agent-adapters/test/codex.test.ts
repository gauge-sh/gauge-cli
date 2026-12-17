import { describe, expect, it } from "vitest";
import { NativeSession, reduceNativeRecord } from "../src/index.js";
import { decodeCodexEvidence } from "../src/native.js";
import type { EvidencePayload } from "../src/types.js";

const at = "2026-10-15T00:00:00.000Z";

// `codex exec --json` output: item IDs restart at item_0 every turn, a
// command_execution is started when its process launches and completed only
// when it exits, and a command still running when the turn ends never completes.
const turnWithRunningCommand = [
  { type: "thread.started", thread_id: "thread" },
  { type: "turn.started" },
  {
    type: "item.completed",
    item: { id: "item_0", type: "reasoning", text: "Start the server" },
  },
  {
    type: "item.started",
    item: {
      id: "item_1",
      type: "command_execution",
      command: "/bin/bash -lc 'ls'",
      aggregated_output: "",
      exit_code: null,
      status: "in_progress",
    },
  },
  {
    type: "item.completed",
    item: {
      id: "item_1",
      type: "command_execution",
      command: "/bin/bash -lc 'ls'",
      aggregated_output: "package.json\n",
      exit_code: 0,
      status: "completed",
    },
  },
  {
    type: "item.started",
    item: {
      id: "item_2",
      type: "command_execution",
      command: "/bin/bash -lc 'npm run dev -- --port 4000'",
      aggregated_output: "",
      exit_code: null,
      status: "in_progress",
    },
  },
  {
    type: "item.completed",
    item: {
      id: "item_3",
      type: "agent_message",
      text: "The dev server is starting at http://localhost:4000",
    },
  },
  {
    type: "turn.completed",
    usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 5 },
  },
];

function replay(session: NativeSession, records: object[]): EvidencePayload[] {
  return records.flatMap(
    (record) => session.observe(JSON.stringify(record), at).payloads,
  );
}

describe("Codex exec command evidence", () => {
  it("records a command that is still running when the turn ends", () => {
    const session = new NativeSession("codex");
    const payloads = replay(session, turnWithRunningCommand);
    expect(payloads.filter((p) => p.type.startsWith("tool_"))).toEqual([
      {
        type: "tool_call",
        tool_kind: "shell",
        name: "shell",
        tool_id: "item_1",
        input: { command: "/bin/bash -lc 'ls'" },
      },
      {
        type: "tool_result",
        tool_kind: "shell",
        tool_id: "item_1",
        output: "package.json\n",
        is_error: false,
      },
      {
        type: "tool_call",
        tool_kind: "shell",
        name: "shell",
        tool_id: "item_2",
        input: { command: "/bin/bash -lc 'npm run dev -- --port 4000'" },
      },
    ]);
    expect(session.snapshot().correlations.observedRunningToolIds).toEqual([
      "item_1",
      "item_2",
    ]);
  });

  it("reports a started command as observed running", () => {
    const session = new NativeSession("codex");
    const result = session.observe(
      JSON.stringify(turnWithRunningCommand[3]),
      at,
    );
    expect(result.event.kind).toBe("tool_call");
    expect(result.facts).toEqual([
      { kind: "tool_observed_running", nativeId: "item_1" },
    ]);
  });

  it("emits only the result when an observed command completes", () => {
    const result = reduceNativeRecord({
      state: new NativeSession("codex").snapshot().projection,
      raw: JSON.stringify(turnWithRunningCommand[4]),
      observedAt: at,
      correlations: { observedRunningToolIds: ["item_1"] },
    });
    expect(result.payloads).toEqual([
      {
        type: "tool_result",
        tool_kind: "shell",
        tool_id: "item_1",
        output: "package.json\n",
        is_error: false,
      },
    ]);
    expect(result.facts).toEqual([]);
  });

  it("records commands in a later turn that reuses item IDs", () => {
    const session = new NativeSession("codex");
    replay(session, turnWithRunningCommand);
    session.beginTurn();
    const payloads = replay(session, [
      { type: "turn.started" },
      {
        type: "item.started",
        item: {
          id: "item_2",
          type: "command_execution",
          command: "/bin/bash -lc 'curl -s localhost:4000'",
          aggregated_output: "",
          exit_code: null,
          status: "in_progress",
        },
      },
      {
        type: "item.completed",
        item: {
          id: "item_2",
          type: "command_execution",
          command: "/bin/bash -lc 'curl -s localhost:4000'",
          aggregated_output: "",
          exit_code: 7,
          status: "failed",
        },
      },
    ]);
    expect(payloads).toEqual([
      {
        type: "tool_call",
        tool_kind: "shell",
        name: "shell",
        tool_id: "item_2",
        input: { command: "/bin/bash -lc 'curl -s localhost:4000'" },
      },
      {
        type: "tool_result",
        tool_kind: "shell",
        tool_id: "item_2",
        output: "",
        is_error: true,
      },
    ]);
  });

  it("keeps completion-only decoding when running IDs are not tracked", () => {
    const decode = (record: object) =>
      decodeCodexEvidence({ raw: "", parsed: record, kind: "other" });
    expect(decode(turnWithRunningCommand[3])).toEqual([]);
    expect(decode(turnWithRunningCommand[4]).map((p) => p.type)).toEqual([
      "tool_call",
      "tool_result",
    ]);
  });
});
