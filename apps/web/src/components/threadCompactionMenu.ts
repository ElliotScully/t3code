import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { instanceAutoCompactWindow, resolveIdleCompaction } from "@t3tools/contracts/settings";

import { appAtomRegistry } from "../rpc/atomRegistry";
import {
  readEnvironmentSupportsCodexCompactionOverrides,
  readEnvironmentSupportsCompactionOverrides,
} from "../state/entities";
import { serverEnvironment } from "../state/server";
import type { ThreadCompactionMenuState } from "./threadActionMenu.logic";

/**
 * The thread's compaction submenu: Claude's on a Claude instance, Codex's on a Codex instance whose
 * model reports its window limits. Null for other providers or on a server without overrides.
 */
export function readThreadCompactionMenuState(
  thread: Pick<
    EnvironmentThreadShell,
    "environmentId" | "providerInstanceId" | "modelSelection" | "source"
  >,
): ThreadCompactionMenuState | null {
  if (!readEnvironmentSupportsCompactionOverrides(thread.environmentId)) return null;
  const settings = appAtomRegistry.get(serverEnvironment.settingsValueAtom(thread.environmentId));
  if (!settings) return null;
  const instanceId = thread.providerInstanceId;
  const instance = Object.hasOwn(settings.providerInstances, instanceId)
    ? settings.providerInstances[instanceId]
    : undefined;
  const driver = instance?.driver ?? instanceId;
  if (driver === "claudeAgent") {
    return {
      provider: "claudeAgent",
      overrides: thread.source.compaction,
      defaultIdleCompaction: resolveIdleCompaction(settings, instanceId),
      defaultAutoCompactWindow: instanceAutoCompactWindow(settings, instanceId),
    };
  }
  if (driver !== "codex" || !readEnvironmentSupportsCodexCompactionOverrides(thread.environmentId))
    return null;
  const limits = appAtomRegistry
    .get(serverEnvironment.providersValueAtom(thread.environmentId))
    ?.find((provider) => provider.instanceId === instanceId)
    ?.models.find((model) => model.slug === thread.modelSelection.model)?.contextWindowLimits;
  return limits === undefined
    ? null
    : { provider: "codex", overrides: thread.source.compaction, limits };
}
