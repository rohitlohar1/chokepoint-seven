package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type supabaseStore struct {
	url, key string
	client   *http.Client
}

func (s *supabaseStore) request(ctx context.Context, method, path, bearer string, input, output any) error {
	var body io.Reader
	if input != nil {
		raw, err := json.Marshal(input)
		if err != nil {
			return err
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, s.url+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("apikey", s.key)
	if bearer == "" {
		bearer = s.key
	}
	req.Header.Set("Authorization", "Bearer "+bearer)
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		return errors.New("Supabase request failed")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024+1))
	if err != nil || len(raw) > 2*1024*1024 {
		return errors.New("Invalid Supabase response")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if strings.HasPrefix(path, "/auth/") && (resp.StatusCode == 401 || resp.StatusCode == 403) {
			return reject(401, "Your sign-in expired; reconnect")
		}
		var result struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(raw, &result)
		if strings.HasPrefix(path, "/rest/v1/rpc/relay_commit") && (result.Message == "Room creation rate exceeded" || result.Message == "Room capacity reached") {
			return reject(429, result.Message)
		}
		return fmt.Errorf("Supabase returned status %d", resp.StatusCode)
	}
	if output != nil && json.Unmarshal(raw, output) != nil {
		return errors.New("Malformed Supabase response")
	}
	return nil
}
func (s *supabaseStore) load(ctx context.Context, id string) (*storedRoom, error) {
	var rows []struct {
		Revision int64     `json:"revision"`
		State    *Room     `json:"state"`
		Expires  time.Time `json:"expires_at"`
	}
	err := s.request(ctx, "GET", "/rest/v1/relay_rooms?room_id=eq."+url.QueryEscape(id)+"&select=revision,state,expires_at", "", nil, &rows)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 || !time.Now().Before(rows[0].Expires) {
		return nil, nil
	}
	r := rows[0].State
	if r == nil || r.ID != id || r.Turn < 1 || r.Turn > effectiveMaxTurns(r) || len(r.History) > 50 || r.Pending == nil || r.Hashes == nil || len(r.Players) < 1 || len(r.Players) > 4 {
		return nil, errors.New("Invalid stored room")
	}
	r.Expiry = rows[0].Expires
	return &storedRoom{Revision: rows[0].Revision, State: r}, nil
}

// Rules are immutable and loaded only for joining/replaying, not heartbeats.
func (s *supabaseStore) rules(ctx context.Context, id string) (json.RawMessage, error) {
	var rows []struct {
		Rules json.RawMessage `json:"rules"`
	}
	err := s.request(ctx, "GET", "/rest/v1/relay_rules?room_id=eq."+url.QueryEscape(id)+"&select=rules", "", nil, &rows)
	if err != nil {
		return nil, err
	}
	if len(rows) != 1 || len(rows[0].Rules) == 0 {
		return nil, errors.New("Room rules unavailable")
	}
	return rows[0].Rules, nil
}
func (s *supabaseStore) commit(ctx context.Context, r *Room, revision int64, creator string, notify bool) (bool, error) {
	var result bool
	err := s.request(ctx, "POST", "/rest/v1/rpc/relay_commit", "", map[string]any{"p_room": r.ID, "p_revision": revision, "p_state": r, "p_creator": creator, "p_notify": notify}, &result)
	return result, err
}
func (s *supabaseStore) allow(ctx context.Context, kind, key string) (bool, error) {
	var result bool
	err := s.request(ctx, "POST", "/rest/v1/rpc/relay_allow", "", map[string]string{"p_kind": kind, "p_key": key}, &result)
	return result, err
}
func (s *supabaseStore) user(ctx context.Context, bearer string) (string, error) {
	var result struct {
		ID string `json:"id"`
	}
	err := s.request(ctx, "GET", "/auth/v1/user", bearer, nil, &result)
	if err != nil {
		return "", err
	}
	if result.ID == "" {
		return "", reject(401, "Sign in to join a room")
	}
	return result.ID, nil
}
func (s *supabaseStore) due(ctx context.Context) ([]string, error) {
	var rows []struct {
		ID string `json:"room_id"`
	}
	path := "/rest/v1/relay_rooms?select=room_id&deadline_at=lte." + url.QueryEscape(time.Now().UTC().Format(time.RFC3339Nano)) + "&expires_at=gt." + url.QueryEscape(time.Now().UTC().Format(time.RFC3339Nano)) + "&order=deadline_at.asc&limit=16"
	if err := s.request(ctx, "GET", path, "", nil, &rows); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	return ids, nil
}
func (s *supabaseStore) health(ctx context.Context) error {
	var rows []any
	return s.request(ctx, "GET", "/rest/v1/relay_rooms?select=room_id&limit=0", "", nil, &rows)
}
