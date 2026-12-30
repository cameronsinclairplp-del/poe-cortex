import { render } from "preact";
import "../replica/design/tokens.css";
import "./ui/base.css";
import { App } from "./ui/App.tsx";

const root = document.getElementById("app");
if (!root) throw new Error("#app not found");
render(<App />, root);
