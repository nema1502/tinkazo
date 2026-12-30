import "./pagina";
import "./version-nueva";
import "./nombre/nombre.css";
import "./n.css";
import { $ } from "./dom";
import { onLangChange, texto as t } from "./idioma";
import { RUTA_JUNTOS, abrir, dejarLogoEntrante } from "./enlace-corto";
import { requestedMode } from "./modos/bandera";
import { esDeUnaParte } from "./noche-bandera";
import { mundoActivo } from "./ui/mundo/bandera";
import { piezaDeDireccion } from "./nombre/pieza";
import { abrirNombre } from "./nombre/red";
import { PUERTAS } from "./nombre/puertas";
import { comoDireccion, deLoPegado, seLee } from "./nombre/reglas";
import { irSolo } from "./sin-vueltas";
import { irAPagina } from "./se-va";

/**
 * La página de una dirección con nombre: `tinkazo.app/devfest` (#535). La sirve la última reescritura de `vercel.json`, y en `pnpm dev`
 * y `pnpm preview`, `vite.config.ts`.
 *
 * Saca del nombre con qué pedir adónde lleva y con qué abrirlo (`nombre/clave.ts`), y va: a la noche en vivo, a la página del evento o a
 * la de una campaña. Un nombre que nadie puede elegir no se busca siquiera, y uno de marca abre solo si se dio a mano. Si no hay nada, lo
 * dice y deja corregirlo ahí mismo, con lo que se escribió puesto.
 *
 * Una página del sitio escrita con barra al final o con mayúsculas también cae acá, y va a la página. Una palabra de las que la gente
 * prueba, como `/ayuda` o `/empresas`, va a la suya (`nombre/puertas.ts`).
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

/** Las que se abren sin `.html`: las de la redirección de `vercel.json`. */
const PAGINAS = "como-funciona confirmar costos crear-campana equipos escucha evento historia juegos lista marca participar precios ruleta-de-nombres seguridad sorteo-en-clase sorteo-para-eventos sorteo-para-meetup sorteo-verificable terminos verificar".split(" ");

/** Lo que alguien escribiría para comprobar un sorteo: lleva a donde se pega el enlace, como la redirección de `vercel.json`. */
const PARA_COMPROBAR = ["comprobar", "comprobante", "verificacion"];

/** Adónde va lo escrito si es una página del sitio. Solo tal cual es: con la barra o el punto del final y con mayúsculas, no parecida. */
function paginaDelSitio(): string | null {
  const escrito = loEscrito().toLowerCase().replace(/[/.]+$/, "");
  if (escrito === "blog") return "/blog";
  const puerta = PUERTAS.get(escrito);
  if (puerta) return puerta;
  if (PARA_COMPROBAR.includes(comoDireccion(escrito))) return "/sorteo-verificable.html";
  return PAGINAS.includes(escrito) ? `/${escrito}.html` : null;
}

const dir = comoDireccion(loEscrito());
let estado: Estado = "abriendo";

function pintar(): void {
  const [titulo, detalle] = TEXTOS[estado];
  $("n").dataset.estado = estado;
  $("n-titulo").textContent = t(titulo);
  // La pestaña dice lo mismo que la página: con un evento que no existe, no puede seguir diciendo Entrar a un evento.
  document.title = t(estado === "abriendo" ? "nTitulo" : titulo);
  $("n-detalle").textContent = detalle ? t(detalle) : "";
  $("n-form").hidden = estado !== "no-existe";
  $("n-acciones").hidden = estado === "abriendo";
  $("n-otra").hidden = estado !== "red" && estado !== "tope";
}

/** El idioma y el tema de la dirección siguen en la página a la que se va, y por dónde se llegó, para el contador. */
function preferencias(delEnlace = ""): URLSearchParams {
  const q = new URLSearchParams(location.search);
  const sigue = new URLSearchParams();
  for (const [clave, valen] of [["lang", ["es", "en", "pt"]], ["theme", ["light", "dark"]]] as const) {
    const v = q.get(clave);
    if (v && (valen as readonly string[]).includes(v)) sigue.set(clave, v);
  }
  // Lo que dice el enlace guardado de cómo se cuenta: el modo del sorteo, y si es una parte del evento.
  const modo = requestedMode(delEnlace);
  if (modo) sigue.set("modo", modo);
  if (esDeUnaParte(delEnlace)) sigue.set("parte", "1");
  sigue.set("o", "short");
  return sigue;
}

async function buscar(): Promise<Estado | null> {
  const pagina = paginaDelSitio();
  if (pagina) {
    const va = new URL(pagina, location.origin);
    // Lo que la palabra ya pide (`/en`) le gana a lo que traía la dirección.
    const pide = new URLSearchParams(va.search);
    for (const [k, v] of new URLSearchParams(location.search)) if (!pide.has(k)) va.searchParams.append(k, v);
    irSolo(va.pathname + va.search + (location.hash || va.hash));
    return null;
  }
  if (!dir || !seLee(dir)) return "no-existe";
  const d = await abrirNombre(dir);
  if ("error" in d) return d.error;
  if (d.campana) {
    const u = new URL(d.campana, location.origin);
    for (const [k, v] of preferencias()) if (k !== "o") u.searchParams.set(k, v);
    irSolo(u.pathname + u.search + u.hash);
    return null;
  }
  const r = await abrir(d.id, d.clave);
  // El nombre sigue y lo que abría ya no está: quien organiza terminó.
  if ("error" in r) return r.error === "red" ? "red" : r.error === "no-existe" ? "termino" : "no-existe";
  if (r.ruta === RUTA_JUNTOS) {
    // Con `.n`: entró por el nombre, así que en la espera no ve pasar la lista (`juntos/celular.ts`).
    // Con la pantalla del mundo, derecho a la página del celular, como desde el enlace corto (`c.ts`).
    irSolo(mundoActivo() ? `/v/${d.id}?${preferencias()}#${d.clave}.n` : `/?${preferencias()}#juntos=${d.id}.${d.clave}.n`);
    return null;
  }
  const destino = new URL(r.ruta, location.origin);
  if (destino.pathname === "/") return "no-existe";
  dejarLogoEntrante(destino.pathname + destino.hash, r.logo);
  const sigue = preferencias(destino.search);
  // La página del evento vuelve a esta dirección para ver si hay más sorteos (`evento-de-ahora.ts`).
  if (destino.pathname === "/evento.html") sigue.set("n", dir);
  irSolo(`${destino.pathname}?${sigue}${destino.hash}`);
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
  if (otra) irAPagina(`/${encodeURIComponent(otra)}${location.search}`);
});
onLangChange(pintar);
void intentar();
