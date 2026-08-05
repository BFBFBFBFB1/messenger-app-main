# WebRTC Frontend Integration Guide

This document describes how to integrate audio/video 1:1 calls with the Messenger backend from a separate frontend repository.

## Prerequisites

- Authenticated user (JWT in HTTP-only cookies or `access_token` for WebSocket)
- WebSocket connection to `/ws?token=<access_jwt>`
- Fetch ICE servers before creating `RTCPeerConnection`

## REST API

### ICE servers

```http
GET /api/calls/ice-servers
Cookie: access_token=...
```

Response:

```json
[
  { "urls": "stun:stun.l.google.com:19302" },
  {
    "urls": "turn:your-turn-server:3478",
    "username": "user",
    "credential": "pass"
  }
]
```

Pass the array directly to `RTCPeerConnection`:

```javascript
const iceServers = await fetch("/api/calls/ice-servers", { credentials: "include" }).then(r => r.json());
const pc = new RTCPeerConnection({ iceServers });
```

### Call history

```http
GET /api/calls/history?conversation_id=<uuid>&limit=50
```

### Instant call link

```http
POST /api/calls/instant
Content-Type: application/json

{ "call_type": "video" }
```

Response:

```json
{
  "token": "abc123...",
  "call_type": "video",
  "expires_at": "2026-08-05T00:00:00Z",
  "join_url_hint": "/call/join/abc123..."
}
```

Public room info (no auth):

```http
GET /api/calls/instant/{token}
```

### Call availability (DND)

```http
PATCH /api/calls/me/availability
Content-Type: application/json

{
  "call_availability": "everyone",
  "do_not_disturb_until": "2026-08-04T12:00:00Z"
}
```

Values: `everyone`, `contacts`, `nobody`. Set `do_not_disturb_until` to `null` to clear DND.

---

## WebSocket call flow

### 1. Start a call (direct chat)

```json
{
  "type": "call_invite",
  "conversation_id": "uuid-of-direct-chat",
  "call_type": "video"
}
```

Server responses:

- To caller: `{ "type": "call_ringing", "call_id": "...", "conversation_id": "...", "call_type": "video" }`
- To callee: `{ "type": "call_incoming", "call_id": "...", "caller_id": "...", "caller_name": "...", "conversation_id": "...", "call_type": "video" }`
- If unavailable: `{ "type": "call_busy", "call_id": null, "reason": "unavailable" | "offline" }`

### 2. Callee accepts

```json
{ "type": "call_accept", "call_id": "..." }
```

Both sides receive: `{ "type": "call_accepted", "call_id": "...", "callee_id": "..." }`

### 3. WebRTC signaling (SDP + ICE)

Caller creates offer after `call_accepted`:

```json
{
  "type": "call_offer",
  "call_id": "...",
  "sdp": "<offer sdp string>"
}
```

Callee sets remote description, creates answer:

```json
{
  "type": "call_answer",
  "call_id": "...",
  "sdp": "<answer sdp string>"
}
```

ICE candidates (both directions):

```json
{
  "type": "call_ice_candidate",
  "call_id": "...",
  "candidate": "...",
  "sdpMid": "0",
  "sdpMLineIndex": 0
}
```

Relayed events include `from_user_id`.

### 4. End call

```json
{ "type": "call_end", "call_id": "...", "reason": "hangup" }
```

Both sides: `{ "type": "call_ended", "call_id": "...", "reason": "...", "status": "ended", "duration_sec": 120 }`

### Other client events

| Event | When |
|-------|------|
| `call_reject` | Callee declines `{ "call_id", "reason?" }` |
| `call_busy` | Callee manually busy |
| `instant_call_join` | Join instant room `{ "token" }` |

### Instant call join flow

1. Creator shares link from `POST /api/calls/instant`
2. Both users send `{ "type": "instant_call_join", "token": "..." }` over WS
3. First user: `{ "type": "instant_call_waiting", "token": "...", "participants_count": 1 }`
4. Second user triggers normal call flow (`call_ringing` / `call_incoming`) and auto-creates direct chat

---

## Example: minimal call manager (JavaScript)

