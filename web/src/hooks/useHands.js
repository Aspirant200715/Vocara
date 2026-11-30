import { useCallback, useEffect, useRef, useState } from "react";

const RISKY = new Set(["alt+f4", "ctrl+w", "ctrl+q", "ctrl+shift+w", "cmd+w", "cmd+q", "cmd+shift+w", "win+d", "win+l"]);
export const isRisky = (a) => a.type === "press" && RISKY.has(a.keys.toLowerCase()) && !a.confirmed;

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Connection to the desktop agent through /ws/hands. run() resolves to one {ok, message} per action. */
export function useHands(code) {
  const [status, setStatus] = useState({ connected: false, reason: "Not paired yet." });
  const wsRef = useRef(null);
  const pending = useRef(new Map());
  const epoch = useRef(0);
  const connected = useRef(false);

  const settle = (id, fallback) => {
    const run = pending.current.get(id);
    if (!run) return;
    pending.current.delete(id);
    clearTimeout(run.timer);
    run.resolve(run.results.map((r) => r ?? { ok: false, message: fallback }));
  };
  const failAll = (message) => [...pending.current.keys()].forEach((id) => settle(id, message));

  useEffect(() => {
    if (!code) {
      setStatus({ connected: false, reason: "Not paired yet." });
      return;
    }
    let closed = false;
    let retry = 1000;
    let timer;
    const connect = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}/ws/hands?role=ui&token=${encodeURIComponent(code)}`);
      wsRef.current = ws;
      ws.onopen = () => (retry = 1000);
      ws.onmessage = (event) => {
        let m;
        try {
          m = JSON.parse(event.data);
        } catch {
          return;
        }
        if (m.type === "status") {
          connected.current = m.connected;
          setStatus(m);
          if (!m.connected) failAll(m.reason || "The desktop agent disconnected.");
        } else if (m.type === "result") {
          const run = pending.current.get(m.id);
          if (run && Number.isInteger(m.index)) {
            run.results[m.index] = { ok: m.ok, message: m.message };
            run.onStep?.(m.index, run.results[m.index]);
            run.onStep?.(m.index + 1, null); // the next step is now running
          }
        } else if (m.type === "done") {
          settle(m.id, "No answer from the desktop agent.");
        } else if (m.type === "error") {
          settle(m.id, m.message);
        }
      };
      ws.onclose = () => {
        connected.current = false;
        setStatus({ connected: false, reason: "Lost the connection to the Vocara server. Retrying." });
        failAll("The connection to the desktop agent was lost.");
        if (!closed) {
          timer = setTimeout(connect, retry);
          retry = Math.min(retry * 2, 15000);
        }
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback((actions, startEpoch, onStep) => {
    if (epoch.current !== startEpoch) return Promise.resolve(actions.map(() => ({ ok: false, message: "Stopped" })));
    if (!connected.current || wsRef.current?.readyState !== WebSocket.OPEN) {
      return Promise.resolve(actions.map(() => ({ ok: false, message: "The desktop agent is not connected." })));
    }
    const id = newId();
    return new Promise((resolve) => {
      const timer = setTimeout(() => settle(id, "No answer from the desktop agent."), 10000 + actions.length * 5000);
      pending.current.set(id, { resolve, timer, onStep, results: new Array(actions.length).fill(null) });
      onStep?.(0, null);
      wsRef.current.send(JSON.stringify({ type: "run", id, actions }));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = useCallback(() => {
    epoch.current++;
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: "stop" }));
  }, []);

  return { status, run, stop, epoch: () => epoch.current };
}
