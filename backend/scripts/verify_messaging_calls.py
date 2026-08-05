"""
Integration check: auth → WS → send_message → ack/delivery → call signaling.
Run against local backend: python scripts/verify_messaging_calls.py
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
import uuid
from http.cookiejar import CookieJar

import httpx
import websockets

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001"
WS_BASE = BASE.replace("http://", "ws://").replace("https://", "wss://")


class Fail(Exception):
    pass


def _ok(msg: str) -> None:
    print(f"  OK  {msg}")


def _fail(msg: str) -> None:
    print(f" FAIL {msg}")
    raise Fail(msg)


async def register_or_login(client: httpx.AsyncClient, email: str, username: str, password: str) -> dict:
    r = await client.post(
        f"{BASE}/api/auth/register",
        json={
            "email": email,
            "username": username,
            "password": password,
            "display_name": username,
        },
    )
    if r.status_code in (200, 201):
        return r.json()
    r = await client.post(f"{BASE}/api/auth/login", json={"email": email, "password": password})
    if r.status_code != 200:
        _fail(f"login/register failed for {email}: {r.status_code} {r.text}")
    return r.json()


async def ws_connect(token: str):
    url = f"{WS_BASE}/ws?token={token}"
    ws = await websockets.connect(url, open_timeout=10)
    raw = await asyncio.wait_for(ws.recv(), timeout=5)
    ev = json.loads(raw)
    if ev.get("type") != "connected":
        await ws.close()
        _fail(f"expected connected, got {ev}")
    return ws


async def wait_event(ws, types: set[str], timeout: float = 8.0) -> dict:
    end = time.time() + timeout
    while time.time() < end:
        raw = await asyncio.wait_for(ws.recv(), timeout=max(0.1, end - time.time()))
        ev = json.loads(raw)
        if ev.get("type") in types:
            return ev
    _fail(f"timeout waiting for {types}")


async def main() -> int:
    print(f"Target: {BASE}")
    suffix = uuid.uuid4().hex[:8]
    password = "TestPass123!"

    async with httpx.AsyncClient(timeout=20.0) as http:
        health = await http.get(f"{BASE}/health")
        if health.status_code != 200:
            _fail(f"health {health.status_code}")
        body = health.json()
        if body.get("database") != "ok":
            _fail(f"database not ok: {body}")
        _ok(f"health {body.get('status')}")

        a = await register_or_login(http, f"a_{suffix}@example.com", f"usera_{suffix}", password)
        b = await register_or_login(http, f"b_{suffix}@example.com", f"userb_{suffix}", password)
        user_a, user_b = a["user"], b["user"]
        _ok(f"users {user_a['username']} / {user_b['username']}")

        # Separate cookie jars per user
        jar_a, jar_b = CookieJar(), CookieJar()
        async with httpx.AsyncClient(timeout=20.0, cookies=jar_a) as ca, httpx.AsyncClient(
            timeout=20.0, cookies=jar_b
        ) as cb:
            await ca.post(f"{BASE}/api/auth/login", json={"email": f"a_{suffix}@example.com", "password": password})
            await cb.post(f"{BASE}/api/auth/login", json={"email": f"b_{suffix}@example.com", "password": password})

            tok_a = (await ca.get(f"{BASE}/api/auth/ws-token")).json()["token"]
            tok_b = (await cb.get(f"{BASE}/api/auth/ws-token")).json()["token"]
            _ok("ws-tokens issued")

            # Refresh renews access
            ref = await ca.post(f"{BASE}/api/auth/refresh")
            if ref.status_code != 200:
                _fail(f"refresh failed: {ref.status_code}")
            tok_a2 = (await ca.get(f"{BASE}/api/auth/ws-token")).json()["token"]
            if not tok_a2:
                _fail("ws-token empty after refresh")
            _ok("auth refresh works")

            conv = (
                await ca.post(f"{BASE}/api/conversations/direct", json={"user_id": user_b["id"]})
            ).json()
            conv_id = conv["id"]
            _ok(f"direct chat {conv_id}")

            ws_a = await ws_connect(tok_a2)
            ws_b = await ws_connect(tok_b)
            _ok("both WS connected")

            client_msg_id = str(uuid.uuid4())
            await ws_a.send(
                json.dumps(
                    {
                        "type": "send_message",
                        "conversation_id": conv_id,
                        "content": f"hello-{suffix}",
                        "content_type": "text",
                        "client_msg_id": client_msg_id,
                    }
                )
            )

            ack = await wait_event(ws_a, {"message_ack", "error", "message"})
            if ack.get("type") == "error":
                _fail(f"send error: {ack}")
            # may get message before ack depending on order
            got_ack = ack.get("type") == "message_ack"
            if not got_ack and ack.get("type") == "message":
                ack = await wait_event(ws_a, {"message_ack", "error"})
                got_ack = ack.get("type") == "message_ack"
            if not got_ack or ack.get("client_msg_id") != client_msg_id:
                _fail(f"bad ack: {ack}")
            _ok(f"message_ack seq={ack.get('seq')}")

            delivered = await wait_event(ws_b, {"message", "error"})
            if delivered.get("type") != "message":
                _fail(f"peer did not get message: {delivered}")
            content = (delivered.get("message") or {}).get("content")
            if content != f"hello-{suffix}":
                _fail(f"wrong content: {content}")
            _ok("message delivered to peer over WS")

            # Call signaling (no WebRTC media)
            await ws_a.send(
                json.dumps(
                    {
                        "type": "call_invite",
                        "conversation_id": conv_id,
                        "call_type": "audio",
                    }
                )
            )
            ringing = await wait_event(ws_a, {"call_ringing", "call_busy", "error"})
            if ringing.get("type") != "call_ringing":
                _fail(f"no ringing: {ringing}")
            call_id = ringing["call_id"]
            _ok(f"call_ringing {call_id}")

            incoming = await wait_event(ws_b, {"call_incoming", "error"})
            if incoming.get("type") != "call_incoming" or incoming.get("call_id") != call_id:
                _fail(f"no incoming: {incoming}")
            _ok("call_incoming on callee")

            await ws_b.send(json.dumps({"type": "call_accept", "call_id": call_id}))
            accepted_a = await wait_event(ws_a, {"call_accepted", "call_ended", "error"})
            accepted_b = await wait_event(ws_b, {"call_accepted", "call_ended", "error"})
            if accepted_a.get("type") != "call_accepted" or accepted_b.get("type") != "call_accepted":
                _fail(f"accept failed: {accepted_a} / {accepted_b}")
            _ok("call_accepted on both sides (no hangup)")

            # Minimal offer/answer relay
            await ws_a.send(
                json.dumps({"type": "call_offer", "call_id": call_id, "sdp": "v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n"})
            )
            offer = await wait_event(ws_b, {"call_offer", "error"})
            if offer.get("type") != "call_offer":
                _fail(f"offer not relayed: {offer}")
            await ws_b.send(
                json.dumps({"type": "call_answer", "call_id": call_id, "sdp": "v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n"})
            )
            answer = await wait_event(ws_a, {"call_answer", "error"})
            if answer.get("type") != "call_answer":
                _fail(f"answer not relayed: {answer}")
            _ok("SDP offer/answer relayed")

            await ws_a.send(json.dumps({"type": "call_end", "call_id": call_id, "reason": "hangup"}))
            ended = await wait_event(ws_b, {"call_ended", "error"})
            if ended.get("type") != "call_ended":
                _fail(f"end not delivered: {ended}")
            _ok("call_ended delivered")

            await ws_a.close()
            await ws_b.close()

    print("\nALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except Fail:
        raise SystemExit(1)
    except Exception as e:
        print(f" FAIL unexpected: {e}")
        raise SystemExit(1)
