import { strict as assert } from "node:assert";
import {
  hasRegistrationUrlGap,
  shouldSkipEnrichment,
} from "../_shared/enrichmentPolicy.ts";

const now = Date.parse("2026-12-08T12:00:00.000Z");
const day = 24 * 60 * 60 * 1_000;

Deno.test("missing, unverified, and source-page URLs remain enrichment gaps", () => {
  assert.equal(hasRegistrationUrlGap({ registration_url: null }), true);
  assert.equal(hasRegistrationUrlGap({
    registration_url: "https://register.example.test/event/123",
    registration_url_verified_at: null,
  }), true);
  assert.equal(hasRegistrationUrlGap({
    registration_url: "https://events.example.test/hackathon",
    registration_url_verified_at: "2026-12-08T11:00:00.000Z",
    official_event_url: "https://events.example.test/hackathon",
  }), true);
  assert.equal(hasRegistrationUrlGap({
    registration_url: "https://register.example.test/event/123",
    registration_url_verified_at: "2026-12-08T11:00:00.000Z",
    official_event_url: "https://events.example.test/hackathon",
    discovery_source_url: "https://directory.example.test/listing/1",
  }), false);
});

Deno.test("an enrichment success does not sleep for 14 days while registration is unresolved", () => {
  const attempted_at = new Date(now - 2 * day).toISOString();
  assert.equal(shouldSkipEnrichment({ status: "succeeded", attempted_at }, now, true), false);
  assert.equal(shouldSkipEnrichment({ status: "succeeded", attempted_at }, now, false), true);
});

Deno.test("an otherwise successful record with missing event details is retried daily", () => {
  const attempted_at = new Date(now - 25 * 60 * 60 * 1_000).toISOString();
  assert.equal(shouldSkipEnrichment({ status: "succeeded", attempted_at }, now, true), false);
  assert.equal(shouldSkipEnrichment({ status: "succeeded", attempted_at }, now - 2 * 60 * 60 * 1_000, true), true);
});

Deno.test("registration failures use capped exponential backoff", () => {
  const attempted_at = new Date(now - 4 * 60 * 60 * 1_000).toISOString();
  assert.equal(shouldSkipEnrichment({ status: "failed", attempted_at, attempts: 1 }, now, true), false);
  assert.equal(shouldSkipEnrichment({ status: "failed", attempted_at, attempts: 2 }, now, true), true);
});

Deno.test("proxy request validation failures retry promptly after configuration recovery", () => {
  const attempted_at = new Date(now - 4 * 60 * 1_000).toISOString();
  const prior = {
    status: "failed",
    attempted_at,
    attempts: 1,
    error_code: "http_status:source_request_rejected",
  };
  assert.equal(shouldSkipEnrichment(prior, now, true), true);
  assert.equal(shouldSkipEnrichment(prior, now + 2 * 60 * 1_000, true), false);
});
