package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

func configuredServer(getenv func(string) string) (*Server, error) {
	endpoint := strings.TrimRight(getenv("SUPABASE_URL"), "/")
	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.Path != "" || parsed.Scheme != "https" {
		return nil, errors.New("SUPABASE_URL must be the HTTPS project URL")
	}
	key := getenv("SUPABASE_SERVICE_ROLE_KEY")
	if len(key) < 32 {
		return nil, errors.New("SUPABASE_SERVICE_ROLE_KEY is required; keep it server-side")
	}
	cron := getenv("RELAY_CRON_SECRET")
	if len(cron) < 32 {
		return nil, errors.New("RELAY_CRON_SECRET must contain at least 32 random characters")
	}
	s := &Server{store: &supabaseStore{url: endpoint, key: key, client: &http.Client{Timeout: 8 * time.Second}}, origins: map[string]bool{}, vercel: getenv("VERCEL") == "1", cronSecret: cron, ipSecret: key}
	for _, raw := range strings.Split(getenv("ALLOWED_ORIGINS"), ",") {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		u, e := url.Parse(raw)
		local := u != nil && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1")
		if e != nil || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "https" && !(u.Scheme == "http" && local && !s.vercel)) {
			return nil, errors.New("ALLOWED_ORIGINS must contain exact HTTPS frontend origins (HTTP localhost is allowed locally)")
		}
		s.origins[raw] = true
	}
	if len(s.origins) == 0 {
		return nil, errors.New("ALLOWED_ORIGINS is required")
	}
	return s, nil
}

// Only Vercel deployments trust Vercel's overwritten forwarding header.
func (s *Server) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if s.vercel {
		host = strings.TrimSpace(strings.Split(r.Header.Get("X-Vercel-Forwarded-For"), ",")[0])
	}
	ip := net.ParseIP(host)
	if ip == nil {
		host = "unknown"
	} else if v4 := ip.To4(); v4 != nil {
		host = v4.String()
	} else {
		host = ip.Mask(net.CIDRMask(64, 128)).String() + "/64"
	}
	mac := hmac.New(sha256.New, []byte(s.ipSecret))
	mac.Write([]byte(host))
	return hex.EncodeToString(mac.Sum(nil))
}
func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func writeError(w http.ResponseWriter, err error) {
	var api *apiError
	if !errors.As(err, &api) {
		api = &apiError{503, "Relay storage unavailable; try again shortly", ""}
	}
	if api.status == 429 {
		w.Header().Set("Retry-After", "60")
	}
	writeJSON(w, api.status, map[string]any{"type": "ERROR", "message": api.message, "code": api.code, "retryable": api.status >= 500 || api.status == 429})
}
func (s *Server) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		r = r.WithContext(ctx)
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == "/internal/sweep" {
			if r.Method != "POST" {
				writeError(w, reject(405, "POST required"))
				return
			}
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.cronSecret)) != 1 {
				writeError(w, reject(403, "Forbidden"))
				return
			}
			n, err := s.sweep(r.Context())
			if err != nil {
				writeError(w, err)
				return
			}
			writeJSON(w, 200, map[string]any{"advanced": n})
			return
		}
		origin := r.Header.Get("Origin")
		if origin != "" && !s.origins[origin] {
			writeError(w, reject(403, "Origin not allowed"))
			return
		}
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		if r.Method == "OPTIONS" {
			w.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(204)
			return
		}
		if r.URL.Path != "/" && r.URL.Path != "/health" && r.URL.Path != "/room" {
			http.NotFound(w, r)
			return
		}
		ip := s.clientIP(r)
		allowed, err := s.store.allow(r.Context(), "request", ip)
		if err != nil {
			writeError(w, err)
			return
		}
		if !allowed {
			writeError(w, reject(429, "Request rate exceeded; try later"))
			return
		}
		if r.URL.Path == "/" || r.URL.Path == "/health" {
			if r.Method != "GET" {
				writeError(w, reject(405, "GET required"))
				return
			}
			if err := s.store.health(r.Context()); err != nil {
				writeError(w, err)
				return
			}
			writeJSON(w, 200, map[string]string{"service": "chokepoint-relay", "status": "ok", "storage": "supabase", "transport": "http+supabase-realtime"})
			return
		}
		if r.Method != "POST" {
			writeError(w, reject(405, "POST required"))
			return
		}
		if !strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
			writeError(w, reject(415, "JSON required"))
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxFrame)
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()
		var m Envelope
		if err := dec.Decode(&m); err != nil {
			writeError(w, reject(400, "Invalid command or request exceeds 192 KB"))
			return
		}
		if dec.Decode(&struct{}{}) != io.EOF {
			writeError(w, reject(400, "Send one JSON command"))
			return
		}
		auth := r.Header.Get("Authorization")
		if !strings.HasPrefix(auth, "Bearer ") || len(auth) < 16 || len(auth) > 8192 {
			writeError(w, reject(401, "Sign in to join a room"))
			return
		}
		userID, err := s.store.user(r.Context(), strings.TrimPrefix(auth, "Bearer "))
		if err != nil {
			writeError(w, err)
			return
		}
		allowed, err = s.store.allow(r.Context(), "user", userID)
		if err != nil {
			writeError(w, err)
			return
		}
		if !allowed {
			writeError(w, reject(429, "Player request rate exceeded; try later"))
			return
		}
		result, err := s.command(r.Context(), m, userID, ip)
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, 200, result)
	})
}
