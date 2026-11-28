import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { inicializarTema } from "./hooks/useTheme";
import "./index.css";

// Aplicar el tema antes del primer render para evitar el flash.
inicializarTema();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
