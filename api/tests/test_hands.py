from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)
CODE = "123456"


def test_ui_without_agent_reports_disconnected():
    with client.websocket_connect(f"/ws/hands?role=ui&token={CODE}") as ui:
        assert ui.receive_json()["connected"] is False


def test_agent_without_code_is_rejected():
    with client.websocket_connect("/ws/hands?role=agent&token=") as agent:
        try:
            agent.receive_json()
            assert False, "expected close"
        except Exception:
            pass


def test_paired_run_is_relayed_and_results_come_back():
    with client.websocket_connect(f"/ws/hands?role=agent&token={CODE}") as agent, \
            client.websocket_connect(f"/ws/hands?role=ui&token={CODE}") as ui:
        assert ui.receive_json()["connected"] is False  # hello not sent yet
        agent.send_json({"type": "hello", "os": "Windows", "dry_run": True, "apps": ["claude"]})
        status = ui.receive_json()
        assert status["connected"] is True and status["os"] == "Windows"

        ui.send_json({"type": "run", "id": "r1", "actions": [{"type": "open_url", "url": "https://en.wikipedia.org"}]})
        assert agent.receive_json() == {"type": "run", "id": "r1", "actions": [{"type": "open_url", "url": "https://en.wikipedia.org"}]}
        agent.send_json({"type": "result", "id": "r1", "index": 0, "ok": True, "message": "ok"})
        agent.send_json({"type": "done", "id": "r1"})
        assert ui.receive_json()["type"] == "result"
        assert ui.receive_json() == {"type": "done", "id": "r1"}

        ui.send_json({"type": "stop"})
        assert agent.receive_json() == {"type": "stop"}


def test_wrong_code_cannot_drive_agent():
    with client.websocket_connect(f"/ws/hands?role=agent&token={CODE}") as agent:
        agent.send_json({"type": "hello", "os": "Windows"})
        with client.websocket_connect("/ws/hands?role=ui&token=999999") as ui:
            assert ui.receive_json()["connected"] is False
            ui.send_json({"type": "run", "id": "x", "actions": [{"type": "back"}]})
            assert ui.receive_json()["type"] == "error"


def test_invalid_actions_are_not_relayed():
    with client.websocket_connect(f"/ws/hands?role=agent&token={CODE}") as agent, \
            client.websocket_connect(f"/ws/hands?role=ui&token={CODE}") as ui:
        ui.receive_json()
        agent.send_json({"type": "hello", "os": "Windows"})
        ui.receive_json()
        ui.send_json({"type": "run", "id": "bad", "actions": [{"type": "shell", "cmd": "rm -rf /"}]})
        assert ui.receive_json() == {"type": "error", "id": "bad", "message": "Those actions are not valid."}


def test_agent_disconnect_is_reported():
    with client.websocket_connect(f"/ws/hands?role=ui&token={CODE}") as ui:
        ui.receive_json()
        with client.websocket_connect(f"/ws/hands?role=agent&token={CODE}") as agent:
            agent.send_json({"type": "hello", "os": "Windows"})
            assert ui.receive_json()["connected"] is True
        assert ui.receive_json()["connected"] is False