```javascript
class CallManager {
  constructor(ws, iceServers) {
    this.ws = ws;
    this.iceServers = iceServers;
    this.pc = null;
    this.localStream = null;
    this.callId = null;
    this.isCaller = false;

    ws.addEventListener("message", (e) => this.onWsMessage(JSON.parse(e.data)));
  }

  async startCall(conversationId, video = true) {
    this.isCaller = true;
    this.ws.send(JSON.stringify({
      type: "call_invite",
      conversation_id: conversationId,
      call_type: video ? "video" : "audio",
    }));
  }

  async onWsMessage(msg) {
    switch (msg.type) {
      case "call_ringing":
        this.callId = msg.call_id;
        break;
      case "call_incoming":
        this.callId = msg.call_id;
        this.showIncomingUI(msg);
        break;
      case "call_accepted":
        await this.setupPeerConnection(msg.call_type === "video");
        if (this.isCaller) {
          const offer = await this.pc.createOffer();
          await this.pc.setLocalDescription(offer);
          this.ws.send(JSON.stringify({ type: "call_offer", call_id: this.callId, sdp: offer.sdp }));
        }
        break;
      case "call_offer":
        await this.setupPeerConnection(true);
        await this.pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        this.ws.send(JSON.stringify({ type: "call_answer", call_id: msg.call_id, sdp: answer.sdp }));
        break;
      case "call_answer":
        await this.pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
        break;
      case "call_ice_candidate":
        if (msg.candidate && this.pc) {
          await this.pc.addIceCandidate({
            candidate: msg.candidate,
            sdpMid: msg.sdpMid,
            sdpMLineIndex: msg.sdpMLineIndex,
          });
        }
        break;
      case "call_ended":
        this.cleanup();
        break;
    }
  }

  acceptCall(video = true) {
    this.ws.send(JSON.stringify({ type: "call_accept", call_id: this.callId }));
  }

  rejectCall() {
    this.ws.send(JSON.stringify({ type: "call_reject", call_id: this.callId }));
    this.cleanup();
  }

  hangup() {
    this.ws.send(JSON.stringify({ type: "call_end", call_id: this.callId, reason: "hangup" }));
    this.cleanup();
  }

  async setupPeerConnection(video) {
    this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    this.pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.localStream.getTracks().forEach((t) => this.pc.addTrack(t, this.localStream));
    this.pc.ontrack = (e) => { /* attach e.streams[0] to remote video */ };
    this.pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.ws.send(JSON.stringify({
          type: "call_ice_candidate",
          call_id: this.callId,
          candidate: e.candidate.candidate,
          sdpMid: e.candidate.sdpMid,
          sdpMLineIndex: e.candidate.sdpMLineIndex,
        }));
      }
    };
  }

  cleanup() {
    this.pc?.close();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.pc = null;
    this.localStream = null;
    this.callId = null;
  }
}
```

---

## Call system messages in chat

After a call ends, the server inserts a message with `content_type: "call"`:

```json
{
  "content_type": "call",
  "content": "{\"call_id\":\"...\",\"status\":\"missed\",\"call_type\":\"video\",\"duration\":0,\"caller_id\":\"...\",\"callee_id\":\"...\"}"
}
```

Suggested UI labels:

| status | Label (RU) |
|--------|------------|
| `ended` | Звонок · {duration} |
| `missed` | Пропущенный {audio\|video}звонок |
| `rejected` | Отклонённый звонок |
| `busy` | Абонент занят |

---

## Reconnect behavior

- **WebSocket drops during active call:** WebRTC media may continue if ICE connection stays up. Reconnect WS and keep using the same `call_id` for signaling if needed.
- **User closes tab / WS disconnect:** Server sends `call_ended` to the peer with `reason: "disconnect"`.
- **Ring timeout:** After 45 seconds (configurable), unanswered calls become `missed`.

---

## Production checklist

1. Deploy **coturn** and set `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` in backend `.env`
2. Use HTTPS + secure WebSocket (`wss://`)
3. Request microphone/camera permissions before `call_accept`
4. Handle `call_busy` when callee has DND or `call_availability: nobody`
