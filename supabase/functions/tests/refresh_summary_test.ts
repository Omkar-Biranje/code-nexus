import { assertEquals } from "jsr:@std/assert@1.0.14";
import { classifyRefreshSourceError } from "../_shared/refreshSummary.ts";

Deno.test("an active source lease is a skipped source, not a failed sync", () => {
  assertEquals(
    classifyRefreshSourceError(new Error("source_already_running")),
    { status: "already_running", reason: "source_already_running" },
  );
});

Deno.test("a genuine source failure remains visible in the structured report", () => {
  assertEquals(
    classifyRefreshSourceError(new Error("source_request_failed")),
    { status: "failed", reason: "source_request_failed" },
  );
});

Deno.test("unrecognised errors are reduced to a safe stable code", () => {
  assertEquals(
    classifyRefreshSourceError(new Error("provider failed with private token ABC123")),
    { status: "failed", reason: "source_run_failed" },
  );
});

Deno.test("non-error values fail safely without exposing their content", () => {
  assertEquals(
    classifyRefreshSourceError({ secret: "do-not-log" }),
    { status: "failed", reason: "source_run_failed" },
  );
});
