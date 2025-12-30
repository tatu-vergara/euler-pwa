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
  // Estado para controlar qué stats mostrar
  const [showStats, setShowStats] = useState({
    streak: true,
    best: true,
    allTime: true,
  });
  // Estado para controlar visibilidad del menú
  const [showOptions, setShowOptions] = useState(false);
  const [lastPressTime, setLastPressTime] = useState(0);
  const DEBOUNCE_TIME = 100; // ms - más rápido que 150ms
  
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

  const now = Date.now();
  
  // Evitar múltiples presses rápidos (debounce de 100ms)
  if (now - lastPressTime < DEBOUNCE_TIME) {
    return; // Ignora este press, es muy rápido después del anterior
  }
  
  setLastPressTime(now);
  
  setState((s) => {
    const beforeIndex = s.index;
    const next = submitDigit(digits, s, d);

    const didAdvance = next.index !== beforeIndex;
    const isCorrect = didAdvance;
    
    // Feedback visual
    setLastPressedDigit(d);
    setLastPressWasCorrect(isCorrect);
    
    // Limpiar timeout anterior si existe
    if (keyFeedbackTimeoutRef.current) {
      clearTimeout(keyFeedbackTimeoutRef.current);
    }
    
    // Tiempos ajustados
    if (isCorrect) {
      // Acierto: MUY breve (80ms)
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 80);
    } else {
      // Error: breve (150ms)
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 150);
    }
    
    // Vibrar solo en errores
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        if (!isCorrect) {
          navigator.vibrate(40);
        }
      } catch (e) {
        console.log("Vibration not supported or blocked");
      }
    }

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

  function handleAuto() {
    if (config.hardMode) return;
    
    setState((s) => {
      // Obtener el estado después de autoFill
      const next = autoFill(digits, s);
      
      // Calcular cuántos dígitos se "saltaron" con autoFill
      const digitsSkipped = next.index - s.index;
      
      // Crear nuevo estado CORREGIDO:
      const correctedState = {
        ...next,
        // IMPORTANTE: NO incrementar correctInRun
        correctInRun: s.correctInRun, // Mantiene el valor anterior
        // Añadir miss por usar Auto
        totalMisses: (s.totalMisses || 0) + 1,
        // Resetear streak
        currentStreak: 0,
        // Si bestStreak se incrementó incorrectamente, corregirlo
        bestStreak: Math.max(s.bestStreak, s.currentStreak),
      };
      
      // Feedback visual de error
      setLastPressedDigit("auto");
      setLastPressWasCorrect(false);
      
      if (keyFeedbackTimeoutRef.current) {
        clearTimeout(keyFeedbackTimeoutRef.current);
      }
      
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 150);
      
      // Vibración
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(40);
        } catch (e) {
          console.log("Vibration not supported");
        }
      }
      
      setFlash("bad");
      if (flashRef.current) clearTimeout(flashRef.current);
      flashRef.current = setTimeout(() => setFlash("none"), 140);
      
      return correctedState;
    });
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

  const blankChar = "□";

  function OptionsMenu() {
    return (
      <div style={styles.optionsMenu}>
        <div style={styles.optionsTitle}>Display Options</div>
        
        <label style={styles.optionItem}>
          <input
            type="checkbox"
            checked={showStats.streak}
            onChange={(e) => setShowStats(s => ({...s, streak: e.target.checked}))}
            style={styles.checkbox}
          />
          <span>Show Current Streak</span>
        </label>
        
        <label style={styles.optionItem}>
          <input
            type="checkbox"
            checked={showStats.best}
            onChange={(e) => setShowStats(s => ({...s, best: e.target.checked}))}
            style={styles.checkbox}
          />
          <span>Show Best Streak</span>
        </label>
        
        <label style={styles.optionItem}>
          <input
            type="checkbox"
            checked={showStats.allTime}
            onChange={(e) => setShowStats(s => ({...s, allTime: e.target.checked}))}
            style={styles.checkbox}
          />
          <span>Show All-Time Best</span>
        </label>
        
        <div style={styles.menuDivider} />
        
        <button 
          style={styles.menuButton}
          onClick={() => {
            if (window.confirm("Reset all stats? This cannot be undone.")) {
              localStorage.removeItem("euler_best_streak");
              setBestAllTime(0);
              setState(makeInitialState(config));
              setSeconds(0);
              setShowOptions(false);
            }
          }}
        >
          🔄 Reset All Stats
        </button>
        
        <button 
          style={{...styles.menuButton, marginTop: 8}}
          onClick={() => setShowOptions(false)}
        >
          Close
        </button>
      </div>
    );
}

  return (
    <div style={styles.container}>
      <div style={styles.topBar}>
        <button style={styles.back} onClick={onBack}>Back</button>
        <div style={{ opacity: 0.85 }}>Decimal {currentIndexHuman}</div>
        <button 
          style={styles.optionsButton}
          onClick={() => setShowOptions(!showOptions)}
        >
          ⚙️
        </button>
    </div>
    {showOptions && <OptionsMenu />}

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

  {(showStats.streak || showStats.best || showStats.allTime) && (
    <div style={styles.streak}>
      {showStats.streak && `Streak: ${state.currentStreak}  `}
      {showStats.best && `Best: ${state.bestStreak}  `}
      {showStats.allTime && `All-time: ${bestAllTime}`}
    </div>
  )}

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
    gap: "6px",
    width: "100%",
    maxWidth: 520,
    margin: "0 auto",
    boxSizing: "border-box",
    position: "relative", // AÑADE ESTA LÍNEA (importante para el menú flotante)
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
    padding: "8px", // CAMBIADO de 10 a 8 (menos espacio arriba/abajo)
    minWidth: 0,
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
    marginTop: "10px", // CAMBIADO de "auto" a "10px" (empuja hacia arriba)
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "10px", // CAMBIADO de 12 a 10 (teclas más juntas)
  },

  key: {
    padding: "16px", // CAMBIADO de 18 a 16 (teclas más pequeñas)
    fontSize: 22, // CAMBIADO de 24 a 22 (números más pequeños)
    fontWeight: 800,
    borderRadius: 16,
    background: "rgba(255,255,255,0.06)",
    color: "#fff",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "rgba(255,255,255,0.18)",
    transition: "background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease",
    WebkitTapHighlightColor: "transparent",
    outline: "none",
    userSelect: "none",
    WebkitTouchCallout: "none",
    WebkitUserSelect: "none",
    msTouchAction: "manipulation",
    touchAction: "manipulation",
  },
  keyGood: {
    background: "rgba(255, 255, 255, 0.15)", // MUY sutil para aciertos
    borderColor: "rgba(255, 255, 255, 0.5)",
    boxShadow: "0 0 8px rgba(255, 255, 255, 0.3)",
},

  keyBad: {
    background: "rgba(255, 80, 80, 0.5)",  // MÁS FUERTE para errores
    borderColor: "rgba(255, 80, 80, 1)",
    boxShadow: "0 0 20px rgba(255, 80, 80, 0.7)", // Más brillante
  },

  // Agrega estos estilos:
