package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"
	"unicode/utf8"

	"github.com/gorilla/websocket"
)

const (
	socketPath = "/3d-map/ws"
	maxClients = 32
	maxMessage = 2048
	queueSize  = 128
	writeWait  = 5 * time.Second
	pongWait   = 30 * time.Second
	pingEvery  = 10 * time.Second
)

type peer struct {
	conn        *websocket.Conn
	out         chan []byte
	id          string
	name        string
	skin        int
	lastProfile time.Time
	lastVoice   time.Time
	voiceRoom   string
	pose        *player
	claims      int
}

func (p *peer) write() {
	defer p.conn.Close()
	ping := time.NewTicker(pingEvery)
	defer ping.Stop()
	for {
		select {
		case data, ok := <-p.out:
			if !ok {
				return
			}
			if err := p.conn.SetWriteDeadline(time.Now().Add(writeWait)); err != nil {
				return
			}
			if err := p.conn.WriteMessage(websocket.TextMessage, data); err != nil {
				return
			}
		case <-ping.C:
			if err := p.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(writeWait)); err != nil {
				return
			}
		}
	}
}

type message struct {
	Type  string          `json:"type"`
	Name  string          `json:"name"`
	Skin  json.RawMessage `json:"skin,omitempty"`
	ID    string          `json:"id"`
	Req   uint32          `json:"req"`
	Pose  *player         `json:"pose"`
	State json.RawMessage `json:"state"`
	Event *impact         `json:"event"`
}

func readMessage(conn *websocket.Conn) (message, bool) {
	var msg message
	kind, data, err := conn.ReadMessage()
	if err != nil || kind != websocket.TextMessage || !utf8.Valid(data) {
		return msg, false
	}
	err = json.Unmarshal(data, &msg)
	return msg, err == nil
}

func socketHandler(origin string) http.Handler {
	w := newWorld()
	w.voice = voiceFromEnv()
	slots := make(chan struct{}, maxClients)
	upgrader := websocket.Upgrader{
		HandshakeTimeout: writeWait,
		CheckOrigin: func(r *http.Request) bool {
			origins := r.Header.Values("Origin")
			return len(origins) == 1 && origins[0] == origin
		},
	}
	mux := http.NewServeMux()
	mux.HandleFunc(socketPath, func(rw http.ResponseWriter, r *http.Request) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(rw, "World is full", http.StatusServiceUnavailable)
			return
		}

		conn, err := upgrader.Upgrade(rw, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		conn.SetReadLimit(maxMessage)
		if err := conn.SetReadDeadline(time.Now().Add(5 * time.Second)); err != nil {
			return
		}
		first, ok := readMessage(conn)
		name := cleanName(first.Name)
		if !ok || first.Type != "join" || name == "" {
			_ = conn.WriteControl(websocket.CloseMessage,
				websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "Enter a name of 1–18 characters"),
				time.Now().Add(writeWait))
			return
		}

		renew := func() error { return conn.SetReadDeadline(time.Now().Add(pongWait)) }
		if err := renew(); err != nil {
			return
		}
		conn.SetPongHandler(func(string) error { return renew() })
		p := &peer{conn: conn, name: name, out: make(chan []byte, queueSize)}
		w.join(p)
		defer w.leave(p)
		go p.write()

		// Allow bursts from actions as well as regular movement and object updates.
		last := time.Now()
		tokens := 60.0
		for {
			msg, ok := readMessage(conn)
			if !ok {
				return
			}
			now := time.Now()
			tokens = min(60, tokens+now.Sub(last).Seconds()*45)
			last = now
			if tokens < 1 {
				_ = conn.WriteControl(websocket.CloseMessage,
					websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "Too many messages"),
					time.Now().Add(writeWait))
				return
			}
			tokens--
			w.receive(p, msg)
		}
	})
	return mux
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func main() {
	server := &http.Server{
		Addr:              envOr("VISAGINAS_RELAY_ADDR", "127.0.0.1:17844"),
		Handler:           socketHandler(envOr("VISAGINAS_RELAY_ORIGIN", "http://127.0.0.1:8080")),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       10 * time.Second,
		MaxHeaderBytes:    8192,
	}
	log.Printf("Visaginas relay listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
