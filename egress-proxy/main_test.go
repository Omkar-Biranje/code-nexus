package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const testProxyToken = "test-only-proxy-token-with-more-than-32-characters"

type staticResolver struct {
	ips   []net.IPAddr
	calls atomic.Int32
}

func (r *staticResolver) LookupIPAddr(_ context.Context, host string) ([]net.IPAddr, error) {
	r.calls.Add(1)
	if host != "events.example.test" && host != "redirect.example.test" {
		return nil, context.DeadlineExceeded
	}
	return r.ips, nil
}

func TestFetchPinsResolvedIPAndPreservesTLSHostname(t *testing.T) {
	var sawExpectedHost atomic.Bool
	var sawExpectedAuthorization atomic.Bool
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawExpectedHost.Store(r.Host == "events.example.test")
		sawExpectedAuthorization.Store(r.Header.Get("Authorization") == "Bearer source-key-only-for-test")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = io.WriteString(w, "{\"events\":[{\"title\":\"Real source response\"}]}")
	}))
	defer upstream.Close()

	target := "https://events.example.test/feed"
	resolver := &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}}
	p := newEgressProxy(proxyConfig{
		token:          testProxyToken,
		allowedHosts:   map[string]struct{}{"events.example.test": {}},
		resolver:       resolver,
		minHostSpacing: 0,
		maxConcurrent:  2,
		rootCAs:        roots,
		testDialPort:   strconv.Itoa(upstream.Listener.Addr().(*net.TCPAddr).Port),
		allowSameHostRedirects: true,
		// Test-only override allows a loopback TLS listener to exercise pinning.
		// Production always uses isPublicIP.
		isPublicIP: func(ip net.IP) bool { return ip.Equal(net.ParseIP("127.0.0.1")) },
	})

	input := testFetchRequest(target, "json", 1024)
	input.Authorization = "Bearer source-key-only-for-test"
	response := callProxy(t, p, input, testProxyToken)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	if got := response.Header().Get("Content-Type"); !strings.HasPrefix(got, "application/json") {
		t.Fatalf("unexpected content type: %q", got)
	}
	if !strings.Contains(response.Body.String(), "Real source response") {
		t.Fatalf("unexpected body: %s", response.Body.String())
	}
	if !sawExpectedHost.Load() {
		t.Fatal("upstream did not receive the original hostname in the Host header")
	}
	if !sawExpectedAuthorization.Load() {
		t.Fatal("upstream did not receive the source bearer key")
	}
	if resolver.calls.Load() != 1 {
		t.Fatalf("expected exactly one DNS lookup, got %d", resolver.calls.Load())
	}
}

func TestFetchRejectsMissingOrIncorrectProxyToken(t *testing.T) {
	p := testProxy()
	for _, token := range []string{"", "wrong-token"} {
		response := callProxy(t, p, testFetchRequest("https://events.example.test/events", "json", 1024), token)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("token %q: expected 401, got %d", token, response.Code)
		}
	}
}

func TestFetchRejectsUnsafeURLAndHostAllowlist(t *testing.T) {
	p := testProxy()
	cases := []struct {
		name string
		url  string
		host string
	}{
		{name: "http scheme", url: "http://events.example.test/feed", host: "events.example.test"},
		{name: "URL credentials", url: "https://user:pass@events.example.test/feed", host: "events.example.test"},
		{name: "secret query", url: "https://events.example.test/feed?api_key=leak", host: "events.example.test"},
		{name: "non-standard port", url: "https://events.example.test:8443/feed", host: "events.example.test"},
		{name: "server allowlist mismatch", url: "https://other.example.test/feed", host: "other.example.test"},
		{name: "request allowlist mismatch", url: "https://events.example.test/feed", host: "other.example.test"},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			input := testFetchRequest(test.url, "json", 1024)
			input.AllowedHosts = []string{test.host}
			response := callProxy(t, p, input, testProxyToken)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("expected 400, got %d: %s", response.Code, response.Body.String())
			}
		})
	}
}

func TestFetchRejectsPrivateDNSAnswerBeforeDial(t *testing.T) {
	resolver := &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}}
	p := newEgressProxy(proxyConfig{
		token:          testProxyToken,
		allowedHosts:   map[string]struct{}{"events.example.test": {}},
		resolver:       resolver,
		minHostSpacing: 0,
		maxConcurrent:  1,
	})
	response := callProxy(t, p, testFetchRequest("https://events.example.test/feed", "json", 1024), testProxyToken)
	if response.Code != http.StatusBadGateway {
		t.Fatalf("expected 502 for private DNS, got %d", response.Code)
	}
	if !strings.Contains(response.Body.String(), "source_address_blocked") {
		t.Fatalf("expected blocked-address error, got %s", response.Body.String())
	}
	if resolver.calls.Load() != 1 {
		t.Fatalf("expected one DNS lookup, got %d", resolver.calls.Load())
	}
}

