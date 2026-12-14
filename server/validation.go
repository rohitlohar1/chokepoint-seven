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
var ports = map[string]bool{"BAL": true, "ROT": true, "PSA": true, "FUJ": true, "SIN": true, "KAO": true}
var cargos = map[string]bool{"energy": true, "containers": true, "semis": true, "grain": true, "minerals": true}
var coverages = map[string]bool{"UNINSURED": true, "INSURED": true, "ESCORTED": true}
var portUpgrades = map[string]bool{"terminal": true, "yard": true, "warehouse": true}
var treatyTypes = map[string][]int{"PASSAGE": {0, 3, 5}, "ESCORT": {3, 5}, "NON_AGGRESSION": {0, 2}, "VOTE_COMMITMENT": {2, 4}}
var offerPattern = regexp.MustCompile(`^OF[0-9]{1,6}$`)
var congressResPattern = regexp.MustCompile(`^CR[0-9]{1,6}$`)
var worldShockPattern = regexp.MustCompile(`^WS[0-9]{1,6}$`)
var legacyPattern = regexp.MustCompile(`^LG[0-9]{1,6}$`)
var doctrineBranches = map[string]string{
	"OPEN_FREE_PORTS":   "OPEN_SEAS",
	"OPEN_MEDIA_REACH":  "OPEN_SEAS",
	"SOV_STATE_INSURER": "SOVEREIGN_INDUSTRY",
	"SOV_AUTARKY":       "SOVEREIGN_INDUSTRY",
	"SEC_FORWARD_BASES": "SECURITY_COMPACT",
	"SEC_DETERRENCE":    "SECURITY_COMPACT",
}
var doctrines = map[string]bool{"OPEN_SEAS": true, "SOVEREIGN_INDUSTRY": true, "SECURITY_COMPACT": true}
var congressTypes = map[string]bool{"EMBARGO": true, "DEMILITARIZED_LANE": true, "INSPECTION_REGIME": true, "EMERGENCY_AID": true, "REPEAL": true}
var authorities = map[string]bool{"AUTH_SINGAPORE": true, "AUTH_SUEZ": true, "AUTH_PANAMA": true}
var megaprojects = map[string]bool{"MEGA_DISASTER_FLEET": true, "MEGA_GREEN_CORRIDOR": true, "MEGA_CABLE_NETWORK": true}
var specialists = map[string]bool{"ADMIRAL": true, "NEGOTIATOR": true, "LOGISTICS": true, "PUBLIC_DIPLOMAT": true}
var scenarios = map[string]bool{"TWO_CANALS": true, "STANDARD": true, "HORMUZ_SHOCK": true, "SEMICONDUCTOR_SIEGE": true, "COALITION_COLD_WAR": true}
var techs = map[string]bool{"AUTO_CONVOYS": true, "PREDICTIVE_YARDS": true, "MARITIME_RADAR": true, "AEGIS_CORRIDOR": true, "SIGINT_FUSION": true, "DEEP_COVER": true, "ALT_FUELS": true, "GRID_AUTONOMY": true}
var commodities = map[string]bool{"energy": true, "grain": true, "semis": true, "minerals": true}
var taskforceMissions = map[string]bool{"DOCKED": true, "ESCORT": true, "RECON": true, "BLOCKADE": true}
var geoProjects = map[string]bool{"GEO_CANAL_EXPANSION": true, "GEO_BYPASS_RAIL": true, "GEO_ENERGY_TERMINAL": true}
var covertOpTypes = map[string]bool{"SURVEILLANCE": true, "COUNTERINTEL": true, "SABOTAGE": true}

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
	if len(raw) == 0 || len(raw) > 4096 {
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
	if sub.Contract != nil {
		c := sub.Contract
		if !ports[c.OriginID] || !ports[c.DestID] || c.OriginID == c.DestID || !cargos[c.CargoID] || (c.Duration != 2 && c.Duration != 3 && c.Duration != 4) || !coverages[c.Coverage] {
			return errors.New("Invalid shipping contract")
		}
	}
	if sub.PortProject != nil {
		if !portUpgrades[*sub.PortProject] {
			return errors.New("Invalid port upgrade project")
		}
	}
	if sub.TreatyProposal != nil {
		tp := sub.TreatyProposal
		allowed, ok := treatyTypes[tp.Type]
		compOK := false
		for _, v := range allowed {
			if v == tp.Compensation {
				compOK = true
				break
			}
		}
		if tp.StraitID != "" && (!straits[tp.StraitID] || tp.Type != "PASSAGE" || tp.Duration < 1 || tp.Duration > 3) {
			return errors.New("Invalid passage terms")
		}
		if !ok || !nations[tp.PartnerID] || tp.PartnerID == nation || !compOK {
			return errors.New("Invalid treaty proposal")
		}
		if tp.Type == "VOTE_COMMITMENT" && tp.Stance != nil && *tp.Stance != "AYE" && *tp.Stance != "NAY" {
			return errors.New("Invalid vote commitment stance")
		}
	}
	if len(sub.TreatyResponses) > 8 {
		return errors.New("Too many treaty responses")
	}
	for k, v := range sub.TreatyResponses {
		if !offerPattern.MatchString(k) || (v != "ACCEPT" && v != "DECLINE" && v != "COUNTER_3" && v != "COUNTER_5" && v != "TERM_1" && v != "TERM_2" && v != "TERM_3") {
			return errors.New("Invalid treaty response")
		}
	}
	if sub.DoctrinePick != nil {
		dp := sub.DoctrinePick
		if !doctrines[dp.DoctrineID] || (dp.BranchID != nil && doctrineBranches[*dp.BranchID] != dp.DoctrineID) {
			return errors.New("Invalid doctrine selection")
		}
	}
	if sub.CongressProposal != nil {
		cp := sub.CongressProposal
		if !congressTypes[cp.Type] {
			return errors.New("Invalid Congress motion")
		}
		switch cp.Type {
		case "EMBARGO":
			if cp.TargetID == nil || !nations[*cp.TargetID] || *cp.TargetID == nation {
				return errors.New("Invalid embargo target")
			}
		case "DEMILITARIZED_LANE":
			if cp.TargetID == nil || !straits[*cp.TargetID] {
				return errors.New("Invalid demilitarized lane target")
			}
		case "REPEAL":
			if cp.TargetID == nil || !congressResPattern.MatchString(*cp.TargetID) {
				return errors.New("Invalid repeal target")
			}
		}
	}
	if sub.CongressVote != nil && *sub.CongressVote != "AYE" && *sub.CongressVote != "NAY" && *sub.CongressVote != "ABSTAIN" {
		return errors.New("Invalid Congress vote")
	}
	if sub.AuthorityAction != nil {
		if !authorities[sub.AuthorityAction.AuthID] || sub.AuthorityAction.Kind != "PATRONAGE" {
			return errors.New("Invalid authority action")
		}
	}
	if sub.MegaprojectAction != nil {
		ma := sub.MegaprojectAction
		if ma.Kind == "PROPOSE" {
			if ma.ProjectID == nil || !megaprojects[*ma.ProjectID] {
				return errors.New("Invalid megaproject ID")
			}
		} else if ma.Kind == "CONTRIBUTE" {
			if ma.Amount != 3 && ma.Amount != 6 {
				return errors.New("Invalid megaproject contribution")
			}
		} else {
			return errors.New("Invalid megaproject action")
		}
	}
	if sub.SpecialistAction != nil {
		sa := sub.SpecialistAction
		if sa.Kind == "RECRUIT" {
			if sa.SpecialistID == nil || !specialists[*sa.SpecialistID] {
				return errors.New("Invalid specialist career")
			}
		} else if sa.Kind != "INTERVENE" {
			return errors.New("Invalid specialist action")
		}
	}
	if sub.ResearchAction != nil && !techs[sub.ResearchAction.TechID] {
		return errors.New("Invalid research target")
	}
	if sub.SupplyAction != nil {
		sa := sub.SupplyAction
		if (sa.Kind != "STOCKPILE" && sa.Kind != "RELEASE_RESERVE") || !commodities[sa.Commodity] {
			return errors.New("Invalid supply action")
		}
	}
	if sub.TaskforceAction != nil {
		tf := sub.TaskforceAction
		if (tf.TFIndex != 0 && tf.TFIndex != 1) || !straits[tf.StraitID] || !taskforceMissions[tf.Mission] {
			return errors.New("Invalid taskforce action")
		}
	}
	if sub.WorldShockAction != nil && !worldShockPattern.MatchString(sub.WorldShockAction.ShockID) {
		return errors.New("Invalid world shock intervention")
	}
	if sub.GeoProjectAction != nil {
		gp := sub.GeoProjectAction
		if !geoProjects[gp.ProjectID] || (gp.Amount != 4 && gp.Amount != 7) {
			return errors.New("Invalid geography project contribution")
		}
	}
	if sub.LegacyAction != nil {
		la := sub.LegacyAction
		if !legacyPattern.MatchString(la.LegacyID) || (la.Choice != "SALVAGE" && la.Choice != "PRESERVE" && la.Choice != "PUBLISH") {
			return errors.New("Invalid maritime legacy choice")
		}
	}
	if sub.CovertAction != nil {
		ca := sub.CovertAction
		if !covertOpTypes[ca.OpType] {
			return errors.New("Invalid covert operation")
		}
		if ca.OpType != "COUNTERINTEL" && (!nations[ca.TargetID] || ca.TargetID == nation) {
			return errors.New("Invalid covert target")
		}
	}
	return nil
}

var hashPattern = regexp.MustCompile(`^[a-fA-F0-9]{16}$`)
var sessionPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,80}$`)
