package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const testOrigin = "https://news.example"

type reply struct {
	Type    string
	ID      string
	At      float64
	Req     uint32
	OK      bool
	Player  player
	Object  object
	Event   impact
	Players []player
	Objects []object
	Events  []impact
}

func nextReply(t *testing.T, c *websocket.Conn, kind string) reply {
	t.Helper()
	if err := c.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatal(err)
	}
	for {
		var r reply
		if err := c.ReadJSON(&r); err != nil {
			t.Fatalf("read %s: %v", kind, err)
		}
		if r.Type == kind {
			return r
		}
	}
}

func sendMessage(t *testing.T, c *websocket.Conn, m message) {
	t.Helper()
	if err := c.WriteJSON(m); err != nil {
		t.Fatal(err)
	}
}

func dialWorld(t *testing.T, u, name string) (*websocket.Conn, reply) {
	t.Helper()
	c, _, err := websocket.DefaultDialer.Dial(u, http.Header{"Origin": {testOrigin}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Close() })
	sendMessage(t, c, message{Type: "join", Name: name})
	return c, nextReply(t, c, "welcome")
}

func TestWebSocketWorld(t *testing.T) {
	srv := httptest.NewServer(socketHandler(testOrigin))
	defer srv.Close()
	u := strings.Replace(srv.URL, "http", "ws", 1) + socketPath
	for _, origin := range []string{"", "https://untrusted.example", testOrigin + ".untrusted.example"} {
		_, res, err := websocket.DefaultDialer.Dial(u, http.Header{"Origin": {origin}})
		if err == nil || res == nil || res.StatusCode != http.StatusForbidden {
			t.Fatalf("origin %q: response=%v error=%v", origin, res, err)
		}
		_ = res.Body.Close()
	}

	a, aWelcome := dialWorld(t, u, "  Aistė  ")
	b, bWelcome := dialWorld(t, u, "B")
	if aWelcome.ID == bWelcome.ID || !strings.HasPrefix(aWelcome.ID, "p-") ||
		aWelcome.Players == nil || aWelcome.Objects == nil || aWelcome.Events == nil {
		t.Fatalf("invalid welcome: %+v / %+v", aWelcome, bWelcome)
	}

	sendMessage(t, a, message{Type: "pose", Pose: &player{ID: "forged", Name: "forged", Mode: "play", X: 25}})
	if p := nextReply(t, b, "player").Player; p.ID != aWelcome.ID || p.Name != "Aistė" || p.X != 25 {
		t.Fatalf("unexpected peer pose: %+v", p)
	}
	for _, c := range []*websocket.Conn{a, b} {
		sendMessage(t, c, message{Type: "pose", Pose: &player{Mode: "ride", Vehicle: "line"}})
	}
	if nextReply(t, a, "player").Player.Vehicle != "line" || nextReply(t, b, "player").Player.Vehicle != "line" {
		t.Fatal("public line doesn't support simultaneous riders")
	}

	for _, id := range []string{"line", "npc1", "ped1", "park00"} {
		sendMessage(t, a, message{Type: "claim", ID: id, Req: 1})
		if nextReply(t, a, "claim").OK {
			t.Fatalf("accepted claim for %q", id)
		}
	}

	var wg sync.WaitGroup
	for _, c := range []*websocket.Conn{a, b} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := c.WriteJSON(message{Type: "claim", ID: "park1", Req: 2}); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	aClaim, bClaim := nextReply(t, a, "claim"), nextReply(t, b, "claim")
	if aClaim.OK == bClaim.OK || aClaim.Req != 2 || bClaim.Req != 2 {
		t.Fatalf("invalid claim race: %+v / %+v", aClaim, bClaim)
	}
	winner, loser, owner := a, b, aWelcome.ID
	if bClaim.OK {
		winner, loser, owner = b, a, bWelcome.ID
	}

	state := json.RawMessage(`{"x":10,"z":20,"a":0.2,"v":0,"damage":0.7,"crush":[0.4,0,0,0],"owner":"spoof"}`)
	sendMessage(t, winner, message{Type: "sync", ID: "park1", State: state})
	for _, c := range []*websocket.Conn{winner, loser} {
		o := nextReply(t, c, "object").Object
		if o.State == nil {
			o = nextReply(t, c, "object").Object
		}
		s, _ := o.State.(map[string]any)
		if o.Owner != owner || s["damage"] != 0.7 || s["owner"] != nil {
			t.Fatalf("unexpected object sync: %+v", o)
		}
	}

	// A losing claimant cannot modify the owner's damage. Its later event
	// serves as an ordering barrier on the same connection.
	sendMessage(t, loser, message{Type: "release", ID: "park1", State: json.RawMessage(`{"damage":0,"crush":[0,0,0,0]}`)})
	sendMessage(t, loser, message{Type: "event", Event: &impact{Type: "hit", ID: "ped0", Force: .6, At: -900}})
	if e := nextReply(t, winner, "event").Event; e.At <= 0 || e.ID != "ped0" {
		t.Fatalf("unexpected impact stamp: %+v", e)
	}
	c, cWelcome := dialWorld(t, u, "C")
	if len(cWelcome.Objects) != 1 || cWelcome.Objects[0].Owner != owner ||
		cWelcome.Objects[0].State.(map[string]any)["damage"] != .7 ||
		len(cWelcome.Events) != 1 || cWelcome.Events[0].ID != "ped0" {
		t.Fatalf("bad late-join snapshot: %+v", cWelcome)
	}

	_ = winner.Close()
	if o := nextReply(t, c, "object").Object; o.ID != "park1" || o.Owner != "" ||
		o.State.(map[string]any)["damage"] != .7 {
		t.Fatalf("bad object after disconnect: %+v", o)
	}
	if nextReply(t, c, "leave").ID != owner {
		t.Fatal("wrong departure")
	}
	sendMessage(t, c, message{Type: "claim", ID: "park1", Req: 3})
	if !nextReply(t, c, "claim").OK {
		t.Fatal("disconnected owner retained claim")
	}
}

