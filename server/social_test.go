package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestNamesAreValidatedUniqueAndOwnedByTheSeat(t *testing.T) {
	s := testServer(newMemoryStore())
	a := settings("NAU")
	a.DisplayName = "  Rohit   L  "
	welcome := call(t, s, a, "user-a")
	a.Token = welcome["token"].(string)
	a.Type = "RENAME_PLAYER"
	a.Rules = nil
	if welcome["room"].(map[string]any)["players"].([]map[string]any)[0]["displayName"] != "Rohit L" {
		t.Fatal("name was not normalized")
	}
	for _, name := range []string{"R", strings.Repeat("x", 25), "name\nspoof", "name\u202espoof"} {
		a.DisplayName = name
		if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
			t.Fatalf("accepted invalid name %q", name)
		}
	}
	b := settings("EAR")
	b.DisplayName = "rOhIt l"
	if _, err := s.command(context.Background(), b, "user-b", "ip"); err == nil {
		t.Fatal("duplicate name accepted")
	}
	a.DisplayName = "Aditi"
	a.NationID = "EAR"
	response := call(t, s, a, "user-a")
	if response["room"].(map[string]any)["players"].([]map[string]any)[0]["displayName"] != "Aditi" {
		t.Fatal("rename failed")
	}
	if _, err := s.command(context.Background(), a, "impostor", "ip"); err == nil {
		t.Fatal("impostor renamed another seat")
	}
	a.DisplayName = "Another name"
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("rename spam accepted")
	}
}

func TestChatIdentityReceiptsAndPrivateDeltaSnapshots(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "NAU", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	a.Type = "RENAME_PLAYER"
	a.DisplayName = "Rohit"
	initial := call(t, s, a, "user-a")
	cursor := initial["chatCursor"].(int64)
	a.Type = "SEND_CHAT"
	a.MessageID = strings.Repeat("a", 24)
	a.Message = "<img src=x onerror=alert(1)>"
	a.NationID = "EAR"
	a.DisplayName = "Pretend Bob"
	a.ChatSince = cursor
	sent := call(t, s, a, "user-a")
	messages := sent["chat"].([]RoomMessage)
	if len(messages) != 1 || messages[0].Name != "Rohit" || messages[0].NationID != "NAU" || messages[0].Text != a.Message {
		t.Fatal("message author was forged or text was lost")
	}
	raw, _ := json.Marshal(sent)
	for _, private := range []string{a.Token, b.Token, "user-a", "user-b", a.SessionID, "chatWindow", "lastChatText"} {
		if strings.Contains(string(raw), private) {
			t.Fatalf("snapshot leaked %s", private)
		}
	}
	if len(sent["history"].([]Entry)) != 0 {
		t.Fatal("chat entered the game log")
	}
	latest := sent["chatCursor"].(int64)
	if call(t, s, a, "user-a")["chatCursor"].(int64) != latest {
		t.Fatal("same message committed twice")
	}
	b.ChatSince = cursor
	sync := call(t, s, b, "user-b")
	if len(sync["chat"].([]RoomMessage)) != 1 {
		t.Fatal("other player did not receive delta")
	}
	b.ChatSince = latest
	if len(call(t, s, b, "user-b")["chat"].([]RoomMessage)) != 0 {
		t.Fatal("unchanged chat was downloaded again")
	}
	b.Type = "SEND_CHAT"
	b.MessageID = a.MessageID
	b.Message = a.Message
	if _, err := s.command(context.Background(), b, "user-b", "ip"); err == nil {
		t.Fatal("another seat reused a message identity")
	}
	a.Message = "different text"
	if _, err := s.command(context.Background(), a, "user-a", "ip"); err == nil {
		t.Fatal("a receipt was reused for different text")
	}
}

