export const PLAYBOOK = `---
name: gauge-playbook
description: Evidence-backed fixes for docs, marketing pages, pricing,
  onboarding, and CLIs/MCP servers that improve how coding agents discover
  and use your product.
---

# Gauge playbook

Evidence-backed fixes for making your product easy for coding agents to discover, choose, and integrate. Ground every change in observed session evidence first, then verify before shipping.

## Find and verify with Gauge

- **Recurring friction & objections:** \`gauge issues list -o json\` (hosted) or \`gauge run insight <run-id> -o json\`.
- **Fetched pages & response issues (403/404/truncation):** \`gauge run web <run-id>\` plus \`gauge run trace <run-id> --seq <n>\` (hosted), or inspect \`session/events.ndjson\` locally.
- **Interactive CLI hangs & shell errors:** \`gauge run commands <run-id>\` (hosted) or \`gauge run get <run-id> --logs\`.
- **Test page edits fast (hosted):** \`gauge run fork <run-id> --page <url> --edits <file>\`; across multiple sessions, use \`gauge optimizations create --issue <id>\`.
- **Confirm the gain:** compare before/after pass rate, criteria, turns, and cost with \`gauge run compare\`.

## Core principles

- **Answer early:** agents are stingy with turns (often reading only a couple of pages) and frequently stop without following secondary links. Put decisive facts on the page they already fetch.
- **Served HTML only:** agents do not execute client-side JS, inspect images, or hover JS tooltips. If text is not in served HTML or markdown, it does not exist.
- **Repeat yourself (anti-DRY):** sub-agents often summarize a single page without main-agent context, so homepage, \`/pricing\`, docs home, and quickstart must each stand alone.
- **Let fetch data set priorities:** across marketing reads, the homepage and \`/pricing\` take the vast majority of traffic, far ahead of feature pages and blog posts. Across docs, feature guides, quickstarts, docs homepages, SDKs/CLIs, pricing, and \`llms.txt\` sit at the top while tutorials and changelogs are rarely fetched.
- **Cut setup friction & verify:** every signup wall, API-key stop, or interactive prompt stalls agents; measure gains by fewer turns/tokens at steady or higher pass rate.

## Pages & traffic

- **Fix your top 5 fetched pages first:** inspect fetched URLs with \`gauge run web <run-id>\` and sharpen homepage, \`/pricing\`, docs home, quickstart, and \`llms.txt\` before writing new pages.
- **Allowlist coding agents in your firewall:** bot protection and JS challenges return 403s to Claude Code and curl-based agents; add a WAF/CDN allowlist for coding-agent user agents and check \`robots.txt\`.
- **Redirect guessed URLs:** agents guess paths like \`/docs/quickstart\` or \`/pricing.md\` without checking your sitemap; 301-redirect top 404s monthly and list closest real pages on your 404 page.
- **Account for the no-fetch baseline:** in many sessions, agents pick from training data, public repos, and search snippets without fetching your site. Don't block AI training crawlers unless content is your product; put clear product context in public SDKs, docstrings, and GitHub READMEs.

## Docs & formats

- **Serve \`.md\` versions of key pages:** a substantial share of agent docs fetches request a \`.md\` URL directly. Serve clean markdown at \`.md\` routes, on \`Accept: text/markdown\`, and via \`rel="alternate"\` — \`agent-readable\` (\`npm install -D agent-readable\`, https://github.com/gauge-sh/agent-readable) handles \`.md\` routes, content negotiation, coding-agent User-Agent routing, and \`/llms.txt\`.
- **Put real context at the top of \`llms.txt\`:** \`llms.txt\` makes up a small but meaningful share of docs fetches — often more than API references. Open with what you do, pricing/free tier, when to pick you, and how to fetch \`.md\` pages before listing links with one-line notes.
- **Keep key pages under 50 KB:** most coding-agent fetch tools clip responses around 50 KB. Strip nav boilerplate, trim giant JSON examples to one item, split multi-language samples, or serve markdown.
- **Repeat key facts on top pages:** repeat what you do, pricing, and setup path on homepage, \`/pricing\`, docs home, and quickstart so each page makes sense quoted alone.
- **Put a working code example on your quickstart:** replace empty "Welcome to the docs" pages with one short, tested example per main task (plus short sample output) on quickstarts and feature pages.

## Pricing, positioning & onboarding

- **Put every feature in a homepage FAQ:** agents rarely click past your homepage and assume unlisted features are missing. Add a server-rendered FAQ naming every feature and integration in one sentence with a link.
- **Win comparisons on homepage and \`/pricing\`:** use real HTML tables with plain-text prices, limits, free-tier terms, and usage fees, render tooltips in served HTML, and include factual one-line comparisons against top rivals in the FAQ.
- **Don't block agents on a card or API key:** state free-tier and no-credit-card terms plainly on top pages, and offer a local CLI mode, rate-limited keyless sandbox, or copyable \`setup.md\` prompt.

## Tooling & measurement

- **Ship an MCP server and a non-interactive CLI:** agents see MCP tools automatically while CLIs install mid-session without restarting. Add non-interactive flags for every prompt, agent usage notes in \`--help\` and an \`instructions\` subcommand, and point to the CLI in quickstarts and \`llms.txt\`.
- **Test personas and setups:** run key evals across cost-sensitive vs. ready-to-integrate personas, and compare a bare baseline against runs with your skill, MCP server, and credentials installed.
- **Fewer fetches is a good sign:** if docs fetches per session drop while pass rate holds or rises, your docs are working; judge changes by turns, tokens, and pass rate together.
`;
