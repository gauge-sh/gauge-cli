import type { Command } from "commander";
import { createClient } from "../lib/client";
import { hostedOnly, resolveOrg, resolveOutput } from "../lib/context";
import { printJson } from "../lib/output";

type Resource = {
	id?: string;
	name: string;
	site?: string;
	createdAt?: string;
	connectedBy?: string;
	status?: string;
};
async function path(cmd: Command) {
	return `/api/v1/orgs/${encodeURIComponent(await resolveOrg(cmd))}/test-browsers`;
}
export function register(program: Command): void {
	const group = hostedOnly(program.command("browsers")).description(
		"Manage your organization's test browsers",
	);
	group
		.command("list")
		.description("List shared browsers and your pending sign-in")
		.action(async (_opts, cmd) => {
			const result = await createClient().get<{
				available: boolean;
				items: Resource[];
				pending?: Resource;
				preparationUrl: string | null;
			}>(await path(cmd));
			if (resolveOutput(cmd) === "json") return printJson(result);
			if (!result.available)
				console.log("Test browsers are disabled. You can still clean up your own browsers.");
			if (!result.items.length) console.log("No saved browsers.");
			for (const item of result.items)
				console.log(
					[
						item.name,
						item.site,
						item.id,
						item.connectedBy,
						item.createdAt,
						item.status,
					]
						.filter(Boolean)
						.join("\t"),
				);
			if (result.pending)
				console.log(
					"Pending sign-in:",
					result.pending.name,
					result.pending.id,
					result.pending.status,
				);
			if (result.preparationUrl)
				console.log("Open in Gauge:", result.preparationUrl);
		});
	group
		.command("prepare <name>")
		.requiredOption("--site <https-url>", "Starting sign-in page")
		.description("Open a private sign-in window for a new shared browser")
		.action(async (name, opts, cmd) => {
			const result = await createClient().post<{
				id: string;
				preparationUrl: string;
			}>(await path(cmd), { action: "prepare", name, site: opts.site });
			if (resolveOutput(cmd) === "json") return printJson(result);
			console.log("Open Gauge and resume sign-in:", result.preparationUrl);
			console.log(
				"After signing in, save in Gauge or run: gauge browsers save",
				result.id,
			);
		});
	for (const [action, help] of [
		["save", "Save your pending sign-in for the organization"],
		["discard", "Discard your pending sign-in"],
		["remove", "Remove a saved browser from the organization"],
	] as const) {
		group
			.command(action + " <id>")
			.description(help)
			.action(async (id, _opts, cmd) => {
				const result = await createClient().post(await path(cmd), {
					action,
					id,
				});
				if (resolveOutput(cmd) === "json") return printJson(result);
				console.log(
					{
						save: "Browser saved.",
						discard: "Preparation discarded.",
						remove: "Browser removed.",
					}[action],
				);
			});
	}
}
