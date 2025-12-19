export default function SetupScreen({ config, onChange, onStart }) {
  return (
    <div style={styles.container}>
      <h1 style={styles.title}>Euler Trainer</h1>

      <label style={styles.label}>
        Start at digit
        <input
          type="number"
          min="1"
          value={config.startDigit}
          onChange={(e) =>
            onChange({ ...config, startDigit: Number(e.target.value || 1) })
          }
          style={styles.input}
        />
      </label>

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

const styles = {
  container: {
    minHeight: "100vh",
    background: "#000",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    padding: "24px",
    gap: "16px",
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
