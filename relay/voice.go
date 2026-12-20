package main

import (
	"bytes"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type voiceTask struct {
	method  string
	video   map[string]any
	payload map[string]any
	key     string
}

type voiceConfig struct {
	endpoint string
	apiURL   string
	key      string
	secret   []byte
	client   *http.Client

	qmu    sync.Mutex
	queue  []voiceTask
	queued map[string]bool
	worker bool
}

// A missing or incomplete optional configuration must not prevent game joins.
func voiceFromEnv() *voiceConfig {
	u, err := url.Parse(os.Getenv("LIVEKIT_URL"))
	key, secret := os.Getenv("LIVEKIT_API_KEY"), os.Getenv("LIVEKIT_API_SECRET")
	if err != nil || u.Scheme != "wss" || u.Hostname() == "" || u.User != nil ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || (u.Path != "" && u.Path != "/") ||
		strings.TrimSpace(key) == "" || len(strings.TrimSpace(secret)) < 32 {
		return nil
	}
	return &voiceConfig{
		endpoint: "wss://" + u.Host,
		apiURL:   "https://" + u.Host,
		key:      key,
		secret:   []byte(secret),
		client:   &http.Client{Timeout: 5 * time.Second},
	}
}

func (c *voiceConfig) sign(sub string, video map[string]any, ttl time.Duration) (string, error) {
	now := time.Now()
	claims := jwt.MapClaims{
		"iss":   c.key,
		"nbf":   now.Add(-5 * time.Second).Unix(),
		"exp":   now.Add(ttl).Unix(),
		"video": video,
	}
	if sub != "" {
		claims["sub"] = sub
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(c.secret)
}

func (c *voiceConfig) twirp(method string, video map[string]any, payload map[string]any) (int, error) {
	if c == nil || c.apiURL == "" {
		return 0, nil
	}
	token, err := c.sign("", video, 30*time.Second)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return 0, err
	}
	req, err := http.NewRequest(http.MethodPost, c.apiURL+"/twirp/livekit.RoomService/"+method, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	client := c.client
	if client == nil {
		client = &http.Client{Timeout: 5 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	_ = resp.Body.Close()
	return resp.StatusCode, nil
}

func (c *voiceConfig) createRoom(room string) bool {
	status, err := c.twirp("CreateRoom",
		map[string]any{"roomCreate": true},
		map[string]any{"name": room, "max_participants": maxClients, "empty_timeout": 60},
	)
	if err != nil || status < 200 || status >= 300 {
		log.Printf("voice CreateRoom failed (status=%d err=%v)", status, err)
		return false
	}
	return true
}

func (c *voiceConfig) enqueue(task voiceTask) {
	if c == nil || c.apiURL == "" {
		return
	}
	c.qmu.Lock()
	if c.queued == nil {
		c.queued = make(map[string]bool)
	}
	if !c.queued[task.key] {
		c.queued[task.key] = true
		c.queue = append(c.queue, task)
	}
	start := !c.worker
	if start {
		c.worker = true
	}
	c.qmu.Unlock()
	if start {
		go c.drain()
	}
}

func (c *voiceConfig) drain() {
	for {
		c.qmu.Lock()
		if len(c.queue) == 0 {
			c.worker = false
			c.qmu.Unlock()
			return
		}
		task := c.queue[0]
		c.queue = c.queue[1:]
		delete(c.queued, task.key)
		c.qmu.Unlock()
		status, err := c.twirp(task.method, task.video, task.payload)
		if err != nil || status >= 500 {
			// One retry handles transient network blips without dropping departures.
			status, err = c.twirp(task.method, task.video, task.payload)
		}
		if err != nil || (status >= 300 && status != http.StatusNotFound) {
			log.Printf("voice cleanup failed (%s status=%d err=%v)", task.method, status, err)
		}
	}
}

func (c *voiceConfig) removeParticipant(room, identity string) {
	c.enqueue(voiceTask{
		method:  "RemoveParticipant",
		video:   map[string]any{"roomAdmin": true, "room": room},
		payload: map[string]any{"room": room, "identity": identity},
		key:     "rm:" + room + ":" + identity,
	})
}

func (c *voiceConfig) deleteRoom(room string) {
	c.enqueue(voiceTask{
		method:  "DeleteRoom",
		video:   map[string]any{"roomCreate": true, "room": room},
		payload: map[string]any{"room": room},
		key:     "del:" + room,
	})
}

// Called with w.mu held; unlocks before returning so CreateRoom never stalls the world loop.
func (w *world) handleVoiceRequest(p *peer, req uint32) {
	if w.peers[p.id] != p {
		w.mu.Unlock()
		return
	}
	cfg, room := w.voice, w.room
	if cfg == nil || room == "" || req == 0 || time.Since(p.lastVoice) < time.Second {
		w.mu.Unlock()
		send(p, encode(map[string]any{"type": "voice", "req": req}))
		return
	}
	p.lastVoice = time.Now()
	w.mu.Unlock()

	// CreateRoom is idempotent and ensures max_participants survives room expiry while game peers stay connected.
	if !cfg.createRoom(room) {
		w.mu.Lock()
		stillJoined := w.peers[p.id] == p
		w.mu.Unlock()
		if stillJoined {
			send(p, encode(map[string]any{"type": "voice", "req": req}))
		}
		return
	}

	w.mu.Lock()
	if w.peers[p.id] != p || w.room != room {
		w.mu.Unlock()
		return
	}
	reply := map[string]any{"type": "voice", "req": req}
	signed, err := cfg.sign(p.id, map[string]any{
		"roomJoin": true, "room": room,
		"canPublish": true, "canPublishSources": []string{"microphone"},
		"canSubscribe": true, "canPublishData": false, "canUpdateOwnMetadata": false,
	}, 90*time.Second)
	if err == nil {
		p.voiceRoom = room
		w.roomUsed = true
		reply["url"], reply["token"] = cfg.endpoint, signed
	}
	send(p, encode(reply))
	w.mu.Unlock()
}
