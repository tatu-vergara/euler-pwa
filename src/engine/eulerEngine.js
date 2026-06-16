// src/engine/eulerEngine.js
export function normalizeDigits(raw) {
  return (raw || "").replace(/[^0-9]/g, "");
}

export function normalizeToDecimals(raw) {
  const s = String(raw || "").trim();

  // Caso 1: viene con "2.718..." o "1.618..."
  if (s.includes(".")) {
    const afterDot = s.split(".")[1] || "";
    return normalizeDigits(afterDot);
  }

  // Caso 2: viene como "271828..." (sin punto)
  const digits = normalizeDigits(s);

  // Si parte con 2, asumimos que ese 2 es la parte entera (para Euler)
  if (digits.startsWith("2")) return digits.slice(1);

  // Para otros (como áureo sin punto) devolvemos todos los dígitos
  return digits;
}

export async function loadConstantDigits(constant = "e") {
  const fileMap = {
    e: "/digits/e_digits.txt",
    sqrt2: "/digits/sqrt2_digits.txt",
    golden: "/digits/golden_digits.txt",
  };

  const filePath = fileMap[constant];
  if (!filePath) {
    throw new Error(`Unknown constant: ${constant}`);
  }

  const res = await fetch(filePath, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not load ${filePath}`);
  }

  const text = await res.text();
  const decimals = normalizeToDecimals(text);

  // Depuración (opcional, eliminar después)
  console.log(`Loaded ${constant}:`, decimals.slice(0, 20) + "...");

  if (decimals.length < 10) {
    throw new Error("Digits file looks too short / invalid.");
  }

  return decimals;
}

export function makeInitialState({ startDigit }) {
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
  if (!hardMode) {
    const out = [];
    for (let i = windowSize; i >= 1; i--) {
      const pos = state.index - i;
      out.push(pos >= 0 ? digits[pos] : "");
    }
    return out;
  }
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
  return submitDigit(digits, state, exp);
}