func TestFetchRejectsRedirectInsteadOfFollowingIt(t *testing.T) {
	var redirected atomic.Bool
	redirectTarget := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		redirected.Store(true)
		_, _ = io.WriteString(w, "must not be reached")
	}))
	defer redirectTarget.Close()

	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Location", redirectTarget.URL)
		w.WriteHeader(http.StatusFound)
	}))
	defer upstream.Close()

	target := "https://events.example.test/feed"
	p := testProxyWithLocalTLS(roots, upstream)
	response := callProxy(t, p, testFetchRequest(target, "json", 1024), testProxyToken)
	if response.Code != http.StatusBadGateway {
		t.Fatalf("expected 502 for redirect, got %d: %s", response.Code, response.Body.String())
	}
	if !strings.Contains(response.Body.String(), "source_redirect_blocked") {
		t.Fatalf("expected redirect-blocked response, got %s", response.Body.String())
	}
	if redirected.Load() {
		t.Fatal("proxy followed an upstream redirect")
	}
}

func TestFetchReportsUpstreamStatusWithoutExposingBody(t *testing.T) {
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		w.WriteHeader(http.StatusForbidden)
		_, _ = io.WriteString(w, "private origin response body must not be returned")
	}))
	defer upstream.Close()

	p := testProxyWithLocalTLS(roots, upstream)
	response := callProxy(t, p, testFetchRequest("https://events.example.test/event", "html", 1024), testProxyToken)
	if response.Code != http.StatusBadGateway {
		t.Fatalf("expected safe 502 response, got %d: %s", response.Code, response.Body.String())
	}
	if !strings.Contains(response.Body.String(), "source_upstream_status_403") {
		t.Fatalf("expected numeric upstream status label, got %s", response.Body.String())
	}
	if strings.Contains(response.Body.String(), "private origin response body") {
		t.Fatal("proxy leaked the upstream response body")
	}
}



func TestValidateAcceptsCompleteBoundedRedirectAllowlist(t *testing.T) {
	redirectHosts := make([]string, 65)
	serverRedirectHosts := make(map[string]struct{}, len(redirectHosts))
	for i := range redirectHosts {
		host := fmt.Sprintf("redirect-%02d.example.test", i)
		redirectHosts[i] = host
		serverRedirectHosts[host] = struct{}{}
	}

	input := testFetchRequest("https://events.example.test/start", "html", 1024)
	input.Redirect = "allowlisted"
	input.RedirectAllowedHosts = redirectHosts[:64]
	serverSourceHosts := map[string]struct{}{"events.example.test": {}}

	if _, _, err := validateFetchRequest(input, serverSourceHosts, serverRedirectHosts); err != nil {
		t.Fatalf("expected 64 approved redirect hosts to be accepted: %v", err)
	}

	input.RedirectAllowedHosts = redirectHosts
	if _, _, err := validateFetchRequest(input, serverSourceHosts, serverRedirectHosts); err == nil {
		t.Fatal("expected redirect allowlist above the configured maximum to be rejected")
	}
}

func TestFetchFollowsExplicitlyAllowlistedCrossHostRegistrationRedirect(t *testing.T) {
	var requestCount atomic.Int32
	var authorizationOnRedirect atomic.Bool
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requestCount.Add(1) == 1 {
			http.Redirect(w, r, "https://redirect.example.test/register/event-123", http.StatusFound)
			return
		}
		authorizationOnRedirect.Store(r.Header.Get("Authorization") != "")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<html><title>Registration for the event</title></html>")
	}))
	defer upstream.Close()

	p := newEgressProxy(proxyConfig{
		token: testProxyToken,
		allowedHosts: map[string]struct{}{"events.example.test": {}},
		redirectAllowedHosts: map[string]struct{}{"redirect.example.test": {}},
		resolver: &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}},
		minHostSpacing: 0,
		maxConcurrent: 2,
		rootCAs: roots,
		testDialPort: strconv.Itoa(upstream.Listener.Addr().(*net.TCPAddr).Port),
		allowSameHostRedirects: true,
		isPublicIP: func(ip net.IP) bool { return ip.Equal(net.ParseIP("127.0.0.1")) },
	})
	input := testFetchRequest("https://events.example.test/start", "html", 1024)
	input.Redirect = "allowlisted"
	input.RedirectAllowedHosts = []string{"redirect.example.test"}
	input.Authorization = "Bearer source-api-key"
	response := callProxy(t, p, input, testProxyToken)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200 after approved redirect, got %d: %s", response.Code, response.Body.String())
	}
	if requestCount.Load() != 2 {
		t.Fatalf("expected source and destination requests, got %d", requestCount.Load())
	}
	if got := response.Header().Get("X-CN-Original-URL"); got != "https://events.example.test/start" {
		t.Fatalf("unexpected original URL header: %q", got)
	}
	if got := response.Header().Get("X-CN-Final-URL"); got != "https://redirect.example.test/register/event-123" {
		t.Fatalf("unexpected final URL header: %q", got)
	}
	if authorizationOnRedirect.Load() {
		t.Fatal("source authorization was forwarded to the registration destination")
	}
}

