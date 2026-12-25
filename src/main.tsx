import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { setUpApp } from "@/services/pwa/install";
import { applyLook } from "@/utils/preferences";

applyLook();
setUpApp();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
