package main

import (
	"crypto/rand"
	"encoding/json"
	"log"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	maxObjects      = 4096
	maxImpacts      = 128
	worldRange      = 30000
	profileInterval = 500 * time.Millisecond
)

var objectID = regexp.MustCompile(`^(park|depot|cycle|launch|ball)(0|[1-9][0-9]{0,4})$`)
var hitID = regexp.MustCompile(`^((ped|npc)(0|[1-9][0-9]{0,4})|line)$`)

type player struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Skin    int     `json:"skin"`
	X       float64 `json:"x"`
	Z       float64 `json:"z"`
	A       float64 `json:"a"`
	V       float64 `json:"v"`
	Mode    string  `json:"mode"`
	Vehicle string  `json:"vehicle"`
	Ball    string  `json:"ball"`
	Action  string  `json:"action"`
}

type vehicleState struct {
	X      float64   `json:"x"`
	Z      float64   `json:"z"`
	A      float64   `json:"a"`
	V      float64   `json:"v"`
	Damage float64   `json:"damage"`
	Crush  []float64 `json:"crush"`
}

type ballState struct {
	X  float64 `json:"x"`
	Z  float64 `json:"z"`
	Y  float64 `json:"y"`
	VX float64 `json:"vx"`
	VY float64 `json:"vy"`
	VZ float64 `json:"vz"`
	At float64 `json:"at"`
}

type object struct {
	ID    string `json:"id"`
	Owner string `json:"owner"`
	State any    `json:"state"`
}

type impact struct {
	Type  string  `json:"type"`
	ID    string  `json:"id"`
	X     float64 `json:"x"`
	Z     float64 `json:"z"`
	NX    float64 `json:"nx"`
	NZ    float64 `json:"nz"`
	Force float64 `json:"force"`
	At    float64 `json:"at"`
}

type world struct {
	mu      sync.Mutex
	peers   map[string]*peer
	objects map[string]object
	impacts []impact
	start   time.Time
	nextID  uint64
	voice    *voiceConfig
	room     string
	roomUsed bool
}

func newWorld() *world {
	return &world{
		peers:   make(map[string]*peer),
		objects: make(map[string]object),
	}
}

func cleanName(name string) string {
	for _, r := range name {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return ""
		}
	}
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) > 18 {
		return ""
	}
	for _, r := range name {
		if !unicode.IsPrint(r) || r == unicode.ReplacementChar {
			return ""
		}
	}
	return name
}

func bounded(n, limit float64) bool { return math.Abs(n) <= limit }
func unit(n float64) bool           { return n >= 0 && n <= 1 }
func isBall(id string) bool         { return strings.HasPrefix(id, "ball") }

func parseState(id string, raw json.RawMessage, now float64) any {
	if isBall(id) {
		var s *ballState
		if json.Unmarshal(raw, &s) != nil || s == nil || !bounded(s.X, worldRange) ||
			!bounded(s.Z, worldRange) || !bounded(s.Y, 2000) || !bounded(s.VX, 100) ||
			!bounded(s.VY, 100) || !bounded(s.VZ, 100) {
			return nil
		}
		if s.At < 0 || !bounded(now-s.At, 2) {
			s.At = now
		}
		return *s
	}
	var s *vehicleState
	if json.Unmarshal(raw, &s) != nil || s == nil || !bounded(s.X, worldRange) ||
		!bounded(s.Z, worldRange) || !bounded(s.A, 1e6) || !bounded(s.V, 100) ||
		!unit(s.Damage) || len(s.Crush) != 4 {
		return nil
	}
	for _, crush := range s.Crush {
		if !unit(crush) {
			return nil
		}
	}
	return *s
}

func (w *world) validPose(p *peer, s *player) bool {
	if s == nil || !bounded(s.X, worldRange) || !bounded(s.Z, worldRange) ||
		!bounded(s.A, 1e6) || !bounded(s.V, 100) || len(s.Action) > 48 {
		return false
	}
	for _, r := range s.Action {
		if !unicode.IsPrint(r) {
			return false
		}
	}
	switch s.Mode {
	case "drive":
		return s.Ball == "" && !isBall(s.Vehicle) && w.objects[s.Vehicle].Owner == p.id
	case "ride":
		return s.Ball == "" && s.Vehicle == "line"
	case "play":
		return s.Vehicle == "" && (s.Ball == "" || isBall(s.Ball) && objectID.MatchString(s.Ball))
	case "foot":
		return s.Vehicle == "" && (s.Ball == "" || isBall(s.Ball) && w.objects[s.Ball].Owner == p.id)
	case "sit":
		return s.Vehicle == "" && s.Ball == ""
	}
	return false
}

func send(p *peer, data []byte) {
	select {
	case p.out <- data:
	default:
		// Closing the socket wakes its reader, which unregisters the peer and
		// relinquishes any objects under the same world lock as new claims.
		_ = p.conn.Close()
	}
}

func encode(msg any) []byte {
	data, err := json.Marshal(msg)
	if err != nil {
		log.Printf("Encode world update: %v", err)
	}
	return data
}

func (w *world) broadcast(msg any, skip string) {
	data := encode(msg)
	for id, p := range w.peers {
		if id != skip {
			send(p, data)
		}
	}
}

