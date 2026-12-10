package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
)

type ServerCovertOp struct {
	ID          string `json:"id"`
	OwnerID     string `json:"ownerId"`
	TargetID    string `json:"targetId"`
	OpType      string `json:"opType"`
	PrepLeft    int    `json:"prepLeft"`
	Status      string `json:"status"`
	Exposed     bool   `json:"exposed"`
	StartedTurn int    `json:"startedTurn"`
	Report      string `json:"report"`
}

func effectiveMaxTurns(r *Room) int {
	if r == nil || r.MaxTurns == 0 {
		return 15
	}
	return r.MaxTurns
}

func isSummitTurn(turn, maxTurns int) bool {
	switch maxTurns {
	case 30:
		return turn == 6 || turn == 12 || turn == 18 || turn == 24
	case 45:
		return turn == 9 || turn == 18 || turn == 27 || turn == 36
	default:
		return turn == 5 || turn == 10
	}
}

func covertRoll(secret, opID string, turn int, ownerID, targetID string) int {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = fmt.Fprintf(mac, "%s:%d:%s:%s", opID, turn, ownerID, targetID)
	sum := mac.Sum(nil)
	return int(binary.BigEndian.Uint32(sum[:4]) % 100)
}

func stageServerCovertOp(r *Room, ownerID string, req *CovertOrder) error {
	if req == nil || !covertOpTypes[req.OpType] {
		return reject(400, "Invalid covert operation")
	}
	targetID := req.TargetID
	if req.OpType == "COUNTERINTEL" {
		targetID = ownerID
	} else if !nations[targetID] || targetID == ownerID {
		return reject(400, "Invalid covert target")
	}
	for _, existing := range r.CovertOps {
		if existing.OwnerID == ownerID && existing.Status == "PREP" {
			return reject(400, "Covert cell already preparing an operation")
		}
	}
	if r.CovertSecret == "" {
		r.CovertSecret = newToken() + newToken()
	}
	r.NextCovertSeq++
	prep := 2
	if req.OpType == "COUNTERINTEL" {
		prep = 1
	}
	r.CovertOps = append(r.CovertOps, ServerCovertOp{
		ID:          fmt.Sprintf("SCV%d", r.NextCovertSeq),
		OwnerID:     ownerID,
		TargetID:    targetID,
		OpType:      req.OpType,
		PrepLeft:    prep,
		Status:      "PREP",
		Exposed:     false,
		StartedTurn: r.Turn,
		Report:      "Operation staged under server-sealed cover.",
	})
	return nil
}

func resolveServerCovertOps(r *Room) {
	if len(r.CovertOps) == 0 {
		return
	}
	if r.CovertSecret == "" {
		r.CovertSecret = newToken() + newToken()
	}
	// Track active counterintelligence sweeps by nation
	counterSweep := map[string]bool{}
	for i := range r.CovertOps {
		op := &r.CovertOps[i]
		if op.Status == "PREP" && op.OpType == "COUNTERINTEL" && op.PrepLeft <= 1 {
			counterSweep[op.OwnerID] = true
		}
	}

	for i := range r.CovertOps {
		op := &r.CovertOps[i]
		if op.Status != "PREP" {
			continue
		}
		op.PrepLeft--
		if op.PrepLeft > 0 {
			continue
		}
		if op.OpType == "COUNTERINTEL" {
			op.Status = "DONE"
			caught := 0
			for j := range r.CovertOps {
				other := &r.CovertOps[j]
				if other.Status == "PREP" && other.TargetID == op.OwnerID && other.OwnerID != op.OwnerID {
					other.Exposed = true
					other.Status = "EXPOSED"
					other.Report = fmt.Sprintf("Intercepted by %s counterintelligence.", op.OwnerID)
					caught++
				}
			}
			if caught > 0 {
				op.Report = fmt.Sprintf("Neutralized %d hostile covert cell(s).", caught)
			} else {
				op.Report = "Home ministries and port networks swept clean."
			}
			continue
		}

		exposureChance := 18
		if op.OpType == "SABOTAGE" {
			exposureChance = 34
		}
		if counterSweep[op.TargetID] {
			exposureChance += 30
		}
		roll := covertRoll(r.CovertSecret, op.ID, r.Turn, op.OwnerID, op.TargetID)
		if roll < exposureChance {
			op.Exposed = true
			op.Status = "EXPOSED"
			op.Report = fmt.Sprintf("Exposed inside %s security perimeter.", op.TargetID)
		} else {
			op.Status = "DONE"
			if op.OpType == "SURVEILLANCE" {
				op.Report = fmt.Sprintf("Sealed intelligence dossier retrieved on %s (unexposed).", op.TargetID)
			} else {
				op.Report = fmt.Sprintf("Unattributed port sabotage executed against %s.", op.TargetID)
			}
		}
	}

	if len(r.CovertOps) > 48 {
		r.CovertOps = r.CovertOps[len(r.CovertOps)-48:]
	}
}

// covertViewFor returns ONLY the requesting nation's own covert operations
// plus operations that were publicly exposed — never unexposed enemy operations.
func covertViewFor(r *Room, viewerNation string) []ServerCovertOp {
	out := []ServerCovertOp{}
	if r == nil {
		return out
	}
	for _, op := range r.CovertOps {
		if op.OwnerID == viewerNation || op.Exposed {
			out = append(out, op)
		}
	}
	return out
}
