import "./index.css";
import GameCanvas from "./components/GameCanvas.tsx";

export function App() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <GameCanvas />
    </div>
  );
}

export default App;