func TestFetchRejectsCrossHostRedirectNotIncludedInRequestAllowlist(t *testing.T) {
	var requestCount atomic.Int32
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		http.Redirect(w, r, "https://redirect.example.test/register/event-123", http.StatusFound)
	}))
	defer upstream.Close()

	p := newEgressProxy(proxyConfig{
		token: testProxyToken,
		allowedHosts: map[string]struct{}{"events.example.test": {}},
		redirectAllowedHosts: map[string]struct{}{"redirect.example.test": {}},
		resolver: &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}},
		minHostSpacing: 0,
		maxConcurrent: 2,
		rootCAs: roots,
		testDialPort: strconv.Itoa(upstream.Listener.Addr().(*net.TCPAddr).Port),
		allowSameHostRedirects: true,
		isPublicIP: func(ip net.IP) bool { return ip.Equal(net.ParseIP("127.0.0.1")) },
	})
	input := testFetchRequest("https://events.example.test/start", "html", 1024)
	input.Redirect = "allowlisted"
	// Deliberately omit redirect.example.test from the per-request allowlist.
	response := callProxy(t, p, input, testProxyToken)
	if response.Code != http.StatusBadRequest || !strings.Contains(response.Body.String(), "source_request_rejected") {
		t.Fatalf("expected missing per-request redirect allowlist to be rejected before fetching, got %d: %s", response.Code, response.Body.String())
	}
	if requestCount.Load() != 0 {
		t.Fatalf("expected invalid redirect policy to be rejected before any network request, got %d requests", requestCount.Load())
	}
}

func TestFetchEnforcesResponseSizeAndContentType(t *testing.T) {
	t.Run("size limit", func(t *testing.T) {
		upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, "{\"payload\":\"this response is too large\"}")
		}))
		defer upstream.Close()

		target := "https://events.example.test/feed"
		p := testProxyWithLocalTLS(roots, upstream)
		response := callProxy(t, p, testFetchRequest(target, "json", 8), testProxyToken)
		if response.Code != http.StatusBadGateway || !strings.Contains(response.Body.String(), "source_response_too_large") {
			t.Fatalf("expected size limit rejection, got %d: %s", response.Code, response.Body.String())
		}
	})

	t.Run("wrong content type", func(t *testing.T) {
		upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, "<html>not a feed</html>")
		}))
		defer upstream.Close()

		target := "https://events.example.test/feed"
		p := testProxyWithLocalTLS(roots, upstream)
		response := callProxy(t, p, testFetchRequest(target, "json", 1024), testProxyToken)
		if response.Code != http.StatusBadGateway || !strings.Contains(response.Body.String(), "source_content_type_rejected") {
			t.Fatalf("expected content-type rejection, got %d: %s", response.Code, response.Body.String())
		}
	})
}


func TestSameHostRedirectsAreDisabledByDefault(t *testing.T) {
	var requestCount atomic.Int32
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		http.Redirect(w, r, "/event-page", http.StatusFound)
	}))
	defer upstream.Close()

	p := newEgressProxy(proxyConfig{
		token:          testProxyToken,
		allowedHosts:   map[string]struct{}{"events.example.test": {}},
		resolver:       &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}},
		minHostSpacing: 0,
		maxConcurrent:  2,
		rootCAs:        roots,
		testDialPort:   strconv.Itoa(upstream.Listener.Addr().(*net.TCPAddr).Port),
		isPublicIP:     func(ip net.IP) bool { return ip.Equal(net.ParseIP("127.0.0.1")) },
	})
	input := testFetchRequest("https://events.example.test/start", "html", 1024)
	input.Redirect = "same_host"
	response := callProxy(t, p, input, testProxyToken)
	if response.Code != http.StatusBadGateway || !strings.Contains(response.Body.String(), "source_redirect_blocked") {
		t.Fatalf("expected redirect to be blocked by default, got %d: %s", response.Code, response.Body.String())
	}
	if requestCount.Load() != 1 {
		t.Fatalf("expected one request without following redirect, got %d", requestCount.Load())
	}
}

