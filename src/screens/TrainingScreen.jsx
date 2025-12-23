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

  const currentIndexHuman = state.index + 1; // 1-based "decimal number"
  // Referencia al contenedor scrolleable
  const stripRef = useRef(null);
  const userScrollingRef = useRef(false);

  // --- Drag scroll (desktop) ---
// --- Drag scroll (desktop) con Pointer Events ---
const dragRef = useRef({ active: false, startX: 0, startScrollLeft: 0 });

const onStripPointerDown = (e) => {
  const el = stripRef.current;
  if (!el) return;

  dragRef.current.active = true;
  dragRef.current.startX = e.clientX;
  dragRef.current.startScrollLeft = el.scrollLeft;

  // captura el puntero para seguir recibiendo move aunque salgas del div
  el.setPointerCapture?.(e.pointerId);
};

const onStripPointerMove = (e) => {
  const el = stripRef.current;
  if (!el || !dragRef.current.active) return;

  const dx = e.clientX - dragRef.current.startX;
  el.scrollLeft = dragRef.current.startScrollLeft - dx;
};

const onStripPointerUp = (e) => {
  dragRef.current.active = false;
  const el = stripRef.current;
  el?.releasePointerCapture?.(e.pointerId);
};


  // Calcula los dígitos anteriores (máx 100)
  const stripDigits = useMemo(() => {
    if (!digits) return [];

    const isHard = !!config.hardMode;
    const minStart = isHard ? (state.startIndex ?? 0) : 0;

    const start = Math.max(minStart, state.index - 100);
    const end = state.index; // no incluye el actual

    // ✅ orden normal (antiguo → nuevo)
    return digits.slice(start, end).split("");
  }, [digits, state.index, state.startIndex, config.hardMode]);


  // Auto-scroll al final cuando avanzas
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;

    // si el usuario está explorando hacia atrás, no forzar scroll
    if (userScrollingRef.current) return;

    el.scrollLeft = el.scrollWidth;
  }, [stripDigits.length]);

  useEffect(() => {
  // cuando el juego avanza (nuevo dígito), volvemos a modo auto
  userScrollingRef.current = false;
}, [state.index]);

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
        <div style={{ opacity: 0.85 }}>Decimal {currentIndexHuman}</div>
      </div>

  {/* Display (scrollable strip up to 100 previous) */}
  <div style={styles.displayStripWrap}>
    <div
      ref={stripRef}
      style={styles.displayStrip}
      className="hide-scrollbar"
      onPointerDown={(e) => {
        userScrollingRef.current = true;
        onStripPointerDown(e);
      }}
      onPointerMove={onStripPointerMove}
      onPointerUp={onStripPointerUp}
      onPointerCancel={onStripPointerUp}
    >
      {stripDigits.map((x, i) => (
        <div key={i} style={styles.stripCell}>{x}</div>
      ))}
    </div>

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
      {!config.hardMode && (
        <div style={styles.controls}>
          <button style={styles.softBtn} onClick={handleReveal}>
            REVEAL
          </button>
          <button style={styles.softBtn} onClick={handleAuto}>
            AUTO
          </button>
        </div>
      )}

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
  minHeight: "100dvh",  // mejor que 100vh en móvil
  background: "#000",
  color: "#fff",
  display: "flex",
  flexDirection: "column",
  padding: "16px",
  gap: "10px",

  width: "100%",
  maxWidth: 520,
  margin: "0 auto",
  boxSizing: "border-box",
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
    flexShrink: 0, // ✅ CLAVE: obliga overflow y permite scroll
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
  displayStripWrap: {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: 10,
  minWidth: 0,
},

displayStrip: {
  flex: 1,
  display: "flex",
  gap: 10,
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
  minWidth: 0,
  justifyContent: "flex-end",
  touchAction: "pan-x",
  cursor: "grab",
  userSelect: "none",
  scrollbarWidth: "none",
  msOverflowStyle: "none",
},


stripCell: {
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
  flexShrink: 0,       // 🔥 sin esto no hay overflow => no hay scroll
},


};


