package main

import (
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"
)

var roomPattern = regexp.MustCompile(`^[A-Z0-9-]{1,40}$`)
var nations = map[string]bool{"NAU": true, "EUF": true, "ERF": true, "GEB": true, "EAR": true, "SAU": true, "PRC": true, "LVM": true, "SAP": true, "ACB": true, "NAC": true, "IPC": true}
var straits = map[string]bool{"hormuz": true, "malacca": true, "suez": true, "panama": true, "taiwan": true, "natl": true}
var orders = map[string]bool{"invest": true, "pact": true, "escort": true, "sanction": true, "mobilize": true, "blockade": true, "proxy": true, "espionage": true}
var ministryKeys = map[string]bool{"treasury": true, "defense": true, "intel": true, "foreign": true}
var ministerPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,48}$`)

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
	if dec.Decode(&struct{}{}) != io.EOF {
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

var hashPattern = regexp.MustCompile(`^[a-fA-F0-9]{16}$`)
var sessionPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,80}$`)
