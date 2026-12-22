package main

import (
	"context"
	"crypto/subtle"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultPort            = "8080"
	maxRequestBytes        = 16 << 10
	defaultMaxResponseSize = 1 << 20
	maxResponseSize        = 5 << 20
	defaultTimeout         = 8 * time.Second
	maxTimeout             = 15 * time.Second
	maxAuthorizationLength = 4096
	maxRedirects           = 4
	maxRedirectHostEntries = 64
)

type resolver interface {
	LookupIPAddr(context.Context, string) ([]net.IPAddr, error)
}

type fetchRequest struct {
	URL           string   `json:"url"`
	AllowedHosts  []string `json:"allowedHosts"`
	Kind          string   `json:"kind"`
	MaxBytes      int64    `json:"maxBytes"`
	TimeoutMS     int      `json:"timeoutMs"`
	Accept        string   `json:"accept"`
	Authorization string   `json:"authorization"`
	Redirect             string   `json:"redirect"`
	RedirectAllowedHosts []string `json:"redirectAllowedHosts"`
}

type proxyConfig struct {
	token                  string
	allowedHosts           map[string]struct{}
	redirectAllowedHosts   map[string]struct{}
	resolver               resolver
	minHostSpacing time.Duration
	maxConcurrent  int
	rootCAs        *tls.Config
	isPublicIP     func(net.IP) bool
	testDialPort   string
	allowSameHostRedirects bool
}

type hostRateState struct {
	mu       sync.Mutex
	lastUsed time.Time
}

type egressProxy struct {
	config proxyConfig
	sem    chan struct{}

	rateMu sync.Mutex
	rates  map[string]*hostRateState
}

func main() {
	token := os.Getenv("EGRESS_PROXY_TOKEN")
	if len(token) < 32 {
		log.Fatal("EGRESS_PROXY_TOKEN must contain at least 32 characters")
	}
	hosts, err := parseHostAllowlist(os.Getenv("EGRESS_ALLOWED_HOSTS"))
	if err != nil {
		log.Fatalf("invalid EGRESS_ALLOWED_HOSTS: %v", err)
	}
	redirectHosts, err := parseOptionalHostAllowlist(os.Getenv("EGRESS_REDIRECT_ALLOWED_HOSTS"))
	if err != nil {
		log.Fatalf("invalid EGRESS_REDIRECT_ALLOWED_HOSTS: %v", err)
	}

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = defaultPort
	}
	if _, err := strconv.Atoi(port); err != nil {
		log.Fatal("PORT must be a numeric TCP port")
	}

	p := newEgressProxy(proxyConfig{
		token:                  token,
		allowedHosts:           hosts,
		redirectAllowedHosts:   redirectHosts,
		resolver:               net.DefaultResolver,
		minHostSpacing: time.Second,
		maxConcurrent:  8,
		allowSameHostRedirects: strings.EqualFold(strings.TrimSpace(os.Getenv("EGRESS_ALLOW_SAME_HOST_REDIRECTS")), "true"),
	})
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", p.healthHandler)
	mux.HandleFunc("/fetch", p.fetchHandler)

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      25 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 << 10,
	}

	log.Printf("CODE NEXUS egress proxy listening on :%s with %d source and %d redirect allowlist entries", port, len(hosts), len(redirectHosts))
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal("egress proxy server failed")
	}
}

func newEgressProxy(config proxyConfig) *egressProxy {
	if config.resolver == nil {
		config.resolver = net.DefaultResolver
	}
	if config.minHostSpacing < 0 {
		config.minHostSpacing = 0
	}
	if config.maxConcurrent < 1 {
		config.maxConcurrent = 1
	}
	if config.isPublicIP == nil {
		config.isPublicIP = isPublicIP
	}
	return &egressProxy{
		config: config,
		sem:    make(chan struct{}, config.maxConcurrent),
		rates:  make(map[string]*hostRateState),
	}
}

func (p *egressProxy) healthHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

