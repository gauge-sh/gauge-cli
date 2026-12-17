import type { AgentEvent, EvidencePayload as NormalizedPayload } from "./types.js";


function get(obj: unknown, key: string): unknown {
  if (typeof obj === "object" && obj !== null && key in obj) {
    return (obj as Record<string, unknown>)[key];
  }
  return undefined;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function asNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

export function classifyCodexEvent(parsed: unknown): AgentEvent["kind"] {
  switch (get(parsed, "type")) {
    case "thread.started":
      return "system";
    case "turn.completed":
    case "turn.failed":
      return "result";
    case "item.started":
    case "item.completed": {
      const itemType = get(get(parsed, "item"), "type");
      if (itemType === "agent_message") return "assistant";
      if (itemType === "reasoning") return "reasoning";
      if (
        itemType === "command_execution" ||
        itemType === "file_change" ||
        itemType === "mcp_tool_call" ||
        itemType === "web_search"
      ) {
        return "tool_call";
      }
      return "other";
    }
    default:
      return "other";
  }
}

function itemToolKind(itemType: string): "shell" | "file_edit" | "mcp" | "web" {
  switch (itemType) {
    case "file_change":
      return "file_edit";
    case "mcp_tool_call":
      return "mcp";
    case "web_search":
      return "web";
    default:
      return "shell";
  }
}

/**
 * Decode one `codex exec --json` event.
 *
 * A `command_execution` item gets `item.started` when the process launches and
 * `item.completed` only when it exits. A command still running when the turn
 * ends never completes, so the call is recorded from `item.started` whenever
 * the caller tracks running tool IDs. The ID is added to
 * `observedRunningToolIds`, and the later completion then yields only the
 * result. Without that set, calls are recorded on completion alone.
 */
export function normalizeCodexEvent(
  ev: AgentEvent,
  observedRunningToolIds?: Set<string>,
): NormalizedPayload[] {
  const parsed = ev.parsed;
  if (!isRecord(parsed)) return [];

  if (parsed.type === "error") {
    const message = asString(parsed.message);
    return message
      ? [{ type: "harness_action", action: "agent_transport_error", message }]
      : [];
  }

  if (parsed.type === "turn.completed") {
    const usage = isRecord(parsed.usage) ? parsed.usage : undefined;
    if (!usage) return [];
    const out: NormalizedPayload = { type: "usage" };
    let hasAny = false;
    const input = asNumber(usage.input_tokens);
    const output = asNumber(usage.output_tokens);
    const cacheRead = asNumber(usage.cached_input_tokens);
    if (input !== undefined) {
      out.input_tokens = input;
      hasAny = true;
    }
    if (output !== undefined) {
      out.output_tokens = output;
      hasAny = true;
    }
    if (cacheRead !== undefined) {
      out.cache_read_input_tokens = cacheRead;
      hasAny = true;
    }
    return hasAny ? [out] : [];
  }

  if (parsed.type === "item.started") {
    const item = parsed.item;
    if (!observedRunningToolIds || !isRecord(item)) return [];
    if (item.type !== "command_execution") return [];
    const itemId = asString(item.id);
    if (!itemId) return [];
    // Exec item IDs restart every turn, so an ID seen in an earlier turn is not
    // a duplicate: each item is started exactly once.
    observedRunningToolIds.add(itemId);
    return [
      {
        type: "tool_call",
        tool_kind: "shell",
        name: "shell",
        tool_id: itemId,
        input: { command: asString(item.command) },
      },
    ];
  }

  if (parsed.type !== "item.completed") return [];
  const item = parsed.item;
  if (!isRecord(item)) return [];
  const itemType = asString(item.type);
  const itemId = asString(item.id);

  switch (itemType) {
    case "agent_message": {
      const text = asString(item.text);
      if (!text) return [];
      const out: NormalizedPayload[] = [{ type: "agent_message", text }];
      return out;
    }
    case "reasoning": {
      const text = asString(item.text);
      return text ? [{ type: "reasoning", text }] : [];
    }
    case "command_execution": {
      const command = asString(item.command);
      const exitCode = asNumber(item.exit_code);
      const out: NormalizedPayload[] = observedRunningToolIds?.has(itemId)
        ? []
        : [
            {
              type: "tool_call",
              tool_kind: "shell",
              name: "shell",
              tool_id: itemId,
              input: { command },
            },
          ];
      out.push({
        type: "tool_result",
        tool_kind: "shell",
        tool_id: itemId,
        output: item.aggregated_output,
        is_error: exitCode !== undefined && exitCode !== 0,
      });
      return out;
    }
    case "web_search": {
      const out: NormalizedPayload[] = [
        {
          type: "tool_call",
          tool_kind: itemToolKind(itemType),
          name: itemType,
          tool_id: itemId,
          input: item,
        },
      ];
      return out;
    }
    case "file_change":
    case "mcp_tool_call":
      return [
        {
          type: "tool_call",
          tool_kind: itemToolKind(itemType),
          name: itemType,
          tool_id: itemId,
          input: item,
        },
      ];
    default:
      return [];
  }
}