func TestFetchFollowsSameHostRedirectForHtml(t *testing.T) {
	var requestCount atomic.Int32
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requestCount.Add(1) == 1 {
			http.Redirect(w, r, "/event-page", http.StatusFound)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<html><title>Redirected event page</title></html>")
	}))
	defer upstream.Close()

	p := testProxyWithLocalTLS(roots, upstream)
	input := testFetchRequest("https://events.example.test/start", "html", 1024)
	input.Redirect = "same_host"
	response := callProxy(t, p, input, testProxyToken)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200 after same-host redirect, got %d: %s", response.Code, response.Body.String())
	}
	if requestCount.Load() != 2 {
		t.Fatalf("expected two same-host requests, got %d", requestCount.Load())
	}
	if !strings.Contains(response.Body.String(), "Redirected event page") {
		t.Fatalf("unexpected final page: %s", response.Body.String())
	}
}

func TestFetchAcceptsHtmlEventPages(t *testing.T) {
	var sawHtmlAccept atomic.Bool
	upstream, roots := newTLSSource(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawHtmlAccept.Store(strings.Contains(r.Header.Get("Accept"), "text/html"))
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<html><head><title>Example Hackathon</title></head><body>Build something useful</body></html>")
	}))
	defer upstream.Close()

	p := testProxyWithLocalTLS(roots, upstream)
	response := callProxy(t, p, testFetchRequest("https://events.example.test/hackathon", "html", 1024), testProxyToken)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200 for HTML page, got %d: %s", response.Code, response.Body.String())
	}
	if !sawHtmlAccept.Load() {
		t.Fatal("proxy did not request HTML content")
	}
	if !strings.Contains(response.Body.String(), "Example Hackathon") {
		t.Fatalf("unexpected HTML response: %s", response.Body.String())
	}
}

func TestHealthAndMethodRestrictions(t *testing.T) {
	p := testProxy()

	health := httptest.NewRecorder()
	p.healthHandler(health, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if health.Code != http.StatusOK || !strings.Contains(health.Body.String(), "\"status\":\"ok\"") {
		t.Fatalf("unexpected health response: %d %s", health.Code, health.Body.String())
	}

	getFetch := httptest.NewRecorder()
	p.fetchHandler(getFetch, httptest.NewRequest(http.MethodGet, "/fetch", nil))
	if getFetch.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected fetch GET to be rejected, got %d", getFetch.Code)
	}
}

func TestIsPublicIPBlocksNonGlobalRanges(t *testing.T) {
	cases := map[string]bool{
		"8.8.8.8":            true,
		"1.1.1.1":            true,
		"10.1.2.3":           false,
		"100.64.0.1":         false,
		"127.0.0.1":          false,
		"169.254.1.1":        false,
		"172.16.0.1":         false,
		"192.168.1.1":        false,
		"192.0.2.1":          false,
		"198.18.0.1":         false,
		"203.0.113.1":        false,
		"224.0.0.1":          false,
		"2606:4700:4700::1111": true,
		"::1":                  false,
		"fc00::1":              false,
		"fe80::1":              false,
		"2001:db8::1":           false,
		"2002::1":               false,
		"ff02::1":               false,
	}
	for value, want := range cases {
		if got := isPublicIP(net.ParseIP(value)); got != want {
			t.Errorf("isPublicIP(%s) = %v, want %v", value, got, want)
		}
	}
}

func TestParseHostAllowlistSupportsExactHostsAndSubdomainEntries(t *testing.T) {
	if _, err := parseHostAllowlist("*example.test"); err == nil {
		t.Fatal("expected malformed wildcard host to be rejected")
	}
	if _, err := parseHostAllowlist("localhost"); err == nil {
		t.Fatal("expected single-label localhost to be rejected")
	}
	hosts, err := parseHostAllowlist("hackalendar.com, brabble.ai, *.devpost.com")
	if err != nil {
		t.Fatalf("unexpected allowlist error: %v", err)
	}
	if len(hosts) != 3 {
		t.Fatalf("expected three host entries, got %d", len(hosts))
	}
	if !hostMatchesAllowlist("brewing-codes-4-0.devpost.com", hosts) {
		t.Fatal("expected event-specific Devpost subdomain to be allowed")
	}
	if hostMatchesAllowlist("devpost.com.attacker.example", hosts) {
		t.Fatal("unexpected suffix match for an unrelated host")
	}
	if hostMatchesAllowlist("devpost.com", hosts) {
		t.Fatal("wildcard must not allow the apex domain")
	}
}

