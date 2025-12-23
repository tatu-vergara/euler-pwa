import { useEffect, useMemo, useRef, useState } from "react";
import {
  autoFill,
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
  const [flash, setFlash] = useState("none");
  const flashRef = useRef(null);
  const [bestAllTime, setBestAllTime] = useState(0);
  
  // Nuevos estados para feedback del teclado
  const [lastPressedDigit, setLastPressedDigit] = useState(null);
  const [lastPressWasCorrect, setLastPressWasCorrect] = useState(null);
  const keyFeedbackTimeoutRef = useRef(null);

  // timer
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef(null);

  // Referencia al contenedor scrolleable
  const stripRef = useRef(null);
  const userScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef(null);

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

  const currentIndexHuman = state.index + 1;

  // --- Drag scroll (desktop) ---
  const dragRef = useRef({ active: false, startX: 0, startScrollLeft: 0 });

  const onStripPointerDown = (e) => {
    const el = stripRef.current;
    if (!el) return;

    dragRef.current.active = true;
    dragRef.current.startX = e.clientX;
    dragRef.current.startScrollLeft = el.scrollLeft;

    // Marcar que el usuario está controlando el scroll
    userScrollingRef.current = true;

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

    // Después de soltar, esperar un momento antes de permitir auto-scroll
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      userScrollingRef.current = false;
    }, 1500);
  };

  // Manejar scroll táctil y con rueda de mouse
  const handleStripScroll = () => {
    const el = stripRef.current;
    if (!el) return;

    // Si el usuario está cerca del extremo izquierdo (0), significa que está viendo los más antiguos
    // Si está lejos del final derecho, está explorando hacia atrás
    const isNearRightEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 10;

    if (!isNearRightEnd) {
      // El usuario está explorando hacia atrás (hacia la izquierda)
      userScrollingRef.current = true;

      // Resetear cualquier timeout existente
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      // Esperar 1.5 segundos de inactividad antes de permitir auto-scroll
      scrollTimeoutRef.current = setTimeout(() => {
        userScrollingRef.current = false;
      }, 1500);
    } else {
      // Está en el final derecho, puede volver a modo auto-scroll
      userScrollingRef.current = false;
    }
  };

  // Calcula los dígitos anteriores (máx 100) - orden correcto: más antiguo a la izquierda, más reciente a la derecha
  const stripDigits = useMemo(() => {
    if (!digits) return [];

    const isHard = !!config.hardMode;
    const minStart = isHard ? (state.startIndex ?? 0) : 0;

    const start = Math.max(minStart, state.index - 100);
    const end = state.index; // no incluye el actual

    // ✅ orden normal (antiguo → nuevo)
    return digits.slice(start, end).split("");
  }, [digits, state.index, state.startIndex, config.hardMode]);

  // Auto-scroll al final (derecha) cuando avanzas, SOLO si el usuario no está explorando
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;

    // Si el usuario está explorando hacia atrás, no forzar scroll
    if (userScrollingRef.current) return;

    // Scroll al extremo derecho (el más reciente)
    requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
    });
  }, [stripDigits.length]);

  // Resetear userScrolling cuando se presiona un dígito (avanza el juego)
  useEffect(() => {
    userScrollingRef.current = false;
  }, [state.index]);