func (w *world) join(p *peer) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if len(w.peers) == 0 {
		w.start = time.Now()
		if w.voice != nil {
			w.room = "visaginas-" + rand.Text()
		}
	}
	w.nextID++
	p.id = "p-" + strconv.FormatUint(w.nextID, 36)
	players := make([]player, 0, len(w.peers))
	for _, other := range w.peers {
		if other.pose != nil {
			players = append(players, *other.pose)
		}
	}
	objects := make([]object, 0, len(w.objects))
	for _, o := range w.objects {
		objects = append(objects, o)
	}
	send(p, encode(map[string]any{
		"type": "welcome", "id": p.id, "at": time.Since(w.start).Seconds(),
		"voice":   w.voice != nil,
		"players": players, "objects": objects, "events": append([]impact{}, w.impacts...),
	}))
	w.peers[p.id] = p
}

func (w *world) publishObject(o object) {
	if o.Owner == "" && o.State == nil {
		delete(w.objects, o.ID)
	} else {
		w.objects[o.ID] = o
	}
	w.broadcast(map[string]any{"type": "object", "object": o}, "")
}

func (w *world) leave(p *peer) {
	w.mu.Lock()
	delete(w.peers, p.id)
	close(p.out)
	cfg := w.voice
	peerID, peerRoom := p.id, p.voiceRoom
	empty := len(w.peers) == 0
	var deleteRoomName string
	if empty {
		if w.roomUsed {
			deleteRoomName = w.room
		}
		w.room = ""
		w.roomUsed = false
		clear(w.objects)
		w.impacts = nil
		w.mu.Unlock()
		if cfg != nil && deleteRoomName != "" {
			cfg.deleteRoom(deleteRoomName)
		} else if cfg != nil && peerRoom != "" {
			cfg.removeParticipant(peerRoom, peerID)
		}
		return
	}
	for _, o := range w.objects {
		if o.Owner == p.id {
			o.Owner = ""
			w.publishObject(o)
		}
	}
	w.broadcast(map[string]any{"type": "leave", "id": p.id}, "")
	w.mu.Unlock()
	if cfg != nil && peerRoom != "" {
		cfg.removeParticipant(peerRoom, peerID)
	}
}

func (w *world) receive(p *peer, m message) {
	if m.Type == "voice" {
		w.mu.Lock()
		w.handleVoiceRequest(p, m.Req)
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	now := time.Since(w.start).Seconds()
	switch m.Type {
	case "pose":
		if w.validPose(p, m.Pose) {
			m.Pose.ID = p.id
			m.Pose.Name = p.name
			m.Pose.Skin = p.skin
			p.pose = m.Pose
			w.broadcast(map[string]any{"type": "player", "player": p.pose}, p.id)
		}
	case "profile":
		w.updateProfile(p, m)
	case "claim":
		o, exists := w.objects[m.ID]
		ok := objectID.MatchString(m.ID) && (exists || len(w.objects) < maxObjects) &&
			(o.Owner == p.id || o.Owner == "" && p.claims < 2)
		if ok {
			if o.Owner == "" {
				p.claims++
			}
			o.ID = m.ID
			o.Owner = p.id
			w.publishObject(o)
		}
		send(p, encode(map[string]any{"type": "claim", "req": m.Req, "ok": ok}))
	case "sync", "release":
		o := w.objects[m.ID]
		if o.Owner != p.id {
			return
		}
		if s := parseState(o.ID, m.State, now); s != nil {
			o.State = s
		} else if m.Type == "sync" {
			return
		}
		if m.Type == "release" {
			p.claims--
			o.Owner = ""
		}
		w.publishObject(o)
	case "event":
		e := m.Event
		if e == nil || e.Type != "hit" || (!objectID.MatchString(e.ID) && !hitID.MatchString(e.ID) && w.peers[e.ID] == nil) ||
			!bounded(e.X, worldRange) || !bounded(e.Z, worldRange) || !bounded(e.NX, 1) ||
			!bounded(e.NZ, 1) || e.Force <= 0 || e.Force > 100 {
			return
		}
		e.At = now
		if len(w.impacts) == maxImpacts {
			copy(w.impacts, w.impacts[1:])
			w.impacts = w.impacts[:maxImpacts-1]
		}
		w.impacts = append(w.impacts, *e)
		w.broadcast(map[string]any{"type": "event", "event": e}, p.id)
	}
}

func (w *world) updateProfile(p *peer, m message) {
	if m.ID != "" && m.ID != p.id {
		return
	}
	name := cleanName(m.Name)
	var skin *int
	if name == "" || json.Unmarshal(m.Skin, &skin) != nil || skin == nil || *skin < 0 || *skin > 5 {
		return
	}
	now := time.Now()
	if (name == p.name && *skin == p.skin) || now.Sub(p.lastProfile) < profileInterval {
		if p.pose != nil {
			send(p, encode(map[string]any{"type": "player", "player": p.pose}))
		}
		return
	}
	p.name = name
	p.skin = *skin
	p.lastProfile = now
	if p.pose != nil {
		p.pose.Name = name
		p.pose.Skin = *skin
		w.broadcast(map[string]any{"type": "player", "player": p.pose}, "")
	}
}
