import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./theme/gameday.css";

try {
  const rootElement = document.getElementById("root");

  if (rootElement) {
    createRoot(rootElement).render(<App />);
  } else {
    console.error("Root element not found");
  }
} catch (error) {
  console.error("Error rendering app:", error);
}
