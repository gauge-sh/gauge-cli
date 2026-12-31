# Changelog

## Unreleased

## 0.41.0 — 2026-12-31

### Added

- `gauge query --dataset website_agent` reports on questions sent to your
  website agent: queries, unanswered questions, errors, and latency, grouped by
  question, site, response type, and more.
- `gauge query --dataset agent_traffic` reports on requests from AI agents and
  crawlers to your sites, grouped by page, agent, provider, status code, and
  more. Both datasets work without `--hosted`.

## 0.40.0 — 2026-12-23

### Added

- `gauge ask --mode list` returns the top matching passages with their sources
  and no written answer. Use it to read the source text yourself. The default,
  `--mode summarize`, returns a written answer. With `-o json`, list mode
  returns `answer: null`, `sources`, and `passages`.

### Changed

- `gauge ask` prints the closest passages with their sources when no written
  answer is available. Before, it failed. In this case, `-o json` returns
  `answer: null` and adds `passages`, each with `title`, `url`, and `text`.
- `gauge ask` reports a question that matches nothing as `not_found` instead of
  a network error.

## 0.39.0 — 2026-12-21

### Added

- `--script-connection <id>` attaches a connection that only setup and
  teardown scripts receive, such as an admin key for cleaning up a test
  account. The coding agent is not given it. Don't save it to a file during
  setup, or the agent could use it. Inside scripts it replaces a session
  connection that uses the same environment variable.
  `--clear-script-connections` removes them. The flags work on `eval` and
  `preference` create and edit, and on hosted `gauge run` launches.

## 0.38.0 — 2026-12-16

### Added

- `gauge survey` prints Gauge's survey as instructions for your coding agent,
  and `gauge survey submit --file answers.json` sends the answers. When you're
  signed in, the response is tied to you and your organization, so the agent
  doesn't ask who you are. The questions come from the server, so they're
  always current.
- `gauge ask "<question>"` answers a question about Gauge, with sources from
  the docs and website. It needs no Gauge account. `-o json` returns `answer`
  and `sources`. Errors, `gauge instructions`, and `gauge --help` point to it.

## 0.37.0 — 2026-12-08

### Added

- `gauge instructions playbook` lists evidence-backed fixes for docs,
  marketing pages, pricing, onboarding, and CLIs that help coding agents
  discover and use your product. Other instruction topics link to it.
- `gauge changelog` shows the changelog entries for CLI versions newer than
  the installed one. `--all` shows every release, and `-o json` includes the
  installed and latest versions. `gauge --help` and `gauge feedback --help`
  tell you to run it before you report a problem.

### Changed

- `gauge run fork --before` prints a note when the fork starts at an earlier
  step. A fork starts at a whole model response, so a step inside a response
  moves the fork to the first step of that response. The note also gives the
  number of web searches replayed from the recording, when it is known.

## 0.36.0 — 2026-11-30

### Added

- Manage shared test browsers with `gauge browsers list|prepare|save|discard|remove`.
  Open the sign-in link from `prepare`, then save the browser for your organization.
  Hosted evaluations and preference prompts accept `--browser fresh`,
  `--browser saved:<name>`, or `--browser none`.

- `gauge run insight <id>` prints the session outline for a hosted run: the
  parts of the session in order, each with its seq range. `--json` includes it
  as `analysis.outline`. A run without an outline prints as before.
- Gauge API requests made inside a coding agent send an `X-Gauge-Agent`
  header with a fixed agent name, such as `claude-code` or `codex`, so the
  Gauge API can report agent-driven usage. No environment values are sent, and
  the header is omitted when no agent is detected.
- Coding-agent detection now recognizes Antigravity (`agy`) and Pi. When run
  by one of them, `gauge install-skill` installs for that agent without
  prompts, and `gauge init` prints its agent-oriented output.
- `gauge api-keys list`, `gauge api-keys create`, and `gauge api-keys revoke`
  manage organization API keys (`gauge_sk_…`) for scripts, CI, and
  connections without the web app. `create <name>` takes
  `--access read|write` and `--expires-in 30d|90d|365d|never`, uses `--org` or
  your selected organization, and prints the key once. `revoke` confirms on a
  terminal and otherwise requires `--yes`. Managing keys requires signing in
  with `gauge auth login`; API keys cannot manage keys.

