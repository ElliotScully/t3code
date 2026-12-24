import { describe, expect, it } from "vite-plus/test";

import type { ContextMenuItem } from "@t3tools/contracts/ipc";

import {
  buildSidebarThreadMenuItems,
  buildThreadActionMenuItems,
  threadCompactionUpdateForAction,
  type ThreadActionMenuState,
  type ThreadCompactionMenuState,
} from "./threadActionMenu.logic";

const baseState: ThreadActionMenuState = {
  canOperate: true,
  branch: null,
  isPinned: false,
  isSettled: false,
  autoSettleEnabled: true,
  isSnoozed: false,
  canSnoozeNow: true,
  isRegeneratingTitle: false,
  isRunning: false,
  hasCompletedRun: true,
  supports: {
    settlement: true,
    autoSettleOptOut: true,
    snooze: true,
    pinning: true,
    titleRegeneration: true,
  },
  snoozePresets: [
    { id: "hour", label: "In 1 hour", whenLabel: "3:00 PM", snoozedUntil: "2026-08-07T15:00:00Z" },
  ],
};

describe("buildThreadActionMenuItems", () => {
  it.each([false, true])(
    "disables both lifecycle directions without permission (reversed: %s)",
    (reversed) => {
      const items = buildThreadActionMenuItems({
        ...baseState,
        canOperate: false,
        isPinned: reversed,
        isSettled: reversed,
        isSnoozed: reversed,
      });
      const expected = reversed
        ? [
            "unpin",
            "unsettle",
            "unsnooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ]
        : [
            "pin",
            "settle",
            "snooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ];
      expect(items.filter((item) => item.disabled).map((item) => item.id)).toEqual(expected);
      expect(
        items.find((item) => item.id === "snooze")?.children?.every((child) => child.disabled) ??
          true,
      ).toBe(true);
    },
  );

  it("disables archive, moving and turning into a project while the thread is running", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      isRunning: true,
      canTurnIntoProject: true,
      canContinueElsewhere: true,
    });
    expect(items.find((item) => item.id === "archive")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "turn-into-project")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "continue-elsewhere")?.disabled).toBe(true);
  });
});

describe("thread compaction menu", () => {
  const compactionItem = (compaction: ThreadCompactionMenuState | null) =>
    buildThreadActionMenuItems({ ...baseState, compaction }).find(
      (item) => item.id === "compaction",
    );

  it("shows the effective default and marks the override", () => {
    const item = compactionItem({
      provider: "claudeAgent",
      overrides: { autoCompactWindow: 350_000 },
      defaultIdleCompaction: "beforeCacheExpires",
      defaultAutoCompactWindow: "",
    });
    const [idle, window] = item?.children ?? [];
    expect(idle?.detail).toBe("Before the cache expires (beta)");
    expect(idle?.children?.find((child) => child.checked)?.id).toBe("compaction:idle:default");
    expect(window?.children?.[0]).toMatchObject({ detail: "Claude's default", checked: false });
    // An override set elsewhere, such as over MCP, still shows as the checked choice.
    expect(window?.children?.find((child) => child.checked)?.id).toBe("compaction:window:350000");
    expect(compactionItem(null)).toBeUndefined();
  });

  it.each([
    ["compaction:idle:off", { idleCompaction: "off" }],
    ["compaction:idle:default", { idleCompaction: null }],
    ["compaction:window:300000", { autoCompactWindow: 300_000 }],
    ["compaction:window:off", { autoCompactWindow: "off" }],
    ["compaction:window:default", { autoCompactWindow: null }],
    ["compaction:window:note", null],
    ["compaction:window:50000", null],
    ["compaction:context:872000", { contextWindow: 872_000 }],
    ["compaction:context:default", { contextWindow: null }],
    ["compaction:context:note", null],
    ["compaction:context:50000", null],
    ["compaction:limit:450000", { autoCompactTokenLimit: 450_000 }],
    ["compaction:limit:default", { autoCompactTokenLimit: null }],
    ["compaction:limit:capped", null],
    ["rename", null],
  ] as const)("maps %s to its override", (action, expected) => {
    expect(threadCompactionUpdateForAction(action)).toEqual(expected);
  });
});