optionsButton: {
  background: "rgba(255,255,255,0.10)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: 10,
  padding: "10px 14px",
  fontSize: 18,
  cursor: "pointer",
},

optionsMenu: {
  position: "absolute",
  top: 60,
  right: 16,
  background: "rgba(0, 0, 0, 0.95)",
  border: "1px solid rgba(255,255,255,0.25)",
  borderRadius: 12,
  padding: 16,
  zIndex: 1000,
  minWidth: 220,
  backdropFilter: "blur(10px)",
},

optionsTitle: {
  fontSize: 14,
  fontWeight: 700,
  marginBottom: 12,
  opacity: 0.9,
  borderBottom: "1px solid rgba(255,255,255,0.1)",
  paddingBottom: 8,
},

optionItem: {
  display: "flex",
  alignItems: "center",
  gap: 10,
  marginBottom: 10,
  fontSize: 14,
  cursor: "pointer",
},

checkbox: {
  width: 16,
  height: 16,
  cursor: "pointer",
},

menuDivider: {
  height: 1,
  background: "rgba(255,255,255,0.1)",
  margin: "12px 0",
},

menuButton: {
  width: "100%",
  padding: "10px 14px",
  background: "rgba(255,255,255,0.10)",
  color: "#fff",
  border: "1px solid rgba(255,140,140,0.3)",
  borderRadius: 8,
  cursor: "pointer",
  fontSize: 14,
  textAlign: "center",
},

};