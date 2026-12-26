import { render } from "preact";
import { Page } from "./app.js";
import { Model } from "./model.js";

const root = document.getElementById("app");
if (root) render(<Page app={new Model()} />, root);
