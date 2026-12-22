// La figura en Chrome de verdad, en los dos temas. La página ya viene hecha.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].find((c) => existsSync(c));
const pagina = resolve(".tmp-agente/personajes.html");
console.log("Chrome", !!chrome, "página", existsSync(pagina));
const r = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--window-size=1540,1700", `--user-data-dir=${resolve(".tmp-agente/perfil")}`, `--screenshot=${resolve(".tmp-agente/capturas/en-chrome.png")}`, pathToFileURL(pagina).href], { timeout: 60000, encoding: "utf8" });
console.log(r.status, r.error?.message ?? "", (r.stderr ?? "").slice(-300));
console.log(existsSync(".tmp-agente/capturas/en-chrome.png"));
