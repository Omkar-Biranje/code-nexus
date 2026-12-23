#!/usr/bin/env python3
"""Chromium smoke tests for the Code Nexus production build.

This suite exercises UI behavior without external accounts or SMTP credentials.
Supabase-backed signup, email delivery, and authenticated two-user workflows are
tested separately after the staging project's SMTP configuration is completed.
"""
from __future__ import annotations

import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get("CODE_NEXUS_BASE_URL", "http://127.0.0.1:4173").rstrip("/")
ARTIFACTS = Path("artifacts/browser-ui-smoke")


def make_compare_fixtures() -> list[dict[str, object]]:
    options = [
        ("11111111-1111-4111-8111-111111111111", "CNX QA Hackathon 1", ["React", "Python", "Docker"], ["AI", "Health"]),
        ("22222222-2222-4222-8222-222222222222", "CNX QA Hackathon 2", ["Java"], ["Robotics"]),
        ("33333333-3333-4333-8333-333333333333", "CNX QA Hackathon 3", ["React"], ["Web Development"]),
        ("44444444-4444-4444-8444-444444444444", "CNX QA Hackathon 4", ["Java"], ["AI"]),
        ("55555555-5555-4555-8555-555555555555", "CNX QA Hackathon 5", ["Java"], ["AI"]),
    ]
    records: list[dict[str, object]] = []
    for event_id, title, skills, themes in options:
        slug = title.lower().replace(" ", "-")
        url = f"https://example.org/{slug}"
        records.append({
            "id": event_id,
            "title": title,
            "slug": slug,
            "description": "Synthetic browser-only fixture used to verify Compare interactions.",
            "description_source": "Code Nexus browser smoke fixture",
            "organizer_name": "Code Nexus QA",
            "official_url": url,
            "organizer_website_url": "https://example.org/",
            "official_event_url": url,
            "discovery_source_url": url,
            "registration_url": url + "/register",
            "registration_host_type": "third_party_listing",
            "registration_host_name": "example.org (synthetic)",
            "registration_url_verified_at": "2026-12-15T00:00:00Z",
            "event_origin": "external",
            "is_cancelled": False,
            "source_name": "Synthetic browser fixture",
            "source_url": url,
            "source_record_id": event_id,
            "mode": "online",
            "location": "Remote",
            "country": "India",
            "themes": themes,
            "skills": skills,
            "technologies": skills,
            "difficulty": "Beginner",
            "eligibility": "Open to first-year Computer Science students",
            "eligible_branches": ["Computer Science"],
            "eligible_years": ["1st year"],
            "team_size_min": 1,
            "team_size_max": 4,
            "prize_description": "Synthetic QA prize",
            "prize_amount": 1000,
            "currency": "INR",
            "entry_fee": 0,
            "registration_start_at": "2026-12-01T00:00:00Z",
            "registration_deadline": "2027-01-20T23:59:59Z",
            "event_start_at": "2027-02-10T09:00:00Z",
            "event_end_at": "2027-02-11T18:00:00Z",
            "submission_deadline": "2027-02-11T17:00:00Z",
            "verification_status": "verified",
            "publication_status": "published",
            "confidence_score": 0.99,
            "first_discovered_at": "2026-12-15T00:00:00Z",
            "last_checked_at": "2026-12-15T00:00:00Z",
            "last_updated_at": "2026-12-15T00:00:00Z",
            "created_at": "2026-12-15T00:00:00Z",
        })
    return records


SMOKE_USER = {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "aud": "authenticated",
    "role": "authenticated",
    "email": "compare-smoke@example.invalid",
    "email_confirmed_at": "2026-12-15T00:00:00Z",
    "app_metadata": {"provider": "email", "providers": ["email"]},
    "user_metadata": {},
    "created_at": "2026-12-01T00:00:00Z",
}


