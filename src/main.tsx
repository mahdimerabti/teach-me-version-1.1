import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "./ErrorBoundary";

const PRELOAD_RELOAD_KEY = "tm_vite_preload_reloaded";

window.addEventListener("vite:preloadError", (event) => {
  try {
    if (!sessionStorage.getItem(PRELOAD_RELOAD_KEY)) {
      event.preventDefault();
      sessionStorage.setItem(PRELOAD_RELOAD_KEY, "1");
      window.location.reload();
    }
  } catch {
    // sessionStorage unavailable; skip auto-reload to avoid reload loops
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
