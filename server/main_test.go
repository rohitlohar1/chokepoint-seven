package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

type memoryStore struct {
	mu         sync.Mutex
	rooms      map[string]*storedRoom
	packs      map[string]json.RawMessage
	fail       bool
	collisions int
}

func newMemoryStore() *memoryStore {
	return &memoryStore{rooms: map[string]*storedRoom{}, packs: map[string]json.RawMessage{}}
}
func cloneRoom(r *Room) *Room {
	raw, _ := json.Marshal(r)
	var copy Room
	_ = json.Unmarshal(raw, &copy)
	return &copy
}
func (s *memoryStore) load(_ context.Context, id string) (*storedRoom, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fail {
		return nil, errors.New("offline")
	}
	r := s.rooms[id]
	if r == nil {
		return nil, nil
	}
	return &storedRoom{r.Revision, cloneRoom(r.State)}, nil
}
func (s *memoryStore) commit(_ context.Context, r *Room, revision int64, _ string, _ bool) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fail {
		return false, errors.New("offline")
	}
	if s.collisions > 0 {
		s.collisions--
		return false, nil
	}
	current := s.rooms[r.ID]
	if current == nil && revision != 0 || current != nil && current.Revision != revision {
		return false, nil
	}
	copy := cloneRoom(r)
	if revision == 0 {
		s.packs[r.ID] = append(json.RawMessage(nil), r.Rules...)
	}
	copy.Rules = nil
	s.rooms[r.ID] = &storedRoom{revision + 1, copy}
	return true, nil
}
func (s *memoryStore) rules(_ context.Context, id string) (json.RawMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fail {
		return nil, errors.New("offline")
	}
	return append(json.RawMessage(nil), s.packs[id]...), nil
}
func (s *memoryStore) allow(context.Context, string, string) (bool, error) { return true, nil }
func (s *memoryStore) user(_ context.Context, bearer string) (string, error) {
	if bearer == "valid-user-token" {
		return "user-a", nil
	}
	return "", reject(401, "Invalid sign-in")
}
func (s *memoryStore) due(context.Context) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var ids []string
	for id, r := range s.rooms {
		if r.State.Status == "ACTIVE" && !r.State.Deadline.IsZero() && !time.Now().Before(r.State.Deadline) {
			ids = append(ids, id)
		}
	}
	return ids, nil
}
func (s *memoryStore) health(context.Context) error {
	if s.fail {
		return errors.New("offline")
	}
	return nil
}
func defaultRules() json.RawMessage {
	raw, err := os.ReadFile("../public/chokepoint-data.json")
	if err != nil {
		panic(err)
	}
	var value any
	_ = json.Unmarshal(raw, &value)
	compact, _ := json.Marshal(value)
	return compact
}
func settings(nation string) Envelope {
	return Envelope{Type: "JOIN_ROOM", RoomID: "TEST-ROOM", SessionID: "test-session-0001", PreferredNationID: nation, Seed: 123, Cadence: "MANUAL", Difficulty: "Hardcore", RulesHash: "1234567890ABCDEF", Rules: defaultRules(), Cabinet: map[string]string{"treasury": "TR_VOGEL", "defense": "DF_VANCE", "intel": "IN_MORO", "foreign": "FA_OKAFOR"}}
}
func plan(nation string) json.RawMessage {
	rival := "PRC"
	if nation == "PRC" {
		rival = "EAR"
	}
	raw, _ := json.Marshal(Submission{CrisisChoice: "B", Orders: []string{"pact", "escort"}, StraitID: "malacca", RivalID: rival, Ult: true, Stake: 10, Intent: "HONOUR"})
	return raw
}
func testServer(store roomStore) *Server {
	return &Server{store: store, origins: map[string]bool{"https://game.example": true}, cronSecret: strings.Repeat("c", 64), ipSecret: "test-key"}
}
func joinPlayer(t *testing.T, s *Server, nation, user string) Envelope {
	t.Helper()
	m := settings(nation)
	result, err := s.command(context.Background(), m, user, "ip")
	if err != nil {
		t.Fatal(err)
	}
	m.Token = result["token"].(string)
	m.Type = "SYNC_ROOM"
	m.Rules = nil
	return m
}
func call(t *testing.T, s *Server, m Envelope, user string) map[string]any {
	t.Helper()
	result, err := s.command(context.Background(), m, user, "ip")
	if err != nil {
		t.Fatal(err)
	}
	return result
}
func TestConcurrentInstancesCommitExactlyOneTurn(t *testing.T) {
	store := newMemoryStore()
	a, b := testServer(store), testServer(store)
	first := joinPlayer(t, a, "PRC", "user-a")
	second := joinPlayer(t, b, "EAR", "user-b")
	start := first
	start.Type = "START_GAME"
	call(t, a, start, "user-a")
	first.Type = "SUBMIT_TURN"
	first.NationID = "PRC"
	first.Turn = 1
	first.Phase = "ORDERS"
	first.Submission = plan("PRC")
	second.Type = "SUBMIT_TURN"
	second.NationID = "EAR"
	second.Turn = 1
	second.Phase = "ORDERS"
	second.Submission = plan("EAR")
	store.collisions = 2
	errs := make(chan error, 2)
	var wg sync.WaitGroup
	for _, test := range []struct {
		s    *Server
		m    Envelope
		user string
	}{{a, first, "user-a"}, {b, second, "user-b"}} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := test.s.command(context.Background(), test.m, test.user, "ip")
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	room, _ := store.load(context.Background(), first.RoomID)
	if len(room.State.History) != 1 || len(room.State.History[0].Submissions) != 2 || room.State.Turn != 2 {
		t.Fatal("concurrent submit lost or duplicated orders")
	}
	if _, err := a.command(context.Background(), first, "user-a", "ip"); err == nil {
		t.Fatal("old turn accepted")
	}
}
func TestPrivateSnapshotsAndReconnectOwnership(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	m := a
	m.Type = "START_GAME"
	call(t, s, m, "user-a")
	m.Type = "SUBMIT_TURN"
	m.Turn = 1
	m.Phase = "ORDERS"
	m.NationID = "PRC"
	m.Submission = plan("PRC")
	call(t, s, m, "user-a")
	response := call(t, s, b, "user-b")
	raw, _ := json.Marshal(response)
	if strings.Contains(string(raw), a.Token) || strings.Contains(string(raw), "crisisChoice") || strings.Contains(string(raw), "user-a") {
		t.Fatal("snapshot leaked credentials or pending orders")
	}
	forged := a
	forged.NationID = "EAR"
	forged.Type = "SUBMIT_TURN"
	forged.Turn = 1
	forged.Phase = "ORDERS"
	forged.Submission = plan("EAR")
	if _, err := s.command(context.Background(), forged, "user-a", "ip"); err == nil {
		t.Fatal("other nation's orders accepted")
	}
	if _, err := s.command(context.Background(), a, "attacker", "ip"); err == nil {
		t.Fatal("another user reused a seat token")
	}
	reconnect := settings("PRC")
	reconnect.Token = a.Token
	reconnect.SessionID = "new-session-00002"
	call(t, testServer(store), reconnect, "user-a")
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("superseded tab retained control")
	}
	reconnect.Token = ""
	call(t, s, reconnect, "user-a") // Recover a lost welcome response using verified identity.
}
func TestStorageFailureAndDeadlineRecovery(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "user-a")
	joinPlayer(t, s, "EAR", "user-b")
	m := a
	m.Type = "START_GAME"
	call(t, s, m, "user-a")
	store.mu.Lock()
	r := store.rooms[a.RoomID].State
	r.Cadence = "2M"
	r.Deadline = time.Now().Add(-3 * time.Minute)
	store.fail = true
	store.mu.Unlock()
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("storage failure ignored")
	}
	store.fail = false
	if n, err := testServer(store).sweep(context.Background()); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	saved, _ := store.load(context.Background(), a.RoomID)
	if saved.State.Turn != 3 || len(saved.State.History) != 2 || !saved.State.Deadline.After(time.Now()) {
		t.Fatal("missed deadlines were not caught up")
	}
	n, err := s.sweep(context.Background())
	if err != nil || n != 0 {
		t.Fatal("sweep duplicated turns", err)
	}
}
func TestStaleCommandsStillSaveDeadlineProgress(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "user-a")
	joinPlayer(t, s, "EAR", "user-b")
	start := a
	start.Type = "START_GAME"
	call(t, s, start, "user-a")
	r := store.rooms[a.RoomID].State
	r.Cadence = "2M"
	r.Deadline = time.Now().Add(-time.Second)
	stale := a
	stale.Type = "SUBMIT_TURN"
	stale.NationID = "PRC"
	stale.Turn = 1
	stale.Phase = "ORDERS"
	stale.Submission = plan("PRC")
	if _, err := s.command(context.Background(), stale, "user-a", "ip"); err == nil {
		t.Fatal("late command accepted")
	}
	saved, _ := store.load(context.Background(), a.RoomID)
	if saved.State.Turn != 2 || len(saved.State.History) != 1 {
		t.Fatal("expired turn was lost on error")
	}
}
func TestCampaignIncludesSummitsAndStopsAt15(t *testing.T) {
	r := &Room{Status: "ACTIVE", Turn: 1, Phase: "ORDERS", Cadence: "2M", Deadline: time.Now().Add(-time.Hour), Pending: map[string]json.RawMessage{}, Hashes: map[string]string{}}
	if !catchUp(r, time.Now()) || r.Status != "COMPLETE" || r.Turn != 15 || len(r.History) != 17 || !r.Deadline.IsZero() {
		t.Fatal("campaign deadline boundaries wrong")
	}
	if r.History[5].Turn != 5 || r.History[5].Phase != "VOTE" || r.History[11].Turn != 10 || r.History[11].Phase != "VOTE" {
		t.Fatal("summits missing")
	}
}
func TestFrozenCabinetsAndInvalidSubmissions(t *testing.T) {
	s := testServer(newMemoryStore())
	host := settings("PRC")
	host.Cabinet["treasury"] = "TR_DIALLO"
	call(t, s, host, "user-a")
	joining := settings("EAR")
	joining.Rules = json.RawMessage(strings.ReplaceAll(string(joining.Rules), "TR_VOGEL", "TR_FORGED"))
	joining.Cabinet["treasury"] = "TR_FORGED"
	if _, err := s.command(context.Background(), joining, "user-b", "ip"); err == nil {
		t.Fatal("joiner replaced frozen rules")
	}
	joining.Cabinet["treasury"] = "TR_DIALLO"
	call(t, s, joining, "user-b")
	for _, raw := range []string{`null`, `{"orders":["exploit"]}`, `{"vote":"AYE","extra":true}`} {
		if validateSubmission(json.RawMessage(raw), "PRC", "ORDERS") == nil {
			t.Fatal("invalid orders accepted")
		}
	}
	if validateSubmission(plan("PRC"), "PRC", "ORDERS") != nil {
		t.Fatal("valid orders rejected")
	}
}
func TestHTTPAuthCORSBodyLimitsAndCronSecret(t *testing.T) {
	s := testServer(newMemoryStore())
	for _, test := range []struct {
		method, path, auth, body, origin string
		status                           int
	}{
		{"OPTIONS", "/room", "", "", "https://game.example", 204},
		{"POST", "/room", "", `{}`, "https://evil.example", 403},
		{"POST", "/room", "", `{}`, "https://game.example", 401},
		{"POST", "/room", "Bearer invalid-user", `{}`, "https://game.example", 401},
		{"POST", "/room", "Bearer valid-user-token", `{} {}`, "https://game.example", 400},
		{"POST", "/room", "Bearer valid-user-token", strings.Repeat(" ", maxFrame) + `{}`, "https://game.example", 400},
		{"GET", "/internal/sweep", "", "", "", 405},
		{"POST", "/internal/sweep", "Bearer wrong", "{}", "", 403},
		{"POST", "/internal/sweep", "Bearer " + s.cronSecret, "{}", "", 200},
		{"GET", "/health", "", "", "", 200},
		{"GET", "/ws", "", "", "", 404},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", test.auth)
		req.Header.Set("Origin", test.origin)
		response := httptest.NewRecorder()
		s.handler().ServeHTTP(response, req)
		if response.Code != test.status {
			t.Fatalf("%s %s: got %d want %d: %s", test.method, test.path, response.Code, test.status, response.Body.String())
		}
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("room responses can be cached")
		}
	}
}
func TestConfigurationAndTrustedClientIP(t *testing.T) {
	valid := map[string]string{"SUPABASE_URL": "https://test.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": strings.Repeat("k", 64), "RELAY_CRON_SECRET": strings.Repeat("c", 64), "ALLOWED_ORIGINS": "https://game.example", "VERCEL": "1"}
	s, err := configuredServer(func(k string) string { return valid[k] })
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/health", nil)
	req.RemoteAddr = "192.0.2.1:1234"
	req.Header.Set("X-Vercel-Forwarded-For", "2001:db8:1:2::1")
	ip := s.clientIP(req)
	req.Header.Set("X-Vercel-Forwarded-For", "2001:db8:1:2::99")
	if s.clientIP(req) != ip {
		t.Fatal("IPv6 rotation bypass")
	}
	s.vercel = false
	a := s.clientIP(req)
	req.Header.Set("X-Vercel-Forwarded-For", "8.8.8.8")
	if s.clientIP(req) != a {
		t.Fatal("untrusted proxy header accepted")
	}
	for _, key := range []string{"SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RELAY_CRON_SECRET", "ALLOWED_ORIGINS"} {
		old := valid[key]
		valid[key] = ""
		if _, err := configuredServer(func(k string) string { return valid[k] }); err == nil {
			t.Fatal("missing configuration accepted", key)
		}
		valid[key] = old
	}
}

