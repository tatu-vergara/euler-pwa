// src/engine/eulerEngine.js
export function normalizeDigits(raw) {
  // deja solo 0-9
  return (raw || "").replace(/[^0-9]/g, "");
}

export async function loadEulerDigits() {
  const res = await fetch("/digits/e_digits.txt", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load e_digits.txt");
  const text = await res.text();
  const digits = normalizeDigits(text);

  if (digits.length < 10) throw new Error("Digits file looks too short / invalid.");
  return digits;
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
    };
}

export function expectedDigit(digits, state) {
  return digits[state.index] || "";
}

export function displayWindow(digits, state, windowSize = 4) {
  // muestra los 4 dígitos anteriores correctos (o vacío si no hay)
  const out = [];
  for (let i = windowSize; i >= 1; i--) {
    const pos = state.index - i;
    out.push(pos >= 0 ? digits[pos] : "");
  }
  return out;
}

export function submitDigit(digits, state, digit) {
  const exp = expectedDigit(digits, state);

  // si no hay esperado, no hacemos nada
  if (!exp) return state;

  if (digit === exp) {
    const nextIndex = state.index + 1;
    const currentStreak = state.currentStreak + 1;

    return {
      ...state,
      index: nextIndex,
      correctInRun: state.correctInRun + 1,
      missesInRow: state.missesInRow + 1,
      totalMisses: state.totalMisses + 1,
      currentStreak: 0,
      missesInRow: 0,
      currentStreak,
      bestStreak: Math.max(state.bestStreak, currentStreak),
      revealText: "",
    };
  }

  // fallo
  return {
    ...state,
    missesInRow: state.missesInRow + 1,
    currentStreak: 0,
  };
}

export function revealExpected(digits, state) {
  const exp = expectedDigit(digits, state);
  if (!exp) return state;
  return { ...state, revealText: `Correct digit: ${exp}` };
}

export function autoFill(digits, state) {
  const exp = expectedDigit(digits, state);
  if (!exp) return state;
  // cuenta como correcto (como “auto-correct”)
  return submitDigit(digits, state, exp);
}
