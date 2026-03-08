import { useEffect, useState } from "react";
import SetupScreen from "./screens/SetupScreen";
import TrainingScreen from "./screens/TrainingScreen";

export default function App() {
  const [screen, setScreen] = useState("setup");
  const [config, setConfig] = useState(() => {
    const raw = localStorage.getItem("euler_setup");

    if (raw) {
      try {
        const saved = JSON.parse(raw);
        return {
          constant: saved.constant || "e",
          startDigit: Number(saved.startDigit) || 1,
          showTimer: !!saved.showTimer,
          hardMode: !!saved.hardMode,
        };
      } catch {}
    }

    return {
      constant: "e",
      startDigit: 1,
      showTimer: false,
      hardMode: false,
    };
  });

  useEffect(() => {
    localStorage.setItem("euler_setup", JSON.stringify(config));
  }, [config]);

  return (
    <>
      {screen === "setup" && (
        <SetupScreen
          config={config}
          onChange={setConfig}
          onStart={() => setScreen("training")}
        />
      )}

      {screen === "training" && (
        <TrainingScreen
          config={config}
          onBack={() => setScreen("setup")}
        />
      )}
    </>
  );
}