// The API is stateless: Supabase owns room versions, access membership and limits.
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"
)

const maxFrame = 192 * 1024

type Envelope struct {
	RevisionRules     int               `json:"revisionRules,omitempty"`
	Simulation        int               `json:"simulation,omitempty"`
	PauseOnMiss       bool              `json:"pauseOnMiss,omitempty"`
	Intent            string            `json:"intent,omitempty"`
	Ready             bool              `json:"ready"`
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
	StraitID     string  `json:"straitId,omitempty"`
	Duration     int     `json:"duration,omitempty"`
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
	Receipts      map[string]string `json:"receipts,omitempty"`
	Misses        int
	Retired       bool
	AcceptedAt    int64
	OfflineAt     time.Time
	ConnectedAt   time.Time
	Ready         bool              `json:"ready,omitempty"`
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
type Reservation struct {
	User   string
	Nation string
	Until  time.Time
}
type ReplayInvite struct {
	Code    string   `json:"code"`
	Mode    string   `json:"mode"`
	Creator string   `json:"creator"`
	Players []string `json:"players"`
}
type Room struct {
	RevisionRules int                        `json:"revisionRules,omitempty"`
	Change        string                     `json:"change,omitempty"`
	Rematch       *ReplayInvite              `json:"rematch,omitempty"`
	Simulation    int                        `json:"simulation,omitempty"`
	Holds         []Reservation              `json:"holds,omitempty"`
	Paused        bool                       `json:"paused,omitempty"`
	PauseOnMiss   bool                       `json:"pauseOnMiss,omitempty"`
	Expiry        time.Time                  `json:"expiry,omitempty"`
	RequireReady  bool                       `json:"requireReady,omitempty"`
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
		players = append(players, map[string]any{"playerId": p.ID, "nationId": p.NationID, "displayName": seatName(p), "cabinet": p.Cabinet, "ready": p.Ready, "retired": p.Retired, "misses": p.Misses, "offlineAt": p.OfflineAt.UnixMilli(), "connected": now.Before(p.SeenUntil), "submitted": r.Pending[p.NationID] != nil})
	}
	var deadline int64
	if !r.Deadline.IsZero() {
		deadline = r.Deadline.UnixMilli()
	}
	sc := r.ScenarioID
	if sc == "" {
		sc = "STANDARD"
	}
	return map[string]any{"type": "ROOM_STATE", "revisionRules": r.RevisionRules, "change": r.Change, "rulesHash": r.RulesHash, "rematch": r.Rematch, "serverNowMs": now.UnixMilli(), "requireReady": r.RequireReady, "simulation": r.Simulation, "paused": r.Paused, "pauseOnMiss": r.PauseOnMiss, "expiresAt": r.Expiry.UnixMilli(), "reservations": heldNations(r, "", now), "roomId": r.ID, "seed": r.Seed, "difficulty": r.Difficulty, "cadence": r.Cadence, "maxTurns": effectiveMaxTurns(r), "scenarioId": sc, "currentTurn": r.Turn, "phase": r.Phase, "status": r.Status, "hostId": r.HostID, "players": players, "turnDeadlineMs": deadline}
}
func advanceAt(r *Room, at time.Time) {
	pause := false
	if r.Simulation == 2 {
		unattended := true
		for _, seat := range r.Players {
			seat.AcceptedAt = 0
			if seat.Retired {
				continue
			}
			if at.Before(seat.SeenUntil) || r.Pending[seat.NationID] != nil {
				unattended = false
			}
			if r.Pending[seat.NationID] != nil {
				seat.Misses = 0
			} else {
				seat.Misses++
			}
			if r.PauseOnMiss && r.Cadence == "2M" && seat.Misses == 2 {
				pause = true
			}
		}
		pause = pause || unattended
	}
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
		if pause {
			r.Paused = true
		} else {
			r.Deadline = at.Add(d)
		}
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

// Invites reveal settings and seat availability only. Recheck on join.
func heldNations(r *Room, user string, now time.Time) []string {
	ids := []string{}
	for _, h := range r.Holds {
		if h.User != user && now.Before(h.Until) {
			ids = append(ids, h.Nation)
		}
	}
	return ids
}
func previewRoom(r *Room, userID string) (map[string]any, error) {
	if r == nil {
		return nil, reject(404, "Room not found. Check the code with the host.")
	}
	occupied := heldNations(r, userID, time.Now())
	own := ""
	for _, seat := range r.Players {
		occupied = append(occupied, seat.NationID)
		if seat.UserID == userID {
			own = seat.NationID
		}
	}
	if own == "" && r.Status != "WAITING" {
		return nil, reject(409, "This match has already started.")
	}
	if own == "" && len(occupied) >= 4 {
		return nil, reject(409, "This room is full.")
	}
	return map[string]any{"roomId": r.ID, "occupied": occupied, "ownNation": own,
		"difficulty": r.Difficulty, "cadence": r.Cadence, "seed": r.Seed,
		"scenarioId": r.ScenarioID, "maxTurns": effectiveMaxTurns(r)}, nil
}

func joinRoom(r *Room, m Envelope, userID string, now time.Time) (*Room, *Seat, error) {
	if m.Intent != "" && m.Intent != "HOST" && m.Intent != "JOIN" {
		return nil, nil, reject(400, "Invalid room intent")
	}
	if m.Intent == "JOIN" && r == nil && m.Token == "" {
		return nil, nil, reject(404, "Room not found. Check the code with the host.")
	}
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
	if r != nil && m.Intent == "HOST" {
		return nil, nil, reject(409, "Room code in use. Generate a new code.")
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
	if !scenarios[scenarioID] || (scenarioID == "TWO_CANALS" && maxTurns != 15) {
		return nil, nil, reject(400, "Invalid scenario preset")
	}
	if r == nil {
		r = &Room{ID: m.RoomID, RequireReady: m.Intent == "HOST", Seed: m.Seed, Difficulty: m.Difficulty, Cadence: m.Cadence, MaxTurns: maxTurns, ScenarioID: scenarioID, RulesHash: m.RulesHash, Rules: m.Rules, Status: "WAITING", Turn: 1, Phase: "ORDERS", Pending: map[string]json.RawMessage{}, History: []Entry{}, Hashes: map[string]string{}, CovertSecret: newToken() + newToken()}
	}
	if len(r.Players) == 0 && m.Simulation == 2 && m.Intent == "HOST" {
		r.Simulation = 2
		r.PauseOnMiss = m.PauseOnMiss
	}
	if r.Simulation == 2 && m.Simulation != 2 {
		return nil, nil, reject(409, "Refresh to use this room’s rules.")
	}
	if r.RequireReady && m.Intent == "" {
		return nil, nil, reject(409, "Refresh the game to join rooms with a ready check.")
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
	if r.Simulation == 2 || len(r.Holds) > 0 {
		other := heldNations(r, userID, now)
		for _, id := range other {
			if id == m.PreferredNationID {
				return nil, nil, reject(409, "Nation reserved. Choose another nation.")
			}
		}
		if len(r.Players)+len(other) >= 4 {
			return nil, nil, reject(409, "All seats reserved.")
		}
		releaseHold(r, userID, now)
	}
	p := &Seat{ConnectedAt: now, ID: "p_" + newToken()[:16], UserID: userID, NationID: m.PreferredNationID, Token: newToken(), SessionID: m.SessionID, SeenUntil: now.Add(75 * time.Second), Cabinet: m.Cabinet}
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
	if (m.Type == "SUBMIT_COVERT" || m.Type == "SUBMIT_TURN") && (p.Retired || r.Paused) {
		return false, false, reject(409, "Seat retired or clock paused")
	}
	switch m.Type {
	case "SYNC_ROOM":
		return false, false, nil
	case "HEARTBEAT":
		returned := markPresent(r, p, now)
		return true, returned, nil
	case "REMATCH":
		if r.Status != "COMPLETE" || (m.Intent != "FRESH" && m.Intent != "ROTATE" && m.Intent != "DECLINE") {
			return false, false, reject(409, "Finish the campaign before arranging a rematch")
		}
		if r.Rematch == nil {
			if m.Intent == "DECLINE" {
				return false, false, nil
			}
			r.Rematch = &ReplayInvite{Code: "ROOM-" + strings.ToUpper(newToken()[:12]), Mode: m.Intent, Creator: p.ID}
		}
		if m.Intent != "DECLINE" && m.Intent != r.Rematch.Mode {
			return false, false, reject(409, "Another rematch was proposed. Review the new terms.")
		}
		players := []string{}
		for _, id := range r.Rematch.Players {
			if id != p.ID {
				players = append(players, id)
			}
		}
		if m.Intent != "DECLINE" {
			players = append(players, p.ID)
		}
		r.Rematch.Players = players
		if len(players) == 0 {
			r.Rematch = nil
		} else if m.Intent == "DECLINE" && r.Rematch.Creator == p.ID {
			r.Rematch.Creator = players[0]
		}
		return true, true, nil
	case "TRANSFER_HOST", "RELEASE_SEAT":
		if r.Status != "WAITING" || p.ID != r.HostID {
			return false, false, reject(403, "Only a waiting host can manage seats")
		}
		for i, q := range r.Players {
			if q == p || q.NationID != m.NationID {
				continue
			}
			if m.Type == "TRANSFER_HOST" && now.Before(q.SeenUntil) {
				r.HostID = q.ID
				return true, true, nil
			}
			if m.Type == "RELEASE_SEAT" && !q.OfflineAt.IsZero() && now.Sub(q.OfflineAt) >= 60*time.Second && !now.Before(q.SeenUntil) {
				r.Players = append(r.Players[:i], r.Players[i+1:]...)
				return true, true, nil
			}
		}
		return false, false, reject(409, "Seat unavailable or still within the reconnect grace period")
	case "RESUME_CLOCK":
		if !r.Paused || p.Retired {
			return false, false, reject(409, "Clock unavailable")
		}
		r.Paused = false
		r.Deadline = now.Add(cadenceDuration(r.Cadence))
		return true, true, nil
	case "RETIRE":
		if r.Status != "ACTIVE" || p.Retired {
			return false, false, reject(409, "Cannot retire this seat")
		}
		active := 0
		for _, q := range r.Players {
			if !q.Retired {
				active++
			}
		}
		if active < 2 {
			return false, false, reject(409, "The last player must remain to finish the game")
		}
		p.Retired = true
		appendRoomMessage(r, p, "retire", "", "", now)
		if allSubmitted(r) {
			advanceAt(r, now)
		}
		return true, true, nil
	case "SET_SETTINGS":
		if r.Simulation != 2 || r.Status != "WAITING" || r.HostID != p.ID || m.RevisionRules != r.RevisionRules {
			return false, false, reject(409, "Only the current host can edit a waiting table")
		}
		if !validCadence(m.Cadence) || (m.Difficulty != "Standard" && m.Difficulty != "Hardcore" && m.Difficulty != "Chaos") {
			return false, false, reject(400, "Invalid match settings")
		}
		r.Change = fmt.Sprintf("Timer %s → %s · Difficulty %s → %s", r.Cadence, m.Cadence, r.Difficulty, m.Difficulty)
		r.Difficulty = m.Difficulty
		r.Cadence = m.Cadence
		r.PauseOnMiss = m.Cadence == "2M" && m.PauseOnMiss
		for _, seat := range r.Players {
			seat.Ready = false
		}
		r.RevisionRules++
		return true, true, nil
	case "SET_READY":
		if r.RevisionRules != m.RevisionRules {
			return false, false, reject(409, "Settings changed. Review the new rules first.")
		}
		if r.Status != "WAITING" || !r.RequireReady {
			return false, false, reject(409, "This room is not accepting ready changes.")
		}
		p.Ready = m.Ready
		return true, true, nil
	case "LEAVE_ROOM":
		p.Ready = false
		if p.Presence != "offline" {
			appendRoomMessage(r, p, "leave", "", "", now)
		}
		if p.OfflineAt.IsZero() {
			p.OfflineAt = now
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
		if r.RevisionRules != m.RevisionRules {
			return false, false, reject(409, "Settings changed. Review the new rules first.")
		}
		if len(heldNations(r, "", now)) > 0 {
			return false, false, reject(409, "A guest is choosing a cabinet")
		}
		if r.Status != "WAITING" || p.ID != r.HostID || len(r.Players) < 2 {
			return false, false, reject(400, "Only the host can start a room with at least two players")
		}
		for _, seat := range r.Players {
			if r.RequireReady && !seat.Ready {
				return false, false, reject(409, "Wait for every player to mark ready.")
			}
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
		if r.Pending[p.NationID] != nil {
			return false, false, reject(409, "Orders already locked")
		}
		if r.Status != "ACTIVE" || r.Phase != "ORDERS" {
			return false, false, reject(400, "Covert operations can only be staged during active orders")
		}
		if err = stageServerCovertOp(r, p.NationID, m.CovertOp); err != nil {
			return false, false, err
		}
		// Do not notify other players when a secret covert op is staged!
		return true, false, nil
	case "SUBMIT_TURN":
		receiptID := fmt.Sprintf("%d/%s", m.Turn, m.Phase)
		digest := ""
		if r.Simulation == 2 && m.NationID == p.NationID {
			// JSONB may reorder object keys. Hash the normalized request, including
			// private terms, before committing so a retry never executes it twice.
			var payload any
			if e := json.Unmarshal(m.Submission, &payload); e != nil {
				return false, false, reject(400, "Invalid submission")
			}
			canonical, _ := json.Marshal([]any{payload, m.CovertOp})
			digest = fmt.Sprintf("%x", sha256.Sum256(canonical))
			if p.Receipts[receiptID] == digest {
				return false, false, nil
			}
		}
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
		// Commit both parts together. Only the public plan enters history.
		if m.CovertOp != nil {
			if r.Phase != "ORDERS" {
				return false, false, reject(400, "Only orders can include a covert operation")
			}
			if err = stageServerCovertOp(r, p.NationID, m.CovertOp); err != nil {
				return false, false, err
			}
		}
		r.Pending[p.NationID] = m.Submission
		if digest != "" {
			if p.Receipts == nil {
				p.Receipts = map[string]string{}
			}
			p.Receipts[receiptID] = digest
		}
		p.AcceptedAt = now.UnixMilli()
		if allSubmitted(r) {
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
		r.Desync = false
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
		if m.Type == "RESERVE" || m.Type == "RELEASE" {
			if r == nil || r.Status != "WAITING" {
				return nil, reject(409, "Room unavailable")
			}
			if r.Simulation != 2 {
				return map[string]any{"seconds": 0}, nil
			}
			releaseHold(r, userID, now)
			if m.Type == "RESERVE" {
				info, e := previewRoom(r, userID)
				if e != nil {
					return nil, e
				}
				if info["ownNation"] != "" || !nations[m.NationID] {
					return nil, reject(409, "Invalid seat")
				}
				for _, id := range info["occupied"].([]string) {
					if id == m.NationID {
						return nil, reject(409, "Nation taken. Choose another.")
					}
				}
				r.Holds = append(r.Holds, Reservation{userID, m.NationID, now.Add(90 * time.Second)})
			}
			ok, e := s.store.commit(ctx, r, revision, "", true)
			if e != nil {
				return nil, e
			}
			if !ok {
				continue
			}
			return map[string]any{"nationId": m.NationID, "seconds": 90}, nil
		}
		if m.Type == "PREVIEW_ROOM" {
			info, e := previewRoom(r, userID)
			if e == nil && r.Simulation == 2 {
				info["rulesHash"] = r.RulesHash
				info["simulation"] = r.Simulation
				info["pauseOnMiss"] = r.PauseOnMiss
				info["reservations"] = heldNations(r, userID, now)
				names := map[string]string{}
				for _, q := range r.Players {
					names[q.NationID] = seatName(q)
				}
				info["occupants"] = names
			}
			return info, e
		}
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
			if electHost(r, now) {
				presenceChanged = true
			}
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
				if r.Simulation != 2 {
					r.Hashes = map[string]string{}
					r.Desync = false
				} else {
					delete(r.Hashes, p.NationID)
				}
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
			r.Expiry = now.Add(72 * time.Hour)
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
		response := map[string]any{"type": "SYNC", "room": roomState(r, now), "revision": revision, "history": r.History[m.Since:], "historyFrom": m.Since, "desync": r.Desync, "chat": chat, "chatCursor": r.MessageSeq, "covertView": covertViewFor(r, p.NationID), "acceptedAt": p.AcceptedAt, "receipt": r.Pending[p.NationID]}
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

func allSubmitted(r *Room) bool {
	for _, p := range r.Players {
		if !p.Retired && r.Pending[p.NationID] == nil {
			return false
		}
	}
	return true
}
func releaseHold(r *Room, user string, now time.Time) {
	kept := r.Holds[:0]
	for _, h := range r.Holds {
		if h.User != user && now.Before(h.Until) {
			kept = append(kept, h)
		}
	}
	r.Holds = kept
}
func electHost(r *Room, now time.Time) bool {
	if !r.RequireReady || r.Status != "WAITING" {
		return false
	}
	var next *Seat
	for _, q := range r.Players {
		if q.ID == r.HostID && (now.Before(q.SeenUntil) || q.OfflineAt.IsZero() || now.Sub(q.OfflineAt) < time.Minute) {
			return false
		}
		if q.Ready && now.Before(q.SeenUntil) && (next == nil || q.ConnectedAt.Before(next.ConnectedAt)) {
			next = q
		}
	}
	if next == nil || next.ID == r.HostID {
		return false
	}
	r.HostID = next.ID
	return true
}
