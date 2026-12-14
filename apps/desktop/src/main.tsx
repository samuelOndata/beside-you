import React from "react";
import ReactDOM from "react-dom/client";
import { Notch } from "./notch/Notch";
import { Overlay } from "./overlay/Overlay";
import "./styles.css";

// One bundle, two windows: tauri.conf.json opens index.html?w=notch and ?w=overlay.
const which = new URLSearchParams(window.location.search).get("w");
document.documentElement.dataset.window = which ?? "notch";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{which === "overlay" ? <Overlay /> : <Notch />}</React.StrictMode>,
);
