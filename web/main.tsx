import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { applyAppearance } from "./services/telegram";
import "./styles/style.css";

applyAppearance();
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
