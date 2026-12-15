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
        cta_actions = desktop.locator(".cnx-final-cta-actions")
        cta_actions.scroll_into_view_if_needed()
        expect(cta_actions.locator("a")).to_have_count(2)
        cta_alignment = cta_actions.evaluate("(element) => getComputedStyle(element).justifyContent")
        assert cta_alignment == "center", f"Final CTA actions are not centered: {cta_alignment}"
        print("PASS: home page and centered final CTA actions")

        # The compare route must explain the profile-aware workflow when no events are shortlisted.
        desktop.goto(BASE_URL + "/compare", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Which hackathon fits your next move?")).to_be_visible()
        expect(desktop.get_by_role("heading", name="Your decision board is empty")).to_be_visible()
        print("PASS: profile-aware Compare empty state")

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
        # Consent is mandatory now; accept it so this test reaches password validation.
        desktop.get_by_role("checkbox").check()
        signup_requests: list[str] = []
        desktop.on("request", lambda request: signup_requests.append(request.url) if "/auth/v1/signup" in request.url else None)
        desktop.get_by_role("button", name="Create account").click()
        expect(desktop.get_by_role("alert")).to_contain_text("Your passwords do not match.")
        assert not signup_requests, f"Password mismatch reached Supabase signup: {signup_requests}"
        desktop.screenshot(path=str(ARTIFACTS / "signup-validation.png"), full_page=True)
        print("PASS: signup form validation")

        # Verify login -> forgot-password interaction without sending an email.
        desktop.goto(BASE_URL + "/login", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Welcome back")).to_be_visible()
        desktop.get_by_role("button", name="Forgot password?").click()
        expect(desktop.get_by_role("heading", name="Reset your password")).to_be_visible()
        expect(desktop.locator("#login-email")).to_be_visible()
        print("PASS: forgot-password form transition")

        # Password visibility and the post-confirmation notice must remain usable.
        desktop.goto(BASE_URL + "/login", wait_until="networkidle", timeout=60000)
        desktop.locator("#login-password").fill("browser-only-password")
        desktop.get_by_role("button", name="Show password").click()
        expect(desktop.locator("#login-password")).to_have_attribute("type", "text")
        desktop.get_by_role("button", name="Hide password").click()
        expect(desktop.locator("#login-password")).to_have_attribute("type", "password")
        desktop.goto(BASE_URL + "/login?confirmed=1", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("status")).to_contain_text("Your email is confirmed")
        print("PASS: password visibility and email-confirmation notice")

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
        mobile_cta = mobile.locator(".cnx-final-cta-actions")
        mobile_cta.scroll_into_view_if_needed()
        mobile_cta_links = mobile_cta.locator("a")
        expect(mobile_cta_links).to_have_count(2)
        first_cta_box = mobile_cta_links.nth(0).bounding_box()
        second_cta_box = mobile_cta_links.nth(1).bounding_box()
        assert first_cta_box and second_cta_box
        assert abs(first_cta_box["x"] - second_cta_box["x"]) <= 2, "Mobile CTA buttons do not share the same left alignment"
        assert abs(first_cta_box["width"] - second_cta_box["width"]) <= 2, "Mobile CTA buttons do not share the same width"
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
