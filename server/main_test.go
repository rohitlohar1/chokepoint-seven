package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func defaultRules() json.RawMessage {
	raw, err := os.ReadFile("../public/chokepoint-data.json")
	if err != nil {
		panic(err)
	}
	// The real browser sends compact JSON; use the shipped content in integration tests.
	var value any
	if json.Unmarshal(raw, &value) != nil {
		panic("invalid default rules")
	}
	b, _ := json.Marshal(value)
	return json.RawMessage(b)
}
func settings(nation string) Envelope {
	return Envelope{Type: "JOIN_ROOM", RoomID: "TEST-ROOM", PreferredNationID: nation, Seed: 123, Cadence: "MANUAL", Difficulty: "Hardcore", RulesHash: "1234567890ABCDEF", Rules: defaultRules(), Cabinet: map[string]string{"treasury": "TR_VOGEL", "defense": "DF_VANCE", "intel": "IN_MORO", "foreign": "FA_OKAFOR"}}
}
func plan(nation string) json.RawMessage {
	rival := "PRC"
	if nation == "PRC" {
		rival = "EAR"
	}
	b, _ := json.Marshal(Submission{CrisisChoice: "B", Orders: []string{"pact", "escort"}, StraitID: "malacca", RivalID: rival, Ult: true, Stake: 10, Intent: "HONOUR"})
	return b
}
func socket(t *testing.T, base string) *websocket.Conn {
	t.Helper()
	ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(base, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ws.Close() })
	return ws
}
func send(t *testing.T, c *websocket.Conn, m any) {
	t.Helper()
	if err := c.WriteJSON(m); err != nil {
		t.Fatal(err)
	}
}
func receive(t *testing.T, c *websocket.Conn, typ string) map[string]json.RawMessage {
	t.Helper()
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	for i := 0; i < 20; i++ {
		var m map[string]json.RawMessage
		if err := c.ReadJSON(&m); err != nil {
			t.Fatalf("waiting for %s: %v", typ, err)
		}
		var actual string
		_ = json.Unmarshal(m["type"], &actual)
		if actual == typ {
			return m
		}
	}
	t.Fatalf("did not receive %s", typ)
	return nil
}
func join(t *testing.T, c *websocket.Conn, nation string) map[string]json.RawMessage {
	send(t, c, settings(nation))
	return receive(t, c, "WELCOME")
}
func TestRelayIdentityTurnsReconnectAndPersistence(t *testing.T) {
	dir := t.TempDir()
	s, err := newServer(dir)
	if err != nil {
		t.Fatal(err)
	}
	httpServer := httptest.NewServer(s.handler())
	defer httpServer.Close()
	a, b := socket(t, httpServer.URL), socket(t, httpServer.URL)
	send(t, a, Envelope{Type: "SUBMIT_TURN", Turn: 1})
	receive(t, a, "ERROR")
	welcome := join(t, a, "PRC")
	join(t, b, "EAR")
	duplicate := socket(t, httpServer.URL)
	send(t, duplicate, settings("PRC"))
	receive(t, duplicate, "ERROR")
	send(t, b, Envelope{Type: "START_GAME"})
	receive(t, b, "ERROR")
	send(t, a, Envelope{Type: "START_GAME"})
	receive(t, a, "ROOM_STATE")
	send(t, a, Envelope{Type: "SUBMIT_TURN", Turn: 99, Phase: "ORDERS", NationID: "PRC", Submission: plan("PRC")})
	receive(t, a, "ERROR")
	send(t, a, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "EAR", Submission: plan("EAR")})
	receive(t, a, "ERROR")
	send(t, a, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "PRC", Submission: plan("PRC")})
	receive(t, a, "ROOM_STATE")
	send(t, a, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "PRC", Submission: plan("PRC")})
	receive(t, a, "ERROR")
	send(t, b, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "EAR", Submission: json.RawMessage(`{"orders":["exploit"]}`)})
	receive(t, b, "ERROR")
	send(t, b, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "EAR", Submission: plan("EAR")})
	ready := receive(t, b, "TURN_READY")
	var entry Entry
	if err := json.Unmarshal(ready["entry"], &entry); err != nil {
		t.Fatal(err)
	}
	if entry.Turn != 1 || len(entry.Submissions) != 2 {
		t.Fatal("lost canonical submissions")
	}
	send(t, b, Envelope{Type: "SUBMIT_TURN", Turn: 1, Phase: "ORDERS", NationID: "EAR", Submission: plan("EAR")})
	receive(t, b, "ERROR")
	var reconnectToken string
	_ = json.Unmarshal(welcome["token"], &reconnectToken)
	c := socket(t, httpServer.URL)
	m := settings("PRC")
	m.Token = reconnectToken
	send(t, c, m)
	restored := receive(t, c, "WELCOME")
	var history []Entry
	_ = json.Unmarshal(restored["history"], &history)
	if len(history) != 1 {
		t.Fatal("reconnect must receive all completed turns")
	}
	stranger := socket(t, httpServer.URL)
	m.Token = "stolen-player-id"
	send(t, stranger, m)
	receive(t, stranger, "ERROR")
	late := socket(t, httpServer.URL)
	send(t, late, settings("NAU"))
	receive(t, late, "ERROR")
	s.mu.Lock()
	copyServer, e := newServer(dir)
	s.mu.Unlock()
	if e != nil {
		t.Fatal(e)
	}
	if copyServer.rooms["TEST-ROOM"].Turn != 2 || len(copyServer.rooms["TEST-ROOM"].History) != 1 {
		t.Fatal("journal failed to restore")
	}
	stat, e := os.Stat(filepath.Join(dir, "TEST-ROOM.json"))
	if e != nil || stat.Mode().Perm() != 0600 {
		t.Fatal("reconnect tokens must be stored privately")
	}
}
func TestOriginEnforcement(t *testing.T) {
	s, _ := newServer("")
	server := httptest.NewServer(s.handler())
	defer server.Close()
	headers := http.Header{"Origin": []string{"https://untrusted.example"}}
	_, response, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/ws", headers)
	if err == nil || response == nil || response.StatusCode != http.StatusForbidden {
		t.Fatal("foreign origin accepted")
	}
}
func TestDeadlineAndSummitTransitions(t *testing.T) {
	s, _ := newServer(t.TempDir())
	r := &Room{ID: "TIMED", Turn: 5, Phase: "ORDERS", Status: "ACTIVE", Cadence: "2M", Pending: map[string]json.RawMessage{}, Hashes: map[string]string{}, Players: []*Seat{{ID: "one", NationID: "PRC"}, {ID: "two", NationID: "EAR"}}, Deadline: time.Now().Add(-time.Minute), Updated: time.Now()}
	s.rooms[r.ID] = r
	s.sweep(time.Now())
	if r.Turn != 5 || r.Phase != "VOTE" || len(r.History) != 1 {
		t.Fatal("turn five must enter summit")
	}
	r.Deadline = time.Now().Add(-time.Second)
	s.sweep(time.Now())
	if r.Turn != 6 || r.Phase != "ORDERS" {
		t.Fatal("summit must advance once")
	}
	r.Turn = 15
	r.Deadline = time.Now().Add(-time.Second)
	s.sweep(time.Now())
	if r.Status != "COMPLETE" || !r.Deadline.IsZero() {
		t.Fatal("final turn must stop the clock")
	}
	previous := len(r.History)
	s.sweep(time.Now().Add(time.Hour))
	if len(r.History) != previous {
		t.Fatal("completed game advanced")
	}
}
func TestValidationAndBoundedRooms(t *testing.T) {
	for _, raw := range []string{`{"crisisChoice":"B","orders":["pact","pact"],"straitId":"malacca","rivalId":"EAR","stake":10,"intent":"HONOUR"}`, `{"vote":"INVALID"}`, `{"vote":"AYE","unexpected":true}`} {
		phase := "ORDERS"
		if strings.Contains(raw, "vote") {
			phase = "VOTE"
		}
		if validateSubmission(json.RawMessage(raw), "PRC", phase) == nil {
			t.Fatal("invalid submission accepted")
		}
	}
	if validateSubmission(plan("PRC"), "PRC", "ORDERS") != nil {
		t.Fatal("valid plan rejected")
	}
	s, _ := newServer("")
	s.rooms["OLD"] = &Room{ID: "OLD", Updated: time.Now().Add(-73 * time.Hour)}
	s.sweep(time.Now())
	if len(s.rooms) != 0 {
		t.Fatal("expired room retained")
	}
}
func TestPersistenceFailureDoesNotAdvance(t *testing.T) {
	s, _ := newServer("")
	s.dir = filepath.Join(t.TempDir(), "missing", "directory")
	r := &Room{ID: "TEST", Turn: 1, Phase: "ORDERS", Status: "ACTIVE", Pending: map[string]json.RawMessage{"PRC": plan("PRC")}, History: []Entry{}, Hashes: map[string]string{}}
	if s.advance(r) == nil {
		t.Fatal("expected disk failure")
	}
	if r.Turn != 1 || len(r.History) != 0 || r.Pending["PRC"] == nil {
		t.Fatal("disk failure committed a turn")
	}
}

