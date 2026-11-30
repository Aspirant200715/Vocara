import { useEffect, useState } from "react";

export default function App() {
  const [mode, setMode] = useState("checking");
  const [command, setCommand] = useState("");
  const [log, setLog] = useState([]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setMode(d.mode))
      .catch(() => setMode("offline"));
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const text = command.trim();
    if (!text) return;
    const time = new Date().toLocaleTimeString();
    setLog((l) => [{ time, text }, ...l]);
    setCommand("");
  };

  return (
    <main className="app">
      <header>
        <h1>Vocara</h1>
        <p className="tagline">Everyday access for all. Talk to your computer.</p>
        <span className="banner" role="status">
          {mode === "rules" && "Basic mode: offline rules, no key needed"}
          {mode === "ai" && "AI mode"}
          {mode === "checking" && "Connecting..."}
          {mode === "offline" && "Server unreachable"}
        </span>
      </header>

      <section className="stage">
        <button className="orb" aria-label="Start listening" disabled>
          <span aria-hidden="true">Mic</span>
        </button>
        <div className="transcript" aria-live="polite">
          <h2>Transcript</h2>
          <p className="muted">Voice arrives in Phase 1. Type a command below for now.</p>
        </div>
      </section>

      <form className="typed" onSubmit={submit}>
        <label htmlFor="cmd">Typed command</label>
        <input
          id="cmd"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder='e.g. "open Wikipedia and search Elon Musk"'
        />
        <button type="submit">Run</button>
      </form>

      <section className="log">
        <h2>Action log</h2>
        {log.length === 0 && <p className="muted">No actions yet.</p>}
        <ul>
          {log.map((entry, i) => (
            <li key={i}>
              <time>{entry.time}</time> {entry.text}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
