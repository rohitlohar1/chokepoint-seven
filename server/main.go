// The API is stateless: Supabase owns room versions, access membership and limits.
package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"sort"
	"time"
)

const maxFrame = 192 * 1024

type Envelope struct {
	Type              string            `json:"type"`
	RoomID            string            `json:"roomId"`
	Token             string            `json:"token"`
	SessionID         string            `json:"sessionId"`
	PreferredNationID string            `json:"preferredNationId"`
	NationID          string            `json:"nationId"`
	Seed              uint32            `json:"seed"`
	Cadence           string            `json:"cadence"`
	Difficulty        string            `json:"difficulty"`
	MaxTurns          int               `json:"maxTurns,omitempty"`
	ScenarioID        string            `json:"scenarioId,omitempty"`
	CovertOp          *CovertOrder      `json:"covertOp,omitempty"`
	Cabinet           map[string]string `json:"cabinet"`
	RulesHash         string            `json:"rulesHash"`
	Rules             json.RawMessage   `json:"rules"`
	Turn              int               `json:"turn"`
	Phase             string            `json:"phase"`
	Submission        json.RawMessage   `json:"submission"`
	StateHash         string            `json:"stateHash"`
	Since             int               `json:"since"`
	DisplayName       string            `json:"displayName"`
	Message           string            `json:"message"`
	MessageID         string            `json:"messageId"`
	ChatSince         int64             `json:"chatSince"`
}
type ContractOrder struct {
	OriginID string `json:"originId"`
	DestID   string `json:"destId"`
	CargoID  string `json:"cargoId"`
	Duration int    `json:"duration"`
	Coverage string `json:"coverage"`
}
type TreatyOrder struct {
	PartnerID    string  `json:"partnerId"`
	Type         string  `json:"type"`
	Compensation int     `json:"compensation"`
	Stance       *string `json:"stance,omitempty"`
}
type DoctrineOrder struct {
	DoctrineID string  `json:"doctrineId"`
	BranchID   *string `json:"branchId,omitempty"`
}
type CongressOrder struct {
	Type     string  `json:"type"`
	TargetID *string `json:"targetId,omitempty"`
}
type AuthorityOrder struct {
	AuthID string `json:"authId"`
	Kind   string `json:"kind"`
}
type MegaprojectOrder struct {
	Kind      string  `json:"kind"`
	ProjectID *string `json:"projectId,omitempty"`
	Amount    int     `json:"amount,omitempty"`
}
type SpecialistOrder struct {
	Kind         string  `json:"kind"`
	SpecialistID *string `json:"specialistId,omitempty"`
}
type ResearchOrder struct {
	TechID string `json:"techId"`
}
type SupplyOrder struct {
	Kind      string `json:"kind"`
	Commodity string `json:"commodity"`
}
type TaskforceOrder struct {
	TFIndex  int    `json:"tfIndex"`
	StraitID string `json:"straitId"`
	Mission  string `json:"mission"`
}
type WorldShockOrder struct {
	ShockID string `json:"shockId"`
}
type GeoProjectOrder struct {
	ProjectID string `json:"projectId"`
	Amount    int    `json:"amount"`
}
type LegacyOrder struct {
	LegacyID string `json:"legacyId"`
	Choice   string `json:"choice"`
}
type CovertOrder struct {
	OpType   string `json:"opType"`
	TargetID string `json:"targetId,omitempty"`
}
type Submission struct {
	Purge             bool              `json:"purge,omitempty"`
	CrisisChoice      string            `json:"crisisChoice"`
	Orders            []string          `json:"orders"`
	StraitID          string            `json:"straitId"`
	RivalID           string            `json:"rivalId"`
	Ult               bool              `json:"ult"`
	Stake             int               `json:"stake"`
	Intent            string            `json:"intent"`
	RedPhone          *string           `json:"redPhone"`
	Vote              string            `json:"vote,omitempty"`
	Contract          *ContractOrder    `json:"contract,omitempty"`
	PortProject       *string           `json:"portProject,omitempty"`
	TreatyProposal    *TreatyOrder      `json:"treatyProposal,omitempty"`
	TreatyResponses   map[string]string `json:"treatyResponses,omitempty"`
	DoctrinePick      *DoctrineOrder    `json:"doctrinePick,omitempty"`
	CongressProposal  *CongressOrder    `json:"congressProposal,omitempty"`
	CongressVote      *string           `json:"congressVote,omitempty"`
	AuthorityAction   *AuthorityOrder   `json:"authorityAction,omitempty"`
	MegaprojectAction *MegaprojectOrder `json:"megaprojectAction,omitempty"`
	SpecialistAction  *SpecialistOrder  `json:"specialistAction,omitempty"`
	ResearchAction    *ResearchOrder    `json:"researchAction,omitempty"`
	SupplyAction      *SupplyOrder      `json:"supplyAction,omitempty"`
	TaskforceAction   *TaskforceOrder   `json:"taskforceAction,omitempty"`
	WorldShockAction  *WorldShockOrder  `json:"worldShockAction,omitempty"`
	GeoProjectAction  *GeoProjectOrder  `json:"geoProjectAction,omitempty"`
	LegacyAction      *LegacyOrder      `json:"legacyAction,omitempty"`
	CovertAction      *CovertOrder      `json:"covertAction,omitempty"`
}
type Seat struct {
	ID            string            `json:"playerId"`
	UserID        string            `json:"userId"`
	NationID      string            `json:"nationId"`
	Token         string            `json:"token"`
	SessionID     string            `json:"sessionId"`
	SeenUntil     time.Time         `json:"seenUntil"`
	Cabinet       map[string]string `json:"cabinet"`
	DisplayName   string            `json:"displayName,omitempty"`
	Presence      string            `json:"presence,omitempty"`
	NameUpdatedAt time.Time         `json:"nameUpdatedAt,omitempty"`
	ChatWindow    time.Time         `json:"chatWindow,omitempty"`
	ChatCount     int               `json:"chatCount,omitempty"`
	LastChatAt    time.Time         `json:"lastChatAt,omitempty"`
	LastChatID    string            `json:"lastChatId,omitempty"`
	LastChatText  string            `json:"lastChatText,omitempty"`
}
type Entry struct {
	Turn        int                        `json:"turn"`
	Phase       string                     `json:"phase"`
	Submissions map[string]json.RawMessage `json:"submissions"`
}
type Room struct {
	ID            string                     `json:"roomId"`
	Seed          uint32                     `json:"seed"`
	Difficulty    string                     `json:"difficulty"`
	Cadence       string                     `json:"cadence"`
	MaxTurns      int                        `json:"maxTurns,omitempty"`
	ScenarioID    string                     `json:"scenarioId,omitempty"`
	RulesHash     string                     `json:"rulesHash"`
	Rules         json.RawMessage            `json:"rules"`
	Status        string                     `json:"status"`
	Turn          int                        `json:"currentTurn"`
	Phase         string                     `json:"phase"`
	HostID        string                     `json:"hostId"`
	Players       []*Seat                    `json:"players"`
	Pending       map[string]json.RawMessage `json:"pending"`
	History       []Entry                    `json:"history"`
	Deadline      time.Time                  `json:"deadline"`
	Hashes        map[string]string          `json:"hashes"`
	Desync        bool                       `json:"desync"`
	Messages      []RoomMessage              `json:"messages,omitempty"`
	MessageSeq    int64                      `json:"messageSeq,omitempty"`
	CovertSecret  string                     `json:"covertSecret,omitempty"`
	CovertOps     []ServerCovertOp           `json:"covertOps,omitempty"`
	NextCovertSeq int                        `json:"nextCovertSeq,omitempty"`
}
type storedRoom struct {
	Revision int64 `json:"revision"`
	State    *Room `json:"state"`
}
type roomStore interface {
	load(context.Context, string) (*storedRoom, error)
	rules(context.Context, string) (json.RawMessage, error)
	commit(context.Context, *Room, int64, string, bool) (bool, error)
	allow(context.Context, string, string) (bool, error)
	user(context.Context, string) (string, error)
	due(context.Context) ([]string, error)
	health(context.Context) error
}
type Server struct {
	store      roomStore
	origins    map[string]bool
	vercel     bool
	cronSecret string
	ipSecret   string
}
type apiError struct {
	status  int
	message string
	code    string
}