### Changed

- `gauge auth tokens create` now points to `gauge api-keys create` when you
  are signed in, and refuses when the current credential is an API key.
  `gauge auth tokens list` and `revoke` still manage older Agents tokens.

### Removed

- Cline is no longer detected. Under Cline, pass `--agent cline` to
  `gauge install-skill`; without it the installer prompts, or fails if it
  cannot prompt.

## 0.35.0 — 2026-11-20

### Added

- `gauge run archive <ids...>` archives finished runs, and
  `gauge run unarchive <ids...>` restores them. Archived runs are hidden from
  run lists and excluded from analytics. Archiving more than one run asks for
  confirmation; pass `--yes` to skip it.
- `gauge run list --include-archived` includes archived runs and marks them
  `(archived)`. `gauge run get` shows when a run was archived.

### Changed

- `gauge connections add <name> --host <host>` names a connection by the
  exact hosts its key may be sent to. Repeat `--host` for a key that more
  than one host accepts. `--env <VAR>` sets the environment variable agents
  see. Otherwise one is derived from the host, and `add` prints the hosts and
  the variable before it asks for the key. The hosts given are the hosts
  stored. When they are exactly a built-in vendor's hosts (GitHub's
  `api.github.com` and `github.com`), that vendor backs the connection and
  the preview says so. `--username` now works with `--host`
  (HTTP Basic), with the password variable shown in the preview.
- On a terminal, `add` and `rotate` read the key or password at a hidden
  prompt that finishes on Enter. Nothing typed or pasted is echoed. Piped
  stdin and `GAUGE_CONNECTION_SECRET` work as before. With no terminal and
  nothing on stdin, the command stops with an error that says how to supply
  the value, and saves nothing.
- `gauge connections list` shows each connection's name, hosts, environment
  variable, kind, and the last four characters of its key. JSON output is
  unchanged.

### Deprecated

- `gauge connections add --profile <slug>` and `--handle <name>` still work
  for this release but are hidden from help. Pass the vendor's host with
  `--host` and the name as an argument instead.

## 0.34.0 — 2026-11-19

### Added

- `gauge connections add`, `gauge connections rotate`, and
  `gauge connections delete` manage stored credentials without the web app.
  `add` takes a built-in `--profile` or a custom `--host` with
  `--auth bearer|header|query`; `rotate` and `delete` take a connection name
  or id. Values are read only from stdin or `GAUGE_CONNECTION_SECRET`, and HTTP
  Basic connections take `--username` with the password read the same way.
  `delete` confirms on a terminal and otherwise requires `--yes`.
- `gauge connections reauthorize <handle-or-id>` renews an OAuth connection
  in place with a fresh browser consent. The connection keeps its id and
  handle, so MCP versions and evals bound to it keep working. Supports
  `--no-browser`, `--timeout`, `--url`, `--client-id`, and
  `--client-secret-env`; rerunning it resumes a completed sign-in without new
  consent.

### Changed

- When an MCP server answers `gauge mcp add --oauth` with a key and no refresh
  token, the command prints a note on stderr with the key's expiry (or says
  the server gave none), so you learn at connect time that the key must be
  renewed. `gauge connections reauthorize` renews it in place. JSON output on
  stdout is unchanged.

## 0.33.0 — 2026-11-18

### Added

- Hosted evals are grouped by agent journey: one goal that a coding agent has
  with your product. `gauge eval journey list|get|create|edit|rm` manages
  journeys. `gauge eval create --journey <journey>` places an eval,
  `gauge eval edit --journey <journey>` moves it, and `--clear-journey`
  unplaces it. `gauge eval list --journey <journey>` lists a journey's evals
  (`none` lists unplaced evals). A journey is addressed by name or id; names
  ignore case and punctuation, so `product-workflows` works.
- `gauge eval list` and `gauge eval get` show each eval's journey, and
  `gauge instructions eval` explains how to choose one.

## 0.32.0 — 2026-11-17

### Changed

