# Project settings and scheduled tasks

Use the Settings filter to select a machine or project. **All environments** changes connected machines only. **Mixed** means they disagree. Choose the layers icon to inspect overrides. **Inherit** falls back from project to environment, then [`t3.json`](./t3-json.md), then built-in defaults. Appearance and confirmations stay on this device.

In **Settings → Projects** pin, archive or restore a project (under **Organize** on mobile). Connect every machine with that project first. Archiving keeps threads, files and settings.

## Worktree settings

In **Settings → Worktrees**, choose branch naming, submodule depth and the location for new worktrees. If a folder inside another repo can't start a worktree, add the repo root or initialize and commit a separate repo there.

For sparse checkout set `worktreeSparsePatternsPath` in `t3.json` to a repo-relative file of non-cone Git patterns (Git 2.35+). Select **Skip** for submodules to avoid initializing excluded ones. See [multi-repo projects](./multi-repo-projects.md).

### Storage cleanup

**Settings → Worktrees → Cleanup** is off by default. Choose inactivity, settlement or merge rules. **Settings → Maintenance → Cleanup → Delete now** runs them immediately. Active sessions and shared worktrees are protected.

- **Uncommitted changes** protects tracked edits and untracked files. **Edited tracked files** protects only tracked edits. To keep ignored files like `.env` choose **Any local files**. Even protected worktrees can lose ignored `node_modules` and, except under **Any local files**, tagged caches. Reinstall dependencies manually.
- Sending another message recreates a removed worktree on its branch or commit. **Scratch files have no Git recovery.** Inactivity and settlement rules also apply to scratch folders unless they contain a repository or enabled scheduled task.

## Keep the default branch current

Enable **Settings → Source control & issues → Automatically pull** for clean default branches with an upstream. Local changes or commits block the fast-forward.

## Scheduled tasks and webhooks

Open **Settings → Scheduled tasks**. Choose a new thread each run, continue one conversation or start fresh in the same thread. **Queue** waits for an active turn. **Steer or start** sends during it where supported. Settle the target to hide it. Archiving blocks runs and deleting it deletes bound tasks.

- **Once** uses your local time and catches up when the server returns. Recurring fixed times use the environment's time zone. A slot more than ten minutes late is missed.
- Use **Run now** to test (except webhooks and command watchers). Pause or resume from the list. Successful silent checks can settle without a notification.

### Webhook automations

Choose **On webhook** as a task's schedule to trigger runs from external services (e.g., GitHub PR or CI events). A public URL requires a [T3 Connect](./remote-access.md) tunnel; click **Rotate** to invalidate and replace the URL.

- **Prompt placeholders**: Insert `{{body.path}}`, `{{headers.name}}`, `{{query.name}}`, `{{body}}`, or `{{request}}`. Missing values render empty.
- **Untrusted input protection**: Placeholder values are wrapped in `<webhook-data-…>` tags, and `$`/`@`/leading `/` tokens are neutralized so untrusted payloads can't invoke skills or commands.
- **Signatures** (web/desktop setup): Enable **Require signature** to verify HMAC signatures (for GitHub, keep `x-hub-signature-256`, hex, and `sha256=` prefix with the same secret and `application/json`).
- **Filters**: Add conditions (using paths without braces, e.g. `headers.x-github-event` equals `pull_request`, or `body.action` is one of `opened, reopened`). All filters must match; non-matching requests are logged as **Filtered**. **matches regex** tests a JavaScript regular expression (up to 200 characters) against the first 10,000 characters of the value; a task with an invalid one can't be saved.
- **Deduplication & coalescing**: Set a **Duplicate request key** (e.g. `{{headers.delivery-id}}`; ignores repeats for 7 days) or a **Coalesce key** with a 10–3600s window (default 120s; runs once with the latest payload when the window closes). Coalesced updates are rate-limited to 60/min (`HTTP 429`).
- **Offline delivery**: By default, offline environments return an error. Enable **Settings → Sharing & access → Hold webhooks while offline** to buffer T3 Connect webhooks for up to 24 hours, and optionally set **Skip requests older than** on the task.
- **Debugging**: Open **Deliveries** from a task's menu (web/desktop) to inspect recent payloads and rendered prompts.

### Command watchers

Choose **On change** as a task's schedule to have T3 run a command every few minutes and wake the agent only when its output changes, such as a script that lists new DMs or prints a CI status. Polling runs no model, so a quiet check costs nothing. The command runs in the project folder on the task's environment, every 1 minute or more, and times out after 60 seconds unless you set a limit of up to 300.

- **Detection**: The first poll only records the output. **New items** reads a JSON list (at **List path** or the whole output) and runs the prompt for items whose **Item id path** value (default `id`) it hasn't seen; items without one are compared by content. **A changed value** runs the prompt when the value at **Value path**, or the whole output, differs from the last poll (JSON compares by content, so key order doesn't matter).
- **Filters**: Work as for webhooks, with paths into each item or the value, and `.` for the item itself. An item that fails a filter doesn't run the prompt and isn't reported later.
- **Prompt placeholders**: `{{items}}`, `{{items.length}}`, `{{value}}`, and `{{previous}}` insert the change, wrapped in `<watch-data-…>` tags and marked untrusted, as with webhook values. One run receives at most 50 items and is told how many were left out.
- **Secrets**: Put tokens in **Environment variables**, not the command. A variable marked **Secret** is stored separately, never shown again, and deleted with the task; leave a stored value empty to keep it. Agents can pass a [secret reference](./secrets.md), read at each poll, and can create watchers only with full access.
- **Failures**: A failing command never counts as a change. After three failures in a row the task's thread gets one message with the error, and another when the command works again; a task without a thread shows the error only in the list.