func (p *egressProxy) fetchHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return
	}
	providedToken := r.Header.Get("X-Egress-Proxy-Token")
	if len(providedToken) != len(p.config.token) ||
		subtle.ConstantTimeCompare([]byte(providedToken), []byte(p.config.token)) != 1 {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	var input fetchRequest
	if err := decoder.Decode(&input); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}

	target, host, err := validateFetchRequest(input, p.config.allowedHosts, p.config.redirectAllowedHosts)
	if err != nil {
		writeError(w, http.StatusBadRequest, "source_request_rejected")
		return
	}

	select {
	case p.sem <- struct{}{}:
		defer func() { <-p.sem }()
	default:
		writeError(w, http.StatusTooManyRequests, "proxy_busy")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), time.Duration(input.TimeoutMS)*time.Millisecond)
	defer cancel()

	if err := p.waitHostSlot(ctx, host); err != nil {
		writeError(w, http.StatusTooManyRequests, "source_rate_limited")
		return
	}
	addresses, err := p.resolvePublicHost(ctx, host)
	if err != nil {
		writeSafeHostError(w, err)
		return
	}

	pinnedMu := &sync.RWMutex{}
	pinnedByHost := map[string][]net.IP{host: addresses}
	transport := p.newPinnedTransport(pinnedByHost, pinnedMu, time.Duration(input.TimeoutMS)*time.Millisecond)
	defer transport.CloseIdleConnections()
	client := &http.Client{
		Transport: transport,
		Timeout:   time.Duration(input.TimeoutMS) * time.Millisecond,
		CheckRedirect: func(next *http.Request, via []*http.Request) error {
			if len(via) > maxRedirects || next.URL.Scheme != "https" ||
				next.URL.User != nil || (next.URL.Port() != "" && next.URL.Port() != "443") ||
				next.URL.Fragment != "" || hasSensitiveQueryKey(next.URL.Query()) {
				return http.ErrUseLastResponse
			}
			redirectHost := normalizeHost(next.URL.Hostname())
			if !validHostname(redirectHost) {
				return http.ErrUseLastResponse
			}

			if redirectHost == host {
				if !p.config.allowSameHostRedirects || (input.Redirect != "same_host" && input.Redirect != "allowlisted") {
					return http.ErrUseLastResponse
				}
			} else {
				if input.Redirect != "allowlisted" ||
					!hostMatchesAllowlist(redirectHost, p.config.redirectAllowedHosts) ||
					!matchesAnyHostPattern(redirectHost, input.RedirectAllowedHosts) {
					return http.ErrUseLastResponse
				}
				// Never forward a source API credential to a different redirect host.
				next.Header.Del("Authorization")
			}

			if err := p.waitHostSlot(next.Context(), redirectHost); err != nil {
				return http.ErrUseLastResponse
			}
			redirectAddresses, resolveErr := p.resolvePublicHost(next.Context(), redirectHost)
			if resolveErr != nil {
				return http.ErrUseLastResponse
			}
			pinnedMu.Lock()
			pinnedByHost[redirectHost] = redirectAddresses
			pinnedMu.Unlock()
			return nil
		},
	}

	upstreamRequest, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		writeError(w, http.StatusBadRequest, "source_request_rejected")
		return
	}
	upstreamRequest.Header.Set("Accept", expectedAccept(input.Kind))
	upstreamRequest.Header.Set("User-Agent", "CODE-NEXUS-Egress/1.0")
	if input.Authorization != "" {
		upstreamRequest.Header.Set("Authorization", input.Authorization)
	}

	response, err := client.Do(upstreamRequest)
	if err != nil {
		writeError(w, http.StatusBadGateway, "source_fetch_failed")
		return
	}
	defer response.Body.Close()

	if response.StatusCode >= 300 && response.StatusCode < 400 {
		writeError(w, http.StatusBadGateway, "source_redirect_blocked")
		return
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		if retryAfter := normalizedRetryAfter(response.Header.Get("Retry-After"), time.Now()); retryAfter != "" {
			w.Header().Set("Retry-After", retryAfter)
		}
		if response.StatusCode == http.StatusTooManyRequests {
			writeError(w, http.StatusTooManyRequests, "source_rate_limited")
			return
		}
		writeError(w, http.StatusBadGateway, "source_upstream_status_"+strconv.Itoa(response.StatusCode))
		return
	}
	if !hasExpectedContentType(response.Header.Get("Content-Type"), input.Kind) {
		writeError(w, http.StatusBadGateway, "source_content_type_rejected")
		return
	}
	if response.ContentLength > input.MaxBytes {
		writeError(w, http.StatusBadGateway, "source_response_too_large")
		return
	}

	body, err := io.ReadAll(io.LimitReader(response.Body, input.MaxBytes+1))
	if err != nil || int64(len(body)) > input.MaxBytes {
		writeError(w, http.StatusBadGateway, "source_response_too_large")
		return
	}

	finalURL := target.String()
	if response.Request != nil && response.Request.URL != nil {
		finalURL = response.Request.URL.String()
	}
	w.Header().Set("Content-Type", response.Header.Get("Content-Type"))
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.Header().Set("X-CN-Original-URL", target.String())
	w.Header().Set("X-CN-Final-URL", finalURL)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (p *egressProxy) resolvePublicHost(ctx context.Context, host string) ([]net.IP, error) {
	answers, err := p.config.resolver.LookupIPAddr(ctx, host)
	if err != nil || len(answers) == 0 {
		return nil, errors.New("source_dns_failed")
	}
	pinned := make([]net.IP, 0, len(answers))
	for _, answer := range answers {
		ip := answer.IP
		if ip == nil || !p.config.isPublicIP(ip) {
			return nil, errors.New("source_address_blocked")
		}
		pinned = append(pinned, append(net.IP(nil), ip...))
	}
	if len(pinned) == 0 {
		return nil, errors.New("source_dns_failed")
	}
	return pinned, nil
}

