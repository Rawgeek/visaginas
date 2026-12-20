package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestVoiceConfiguration(t *testing.T) {
	t.Setenv("LIVEKIT_API_KEY", "fixture")
	t.Setenv("LIVEKIT_API_SECRET", strings.Repeat("x", 32))
	for _, endpoint := range []string{"", "ws://example.org", "wss://", "wss://name@example.org",
		"wss://example.org/other", "wss://example.org/?query", "wss://example.org/#fragment"} {
		t.Setenv("LIVEKIT_URL", endpoint)
		if voiceFromEnv() != nil {
			t.Fatal("invalid endpoint accepted")
		}
	}
	t.Setenv("LIVEKIT_URL", "wss://example.org/")
	if c := voiceFromEnv(); c == nil || c.endpoint != "wss://example.org" || c.apiURL != "https://example.org" {
		t.Fatal("valid endpoint rejected")
	}
	t.Setenv("LIVEKIT_API_SECRET", "")
	if voiceFromEnv() != nil {
		t.Fatal("incomplete configuration accepted")
	}
}

func TestVoiceScopeCapAndQueuedCleanup(t *testing.T) {
	type call struct {
		path  string
		body  map[string]any
		grant map[string]any
	}
	var failCreate atomic.Bool
	var mu sync.Mutex
	var calls []call
	done := make(chan call, 32)
	secret := []byte(strings.Repeat("z", 32))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		claims := jwt.MapClaims{}
		_, err := jwt.ParseWithClaims(raw, claims, func(*jwt.Token) (any, error) {
			return secret, nil
		}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("fixture"), jwt.WithExpirationRequired())
		if err != nil {
			t.Errorf("invalid admin token: %v", err)
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		entry := call{path: r.URL.Path, body: body, grant: claims["video"].(map[string]any)}
		if entry.path == "/twirp/livekit.RoomService/CreateRoom" && failCreate.Load() {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		mu.Lock()
		calls = append(calls, entry)
		mu.Unlock()
		done <- entry
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	w := newWorld()
	a, b := &peer{out: make(chan []byte, 32)}, &peer{out: make(chan []byte, 32)}
	request := message{Type: "voice", ID: "forged", Req: 31}
	w.receive(a, request)
	if len(a.out) != 0 {
		t.Fatal("unjoined peer received voice response")
	}
	w.voice = &voiceConfig{
		endpoint: "wss://example.org",
		apiURL:   srv.URL,
		key:      "fixture",
		secret:   secret,
		client:   srv.Client(),
	}
	w.join(a)
	w.join(b)
	<-a.out
	<-b.out

	// Fail-closed: if CreateRoom fails, no token is issued.
	failCreate.Store(true)
	w.receive(a, request)
	if strings.Contains(string(<-a.out), "token") {
		t.Fatal("token issued when CreateRoom failed")
	}
	failCreate.Store(false)
	a.lastVoice = time.Time{}

	w.receive(a, request)
	var result struct {
		Type, URL, Token string
		Req              uint32
	}
	if json.Unmarshal(<-a.out, &result) != nil || result.Type != "voice" || result.URL != w.voice.endpoint ||
		result.Req != request.Req || len(b.out) != 0 {
		t.Fatal("expected correlated private response")
	}
	select {
	case c := <-done:
		if c.path != "/twirp/livekit.RoomService/CreateRoom" ||
			c.body["name"] != w.room || c.body["max_participants"] != float64(maxClients) ||
			c.body["empty_timeout"] != float64(60) || c.grant["roomCreate"] != true {
			t.Fatalf("unexpected CreateRoom call: %+v", c)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for CreateRoom")
	}
	claims := jwt.MapClaims{}
	_, err := jwt.ParseWithClaims(result.Token, claims, func(*jwt.Token) (any, error) {
		return w.voice.secret, nil
	}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithSubject(a.id), jwt.WithIssuer(w.voice.key), jwt.WithExpirationRequired())
	exp, _ := claims.GetExpirationTime()
	if err != nil || exp == nil || time.Until(exp.Time) > 90*time.Second || len(claims) != 5 || w.room == "" ||
		!reflect.DeepEqual(claims["video"], map[string]any{
			"roomJoin": true, "room": w.room, "canSubscribe": true, "canPublish": true,
			"canPublishSources": []any{"microphone"}, "canPublishData": false, "canUpdateOwnMetadata": false,
		}) {
		t.Fatal("incorrect voice grant")
	}
	w.receive(a, request)
	if strings.Contains(string(<-a.out), "token") {
		t.Fatal("rate limit failed")
	}
	// Simulate voice room expiring while game peers remain connected: next token request must re-apply CreateRoom cap.
	a.lastVoice = time.Time{}
	w.receive(a, request)
	if !strings.Contains(string(<-a.out), "token") {
		t.Fatal("expected token after room expiry")
	}
	select {
	case c := <-done:
		if c.path != "/twirp/livekit.RoomService/CreateRoom" ||
			c.body["name"] != w.room || c.body["max_participants"] != float64(maxClients) {
			t.Fatalf("expected CreateRoom re-assertion, got: %+v", c)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for second CreateRoom")
	}
	old := w.room
	// Burst of 12 queued removals must process all 12 without dropping any.
	burst := make([]*peer, 12)
	for i := range burst {
		p := &peer{out: make(chan []byte, 32)}
		w.join(p)
		<-p.out
		p.voiceRoom = old
		burst[i] = p
	}
	w.leave(a)
	for _, p := range burst {
		w.leave(p)
	}
	seen := map[string]bool{}
	for i := 0; i < 13; i++ {
		select {
		case c := <-done:
			if c.path != "/twirp/livekit.RoomService/RemoveParticipant" || c.body["room"] != old || c.grant["roomAdmin"] != true {
				t.Fatalf("unexpected remove call: %+v", c)
			}
			seen[c.body["identity"].(string)] = true
		case <-time.After(3 * time.Second):
			t.Fatalf("timed out waiting for removal %d/13", i+1)
		}
	}
	if len(seen) != 13 {
		t.Fatalf("expected 13 unique removals, got %d", len(seen))
	}
	if w.room != old {
		t.Fatal("room rotated while occupied")
	}
	// Last peer leaving must delete the used room.
	w.leave(b)
	select {
	case c := <-done:
		if c.path != "/twirp/livekit.RoomService/DeleteRoom" ||
			c.body["room"] != old || c.grant["roomCreate"] != true {
			t.Fatalf("unexpected delete call: %+v", c)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for DeleteRoom")
	}
	w.join(&peer{out: make(chan []byte, 1)})
	if w.room == "" || old == w.room {
		t.Fatal("new world reused voice room")
	}
}
