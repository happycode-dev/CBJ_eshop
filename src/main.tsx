import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

window.addEventListener("error", (event) => {
  const root = document.getElementById("root");
  if (root && !root.dataset.err) {
    root.dataset.err = "1";
    root.innerHTML = `<pre style="color:#ffb4b4;padding:24px;white-space:pre-wrap">${event.error?.stack || event.message}</pre>`;
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