describe("Codex thread compaction menu", () => {
  // GPT-6.3 Astra in Codex's catalog, with config.toml's auto-compact limit.
  const limits = { defaultTokens: 272_000, maxTokens: 872_000, autoCompactTokenLimit: 450_000 };
  const codexMenu = (overrides: ThreadCompactionMenuState["overrides"]) => {
    const item = buildThreadActionMenuItems({
      ...baseState,
      compaction: { provider: "codex", overrides, limits },
    }).find((entry) => entry.id === "compaction");
    const [context, limit] = item?.children ?? [];
    const choices = (submenu: ContextMenuItem | undefined) =>
      (submenu?.children ?? []).filter((child) => !child.disabled).map((child) => child.label);
    return { item, context, limit, choices };
  };

  it("offers the model's windows and only the limits Codex honors", () => {
    const { item, context, limit, choices } = codexMenu(undefined);
    // Claude's idle compaction and Off have no Codex equivalent.
    expect(item?.children?.map((child) => child.id)).toEqual([
      "compaction:context",
      "compaction:limit",
    ]);
    expect(context?.detail).toBe("272k tokens");
    expect(context?.children?.[0]).toMatchObject({ detail: "272k tokens", checked: true });
    expect(choices(context)).toEqual([
      "Use default",
      "200k tokens",
      "272k tokens",
      "400k tokens",
      "500k tokens",
      "600k tokens",
      "750k tokens",
      "872k tokens",
    ]);
    // config.toml's 450k is above 90% of the 272k window, so Codex compacts at 244.8k.
    expect(limit?.detail).toBe("245k tokens");
    expect(choices(limit)).toEqual(["Use default", "100k tokens", "150k tokens", "200k tokens"]);
  });

  it("raises the limit's ceiling with a longer window and flags a capped override", () => {
    const longer = codexMenu({ contextWindow: 872_000 });
    expect(longer.context?.children?.find((child) => child.checked)?.id).toBe(
      "compaction:context:872000",
    );
    expect(longer.limit?.children?.[0]?.detail).toBe("450k tokens");
    expect(longer.choices(longer.limit).at(-1)).toBe("750k tokens");

    const capped = codexMenu({ contextWindow: 600_000, autoCompactTokenLimit: 800_000 });
    expect(capped.limit?.detail).toBe("540k tokens");
    expect(capped.limit?.children?.find((child) => child.checked)?.id).toBe(
      "compaction:limit:800000",
    );
    expect(capped.limit?.children?.map((child) => child.id)).toContain("compaction:limit:capped");
    expect(longer.limit?.children?.map((child) => child.id)).not.toContain(
      "compaction:limit:capped",
    );
  });
});

describe("buildSidebarThreadMenuItems", () => {
  it("keeps guest sharing, copying and triage open to read-only clients", () => {
    const items = buildSidebarThreadMenuItems({
      ...baseState,
      canOperate: false,
      canTriage: true,
      grouped: false,
      branch: "main",
      canShareWithGuest: true,
      canContinueElsewhere: true,
      canMoveWorkspace: true,
      confirmsDelete: true,
    });
    const disabled = (list: ReadonlyArray<ContextMenuItem>): string[] =>
      list.flatMap((item) => [
        ...(item.disabled ? [item.id] : []),
        ...disabled(item.children ?? []),
      ]);
    expect(disabled(items)).toEqual([
      "pin",
      "rename",
      "regenerate-title",
      "organize",
      "group",
      "move-workspace",
      "continue-elsewhere",
      "archive",
      "delete",
    ]);
  });

  // Fork: per-thread compaction overrides were set from the sidebar row before the menu trim.
  it.each<ThreadCompactionMenuState>([
    {
      provider: "claudeAgent",
      overrides: { autoCompactWindow: 500_000 },
      defaultIdleCompaction: "onReturn",
      defaultAutoCompactWindow: "",
    },
    {
      provider: "codex",
      overrides: { contextWindow: 600_000 },
      limits: { defaultTokens: 272_000, maxTokens: 872_000 },
    },
  ])("offers the same $provider Compaction submenu as the header", (compaction) => {
    const sidebarState = { ...baseState, confirmsDelete: false };
    const sidebarItem = buildSidebarThreadMenuItems({ ...sidebarState, compaction }).find(
      (item) => item.id === "compaction",
    );
    const headerItem = buildThreadActionMenuItems({ ...baseState, compaction }).find(
      (item) => item.id === "compaction",
    );
    // The sidebar menu is text only; the choices match the header menu's.
    expect(sidebarItem?.icon).toBeUndefined();
    expect(sidebarItem?.children).toEqual(headerItem?.children);
    expect(
      buildSidebarThreadMenuItems({ ...sidebarState, compaction: null }).some(
        (item) => item.id === "compaction",
      ),
    ).toBe(false);

    const readOnly = buildSidebarThreadMenuItems({
      ...sidebarState,
      canOperate: false,
      compaction,
    }).find((item) => item.id === "compaction");
    expect(readOnly?.disabled).toBe(true);
  });
});