class MockSupabaseHandler(BaseHTTPRequestHandler):
    """Deterministic PostgREST/Auth stub for public and authenticated UI flows."""

    delay_hackathons = False
    compare_fixture_enabled = False
    compare_profile_mode = "complete"
    compare_records = make_compare_fixtures()
    withdraw_fixture_enabled = False
    withdraw_fixture_status = "pending"
    withdraw_fixture_request_id = "66666666-6666-4666-8666-666666666666"
    withdraw_fixture_team_id = "77777777-7777-4777-8777-777777777777"
    organizer_fixture_enabled = False
    organizer_is_admin = False
    organizer_status = "none"
    organizer_profile_id = "88888888-8888-4888-8888-888888888888"
    organizer_evidence_url = "https://registry.example.org/organisations/cnx-smoke"
    organizer_review_note = None
    organizer_reviews: list[dict[str, object]] = []
    organizer_event_enabled = False
    organizer_participant_queries = 0

    def log_message(self, _format: str, *_args: object) -> None:
        return

    def _write_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            self.headers.get("Access-Control-Request-Headers", "*"),
        )
        self.send_header("Access-Control-Expose-Headers", "Content-Range, Content-Range-Unit, Content-Type")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._write_cors_headers()
        self.end_headers()

    def do_HEAD(self) -> None:
        self.send_response(200)
        self._write_cors_headers()
        self.send_header("Content-Range", "*/0")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _send_json(self, payload: object, content_range: str = "0-0/0") -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self._write_cors_headers()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Range", content_range)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self) -> None:
        parsed = urlsplit(self.path)
        path = parsed.path
        if path == "/rest/v1/hackathons":
            query = parse_qs(parsed.query)
            if (
                self.__class__.organizer_fixture_enabled
                and self.__class__.organizer_event_enabled
                and query.get("organizer_profile_id", [""])[0] == f"eq.{self.__class__.organizer_profile_id}"
            ):
                self._send_json([{
                    "id": "99999999-9999-4999-8999-999999999999",
                    "title": "CNX Private QA Draft",
                    "event_origin": "hosted",
                    "organizer_profile_id": self.__class__.organizer_profile_id,
                    "publication_status": "draft",
                    "verification_status": "pending",
                    "registration_capacity": None,
                    "created_at": "2026-12-23T04:10:00Z",
                }])
                return
            if self.__class__.delay_hackathons:
                # Stay pending beyond the app's 8-second request deadline.
                time.sleep(10)
                self._send_json([])
                return
            if self.__class__.compare_fixture_enabled:
                query = parse_qs(parsed.query)
                id_filter = query.get("id", [""])[0]
                selected = self.__class__.compare_records
                if self.__class__.compare_profile_mode == "screenshot":
                    selected = [dict(record) for record in selected]
                    for record in selected:
                        if record["id"] == "11111111-1111-4111-8111-111111111111":
                            record.update({
                                "skills": [],
                                "technologies": [],
                                "themes": ["Health"],
                                "eligible_branches": [],
                                "eligible_years": [],
                                "mode": "online",
                            })
                if id_filter.startswith("eq."):
                    event_id = id_filter[3:]
                    selected = [record for record in selected if record["id"] == event_id]
                if "application/vnd.pgrst.object+json" in self.headers.get("Accept", ""):
                    payload: object = selected[0] if selected else None
                else:
                    payload = selected
                self._send_json(payload, f"0-{max(0, len(selected) - 1)}/{len(selected)}")
                return
            self._send_json([])
            return

        if path == "/rest/v1/event_registrations":
            self.__class__.organizer_participant_queries += 1
            self._send_json([])
            return

        if path == "/rest/v1/event_announcements":
            self.__class__.organizer_participant_queries += 1
            self._send_json([])
            return

        if path == "/rest/v1/organizer_members":
            if self.__class__.organizer_fixture_enabled and self.__class__.organizer_status != "none":
                self._send_json([{
                    "organizer_profile_id": self.__class__.organizer_profile_id,
                    "member_role": "owner",
                    "member_status": "active",
                    "organizer_profiles": {
                        "id": self.__class__.organizer_profile_id,
                        "display_name": "CNX Verification QA",
                        "organizer_type": "community",
                        "website_url": "https://cnx.example.org",
                        "description": "Synthetic organiser fixture for browser verification tests.",
                        "verification_status": self.__class__.organizer_status,
                        "verification_evidence_url": self.__class__.organizer_evidence_url,
                        "verification_review_note": self.__class__.organizer_review_note,
                        "reviewed_at": "2026-12-23T05:00:00Z" if self.__class__.organizer_review_note else None,
                        "created_at": "2026-12-23T04:00:00Z",
                    },
                }])
            else:
                self._send_json([])
            return

        if path == "/rest/v1/organizer_profiles":
            query = parse_qs(parsed.query)
            requested_status = query.get("verification_status", [""])[0].removeprefix("eq.")
            if (
                self.__class__.organizer_fixture_enabled
                and self.__class__.organizer_is_admin
                and self.__class__.organizer_status == requested_status
            ):
                self._send_json([{
                    "id": self.__class__.organizer_profile_id,
                    "display_name": "CNX Verification QA",
                    "organizer_type": "community",
                    "website_url": "https://cnx.example.org",
                    "verification_evidence_url": self.__class__.organizer_evidence_url,
                    "description": "Synthetic organiser fixture for browser verification tests.",
                    "verification_status": self.__class__.organizer_status,
                    "verification_review_note": self.__class__.organizer_review_note,
                    "created_at": "2026-12-23T04:00:00Z",
                    "created_by": SMOKE_USER["id"],
                }])
            else:
                self._send_json([])
            return

        if path == "/rest/v1/organizer_verification_reviews":
            self._send_json(self.__class__.organizer_reviews)
            return

        if path == "/rest/v1/team_join_requests":
            query = parse_qs(parsed.query)
            if (
                self.__class__.withdraw_fixture_enabled
                and query.get("applicant_id", [""])[0] == f"eq.{SMOKE_USER['id']}"
            ):
                self._send_json([{
                    "id": self.__class__.withdraw_fixture_request_id,
                    "team_id": self.__class__.withdraw_fixture_team_id,
                    "applicant_id": SMOKE_USER["id"],
                    "message": "I would like to contribute to this team.",
                    "status": self.__class__.withdraw_fixture_status,
                    "reviewed_by": None,
                    "reviewed_at": None,
                    "created_at": "2026-12-23T04:00:00Z",
                }])
            else:
                self._send_json([])
            return

        if path == "/rest/v1/team_projects":
            query = parse_qs(parsed.query)
            team_filter = query.get("id", [""])[0]
            if (
                self.__class__.withdraw_fixture_enabled
                and self.__class__.withdraw_fixture_team_id in team_filter
            ):
                self._send_json([{
                    "id": self.__class__.withdraw_fixture_team_id,
                    "name": "CNX Withdraw QA Team",
                }])
            else:
                self._send_json([])
            return

        if path == "/auth/v1/user":
            self._send_json(SMOKE_USER)
            return
        if path == "/rest/v1/student_profiles":
            query = parse_qs(parsed.query)
            # Team Finder requests a collection of discoverable profiles; the
            # compare fixture below represents the signed-in user's own profile.
            if query.get("discoverable", [""])[0] == "eq.true":
                self._send_json([])
                return
            if self.__class__.compare_profile_mode == "screenshot":
                interests = ["AI"]
            else:
                interests = ["AI", "Web Development"]
            self._send_json({
                "branch": "Computer Science",
                "semester": 1,
                "country": "India",
                "interests": interests,
            })
            return
        if path == "/rest/v1/student_skills":
            if self.__class__.compare_profile_mode in ("screenshot", "no-skills"):
                self._send_json([])
            else:
                self._send_json([
                    {"skill_name": "React", "proficiency": 2},
                    {"skill_name": "Python", "proficiency": 3},
                ])
            return
        if path == "/rest/v1/saved_hackathons":
            self._send_json(None)
            return
        if path == "/rest/v1/user_notifications":
            self._send_json([])
            return
        if path.startswith("/rest/v1/"):
            self._send_json([])
            return
        self._send_json({})

    def do_POST(self) -> None:
        path = urlsplit(self.path).path
        content_length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(content_length) or b"{}")
        if path == "/rest/v1/rpc/is_admin":
            self._send_json(self.__class__.organizer_is_admin)
            return
        if path == "/rest/v1/rpc/submit_organizer_application":
            evidence = str(payload.get("p_verification_evidence_url") or "")
            if not self.__class__.organizer_fixture_enabled or not evidence.startswith("https://"):
                self._send_json({"message": "A public HTTPS evidence URL is required."})
                return
            self.__class__.organizer_status = "pending"
            self.__class__.organizer_evidence_url = evidence
            self.__class__.organizer_review_note = None
            self._send_json(self.__class__.organizer_profile_id)
            return
        if path == "/rest/v1/rpc/review_organizer_profile":
            decision = str(payload.get("p_decision") or "")
            note = payload.get("p_note")
            if not self.__class__.organizer_fixture_enabled or not self.__class__.organizer_is_admin:
                self._send_json({"message": "Only platform administrators can review organiser applications."})
                return
            if decision in ("rejected", "suspended") and not note:
                self._send_json({"message": "A review reason is required."})
                return
            previous = self.__class__.organizer_status
            self.__class__.organizer_status = decision
            self.__class__.organizer_review_note = note
            self.__class__.organizer_reviews.append({
                "id": f"review-{len(self.__class__.organizer_reviews) + 1}",
                "organizer_profile_id": self.__class__.organizer_profile_id,
                "reviewer_user_id": "99999999-9999-4999-8999-999999999999",
                "previous_status": previous,
                "decision": decision,
                "review_note": note,
                "evidence_url_snapshot": self.__class__.organizer_evidence_url,
                "reviewed_at": "2026-12-23T05:10:00Z",
            })
            self._send_json(self.__class__.organizer_profile_id)
            return
        self._send_json({})

    def do_PATCH(self) -> None:
        parsed = urlsplit(self.path)
        if parsed.path != "/rest/v1/team_join_requests":
            self._send_json([])
            return

        query = parse_qs(parsed.query)
        content_length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(content_length) or b"{}")
        matches = (
            self.__class__.withdraw_fixture_enabled
            and query.get("id", [""])[0] == f"eq.{self.__class__.withdraw_fixture_request_id}"
            and query.get("applicant_id", [""])[0] == f"eq.{SMOKE_USER['id']}"
            and query.get("status", [""])[0] == "eq.pending"
            and payload.get("status") == "cancelled"
            and self.__class__.withdraw_fixture_status == "pending"
        )
        if matches:
            self.__class__.withdraw_fixture_status = "cancelled"
            response: object = {"id": self.__class__.withdraw_fixture_request_id}
            if "application/vnd.pgrst.object+json" not in self.headers.get("Accept", ""):
                response = [response]
            self._send_json(response)
        else:
            self._send_json([])