func writeSafeHostError(w http.ResponseWriter, err error) {
	if err != nil && err.Error() == "source_address_blocked" {
		writeError(w, http.StatusBadGateway, "source_address_blocked")
		return
	}
	writeError(w, http.StatusBadGateway, "source_dns_failed")
}

func validateFetchRequest(input fetchRequest, serverAllowed, serverRedirectAllowed map[string]struct{}) (*url.URL, string, error) {
	if input.Kind != "json" && input.Kind != "xml" && input.Kind != "html" {
		return nil, "", errors.New("unsupported response kind")
	}
	if input.MaxBytes < 1 || input.MaxBytes > maxResponseSize {
		return nil, "", errors.New("response size is outside the allowed range")
	}
	if input.TimeoutMS < 1000 || time.Duration(input.TimeoutMS)*time.Millisecond > maxTimeout {
		return nil, "", errors.New("timeout is outside the allowed range")
	}
	if input.Redirect != "" && input.Redirect != "error" && input.Redirect != "same_host" && input.Redirect != "allowlisted" {
		return nil, "", errors.New("unsupported redirect mode")
	}
	if len(input.RedirectAllowedHosts) > maxRedirectHostEntries {
		return nil, "", errors.New("too many redirect host entries")
	}
	if input.Redirect == "allowlisted" && len(input.RedirectAllowedHosts) == 0 {
		return nil, "", errors.New("allowlisted redirects require an explicit host allowlist")
	}
	if len(input.Authorization) > maxAuthorizationLength ||
		(input.Authorization != "" && !strings.HasPrefix(input.Authorization, "Bearer ")) ||
		strings.ContainsAny(input.Authorization, string([]byte{13, 10})) {
		return nil, "", errors.New("invalid source authorization")
	}
	if len(input.AllowedHosts) == 0 || len(input.AllowedHosts) > 10 {
		return nil, "", errors.New("an exact request host allowlist is required")
	}

	target, err := url.Parse(input.URL)
	if err != nil || target == nil || target.Scheme != "https" || target.Opaque != "" ||
		target.User != nil || target.Fragment != "" || target.Host == "" {
		return nil, "", errors.New("source URL must be an absolute HTTPS URL")
	}
	if target.Port() != "" && target.Port() != "443" {
		return nil, "", errors.New("non-standard source ports are blocked")
	}
	host := normalizeHost(target.Hostname())
	if !validHostname(host) {
		return nil, "", errors.New("source hostname is invalid")
	}
	if hasSensitiveQueryKey(target.Query()) {
		return nil, "", errors.New("credentials must not be placed in source URLs")
	}
	if !hostMatchesAllowlist(host, serverAllowed) {
		return nil, "", errors.New("source host is not in the server allowlist")
	}

	requestAllowsHost := false
	for _, requestedHost := range input.AllowedHosts {
		normalized := normalizeHost(requestedHost)
		if normalized == "" || strings.Contains(normalized, "*") || strings.ContainsAny(requestedHost, "/:@?#") {
			return nil, "", errors.New("request allowlist must contain exact hostnames")
		}
		if normalized == host {
			requestAllowsHost = true
		}
	}
	if !requestAllowsHost {
		return nil, "", errors.New("source host is not in the request allowlist")
	}
	for _, requestedHost := range input.RedirectAllowedHosts {
		if !validHostPattern(requestedHost) || !hostPatternAllowedByServer(requestedHost, serverRedirectAllowed) {
			return nil, "", errors.New("redirect host is not in the server redirect allowlist")
		}
	}
	return target, host, nil
}