func TestWorldResetsAfterLastPeer(t *testing.T) {
	w := newWorld()
	p := &peer{name: "P", out: make(chan []byte, queueSize)}
	w.join(p)
	w.receive(p, message{Type: "claim", ID: "park1", Req: 1})
	w.receive(p, message{Type: "claim", ID: "ball0", Req: 2})
	w.receive(p, message{Type: "claim", ID: "park2", Req: 3})
	if p.claims != 2 || w.objects["park2"].Owner != "" {
		t.Fatal("a peer exceeded its claim limit")
	}
	w.receive(p, message{Type: "release", ID: "park1", State: json.RawMessage(`{"damage":0.8,"crush":[0.8,0,0,0]}`)})
	w.receive(p, message{Type: "claim", ID: "park2", Req: 4})
	if p.claims != 2 || w.objects["park2"].Owner != p.id || w.objects["park1"].State == nil {
		t.Fatal("released object should retain damage and free a claim")
	}
	w.receive(p, message{Type: "event", Event: &impact{Type: "hit", ID: "npc0", Force: 1}})
	w.start = time.Now().Add(-300 * time.Second)
	w.leave(p)
	q := &peer{name: "Q", out: make(chan []byte, queueSize)}
	w.join(q)
	var r reply
	if err := json.Unmarshal(<-q.out, &r); err != nil {
		t.Fatal(err)
	}
	if len(r.Objects) != 0 || len(r.Events) != 0 || len(r.Players) != 0 || r.At >= 10 {
		t.Fatalf("world did not reset: %+v", r)
	}
	w.leave(q)
}

func TestWorldValidatesBallOwnershipAndState(t *testing.T) {
	w := newWorld()
	p := &peer{name: "P", out: make(chan []byte, queueSize)}
	w.join(p)
	carrying := &player{Mode: "foot", Ball: "ball0"}
	if w.validPose(p, carrying) {
		t.Fatal("unclaimed ball accepted as carried")
	}
	w.receive(p, message{Type: "claim", ID: "ball0", Req: 1})
	if !w.validPose(p, carrying) || w.validPose(p, &player{Mode: "drive", Vehicle: "ball0"}) {
		t.Fatal("invalid modes for owned ball")
	}
	w.receive(p, message{Type: "sync", ID: "ball0", State: json.RawMessage(`{"x":1,"y":2,"z":3,"vx":4,"vy":5,"vz":6,"at":-100}`)})
	s, ok := w.objects["ball0"].State.(ballState)
	if !ok || s.At < 0 || s.Y != 2 || s.VX != 4 {
		t.Fatalf("invalid ball state: %+v", s)
	}
	w.receive(p, message{Type: "sync", ID: "ball0", State: json.RawMessage(`{"vx":1000}`)})
	if w.objects["ball0"].State != s {
		t.Fatal("rejected update overwrote ball state")
	}
	w.receive(p, message{Type: "release", ID: "ball0"})
	if w.validPose(p, carrying) || w.objects["ball0"].State != s {
		t.Fatal("release must preserve motion and remove ownership")
	}
	w.leave(p)
}

