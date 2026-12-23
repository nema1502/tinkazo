import "./pagina";
import "./version-nueva";
import "./nombre/nombre.css";
import "./n.css";
import { $ } from "./dom";
import { onLangChange, texto as t } from "./idioma";
import { RUTA_JUNTOS, abrir, dejarLogoEntrante } from "./enlace-corto";
import { requestedMode } from "./modos/bandera";
import { mundoActivo } from "./ui/mundo/bandera";
import { piezaDeDireccion } from "./nombre/pieza";
import { abrirNombre } from "./nombre/red";
import { comoDireccion, deLoPegado, seLee } from "./nombre/reglas";

/**
 * La página de una dirección con nombre: `tinkazo.app/devfest` (#535). La sirve la última reescritura de `vercel.json`, y en `pnpm dev`
 * y `pnpm preview`, `vite.config.ts`.
 *
 * Saca del nombre con qué pedir adónde lleva y con qué abrirlo (`nombre/clave.ts`), y va: a la noche en vivo, a la página del evento o a
 * la de una campaña. Un nombre que nadie puede elegir no se busca siquiera, y uno de marca abre solo si se dio a mano. Si no hay nada, lo
 * dice y deja corregirlo ahí mismo, con lo que se escribió puesto.
 */

type Estado = "abriendo" | "no-existe" | "termino" | "tope" | "red";
const TEXTOS: Record<Estado, readonly [string, string]> = {
  abriendo: ["nAbriendo", ""],
  "no-existe": ["nNoExisteT", "nNoExisteB"],
  termino: ["nTerminoT", "nTerminoB"],
  tope: ["nTopeT", "nTopeB"],
  red: ["nRedT", "nRedB"],
};

/** Lo que se escribió en la barra: con tildes y espacios vale igual. */
function loEscrito(): string {
  const ruta = location.pathname.replace(/^\/|\/$/g, "");
  if (ruta === "n.html") return "";
  try {
    return decodeURIComponent(ruta);
  } catch {
    // Una dirección cortada a la mitad de una letra con tilde no es de nadie.
    return "";
  }
}

const dir = comoDireccion(loEscrito());
let estado: Estado = "abriendo";

function pintar(): void {
  const [titulo, detalle] = TEXTOS[estado];
  $("n").dataset.estado = estado;
  $("n-titulo").textContent = t(titulo);
  $("n-detalle").textContent = detalle ? t(detalle) : "";
  $("n-form").hidden = estado !== "no-existe";
  $("n-acciones").hidden = estado === "abriendo";
  $("n-otra").hidden = estado !== "red" && estado !== "tope";
}

/** El idioma y el tema de la dirección siguen en la página a la que se va, y por dónde se llegó, para el contador. */
function preferencias(modo?: string | null): URLSearchParams {
  const q = new URLSearchParams(location.search);
  const sigue = new URLSearchParams();
  for (const [clave, valen] of [["lang", ["es", "en", "pt"]], ["theme", ["light", "dark"]]] as const) {
    const v = q.get(clave);
    if (v && (valen as readonly string[]).includes(v)) sigue.set(clave, v);
  }
  if (modo) sigue.set("modo", modo);
  sigue.set("o", "short");
  return sigue;
}

async function buscar(): Promise<Estado | null> {
  if (!dir || !seLee(dir)) return "no-existe";
  const d = await abrirNombre(dir);
  if ("error" in d) return d.error;
  if (d.campana) {
    const u = new URL(d.campana, location.origin);
    for (const [k, v] of preferencias()) if (k !== "o") u.searchParams.set(k, v);
    location.replace(u.pathname + u.search + u.hash);
    return null;
  }
  const r = await abrir(d.id, d.clave);
  // El nombre sigue y lo que abría ya no está: quien organiza terminó.
  if ("error" in r) return r.error === "red" ? "red" : r.error === "no-existe" ? "termino" : "no-existe";
  if (r.ruta === RUTA_JUNTOS) {
    // Con `.n`: entró por el nombre, así que en la espera no ve pasar la lista (`juntos/celular.ts`).
    // Con la pantalla del mundo, derecho a la página del celular, como desde el enlace corto (`c.ts`).
    location.replace(mundoActivo() ? `/v/${d.id}?${preferencias()}#${d.clave}.n` : `/?${preferencias()}#juntos=${d.id}.${d.clave}.n`);
    return null;
  }
  const destino = new URL(r.ruta, location.origin);
  if (destino.pathname === "/") return "no-existe";
  dejarLogoEntrante(destino.pathname + destino.hash, r.logo);
  location.replace(`${destino.pathname}?${preferencias(requestedMode(destino.search))}${destino.hash}`);
  return null;
}

async function intentar(): Promise<void> {
  estado = "abriendo";
  pintar();
  const fin = await buscar();
  if (!fin) return;
  estado = fin;
  pintar();
  (fin === "no-existe" ? $("n-dir") : fin === "termino" ? $("n-portada") : $("n-otra")).focus();
}

const sitio = `${location.host}/`;
$("n-antes").textContent = sitio;
$<HTMLInputElement>("n-dir").value = dir;
if (dir) {
  $("n-placa").replaceChildren(piezaDeDireccion(dir));
  $("n-placa").hidden = false;
}
$("n-otra").addEventListener("click", () => void intentar());
$("n-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const otra = deLoPegado($<HTMLInputElement>("n-dir").value);
  if (otra) location.assign(`/${otra}${location.search}`);
});
onLangChange(pintar);
void intentar();
