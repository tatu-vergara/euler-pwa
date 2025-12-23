// src/engine/eulerEngine.js
// src/engine/eulerEngine.js
export function normalizeDigits(raw) {
  return (raw || "").replace(/[^0-9]/g, "");
}

export function normalizeToDecimals(raw) {
  const s = String(raw || "").trim();

  // Caso 1: viene con "2.718..."
  if (s.includes(".")) {
    const afterDot = s.split(".")[1] || "";
    return normalizeDigits(afterDot);
  }

  // Caso 2: viene como "271828..." (sin punto)
  const digits = normalizeDigits(s);

  // Si parte con 2, asumimos que ese 2 es la parte entera de e
  if (digits.startsWith("2")) return digits.slice(1);

  return digits;
}


export async function loadEulerDigits() {
  const res = await fetch("/digits/e_digits.txt", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load e_digits.txt");

  const text = await res.text();
  const decimals = normalizeToDecimals(text);

  if (decimals.length < 10) throw new Error("Digits file looks too short / invalid.");
  return decimals; // <- AHORA digits[0] es decimal 1
}


export function makeInitialState({ startDigit }) {
  // startDigit: 1 = primer decimal (primer dígito del archivo ya normalizado)
  const startIndex = Math.max(0, (Number(startDigit) || 1) - 1);

    return {
    startIndex,
    index: startIndex,
    correctInRun: 0,
    missesInRow: 0,
    totalMisses: 0,
    currentStreak: 0,
    bestStreak: 0,
    revealText: "",
    history: [],
    historyOffset: 0,
    };
}

export function expectedDigit(digits, state) {
  return digits[state.index] || "";
}

export function displayWindow(digits, state, windowSize = 4, hardMode = false) {
  // Normal: comportamiento actual
  if (!hardMode) {
    const out = [];
    for (let i = windowSize; i >= 1; i--) {
      const pos = state.index - i;
      out.push(pos >= 0 ? digits[pos] : "");
    }
    return out;
  }

  // Hard: NO mostrar nada antes del startIndex (evita “spoiler” al empezar en un decimal alto)
  const out = [];
  for (let i = windowSize; i >= 1; i--) {
    const pos = state.index - i;
    out.push(pos >= state.startIndex ? digits[pos] : "");
  }
  return out;
}


export function submitDigit(digits, state, digit) {
  const exp = expectedDigit(digits, state);
  if (!exp) return state;

  if (digit === exp) {
    const nextIndex = state.index + 1;
    const currentStreak = state.currentStreak + 1;

    // ✅ agrega al historial (últimos 100)
    const nextHistory = [...(state.history || []), digit].slice(-100);

    return {
      ...state,
      index: nextIndex,
      correctInRun: state.correctInRun + 1,
      currentStreak,
      bestStreak: Math.max(state.bestStreak, currentStreak),
      missesInRow: 0,
      revealText: "",
      history: nextHistory,
      historyOffset: 0,
    };
  }

  // fallo
  return {
    ...state,
    totalMisses: state.totalMisses + 1,
    missesInRow: state.missesInRow + 1,
    currentStreak: 0,
  };
}



export function revealExpected(digits, state) {
  const exp = expectedDigit(digits, state);
  if (!exp) return state;
  return { ...state, revealText: `Correct decimal: ${exp}` };
}

export function autoFill(digits, state) {
  const exp = expectedDigit(digits, state);
  if (!exp) return state;
  // cuenta como correcto (como “auto-correct”)
  return submitDigit(digits, state, exp);
}
