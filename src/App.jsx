import { useState } from "react";
import SetupScreen from "./screens/SetupScreen";
import TrainingScreen from "./screens/TrainingScreen";

export default function App() {
  const [screen, setScreen] = useState("setup");
  const [config, setConfig] = useState({
    startDigit: 1,
    showTimer: false,
    hardMode: false,
  });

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