- A preference prompt runs as one persona across all of its repositories.
  `gauge preference create --persona` and `gauge preference edit --persona`
  set it on the prompt; `edit --default-persona` clears it. Scenarios are
  repositories only: `gauge preference scenarios add` no longer takes
  `--persona`, and `preference get` shows the persona once.

## 0.31.0 — 2026-11-13

### Added

- A case's `config.persona` describes its simulated user inline with a
  `name` and a `description` of who the user is, what they want, and when
  they consider the work done. It works in self-contained experiments, run
  definitions, and case frontmatter. A case sets `persona` or `profileId`,
  not both. Local execution rejects `persona`.

- `gauge preference create` and `edit` take `--tracked` / `--no-tracked`.
  Tracked prompts run on the org's preference schedule; rankings count only
  those runs. New prompts are not tracked unless you pass `--tracked`.
- `gauge preference tracking` shows the org's preference schedule, its tracked
  models, and how many prompts are tracked. `gauge preference tracking set`
  takes `--cadence daily|weekly`, `--day <weekday>`, and repeatable
  `--agent <agent[:models]>` (replaces the list; `--no-agents` stops scheduled
  runs).
- `gauge preference track <id...>` and `untrack <id...>` change tracking for
  many prompts at once. `gauge preference list` takes `--tracked` and
  `--untracked`. `gauge org get` shows the schedule.

### Changed

- Preference prompts no longer take `--cadence`. A cadence other than `none`
  fails with a pointer to `gauge preference track` and
  `gauge preference tracking set`. `gauge preference get` shows `tracked` in
  place of a cadence. Evals keep `--cadence`.
- Hosted preference prompts no longer take `--agent`; they run on the org's
  tracked models, and `gauge preference get` labels them that way. Local
  prompts keep their own `--agent` roster. `gauge run --preference <id>
  --agent ...` still picks models for one launch.

## 0.30.0 — 2026-11-12

### Added

- `gauge run --hosted --apply experiment.json` launches a self-contained
  product experiment: one JSON file that supplies the product repository and
  revision, input declarations, and cases, with no checkout or `gauge.json`.
  Gauge resolves the product through the organization's GitHub App
  connection. Start from `gauge run --example --format experiment`, see all
  fields with `--schema --format experiment`, and save the `experiment` field
  of a `--dry-run -o json` preview to launch with the resolved commit pinned.
- CLI rules accept literal-prefix selectors such as
  `{"kind":"prefix","argv":["token","create"]}`. They match leading arguments
  without parsing trailing options, for hosted launches and optimization
  edits.

## 0.29.0 — 2026-11-09

### Added

- `gauge run fork <run-id> --before <seq>` starts a new run that repeats a
  recorded hosted run's steps before that seq, then continues live. Add
  `--message <text>` at a persona message to send a different message, or
  mock one page the run read with `--page <url> --edits <file>` (or
  `--from <file>` for the whole page). `gauge run page <run-id> <url>` prints
  a page as the run read it. `gauge run get` shows whether a run is recorded
  and where a fork came from.
- `gauge optimizations launch --fork-before <sourceRunId>:<seq>` forks a
  recorded source run at its last tool call before that seq. Launches fork
  recorded source runs by default and print each fork point;
  `gauge optimizations get` marks which source runs are recorded.
- `gauge run insight` suggests a fork when a recorded run has findings, and
  the run and session-analysis guidance offers forks as a quick test of one
  change.

## 0.28.0 — 2026-11-04

### Added

- `gauge run --hosted --cli-rules rules.json` stubs or redirects CLI commands
  for one prompt, saved eval/preference, or case launch without changing saved
  settings or the fixture repository. Prompt/case previews report the rules'
  count and digest. See `gauge instructions cli-rules --hosted` for an example
  and guidance on testing command use and discovery.

## 0.27.0 — 2026-11-02

### Added

- Hosted runs accept JavaScript or TypeScript setup and teardown uploads with
  `--setup-file` and `--teardown-file`, including one-off prompts and saved
  eval/preference launches. Launch overrides inherit omitted settings and leave
  saved definitions unchanged; timeout, parameter, and clear flags configure
  individual phases. Eval/preference create and edit commands can save hooks
  for future runs. Prompt previews validate scripts without executing them;
  `gauge instructions lifecycle` documents the script APIs and workflow.
