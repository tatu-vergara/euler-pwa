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
  const [revealPunishment, setRevealPunishment] = useState(0);
  const punishmentCounterRef = useRef(0);
  const currentCentury = useMemo(() => {
  // Calcula en qué centena estamos (1-100, 101-200, etc.)
    const centuryNumber = Math.floor(state.index / 100) + 1;
    const startDigit = (centuryNumber - 1) * 100 + 1;
    const endDigit = centuryNumber * 100;
    return { centuryNumber, startDigit, endDigit };
  }, [state.index]);
  // Estado para controlar qué stats mostrar
  const [showStats, setShowStats] = useState({
    streak: true,
    best: true,
    allTime: true,
  });
  // Estado para controlar visibilidad del menú
  const [showOptions, setShowOptions] = useState(false);
  const [lastPressTime, setLastPressTime] = useState(0);
  const DEBOUNCE_TIME = 50; // ms - más rápido que 150ms
  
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
        
        // Resetear también el castigo
        setRevealPunishment(0);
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

  const accuracyRatio = useMemo(() => {
    const totalAttempts = state.correctInRun + state.totalMisses;
    if (totalAttempts === 0) return 100;
    return Math.round((state.correctInRun / totalAttempts) * 100);
  }, [state.correctInRun, state.totalMisses]);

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

  useEffect(() => {
  if (revealPunishment === 0 && state.revealText.includes("Next 3 digits")) {
    // Limpiar el texto de reveal después del castigo
    setState(s => ({ ...s, revealText: "" }));
  }
}, [revealPunishment, state.revealText]);

const pressDigit = (d) => {
  if (!digits) return;

  const now = Date.now();
  if (now - lastPressTime < DEBOUNCE_TIME) return;
  setLastPressTime(now);
  
  setState((s) => {
    const beforeIndex = s.index;
    const next = submitDigit(digits, s, d);

    const didAdvance = next.index !== beforeIndex;
    const isCorrect = didAdvance;
    
    // Verificar castigo
    const isUnderPunishment = revealPunishment > 0;
    
    // Feedback visual (siempre mostrar)
    setLastPressedDigit(d);
    setLastPressWasCorrect(isCorrect);
    
    if (keyFeedbackTimeoutRef.current) {
      clearTimeout(keyFeedbackTimeoutRef.current);
    }
    
    if (isCorrect) {
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 40);
    } else {
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 80);
    }
    
    // Vibrar solo en errores REALES (no errores durante castigo)
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        if (!isCorrect && !isUnderPunishment) {
          navigator.vibrate(30);
        }
      } catch (e) {
        console.log("Vibration not supported or blocked");
      }
    }

    setFlash(isCorrect ? "good" : "bad");

    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setFlash("none"), 140);
    
    // Lógica de castigo SIMPLE
    if (isUnderPunishment) {
      // Reducir castigo
      const newPunishment = revealPunishment - 1;
      setRevealPunishment(newPunishment);
      
      if (isCorrect) {
        // Durante castigo: NO incrementar correctInRun
        return {
          ...next,
          correctInRun: s.correctInRun,
        };
      }
      // Si es error durante castigo, dejar pasar normalmente (ya contó como miss)
    }
    
    return next;
  });
};


const handleReveal = () => {
  if (config.hardMode) return;
  
  const now = Date.now();
  if (now - lastPressTime < DEBOUNCE_TIME) return;
  setLastPressTime(now);
  
  setState((s) => {
    // Obtener los próximos 3 dígitos
    const nextThreeDigits = digits.slice(s.index, s.index + 3);
    
    // Crear texto que muestre los 3 dígitos
    const revealText = `Next 3 digits: ${nextThreeDigits.split('').join(' ')}`;
    
    // Activar castigo SOLO si no hay castigo activo
    if (revealPunishment === 0) {
      setRevealPunishment(3);
    }
    
    const correctedState = {
      ...s, // Índice NO avanza
      revealText: revealText,
      // Solo sumar 3 misses si es la primera vez
      totalMisses: revealPunishment === 0 ? (s.totalMisses || 0) + 3 : s.totalMisses,
      currentStreak: 0,
    };
    
    // Feedback visual
    setLastPressedDigit("reveal");
    setLastPressWasCorrect(false);
    
    if (keyFeedbackTimeoutRef.current) {
      clearTimeout(keyFeedbackTimeoutRef.current);
    }
    
    keyFeedbackTimeoutRef.current = setTimeout(() => {
      setLastPressedDigit(null);
      setLastPressWasCorrect(null);
    }, 80);
    
    // Vibración
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([30, 20, 30]);
      } catch (e) {
        console.log("Vibration not supported");
      }
    }
    
    setFlash("bad");
    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setFlash("none"), 140);
    
    return correctedState;
  });
};