func TestCustomCabinetsUseFrozenRoomRules(t *testing.T) {
	s, err := newServer("")
	if err != nil {
		t.Fatal(err)
	}
	host := settings("PRC")
	host.Cabinet["treasury"] = "TR_DIALLO"
	host.Cabinet["defense"] = "DF_PARK"
	host.Cabinet["intel"] = "IN_BASU"
	host.Cabinet["foreign"] = "FA_MENSAH"
	c := &connection{out: make(chan []byte, 32), done: make(chan struct{})}
	r, _, err := s.join(c, host)
	if err != nil {
		t.Fatal(err)
	}
	joining := settings("EAR")
	joining.Rules = json.RawMessage(strings.ReplaceAll(string(joining.Rules), "TR_VOGEL", "TR_FORGED"))
	joining.Cabinet["treasury"] = "TR_FORGED"
	if _, _, err = s.join(c, joining); err == nil {
		t.Fatal("accepted a minister absent from the frozen room rules")
	}
	joining.Cabinet["treasury"] = "TR_DIALLO"
	if _, _, err = s.join(c, joining); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(r.Rules), "TR_VOGEL") {
		t.Fatal("joiner replaced frozen rules")
	}
	if len(host.Rules) > 128*1024 {
		t.Fatal("shipped rules exceed relay budget")
	}
	frame, _ := json.Marshal(host)
	if len(frame) > maxFrame {
		t.Fatal("join frame exceeds relay limit")
	}
}