- `gauge issues fix <id>` marks an issue fixed (it reopens when a later run
  shows it again), `gauge issues mute <id>` mutes it for good, and
  `gauge issues reopen <id>` moves it back to open. `gauge issues recheck <id>`
  (alias `verify`) previews the past runs that showed an issue, the latest per
  prompt, agent, and model; with `--confirm` it reruns them (the top 3 by
  default, `--run` for others, at most 10); `gauge issues get` shows which
  reruns still show the issue. `gauge issues list` shows open issues and takes
  `--status open|fixed|muted|all`; `list` and `get` show each issue's status.
- `gauge watch` prints a URL for a live, read-only view of past runs and running
  sessions. Locally it starts a background server on 127.0.0.1 (from port 4040,
  next free port), reuses it on later calls, and stops it after 30 idle minutes
  or with `gauge watch stop`. Hosted, it prints the org's live-runs dashboard;
  `--org` overrides the active org.
- `gauge optimizations launch` restores each rerun from a checkpoint of an
  earlier rerun by default. `--restore-before <rerunId>:<seq>` restores from the
  deepest checkpoint at or before that seq, `--checkpoint <id>` from one
  checkpoint, and `--fresh [sourceRunId...]` starts from zero. The output names
  the checkpoint, rerun, and seq each rerun restored from.
- `gauge optimizations checkpoints <id>` lists checkpoints with their seq and
  whether their prefix saw a changed surface.
- `gauge run "<prompt>"` starts a one-off preference run without saving an eval.

### Changed

- Plain `gauge init` writes private `.gauge/` state. Use `--cases` to also
  create `gauge.json`, case files, and project agent instructions.
- Local status and the viewer ask the host controller for session status.
  Unreachable sessions report `unavailable` with their last known state;
  batch status retains recorded progress without inferring liveness from PIDs.
- Cleanup retries require a recorded terminal outcome. A controller lost before
  recording an outcome requires manual recovery of its runtime and evidence.

### Fixed

- Local Claude Code runs read the login from the keychain item Claude Code uses.
- The viewer no longer labels running sessions interrupted when a coding
  agent launches the viewer and runner in separate process namespaces. It
  continues checking unavailable sessions and displays later terminal results.

## 0.26.0 — 2026-10-28

### Added

