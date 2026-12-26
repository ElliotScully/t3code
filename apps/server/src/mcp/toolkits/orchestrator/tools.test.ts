import { expect, it } from "@effect/vitest";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { OrchestratorToolkit } from "./tools.ts";

it("refuses a t3_thread_update whose fields do not fit its action", () => {
  const decode = Schema.decodeUnknownExit(
    OrchestratorToolkit.tools.t3_thread_update.parametersSchema,
  );
  expect(Exit.isFailure(decode({ action: "rename" }))).toBe(true);
  expect(Exit.isFailure(decode({ action: "regenerate_title", title: "New" }))).toBe(true);
  expect(Exit.isSuccess(decode({ action: "rename", title: "New", environmentId: undefined }))).toBe(
    true,
  );
});

it("accepts only pool job identifiers in a completion trigger", () => {
  const decode = Schema.decodeUnknownExit(OrchestratorToolkit.tools.schedule_task.parametersSchema);
  const job = (jobId: string) =>
    decode({ prompt: "Report {{value}}", schedule: { type: "pool_job", jobId } });
  expect(Exit.isSuccess(job("ab0123456789abcd"))).toBe(true);
  expect(Exit.isFailure(job("invalid job"))).toBe(true);
});