function handleAuto() {
  if (config.hardMode) return;
  
  const now = Date.now();
  if (now - lastPressTime < DEBOUNCE_TIME) return;
  setLastPressTime(now);

  setState((s) => {
    const next = autoFill(digits, s);
    
    // Solo sumar 1 miss por usar Auto (no por dígitos saltados)
    const correctedState = {
      ...next,
      correctInRun: s.correctInRun,
      totalMisses: (s.totalMisses || 0) + 1,
      currentStreak: 0,
      bestStreak: Math.max(s.bestStreak, s.currentStreak),
    };
    
    // Feedback visual
    setLastPressedDigit("auto");
    setLastPressWasCorrect(false);
    
    if (keyFeedbackTimeoutRef.current) {
      clearTimeout(keyFeedbackTimeoutRef.current);
    }
    
    keyFeedbackTimeoutRef.current = setTimeout(() => {
      setLastPressedDigit(null);
      setLastPressWasCorrect(null);
    }, 80);
    
    // Vibración
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(30);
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
        <div style={styles.optionsTitle}>Display & Reset Options</div>
        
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
            if (window.confirm("Reset all stats? Current progress will be kept.")) {
              // 1. Resetear best streak en localStorage
              localStorage.removeItem("euler_best_streak");
              setBestAllTime(0);
              
              // 2. Resetear SOLO estadísticas, manteniendo posición actual
              setState(s => ({
                ...s, // Mantiene: index, startIndex, digits, revealText, etc.
                // Solo resetea estas estadísticas:
                correctInRun: 0,
                totalMisses: 0,
                currentStreak: 0,
                bestStreak: 0,
                revealText: "", // Opcional: limpiar reveal
              }));
              
              // 3. Resetear timer si está activo
              setSeconds(0);
              
              // 4. Resetear castigo si existe
              setRevealPunishment(0);
              
              // 5. Cerrar menú
              setShowOptions(false);
            }
          }}
        >
          🔄 Reset Stats Only
        </button>
        
        <button 
          style={{...styles.menuButton, background: "rgba(255,50,50,0.3)", marginTop: 8}}
          onClick={() => {
            if (window.confirm("FULL RESET: Restart from beginning? This cannot be undone.")) {
              // Reset completo (vuelve al startDigit)
              localStorage.removeItem("euler_best_streak");
              setBestAllTime(0);
              setState(makeInitialState(config)); // ← Este SÍ vuelve al inicio
              setSeconds(0);
              setRevealPunishment(0);
              setShowOptions(false);
            }
          }}
        >
          ⚠️ Full Restart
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

      {/* Contenedor scrolleable (LO QUE YA TENÍAS) */}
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
        <div style={{ 
          opacity: 0.9, 
          fontWeight: 700,
          color: accuracyRatio >= 90 ? "#88ff88" : 
                accuracyRatio >= 70 ? "#ffff88" : 
                "#ff8888"
        }}>
          {accuracyRatio}%
        </div>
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
  gap: 6,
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
    width: 36, // Más pequeño para 10 visibles
    height: 36,
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20, // Más pequeño
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(255,255,255,0.06)",
    flexShrink: 0,
},

  blankBox: {
    width: 36, // Más pequeño
    height: 36,
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 18, // Más pequeño
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.22)",
    background: "rgba(255,255,255,0.10)",
    flexShrink: 0,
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
    marginTop: "10px",
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "12px", // Aumentado de 10px a 12px (20% más)
  },

  key: {
    padding: "20px", // Aumentado de 16px a 20px (25% más)
    fontSize: 26, // Aumentado de 22 a 26 (18% más)
    fontWeight: 800,
    borderRadius: 18, // Un poco más redondeado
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

  centuryIndicator: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 70,
    padding: "8px 12px",
    background: "rgba(255,255,255,0.05)",
    borderRadius: 10,
    border: "1px solid rgba(255,255,255,0.12)",
    marginRight: 12,
    flexShrink: 0,
  },

  centuryLabel: {
    fontSize: 14,
    fontWeight: 700,
    opacity: 0.9,
  },

  centurySubtitle: {
    fontSize: 10,
    opacity: 0.6,
    marginTop: 2,
},


};