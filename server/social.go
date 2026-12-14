package main

import (
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const maxRoomMessages = 60

var messageIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,80}$`)

// Author identity, country and timestamps always come from the verified seat.
// These messages are separate from the deterministic game command history.
type RoomMessage struct {
	Sequence int64     `json:"sequence"`
	ID       string    `json:"id"`
	PlayerID string    `json:"playerId"`
	NationID string    `json:"nationId"`
	Name     string    `json:"name"`
	Kind     string    `json:"kind"`
	Text     string    `json:"text,omitempty"`
	SentAt   time.Time `json:"sentAt"`
}

func seatName(p *Seat) string {
	if p.DisplayName != "" {
		return p.DisplayName
	}
	return "Captain " + p.NationID
}

func availableName(r *Room, p *Seat, input string) (string, error) {
	if input == "" {
		return seatName(p), nil
	}
	if len(input) > 192 || !utf8.ValidString(input) {
		return "", reject(400, "Enter a name with 2–24 characters")
	}
	for _, c := range input {
		if unicode.IsControl(c) || unicode.Is(unicode.Cf, c) {
			return "", reject(400, "Names cannot contain hidden or control characters")
		}
	}
	name := strings.Join(strings.Fields(input), " ")
	if n := utf8.RuneCountInString(name); n < 2 || n > 24 {
		return "", reject(400, "Enter a name with 2–24 characters")
	}
	for _, other := range r.Players {
		if other.ID != p.ID && strings.EqualFold(seatName(other), name) {
			return "", reject(409, "That name is taken in this room; add a nickname")
		}
	}
	return name, nil
}

func updateName(r *Room, p *Seat, input string, now time.Time) error {
	if input == "" {
		return nil
	}
	name, err := availableName(r, p, input)
	if err != nil {
		return err
	}
	if name == seatName(p) {
		return nil
	}
	if now.Before(p.NameUpdatedAt.Add(10 * time.Second)) {
		return reject(429, "Give your new name ten seconds to settle in")
	}
	previous := seatName(p)
	p.DisplayName = name
	p.NameUpdatedAt = now
	appendRoomMessage(r, p, "rename", previous, "", now)
	return nil
}

func appendRoomMessage(r *Room, p *Seat, kind, text, id string, now time.Time) {
	r.MessageSeq++
	if id == "" {
		id = "event-" + newToken()[:20]
	}
	r.Messages = append(r.Messages, RoomMessage{Sequence: r.MessageSeq, ID: id, PlayerID: p.ID, NationID: p.NationID, Name: seatName(p), Kind: kind, Text: text, SentAt: now.UTC()})
	if len(r.Messages) > maxRoomMessages {
		r.Messages = append([]RoomMessage(nil), r.Messages[len(r.Messages)-maxRoomMessages:]...)
	}
}

func sendChat(r *Room, p *Seat, m Envelope, now time.Time) (bool, bool, error) {
	text := strings.TrimSpace(strings.ReplaceAll(m.Message, "\r\n", "\n"))
	if !messageIDPattern.MatchString(m.MessageID) || len(text) > 1120 || !utf8.ValidString(text) || utf8.RuneCountInString(text) > 280 || text == "" {
		return false, false, reject(400, "Messages need 1–280 characters and a valid message ID")
	}
	for _, c := range text {
		if unicode.IsControl(c) && c != '\n' && c != '\t' {
			return false, false, reject(400, "Message contains unsupported control characters")
		}
	}
	// Keep the latest receipt even after the visible message ring is trimmed.
	if p.LastChatID == m.MessageID {
		if p.LastChatText != text {
			return false, false, reject(409, "Use a new message ID for a different message")
		}
		return false, false, nil
	}
	for _, previous := range r.Messages {
		if previous.ID == m.MessageID {
			if previous.PlayerID != p.ID || previous.Text != text || previous.Kind != "chat" {
				return false, false, reject(409, "This message ID is already in use")
			}
			return false, false, nil
		}
	}
	if now.Before(p.LastChatAt.Add(time.Second)) {
		return false, false, reject(429, "Easy, ambassador. Give the room a second between messages")
	}
	if !now.Before(p.ChatWindow.Add(time.Minute)) {
		p.ChatWindow = now
		p.ChatCount = 0
	}
	if p.ChatCount >= 12 {
		return false, false, reject(429, "Diplomatic pause: twelve messages per minute. Try again shortly")
	}
	p.ChatCount++
	p.LastChatAt = now
	p.LastChatID = m.MessageID
	p.LastChatText = text
	appendRoomMessage(r, p, "chat", text, m.MessageID, now)
	return true, true, nil
}

func markPresent(r *Room, p *Seat, now time.Time) bool {
	returned := p.Presence == "offline"
	if returned {
		appendRoomMessage(r, p, "return", "", "", now)
	}
	if p.Presence != "online" {
		p.ConnectedAt = now
	}
	p.OfflineAt = time.Time{}
	p.Presence = "online"
	p.SeenUntil = now.Add(75 * time.Second)
	return returned
}

func reconcilePresence(r *Room, now time.Time) bool {
	changed := false
	for _, p := range r.Players {
		// Existing rooms are upgraded quietly, without historical departure spam.
		if p.Presence == "" {
			if now.Before(p.SeenUntil) {
				if p.Presence != "online" {
					p.ConnectedAt = now
				}
				p.OfflineAt = time.Time{}
				p.Presence = "online"
			} else {
				p.Ready = false
				p.OfflineAt = p.SeenUntil
				p.Presence = "offline"
			}
			changed = true
			continue
		}
		if p.Presence == "online" && !now.Before(p.SeenUntil) {
			p.Ready = false
			p.OfflineAt = p.SeenUntil
			p.Presence = "offline"
			appendRoomMessage(r, p, "disconnect", "", "", now)
			changed = true
		}
	}
	return changed
}
