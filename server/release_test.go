package main

import (
	"context"
	"encoding/json"
	"testing"
	"time"
)

func TestReservationRaceAndExpiry(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	host := settings("PRC")
	host.Intent = "HOST"
	host.Simulation = 2
	call(t, s, host, "a")
	m := Envelope{Type: "RESERVE", RoomID: host.RoomID, SessionID: host.SessionID, NationID: "EAR"}
	results := make(chan error, 2)
	for _, u := range []string{"b", "c"} {
		go func(user string) { _, err := s.command(context.Background(), m, user, "ip"); results <- err }(u)
	}
	if (<-results == nil) == (<-results == nil) {
		t.Fatal("expected exactly one reservation")
	}
	b := settings("EAR")
	b.Intent = "JOIN"
	b.Simulation = 2
	if _, err := s.command(context.Background(), b, "d", "ip"); err == nil {
		t.Fatal("bypassed reservation")
	}
	store.rooms[m.RoomID].State.Holds[0].Until = time.Now().Add(-time.Second)
	call(t, s, b, "d")
	if len(store.rooms[m.RoomID].State.Holds) != 0 {
		t.Fatal("stale reservation")
	}
}

func TestHostGraceAndUnattendedPause(t *testing.T) {
	now := time.Now()
	a := &Seat{ID: "a", NationID: "EAR", OfflineAt: now}
	b := &Seat{ID: "b", NationID: "PRC", Ready: true, ConnectedAt: now.Add(-time.Minute), SeenUntil: now.Add(2 * time.Minute)}
	c := &Seat{ID: "c", NationID: "EUF", Ready: true, ConnectedAt: now, SeenUntil: b.SeenUntil}
	r := &Room{Simulation: 2, Status: "WAITING", RequireReady: true, Players: []*Seat{a, c, b}, HostID: a.ID, Turn: 1, Phase: "ORDERS", Cadence: "2M"}
	if electHost(r, now.Add(59*time.Second)) || !electHost(r, now.Add(time.Minute)) || r.HostID != "b" {
		t.Fatal("incorrect succession")
	}
	r.Status = "ACTIVE"
	r.Deadline = now.Add(3 * time.Minute)
	if !catchUp(r, now.Add(24*time.Hour)) || r.Turn != 2 || !r.Paused || !r.Deadline.IsZero() {
		t.Fatal("advanced past unattended phase")
	}
	if _, _, err := process(r, b, Envelope{Type: "RESUME_CLOCK"}, now); err != nil || !r.Deadline.Equal(now.Add(2*time.Minute)) {
		t.Fatal("resume did not supply a full phase")
	}
}

func TestRetirementAndRematchConsent(t *testing.T) {
	a := &Seat{ID: "a", NationID: "EAR"}
	b := &Seat{ID: "b", NationID: "PRC"}
	r := &Room{Simulation: 2, Status: "ACTIVE", Players: []*Seat{a, b}, HostID: a.ID, Turn: 15, Phase: "ORDERS", Cadence: "MANUAL"}
	r.Pending = map[string]json.RawMessage{"EAR": plan("EAR")}
	if _, _, err := process(r, b, Envelope{Type: "RETIRE"}, time.Now()); err != nil || r.Status != "COMPLETE" {
		t.Fatal("retiring player stalled resolution")
	}
	for _, p := range r.Players {
		if _, _, err := process(r, p, Envelope{Type: "REMATCH", Intent: "ROTATE"}, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	if len(r.Rematch.Players) != 2 || r.Rematch.Code == "" || r.Status != "COMPLETE" {
		t.Fatal("rematch mutated original")
	}
	process(r, a, Envelope{Type: "REMATCH", Intent: "DECLINE"}, time.Now())
	if r.Rematch.Creator != b.ID || len(r.Rematch.Players) != 1 {
		t.Fatal("withdrawal ignored")
	}
}

func TestAtomicRetryAcrossBoundaries(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "a")
	b := joinPlayer(t, s, "EAR", "b")
	store.rooms[a.RoomID].State.Simulation = 2
	a.Type = "START_GAME"
	call(t, s, a, "a")
	a.Type = "SUBMIT_TURN"
	a.NationID = "PRC"
	a.Phase = "ORDERS"
	a.Turn = 1
	a.Submission = plan("PRC")
	a.CovertOp = &CovertOrder{OpType: "SURVEILLANCE", TargetID: "EAR"}
	first := call(t, s, a, "a")
	retry := call(t, s, a, "a")
	if first["acceptedAt"] != retry["acceptedAt"] || first["revision"] != retry["revision"] {
		t.Fatal("duplicate commit")
	}
	a.CovertOp = nil
	if _, err := s.command(context.Background(), a, "a", "ip"); err == nil {
		t.Fatal("altered private terms")
	}
	a.CovertOp = &CovertOrder{OpType: "SURVEILLANCE", TargetID: "EAR"}
	b.Type = "SUBMIT_TURN"
	b.NationID = "EAR"
	b.Phase = "ORDERS"
	b.Turn = 1
	b.Submission = plan("EAR")
	call(t, s, b, "b")
	call(t, s, a, "a")
	r := store.rooms[a.RoomID].State
	if r.Turn != 2 || len(r.History) != 1 || len(r.Pending) != 0 {
		t.Fatal("retry locked the next phase")
	}
}

func TestCutoffIsExclusive(t *testing.T) {
	deadline := time.Now()
	r := &Room{Turn: 1, Phase: "ORDERS", Status: "ACTIVE", Deadline: deadline, Cadence: "2M"}
	if catchUp(r, deadline.Add(-time.Millisecond)) || !catchUp(r, deadline) || catchUp(r, deadline.Add(time.Millisecond)) || len(r.History) != 1 {
		t.Fatal("cutoff must advance exactly once")
	}
}

func TestRuleRevisionRejectsStaleConsent(t *testing.T) {
	now := time.Now()
	a, b := &Seat{ID: "a", Ready: true, SeenUntil: now.Add(time.Minute)}, &Seat{ID: "b", Ready: true, SeenUntil: now.Add(time.Minute)}
	r := &Room{Simulation: 2, Status: "WAITING", HostID: a.ID, RequireReady: true, Players: []*Seat{a, b}}
	change := Envelope{Type: "SET_SETTINGS", Cadence: "2M", Difficulty: "Hardcore", PauseOnMiss: true}
	if _, _, err := process(r, b, change, now); err == nil {
		t.Fatal("guest changed the rules")
	}
	if _, _, err := process(r, a, change, now); err != nil || a.Ready || b.Ready {
		t.Fatal("host update did not clear readiness")
	}
	ready := Envelope{Type: "SET_READY", Ready: true}
	if _, _, err := process(r, b, ready, now); err == nil {
		t.Fatal("old request confirmed new rules")
	}
	ready.RevisionRules = 1
	for _, p := range r.Players {
		if _, _, err := process(r, p, ready, now); err != nil {
			t.Fatal(err)
		}
	}
	if _, _, err := process(r, a, Envelope{Type: "START_GAME", RevisionRules: 1}, now); err != nil || !r.PauseOnMiss {
		t.Fatal("could not start agreed game")
	}
}