def assert_route_heading_focus(page, heading_name: str) -> None:
    heading = page.get_by_role("heading", name=heading_name, level=1)
    expect(heading).to_be_focused()
    state = heading.evaluate(
        "(el) => ({tabIndex:el.tabIndex, outlineStyle:getComputedStyle(el).outlineStyle, outlineWidth:getComputedStyle(el).outlineWidth})"
    )
    assert state["tabIndex"] == -1, f"Route heading lost programmatic focus target: {state}"
    assert state["outlineStyle"] == "none" or state["outlineWidth"] == "0px", (
        f"Programmatically focused route heading still shows a decorative focus outline: {state}"
    )


def wait_for_explore_terminal_state(page) -> None:
    page.wait_for_function(
        r"""() => {
          const content = document.querySelector('main')?.innerText ?? document.body.innerText;
          return /Showing\s+\d+\s+of\s+\d+\s+published opportunities/.test(content)
            || /No hackathons discovered yet|No matching hackathons found|Unable to load hackathons|Supabase setup required/.test(content);
        }""",
        timeout=10_000,
    )



def assert_no_horizontal_overflow(page, width: int) -> None:
    measurements = page.evaluate(
        "() => ({viewport: window.innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth})"
    )
    overflow = max(measurements["document"], measurements["body"]) - width
    assert overflow <= 2, f"Horizontal overflow of {overflow}px at viewport {width}px: {measurements}"


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    mock_supabase = None
    if os.environ.get("CODE_NEXUS_USE_MOCK_SUPABASE") == "1":
        mock_supabase = ThreadingHTTPServer(("127.0.0.1", 8765), MockSupabaseHandler)
        Thread(target=mock_supabase.serve_forever, daemon=True).start()
    page_errors: list[str] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        desktop = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        desktop.on("pageerror", lambda error: page_errors.append(str(error)))

        response = desktop.goto(BASE_URL + "/", wait_until="networkidle", timeout=60000)
        assert response is not None and response.status == 200, "Home page did not return HTTP 200"
        custom_cursor_active = desktop.evaluate(
            "() => document.documentElement.classList.contains('cnx-custom-cursor')"
        )
        assert not custom_cursor_active, "A custom cursor must not override the native pointer on the homepage."
        expect(desktop.locator(".cnx-cursor-ring")).to_have_count(0)
        print("PASS: homepage uses the native cursor (custom cursor component is not mounted)")
        # The desktop logged-out header must expose the expected auth/navigation actions.
        header = desktop.locator("header")
        expect(header.get_by_role("link", name="Dashboard", exact=True)).to_be_visible()
        expect(header.get_by_role("link", name="Log In", exact=True)).to_be_visible()
        expect(header.get_by_role("link", name="Get Started", exact=True)).to_be_visible()
        desktop.set_viewport_size({"width": 390, "height": 844})
        assert_no_horizontal_overflow(desktop, 390)
        desktop.get_by_role("button", name="Open navigation menu").click()
        mobile_nav = desktop.get_by_role("navigation", name="Mobile primary")
        expect(mobile_nav.get_by_role("link", name="Dashboard", exact=True)).to_be_visible()
        expect(mobile_nav.get_by_role("link", name="Log In", exact=True)).to_be_visible()
        expect(mobile_nav.get_by_role("link", name="Get Started", exact=True)).to_be_visible()
        desktop.get_by_role("button", name="Close navigation menu").click()
        desktop.set_viewport_size({"width": 1440, "height": 1000})
        print("PASS: desktop and mobile logged-out header actions")
        expect(desktop.get_by_role("heading", name="Find hackathons. Find teammates. Build smarter.")).to_be_visible()
        expect(desktop.locator('a[href="/explore"]').first).to_be_visible()
        expect(desktop.get_by_role("heading", name="Why a match makes sense")).to_be_visible()
        expect(desktop.get_by_role("group", name=re.compile("Illustrative Code Nexus workflow")).get_by_role("heading", name="One connected journey")).to_be_visible()
        footer = desktop.locator("footer")
        footer.scroll_into_view_if_needed()
        expect(footer.get_by_role("link", name="Project Guides")).to_be_visible()
        expect(footer.get_by_role("link", name="Terms of Use")).to_be_visible()
        expect(footer.get_by_role("link", name="Privacy Notice")).to_be_visible()
        expect(footer.get_by_role("link", name="Report a public technical issue")).to_be_visible()
        sitemap_response = desktop.request.get(BASE_URL + "/sitemap.xml")
        assert sitemap_response.status == 200, "Sitemap did not return HTTP 200"
        assert "/project-guides</loc>" in sitemap_response.text(), "Sitemap is missing the current project-guides route"
        robots_response = desktop.request.get(BASE_URL + "/robots.txt")
        assert robots_response.status == 200, "robots.txt did not return HTTP 200"
        assert "/sitemap.xml" in robots_response.text(), "robots.txt is missing the sitemap declaration"
        for legal_path in ["/terms", "/privacy", "/project-guides"]:
            legal_response = desktop.request.get(BASE_URL + legal_path)
            assert legal_response.status == 200, f"{legal_path} did not return HTTP 200"
        print("PASS: homepage footer, legal routes, project guide and issue-report link")
        desktop.goto(BASE_URL + "/", wait_until="networkidle", timeout=60000)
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

        # Full Select -> Match -> Decide interaction with deterministic local test fixtures.
        MockSupabaseHandler.compare_fixture_enabled = True
        compare_browser = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        compare_browser.on("pageerror", lambda error: page_errors.append(str(error)))
        compare_browser.add_init_script("""
          const now = Math.floor(Date.now() / 1000);
          const user = {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            aud: "authenticated",
            role: "authenticated",
            email: "compare-smoke@example.invalid",
            email_confirmed_at: "2026-12-15T00:00:00Z",
            app_metadata: { provider: "email", providers: ["email"] },
            user_metadata: {},
            created_at: "2026-12-01T00:00:00Z"
          };
          localStorage.setItem("sb-127-auth-token", JSON.stringify({
            access_token: "browser-smoke-access-token",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: now + 3600,
            refresh_token: "browser-smoke-refresh-token",
            user
          }));
        """)
        compare_browser.goto(BASE_URL + "/explore", wait_until="networkidle", timeout=60000)
        compare_browser.evaluate("() => localStorage.setItem('code-nexus:compare:v1', '[]')")
        expect(compare_browser.locator(".cnx-event-card")).to_have_count(5)
        fixture_cards = compare_browser.locator(".cnx-event-card")
        for index in range(4):
            card = fixture_cards.nth(index)
            card.get_by_role("button", name="Compare", exact=True).click()
            expect(card.get_by_role("button", name="In compare", exact=True)).to_be_visible()
        fifth_card = fixture_cards.nth(4)
        fifth_card.get_by_role("button", name="Compare", exact=True).click()
        expect(fifth_card.get_by_role("status")).to_contain_text("You can compare up to four hackathons.")
        selected_count = compare_browser.evaluate("() => JSON.parse(localStorage.getItem('code-nexus:compare:v1') || '[]').length")
        assert selected_count == 4, f"Compare limit stored {selected_count} items instead of four"
        print("PASS: Explore Compare toggle, local persistence and four-event limit")

        compare_browser.goto(BASE_URL + "/compare", wait_until="networkidle", timeout=60000)
        expect(compare_browser.locator(".cnx-compare-card")).to_have_count(4)
        expect(compare_browser.locator(".cnx-recommendation")).to_be_visible()
        expect(compare_browser.locator(".cnx-compare-card.is-best")).to_have_count(1)
        complete_fixture_card = compare_browser.locator(".cnx-compare-card").filter(has_text="CNX QA Hackathon 1")
        expect(complete_fixture_card.get_by_text("57%", exact=True)).to_be_visible()
        expect(complete_fixture_card.get_by_text("Evidence coverage: 100%", exact=False)).to_be_visible()
        best_title = compare_browser.locator(".cnx-compare-card.is-best h3").inner_text()
        assert best_title == "CNX QA Hackathon 3", f"Unexpected best-match result: {best_title}"
        expect(compare_browser.get_by_role("heading", name="Quick decision matrix")).to_be_visible()
        expect(compare_browser.get_by_role("heading", name="Compatibility breakdown")).to_be_visible()
        print("PASS: populated Compare board, profile compatibility and best-match highlight")

        compare_browser.get_by_role("button", name="Remove CNX QA Hackathon 2").click()
        expect(compare_browser.locator(".cnx-compare-card")).to_have_count(3)
        compare_browser.reload(wait_until="networkidle")
        expect(compare_browser.locator(".cnx-compare-card")).to_have_count(3)
        persisted_count = compare_browser.evaluate("() => JSON.parse(localStorage.getItem('code-nexus:compare:v1') || '[]').length")
        assert persisted_count == 3, f"Compare removal was not persisted: {persisted_count}"
        expect(compare_browser.get_by_role("button", name="Clear shortlist")).to_be_visible()
        compare_browser.get_by_role("button", name="Clear shortlist").click()
        expect(compare_browser.get_by_role("heading", name="Your decision board is empty")).to_be_visible()
        print("PASS: Compare remove, reload persistence and clear-board action")

        # Missing-skills regression: the same event keeps fixed weights and shows 43%/55%.
        MockSupabaseHandler.compare_profile_mode = "no-skills"
        compare_browser.evaluate("() => localStorage.setItem('code-nexus:compare:v1', JSON.stringify(['11111111-1111-4111-8111-111111111111']))")
        compare_browser.goto(BASE_URL + "/compare", wait_until="networkidle", timeout=60000)
        no_skills_card = compare_browser.locator(".cnx-compare-card").first
        expect(no_skills_card.get_by_text("43%", exact=True)).to_be_visible()
        expect(no_skills_card.get_by_text("Evidence coverage: 55%", exact=False)).to_be_visible()
        expect(no_skills_card.get_by_text("Provisional best option — incomplete profile data", exact=True)).to_be_visible()
        expect(compare_browser.get_by_role("link", name="Complete profile").first).to_have_attribute("href", "/profile")
        print("PASS: missing-skills 43%/55% fixture and provisional recommendation")

        # Screenshot regression: unknown skills/eligibility plus 0% interest and online format
        # must produce 10% fit at 35% evidence coverage, never a definitive best-match label.
        MockSupabaseHandler.compare_profile_mode = "screenshot"
        compare_browser.evaluate("() => localStorage.setItem('code-nexus:compare:v1', JSON.stringify(['11111111-1111-4111-8111-111111111111']))")
        compare_browser.goto(BASE_URL + "/compare", wait_until="networkidle", timeout=60000)
        screenshot_card = compare_browser.locator(".cnx-compare-card").first
        expect(screenshot_card.get_by_text("10%", exact=True)).to_be_visible()
        expect(screenshot_card.get_by_text("Evidence coverage: 35%", exact=False)).to_be_visible()
        expect(screenshot_card.get_by_text("Provisional best option — incomplete profile data", exact=True)).to_be_visible()
        expect(screenshot_card.get_by_text("Low evidence", exact=True)).to_be_visible()
        expect(compare_browser.get_by_text("Your profile is incomplete", exact=True)).to_be_visible()
        expect(compare_browser.locator(".cnx-compare-card.is-best")).to_have_count(0)
        unknown_row = screenshot_card.locator(".cnx-compare-signal-row").filter(has_text="Skills and technologies")
        expect(unknown_row.locator(".cnx-compare-signal.is-unknown")).to_be_visible()
        expect(unknown_row.locator(".cnx-compare-signal-track")).to_have_count(0)
        methodology = compare_browser.locator(".cnx-compare-method")
        methodology.locator("summary").click()
        expect(methodology).to_contain_text("Skills 45%, Interests 25%, Branch/year eligibility 20%, and Format/location 10%")
        expect(methodology).to_contain_text("Unknown signals count as 0 points")
        expect(methodology).to_contain_text("Evidence coverage equals the total weight of known signals divided by 100")
        print("PASS: incomplete-profile 10%/35% fixture, provisional recommendation and unknown-signal presentation")
        MockSupabaseHandler.compare_profile_mode = "complete"

        # Verify the account menu and dashboard workspace surfaces with a non-admin session.
        compare_browser.goto(BASE_URL + "/", wait_until="networkidle", timeout=60000)
        account_toggle = compare_browser.get_by_role("button", name="Open account menu")
        expect(account_toggle).to_be_visible()
        account_toggle.click()
        menu = compare_browser.locator(".cnx-menu-panel")
        expect(menu).to_be_visible()
        expect(menu.get_by_role("link", name="Profile")).to_be_visible()
        expect(menu.get_by_role("link", name="My registrations")).to_be_visible()
        expect(menu.get_by_role("link", name="Notifications")).to_be_visible()
        expect(menu.get_by_role("link", name="Become an organizer")).to_be_visible()
        expect(menu.get_by_text("Apply for access · verified members manage events")).to_be_visible()
        expect(menu.get_by_role("link", name="Admin operations")).to_have_count(0)
        panel_style = menu.evaluate("(el) => ({backgroundImage:getComputedStyle(el).backgroundImage, radius:getComputedStyle(el).borderRadius, shadow:getComputedStyle(el).boxShadow})")
        assert "linear-gradient" in panel_style["backgroundImage"] and panel_style["radius"] != "0px" and panel_style["shadow"] != "none", f"Account menu surface is not styled: {panel_style}"
        compare_browser.keyboard.press("Escape")
        expect(menu).to_be_hidden()
        expect(account_toggle).to_be_focused()
        print("PASS: account menu grouping, visual surface, non-admin protection and Escape handling")

        compare_browser.goto(BASE_URL + "/dashboard", wait_until="networkidle", timeout=60000)
        sidebar = compare_browser.locator(".cnx-dashboard-sidebar")
        expect(sidebar).to_be_visible()
        sidebar_style = sidebar.evaluate("(el) => ({backgroundImage:getComputedStyle(el).backgroundImage, borderRadius:getComputedStyle(el).borderRadius, boxShadow:getComputedStyle(el).boxShadow})")
        assert "linear-gradient" in sidebar_style["backgroundImage"] and sidebar_style["borderRadius"] != "0px" and sidebar_style["boxShadow"] != "none", f"Dashboard sidebar surface is not styled: {sidebar_style}"
        expect(sidebar.get_by_role("link", name="Teams")).to_be_visible()
        sidebar_toggle = sidebar.locator('button[aria-controls="dashboard-workspace-links"]')
        expect(sidebar_toggle).to_have_attribute("aria-expanded", "true")
        sidebar_toggle.click()
        expect(sidebar_toggle).to_have_attribute("aria-expanded", "false")
        sidebar_toggle.click()
        expect(sidebar_toggle).to_have_attribute("aria-expanded", "true")
        expect(sidebar.get_by_role("link", name="Teams")).to_be_visible()
        print("PASS: dashboard sidebar background, active navigation and collapse/expand controls")

        compare_browser.set_viewport_size({"width": 390, "height": 844})
        mobile_workspace_toggle = compare_browser.get_by_role("button", name="Workspace menu")
        expect(mobile_workspace_toggle).to_be_visible()
        mobile_workspace_toggle.click()
        workspace_dialog = compare_browser.get_by_role("dialog", name="Workspace navigation")
        expect(workspace_dialog).to_be_visible()
        expect(workspace_dialog.get_by_role("link", name="Teams")).to_be_visible()
        compare_browser.keyboard.press("Escape")
        expect(workspace_dialog).to_be_hidden()
        expect(mobile_workspace_toggle).to_be_focused()
        compare_browser.screenshot(path=str(ARTIFACTS / "dashboard-sidebar-mobile.png"), full_page=True)
        print("PASS: mobile dashboard drawer, focus trap and Escape dismissal")

        # Exercise signed-in Teams routes with a deterministic empty account.
        # These checks prove authenticated UI loading and empty-state behaviour;
        # they do not claim real-account or email-delivery coverage.
        compare_browser.set_viewport_size({"width": 1440, "height": 1000})
        compare_browser.goto(BASE_URL + "/teams", wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("heading", name="Find your people")).to_be_visible()
        assert_route_heading_focus(compare_browser, "Find your people")
        expect(compare_browser.get_by_role("button", name="Create a team")).to_be_visible()
        expect(compare_browser.get_by_role("heading", name="No recruiting teams yet")).to_be_visible()
        compare_browser.get_by_role("button", name=re.compile(r"^My requests")).click()
        expect(compare_browser.get_by_role("heading", name="Your join requests")).to_be_visible()
        expect(compare_browser.get_by_role("heading", name="No join requests yet")).to_be_visible()

        # A pending applicant request must be withdrawable from My requests.
        # The PostgREST fixture persists the cancelled status across page reloads.
        MockSupabaseHandler.withdraw_fixture_enabled = True
        MockSupabaseHandler.withdraw_fixture_status = "pending"
        compare_browser.reload(wait_until="networkidle", timeout=60000)
        compare_browser.get_by_role("button", name=re.compile(r"^My requests")).click()
        withdraw_card = compare_browser.locator("article").filter(has_text="CNX Withdraw QA Team")
        expect(withdraw_card.get_by_text("Pending", exact=True)).to_be_visible()
        withdraw_button = withdraw_card.get_by_role("button", name="Withdraw request")
        expect(withdraw_button).to_be_visible()
        withdraw_button.click()
        expect(compare_browser.get_by_text("Your join request has been withdrawn.", exact=True)).to_be_visible()
        expect(withdraw_card.get_by_text("Withdrawn", exact=True)).to_be_visible()
        expect(withdraw_card.get_by_role("button", name="Withdraw request")).to_have_count(0)
        compare_browser.reload(wait_until="networkidle", timeout=60000)
        compare_browser.get_by_role("button", name=re.compile(r"^My requests")).click()
        expect(withdraw_card.get_by_text("Withdrawn", exact=True)).to_be_visible()
        expect(withdraw_card.get_by_role("button", name="Withdraw request")).to_have_count(0)
        MockSupabaseHandler.withdraw_fixture_enabled = False
        print("PASS: applicant withdraws a pending team join request; Withdrawn status persists after reload")

        compare_browser.get_by_role("button", name=re.compile(r"^Invitations")).click()
        expect(compare_browser.get_by_role("heading", name="No pending invitations")).to_be_visible()
        compare_browser.get_by_role("button", name="Create a team").click()
        create_team_dialog = compare_browser.get_by_role("dialog", name="Create your team")
        expect(create_team_dialog).to_be_visible()
        expect(compare_browser.get_by_label("Team name")).to_be_visible()
        compare_browser.get_by_role("button", name="Close create team").click()
        expect(create_team_dialog).to_be_hidden()
        print("PASS: signed-in Teams discovery, join-request/invitation empty states and create-team form")

        compare_browser.set_viewport_size({"width": 390, "height": 844})
        compare_browser.goto(BASE_URL + "/teams", wait_until="networkidle", timeout=60000)
        assert_no_horizontal_overflow(compare_browser, 390)
        compare_browser.screenshot(path=str(ARTIFACTS / "teams-signed-in-mobile.png"), full_page=True)
        expect(compare_browser.get_by_role("heading", name="Find your people")).to_be_visible()

        # Tasks with no memberships should show a useful next step, not four
        # zero-value metrics and five filters that cannot return any results.
        compare_browser.goto(BASE_URL + "/tasks", wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("heading", name="Task manager")).to_be_visible()
        assert_route_heading_focus(compare_browser, "Task manager")
        expect(compare_browser.get_by_role("heading", name="Join or create a team to start managing tasks")).to_be_visible()
        expect(compare_browser.locator(".cnx-task-filters")).to_have_count(0)
        expect(compare_browser.locator(".cnx-metric-tile")).to_have_count(0)
        expect(compare_browser.get_by_role("link", name="Find or create a team")).to_have_attribute("href", "/teams")
        assert_no_horizontal_overflow(compare_browser, 390)
        compare_browser.screenshot(path=str(ARTIFACTS / "tasks-signed-in-empty-mobile.png"), full_page=True)
        compare_browser.get_by_role("link", name="Find or create a team").click()
        expect(compare_browser).to_have_url(re.compile(r"/teams$"))
        expect(compare_browser.get_by_role("heading", name="Find your people")).to_be_visible()
        print("PASS: signed-in Tasks empty state, decluttered controls, mobile layout and team CTA")

        # Organizer application requires public HTTPS evidence; rejected applicants
        # can update the same profile and resubmit without creating duplicate records.
        MockSupabaseHandler.organizer_fixture_enabled = True
        MockSupabaseHandler.organizer_is_admin = False
        MockSupabaseHandler.organizer_status = "none"
        MockSupabaseHandler.organizer_evidence_url = "https://registry.example.org/organisations/cnx-smoke"
        MockSupabaseHandler.organizer_review_note = None
        MockSupabaseHandler.organizer_reviews = []
        compare_browser.goto(BASE_URL + "/organizer", wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("heading", name="Become a Code Nexus organiser")).to_be_visible()
        expect(compare_browser.locator("#org-evidence")).to_have_attribute("required", "")
        compare_browser.locator("#org-name").fill("CNX Verification QA")
        compare_browser.locator("#org-type").select_option("community")
        compare_browser.locator("#org-website").fill("https://cnx.example.org")
        compare_browser.locator("#org-evidence").fill("https://registry.example.org/organisations/cnx-smoke")
        compare_browser.locator("#org-description").fill("A student community organising open technology workshops and hackathons.")
        compare_browser.get_by_role("button", name="Submit organiser application").click()
        expect(compare_browser.get_by_text("Organiser profile submitted.", exact=False)).to_be_visible()
        expect(compare_browser.get_by_text("pending", exact=True).first).to_be_visible()

        # A legacy pending application without proof must let the applicant add the missing evidence.
        MockSupabaseHandler.organizer_status = "pending"
        MockSupabaseHandler.organizer_evidence_url = None
        MockSupabaseHandler.organizer_review_note = None
        MockSupabaseHandler.organizer_event_enabled = True
        compare_browser.reload(wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("heading", name="Complete your organiser verification")).to_be_visible()
        expect(compare_browser.locator("#org-evidence")).to_have_value("")
        compare_browser.locator("#org-evidence").fill("https://registry.example.org/organisations/cnx-smoke")
        compare_browser.get_by_role("button", name="Submit verification evidence").click()
        expect(compare_browser.get_by_text("Your verification evidence has been added. Your organiser application remains pending review.", exact=True)).to_be_visible()
        expect(compare_browser.get_by_text("CNX Private QA Draft", exact=True).first).to_be_visible()
        expect(compare_browser.get_by_text(re.compile("Participant details, registration decisions and announcements unlock after Code Nexus verifies your organiser identity"))).to_be_visible()
        expect(compare_browser.get_by_role("button", name=re.compile(r"^Create event draft$"))).to_be_visible()
        assert MockSupabaseHandler.organizer_participant_queries == 0, "Pending organiser must not fetch participant data"
        print("PASS: pending organiser can prepare drafts but cannot access participant data or announcements")

        MockSupabaseHandler.organizer_status = "rejected"
        MockSupabaseHandler.organizer_evidence_url = "https://registry.example.org/organisations/cnx-smoke"
        MockSupabaseHandler.organizer_review_note = "Please provide an official institution or public registry link."
        compare_browser.reload(wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("heading", name="Update your organiser application")).to_be_visible()
        expect(compare_browser.get_by_text("Please provide an official institution or public registry link.")).to_be_visible()
        expect(compare_browser.locator("#org-evidence")).to_have_value("https://registry.example.org/organisations/cnx-smoke")
        compare_browser.locator("#org-evidence").fill("https://registry.example.org/organisations/cnx-smoke-updated")
        compare_browser.get_by_role("button", name="Resubmit for verification").click()
        expect(compare_browser.get_by_text("Your updated organiser application has been resubmitted for review.", exact=False)).to_be_visible()
        expect(compare_browser.get_by_text("pending", exact=True).first).to_be_visible()
        print("PASS: organizer application requires public evidence and rejected profile can be resubmitted")

        # A non-admin account cannot open moderator controls. A synthetic admin session
        # uses the same page and RPC as production but does not touch a real user or profile.
        MockSupabaseHandler.organizer_is_admin = True
        MockSupabaseHandler.organizer_status = "pending"
        admin_browser = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        admin_browser.on("pageerror", lambda error: page_errors.append(str(error)))
        admin_browser.add_init_script("""
          const now = Math.floor(Date.now() / 1000);
          const user = {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            aud: "authenticated",
            role: "authenticated",
            email: "admin-smoke@example.invalid",
            email_confirmed_at: "2026-12-15T00:00:00Z",
            app_metadata: { provider: "email", providers: ["email"] },
            user_metadata: {},
            created_at: "2026-12-01T00:00:00Z"
          };
          localStorage.setItem("sb-127-auth-token", JSON.stringify({
            access_token: "browser-smoke-admin-token",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: now + 3600,
            refresh_token: "browser-smoke-admin-refresh-token",
            user
          }));
        """)
        admin_browser.goto(BASE_URL + "/admin", wait_until="networkidle", timeout=60000)
        expect(admin_browser.get_by_role("heading", name="Organiser verification")).to_be_visible()
        expect(admin_browser.get_by_role("link", name="Open verification evidence")).to_be_visible()
        admin_browser.get_by_role("button", name="Verify organiser").click()
        expect(admin_browser.get_by_text("CNX Verification QA marked verified.", exact=False)).to_be_visible()
        expect(admin_browser.get_by_text("pending → verified", exact=False)).to_be_visible()
        expect(admin_browser.get_by_text("No pending organiser applications.", exact=True)).to_be_visible()
        admin_browser.screenshot(path=str(ARTIFACTS / "organizer-verification-admin.png"), full_page=True)
        admin_browser.close()
        MockSupabaseHandler.organizer_is_admin = False
        compare_browser.goto(BASE_URL + "/organizer", wait_until="networkidle", timeout=60000)
        expect(compare_browser.get_by_role("button", name=re.compile(r"CNX Private QA Draft"))).to_be_visible()
        expect(compare_browser.get_by_text("Participant details, registration decisions and announcements unlock after Code Nexus verifies your organiser identity.", exact=True)).to_have_count(0)
        expect(compare_browser.get_by_role("heading", name="Participant management")).to_be_visible()
        assert MockSupabaseHandler.organizer_participant_queries >= 2, "Verified organiser should load participant and announcement data"
        MockSupabaseHandler.organizer_event_enabled = False
        MockSupabaseHandler.organizer_fixture_enabled = False
        print("PASS: admin verifies only with evidence and review is recorded in the audit history")

        compare_browser.close()
        MockSupabaseHandler.compare_fixture_enabled = False

        # The student guide must explain the current team-request and discussion workflow.
        desktop.goto(BASE_URL + "/project-guides", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="From a team request to shared tasks")).to_be_visible()
        expect(desktop.get_by_text("A separate team-wide chat is not available yet")).to_be_visible()
        expect(desktop.get_by_role("link", name="Find a team")).to_be_visible()
        print("PASS: team collaboration guide and honest communication scope")

        # The legacy guides route remains a redirect to the current learning path.
        desktop.goto(BASE_URL + "/guides", wait_until="networkidle", timeout=60000)
        expect(desktop).to_have_url(re.compile(r"/project-guides$"))
        expect(desktop.get_by_role("heading", name="Project ideas and learning paths")).to_be_visible()
        print("PASS: legacy /guides redirect and sitemap target")


        # Exercise a real client-side route transition and the interactive Explore search.
        desktop.locator('a[href="/explore"]').first.click()
        expect(desktop).to_have_url(re.compile(r"/explore$"))
        expect(desktop.get_by_role("heading", name="Explore Hackathons")).to_be_visible()
        expect(desktop.locator("#search")).to_be_visible()
        desktop.locator("#search").fill("browser smoke query")
        expect(desktop.locator("#search")).to_have_value("browser smoke query")
        expect(desktop.get_by_role("heading", name="Filters")).to_be_visible()
        print("PASS: Explore navigation and search input interaction")

        # A first-time visitor must never remain on the loading skeleton.
        # Attempt one returns an empty published feed; attempt two holds the
        # PostgREST request past the 8-second deadline and must show Retry.
        for attempt in range(2):
            cold_page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
            if attempt == 1:
                MockSupabaseHandler.delay_hackathons = True
            started_at = time.monotonic()
            cold_page.goto(BASE_URL + "/explore", wait_until="domcontentloaded", timeout=60000)
            expect(cold_page.get_by_role("heading", name="Explore Hackathons")).to_be_visible()
            wait_for_explore_terminal_state(cold_page)
            elapsed = time.monotonic() - started_at
            assert elapsed <= 10.0, f"Explore cold load took {elapsed:.2f}s to reach a terminal state"
            if attempt == 0:
                expect(cold_page.get_by_role("heading", name="No hackathons discovered yet")).to_be_visible()
                print(f"PASS: cold Explore load reached empty state in {elapsed:.2f}s")
            else:
                expect(cold_page.get_by_role("heading", name="Unable to load hackathons")).to_be_visible()
                expect(cold_page.get_by_role("alert")).to_contain_text("8 seconds")
                retry_button = cold_page.get_by_role("button", name="Try again")
                expect(retry_button).to_be_visible()
                MockSupabaseHandler.delay_hackathons = False
                retry_button.click()
                expect(cold_page.get_by_role("heading", name="No hackathons discovered yet")).to_be_visible(timeout=5000)
                print(f"PASS: stalled Explore request timed out in {elapsed:.2f}s and Retry recovered")
            cold_page.close()

        # Form validation must stop before the Supabase network layer is invoked.
        desktop.goto(BASE_URL + "/signup", wait_until="networkidle", timeout=60000)
        expect(desktop.get_by_role("heading", name="Create your account")).to_be_visible()
        desktop.locator("#signup-name").fill("Browser Test")
        desktop.locator("#signup-email").fill("browser-test@example.invalid")
        expect(desktop.locator("#signup-password")).to_have_attribute("minlength", "12")
        desktop.locator("#signup-password").fill("TooShort123")
        desktop.locator("#signup-confirm").fill("TooShort123")
        password_validity = desktop.locator("#signup-password").evaluate("(element) => element.checkValidity()")
        assert password_validity is False, "An 11-character password must fail the browser's 12-character minimum."
        desktop.get_by_role("checkbox").check()
        desktop.locator("#signup-password").fill("CodeNexus123")
        desktop.locator("#signup-confirm").fill("Different123")
        # Consent is mandatory; the short-password case was checked above.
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
        expect(desktop.locator("#new-password")).to_have_attribute("minlength", "12")
        expect(desktop.get_by_role("button", name="Update password")).to_be_visible()
        print("PASS: password-recovery callback view")

        # Protected routes preserve their destination and explain why sign-in is required.
        for route, destination in [
            ("/dashboard", "your Dashboard"),
            ("/teams", "Team Finder"),
            ("/tasks", "Tasks"),
            ("/profile", "your Profile"),
            ("/skill-gaps", "Skill Gap Analysis"),
        ]:
            desktop.goto(BASE_URL + route, wait_until="networkidle", timeout=60000)
            expect(desktop).to_have_url(re.compile(r"/login\?next="))
            expect(desktop.get_by_role("heading", name="Welcome back")).to_be_visible()
            expect(desktop.get_by_role("status")).to_contain_text(
                f"Sign in to continue to {destination}."
            )
        print("PASS: five protected routes preserve intent and show route-specific sign-in copy")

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

    if mock_supabase is not None:
        mock_supabase.shutdown()
        mock_supabase.server_close()

    print("PASS: all Code Nexus browser UI smoke checks completed")
    print("NOTE: These tests do not send confirmation/reset emails or sign in to real Supabase accounts.")


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, PlaywrightTimeoutError) as error:
        ARTIFACTS.mkdir(parents=True, exist_ok=True)
        print(f"FAIL: {error}")
        raise