func TestChatBoundedHistoryAndPerSeatLimits(t *testing.T) {
	now := time.Now()
	room := &Room{}
	seat := &Seat{ID: "a", NationID: "NAU", DisplayName: "Rohit"}
	for i := 0; i < 12; i++ {
		m := Envelope{MessageID: fmt.Sprintf("message-number-%06d", i), Message: "hello"}
		if _, _, err := sendChat(room, seat, m, now.Add(time.Duration(i)*2*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	overflow := Envelope{MessageID: "message-number-000099", Message: "hello"}
	if _, _, err := sendChat(room, seat, overflow, now.Add(26*time.Second)); err == nil {
		t.Fatal("minute limit missing")
	}
	if _, _, err := sendChat(room, seat, overflow, now.Add(61*time.Second)); err != nil {
		t.Fatal("minute limit never renewed")
	}
	next := Envelope{MessageID: "message-number-000100", Message: "hello"}
	if _, _, err := sendChat(room, seat, next, now.Add(61*time.Second)); err == nil {
		t.Fatal("one second limit missing")
	}
	for _, text := range []string{"", strings.Repeat("界", 281), "bad\x00text"} {
		next.Message = text
		if _, _, err := sendChat(room, seat, next, now.Add(64*time.Second)); err == nil {
			t.Fatal("invalid chat text accepted")
		}
	}
	for i := 0; i < 90; i++ {
		appendRoomMessage(room, seat, "leave", "", "", now)
	}
	if len(room.Messages) != 60 {
		t.Fatal("message history is unbounded")
	}
	before := room.MessageSeq
	if _, _, err := sendChat(room, seat, overflow, now.Add(65*time.Second)); err != nil {
		t.Fatal(err)
	}
	if room.MessageSeq != before {
		t.Fatal("trimmed latest receipt was duplicated")
	}
}

func TestConcurrentChatCommandsDoNotOverwriteEachOther(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "NAU", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	store.collisions = 2
	errs := make(chan error, 2)
	var group sync.WaitGroup
	for i, m := range []Envelope{a, b} {
		group.Add(1)
		go func(i int, m Envelope) {
			defer group.Done()
			m.Type = "SEND_CHAT"
			m.MessageID = fmt.Sprintf("concurrent-message-%d", i)
			m.Message = fmt.Sprintf("message %d", i)
			_, err := s.command(context.Background(), m, []string{"user-a", "user-b"}[i], "ip")
			errs <- err
		}(i, m)
	}
	group.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	stored, _ := store.load(context.Background(), a.RoomID)
	chats := 0
	for _, message := range stored.State.Messages {
		if message.Kind == "chat" {
			chats++
		}
	}
	if chats != 2 || len(stored.State.History) != 0 {
		t.Fatal("chat was lost or altered game history")
	}
}

func TestPresenceNoticesCoverLeaveReturnAndAbruptDisconnectOnce(t *testing.T) {
	store := newMemoryStore()
	s := testServer(store)
	a := joinPlayer(t, s, "NAU", "user-a")
	b := joinPlayer(t, s, "EAR", "user-b")
	a.Type = "LEAVE_ROOM"
	first := call(t, s, a, "user-a")
	cursor := first["chatCursor"].(int64)
	if call(t, s, a, "user-a")["chatCursor"].(int64) != cursor {
		t.Fatal("duplicate leave notice")
	}
	a.Type = "HEARTBEAT"
	returned := call(t, s, a, "user-a")
	if returned["chatCursor"].(int64) != cursor+1 {
		t.Fatal("return was not announced")
	}
	store.mu.Lock()
	store.rooms[a.RoomID].State.Players[0].SeenUntil = time.Now().Add(-time.Second)
	store.mu.Unlock()
	expired := call(t, testServer(store), b, "user-b")
	cursor = expired["chatCursor"].(int64)
	messages := expired["chat"].([]RoomMessage)
	if messages[len(messages)-1].Kind != "disconnect" {
		t.Fatal("abrupt disconnect missing")
	}
	if call(t, s, b, "user-b")["chatCursor"].(int64) != cursor {
		t.Fatal("expiry announced more than once")
	}
	a.Type = "HEARTBEAT"
	call(t, s, a, "user-a")
	stored, _ := store.load(context.Background(), a.RoomID)
	if stored.State.Messages[len(stored.State.Messages)-1].Kind != "return" {
		t.Fatal("reconnection was not saved")
	}
}
