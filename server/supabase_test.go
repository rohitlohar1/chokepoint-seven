package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestSupabaseAdapterAuthenticatesAndUsesExpectedRevisions(t *testing.T) {
	calls := 0
	store := &supabaseStore{url: "https://project.supabase.co", key: "private-service-role"}
	store.client = &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("apikey") != store.key {
			t.Fatal("database key missing")
		}
		payload := "true"
		status := 200
		switch r.URL.Path {
		case "/auth/v1/user":
			if r.Header.Get("Authorization") != "Bearer actual-user-jwt" {
				t.Fatal("user token was not verified")
			}
			payload = `{"id":"verified-user"}`
		case "/rest/v1/rpc/relay_commit":
			if r.Header.Get("Authorization") != "Bearer "+store.key {
				t.Fatal("database request used a public key")
			}
			var input map[string]json.RawMessage
			if json.NewDecoder(r.Body).Decode(&input) != nil || string(input["p_revision"]) != "8" || string(input["p_notify"]) != "true" {
				t.Fatal("CAS parameters missing")
			}
			payload = "false"
		case "/rest/v1/rpc/relay_allow":
			payload = "false"
		case "/rest/v1/relay_rooms":
			payload = `[{"revision":9,"expires_at":"` + time.Now().Add(time.Hour).UTC().Format(time.RFC3339) + `","state":{"roomId":"TEST","currentTurn":2,"history":[],"pending":{},"hashes":{},"players":[{}]}}]`
		default:
			t.Fatal("unexpected request", r.URL.Path)
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(payload)), Header: make(http.Header)}, nil
	})}
	ctx := context.Background()
	user, err := store.user(ctx, "actual-user-jwt")
	if err != nil || user != "verified-user" {
		t.Fatal(user, err)
	}
	if ok, err := store.commit(ctx, &Room{ID: "TEST"}, 8, "", true); err != nil || ok {
		t.Fatal("stale version accepted", err)
	}
	if ok, err := store.allow(ctx, "request", "hashed-ip"); err != nil || ok {
		t.Fatal("rejected limit accepted", err)
	}
	room, err := store.load(ctx, "TEST")
	if err != nil || room.Revision != 9 {
		t.Fatal(room, err)
	}
	if calls != 4 {
		t.Fatal(calls)
	}
}
func TestSupabaseErrorsFailClosedWithoutLeakingServiceDetails(t *testing.T) {
	store := &supabaseStore{url: "https://project.supabase.co", key: "secret", client: &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 503, Body: io.NopCloser(strings.NewReader(`{"message":"secret database credentials and SQL internals"}`)), Header: make(http.Header)}, nil
	})}}
	if ok, err := store.allow(context.Background(), "request", "ip"); ok || err == nil || strings.Contains(err.Error(), "credentials") {
		t.Fatal("upstream error leaked or allowed traffic", err)
	}
}