func (e *apiError) Error() string             { return e.message }
func reject(status int, message string) error { return &apiError{status, message, ""} }
func newToken() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}
func seatFor(r *Room, m Envelope, userID string) (*Seat, error) {
	for _, p := range r.Players {
		if p.UserID == userID && subtle.ConstantTimeCompare([]byte(p.Token), []byte(m.Token)) == 1 {
			if p.SessionID != m.SessionID && m.Type != "JOIN_ROOM" {
				return nil, &apiError{409, "This seat was reconnected in another tab.", "SEAT_REPLACED"}
			}
			return p, nil
		}
	}
	return nil, reject(403, "Invalid saved seat; use the browser that joined this room")
}
func roomState(r *Room, now time.Time) map[string]any {
	players := []map[string]any{}
	for _, p := range r.Players {
		players = append(players, map[string]any{"playerId": p.ID, "nationId": p.NationID, "displayName": seatName(p), "cabinet": p.Cabinet, "connected": now.Before(p.SeenUntil), "submitted": r.Pending[p.NationID] != nil})
	}
	var deadline int64
	if !r.Deadline.IsZero() {
		deadline = r.Deadline.UnixMilli()
	}
	sc := r.ScenarioID
	if sc == "" {
		sc = "STANDARD"
	}
	return map[string]any{"type": "ROOM_STATE", "roomId": r.ID, "seed": r.Seed, "difficulty": r.Difficulty, "cadence": r.Cadence, "maxTurns": effectiveMaxTurns(r), "scenarioId": sc, "currentTurn": r.Turn, "phase": r.Phase, "status": r.Status, "hostId": r.HostID, "players": players, "turnDeadlineMs": deadline}
}
func advanceAt(r *Room, at time.Time) {
	if r.Phase == "ORDERS" {
		resolveServerCovertOps(r)
	}
	r.History = append(r.History, Entry{r.Turn, r.Phase, r.Pending})
	r.Pending = map[string]json.RawMessage{}
	r.Hashes = map[string]string{}
	r.Desync = false
	maxT := effectiveMaxTurns(r)
	if r.Phase == "ORDERS" && isSummitTurn(r.Turn, maxT) {
		r.Phase = "VOTE"
	} else if r.Turn == maxT {
		r.Status = "COMPLETE"
	} else {
		r.Turn++
		r.Phase = "ORDERS"
	}
	r.Deadline = time.Time{}
	if d := cadenceDuration(r.Cadence); d > 0 && r.Status == "ACTIVE" {
		r.Deadline = at.Add(d)
	}
}
func catchUp(r *Room, now time.Time) bool {
	changed := false
	for r.Status == "ACTIVE" && !r.Deadline.IsZero() && !now.Before(r.Deadline) {
		advanceAt(r, r.Deadline)
		changed = true
	}
	return changed
}
func joinRoom(r *Room, m Envelope, userID string, now time.Time) (*Room, *Seat, error) {
	if !nations[m.PreferredNationID] {
		return nil, nil, reject(400, "Invalid nation")
	}
	if m.Token != "" {
		if r == nil {
			return nil, nil, reject(410, "Room expired; create a new room")
		}
		p, err := seatFor(r, m, userID)
		if err != nil {
			return nil, nil, err
		}
		if p.NationID != m.PreferredNationID {
			return nil, nil, reject(403, "Saved seat belongs to another nation")
		}
		p.SessionID = m.SessionID
		if err := updateName(r, p, m.DisplayName, now); err != nil {
			return nil, nil, err
		}
		markPresent(r, p, now)
		return r, p, nil
	}
	rules := m.Rules
	if r != nil {
		rules = r.Rules
	}
	// Auth identity recovers a join whose successful HTTP response was lost.
	if r != nil {
		for _, p := range r.Players {
			if p.UserID == userID && p.NationID == m.PreferredNationID {
				p.SessionID = m.SessionID
				if err := updateName(r, p, m.DisplayName, now); err != nil {
					return nil, nil, err
				}
				markPresent(r, p, now)
				return r, p, nil
			}
		}
	}
	if !validCabinet(m.Cabinet, rules) || !hashPattern.MatchString(m.RulesHash) || len(m.Rules) == 0 || len(m.Rules) > 128*1024 || !json.Valid(m.Rules) || !validCadence(m.Cadence) || (m.Difficulty != "Standard" && m.Difficulty != "Hardcore" && m.Difficulty != "Chaos") || m.Seed == 0 {
		return nil, nil, reject(400, "Invalid match settings")
	}
	maxTurns := m.MaxTurns
	if maxTurns == 0 {
		maxTurns = 15
	}
	if maxTurns != 15 && maxTurns != 30 && maxTurns != 45 {
		return nil, nil, reject(400, "Invalid campaign length")
	}
	scenarioID := m.ScenarioID
	if scenarioID == "" {
		scenarioID = "STANDARD"
	}
	if !scenarios[scenarioID] {
		return nil, nil, reject(400, "Invalid scenario preset")
	}
	if r == nil {
		r = &Room{ID: m.RoomID, Seed: m.Seed, Difficulty: m.Difficulty, Cadence: m.Cadence, MaxTurns: maxTurns, ScenarioID: scenarioID, RulesHash: m.RulesHash, Rules: m.Rules, Status: "WAITING", Turn: 1, Phase: "ORDERS", Pending: map[string]json.RawMessage{}, History: []Entry{}, Hashes: map[string]string{}, CovertSecret: newToken() + newToken()}
	}
	if r.Status != "WAITING" {
		return nil, nil, reject(400, "Match already started; reconnect with your saved seat")
	}
	if len(r.Players) >= 4 {
		return nil, nil, reject(400, "Room is full")
	}
	if r.RulesHash != m.RulesHash {
		return nil, nil, reject(400, "Players must use the same rules data")
	}
	for _, p := range r.Players {
		if p.NationID == m.PreferredNationID {
			return nil, nil, reject(400, "Nation already taken")
		}
		if p.UserID == userID {
			return nil, nil, reject(400, "This browser already has a seat in the room; rejoin that nation")
		}
	}
	p := &Seat{ID: "p_" + newToken()[:16], UserID: userID, NationID: m.PreferredNationID, Token: newToken(), SessionID: m.SessionID, SeenUntil: now.Add(75 * time.Second), Cabinet: m.Cabinet}
	name, err := availableName(r, p, m.DisplayName)
	if err != nil {
		return nil, nil, err
	}
	p.DisplayName = name
	p.Presence = "online"
	r.Players = append(r.Players, p)
	appendRoomMessage(r, p, "join", "", "", now)
	if r.HostID == "" {
		r.HostID = p.ID
	}
	return r, p, nil
}
func process(r *Room, p *Seat, m Envelope, now time.Time) (changed, notify bool, err error) {
	switch m.Type {
	case "SYNC_ROOM":
		return false, false, nil
	case "HEARTBEAT":
		returned := markPresent(r, p, now)
		return true, returned, nil
	case "LEAVE_ROOM":
		if p.Presence != "offline" {
			appendRoomMessage(r, p, "leave", "", "", now)
		}
		p.SeenUntil = time.Time{}
		p.Presence = "offline"
		return true, true, nil
	case "RENAME_PLAYER":
		if m.DisplayName == "" {
			return false, false, reject(400, "Enter a name with 2–24 characters")
		}
		if err := updateName(r, p, m.DisplayName, now); err != nil {
			return false, false, err
		}
		return true, true, nil
	case "SEND_CHAT":
		return sendChat(r, p, m, now)
	case "START_GAME":
		if r.Status != "WAITING" || p.ID != r.HostID || len(r.Players) < 2 {
			return false, false, reject(400, "Only the host can start a room with at least two players")
		}
		for _, seat := range r.Players {
			if !now.Before(seat.SeenUntil) {
				return false, false, reject(400, "Wait for every player to connect")
			}
		}
		sort.Slice(r.Players, func(i, j int) bool { return r.Players[i].NationID < r.Players[j].NationID })
		r.Status = "ACTIVE"
		if d := cadenceDuration(r.Cadence); d > 0 {
			r.Deadline = now.Add(d)
		}
	case "SUBMIT_COVERT":
		if r.Status != "ACTIVE" || r.Phase != "ORDERS" {
			return false, false, reject(400, "Covert operations can only be staged during active orders")
		}
		if err = stageServerCovertOp(r, p.NationID, m.CovertOp); err != nil {
			return false, false, err
		}
		// Do not notify other players when a secret covert op is staged!
		return true, false, nil
	case "SUBMIT_TURN":
		if r.Status != "ACTIVE" || m.Turn != r.Turn || m.Phase != r.Phase {
			return false, false, reject(400, "Submission does not match the active turn and phase")
		}
		if m.NationID != p.NationID {
			return false, false, reject(403, "Cannot submit orders for another nation")
		}
		if r.Pending[p.NationID] != nil {
			return false, false, reject(400, "Orders already locked")
		}
		if err = validateSubmission(m.Submission, p.NationID, r.Phase); err != nil {
			return false, false, reject(400, err.Error())
		}
		r.Pending[p.NationID] = m.Submission
		if len(r.Pending) == len(r.Players) {
			advanceAt(r, now)
		}
	case "HASH_ACK":
		if len(r.History) == 0 || m.NationID != p.NationID || !hashPattern.MatchString(m.StateHash) {
			return false, false, reject(400, "Invalid state acknowledgement")
		}
		last := r.History[len(r.History)-1]
		if m.Turn != last.Turn || m.Phase != last.Phase {
			for _, e := range r.History {
				if m.Turn == e.Turn && m.Phase == e.Phase {
					return false, false, nil
				}
			}
			return false, false, reject(400, "Invalid state acknowledgement")
		}
		r.Hashes[p.NationID] = m.StateHash
		for _, hash := range r.Hashes {
			if hash != m.StateHash {
				r.Desync = true
			}
		}
		return true, r.Desync, nil
	default:
		return false, false, reject(400, "Unknown relay command")
	}
	return true, true, nil
}
func (s *Server) command(ctx context.Context, m Envelope, userID, ip string) (map[string]any, error) {
	if !roomPattern.MatchString(m.RoomID) || !sessionPattern.MatchString(m.SessionID) {
		return nil, reject(400, "Invalid room code or session")
	}
	if m.Type != "JOIN_ROOM" && len(m.Rules) > 0 {
		return nil, reject(400, "Rules belong only in the join request")
	}
	if m.Since < 0 || m.Since > 50 || m.ChatSince < 0 {
		return nil, reject(400, "Invalid history cursor")
	}
	for attempt := 0; attempt < 8; attempt++ {
		stored, err := s.store.load(ctx, m.RoomID)
		if err != nil {
			return nil, err
		}
		var r *Room
		var revision int64
		if stored != nil {
			r = stored.State
			revision = stored.Revision
		}
		now := time.Now()
		caughtUp := false
		if r != nil {
			caughtUp = catchUp(r, now)
		}
		// Save expired turns independently, even if the incoming command is stale.
		if caughtUp {
			ok, err := s.store.commit(ctx, r, revision, "", true)
			if err != nil {
				return nil, err
			}
			if !ok {
				continue
			}
			revision++
		}
		var p *Seat
		changed, notify := false, false
		presenceChanged := false
		if r != nil {
			presenceChanged = reconcilePresence(r, now)
		}
		if m.Type == "JOIN_ROOM" {
			if r != nil {
				r.Rules, err = s.store.rules(ctx, r.ID)
				if err != nil {
					return nil, err
				}
			}
			r, p, err = joinRoom(r, m, userID, now)
			if err == nil {
				// Replaying the canonical history starts a fresh comparison round.
				r.Hashes = map[string]string{}
				r.Desync = false
			}
			changed = true
			notify = true
		} else {
			if r == nil {
				return nil, reject(410, "Room expired; create a new room")
			}
			p, err = seatFor(r, m, userID)
			if err == nil {
				changed, notify, err = process(r, p, m, now)
			}
		}
		if err != nil {
			return nil, err
		}
		changed = changed || presenceChanged
		notify = notify || presenceChanged
		if changed {
			creator := ""
			if revision == 0 {
				creator = ip
			}
			ok, e := s.store.commit(ctx, r, revision, creator, notify)
			if e != nil {
				return nil, e
			}
			if !ok {
				continue
			}
			revision++
		}
		if m.Since > len(r.History) {
			return nil, reject(409, "Replay cursor is ahead of the room; reconnect")
		}
		chat := []RoomMessage{}
		for _, message := range r.Messages {
			if message.Sequence > m.ChatSince {
				chat = append(chat, message)
			}
		}
		response := map[string]any{"type": "SYNC", "room": roomState(r, now), "revision": revision, "history": r.History[m.Since:], "historyFrom": m.Since, "desync": r.Desync, "chat": chat, "chatCursor": r.MessageSeq, "covertView": covertViewFor(r, p.NationID)}
		if m.Type == "JOIN_ROOM" {
			response["type"] = "WELCOME"
			response["token"] = p.Token
			response["playerId"] = p.ID
			response["nationId"] = p.NationID
			response["rules"] = r.Rules
		}
		return response, nil
	}
	return nil, reject(409, "Room is busy; retry the command")
}
func (s *Server) sweep(ctx context.Context) (int, error) {
	ids, err := s.store.due(ctx)
	if err != nil {
		return 0, err
	}
	updated := 0
	for _, id := range ids {
		for attempt := 0; attempt < 8; attempt++ {
			room, err := s.store.load(ctx, id)
			if err != nil {
				return updated, err
			}
			if room == nil || !catchUp(room.State, time.Now()) {
				break
			}
			ok, err := s.store.commit(ctx, room.State, room.Revision, "", true)
			if err != nil {
				return updated, err
			}
			if ok {
				updated++
				break
			}
		}
	}
	return updated, nil
}
func main() {
	s, err := configuredServer(os.Getenv)
	if err != nil {
		log.Fatal(err)
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{Addr: ":" + port, Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
	log.Printf("Chokepoint API listening on :%s", port)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(fmt.Errorf("API: %w", err))
	}
}