func TestDesyncRecoveryReplaysCanonicalHistory(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	start := a
	start.Type = "START_GAME"
	call(t, s, start, "user-a")
	for _, test := range []struct {
		m            Envelope
		user, nation string
	}{{a, "user-a", "PRC"}, {b, "user-b", "EAR"}} {
		m := test.m
		m.Type = "SUBMIT_TURN"
		m.Turn = 1
		m.Phase = "ORDERS"
		m.NationID = test.nation
		m.Submission = plan(test.nation)
		call(t, s, m, test.user)
	}
	ack := a
	ack.Type = "HASH_ACK"
	ack.Turn = 1
	ack.Phase = "ORDERS"
	ack.NationID = "PRC"
	ack.StateHash = "1111111111111111"
	call(t, s, ack, "user-a")
	ack = b
	ack.Type = "HASH_ACK"
	ack.Turn = 1
	ack.Phase = "ORDERS"
	ack.NationID = "EAR"
	ack.StateHash = "2222222222222222"
	if call(t, s, ack, "user-b")["desync"] != true {
		t.Fatal("state mismatch not detected")
	}
	reconnect := settings("EAR")
	reconnect.Token = b.Token
	response := call(t, s, reconnect, "user-b")
	if response["desync"] != false || len(response["history"].([]Entry)) != 1 {
		t.Fatal("canonical replay could not recover a desync")
	}
}