const pressDigit = (d) => {
  if (!digits) return;

  setState((s) => {
    const beforeIndex = s.index;
    const next = submitDigit(digits, s, d);

    const didAdvance = next.index !== beforeIndex;
    const isCorrect = didAdvance;
    
    // Guardar qué dígito se presionó y si fue correcto
    setLastPressedDigit(d);
    setLastPressWasCorrect(isCorrect);
    
    // Vibrar - versión mejorada
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      // Para móviles: intenta vibrar
      try {
        if (isCorrect) {
          navigator.vibrate(70); // un poco más largo
        } else {
          navigator.vibrate([40, 30, 40]); // patrón más marcado
        }
      } catch (e) {
        console.log("Vibration not supported or blocked");
      }
    }
    
    // Limpiar timeout anterior si existe
    if (keyFeedbackTimeoutRef.current) {
      clearTimeout(keyFeedbackTimeoutRef.current);
    }
    
    // Resetear después de 400ms (un poco más para mejor visibilidad)
    keyFeedbackTimeoutRef.current = setTimeout(() => {
      setLastPressedDigit(null);
      setLastPressWasCorrect(null);
    }, 400);

    setFlash(isCorrect ? "good" : "bad");

    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setFlash("none"), 140);

    return next;
  });
};


  const handleReveal = () => {
    if (config.hardMode) return;
    setState((s) => revealExpected(digits, s));
  };

  const handleAuto = () => {
    if (config.hardMode) return;
    setState((s) => autoFill(digits, s));
  };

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

  const blankChar = "□";

  return (
    <div style={styles.container}>
      <div style={styles.topBar}>
        <button style={styles.back} onClick={onBack}>Back</button>
        <div style={{ opacity: 0.85 }}>Decimal {currentIndexHuman}</div>
      </div>

      {/* Display: dígitos a la izquierda, blankBox a la derecha */}
      <div style={styles.displayStripWrap}>
              <div 
        ref={stripRef}
        style={styles.displayStrip}
        className="hide-scrollbar"
        onPointerDown={onStripPointerDown}
        onPointerMove={onStripPointerMove}
        onPointerUp={onStripPointerUp}
        onPointerLeave={onStripPointerUp}
        onScroll={handleStripScroll}
        onWheel={handleStripScroll}
      >
        {/* PRIMERO el blankBox */}
        <div
          style={{
            ...styles.blankBox,
            ...(flash === "good" ? styles.blankGood : {}),
            ...(flash === "bad" ? styles.blankBad : {}),
          }}
        >
          {blankChar}
        </div>
        
        {/* LUEGO los dígitos en ORDEN INVERSO */}
        {[...stripDigits].reverse().map((x, i) => (
          <div key={i} style={styles.stripCell}>{x}</div>
        ))}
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
            <button 
              key={i} 
              style={{
                ...styles.key, // PRIMERO el estilo base
                // LUEGO los estilos condicionales (sobrescriben solo lo necesario)
                ...(lastPressedDigit === n ? (
                  lastPressWasCorrect 
                    ? styles.keyGood // Verde para acierto
                    : styles.keyBad  // Rojo para error
                ) : {})
              }} 
              onClick={() => pressDigit(n)}
            >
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
    minHeight: "100dvh",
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
displayStripWrap: {
  display: "flex",
  alignItems: "center",
  padding: 10,
  minWidth: 0,
  // QUITA gap: 12 si está
},
displayStrip: {
  display: "flex",
  gap: 10,
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
  cursor: "grab",
  userSelect: "none",
  scrollbarWidth: "none",
  msOverflowStyle: "none",
  "&::-webkit-scrollbar": {
    display: "none",
  },
  // QUITA justifyContent: "flex-end"
  // AGREGA esto:
  flexDirection: "row-reverse", // ← ESTA ES LA CLAVE
  width: "100%",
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
    flexShrink: 0,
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
    flexShrink: 0, // Importante: mantiene el tamaño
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
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "rgba(255,255,255,0.18)",
    transition: "background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease",
    // Agrega estas líneas para eliminar el highlight en móvil:
    WebkitTapHighlightColor: "transparent",
    outline: "none",
    userSelect: "none",
    // Para Safari en iOS:
    WebkitTouchCallout: "none",
    WebkitUserSelect: "none",
    // Para evitar el blue tap en algunos navegadores:
    msTouchAction: "manipulation",
    touchAction: "manipulation",
  },
  keyGood: {
    background: "rgba(120, 255, 180, 0.4)", // Aumentado de 0.25 a 0.4
    borderColor: "rgba(120, 255, 180, 1)",   // Aumentado de 0.8 a 1 (más opaco)
    boxShadow: "0 0 15px rgba(120, 255, 180, 0.5)", // Más brillo
  },

  keyBad: {
    background: "rgba(255, 100, 100, 0.4)",  // Cambiado a rojo más vivo
    borderColor: "rgba(255, 100, 100, 1)",    // Más opaco
    boxShadow: "0 0 15px rgba(255, 100, 100, 0.5)", // Más brillo
  },
};