func testProxy() *egressProxy {
	return newEgressProxy(proxyConfig{
		token:          testProxyToken,
		allowedHosts:   map[string]struct{}{"events.example.test": {}},
		resolver:       &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("8.8.8.8")}}},
		minHostSpacing: 0,
		maxConcurrent:  2,
	})
}

func testProxyWithLocalTLS(roots *tls.Config, upstream *httptest.Server) *egressProxy {
	return newEgressProxy(proxyConfig{
		token:          testProxyToken,
		allowedHosts:   map[string]struct{}{"events.example.test": {}},
		resolver:       &staticResolver{ips: []net.IPAddr{{IP: net.ParseIP("127.0.0.1")}}},
		minHostSpacing: 0,
		maxConcurrent:  2,
		rootCAs:               roots,
		testDialPort:          strconv.Itoa(upstream.Listener.Addr().(*net.TCPAddr).Port),
		allowSameHostRedirects: true,
		isPublicIP:            func(ip net.IP) bool { return ip.Equal(net.ParseIP("127.0.0.1")) },
	})
}

func testFetchRequest(target, kind string, maxBytes int64) fetchRequest {
	return fetchRequest{
		URL:          target,
		AllowedHosts: []string{"events.example.test"},
		Kind:         kind,
		MaxBytes:     maxBytes,
		TimeoutMS:    5000,
		Redirect:     "error",
	}
}

func callProxy(t *testing.T, p *egressProxy, input fetchRequest, token string) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/fetch", strings.NewReader(string(body)))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Egress-Proxy-Token", token)
	response := httptest.NewRecorder()
	p.fetchHandler(response, request)
	return response
}

func newTLSSource(t *testing.T, handler http.Handler) (*httptest.Server, *tls.Config) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "events.example.test"},
		DNSNames:     []string{"events.example.test", "redirect.example.test"},
		NotBefore:    time.Now().Add(-time.Minute),
		NotAfter:     time.Now().Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	certificate, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(certificate)
	pair := tls.Certificate{
		Certificate: [][]byte{der},
		PrivateKey:  key,
		Leaf:        certificate,
	}

	server := httptest.NewUnstartedServer(handler)
	server.TLS = &tls.Config{Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS12}
	server.StartTLS()
	t.Cleanup(server.Close)
	return server, &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
}


func TestNormalizedRetryAfter(t *testing.T) {
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	future := now.Add(1500 * time.Millisecond).Format(http.TimeFormat)
	past := now.Add(-time.Second).Format(http.TimeFormat)

	cases := []struct {
		name  string
		value string
		want  string
	}{
		{name: "integer seconds", value: "5", want: "5"},
		{name: "zero seconds", value: "0", want: "0"},
		{name: "http date rounds up", value: future, want: "2"},
		{name: "past date becomes zero", value: past, want: "0"},
		{name: "cap excessive seconds", value: "999999", want: "86400"},
		{name: "invalid header ignored", value: "not-a-date", want: ""},
		{name: "negative seconds ignored", value: "-3", want: ""},
	}

	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if got := normalizedRetryAfter(test.value, now); got != test.want {
				t.Fatalf("normalizedRetryAfter(%q) = %q, want %q", test.value, got, test.want)
			}
		})
	}
}


func TestNormalizedRetryAfter(t *testing.T) {
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	future := now.Add(1500 * time.Millisecond).Format(http.TimeFormat)
	past := now.Add(-time.Second).Format(http.TimeFormat)

	cases := []struct {
		name  string
		value string
		want  string
	}{
		{name: "integer seconds", value: "5", want: "5"},
		{name: "zero seconds", value: "0", want: "0"},
		{name: "http date rounds up", value: future, want: "2"},
		{name: "past date becomes zero", value: past, want: "0"},
		{name: "cap excessive seconds", value: "999999", want: "86400"},
		{name: "invalid header ignored", value: "not-a-date", want: ""},
		{name: "negative seconds ignored", value: "-3", want: ""},
	}

	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if got := normalizedRetryAfter(test.value, now); got != test.want {
				t.Fatalf("normalizedRetryAfter(%q) = %q, want %q", test.value, got, test.want)
			}
		})
	}
}
