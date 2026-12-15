#!/usr/bin/env python3
"""Fresh-profile Chromium smoke test for the live production Explore route."""
from __future__ import annotations

import os
import re
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get(
    "CODE_NEXUS_PRODUCTION_URL",
    "https://code-nexus-nu.vercel.app",
).rstrip("/")
ARTIFACTS = Path("artifacts/production-explore-browser")


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    page_errors: list[str] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        try:
            for attempt in range(1, 3):
                # A new browser context is a separate first-visit profile:
                # no cookies, local storage, cached app state or prior route data.
                context = browser.new_context(
                    viewport={"width": 1440, "height": 1000},
                    service_workers="block",
                )
                page = context.new_page()
                page.on("pageerror", lambda error: page_errors.append(str(error)))

                started_at = time.monotonic()
                response = page.goto(
                    BASE_URL + "/explore",
                    wait_until="domcontentloaded",
                    timeout=20_000,
                )
                assert response is not None and response.status == 200, (
                    f"Production Explore attempt {attempt} did not return HTTP 200"
                )
                expect(page.get_by_role("heading", name="Explore Hackathons")).to_be_visible(
                    timeout=10_000
                )

                page.wait_for_function(
                    r"""() => {
                      const content = document.querySelector('main')?.innerText
                        ?? document.body.innerText;
                      return /Showing\s+\d+\s+of\s+\d+\s+published opportunities/.test(content)
                        || /No hackathons discovered yet|No matching hackathons found|Unable to load hackathons|Supabase setup required/.test(content);
                    }""",
                    timeout=10_000,
                )
                elapsed = time.monotonic() - started_at
                assert elapsed <= 10.5, (
                    f"Explore attempt {attempt} reached a terminal state too slowly: "
                    f"{elapsed:.2f}s"
                )

                content = page.locator("body").inner_text()
                if re.search(r"Showing\s+\d+\s+of\s+\d+\s+published opportunities", content):
                    state = "ready"
                elif "No hackathons discovered yet" in content or "No matching hackathons found" in content:
                    state = "empty"
                elif "Unable to load hackathons" in content:
                    state = "error"
                elif "Supabase setup required" in content:
                    state = "not_configured"
                else:
                    raise AssertionError(
                        f"Explore attempt {attempt} showed no recognized terminal state"
                    )

                page.screenshot(
                    path=str(ARTIFACTS / f"explore-production-attempt-{attempt}.png"),
                    full_page=True,
                )
                print(
                    f"PASS: production Explore fresh profile {attempt}/2 reached "
                    f"{state} in {elapsed:.2f}s"
                )
                context.close()

            assert not page_errors, "Uncaught production browser errors: " + " | ".join(page_errors)
        finally:
            browser.close()

    print("PASS: two separate fresh Chromium profiles reached a terminal Explore state.")


if __name__ == "__main__":
    main()
