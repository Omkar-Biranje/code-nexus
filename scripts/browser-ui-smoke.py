#!/usr/bin/env python3
"""Chromium smoke tests for the Code Nexus production build.

This suite exercises UI behavior without external accounts or SMTP credentials.
Supabase-backed signup, email delivery, and authenticated two-user workflows are
tested separately after the staging project's SMTP configuration is completed.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get("CODE_NEXUS_BASE_URL", "http://127.0.0.1:4173").rstrip("/")
ARTIFACTS = Path("artifacts/browser-ui-smoke")


def assert_no_horizontal_overflow(page, width: int) -> None:
    measurements = page.evaluate(
        "() => ({viewport: window.innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth})"
    )
    overflow = max(measurements["document"], measurements["body"]) - width
    assert overflow <= 2, f"Horizontal overflow of {overflow}px at viewport {width}px: {measurements}"


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    page_errors: list[str] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        desktop = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        desktop.on("pageerror", lambda error: page_errors.append(str(error)))

        response = desktop.goto(BASE_URL + "/", wait_until="networkidle", timeout=60000)
        assert response is not None and response.status == 200, "Home page did not return HTTP 200"
        expect(desktop.get_by_role("heading", name="Find hackathons. Find teammates. Build smarter.")).to_be_visible()
        expect(desktop.locator('a[href="/explore"]').first).to_be_visible()
        expect(desktop.get_by_role("heading", name="Why a match makes sense")).to_be_visible()
        expect(desktop.get_by_role("group", name=re.compile("Illustrative Code Nexus workflow")).get_by_role("heading", name="One connected journey")).to_be_visible()
        desktop.screenshot(path=str(ARTIFACTS / "home-desktop.png"), full_page=True)
        print("PASS: home page rendered in Chromium")

        # Exercise a real client-side route transition and the interactive Explore search.
        desktop.locator('a[href="/explore"]').first.click()
        expect(desktop).to_have_url(re.compile(r"/explore$"))
        expect(desktop.get_by_role("heading", name="Explore Hackathons")).to_be_visible()
        expect(desktop.locator("#search")).to_be_visible()
        desktop.locator("#search").fill("browser smoke query")
        expect(desktop.locator("#search")).to_have_value("browser smoke query")
        expect(desktop.get_by_role("heading", name="Filters")).to_be_visible()
        print("PASS: Explore navigation and search input interaction")

        # Form validation must stop before the Supabase network layer is invoked.
        desktop.goto(BASE_URL + "/signup", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Create your account")).to_be_visible()
        desktop.locator("#signup-name").fill("Browser Test")
        desktop.locator("#signup-email").fill("browser-test@example.invalid")
        desktop.locator("#signup-password").fill("CodeNexus123")
        desktop.locator("#signup-confirm").fill("Different123")
        desktop.get_by_role("button", name="Create account").click()
        expect(desktop.get_by_role("alert")).to_contain_text("Your passwords do not match.")
        desktop.screenshot(path=str(ARTIFACTS / "signup-validation.png"), full_page=True)
        print("PASS: signup form validation")

        # Verify login -> forgot-password interaction without sending an email.
        desktop.goto(BASE_URL + "/login", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Welcome back")).to_be_visible()
        desktop.get_by_role("button", name="Forgot password?").click()
        expect(desktop.get_by_role("heading", name="Reset your password")).to_be_visible()
        expect(desktop.locator("#login-email")).to_be_visible()
        print("PASS: forgot-password form transition")

        # The recovery URL should select the password-update view after a valid email link returns.
        desktop.goto(BASE_URL + "/login?recovery=1", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Create a new password")).to_be_visible()
        expect(desktop.locator("#new-password")).to_be_visible()
        expect(desktop.get_by_role("button", name="Update password")).to_be_visible()
        print("PASS: password-recovery callback view")

        # Protected routes must redirect a signed-out visitor to login.
        desktop.goto(BASE_URL + "/dashboard", wait_until="networkidle", timeout=60000)
        expect(desktop).to_have_url(re.compile(r"/login\?next="))
        expect(desktop.get_by_role("heading", name="Welcome back")).to_be_visible()
        print("PASS: authenticated-route guard redirect")

        # Exercise the mobile navigation and check the main page for accidental overflow.
        mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        mobile.on("pageerror", lambda error: page_errors.append(str(error)))
        mobile.goto(BASE_URL + "/", wait_until="networkidle", timeout=60000)
        assert_no_horizontal_overflow(mobile, 390)
        menu_button = mobile.get_by_role("button", name="Open navigation menu")
        expect(menu_button).to_be_visible()
        menu_button.click()
        mobile_nav = mobile.get_by_role("navigation", name="Mobile primary")
        expect(mobile_nav).to_be_visible()
        mobile_nav.get_by_role("link", name="Explore", exact=True).click()
        expect(mobile).to_have_url(re.compile(r"/explore$"))
        expect(mobile.get_by_role("heading", name="Explore Hackathons")).to_be_visible()
        filter_toggle = mobile.locator('button[aria-controls="explore-filters"]')
        expect(filter_toggle).to_be_visible()
        expect(filter_toggle).to_have_attribute("aria-expanded", "false")
        expect(mobile.locator("#explore-filters")).to_be_hidden()
        filter_toggle.click()
        expect(filter_toggle).to_have_attribute("aria-expanded", "true")
        expect(mobile.locator("#explore-filters")).to_be_visible()
        assert_no_horizontal_overflow(mobile, 390)
        mobile.screenshot(path=str(ARTIFACTS / "explore-mobile.png"), full_page=True)
        filter_toggle.click()
        expect(mobile.locator("#explore-filters")).to_be_hidden()
        print("PASS: mobile menu, route navigation and viewport overflow check")

        if page_errors:
            raise AssertionError("Uncaught browser page errors: " + " | ".join(page_errors))

        browser.close()

    print("PASS: all Code Nexus browser UI smoke checks completed")
    print("NOTE: These tests do not send confirmation/reset emails or sign in to real Supabase accounts.")


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, PlaywrightTimeoutError) as error:
        ARTIFACTS.mkdir(parents=True, exist_ok=True)
        print(f"FAIL: {error}")
        raise
