import React from "react";
import ReactDOM from "react-dom/client";
import { Notch } from "./notch/Notch";
import { Overlay } from "./overlay/Overlay";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./styles.css";

// One bundle, two windows: tauri.conf.json opens index.html?w=notch and ?w=overlay.
const which = new URLSearchParams(window.location.search).get("w");
document.documentElement.dataset.window = which ?? "notch";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{which === "overlay" ? <Overlay /> : <Notch />}</React.StrictMode>,
);
