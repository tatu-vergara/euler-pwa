import { useEffect, useMemo, useRef, useState } from "react";
import {
  autoFill,
  displayWindow,
  loadEulerDigits,
  makeInitialState,
  revealExpected,
  submitDigit,
} from "../engine/eulerEngine";

export default function TrainingScreen({ config, onBack }) {
  const [digits, setDigits] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [state, setState] = useState(() => makeInitialState(config));
  const [flash, setFlash] = useState("none"); // "none" | "good" | "bad"
  const flashRef = useRef(null);
  const [bestAllTime, setBestAllTime] = useState(0);


  // timer
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef(null);

// 1) Cuando entras a Training, carga dígitos y resetea state
useEffect(() => {
  let alive = true;
  setLoading(true);
  setErr("");

  loadEulerDigits()
    .then((d) => {
      if (!alive) return;
      setDigits(d);
      setState(makeInitialState(config));

      const saved = Number(localStorage.getItem("euler_best_streak") || 0);
      setBestAllTime(saved);

      setSeconds(0);
      setLoading(false);
    })
    .catch((e) => {
      if (!alive) return;
      setErr(String(e?.message || e));
      setLoading(false);
    });

  return () => {
    alive = false;
  };
}, [config.startDigit]);

// 2) Persistir best streak all-time
useEffect(() => {
  if (state.bestStreak > bestAllTime) {
    setBestAllTime(state.bestStreak);
    localStorage.setItem("euler_best_streak", String(state.bestStreak));
  }
}, [state.bestStreak, bestAllTime]);


  // Timer start/stop según config.showTimer
  useEffect(() => {
    if (!config.showTimer) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      setSeconds(0);
      return;
    }
    if (timerRef.current) return;

    timerRef.current = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [config.showTimer]);

  const currentIndexHuman = state.index + 1; // 1-based “digit number”
  const prev4 = useMemo(() => (digits ? displayWindow(digits, state, 4) : ["", "", "", ""]), [digits, state]);
//   const totalAttempts = state.correctInRun + state.totalMisses;
//   const accuracy = totalAttempts > 0 ? Math.round((state.correctInRun / totalAttempts) * 100) : 100;


  const blankChar = "□";

function pressDigit(d) {
  if (!digits) return;

  setState((s) => {
    const beforeIndex = s.index;
    const next = submitDigit(digits, s, d);

    const didAdvance = next.index !== beforeIndex;
    setFlash(didAdvance ? "good" : "bad");

    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setFlash("none"), 140);

    return next;
  });
}

  function handleReveal() {
    if (config.hardMode) return;
    setState((s) => revealExpected(digits, s));
  }

  function handleAuto() {
    if (config.hardMode) return;
    setState((s) => autoFill(digits, s));
  }

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.topBar}>
          <button style={styles.back} onClick={onBack}>Back</button>
          <div style={{ opacity: 0.7 }}>Loading…</div>
        </div>
      </div>
    );
  }

  if (err) {
    return (
      <div style={styles.container}>
        <div style={styles.topBar}>
          <button style={styles.back} onClick={onBack}>Back</button>
          <div style={{ opacity: 0.7 }}>Error</div>
        </div>
        <div style={{ color: "#ff9a9a" }}>{err}</div>
        <div style={{ opacity: 0.6, marginTop: 8 }}>
          Tip: verify <code>public/digits/e_digits.txt</code>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.topBar}>
        <button style={styles.back} onClick={onBack}>Back</button>
        <div style={{ opacity: 0.85 }}>Digit {currentIndexHuman}</div>
      </div>

      {/* Display */}
      <div style={styles.displayRow}>
        {prev4.map((x, i) => (
          <div key={i} style={styles.cell}>{x || ""}</div>
        ))}
        <div
            style={{
                ...styles.blankBox,
                ...(flash === "good" ? styles.blankGood : {}),
                ...(flash === "bad" ? styles.blankBad : {}),
            }}
            >
            {blankChar}
        </div>
      </div>

      {/* Timer */}
      <div style={styles.timer}>
        {config.showTimer ? formatTime(seconds) : ""}
      </div>

      {/* Counters */}
      <div style={styles.counters}>
        <div style={{ opacity: 0.8 }}>Correct: {state.correctInRun}</div>
        <div style={{ opacity: 0.8 }}>Misses: {state.totalMisses}</div>
      </div>

      <div style={styles.streak}>
        Streak: {state.currentStreak}  Best: {state.bestStreak}  All-time: {bestAllTime}
      </div>

      <div style={styles.revealText}>{state.revealText}</div>

      {/* Controls */}
      <div style={styles.controls}>
        <button
          style={{ ...styles.softBtn, opacity: config.hardMode ? 0.35 : 1 }}
          onClick={handleReveal}
          disabled={config.hardMode}
        >
          REVEAL
        </button>
        <button
          style={{ ...styles.softBtn, opacity: config.hardMode ? 0.35 : 1 }}
          onClick={handleAuto}
          disabled={config.hardMode}
        >
          AUTO
        </button>
      </div>

      {/* Keypad */}
      <div style={styles.keypad}>
        {["1","2","3","4","5","6","7","8","9","","0",""].map((n, i) =>
          n ? (
            <button key={i} style={styles.key} onClick={() => pressDigit(n)}>
              {n}
            </button>
          ) : (
            <div key={i} />
          )
        )}
      </div>
    </div>
  );
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const styles = {
  container: {
    minHeight: "100vh",
    background: "#000",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    padding: "16px",
    gap: "10px",
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 36,
  },
  back: {
    background: "rgba(255,255,255,0.10)",
    color: "#fff",
    border: "1px solid rgba(255,255,255,0.18)",
    borderRadius: 10,
    padding: "10px 14px",
  },
  displayRow: {
    display: "flex",
    justifyContent: "center",
    gap: 12,
    padding: 10,
  },
  cell: {
    width: 62,
    height: 62,
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 34,
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(255,255,255,0.06)",
  },
  blankBox: {
    width: 62,
    height: 62,
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 30,
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.22)",
    background: "rgba(255,255,255,0.10)",
  },
  blankGood: {
  border: "1px solid rgba(120,255,180,0.55)",
  background: "rgba(120,255,180,0.12)",
},
  blankBad: {
  border: "1px solid rgba(255,140,140,0.60)",
  background: "rgba(255,140,140,0.12)",
},

  timer: {
    minHeight: 18,
    textAlign: "center",
    opacity: 0.55,
    fontSize: 12,
  },
  counters: {
    display: "flex",
    justifyContent: "space-between",
  },
  streak: {
    textAlign: "center",
    opacity: 0.75,
    fontSize: 13,
  },
  revealText: {
    minHeight: 20,
    textAlign: "center",
    opacity: 0.75,
    fontSize: 12,
  },
  controls: {
    display: "flex",
    gap: 10,
  },
  softBtn: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    background: "rgba(255,255,255,0.10)",
    color: "#fff",
    border: "1px solid rgba(255,255,255,0.18)",
    fontWeight: 700,
  },
  keypad: {
    marginTop: "auto",
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: 12,
  },
  key: {
    padding: 18,
    fontSize: 24,
    fontWeight: 800,
    borderRadius: 16,
    background: "rgba(255,255,255,0.06)",
    color: "#fff",
    border: "1px solid rgba(255,255,255,0.18)",
  },
};

