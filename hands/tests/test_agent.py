"""Agent logic against a recording backend. Nothing here touches the real desktop."""
from pathlib import Path

import pytest

from hands.agent import Agent, DryBackend, Failure, load_apps

APPS = load_apps(Path(__file__).resolve().parent.parent / "apps.yaml")


def make(os_name="Windows", title="Claude"):
    io = DryBackend(title=title)
    return Agent(APPS, io, os_name=os_name, focus_delay=0), io


def names(io):
    return [c[0] for c in io.calls]


def test_apps_yaml_loads_and_covers_clip_apps():
    for name in ("claude", "codex", "opencode"):
        assert name in APPS


def test_clip_flow_open_claude_new_chat_type_send():
    agent, io = make()
    for a in [{"type": "open_app", "name": "claude"}, {"type": "press", "keys": "new_chat"},
              {"type": "type", "text": "hello"}, {"type": "press", "keys": "send"}]:
        agent.execute(a)
    assert io.calls[0] == ("launch", ["cmd", "/c", "start", "", "claude:"])
    assert ("hotkey", "ctrl", "n") in io.calls
    assert ("write", "hello") in io.calls
    assert io.calls[-1] == ("hotkey", "enter")


def test_wrong_window_in_front_stops_before_typing():
    agent, io = make(title="Untitled - Notepad")
    with pytest.raises(Failure, match="did not come to the front"):
        agent.execute({"type": "open_app", "name": "claude"})


def test_unknown_app_fails_cleanly():
    agent, _ = make()
    with pytest.raises(Failure, match="apps.yaml"):
        agent.execute({"type": "open_app", "name": "blender"})


def fake_lookup(query, heading):
    return ("Elon Musk", "SpaceX") if heading.lower() == "spacex" else ("Elon Musk", None)


def run(agent, actions):
    agent.begin_run(actions)
    for a in actions:
        agent.execute(a)


def test_wikipedia_flow_opens_one_tab_at_the_right_section():
    agent, io = make()
    agent.lookup = fake_lookup
    run(agent, [{"type": "open_url", "url": "https://en.wikipedia.org"}, {"type": "search", "query": "elon musk"},
                {"type": "goto_section", "heading": "spacex", "anchor": "Spacex"}])
    assert io.calls == [("open_url", "https://en.wikipedia.org/wiki/Elon_Musk#SpaceX")]


def test_unknown_section_opens_article_then_finds_text():
    agent, io = make()
    agent.lookup = fake_lookup
    run(agent, [{"type": "open_url", "url": "https://en.wikipedia.org"}, {"type": "search", "query": "elon musk"},
                {"type": "goto_section", "heading": "hobbies"}])
    assert io.calls[0] == ("open_url", "https://en.wikipedia.org/wiki/Elon_Musk")
    assert ("hotkey", "ctrl", "f") in io.calls and ("write", "hobbies") in io.calls


def test_open_site_then_search_goes_straight_to_results():
    agent, io = make()
    run(agent, [{"type": "open_url", "url": "https://www.youtube.com"}, {"type": "search", "query": "lofi music"}])
    assert io.calls == [("open_url", "https://www.youtube.com/results?search_query=lofi+music")]


def test_no_keyboard_navigation_ever():
    agent, io = make()
    run(agent, [{"type": "open_url", "url": "https://www.google.com"}, {"type": "search", "query": "cats"},
                {"type": "search", "query": "dogs"}])
    assert all(c[0] == "open_url" for c in io.calls) and len(io.calls) == 2


def test_goto_section_outside_browser_fails():
    agent, _ = make()
    with pytest.raises(Failure):
        agent.execute({"type": "goto_section", "heading": "SpaceX"})


def test_hindi_is_pasted_not_typed():
    agent, io = make()
    agent.execute({"type": "type", "text": "नमस्ते दुनिया"})
    assert io.calls == [("paste", "नमस्ते दुनिया", "ctrl")]


def test_risky_combo_needs_confirmation():
    agent, io = make()
    with pytest.raises(Failure, match="needs a spoken yes"):
        agent.execute({"type": "press", "keys": "alt+f4"})
    agent.execute({"type": "press", "keys": "alt+f4", "confirmed": True})
    assert io.calls == [("hotkey", "alt", "f4")]


def test_disallowed_and_playground_only_actions_fail():
    agent, io = make()
    for a in [{"type": "shell", "cmd": "rm -rf /"}, {"type": "click", "label": "send"}, {"type": "click_number", "n": 2}]:
        with pytest.raises(Failure):
            agent.execute(a)
    with pytest.raises(Failure):
        agent.execute({"type": "open_url", "url": "file:///etc/passwd"})
    assert io.calls == []


def test_mac_uses_command_and_cmd_bracket_for_back():
    agent, io = make(os_name="Darwin", title=None)
    agent.execute({"type": "back"})
    agent.execute({"type": "press", "keys": "cmd+c"})
    assert io.calls == [("hotkey", "command", "["), ("hotkey", "command", "c")]


def test_scroll_units_per_os():
    agent, io = make()
    agent.execute({"type": "scroll", "direction": "down", "amount": 3})
    agent.execute({"type": "scroll", "direction": "top", "amount": 1})
    assert io.calls == [("scroll", -360, False), ("hotkey", "home")]


def test_no_new_chat_shortcut_is_reported():
    agent, _ = make()
    agent.execute({"type": "open_url", "url": "https://example.com"})
    with pytest.raises(Failure, match="new chat"):
        agent.execute({"type": "press", "keys": "new_chat"})


# --- tab and focus handling (feedback: searches replaced the Vocara tab) ---

def test_a_new_run_never_reuses_the_active_tab():
    agent, io = make()
    agent.begin_run([{"type": "open_url", "url": "https://www.youtube.com"}])
    agent.execute({"type": "open_url", "url": "https://www.youtube.com"})
    agent.begin_run([{"type": "search", "query": "lofi"}])  # next command: the Vocara tab is in front
    io.calls.clear()
    agent.execute({"type": "search", "query": "lofi"})
    assert io.calls[0] == ("open_url", "https://www.youtube.com/results?search_query=lofi")
    assert ("hotkey", "ctrl", "l") not in io.calls


def test_plain_search_with_no_site_opens_google_in_a_new_tab():
    agent, io = make()
    agent.begin_run([{"type": "search", "query": "apple fold reviews"}])
    agent.execute({"type": "search", "query": "apple fold reviews"})
    assert io.calls == [("open_url", "https://www.google.com/search?q=apple+fold+reviews")]


def test_typing_in_a_later_command_brings_the_app_back():
    agent, io = make()
    agent.execute({"type": "open_app", "name": "claude"})
    io.calls.clear()
    agent.begin_run([{"type": "type", "text": "hello"}])
    assert io.calls[0] == ("activate", "Claude")


def test_refocus_failure_stops_the_run():
    agent, io = make(title="Vocara - Google Chrome")
    agent.app = "claude"
    with pytest.raises(Failure, match="Hands-free"):
        agent.begin_run([{"type": "type", "text": "hello"}])