func TestWebSocketProfilesPreserveDrivingAndRiding(t *testing.T) {
	srv := httptest.NewServer(socketHandler(testOrigin))
	defer srv.Close()
	u := strings.Replace(srv.URL, "http", "ws", 1) + socketPath
	a, aWelcome := dialWorld(t, u, "Driver")
	b, bWelcome := dialWorld(t, u, "Rider")

	sendMessage(t, a, message{Type: "claim", ID: "park1", Req: 1})
	if !nextReply(t, a, "claim").OK {
		t.Fatal("could not claim car")
	}
	driving := player{ID: aWelcome.ID, Name: "Driver", X: 12, Z: 24, A: .5, V: 9, Mode: "drive", Vehicle: "park1"}
	riding := player{ID: bWelcome.ID, Name: "Rider", X: 8, Z: 10, A: -1, V: 12, Mode: "ride", Vehicle: "line"}
	forged := driving
	forged.Name, forged.ID, forged.Skin = "Forged", bWelcome.ID, 5
	sendMessage(t, a, message{Type: "pose", Pose: &forged})
	if p := nextReply(t, b, "player").Player; p != driving {
		t.Fatalf("unexpected initial driver record: %+v", p)
	}
	sendMessage(t, b, message{Type: "pose", Pose: &riding})
	if p := nextReply(t, a, "player").Player; p != riding {
		t.Fatalf("unexpected initial rider record: %+v", p)
	}

	for _, m := range []message{
		{Type: "profile", ID: bWelcome.ID, Name: "Foreign", Skin: json.RawMessage("5")},
		{Type: "profile", Name: "\tLeading control", Skin: json.RawMessage("5")},
		{Type: "profile", Name: "Zero\u200bwidth", Skin: json.RawMessage("5")},
		{Type: "profile", Name: strings.Repeat("ė", 19), Skin: json.RawMessage("5")},
		{Type: "profile", Name: "Missing skin"},
		{Type: "profile", Name: "Null skin", Skin: json.RawMessage("null")},
		{Type: "profile", Name: "Negative skin", Skin: json.RawMessage("-1")},
		{Type: "profile", Name: "Out of range", Skin: json.RawMessage("6")},
		{Type: "profile", Name: "Fractional skin", Skin: json.RawMessage("1.5")},
		{Type: "profile", Name: "String skin", Skin: json.RawMessage(`"3"`)},
	} {
		sendMessage(t, a, m)
	}
	// A subsequent pose on a single connection confirms that malformed profile
	// messages were processed and the session still owns the car.
	sendMessage(t, a, message{Type: "pose", Pose: &forged})
	if p := nextReply(t, b, "player").Player; p != driving {
		t.Fatalf("invalid profile affected driver or ownership: %+v", p)
	}

	sendMessage(t, a, message{Type: "profile", Name: "  Vėjas ", Skin: json.RawMessage("5"), Pose: &riding})
	driving.Name, driving.Skin = "Vėjas", 5
	for _, c := range []*websocket.Conn{a, b} {
		if p := nextReply(t, c, "player").Player; p != driving {
			t.Fatalf("driver rename did not preserve pose: %+v", p)
		}
	}

	sendMessage(t, b, message{Type: "profile", Name: strings.Repeat("ė", 18), Skin: json.RawMessage("2")})
	riding.Name, riding.Skin = strings.Repeat("ė", 18), 2
	for _, c := range []*websocket.Conn{b, a} {
		if p := nextReply(t, c, "player").Player; p != riding {
			t.Fatalf("rider reskin did not preserve pose: %+v", p)
		}
	}

	sendMessage(t, a, message{Type: "pose", Pose: &forged})
	if p := nextReply(t, b, "player").Player; p != driving {
		t.Fatalf("pose overrode updated profile: %+v", p)
	}
	_, late := dialWorld(t, u, "Late")
	profiles := make(map[string]player)
	for _, p := range late.Players {
		profiles[p.ID] = p
	}
	if len(profiles) != 2 || profiles[driving.ID] != driving || profiles[riding.ID] != riding ||
		len(late.Objects) != 1 || late.Objects[0].Owner != driving.ID {
		t.Fatalf("late join lost updated profiles or ownership: %+v", late)
	}
}

func TestProfileRateLimit(t *testing.T) {
	w := newWorld()
	p := &peer{name: "Initial", out: make(chan []byte, queueSize)}
	w.join(p)
	<-p.out
	w.receive(p, message{Type: "profile", Name: "First", Skin: json.RawMessage("1")})
	w.receive(p, message{Type: "pose", Pose: &player{Mode: "foot"}})
	if p.pose.Name != "First" || p.pose.Skin != 1 {
		t.Fatalf("valid pre-pose profile was lost: %+v", p.pose)
	}
	w.receive(p, message{Type: "profile", Name: "Rate limited", Skin: json.RawMessage("2")})
	if p.name != "First" || p.skin != 1 {
		t.Fatalf("second change bypassed the rate limit: %q / %d", p.name, p.skin)
	}
	select {
	case data := <-p.out:
		var r reply
		if err := json.Unmarshal(data, &r); err != nil || r.Type != "player" || r.Player != *p.pose {
			t.Fatalf("rate-limited sender got an invalid acknowledgement: %s", data)
		}
	default:
		t.Fatal("rate-limited sender did not receive current profile")
	}
	p.lastProfile = time.Now().Add(-profileInterval)
	w.receive(p, message{Type: "profile", Name: "Accepted", Skin: json.RawMessage("3")})
	if p.pose.Name != "Accepted" || p.pose.Skin != 3 {
		t.Fatalf("valid profile after cooldown was lost: %+v", p.pose)
	}
	w.leave(p)
}
