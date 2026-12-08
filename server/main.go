// Chokepoint's relay coordinates a frozen roster and an append-only command log.
// It never accepts client snapshots or client-selected identities after joining.
package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
)

const maxFrame = 192 * 1024

var roomPattern = regexp.MustCompile(`^[A-Z0-9-]{1,40}$`)
var nations = map[string]bool{"NAU": true, "EUF": true, "ERF": true, "GEB": true, "EAR": true, "SAU": true, "PRC": true, "LVM": true, "SAP": true, "ACB": true, "NAC": true, "IPC": true}
var straits = map[string]bool{"hormuz": true, "malacca": true, "suez": true, "panama": true, "taiwan": true, "natl": true}
var orders = map[string]bool{"invest": true, "pact": true, "escort": true, "sanction": true, "mobilize": true, "blockade": true, "proxy": true, "espionage": true}
var ministryKeys = map[string]bool{"treasury": true, "defense": true, "intel": true, "foreign": true}
var ministerPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,48}$`)

type Envelope struct {
	Type              string            `json:"type"`
	RoomID            string            `json:"roomId"`
	Token             string            `json:"token"`
	PreferredNationID string            `json:"preferredNationId"`
	NationID          string            `json:"nationId"`
	Seed              uint32            `json:"seed"`
	Cadence           string            `json:"cadence"`
	Difficulty        string            `json:"difficulty"`
	Cabinet           map[string]string `json:"cabinet"`
	RulesHash         string            `json:"rulesHash"`
	Rules             json.RawMessage   `json:"rules"`
	Turn              int               `json:"turn"`
	Phase             string            `json:"phase"`
	Submission        json.RawMessage   `json:"submission"`
	StateHash         string            `json:"stateHash"`
}
type Submission struct {
	Purge        bool     `json:"purge,omitempty"`
	CrisisChoice string   `json:"crisisChoice"`
	Orders       []string `json:"orders"`
	StraitID     string   `json:"straitId"`
	RivalID      string   `json:"rivalId"`
	Ult          bool     `json:"ult"`
	Stake        int      `json:"stake"`
	Intent       string   `json:"intent"`
	RedPhone     *string  `json:"redPhone"`
	Vote         string   `json:"vote,omitempty"`
}
type Seat struct {
	ID        string            `json:"playerId"`
	NationID  string            `json:"nationId"`
	Token     string            `json:"token"`
	Cabinet   map[string]string `json:"cabinet"`
	RulesHash string            `json:"rulesHash"`
	conn      *connection
}
type Entry struct {
	Turn        int                        `json:"turn"`
	Phase       string                     `json:"phase"`
	Submissions map[string]json.RawMessage `json:"submissions"`
}
type Room struct {
	ID         string                     `json:"roomId"`
	Seed       uint32                     `json:"seed"`
	Difficulty string                     `json:"difficulty"`
	Cadence    string                     `json:"cadence"`
	RulesHash  string                     `json:"rulesHash"`
	Rules      json.RawMessage            `json:"rules"`
	Status     string                     `json:"status"`
	Turn       int                        `json:"currentTurn"`
	Phase      string                     `json:"phase"`
	HostID     string                     `json:"hostId"`
	Players    []*Seat                    `json:"players"`
	Pending    map[string]json.RawMessage `json:"pending"`
	History    []Entry                    `json:"history"`
	Deadline   time.Time                  `json:"deadline"`
	Updated    time.Time                  `json:"updated"`
	Hashes     map[string]string          `json:"-"`
}
type connection struct {
	ws   *websocket.Conn
	out  chan []byte
	once sync.Once
	done chan struct{}
}

func (c *connection) close() {
	c.once.Do(func() {
		if c.done != nil {
			close(c.done)
		}
		if c.ws != nil {
			_ = c.ws.Close()
		}
	})
}
func (c *connection) send(v any) {
	b, e := json.Marshal(v)
	if e != nil {
		return
	}
	select {
	case c.out <- b:
	default:
		c.close()
	}
}
func (c *connection) writeLoop() {
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()
	defer c.close()
	for {
		select {
		case <-c.done:
			return
		case b := <-c.out:
			_ = c.ws.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if c.ws.WriteMessage(websocket.TextMessage, b) != nil {
				return
			}
		case <-ticker.C:
			_ = c.ws.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if c.ws.WriteMessage(websocket.PingMessage, nil) != nil {
				return
			}
		}
	}
}

type Server struct {
	mu          sync.Mutex
	rooms       map[string]*Room
	origins     map[string]bool
	dir         string
	connections int
	started     time.Time
}

func newServer(dir string) (*Server, error) {
	s := &Server{rooms: map[string]*Room{}, origins: map[string]bool{}, dir: dir, started: time.Now()}
	for _, o := range strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",") {
		if o = strings.TrimSpace(o); o != "" {
			s.origins[o] = true
		}
	}
	if dir != "" {
		if err := os.MkdirAll(dir, 0700); err != nil {
			return nil, err
		}
		files, err := filepath.Glob(filepath.Join(dir, "*.json"))
		if err != nil {
			return nil, err
		}
		for _, f := range files {
			b, e := os.ReadFile(f)
			if e != nil {
				return nil, e
			}
			var r Room
			if len(b) > 2*1024*1024 || json.Unmarshal(b, &r) != nil || !roomPattern.MatchString(r.ID) || !validRoom(&r) {
				return nil, fmt.Errorf("invalid relay journal: %s", filepath.Base(f))
			}
			if time.Since(r.Updated) > 72*time.Hour {
				continue
			}
			r.Hashes = map[string]string{}
			s.rooms[r.ID] = &r
		}
	}
	return s, nil
}
func validRoom(r *Room) bool {
	return r.Turn >= 1 && r.Turn <= 15 && len(r.Players) <= 4 && r.Pending != nil && (r.Status == "WAITING" || r.Status == "ACTIVE" || r.Status == "COMPLETE") && (r.Phase == "ORDERS" || r.Phase == "VOTE")
}
func (s *Server) persist(r *Room) error {
	r.Updated = time.Now()
	if s.dir == "" {
		return nil
	}
	b, e := json.Marshal(r)
	if e != nil {
		return e
	}
	path := filepath.Join(s.dir, r.ID+".json")
	f, e := os.CreateTemp(s.dir, ".room-*")
	if e != nil {
		return e
	}
	name := f.Name()
	defer os.Remove(name)
	if e = f.Chmod(0600); e == nil {
		_, e = f.Write(b)
	}
	if e == nil {
		e = f.Sync()
	}
	if ce := f.Close(); e == nil {
		e = ce
	}
	if e == nil {
		e = os.Rename(name, path)
	}
	return e
}
func token() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}
func cadenceDuration(c string) time.Duration {
	switch c {
	case "2M":
		return 2 * time.Minute
	case "1H":
		return time.Hour
	case "24H":
		return 24 * time.Hour
	}
	return 0
}
func validCadence(c string) bool { return c == "MANUAL" || c == "2M" || c == "1H" || c == "24H" }

// Cabinet membership is defined by the host's frozen rules, never by a joiner's replacement data.
func validCabinet(c map[string]string, raw json.RawMessage) bool {
	var rules struct {
		EngineVersion string `json:"engineVersion"`
		Ministries    []struct {
			ID    string `json:"id"`
			Chars []struct {
				ID string `json:"id"`
			} `json:"chars"`
		} `json:"ministries"`
	}
	if len(c) != 4 || json.Unmarshal(raw, &rules) != nil || rules.EngineVersion != "14.0.0" || len(rules.Ministries) != 4 {
		return false
	}
	seenMinistries, seenCandidates := map[string]bool{}, map[string]bool{}
	for _, m := range rules.Ministries {
		if !ministryKeys[m.ID] || seenMinistries[m.ID] || len(m.Chars) < 1 || len(m.Chars) > 8 {
			return false
		}
		seenMinistries[m.ID] = true
		selected := false
		for _, candidate := range m.Chars {
			if !ministerPattern.MatchString(candidate.ID) || seenCandidates[candidate.ID] {
				return false
			}
			seenCandidates[candidate.ID] = true
			if c[m.ID] == candidate.ID {
				selected = true
			}
		}
		if !selected {
			return false
		}
	}
	return true
}
func (s *Server) originOK(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	if s.origins[origin] {
		return true
	}
	u, e := url.Parse(origin)
	if e != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	if u.Host == r.Host && u.Scheme == scheme {
		return true
	}
	host := r.URL.Hostname()
	if host == "" {
		v, _ := url.Parse("http://" + r.Host)
		host = v.Hostname()
	}
	return (host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1") && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1")
}
func (s *Server) roomState(r *Room) map[string]any {
	players := []map[string]any{}
	for _, p := range r.Players {
		players = append(players, map[string]any{"playerId": p.ID, "nationId": p.NationID, "cabinet": p.Cabinet, "connected": p.conn != nil, "submitted": r.Pending[p.NationID] != nil})
	}
	return map[string]any{"type": "ROOM_STATE", "roomId": r.ID, "seed": r.Seed, "difficulty": r.Difficulty, "cadence": r.Cadence, "currentTurn": r.Turn, "phase": r.Phase, "status": r.Status, "hostId": r.HostID, "players": players, "turnDeadlineMs": r.Deadline.UnixMilli()}
}
func (s *Server) broadcast(r *Room, v any) {
	for _, p := range r.Players {
		if p.conn != nil {
			p.conn.send(v)
		}
	}
}
func (s *Server) broadcastState(r *Room) { s.broadcast(r, s.roomState(r)) }
func errorReply(c *connection, err error) {
	c.send(map[string]any{"type": "ERROR", "message": err.Error()})
}
func (s *Server) join(c *connection, m Envelope) (*Room, *Seat, error) {
	if !roomPattern.MatchString(m.RoomID) || !nations[m.PreferredNationID] {
		return nil, nil, errors.New("Invalid room code or nation")
	}
	r := s.rooms[m.RoomID]
	if m.Token != "" {
		if r == nil {
			return nil, nil, errors.New("Room expired; create a new room")
		}
		for _, p := range r.Players {
			if p.NationID == m.PreferredNationID && subtle.ConstantTimeCompare([]byte(p.Token), []byte(m.Token)) == 1 {
				if p.conn != nil {
					p.conn.close()
				}
				p.conn = c
				return r, p, nil
			}
		}
		return nil, nil, errors.New("Invalid reconnect token")
	}
	rulesForCabinet := m.Rules
	if r != nil {
		rulesForCabinet = r.Rules
	}
	if !validCabinet(m.Cabinet, rulesForCabinet) || len(m.RulesHash) != 16 || len(m.Rules) == 0 || len(m.Rules) > 128*1024 || !json.Valid(m.Rules) || !validCadence(m.Cadence) || (m.Difficulty != "Standard" && m.Difficulty != "Hardcore" && m.Difficulty != "Chaos") || m.Seed == 0 {
		return nil, nil, errors.New("Invalid match settings")
	}
	if r == nil {
		if len(s.rooms) >= 128 {
			return nil, nil, errors.New("Relay room capacity reached")
		}
		r = &Room{ID: m.RoomID, Seed: m.Seed, Difficulty: m.Difficulty, Cadence: m.Cadence, RulesHash: m.RulesHash, Rules: m.Rules, Status: "WAITING", Turn: 1, Phase: "ORDERS", Pending: map[string]json.RawMessage{}, History: []Entry{}, Hashes: map[string]string{}}
		s.rooms[r.ID] = r
	}
	if r.Status != "WAITING" {
		return nil, nil, errors.New("Match already started; reconnect with your saved seat")
	}
	if len(r.Players) >= 4 {
		return nil, nil, errors.New("Room is full")
	}
	if r.RulesHash != m.RulesHash {
		return nil, nil, errors.New("Players must use the same rules data")
	}
	for _, p := range r.Players {
		if p.NationID == m.PreferredNationID {
			return nil, nil, errors.New("Nation already taken")
		}
	}
	p := &Seat{ID: "p_" + token()[:16], Token: token(), NationID: m.PreferredNationID, Cabinet: m.Cabinet, RulesHash: m.RulesHash, conn: c}
	r.Players = append(r.Players, p)
	if r.HostID == "" {
		r.HostID = p.ID
	}
	if err := s.persist(r); err != nil {
		r.Players = r.Players[:len(r.Players)-1]
		if len(r.Players) == 0 {
			delete(s.rooms, r.ID)
		}
		return nil, nil, errors.New("Relay storage unavailable; join was not saved")
	}
	return r, p, nil
}
func validateSubmission(raw json.RawMessage, nation, phase string) error {
	if len(raw) == 0 || len(raw) > 2048 {
		return errors.New("Invalid submission size")
	}
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	dec.DisallowUnknownFields()
	var sub Submission
	if err := dec.Decode(&sub); err != nil {
		return errors.New("Invalid submission schema")
	}
	if phase == "VOTE" {
		if sub.Vote != "AYE" && sub.Vote != "NAY" && sub.Vote != "OPEN" {
			return errors.New("Invalid summit vote")
		}
		return nil
	}
	if sub.CrisisChoice != "A" && sub.CrisisChoice != "B" && sub.CrisisChoice != "C" {
		return errors.New("Invalid cable choice")
	}
	if len(sub.Orders) > 2 || !straits[sub.StraitID] || !nations[sub.RivalID] || sub.RivalID == nation || (sub.Stake != 5 && sub.Stake != 10 && sub.Stake != 15) || (sub.Intent != "HONOUR" && sub.Intent != "BLUFF") {
		return errors.New("Invalid orders or targets")
	}
	seen := map[string]bool{}
	for _, o := range sub.Orders {
		if !orders[o] || seen[o] {
			return errors.New("Invalid or duplicate order")
		}
		seen[o] = true
	}
	if sub.RedPhone != nil {
		if !ministryKeys[*sub.RedPhone] {
			return errors.New("Invalid Red Phone directive")
		}
	}
	return nil
}
func (s *Server) advance(r *Room) error {
	oldTurn, oldPhase, oldStatus, oldDeadline := r.Turn, r.Phase, r.Status, r.Deadline
	entry := Entry{Turn: r.Turn, Phase: r.Phase, Submissions: r.Pending}
	r.History = append(r.History, entry)
	r.Pending = map[string]json.RawMessage{}
	r.Hashes = map[string]string{}
	if r.Phase == "ORDERS" && (r.Turn == 5 || r.Turn == 10) {
		r.Phase = "VOTE"
	} else if r.Turn == 15 {
		r.Status = "COMPLETE"
	} else {
		r.Turn++
		r.Phase = "ORDERS"
	}
	r.Deadline = time.Time{}
	if dur := cadenceDuration(r.Cadence); dur > 0 && r.Status == "ACTIVE" {
		r.Deadline = time.Now().Add(dur)
	}
	if err := s.persist(r); err != nil {
		r.History = r.History[:len(r.History)-1]
		r.Pending = entry.Submissions
		r.Turn, r.Phase, r.Status, r.Deadline = oldTurn, oldPhase, oldStatus, oldDeadline
		return errors.New("Relay storage unavailable; turn was not advanced")
	}
	s.broadcast(r, map[string]any{"type": "TURN_READY", "entry": entry})
	s.broadcastState(r)
	return nil
}
func (s *Server) process(r *Room, p *Seat, m Envelope) error {
	if p.conn == nil {
		return errors.New("Seat disconnected")
	}
	switch m.Type {
	case "START_GAME":
		if r.Status != "WAITING" || p.ID != r.HostID || len(r.Players) < 2 {
			return errors.New("Only the host can start a room with at least two players")
		}
		for _, seat := range r.Players {
			if seat.conn == nil {
				return errors.New("Wait for every player to connect")
			}
		}
		sort.Slice(r.Players, func(i, j int) bool { return r.Players[i].NationID < r.Players[j].NationID })
		r.Status = "ACTIVE"
		if d := cadenceDuration(r.Cadence); d > 0 {
			r.Deadline = time.Now().Add(d)
		}
		if err := s.persist(r); err != nil {
			r.Status = "WAITING"
			r.Deadline = time.Time{}
			return errors.New("Relay storage unavailable")
		}
		s.broadcastState(r)
	case "SUBMIT_TURN":
		if r.Status != "ACTIVE" || m.Turn != r.Turn || m.Phase != r.Phase {
			return errors.New("Submission does not match the active turn and phase")
		}
		if m.NationID != p.NationID {
			return errors.New("Cannot submit orders for another nation")
		}
		if r.Pending[p.NationID] != nil {
			return errors.New("Orders already locked")
		}
		if err := validateSubmission(m.Submission, p.NationID, r.Phase); err != nil {
			return err
		}
		r.Pending[p.NationID] = m.Submission
		if len(r.Pending) == len(r.Players) {
			if err := s.advance(r); err != nil {
				delete(r.Pending, p.NationID)
				return err
			}
		} else {
			if err := s.persist(r); err != nil {
				delete(r.Pending, p.NationID)
				return errors.New("Relay storage unavailable; orders were not saved")
			}
			s.broadcastState(r)
		}
	case "HASH_ACK":
		if len(r.History) == 0 || m.Turn != r.History[len(r.History)-1].Turn || m.Phase != r.History[len(r.History)-1].Phase || m.NationID != p.NationID || len(m.StateHash) != 16 {
			return errors.New("Invalid state acknowledgement")
		}
		r.Hashes[p.NationID] = m.StateHash
		for _, hash := range r.Hashes {
			if hash != m.StateHash {
				s.broadcast(r, map[string]any{"type": "DESYNC_ALERT", "message": "State mismatch; reconnect to replay the canonical command log"})
				break
			}
		}
	default:
		return errors.New("Unknown relay command")
	}
	return nil
}
func (s *Server) handleWS(w http.ResponseWriter, req *http.Request) {
	if !s.originOK(req) {
		http.Error(w, "Origin not allowed", http.StatusForbidden)
		return
	}
	s.mu.Lock()
	if s.connections >= 256 {
		s.mu.Unlock()
		http.Error(w, "Relay capacity reached", http.StatusServiceUnavailable)
		return
	}
	s.connections++
	s.mu.Unlock()
	defer func() { s.mu.Lock(); s.connections--; s.mu.Unlock() }()
	up := websocket.Upgrader{ReadBufferSize: 4096, WriteBufferSize: 4096, CheckOrigin: s.originOK}
	ws, e := up.Upgrade(w, req, nil)
	if e != nil {
		return
	}
	c := &connection{ws: ws, out: make(chan []byte, 32), done: make(chan struct{})}
	defer c.close()
	go c.writeLoop()
	ws.SetReadLimit(maxFrame)
	_ = ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	ws.SetPongHandler(func(string) error { return ws.SetReadDeadline(time.Now().Add(60 * time.Second)) })
	var room *Room
	var seat *Seat
	defer func() {
		if seat == nil {
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if seat.conn == c {
			seat.conn = nil
			s.broadcastState(room)
		}
	}()
	window := time.Now()
	frames := 0
	for {
		_, raw, err := ws.ReadMessage()
		if err != nil {
			return
		}
		if time.Since(window) > time.Second {
			window = time.Now()
			frames = 0
		}
		frames++
		if frames > 20 {
			errorReply(c, errors.New("Message rate exceeded"))
			return
		}
		var m Envelope
		if json.Unmarshal(raw, &m) != nil {
			errorReply(c, errors.New("Malformed JSON"))
			continue
		}
		s.mu.Lock()
		if seat == nil {
			if m.Type != "JOIN_ROOM" {
				err = errors.New("Join a room first")
			} else {
				room, seat, err = s.join(c, m)
				if err == nil {
					_ = ws.SetReadDeadline(time.Now().Add(60 * time.Second))
					c.send(map[string]any{"type": "WELCOME", "token": seat.Token, "playerId": seat.ID, "nationId": seat.NationID, "rules": room.Rules, "history": room.History, "room": s.roomState(room)})
					s.broadcastState(room)
				}
			}
		} else if seat.conn != c {
			err = errors.New("Seat reconnected elsewhere")
		} else {
			err = s.process(room, seat, m)
		}
		s.mu.Unlock()
		if err != nil {
			errorReply(c, err)
		}
	}
}
func (s *Server) sweep(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, r := range s.rooms {
		connected := false
		for _, p := range r.Players {
			if p.conn != nil {
				connected = true
			}
		}
		if !connected && now.Sub(r.Updated) > 72*time.Hour {
			delete(s.rooms, id)
			if s.dir != "" {
				_ = os.Remove(filepath.Join(s.dir, id+".json"))
			}
			continue
		}
		if r.Status == "ACTIVE" && !r.Deadline.IsZero() && now.After(r.Deadline) {
			if err := s.advance(r); err != nil {
				log.Printf("room %s: %v", r.ID, err)
			}
		}
	}
}
func (s *Server) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", s.handleWS)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "rooms": len(s.rooms), "connections": s.connections, "uptimeSeconds": int(time.Since(s.started).Seconds())})
	})
	return mux
}
func main() {
	addr := flag.String("addr", ":8080", "listen address")
	dir := flag.String("data", os.Getenv("RELAY_DATA_DIR"), "persistent relay journal directory")
	flag.Parse()
	if port := os.Getenv("PORT"); port != "" {
		*addr = ":" + port
	}
	if *dir == "" {
		*dir = "./relay-data"
	}
	relay, err := newServer(*dir)
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{Addr: *addr, Handler: relay.handler(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go func() {
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				relay.sweep(now)
			}
		}
	}()
	go func() {
		log.Printf("Chokepoint relay listening on %s", *addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()
	<-ctx.Done()
	relay.mu.Lock()
	for _, r := range relay.rooms {
		for _, p := range r.Players {
			if p.conn != nil {
				p.conn.close()
			}
		}
	}
	relay.mu.Unlock()
	shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
}
