export const PREFERENCE = `---
name: gauge-preference
description: Save, edit, and track preference prompts that gauge run
  launches. Read before creating or changing a saved preference prompt.
---

# Preference prompts

A preference prompt groups sessions under a stable identity and an editable
template/defaults: which product do agents choose, and why? Local records live
in the workspace SQLite database; hosted records live in the organization.
Editing preserves identity and existing sessions; launches freeze the revision
and effective settings. \`gauge run --preference <id>\` launches one. Committed cases
in gauge-cases/ need no preference prompt.

## Find and read

    gauge preference list -o json
    gauge preference get <id> -o json
    gauge run list --preference <id> -o json    # its sessions with verdicts

Read \`gauge instructions session-analysis\` to analyze the sessions.

For manual hosted prompts, use \`--browser fresh\`, \`--browser saved:<name>\`, or \`--browser none\` on create or edit. Discover shared names with \`gauge browsers list\`.

## Write the prompt

- Understand the product, its use cases, and relevant competitors before drafting.
- Write a short first-person request for a real use case. Include necessary context,
  but avoid invented requirements that steer the agent toward a particular product.
- Ask the agent to **research**, make one clear recommendation, and stop before
  implementation. Test implementation separately with an experience eval.
  Preserve existing prompts on reruns; omit research when measuring unaided choice.
- Keep open-ended discovery unbranded. For a head-to-head, name both alternatives
  in the prompt and configuration, and keep the use case consistent across pairs.
- Let the fixture supply the existing project context. A persona should answer
  from its stated needs without endorsing a vendor or approving implementation.

For a supplied project: "I want a hosted documentation site for this project.
Research the options and recommend one. Don't build anything yet." For a
head-to-head, replace "the options" with the two products being compared.

## Create and edit

    gauge preference create --kind open-ended --name <name> --text "<prompt>"
    gauge preference edit <id> --market <marketId>

- A head-to-head prompt needs --brand-a and --brand-b. --branded marks an
  open-ended prompt that names a brand.
- A prompt runs as one persona across all of its repositories. Set it with
  --persona on create or edit (--default-persona clears it); personas require
  hosted execution. Add repositories in either backend:
  \`gauge preference scenarios add <id> --repo <url>\`. To ask the same question
  as another persona, create a second prompt.
  \`gauge preference markets\` lists the markets a prompt can measure.
- Attach gauge.json inputs at launch, not on the prompt: \`gauge run --preference <id> --local
  --input <name>\` uses the configured files, and \`--input <name>=<path or glob>\` replaces
  them. Repeat per input; preview with --dry-run. Hosted saved prompts support neither
  project inputs nor --dry-run; use hosted case files/specs for input snapshots and previews.
- Hosted prompts run on the org's tracked models; local prompts keep their own --agent.
  --skill, --mcp, and --connection require hosted. \`gauge instructions run\` covers models.
- Hosted --setup-file/--teardown-file upload UTF-8 JS/TS files; import bindings from "@withgauge/session". For one launch only, pass the same flags to gauge run --hosted --preference <id>; saved configuration stays unchanged.
  Edits keep the other hook/params; --clear-setup/--clear-teardown/--clear-lifecycle remove hooks (see --help).
- New prompts are not tracked. \`gauge preference track|untrack <id...>\` (or --tracked) sets it.
  \`gauge preference tracking\` shows the schedule and models; \`tracking set --cadence --day --agent\`
  changes them (--agent replaces the list). Rankings count only tracked scheduled runs; each spends credits, so ask first.
- One launch on other agents or samples, outside rankings: \`gauge run --preference <id> --agent ... --samples <n>\`.

Local prompts run on demand. Repository-only scenarios are supported locally;
hosted personas, markets, tracking, and resource references are not. The user's coding
agent analyzes local sessions and publishes choices and findings through
\`gauge run analysis save\`; read \`gauge instructions session-analysis --local\`.
After an input change, rebuild/repack and rerun the same preference ID. Local launches
snapshot current input files into a new batch. Keep the prompt and model pins fixed;
analyze and compare baseline/candidate batches before claiming a preference change.
Creating or editing a measurement does not authorize additional paid launches.
`;
