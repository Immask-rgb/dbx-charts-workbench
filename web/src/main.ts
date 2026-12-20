import { mount } from "svelte";
import "./styles/fa.css";
import "./app.css";
import App from "./App.svelte";

const target = document.getElementById("app");
if (target) {
  if (window.dbxPlugin?.locale) {
    document.documentElement.lang = String(window.dbxPlugin.locale).toLowerCase().startsWith("zh") ? "zh-CN" : "en";
  }
  mount(App, { target });
}