func TestPhase1SubmissionValidation(t *testing.T) {
	valid := json.RawMessage(`{"crisisChoice":"B","orders":["pact","escort"],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"contract":{"originId":"SIN","destId":"ROT","cargoId":"containers","duration":3,"coverage":"INSURED"},"portProject":"terminal","treatyProposal":{"partnerId":"EUF","type":"PASSAGE","compensation":3},"treatyResponses":{"OF1":"ACCEPT"}}`)
	if err := validateSubmission(valid, "PRC", "ORDERS"); err != nil {
		t.Fatalf("expected valid Phase 1 submission, got: %v", err)
	}
	invalidCases := []struct {
		name string
		raw  string
	}{
		{"same port contract", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"contract":{"originId":"SIN","destId":"SIN","cargoId":"energy","duration":3,"coverage":"INSURED"}}`},
		{"bad cargo", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"contract":{"originId":"SIN","destId":"ROT","cargoId":"gold","duration":3,"coverage":"INSURED"}}`},
		{"bad port project", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"portProject":"spaceport"}`},
		{"self treaty", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"treatyProposal":{"partnerId":"PRC","type":"PASSAGE","compensation":3}}`},
		{"bad treaty comp", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"treatyProposal":{"partnerId":"EUF","type":"NON_AGGRESSION","compensation":5}}`},
		{"bad treaty response", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"treatyResponses":{"BAD":"ACCEPT"}}`},
	}
	for _, tc := range invalidCases {
		if err := validateSubmission(json.RawMessage(tc.raw), "PRC", "ORDERS"); err == nil {
			t.Fatalf("expected error for %s", tc.name)
		}
	}
}

