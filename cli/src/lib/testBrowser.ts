import type { Command } from "commander";
import type { evals } from "@withgauge/api-schemas";
import { isLocal } from "./localMeasurements";
import { CliError } from "./client";
export function browserFromFlag(
	cmd: Command,
	value: string,
): evals.TestBrowser | null {
	if (isLocal(cmd))
		throw new CliError(
			"usage",
			"Test browsers require hosted evals. Pass --hosted.",
		);
	if (value === "none") return null;
	if (value === "fresh") return { kind: "fresh" };
	if (
		value.startsWith("saved:") &&
		/^[a-z][a-z0-9-]{0,47}$/.test(value.slice(6))
	)
		return { kind: "saved", name: value.slice(6) };
	throw new CliError(
		"usage",
		"Use --browser fresh, saved:<name>, or none. Use gauge browsers list to find saved names.",
	);
}
