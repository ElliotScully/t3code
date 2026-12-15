# Per-thread compaction overrides

Design note for a fork feature that is small enough to offer upstream.

## Problem

Idle compaction mode and the auto-compact window are set per Claude provider instance, with the idle mode falling back to the environment default. A user who wants before-cache-expiry compaction for most threads but not for one, or a lower window for a single long-running thread, has to change the setting for every thread on that instance.

Codex sets its context window and auto-compact limit in `config.toml` for every thread. A single long Codex thread cannot get a longer window without changing all of them.

## Design

A thread stores optional overrides in `compaction` on `OrchestrationV2AppThread`, mirrored on the thread shell:

- `idleCompaction`: `onReturn`, `beforeCacheExpires` or `off`.
- `autoCompactWindow`: 100,000 to 1,000,000 tokens, or `off` to turn automatic compaction off for the thread.

- Codex only: `contextWindow` and `autoCompactTokenLimit`, 100,000 to 2,000,000 tokens. Codex has no idle compaction and no way to turn automatic compaction off, so a Codex thread offers neither.

Each provider reads only its own keys, so a thread that switches provider keeps the other provider's values without applying them. An absent key means "Use default". `thread.metadata.update` takes a `compaction` patch where each key is a value, `null` to clear, or absent to leave as is. The thread is stored as JSON, so no migration is needed. A compaction-only update keeps `updatedAt`, so changing a setting does not move the thread in lists.

Resolution order is thread, then instance, then environment, and lives in the existing resolvers:

- `resolveIdleCompaction(settings, instanceId, thread)` in contracts, used by `IdleCompactionService`, the Claude adapter's resume dialog, web's compact-before-send chip and the shared context-window logic.
- `resolveAutoCompactWindowSetting(instanceWindow, thread)` in contracts, used by `makeClaudeQueryOptions` (which sends `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, or `DISABLE_AUTO_COMPACT=1` for `off`) and the adapter's threshold reporting.

## Codex

The Codex adapter sends the overrides as the per-thread config keys `model_context_window` and `model_auto_compact_token_limit` in `thread/start` and `thread/resume`. Both keys are part of Codex's thread config, checked against Codex 0.177.4:

- Codex clamps the window to the model's `max_context_window` and reports 95% of it as the usable window.
- Codex compacts at the lower of the limit and 90% of the window, so the default 272,000-token window caps a 450,000 limit at 244,800. The menu lists limits only up to that cap and flags an override above it.
- Codex ignores config overrides in `thread/resume` of a thread that is already loaded. The adapter records the overrides each load sent. Before a turn starts, it unloads and resumes the thread when the app thread's overrides differ. This is the same path a removed MCP server or a background-compaction change takes, and it never interrupts a running turn.

`model/list` has no context windows, so the provider probe reads `context_window` and `max_context_window` from Codex's `models_cache.json`, together with the window and limit from `config/read`, and sends them as `ServerProviderModel.contextWindowLimits`. A model without catalog windows, such as a custom model, gets no Codex compaction menu.

## Applying a new window

Claude Code reads the window when its process starts. The thread's window is part of the Claude live-query policy key, so the next turn after a change reopens the idle query with resume, the same path a workspace or MCP change takes. A running turn is never interrupted. The menu says the window applies from the next turn.

Changing the idle mode to "Before the cache expires" does not start a timer for a thread that is already idle; it applies from the thread's next completed run, the same as changing the instance or environment setting.

## Surfaces

- Web and desktop: a **Compaction** submenu in the thread context menu, in the sidebar and in the chat header menu. It appears for threads on a Claude instance when the server advertises the `threadCompactionOverrides` capability, and for threads on a Codex instance whose model has catalog windows when it also advertises `threadCodexCompactionOverrides`. Each "Use default" row shows what it resolves to. The sidebar row menu has its own builder (`buildSidebarThreadMenuItems`), so an upstream change to either menu can drop the entry from one surface only.
- MCP: `t3_thread_configure` reads `compaction` and takes a `compaction` patch. It refuses a key the thread's provider does not read, but always lets a key be cleared.
- Mobile: not included.