func TestPhase2SubmissionValidation(t *testing.T) {
	valid := json.RawMessage(`{"crisisChoice":"B","orders":["escort"],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"treatyProposal":{"partnerId":"EUF","type":"VOTE_COMMITMENT","compensation":2,"stance":"AYE"},"doctrinePick":{"doctrineId":"OPEN_SEAS","branchId":"OPEN_FREE_PORTS"},"congressProposal":{"type":"DEMILITARIZED_LANE","targetId":"suez"},"congressVote":"AYE","authorityAction":{"authId":"AUTH_SINGAPORE","kind":"PATRONAGE"},"megaprojectAction":{"kind":"CONTRIBUTE","amount":6},"specialistAction":{"kind":"RECRUIT","specialistId":"NEGOTIATOR"}}`)
	if err := validateSubmission(valid, "PRC", "ORDERS"); err != nil {
		t.Fatalf("expected valid Phase 2 submission, got: %v", err)
	}
	invalidCases := []struct {
		name string
		raw  string
	}{
		{"mismatched branch", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"doctrinePick":{"doctrineId":"OPEN_SEAS","branchId":"SOV_AUTARKY"}}`},
		{"bad embargo self", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"congressProposal":{"type":"EMBARGO","targetId":"PRC"}}`},
		{"bad repeal id", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"congressProposal":{"type":"REPEAL","targetId":"BAD"}}`},
		{"bad congress vote", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"congressVote":"YES"}`},
		{"bad authority", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"authorityAction":{"authId":"AUTH_MARS","kind":"PATRONAGE"}}`},
		{"bad megaproject amount", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"megaprojectAction":{"kind":"CONTRIBUTE","amount":99}}`},
		{"bad specialist", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"specialistAction":{"kind":"RECRUIT","specialistId":"PIRATE"}}`},
	}
	for _, tc := range invalidCases {
		if err := validateSubmission(json.RawMessage(tc.raw), "PRC", "ORDERS"); err == nil {
			t.Fatalf("expected error for %s", tc.name)
		}
	}
}

func TestLongCampaign30And45Turns(t *testing.T) {
	// 30-turn campaign: 30 ORDERS turns + 4 VOTE summits (T6, T12, T18, T24) = 34 history entries
	r30 := &Room{Status: "ACTIVE", Turn: 1, MaxTurns: 30, Phase: "ORDERS", Cadence: "2M", Deadline: time.Now().Add(-3 * time.Hour), Pending: map[string]json.RawMessage{}, Hashes: map[string]string{}}
	if !catchUp(r30, time.Now()) || r30.Status != "COMPLETE" || r30.Turn != 30 || len(r30.History) != 34 {
		t.Fatalf("30-turn campaign wrong: status=%s turn=%d history=%d", r30.Status, r30.Turn, len(r30.History))
	}
	// 45-turn campaign: 45 ORDERS turns + 4 VOTE summits (T9, T18, T27, T36) = 49 history entries
	r45 := &Room{Status: "ACTIVE", Turn: 1, MaxTurns: 45, Phase: "ORDERS", Cadence: "2M", Deadline: time.Now().Add(-4 * time.Hour), Pending: map[string]json.RawMessage{}, Hashes: map[string]string{}}
	if !catchUp(r45, time.Now()) || r45.Status != "COMPLETE" || r45.Turn != 45 || len(r45.History) != 49 {
		t.Fatalf("45-turn campaign wrong: status=%s turn=%d history=%d", r45.Status, r45.Turn, len(r45.History))
	}
}

func TestServerSealedCovertOperations(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "PRC", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	start := a
	start.Type = "START_GAME"
	call(t, s, start, "user-a")

	// Player A stages a server-sealed SURVEILLANCE op against EAR
	stageA := a
	stageA.Type = "SUBMIT_COVERT"
	stageA.CovertOp = &CovertOrder{OpType: "SURVEILLANCE", TargetID: "EAR"}
	respA := call(t, s, stageA, "user-a")
	rawA, _ := json.Marshal(respA)
	if !strings.Contains(string(rawA), "SURVEILLANCE") || strings.Contains(string(rawA), "covertSecret") {
		t.Fatalf("owner covertView missing op or leaked covertSecret: %s", string(rawA))
	}

	// Player B syncs: MUST NOT see PRC's unexposed covert op or covertSecret!
	respB := call(t, s, b, "user-b")
	rawB, _ := json.Marshal(respB)
	if strings.Contains(string(rawB), "SURVEILLANCE") || strings.Contains(string(rawB), "SCV1") || strings.Contains(string(rawB), "covertSecret") {
		t.Fatalf("rival response leaked unexposed covert op or secret: %s", string(rawB))
	}

	// Player B stages COUNTERINTEL; both submit Turn 1 -> server resolves and exposes PRC's cell!
	stageB := b
	stageB.Type = "SUBMIT_COVERT"
	stageB.CovertOp = &CovertOrder{OpType: "COUNTERINTEL"}
	call(t, s, stageB, "user-b")

	subA := a
	subA.Type = "SUBMIT_TURN"
	subA.NationID = "PRC"
	subA.Turn = 1
	subA.Phase = "ORDERS"
	subA.Submission = plan("PRC")
	call(t, s, subA, "user-a")

	subB := b
	subB.Type = "SUBMIT_TURN"
	subB.NationID = "EAR"
	subB.Turn = 1
	subB.Phase = "ORDERS"
	subB.Submission = plan("EAR")
	respBAfter := call(t, s, subB, "user-b")
	rawBAfter, _ := json.Marshal(respBAfter)
	if !strings.Contains(string(rawBAfter), "EXPOSED") || !strings.Contains(string(rawBAfter), "SCV1") {
		t.Fatalf("expected counterintelligence to expose PRC cell in EAR view: %s", string(rawBAfter))
	}
}

func TestPhase3SubmissionValidation(t *testing.T) {
	valid := json.RawMessage(`{"crisisChoice":"B","orders":["escort"],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"contract":{"originId":"SIN","destId":"ROT","cargoId":"minerals","duration":3,"coverage":"INSURED"},"researchAction":{"techId":"AUTO_CONVOYS"},"supplyAction":{"kind":"STOCKPILE","commodity":"energy"},"taskforceAction":{"tfIndex":0,"straitId":"malacca","mission":"ESCORT"},"worldShockAction":{"shockId":"WS1"},"geoProjectAction":{"projectId":"GEO_CANAL_EXPANSION","amount":7},"legacyAction":{"legacyId":"LG1","choice":"SALVAGE"},"covertAction":{"opType":"SURVEILLANCE","targetId":"EAR"}}`)
	if err := validateSubmission(valid, "PRC", "ORDERS"); err != nil {
		t.Fatalf("expected valid Phase 3 submission, got: %v", err)
	}
	invalidCases := []struct {
		name string
		raw  string
	}{
		{"bad tech", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"researchAction":{"techId":"WARP_DRIVE"}}`},
		{"bad supply commodity", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"supplyAction":{"kind":"STOCKPILE","commodity":"gold"}}`},
		{"bad taskforce index", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"taskforceAction":{"tfIndex":3,"straitId":"malacca","mission":"ESCORT"}}`},
		{"bad shock id", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"worldShockAction":{"shockId":"BAD"}}`},
		{"bad geo amount", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"geoProjectAction":{"projectId":"GEO_CANAL_EXPANSION","amount":5}}`},
		{"bad legacy choice", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"legacyAction":{"legacyId":"LG1","choice":"STEAL"}}`},
		{"self covert sabotage", `{"crisisChoice":"B","orders":[],"straitId":"malacca","rivalId":"EAR","ult":false,"stake":5,"intent":"HONOUR","redPhone":null,"covertAction":{"opType":"SABOTAGE","targetId":"PRC"}}`},
	}
	for _, tc := range invalidCases {
		if err := validateSubmission(json.RawMessage(tc.raw), "PRC", "ORDERS"); err == nil {
			t.Fatalf("expected error for %s", tc.name)
		}
	}
}

func TestRoomIntentPreviewAndReadyCheck(t *testing.T) {
	s := testServer(newMemoryStore())
	denied := func(m Envelope, user string) {
		t.Helper()
		if _, err := s.command(context.Background(), m, user, "ip"); err == nil {
			t.Fatalf("unexpected success for %s %s", m.Type, user)
		}
	}
	a, b := settings("PRC"), settings("EAR")
	a.Intent = "HOST"
	b.Intent = "JOIN"
	preview := Envelope{Type: "PREVIEW_ROOM", RoomID: a.RoomID, SessionID: b.SessionID}
	denied(b, "user-b")
	denied(preview, "user-b")
	host := call(t, s, a, "user-a")
	if call(t, s, a, "user-a")["token"] != host["token"] {
		t.Fatal("lost host reply created a new seat")
	}
	denied(a, "user-b")
	info := call(t, s, preview, "user-b")
	if info["ownNation"] != "" || info["difficulty"] != "Hardcore" || info["occupied"].([]string)[0] != "PRC" || len(info) != 8 {
		t.Fatalf("unsafe or incomplete preview: %v", info)
	}
	if call(t, s, preview, "user-a")["ownNation"] != "PRC" {
		t.Fatal("seat recovery missing")
	}
	a.Token = host["token"].(string)
	b.Token = call(t, s, b, "user-b")["token"].(string)
	a.Rules, b.Rules = nil, nil
	start := a
	start.Type = "START_GAME"
	denied(start, "user-a")
	a.Type, b.Type = "SET_READY", "SET_READY"
	a.Ready, b.Ready = true, true
	call(t, s, a, "user-a")
	denied(start, "user-a")
	call(t, s, b, "user-b")
	b.Ready = false
	call(t, s, b, "user-b")
	denied(start, "user-a")
	b.Ready = true
	call(t, s, b, "user-b")
	call(t, s, start, "user-a")
	denied(b, "user-b")
	denied(preview, "user-c")
	if call(t, s, preview, "user-b")["ownNation"] != "EAR" {
		t.Fatal("lost active seat")
	}
}

func TestAtomicPrivateOrders(t *testing.T) {
	s := testServer(newMemoryStore())
	a := joinPlayer(t, s, "PRC", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	a.Type = "START_GAME"
	call(t, s, a, "user-a")
	a.Type, a.Turn, a.Phase, a.NationID, a.Submission = "SUBMIT_TURN", 1, "ORDERS", "PRC", plan("PRC")
	a.CovertOp = &CovertOrder{OpType: "INVALID"}
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("accepted invalid operation")
	}
	a.CovertOp = &CovertOrder{OpType: "SURVEILLANCE", TargetID: "EAR"}
	owner, _ := json.Marshal(call(t, s, a, "user-a"))
	other, _ := json.Marshal(call(t, s, b, "user-b"))
	if !strings.Contains(string(owner), "SURVEILLANCE") || strings.Contains(string(other), "SURVEILLANCE") {
		t.Fatal("private order missing or visible to rival")
	}
	a.Type = "SUBMIT_COVERT"
	a.CovertOp = &CovertOrder{OpType: "COUNTERINTEL"}
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("modified locked orders")
	}
}
