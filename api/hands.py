"""/ws/hands relay between the browser UI and the local desktop agent (hands/agent.py).

The agent connects with role=agent and its pairing code; a browser connects with role=ui and the
code the user typed in. Actions are only relayed between sockets holding the same code.

agent -> server: hello {os, dry_run, apps}, result {id, index, ok, message}, done {id}
ui    -> server: run {id, actions}, stop
server -> ui:    status {connected, os, dry_run, reason}, result, done, error {id, message}
"""
import hmac
import logging

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from .actions import validate_action

log = logging.getLogger("vocara.hands")
MAX_ACTIONS = 50


def _same(a: str, b: str) -> bool:
    return bool(a) and bool(b) and hmac.compare_digest(a.encode(), b.encode())


class HandsHub:
    def __init__(self):
        self.agent: WebSocket | None = None
        self.agent_code = ""
        self.agent_info: dict = {}
        self.uis: dict[WebSocket, str] = {}

    def _status_for(self, code: str) -> dict:
        if self.agent is None or not self.agent_info:
            return {"type": "status", "connected": False, "reason": "No desktop agent is running."}
        if not _same(code, self.agent_code):
            return {"type": "status", "connected": False, "reason": "That pairing code does not match the agent."}
        return {"type": "status", "connected": True, "os": self.agent_info.get("os", "unknown"),
                "dry_run": bool(self.agent_info.get("dry_run")), "apps": self.agent_info.get("apps", [])}

    async def _notify_uis(self):
        for ws, code in list(self.uis.items()):
            try:
                await ws.send_json(self._status_for(code))
            except Exception:
                self.uis.pop(ws, None)

    async def agent_session(self, ws: WebSocket, code: str):
        if len(code) < 6:
            await ws.close(code=4401, reason="pairing code required")
            return
        if self.agent is not None:  # a restarted agent replaces the old one
            try:
                await self.agent.close(code=4409, reason="replaced by a new agent")
            except Exception:
                pass
        self.agent, self.agent_code, self.agent_info = ws, code, {}
        try:
            while True:
                msg = await ws.receive_json()
                kind = msg.get("type")
                if kind == "hello":
                    self.agent_info = {k: msg.get(k) for k in ("os", "dry_run", "apps")}
                    await self._notify_uis()
                elif kind in ("result", "done"):
                    for ui, ui_code in list(self.uis.items()):
                        if _same(ui_code, code):
                            await ui.send_json(msg)
        except (WebSocketDisconnect, ValueError, RuntimeError):
            pass
        finally:
            if self.agent is ws:
                self.agent, self.agent_code, self.agent_info = None, "", {}
                await self._notify_uis()

    async def ui_session(self, ws: WebSocket, code: str):
        self.uis[ws] = code
        await ws.send_json(self._status_for(code))
        try:
            while True:
                msg = await ws.receive_json()
                kind = msg.get("type")
                paired = self.agent is not None and bool(self.agent_info) and _same(code, self.agent_code)
                if kind == "stop":
                    if paired:
                        await self.agent.send_json({"type": "stop"})
                elif kind == "run":
                    run_id = str(msg.get("id", ""))[:64]
                    if not paired:
                        await ws.send_json({"type": "error", "id": run_id, "message": "The desktop agent is not connected."})
                        continue
                    try:
                        actions = [validate_action(a) for a in msg.get("actions", [])[:MAX_ACTIONS]]
                    except (ValidationError, TypeError):
                        await ws.send_json({"type": "error", "id": run_id, "message": "Those actions are not valid."})
                        continue
                    await self.agent.send_json({"type": "run", "id": run_id, "actions": actions})
        except (WebSocketDisconnect, ValueError, RuntimeError):
            pass
        finally:
            self.uis.pop(ws, None)


hub = HandsHub()