- `gauge issues list` ranks every issue (the same finding across many
  sessions) by impact, with its type (friction or objection) and product;
  `--type` filters, and `gauge issues get <id>` lists an issue's findings and runs.
  `gauge run insight` shows each finding's id and issue. `gauge instructions
  issues` explains issues, also called findings, and how to choose one.
- `gauge run trace <id> --seq <n>` prints the trace around a seq,
  `gauge run web <id>` lists every URL the agent fetched, and
  `gauge run commands <id>` prints the shell output the agent saw.
- `optimizations file edit` changes part of a page with find/replace on its
  exact source; `file read --text` and `--query` show readable text or the
  source around a match. Page writes and edits print how much of the page was
  kept, and `launch` lists the changed files.
- `optimizations file write --cli` takes CLI rules as authored
  (`{schemaVersion: 3, target, rules, shippingIntent}`); Gauge seals them.
- `gauge optimizations sessions add <id> <runId...>` attaches sessions an
  optimization can rerun, up to 12 in all. A `--goal` optimization starts with
  none, so attach sessions before `launch`.

### Changed

- **Breaking:** `gauge optimizations` drives the new optimizations: open one on an
  issue, a finding, or a goal; edit pages, skills, and CLI rules with
  `file add`, `file read`, `file write`, and `file rm`; read `authoring`
  guidance; keep `notes`; `launch` reruns of the source sessions; `watch` them;
  and `finish` with the result. Rounds, trials,
  baselines, diagnoses, adoption, and handoff are removed. Earlier CLI versions
  get an update message from the optimizations API.

### Removed

- `gauge actions`. `gauge status` no longer lists open actions.

## 0.25.1 — 2026-10-27

### Added

- `gauge mcp add --oauth` authorizes an HTTP MCP server in your browser and
  saves its connection for hosted runs. Use `--connection <id>` to reuse a
  saved connection, or `--no-browser` to open the authorization URL yourself.

### Fixed

- Selecting an organization by public slug now checks access even when it is
  absent from `gauge orgs`. Lookup outside the list requires Chat to be enabled.

## 0.25.0 — 2026-10-26

### Added

- `gauge chat` commands to manage topics, prompts, tags, and brands, and read
  reports, answers, and citations. Sign in with `gauge auth login` or use an
  organization API key from Settings → API Keys.
- One login for Chat and Agents. The CLI keeps you signed in automatically.
- `web-fixture` inputs serve exact HTTPS pages, block missing pages under a
  scope, or route a site's origin to a preview, in both local and hosted runs.
  Declare one in `gauge.json`, select it with `config.inputs`, and override it
  with `--input name=path.json`. See [web fixture inputs](../docs/local-web-fixtures.md).
- Local runs that select a web fixture start a gateway container alongside the
  agent. The agent image needs no changes or proxy settings. `gauge local
  runtime inspect` and `pull` now cover the gateway image, and
  `--gateway-image` selects a custom build.

### Changed

- Choose an organization once for both Chat and Agents with `gauge orgs use`.
- **Upgrade:** Signing in updates your old saved default automatically if you
  have only one organization. Otherwise, choose from `gauge orgs` with
  `gauge orgs use <slug>`. Add `--project` to update an old project setting.
  Projects updated this way require CLI 0.25.0 or later.
- `gauge whoami` shows which account or API key you are using. `gauge auth
  status` checks your login or API key and its permissions.
- `gauge auth logout` signs out this CLI installation.
- Command telemetry requests send a `gauge-cli/<version>` User-Agent, matching
  Gauge API requests.
- Errors and help explain organization selection, sign-in recovery, permissions,
  and local runs in plain language, with commands to resolve the problem.

## 0.24.0 — 2026-10-21

### Added

- `gauge eval` and `gauge preference` list and get show who created each item
  (a "created by" column and `--json` field), and `list` accepts
  `--created-by <email|me>`. Shows `--` when no creator is available.
- `gauge usage` shows who started the session each ledger entry charges or
  refunds (a "started by" column and `--json` field).

### Changed

- Run skill sets no longer have a 32-skill limit.

### Fixed

- Antigravity runs no longer fail when the agent recovers from a transient API
  error. Only a run whose process exits with an error is marked as failed.
- `gauge run cancel --batch` no longer reports stopped runs as pending when a
  cancel races the batch's own shutdown.

## 0.23.0 — 2026-10-20

### Added

- Hosted Antigravity runs for enrolled organizations. Select
  `--agent antigravity:<model>` or use `ANTIGRAVITY` in case configuration;
  find available models with `gauge models list --hosted`.
- Input overrides accept globs, and files inputs accept single files.
- Previews list archived files and unused inputs, with flags to attach them.

### Changed

- **Breaking:** Saved evals and preference prompts no longer store project
  inputs. Attach inputs when launching locally with `--input <name>`;
  `create` and `edit` no longer accept `--input` or `--clear-inputs`.
  Previously saved inputs are not attached automatically.
- `--input <name>=<path>` replaces the configured files instead of applying
  the input's path filters within that directory. Overrides retain the input's
  type and settings and reject excluded directories such as `.gauge/`.

### Fixed

- Input directories skip symlinks and special files instead of failing.
- Workspaces inside Git-ignored directories load their own configuration
  and cases.
- Input errors distinguish excluded paths from globs with no matches.
- Failed local runs show the agent's last error and stderr log path. Runs
  stopped by an agent question explain why they ended.
- `gauge run` rejects repeated `--eval` or `--preference` flags.

## 0.22.0 — 2026-10-20

### Added

- Local Docker execution for eval and preference cases, using Skill, CLI,
  SDK, and files inputs. `--dry-run` checks readiness without starting sessions;
  `--verify` checks local inputs without a login.
- Local saved evals and preference prompts with durable IDs and revisions.
- Local session analysis with `gauge run analysis save`, findings through
  `run insight`, and analytics through `gauge query`.
- `gauge run repair --local` rebuilds session summaries while preserving
  measurements and analysis.
- Native ARM64 runtime support, including Apple Silicon, and custom local
  images through `gauge run --runtime-image`.
- Local credential profiles for native logins and API keys. Claude Code
  can reuse the host's existing login.
- `gauge local runtime inspect` checks readiness; `gauge local runtime pull`
  downloads the supported image.
- Background local batches with `--detach`, plus status, wait, cancellation,
  and cleanup commands. Ctrl+C cancels active sessions and preserves results.
- `gauge run compare` compares local or hosted runs by agent and model.
  Hosted comparisons include cost and duration; optimization trials can be
  selected with `trial=<id>`.
- Saved eval and preference launches accept `--agent` and `--samples`
  overrides without editing the saved configuration.
- Run details include eval revisions and optimization trial information.
  `gauge run status <request-id>` shows hosted request progress.
- JSON case specs through `gauge run --apply <file>` or `--apply -` for stdin.
  Cases support local and hosted execution; battery specs remain hosted-only.
- `gauge install-skill` installs the optional Gauge skill, with agent,
  project/global scope, and non-interactive options.
- Anonymous command usage telemetry. Opt out with `gauge telemetry disable`
  or `GAUGE_TELEMETRY_DISABLED=1`.

### Changed

- **Breaking:** `gauge run wait` exits 0 when a request settles, regardless
  of its verdict. Use `--check` in CI to fail unless the result is `PASSED`
  or `MEASURED`.
- **Breaking:** Run commands are grouped under `gauge run`; saved measurements
  use `gauge eval` and `gauge preference`. Use `run --eval <id>` or
  `run --preference <id>` to launch them, and `run get <id> --logs` for logs.
- Backend selection follows explicit `--local`/`--hosted` flags, workspace
  preference, user preference, then local. Shared `gauge.json` files no longer
  accept `mode`.
- `gauge init` works without Git or an account. Add `--cases` to scaffold
  shared cases in `gauge-cases/`.
- CLI case runs use current working-tree definitions and inputs, including
  uncommitted edits. GitHub checks continue using committed files.
- Local mode reports hosted-only features before attempting account setup.
  `gauge models list` shows locally supported agents.
- `gauge feedback` accepts anonymous reports without an account.
- `gauge auth login` selects the default organization when only one is available.
- Help and instructions explain setup, backend choices, and supported workflows.
  `gauge instructions <command>` falls back to command help when no topic exists.
- Errors include available hints and docs links; JSON errors go to stderr.
  Usage errors exit 2, and rate-limit errors report when to retry.
- Optimization commands use `edit` and `rm` in place of `update` and `delete`.

### Removed

- Legacy command groups `evals`, `runs`, `apply`, `batches`, and `run-requests`;
  use `eval`, `preference`, and `run`.
- `run fork-plan`, `optimizations invocation`, `repos add --ref`, and
  the `credentials`, `optimize`, and `run --stdin` aliases.
- `keys set --key`; supply keys through stdin or `GAUGE_PROVIDER_KEY`.
- `eval tag` and `preference tag`; use `edit --tag` or `--clear-tags`.
- `instructions --install` and `--dir`; use `install-skill`.
- `gauge canary` and `gauge catalog`.

## 0.21.0 — 2026-10-13

### Added

- `gauge feedback --message <text>` sends feedback to the Gauge team.

### Changed

- `gauge runs insight` shows products considered, chosen, and rejected.
- Criterion results distinguish failures from criteria that were not assessed.

### Removed

- `gauge runs fork`, `gauge runs fork-boundaries`, and the `--fork-run`
  and `--fork-boundary` options on optimization trials.
- `gauge preference synthesize`.

## 0.20.0 — 2026-10-09

### Changed

- Billing and organization details show invoice credit usage and limits,
  plus the payment type (`invoice` or `card`). Organization JSON adds
  `paymentType` and `creditLine`.

## 0.19.0 — 2026-10-09

### Added

- `gauge optimizations baselines` finds eligible baselines for an eval or
  preference prompt. `start --from-run <id>` reuses a baseline's agent and model.
- Docs page output reports content provenance and warns when using scraped content.

### Changed

- Optimization guidance covers baseline selection, reviewed rounds, and handoff.
- CLI change help documents the v3 rule format.

## 0.18.0 — 2026-10-09

### Added

- Repeatable `--input name=path` on eval plans and runs supplies local Skills,
  npm packages, files, and binaries without the GitHub App. Runs use current
  evaluation files, including uncommitted edits.
- v2.7.0 editor schemas allow input `source` to be omitted, defaulting to Git.

### Fixed

- Run hints include the selected organization.
- Verification accepts GitHub Actions' default PR merge checkout.

## 0.17.1 — 2026-10-08

### Removed

- Automatic global Skill installation during CLI installs and upgrades.
  Install the optional Gauge skill explicitly.

## 0.17.0 — 2026-10-07

### Added

- Committed Agent Preference cases with `open-ended` or `head-to-head` kinds,
  plus v2.6.0 editor schemas. Preference results are advisory, and request
  waits accept `MEASURED` as a successful result.
- Run details report who triggered a run and its net credits charged.
- Cursor pagination for eval and preference run lists.

### Changed

- Eval and preference run-list JSON uses `{ items, nextCursor? }` instead
  of a bare array.
- Preference help uses the term “open-ended.”

## 0.16.0 — 2026-10-07

### Added

- Per-case `config.checks.paths` filters for automatic GitHub PR checks,
  with v2.5.0 editor schemas. Explicit CLI launches and GitHub reruns ignore
  these filters. Upgrade from 0.15.0 before using the new field.

## 0.15.0 — 2026-10-07

### Added

- `gauge evals verify` checks configuration, cases, inputs, and recognizable
  GitHub Actions workflows without starting sessions. Definite problems exit 1.
- Native binary inputs for unpacked Linux x86-64 executables.
- Website inputs route canonical origins to public previews from GitHub
  Deployments or configured PR comments.
- Changed-file filters for GitHub PR checks; repositories without cases are skipped.
- Run details list Skills supplied by PR inputs.
- Optimization handoff instructions and clearer failed-session reporting.

### Changed

- **Breaking:** v2 `gauge.json` inputs use `type`, `source`, and `path`/`paths`
  to consume committed files or existing Actions artifacts. Migrate older
  root `github` and input `use` fields; product build and prepare/install
  scripts are no longer supported.
- Cases default to `gauge-evals/**/*.md`; `--files` accepts paths and globs.
  Plans and runs use committed HEAD; verification checks working files.
- npm inputs can install globally or in the consumer workspace. Skills can
  use committed directories or ZIP/tar.gz artifacts.
- Versioned editor schemas are available for configuration and case frontmatter.

### Removed

- `gauge optimizations estimate` and the `--effort`, `--samples`, `--rounds`,
  `--trials-per-round`, `--credit-cap`, and `--target-score` options.
  Optimizations run one round at a time without a round limit or budget.

## 0.14.0 — 2026-09-30

### Added

- `gauge update` installs the latest CLI globally through npm.
- Automatic global Gauge Skill installation during npm installs and upgrades;
  CI and `GAUGE_SKIP_SKILL_INSTALL=1` skip installation.
- Eval authoring guidance through `gauge instructions evals`.

### Changed

- `gauge instructions` shows an overview and points to full topic guidance.
- `gauge instructions optimization` loads the full optimization guide;
  `optimizations` remains an alias.
- Connection lists show both placeholder names for Basic authentication
  without exposing credentials.

## 0.13.0 — 2026-09-29

### Removed

- `gauge experiments` and `gauge optimizations resume`. Use `gauge optimizations`;
  resume legacy paused optimizations in the web app, or cancel them.

## 0.12.1 — 2026-09-29

### Added

- `gauge optimizations authoring <id>` lists editable surfaces and baseline
  commands; `invocation` shows an individual baseline invocation.
- `gauge optimizations cli-change` builds a CLI intervention from a JSON file.
- `gauge optimizations round preview` validates a round and shows its diff;
  `round save` saves drafts without launching sessions.
- `gauge optimizations trials remove` removes a pending draft trial.

## 0.12.0 — 2026-09-29

### Added

- `gauge evals plan` and `run --files` preview and launch committed Markdown
  cases without creating saved evals or changing schedules.
- `gauge run-requests wait <id>` waits for execution and judging, with JSON output.
- Optional root `gauge.json` configures the organization, product bundle,
  build steps, and GitHub PR cases.

## 0.11.2 — 2026-09-25

### Added

- `gauge runs regrade <id>` judges a finished session against the eval's
  current criteria without running another coding session.

### Changed

- Clearer help for evals, experiments, MCP, Skills, and optimizations.

### Removed

- Skill addition/removal options on optimization trials. Trials edit a Skill
  the baseline already loaded.

## 0.11.0 — 2026-09-21

### Added

- `gauge instructions [topic]` prints the agent guidance bundled with the CLI;
  `--list` names topics and `--install` writes a Skill file.
- Optimization workspace commands for creating drafts, launching rounds,
  continuing work, viewing activity, chatting, and deleting workspaces.
- Trial templates, edited Skill uploads, and idempotency keys to prevent
  duplicate trial creation on retries.
- Optimization details report the next action needed.
- `gauge connections list` shows available credential references without
  exposing secret values.

### Fixed

- Starting an optimization launches its baseline; candidates require an
  explicit launch. Credits are charged per session; `--credit-cap` records
  an estimate rather than enforcing a spending limit.
- Adoption and continuation accept trial keys as well as IDs.
- `watch` exits 4 when user input is needed; `--follow` keeps watching.
- Optimization lists include drafts by default; `--no-drafts` excludes them.
- Adoption asks for confirmation; `--yes` skips the prompt.

### Removed

- `gauge optimizations pause`; use `cancel` or `complete`. Legacy paused
  work remains recoverable through `resume` or `cancel`.
- `gauge optimizations propose`; author changes with `trials add` or use
  the optimization chat.

## 0.10.0 — 2026-09-11

### Added

- `gauge optimizations` manages trials that improve docs and Skills against
  eval or preference results, including baseline diagnosis, launch, monitoring,
  and adoption. Requires the organization's Optimizations feature.

### Changed

- `gauge experiments` becomes read-only for organizations using Optimizations.

## 0.9.0 — 2026-09-09

### Changed

- **Breaking:** Eval and preference configurations replace shared presets and
  cycles. Upgrade before using renamed commands.
- Eval creation and editing accept repository, persona, agent, resource,
  cadence, and sample settings directly. Omitted edit flags retain their values.
- Preference prompts have names and shared run settings; scenarios select
  repositories and personas.
- Run commands launch saved settings without changing schedules. Use
  repeatable `--scenario <id>` to select preference scenarios.
- `--agent` is optional when editing run settings; organization defaults apply.

### Added

- `gauge preference scenarios list|add|rm` manages scenario repositories and personas.

### Removed

- `gauge presets`, `gauge cycles`, and eval/preference preset attachment commands.
- `--preset` and `--one-off` on run commands.
- Eval and preference `pause`/`resume`, and `create --disabled`;
  use `--cadence none` to stop scheduled runs.
- The `run_preset` query dimension no longer applies to new runs.

## 0.8.0 — 2026-08-28

### Added

- `gauge models list` discovers available models, agents, providers, and capabilities.
- Preset and filter flags accept Pi and OpenCode.
- Run details show catalog model labels and selected versus observed providers.

## 0.7.0 — 2026-08-16

### Added

- Run presets configure repositories, personas, agents, model pins, Skills,
  and MCP servers. Evals and preference prompts can attach presets or launch
  one-off configurations.
- Commands to manage personas, Skills, MCP servers, dashboards, members,
  organization settings, and repository settings.
- `gauge status` shows an organization summary; `gauge actions` and
  `gauge impl` manage actions and implementations.
- `gauge preference synthesize` generates preference insights.
- Onboarding seeds starter evals and preference prompts from a site scan;
  `--no-seed` skips this step.
- Run details and queries include preset information.

### Removed

- Retired `gauge prompts`, `gauge schedules`, and `gauge topics` commands.
- Unused `--topic` filters on stats and queries.

### Fixed

- `gauge apply` reports batch IDs correctly.
