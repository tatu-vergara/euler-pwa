export default function SetupScreen({ config, onChange, onStart }) {
  const jumpToPosition = (increment) => {
    const newPosition = Math.max(1, (config.startDigit || 1) + increment);
    onChange({
      ...config,
      startDigit: newPosition,
    });
  };

  // Determinar el título según la constante seleccionada
  const getTitle = () => {
    switch (config.constant) {
      case "sqrt2":
        return "√2 Trainer";
      case "golden":
        return "Golden Ratio Trainer";
      default:
        return "Euler Trainer";
    }
  };

  return (
    <div style={styles.container}>
      <h1 style={styles.title}>{getTitle()}</h1>

      <label style={styles.label}>
        Constant
        <select
          value={config.constant || "e"}
          onChange={(e) =>
            onChange({
              ...config,
              constant: e.target.value,
            })
          }
          style={styles.input}
        >
          <option value="e">Euler (e)</option>
          <option value="sqrt2">Square root of 2 (√2)</option>
          {/* NUEVA OPCIÓN: Golden Ratio */}
          <option value="golden">Golden ratio (φ)</option>
        </select>
      </label>

      <label style={styles.label}>
        Start at decimal
        <input
          type="number"
          min="1"
          value={config.startDigit ?? ""}
          onChange={(e) =>
            onChange({
              ...config,
              startDigit: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
          onBlur={() =>
            onChange({
              ...config,
              startDigit: Math.max(1, Number(config.startDigit || 1)),
            })
          }
          style={styles.input}
        />
      </label>

      <div style={styles.jumpSection}>
        <div style={styles.jumpLabel}>Quick jump:</div>
        <div style={styles.jumpButtons}>
          <button
            style={styles.jumpButton}
            onClick={() => jumpToPosition(100)}
            title={`Jump to decimal ${(config.startDigit || 1) + 100}`}
          >
            +100
          </button>
          <button
            style={styles.jumpButton}
            onClick={() => jumpToPosition(1000)}
            title={`Jump to decimal ${(config.startDigit || 1) + 1000}`}
          >
            +1000
          </button>
          <button
            style={styles.jumpButton}
            onClick={() => jumpToPosition(10000)}
            title={`Jump to decimal ${(config.startDigit || 1) + 10000}`}
          >
            +10000
          </button>
        </div>
        <div style={styles.jumpNote}>
          Current: decimal {config.startDigit || 1}
        </div>
      </div>

      <div style={styles.row}>
        <label style={styles.toggleBox}>
          <input
            type="checkbox"
            checked={config.showTimer}
            onChange={(e) => onChange({ ...config, showTimer: e.target.checked })}
          />
          <span>Show timer</span>
        </label>

        <label style={styles.toggleBox}>
          <input
            type="checkbox"
            checked={config.hardMode}
            onChange={(e) => onChange({ ...config, hardMode: e.target.checked })}
          />
          <span>Hard mode</span>
        </label>
      </div>

      <button style={styles.startButton} onClick={onStart}>
        START
      </button>
    </div>
  );
}

// Los estilos permanecen exactamente iguales (no se modifican)
const styles = {
  container: {
    minHeight: "100dvh",
    background: "#000",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    padding: "24px",
    gap: "16px",
    width: "100%",
    maxWidth: 520,
    margin: "0 auto",
    boxSizing: "border-box",
  },
  title: {
    textAlign: "center",
    marginBottom: "24px",
  },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  input: {
    padding: "10px",
    fontSize: "16px",
    background: "#111",
    color: "#fff",
    border: "1px solid #333",
    borderRadius: "8px",
  },
  jumpSection: {
    marginTop: 8,
    marginBottom: 8,
    padding: "12px",
    background: "rgba(255,255,255,0.03)",
    borderRadius: 10,
    border: "1px solid rgba(255,255,255,0.08)",
  },
  jumpLabel: {
    fontSize: 14,
    opacity: 0.8,
    marginBottom: 8,
  },
  jumpButtons: {
    display: "flex",
    gap: 8,
    marginBottom: 8,
  },
  jumpButton: {
    flex: 1,
    padding: "10px",
    background: "rgba(100, 150, 255, 0.15)",
    color: "#88bbff",
    border: "1px solid rgba(100, 150, 255, 0.3)",
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
    transition: "background 0.2s",
  },
  jumpNote: {
    fontSize: 12,
    opacity: 0.6,
    textAlign: "center",
  },
  row: {
    display: "flex",
    gap: "12px",
  },
  toggleBox: {
    flex: 1,
    display: "flex",
    gap: "8px",
    alignItems: "center",
    padding: "10px",
    border: "1px solid #333",
    borderRadius: "8px",
    background: "#111",
  },
  startButton: {
    marginTop: "24px",
    padding: "14px",
    fontSize: "18px",
    background: "#222",
    color: "#fff",
    border: "1px solid #333",
    borderRadius: "10px",
  },
};