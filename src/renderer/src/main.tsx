import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

import "./styles/base.css";
import "./styles/titlebar.css";
import "./styles/navbar.css";
import "./styles/layout.css";
import "./styles/devices.css";
import "./styles/share.css";
import "./styles/transfers.css";
import "./styles/folders.css";
import "./styles/modal.css";
import "./styles/responsive.css";
import "./styles/folder-tree.css";
import "./styles/selection.css";
import "./styles/react-additions.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