func (p *egressProxy) newPinnedTransport(pinnedByHost map[string][]net.IP, pinnedMu *sync.RWMutex, timeout time.Duration) *http.Transport {
	return &http.Transport{
		Proxy:                 nil,
		DisableKeepAlives:     true,
		DisableCompression:    true,
		TLSHandshakeTimeout:   timeout,
		ResponseHeaderTimeout: timeout,
		TLSClientConfig:       p.config.rootCAs,
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			dialHost, port, err := net.SplitHostPort(address)
			if err != nil || port != "443" {
				return nil, errors.New("upstream dial target is not an approved HTTPS host")
			}
			dialHost = normalizeHost(dialHost)
			pinnedMu.RLock()
			addresses := append([]net.IP(nil), pinnedByHost[dialHost]...)
			pinnedMu.RUnlock()
			if len(addresses) == 0 {
				return nil, errors.New("upstream host has no DNS-pinned public addresses")
			}
			dialPort := port
			if p.config.testDialPort != "" {
				dialPort = p.config.testDialPort
			}
			dialer := net.Dialer{Timeout: timeout}
			var lastErr error
			for _, ip := range addresses {
				conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), dialPort))
				if dialErr == nil {
					return conn, nil
				}
				lastErr = dialErr
			}
			if lastErr == nil {
				lastErr = errors.New("no pinned source addresses")
			}
			return nil, lastErr
		},
	}
}

func (p *egressProxy) waitHostSlot(ctx context.Context, host string) error {
	p.rateMu.Lock()
	state := p.rates[host]
	if state == nil {
		state = &hostRateState{}
		p.rates[host] = state
	}
	p.rateMu.Unlock()

	state.mu.Lock()
	defer state.mu.Unlock()
	if !state.lastUsed.IsZero() {
		wait := p.config.minHostSpacing - time.Since(state.lastUsed)
		if wait > 0 {
			timer := time.NewTimer(wait)
			defer timer.Stop()
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-timer.C:
			}
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	state.lastUsed = time.Now()
	return nil
}

func parseHostAllowlist(raw string) (map[string]struct{}, error) {
	hosts := make(map[string]struct{})
	for _, item := range strings.Split(raw, ",") {
		entry := strings.TrimSpace(item)
		if entry == "" {
			continue
		}
		wildcard := strings.HasPrefix(entry, "*.")
		host := normalizeHost(strings.TrimPrefix(entry, "*."))
		if !validHostname(host) || strings.Contains(entry, "*") && !wildcard {
			return nil, fmt.Errorf("hostnames must be exact DNS names or leading subdomain wildcards")
		}
		if wildcard {
			hosts["*."+host] = struct{}{}
		} else {
			hosts[host] = struct{}{}
		}
	}
	if len(hosts) == 0 {
		return nil, errors.New("at least one host is required")
	}
	return hosts, nil
}

func parseOptionalHostAllowlist(raw string) (map[string]struct{}, error) {
	if strings.TrimSpace(raw) == "" {
		return map[string]struct{}{}, nil
	}
	return parseHostAllowlist(raw)
}

func validHostPattern(value string) bool {
	entry := normalizeHost(value)
	if strings.HasPrefix(entry, "*.") {
		return validHostname(strings.TrimPrefix(entry, "*."))
	}
	return validHostname(entry)
}

func hostPatternAllowedByServer(requested string, server map[string]struct{}) bool {
	requested = normalizeHost(requested)
	if _, ok := server[requested]; ok {
		return true
	}
	if strings.HasPrefix(requested, "*.") {
		_, ok := server[requested]
		return ok
	}
	return hostMatchesAllowlist(requested, server)
}

func matchesAnyHostPattern(host string, patterns []string) bool {
	for _, pattern := range patterns {
		if hostMatchesAllowlist(host, map[string]struct{}{normalizeHost(pattern): {}}) {
			return true
		}
	}
	return false
}

func hostMatchesAllowlist(host string, allowed map[string]struct{}) bool {
	if _, ok := allowed[host]; ok {
		return true
	}
	for entry := range allowed {
		if strings.HasPrefix(entry, "*.") {
			suffix := strings.TrimPrefix(entry, "*")
			if strings.HasSuffix(host, suffix) && len(host) > len(suffix) {
				return true
			}
		}
	}
	return false
}

func validHostname(host string) bool {
	if host == "" || len(host) > 253 || net.ParseIP(host) != nil {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if len(label) < 1 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, ch := range label {
			if !(ch >= 'a' && ch <= 'z') && !(ch >= '0' && ch <= '9') && ch != '-' {
				return false
			}
		}
	}
	return strings.Contains(host, ".")
}

func normalizeHost(host string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(host)), ".")
}

