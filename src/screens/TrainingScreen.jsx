import { useEffect, useMemo, useRef, useState } from "react";
import { loadConstantDigits, makeInitialState, submitDigit, autoFill } from "../engine/eulerEngine";
export default function TrainingScreen({ config, onBack }) {
  const [digits, setDigits] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [state, setState] = useState(() => ({
    ...makeInitialState(config),
    revealCount: 0,
  }));

  // --- refs para snapshots estables ---
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [flash, setFlash] = useState("none");
  const flashRef = useRef(null);

  const [bestAllTime, setBestAllTime] = useState(0);

  // punishment state + ref (para no depender del render)
  const [revealPunishment, setRevealPunishment] = useState(0);
  const revealPunishmentRef = useRef(0);
  useEffect(() => {
    revealPunishmentRef.current = revealPunishment;
  }, [revealPunishment]);

  //
  const punishmentCounterRef = useRef(0);

  const currentCentury = useMemo(() => {
    const centuryNumber = Math.floor(state.index / 100) + 1;
    const startDigit = (centuryNumber - 1) * 100 + 1;
    const endDigit = centuryNumber * 100;
    return { centuryNumber, startDigit, endDigit };
  }, [state.index]);

  const [showStats, setShowStats] = useState({
    streak: false,
    best: false,
    allTime: false,
  });

  const [showOptions, setShowOptions] = useState(false);

  // debounce estable (sin depender del re-render)
  const lastPressTimeRef = useRef(0);
  const DEBOUNCE_TIME = 80;

  const [lastPressedDigit, setLastPressedDigit] = useState(null);
  const [lastPressWasCorrect, setLastPressWasCorrect] = useState(null);
  const keyFeedbackTimeoutRef = useRef(null);

  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef(null);

  const stripRef = useRef(null);
  const userScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef(null);

  // guard anti-doble conteo (reveal/auto)
  const lastActionRef = useRef({ key: "", t: 0 });
  const ACTION_GUARD_MS = 350;

  const keypadWrapRef = useRef(null);

  const keypadDragRef = useRef({
    active: false,
    startY: 0,
    startOffset: 0,
  });

  const [keypadYOffset, setKeypadYOffset] = useState(0);
  const [keypadHeight, setKeypadHeight] = useState(0);

  const [sessionStartTime] = useState(Date.now());

  const [sessionStats, setSessionStats] = useState({
    missesByHundreds: {},
    missesByThousands: {},
    revealsByHundreds: {},
    revealsByThousands: {},
    correctByHundreds: {},
    correctByThousands: {},
    timeByHundreds: {},
    timeByThousands: {},
    currentHundredStartTime: Date.now(),
    currentThousandStartTime: Date.now(),
    // ── NUEVO: historial de reveals ──
    revealHistory: [],
    // cada entrada: { centuryNumber, centuryStart, centuryEnd, positions: [n, n, n], digits: "X·X·X", index: n }
  });

  const [showSessionStats, setShowSessionStats] = useState(false);

  const SESSION_STORAGE_KEY = "euler_training_session";
  // --- autosave refs (snapshot más reciente) ---
  const autosaveRef = useRef({
    state: null,
    seconds: 0,
    sessionStats: null,
    config: null,
  });

  useEffect(() => {
    autosaveRef.current = { state, seconds, sessionStats, config };
  }, [state, seconds, sessionStats, config]);

  const [showCounters, setShowCounters] = useState(true);

  const [pressedKey, setPressedKey] = useState(null);
  const pressedKeyTimeoutRef = useRef(null);

  // 1) Load digits + restore session / init
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");

    loadConstantDigits(config.constant)
      .then((d) => {
        if (!alive) return;
        setDigits(d);

        try {
          const saved = localStorage.getItem(SESSION_STORAGE_KEY);
          if (saved) {
            const sessionData = JSON.parse(saved);
            if (
              sessionData?.config?.startDigit === config.startDigit &&
              sessionData?.config?.constant === config.constant
            ) {
              setState(sessionData.state);
              setSeconds(sessionData.seconds || 0);
              setSessionStats(
                sessionData.sessionStats || {
                  missesByHundreds: {},
                  missesByThousands: {},
                  revealsByHundreds: {},
                  revealsByThousands: {},
                  correctByHundreds: {},
                  correctByThousands: {},
                  timeByHundreds: {},
                  timeByThousands: {},
                  currentHundredStartTime: Date.now(),
                  currentThousandStartTime: Date.now(),
                  revealHistory: [],
                }
              );
              setLoading(false);
              return;
            }
          }
        } catch (e) {
          console.warn("Could not load saved session");
        }

        setState(makeInitialState(config));
        const savedBest = Number(localStorage.getItem("euler_best_streak") || 0);
        setBestAllTime(savedBest);
        setSeconds(0);
        setRevealPunishment(0);
        revealPunishmentRef.current = 0;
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
  }, [config.startDigit, config.constant]);

  // 2) Persist all-time best
  useEffect(() => {
    if (state.bestStreak > bestAllTime) {
      setBestAllTime(state.bestStreak);
      localStorage.setItem("euler_best_streak", String(state.bestStreak));
    }
  }, [state.bestStreak, bestAllTime]);

  // Timer start/stop según config.showTimer y modales
  useEffect(() => {
    if (!config.showTimer || showSessionStats || showOptions) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (timerRef.current) return;

    timerRef.current = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [config.showTimer, showSessionStats, showOptions]);

  const currentIndexHuman = state.index + 1;

  // --- Drag scroll (desktop) ---
  const dragRef = useRef({ active: false, startX: 0, startScrollLeft: 0 });

  const onStripPointerDown = (e) => {
    const el = stripRef.current;
    if (!el) return;

    dragRef.current.active = true;
    dragRef.current.startX = e.clientX;
    dragRef.current.startScrollLeft = el.scrollLeft;

    userScrollingRef.current = true;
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

    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      userScrollingRef.current = false;
    }, 1500);
  };

  const handleStripScroll = () => {
    const el = stripRef.current;
    if (!el) return;

    const isNearRightEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 10;

    if (!isNearRightEnd) {
      userScrollingRef.current = true;
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = setTimeout(() => {
        userScrollingRef.current = false;
      }, 1500);
    } else {
      userScrollingRef.current = false;
    }
  };

  // strip digits (máx 20)
  const stripDigits = useMemo(() => {
    if (!digits) return [];

    const isHard = !!config.hardMode;
    const minStart = isHard ? (state.startIndex ?? 0) : 0;

    const start = Math.max(minStart, state.index - 20);
    const end = state.index;

    return digits.slice(start, end).split("");
  }, [digits, state.index, state.startIndex, config.hardMode]);

  const accuracyRatio = useMemo(() => {
    const totalAttempts = state.correctInRun + state.totalMisses;
    if (totalAttempts === 0) return 100;
    return Math.round((state.correctInRun / totalAttempts) * 100);
  }, [state.correctInRun, state.totalMisses]);

  // auto-scroll al final cuando avanzas
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    if (userScrollingRef.current) return;

    requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
    });
  }, [stripDigits.length]);

  // reset userScrolling al avanzar
  useEffect(() => {
    userScrollingRef.current = false;
  }, [state.index]);

  // limpiar texto reveal al terminar punishment
  useEffect(() => {
    if (revealPunishment === 0 && state.revealText?.includes("Next 3 digits")) {
      setState((s) => ({ ...s, revealText: "" }));
    }
  }, [revealPunishment, state.revealText]);

  useEffect(() => {
    const el = keypadWrapRef.current;
    if (!el) return;

    const measure = () => setKeypadHeight(el.getBoundingClientRect().height);
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);

    return () => ro.disconnect();
  }, []);

  // autosave sesión (rápido + seguro, sin recrear interval en cada render)
  useEffect(() => {
    if (loading || err || !digits) return;

    let debounceId = null;
    let lastSavedStr = "";
    let saving = false;

    const saveNow = () => {
      if (saving) return;
      saving = true;

      try {
        const snap = autosaveRef.current;

        const sessionData = {
          state: snap.state,
          seconds: snap.seconds,
          sessionStats: snap.sessionStats,
          timestamp: Date.now(),
          config: snap.config,
        };

        const str = JSON.stringify(sessionData);

        if (str !== lastSavedStr) {
          localStorage.setItem(SESSION_STORAGE_KEY, str);
          lastSavedStr = str;
        }
      } catch (e) {
        console.warn("Could not save session");
      } finally {
        saving = false;
      }
    };

    const scheduleFastSave = () => {
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(saveNow, 350);
    };

    const intervalId = setInterval(saveNow, 5000);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    const onPageHide = () => saveNow();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      if (debounceId) clearTimeout(debounceId);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [loading, err, digits]);

  // dispara autosave rápido ante cambios relevantes
  useEffect(() => {
    if (loading || err || !digits) return;

    const id = setTimeout(() => {
      try {
        const snap = autosaveRef.current;
        const sessionData = {
          state: snap.state,
          seconds: snap.seconds,
          sessionStats: snap.sessionStats,
          timestamp: Date.now(),
          config: snap.config,
        };
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionData));
      } catch (e) {
        console.warn("Could not save session");
      }
    }, 350);

    return () => clearTimeout(id);
  }, [state, seconds, sessionStats, config, loading, err, digits]);

  // --- helpers punishment (con ref) ---
  const setPunishment = (val) => {
    revealPunishmentRef.current = val;
    setRevealPunishment(val);
  };

  const decPunishment = () => {
    const next = Math.max(0, (revealPunishmentRef.current || 0) - 1);
    revealPunishmentRef.current = next;
    setRevealPunishment(next);
    return next;
  };

  // --- updateSessionStats (sin mutar prev; consistente) ---
  const updateSessionStats = (currentIndex, { miss = 0, reveal = 0, correct = 0 } = {}) => {
    const currentHundred = Math.floor(currentIndex / 100) * 100;
    const currentThousand = Math.floor(currentIndex / 1000) * 1000;
    const now = Date.now();

    setSessionStats((prev) => {
      const currentHundredPrev = Math.floor((currentIndex - 1) / 100) * 100;
      const currentThousandPrev = Math.floor((currentIndex - 1) / 1000) * 1000;

      const next = {
        ...prev,
        missesByHundreds: { ...prev.missesByHundreds },
        missesByThousands: { ...prev.missesByThousands },
        revealsByHundreds: { ...prev.revealsByHundreds },
        revealsByThousands: { ...prev.revealsByThousands },
        correctByHundreds: { ...(prev.correctByHundreds || {}) },
        correctByThousands: { ...(prev.correctByThousands || {}) },
        timeByHundreds: { ...prev.timeByHundreds },
        timeByThousands: { ...prev.timeByThousands },
      };

      if (reveal) {
        next.revealsByHundreds[currentHundred] = (next.revealsByHundreds[currentHundred] || 0) + reveal;
        next.revealsByThousands[currentThousand] = (next.revealsByThousands[currentThousand] || 0) + reveal;
      }

      if (miss) {
        next.missesByHundreds[currentHundred] = (next.missesByHundreds[currentHundred] || 0) + miss;
        next.missesByThousands[currentThousand] = (next.missesByThousands[currentThousand] || 0) + miss;
      }

      if (correct) {
        next.correctByHundreds[currentHundred] = (next.correctByHundreds[currentHundred] || 0) + correct;
        next.correctByThousands[currentThousand] = (next.correctByThousands[currentThousand] || 0) + correct;
      }

      if (currentHundred !== currentHundredPrev) {
        const timeSpent = Math.floor((now - prev.currentHundredStartTime) / 1000);
        next.timeByHundreds[currentHundredPrev] = timeSpent;
        next.currentHundredStartTime = now;
      }
      if (currentThousand !== currentThousandPrev) {
        const timeSpent = Math.floor((now - prev.currentThousandStartTime) / 1000);
        next.timeByThousands[currentThousandPrev] = timeSpent;
        next.currentThousandStartTime = now;
      }

      return next;
    });
  };

  const pressDigit = (d) => {
    if (!digits) return;

    const now = Date.now();
    if (now - lastPressTimeRef.current < DEBOUNCE_TIME) return;
    lastPressTimeRef.current = now;

    const s = stateRef.current;
    const beforeIndex = s.index;

    const next = submitDigit(digits, s, d);
    const didAdvance = next.index !== beforeIndex;
    const isCorrect = didAdvance;

    const isUnderPunishment = revealPunishmentRef.current > 0;

    if (isCorrect) {
      if (!isUnderPunishment) {
        updateSessionStats(beforeIndex, { correct: 1 });
      }
    } else {
      updateSessionStats(beforeIndex, { miss: 1 });
    }

    setLastPressedDigit(d);
    setLastPressWasCorrect(isCorrect);

    if (keyFeedbackTimeoutRef.current) clearTimeout(keyFeedbackTimeoutRef.current);
    keyFeedbackTimeoutRef.current = setTimeout(() => {
      setLastPressedDigit(null);
      setLastPressWasCorrect(null);
    }, isCorrect ? 80 : 80);

    setFlash(isCorrect ? "good" : "bad");
    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setFlash("none"), isCorrect ? 45 : 75);

    if (isUnderPunishment) {
      const remaining = decPunishment();

      if (isCorrect) {
        setState({
          ...next,
          correctInRun: s.correctInRun,
        });
        return;
      }
    }

    setState(next);
  };

  // reveal (mantiene engranaje/flow original)
  const handleReveal = () => {
    if (config.hardMode || revealPunishmentRef.current > 0) return;

    const now = Date.now();
    if (now - lastPressTimeRef.current < DEBOUNCE_TIME) return;
    lastPressTimeRef.current = now;

    const s = stateRef.current;

    const actionKey = `reveal:${s.index}`;
    if (lastActionRef.current.key === actionKey && now - lastActionRef.current.t < ACTION_GUARD_MS) {
      return;
    }
    lastActionRef.current = { key: actionKey, t: now };

    updateSessionStats(stateRef.current.index, { reveal: 1, miss: 3 });

    setPunishment(3);

    // ── guardar entrada en revealHistory (fuera del setState para evitar doble ejecución) ──
    const currentIndex = stateRef.current.index;
    const centuryStart = Math.floor(currentIndex / 100) * 100 + 1;
    const centuryEnd = Math.floor(currentIndex / 100) * 100 + 100;
    const beforeDigits = digits.slice(Math.max(0, currentIndex - 3), currentIndex).split("").join(" · ");
    const revealedDigits = digits.slice(currentIndex, currentIndex + 3).split("").join(" · ");
    const afterDigits = digits.slice(currentIndex + 3, currentIndex + 6).split("").join(" · ");
    const historyEntry = {
      centuryStart,
      centuryEnd,
      before: beforeDigits,
      digits: revealedDigits,
      after: afterDigits,
    };
    setSessionStats((prev) => ({
      ...prev,
      revealHistory: [...(prev.revealHistory || []), historyEntry],
    }));
    // ─────────────────────────────────────────────────────────────────────────

    setState((prev) => {
      const nextThreeDigits = digits.slice(prev.index, prev.index + 3);
      const revealText = `Next 3 digits: ${nextThreeDigits.split("").join(" ")}`;

      const correctedState = {
        ...prev,
        revealText,
        totalMisses: (prev.totalMisses || 0) + 3,
        revealCount: (prev.revealCount || 0) + 1,
        currentStreak: 0,
      };

      setLastPressedDigit("reveal");
      setLastPressWasCorrect(false);

      if (keyFeedbackTimeoutRef.current) clearTimeout(keyFeedbackTimeoutRef.current);
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 40);

      setFlash("bad");
      if (flashRef.current) clearTimeout(flashRef.current);
      flashRef.current = setTimeout(() => setFlash("none"), 140);

      return correctedState;
    });
  };

  function handleAuto() {
    if (config.hardMode) return;

    const now = Date.now();
    if (now - lastPressTimeRef.current < DEBOUNCE_TIME) return;
    lastPressTimeRef.current = now;

    const s = stateRef.current;

    const actionKey = `auto:${s.index}`;
    if (lastActionRef.current.key === actionKey && now - lastActionRef.current.t < ACTION_GUARD_MS) {
      return;
    }
    lastActionRef.current = { key: actionKey, t: now };

    updateSessionStats(stateRef.current.index, { miss: 1 });

    setState((prev) => {
      const next = autoFill(digits, prev);

      const correctedState = {
        ...next,
        correctInRun: prev.correctInRun,
        totalMisses: (prev.totalMisses || 0) + 1,
        currentStreak: 0,
        bestStreak: Math.max(prev.bestStreak, prev.currentStreak),
      };

      setLastPressedDigit("auto");
      setLastPressWasCorrect(false);

      if (keyFeedbackTimeoutRef.current) clearTimeout(keyFeedbackTimeoutRef.current);
      keyFeedbackTimeoutRef.current = setTimeout(() => {
        setLastPressedDigit(null);
        setLastPressWasCorrect(null);
      }, 40);

      setFlash("bad");
      if (flashRef.current) clearTimeout(flashRef.current);
      flashRef.current = setTimeout(() => setFlash("none"), 140);

      return correctedState;
    });
  }

  // --- UI states ---
  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.topBar}>
          <button style={styles.back} onClick={onBack}>
            Back
          </button>
          <div style={{ opacity: 0.7 }}>Loading…</div>
        </div>
      </div>
    );
  }

  if (err) {
    return (
      <div style={styles.container}>
        <div style={styles.topBar}>
          <button style={styles.back} onClick={onBack}>
            Back
          </button>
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
            onChange={(e) => setShowStats((s) => ({ ...s, streak: e.target.checked }))}
            style={styles.checkbox}
          />
          <span>Show Current Streak</span>
        </label>

        <label style={styles.optionItem}>
          <input
            type="checkbox"
            checked={showStats.best}
            onChange={(e) => setShowStats((s) => ({ ...s, best: e.target.checked }))}
            style={styles.checkbox}
          />
          <span>Show Best Streak</span>
        </label>

        <label style={styles.optionItem}>
          <input
            type="checkbox"
            checked={showStats.allTime}
            onChange={(e) => setShowStats((s) => ({ ...s, allTime: e.target.checked }))}
            style={styles.checkbox}
          />
          <span>Show All-Time Best</span>
        </label>

        <div style={styles.menuDivider} />

        <div style={styles.actionButtons}>
          <button
            style={styles.actionButton}
            onClick={() => {
              setShowSessionStats(true);
              setShowOptions(false);
            }}
          >
            📊 Session Stats
          </button>

          <button
            style={{ ...styles.actionButton, background: "rgba(255,100,100,0.2)" }}
            onClick={() => {
              if (window.confirm("Reset stats only? Your position will be kept.")) {
                localStorage.removeItem("euler_best_streak");
                setBestAllTime(0);

                setState((s) => ({
                  ...s,
                  correctInRun: 0,
                  totalMisses: 0,
                  currentStreak: 0,
                  bestStreak: 0,
                  revealText: "",
                  revealCount: 0,
                }));

                setSessionStats({
                  missesByHundreds: {},
                  missesByThousands: {},
                  revealsByHundreds: {},
                  revealsByThousands: {},
                  correctByHundreds: {},
                  correctByThousands: {},
                  timeByHundreds: {},
                  timeByThousands: {},
                  currentHundredStartTime: Date.now(),
                  currentThousandStartTime: Date.now(),
                  revealHistory: [],
                });

                setSeconds(0);
                setPunishment(0);
                setShowOptions(false);
              }
            }}
          >
            🔄 Reset Stats
          </button>

          <button
            style={{ ...styles.actionButton, background: "rgba(255,50,50,0.3)" }}
            onClick={() => {
              if (window.confirm("FULL RESET: Restart from beginning? This cannot be undone.")) {
                localStorage.removeItem("euler_best_streak");
                localStorage.removeItem(SESSION_STORAGE_KEY);

                setBestAllTime(0);
                setState(makeInitialState(config));
                setSeconds(0);
                setPunishment(0);

                setSessionStats({
                  missesByHundreds: {},
                  missesByThousands: {},
                  revealsByHundreds: {},
                  revealsByThousands: {},
                  correctByHundreds: {},
                  correctByThousands: {},
                  timeByHundreds: {},
                  timeByThousands: {},
                  currentHundredStartTime: Date.now(),
                  currentThousandStartTime: Date.now(),
                  revealHistory: [],
                });

                setShowOptions(false);
              }
            }}
          >
            ⚠️ Full Restart
          </button>

          <button
            style={{ ...styles.actionButton, background: "rgba(255,255,255,0.1)" }}
            onClick={() => setShowOptions(false)}
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  function SessionStatsModal() {
    const startPosition = config.startDigit || 1;
    const digitsCompleted = Math.max(0, state.index - startPosition + 1);
    const totalTime = seconds;

    const digitsPerSecond = totalTime > 0 ? (state.correctInRun / totalTime).toFixed(2) : "0.00";

    const totalAttempts = state.correctInRun + state.totalMisses;

    const avgMissesPer100 = totalAttempts > 0
      ? ((state.totalMisses / totalAttempts) * 100).toFixed(2)
      : "0.00";

    const now = Date.now();
    const currentHundred = Math.floor(state.index / 100) * 100;
    const currentThousand = Math.floor(state.index / 1000) * 1000;

    const currentHundredTime =
      sessionStats.timeByHundreds?.[currentHundred] ||
      Math.floor((now - (sessionStats.currentHundredStartTime || now)) / 1000);

    const currentThousandTime =
      sessionStats.timeByThousands?.[currentThousand] ||
      Math.floor((now - (sessionStats.currentThousandStartTime || now)) / 1000);

    const calcCompletedInRange = (rangeStart, rangeEnd) => {
      const startPos = config.startDigit || 1;
      const currentPos = state.index + 1;

      const from = Math.max(rangeStart, startPos);
      const to = Math.min(rangeEnd, currentPos);

      return Math.max(0, to - from + 1);
    };

    const calcAccuracyPercent = (completed, misses) => {
      const attempts = completed + misses;
      if (attempts <= 0) return 100;
      return Math.round((completed / attempts) * 100);
    };

    const generateCompleteRanges = (type) => {
      const startPos = config.startDigit || 1;
      const currentPos = state.index;

      if (type === "hundreds") {
        const ranges = [];
        const firstHundred = Math.floor((startPos - 1) / 100) * 100;
        const lastHundred = Math.floor((currentPos - 1) / 100) * 100;
        const targetHundred = Math.max(firstHundred, lastHundred);

        for (let hundred = firstHundred; hundred <= targetHundred; hundred += 100) {
          const start = hundred + 1;
          const end = hundred + 100;
          const misses = sessionStats.missesByHundreds?.[hundred] || 0;
          const reveals = sessionStats.revealsByHundreds?.[hundred] || 0;
          const correct = sessionStats.correctByHundreds?.[hundred] || 0;
          const accuracy = calcAccuracyPercent(correct, misses);

          ranges.push({ hundred, start, end, misses, reveals, accuracy });
        }

        return ranges;
      }

      if (type === "thousands") {
        const ranges = [];
        const firstThousand = Math.floor((startPos - 1) / 1000) * 1000;
        const lastThousand = Math.floor((currentPos - 1) / 1000) * 1000;
        const targetThousand = Math.max(firstThousand, lastThousand);

        for (let thousand = firstThousand; thousand <= targetThousand; thousand += 1000) {
          const start = thousand + 1;
          const end = thousand + 1000;
          const misses = sessionStats.missesByThousands?.[thousand] || 0;
          const reveals = sessionStats.revealsByThousands?.[thousand] || 0;
          const correct = sessionStats.correctByThousands?.[thousand] || 0;
          const accuracy = calcAccuracyPercent(correct, misses);

          ranges.push({ thousand, start, end, misses, reveals, accuracy });
        }

        return ranges;
      }

      return [];
    };

    return (
      <div style={styles.modalOverlay} onClick={() => setShowSessionStats(false)}>
        <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
          <div style={styles.modalHeader}>
            <h3 style={{ margin: 0 }}>Training Session Details</h3>
            <button style={styles.modalClose} onClick={() => setShowSessionStats(false)}>
              ×
            </button>
          </div>

          <div style={styles.statsSummary}>
            <div style={styles.statCard}>
              <div style={styles.statValue}>{formatTime(totalTime)}</div>
              <div style={styles.statLabel}>Total Time</div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statValue}>{digitsCompleted}</div>
              <div style={styles.statLabel}>Digits Completed</div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statValue}>{digitsPerSecond}</div>
              <div style={styles.statLabel}>Digits/Second</div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statValue}>{avgMissesPer100}</div>
              <div style={styles.statLabel}>Misses per 100</div>
            </div>
          </div>

          <div style={styles.currentProgress}>
            <div style={styles.progressSection}>
              <div style={styles.progressLabel}>
                Current Hundred ({currentHundred + 1}-{currentHundred + 100})
              </div>
              <div style={styles.progressValue}>
                Time: {currentHundredTime}s | Misses: {sessionStats.missesByHundreds?.[currentHundred] || 0} |
                Reveals: {sessionStats.revealsByHundreds?.[currentHundred] || 0}
              </div>
            </div>

            <div style={styles.progressSection}>
              <div style={styles.progressLabel}>
                Current Thousand ({currentThousand + 1}-{currentThousand + 1000})
              </div>
              <div style={styles.progressValue}>
                Time: {currentThousandTime}s | Misses: {sessionStats.missesByThousands?.[currentThousand] || 0} |
                Reveals: {sessionStats.revealsByThousands?.[currentThousand] || 0}
              </div>
            </div>
          </div>

          <div style={styles.statsTables}>
            <div style={styles.tableSection}>
              <h4 style={styles.tableTitle}>Performance by Hundreds</h4>
              {generateCompleteRanges("hundreds").length > 0 ? (
                <div style={styles.table}>
                  {generateCompleteRanges("hundreds").map(({ hundred, start, end, misses, reveals, accuracy }) => (
                    <div key={hundred} style={styles.tableRow}>
                      <span style={{ ...styles.tableCell, ...styles.tableColRange }}>
                        {start}-{end}:
                      </span>

                      <span style={{ ...styles.tableCell, ...styles.tableColDetails }}>
                        {misses} miss{misses !== 1 ? "es" : ""}
                        {reveals > 0 && `, ${reveals} reveal${reveals !== 1 ? "s" : ""}`}
                        {misses === 0 && reveals === 0 && "0 misses, 0 reveals"}
                      </span>

                      <span style={{ ...styles.tableCell, ...styles.tableColPercent }}>{accuracy}%</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={styles.emptyTable}>No data recorded yet</div>
              )}
            </div>

            <div style={styles.tableSection}>
              <h4 style={styles.tableTitle}>Performance by Thousands</h4>
              {generateCompleteRanges("thousands").length > 0 ? (
                <div style={styles.table}>
                  {generateCompleteRanges("thousands").map(
                    ({ thousand, start, end, misses, reveals, accuracy }) => (
                      <div key={thousand} style={styles.tableRow}>
                        <span style={{ ...styles.tableCell, ...styles.tableColRange }}>
                          {start}-{end}:
                        </span>

                        <span style={{ ...styles.tableCell, ...styles.tableColDetails }}>
                          {misses} miss{misses !== 1 ? "es" : ""}
                          {reveals > 0 && `, ${reveals} reveal${reveals !== 1 ? "s" : ""}`}
                          {misses === 0 && reveals === 0 && "0 misses, 0 reveals"}
                        </span>

                        <span style={{ ...styles.tableCell, ...styles.tableColPercent }}>{accuracy}%</span>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <div style={styles.emptyTable}>No data recorded yet</div>
              )}
            </div>
          </div>

          {/* ── NUEVO: Reveal History ── */}
          <RevealHistorySection revealHistory={sessionStats.revealHistory || []} />

        </div>
      </div>
    );
  }

  // ── NUEVO: componente separado para el historial de reveals (con toggle) ──
  function RevealHistorySection({ revealHistory }) {
    const [open, setOpen] = useState(false);
    const count = revealHistory.length;

    return (
      <div style={styles.revealHistorySection}>
        <button
          style={styles.revealHistoryToggle}
          onClick={() => setOpen((v) => !v)}
        >
          <span>👁 Reveal History</span>
          <span style={styles.revealHistoryMeta}>
            {count} reveal{count !== 1 ? "s" : ""}
            <span style={styles.revealHistoryChevron}>{open ? "▲" : "▼"}</span>
          </span>
        </button>

        {open && (
          <div style={styles.revealHistoryList}>
            {count === 0 ? (
              <div style={styles.emptyTable}>No reveals this session</div>
            ) : (
              revealHistory.map((entry, i) => (
                <div key={i} style={styles.revealHistoryRow}>
                  <div style={styles.revealHistoryIndex}>#{i + 1}</div>
                  <div style={styles.revealHistoryContent}>
                    <div style={styles.revealHistoryCentury}>
                      <span style={styles.revealHistoryRange}>
                        {entry.centuryStart}–{entry.centuryEnd}
                      </span>
                    </div>
                    <div style={styles.revealHistoryPositions}>
                      <span style={styles.revealHistoryContextLabel}>Before:</span> {entry.before || "—"}
                    </div>
                    <div style={styles.revealHistoryPositions}>
                      <span style={styles.revealHistoryContextLabel}>After:</span> {entry.after || "—"}
                    </div>
                  </div>
                  <div style={styles.revealHistoryDigits}>{entry.digits}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.topBar}>
        <button style={styles.back} onClick={onBack}>
          Back
        </button>
        <div style={{ opacity: 0.85 }}>Decimal {currentIndexHuman}</div>
        <button style={styles.optionsButton} onClick={() => setShowOptions(!showOptions)}>
          ⚙️
        </button>
      </div>

      {showOptions && <OptionsMenu />}
      {showSessionStats && <SessionStatsModal />}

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
          <div
            style={{
              ...styles.blankBox,
              ...(flash === "good" ? styles.blankGood : {}),
              ...(flash === "bad" ? styles.blankBad : {}),
            }}
          >
            {blankChar}
          </div>

          {[...stripDigits].reverse().map((x, i) => (
            <div key={i} style={styles.stripCell}>
              {x}
            </div>
          ))}
        </div>
      </div>

      {/* ── CAMBIO 2: timer removido de aquí, ahora vive dentro del bloque de stats ── */}

      {/* ── Stats box: ahora incluye el timer como primera fila cuando está activo ── */}
      <div
        style={styles.verticalCounters}
        onClick={() => setShowCounters(!showCounters)}
        title="Click to show/hide all counters"
      >
        {showCounters ? (
          <>
            {/* ── NUEVO: timer como primera fila del bloque, solo si config.showTimer ── */}
            {config.showTimer && (
              <div style={styles.counterItem}>
                <span style={styles.counterLabel}>Time:</span>
                <span style={{ ...styles.counterValue, fontVariantNumeric: "tabular-nums" }}>
                  {formatTime(seconds)}
                </span>
              </div>
            )}
            <div style={styles.counterItem}>
              <span style={styles.counterLabel}>Correct:</span>
              <span style={styles.counterValue}>{state.correctInRun}</span>
            </div>
            <div style={styles.counterItem}>
              <span style={styles.counterLabel}>Misses:</span>
              <span style={styles.counterValue}>{state.totalMisses}</span>
            </div>
            <div style={styles.counterItem}>
              <span style={styles.counterLabel}>Reveals:</span>
              <span style={styles.counterValue}>{state.revealCount || 0}</span>
            </div>
            <div style={styles.counterItem}>
              <span style={styles.counterLabel}>Accuracy:</span>
              <span style={styles.counterValue}>{accuracyRatio}%</span>
            </div>
          </>
        ) : (
          <div style={styles.counterItem}>
            <span style={styles.counterLabel}>Stats:</span>
            <span style={styles.counterValue}>---</span>
          </div>
        )}
      </div>

      {(showStats.streak || showStats.best || showStats.allTime) && (
        <div style={styles.streak}>
          {showStats.streak && `Streak: ${state.currentStreak}  `}
          {showStats.best && `Best: ${state.bestStreak}  `}
          {showStats.allTime && `All-time: ${bestAllTime}`}
        </div>
      )}

      <div style={styles.revealText}>{state.revealText}</div>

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

      {/* Spacer: reserva el alto del keypad para que NO se superponga */}
      <div style={{ height: keypadHeight }} />

      {/* Wrapper movible: ENVUELVE al keypad (no cambia estilos internos) */}
      <div
        ref={keypadWrapRef}
        onPointerDown={(e) => {
          if (e.target?.tagName === "BUTTON") return;

          keypadDragRef.current.active = true;
          keypadDragRef.current.startY = e.clientY;
          keypadDragRef.current.startOffset = keypadYOffset;

          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!keypadDragRef.current.active) return;

          const dy = e.clientY - keypadDragRef.current.startY;

          const minY = -Math.max(0, keypadHeight - 10);
          const maxY = 0;

          const next = Math.min(maxY, Math.max(minY, keypadDragRef.current.startOffset + dy));
          setKeypadYOffset(next);
        }}
        onPointerUp={(e) => {
          keypadDragRef.current.active = false;
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        }}
        onPointerCancel={(e) => {
          keypadDragRef.current.active = false;
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        }}
        style={{
          transform: `translateY(${keypadYOffset}px)`,
          touchAction: "none",
        }}
      >
        <div
          style={{
            ...styles.keypad,
            transform: `translateY(${keypadYOffset}px)`,
          }}
        >
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", ""].map((n, i) =>
            n ? (
              <button
                key={i}
                style={{
                  ...styles.key,
                  ...(pressedKey === n ? styles.keyPressed : {}),
                  ...(lastPressedDigit === n
                    ? lastPressWasCorrect
                      ? styles.keyGood
                      : styles.keyBad
                    : {}),
                }}
                onPointerDown={(e) => {
                  e.preventDefault();

                  setPressedKey(n);
                  if (pressedKeyTimeoutRef.current) clearTimeout(pressedKeyTimeoutRef.current);
                  pressedKeyTimeoutRef.current = setTimeout(() => setPressedKey(null), 100);
                  pressDigit(n);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  setPressedKey(null);
                }}
              >
                {n}
              </button>
            ) : (
              <div key={i} />
            )
          )}
        </div>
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
    position: "relative",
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
    padding: "8px",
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
    flexDirection: "row-reverse",
    width: "100%",
  },
  stripCell: {
    width: 36,
    height: 36,
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(255,255,255,0.06)",
    flexShrink: 0,
  },
  blankBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 18,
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
  // ── CAMBIO 2: estilo timer eliminado del layout independiente ──
  // (el timer ahora vive dentro de verticalCounters como una fila más)
  timer: {
    display: "none", // oculto — reemplazado por la fila dentro de verticalCounters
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
    outline: "none",
  },
  keypad: {
    marginTop: "10px",
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "12px",
  },
  key: {
    padding: "20px",
    fontSize: 26,
    fontWeight: 800,
    borderRadius: 18,
    background: "rgba(255, 255, 255, 0.28)",
    color: "rgba(255,255,255,0.92)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "rgba(255,255,255,0.18)",
    transition: "background-color 60ms linear, border-color 60ms linear, color 60ms linear",
    WebkitTapHighlightColor: "transparent",
    outline: "none",
    userSelect: "none",
    WebkitTouchCallout: "none",
    WebkitUserSelect: "none",
    msTouchAction: "manipulation",
    touchAction: "manipulation",
  },
  keyGood: {
    background: "rgba(0,0,0,0.65)",
    borderColor: "rgba(255,255,255,0.18)",
    color: "rgba(255,255,255,0.95)",
  },
  keyBad: {
    background: "rgb(120, 20, 20)",
    borderColor: "rgba(255,80,80,0.22)",
    color: "rgba(255,255,255,0.95)",
  },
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
    marginBottom: 12,
    fontSize: 14,
    cursor: "pointer",
    padding: "6px 8px",
    borderRadius: 6,
    transition: "background 0.2s",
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
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2000,
    backdropFilter: "blur(5px)",
    padding: 16,
  },
  modalContent: {
    backgroundColor: "rgba(20, 20, 20, 0.95)",
    borderRadius: 16,
    padding: 20,
    maxWidth: 500,
    width: "100%",
    maxHeight: "85vh",
    overflowY: "auto",
    border: "1px solid rgba(255,255,255,0.15)",
    boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
    borderBottom: "1px solid rgba(255,255,255,0.1)",
    paddingBottom: 12,
  },
  modalClose: {
    background: "none",
    border: "none",
    color: "#fff",
    fontSize: 28,
    cursor: "pointer",
    opacity: 0.7,
    padding: "0 8px",
    lineHeight: 1,
  },
  statsSummary: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 12,
    marginBottom: 20,
  },
  statCard: {
    background: "rgba(255,255,255,0.05)",
    borderRadius: 10,
    padding: 16,
    textAlign: "center",
    border: "1px solid rgba(255,255,255,0.08)",
  },
  statValue: {
    fontSize: 22,
    fontWeight: "bold",
    marginBottom: 4,
    color: "#fff",
  },
  statLabel: {
    fontSize: 12,
    opacity: 0.7,
    color: "#ccc",
  },
  currentProgress: {
    background: "rgba(100, 150, 255, 0.08)",
    borderRadius: 10,
    padding: 16,
    marginBottom: 20,
    border: "1px solid rgba(100, 150, 255, 0.2)",
  },
  progressSection: {
    marginBottom: 12,
  },
  progressLabel: {
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 4,
    color: "#aaccff",
  },
  progressValue: {
    fontSize: 13,
    opacity: 0.9,
    color: "#ccc",
  },
  statsTables: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: 20,
  },
  tableSection: {
    background: "rgba(255,255,255,0.03)",
    borderRadius: 10,
    padding: 16,
    border: "1px solid rgba(255,255,255,0.05)",
  },
  tableTitle: {
    marginTop: 0,
    marginBottom: 12,
    fontSize: 16,
    opacity: 0.9,
    color: "#fff",
  },
  table: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    maxHeight: 200,
    overflowY: "auto",
    paddingRight: 8,
  },
  tableRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "8px 0",
    borderBottom: "1px solid rgba(255,255,255,0.03)",
    fontSize: 14,
  },
  tableColRange: {
    minWidth: 110,
    flexShrink: 0,
  },
  tableColDetails: {
    flex: 1,
    minWidth: 0,
    opacity: 0.95,
  },
  tableColPercent: {
    minWidth: 56,
    flexShrink: 0,
    textAlign: "right",
    fontWeight: 700,
    opacity: 0.95,
  },
  tableCell: {
    color: "#ddd",
  },
  emptyTable: {
    textAlign: "center",
    padding: 20,
    opacity: 0.5,
    fontSize: 14,
    color: "#aaa",
  },
  actionButtons: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  actionButton: {
    width: "100%",
    padding: "12px 14px",
    background: "rgba(100, 150, 255, 0.15)",
    color: "#fff",
    border: "1px solid rgba(100, 150, 255, 0.3)",
    borderRadius: 8,
    cursor: "pointer",
    fontSize: 14,
    textAlign: "center",
    fontWeight: 600,
    transition: "all 0.2s",
  },
  verticalCounters: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    marginLeft: 16,
    marginTop: 4,
    marginBottom: 4,
    gap: 4,
    cursor: "pointer",
    padding: "8px 12px",
    borderRadius: 8,
    background: "rgba(255,255,255,0.02)",
    border: "1px solid rgba(255,255,255,0.05)",
    transition: "all 0.2s",
  },
  counterItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  counterLabel: {
    fontSize: 12,
    opacity: 0.7,
    minWidth: 70,
    textAlign: "right",
  },
  counterValue: {
    fontSize: 14,
    fontWeight: "bold",
    minWidth: 40,
  },

  // ── NUEVO: estilos del historial de reveals en SessionStatsModal ─────────
  revealHistorySection: {
    marginTop: 20,
    borderRadius: 10,
    border: "1px solid rgba(255, 200, 80, 0.25)",
    background: "rgba(255, 190, 60, 0.04)",
    overflow: "hidden",
  },
  revealHistoryToggle: {
    width: "100%",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 16px",
    background: "transparent",
    border: "none",
    color: "#fff",
    fontSize: 15,
    fontWeight: 600,
    cursor: "pointer",
    textAlign: "left",
  },
  revealHistoryMeta: {
    fontSize: 13,
    opacity: 0.65,
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  revealHistoryChevron: {
    fontSize: 10,
    opacity: 0.7,
  },
  revealHistoryList: {
    borderTop: "1px solid rgba(255,200,80,0.15)",
    padding: "8px 0",
    maxHeight: 280,
    overflowY: "auto",
  },
  revealHistoryRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 16px",
    borderBottom: "1px solid rgba(255,255,255,0.04)",
  },
  revealHistoryIndex: {
    fontSize: 11,
    opacity: 0.4,
    minWidth: 24,
    flexShrink: 0,
    textAlign: "right",
  },
  revealHistoryContent: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  revealHistoryCentury: {
    fontSize: 13,
    fontWeight: 600,
    color: "#fff",
  },
  revealHistoryRange: {
    fontWeight: 400,
    opacity: 0.6,
    fontSize: 12,
  },
  revealHistoryPositions: {
    fontSize: 11,
    opacity: 0.5,
    color: "#ccc",
  },
  revealHistoryContextLabel: {
    opacity: 0.6,
    fontStyle: "italic",
  },
  revealHistoryDigits: {
    fontSize: 18,
    fontWeight: 800,
    letterSpacing: "0.1em",
    color: "rgba(255, 215, 90, 0.95)",
    flexShrink: 0,
  },
  // ─────────────────────────────────────────────────────────────────────────
};