func hasSensitiveQueryKey(query url.Values) bool {
	for key := range query {
		k := strings.ToLower(strings.ReplaceAll(strings.ReplaceAll(key, "-", ""), "_", ""))
		for _, marker := range []string{"apikey", "accesstoken", "auth", "clientsecret", "oauth", "password", "secret", "signature", "token"} {
			if strings.Contains(k, marker) {
				return true
			}
		}
	}
	return false
}

func expectedAccept(kind string) string {
	if kind == "json" {
		return "application/json, application/*+json"
	}
	if kind == "html" {
		return "text/html, application/xhtml+xml"
	}
	return "application/rss+xml, application/atom+xml, application/xml, text/xml"
}

func hasExpectedContentType(value, kind string) bool {
	mediaType := strings.ToLower(strings.TrimSpace(strings.SplitN(value, ";", 2)[0]))
	if kind == "json" {
		return mediaType == "application/json" || strings.HasSuffix(mediaType, "+json")
	}
	if kind == "html" {
		return mediaType == "text/html" || mediaType == "application/xhtml+xml"
	}
	return mediaType == "application/rss+xml" || mediaType == "application/atom+xml" ||
		mediaType == "application/xml" || mediaType == "text/xml"
}

func isPublicIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	if v4 := ip.To4(); v4 != nil {
		denied := []string{
			"0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
			"169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
			"192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24",
			"203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4", "192.31.196.0/24",
			"192.52.193.0/24", "192.175.48.0/24",
		}
		addr := netip.AddrFrom4([4]byte{v4[0], v4[1], v4[2], v4[3]})
		for _, block := range denied {
			prefix := netip.MustParsePrefix(block)
			if prefix.Contains(addr) {
				return false
			}
		}
		return true
	}

	v6 := ip.To16()
	if v6 == nil {
		return false
	}
	addr, ok := netip.AddrFromSlice(v6)
	if !ok {
		return false
	}
	allowed := netip.MustParsePrefix("2000::/3")
	if !allowed.Contains(addr) {
		return false
	}
	denied := []string{
		"2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20",
	}
	for _, block := range denied {
		if netip.MustParsePrefix(block).Contains(addr) {
			return false
		}
	}
	return true
}

// normalizedRetryAfter converts an upstream Retry-After value into safe integer seconds.
 // It forwards only valid numeric or HTTP-date values. Values above one day are
 // capped so the downstream ingestion client can decline an in-run retry.
func normalizedRetryAfter(value string, now time.Time) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	if seconds, err := strconv.Atoi(value); err == nil {
		if seconds < 0 {
			return ""
		}
		if seconds > 86400 {
			seconds = 86400
		}
		return strconv.Itoa(seconds)
	}
	retryAt, err := http.ParseTime(value)
	if err != nil {
		return ""
	}
	delay := retryAt.Sub(now)
	if delay < 0 {
		delay = 0
	}
	if delay > 24*time.Hour {
		delay = 24 * time.Hour
	}
	seconds := int(delay / time.Second)
	if delay%time.Second != 0 {
		seconds++
	}
	return strconv.Itoa(seconds)
}

func writeError(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code})
}
