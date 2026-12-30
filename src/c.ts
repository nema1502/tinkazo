import "./pagina";
import "./version-nueva";
import { $ } from "./dom";
import { onLangChange, texto as t } from "./idioma";
import { abrir, dejarLogoEntrante, type Abierto } from "./enlace-corto";
import { requestedMode } from "./modos/bandera";
import { esDeUnaParte, nocheALaVista } from "./noche-bandera";
import { irSolo } from "./sin-vueltas";
import { mundoActivo } from "./ui/mundo/bandera";

/**
 * La página de un enlace corto: `tinkazo.app/c/<id>#<clave>`. En Vercel la sirve
 * la reescritura de `vercel.json`; en `pnpm dev` y `pnpm preview`, `vite.config.ts`.
 *
 * Trae el comprobante guardado en `c.tinkazo.app`, lo abre con la clave del
 * fragmento (que nunca sale del navegador) y va a su página, `verificar.html` o
 * `evento.html`, que rehacen todo igual que con el enlace largo: este paso no
 * decide nada. Mientras tanto dice que lo está abriendo; si no puede, dice por
 * qué con palabras de todos los días y ofrece volver a la portada.
 */

type Estado = "abriendo" | Extract<Abierto, { error: string }>["error"];

/** El título y la explicación de cada estado (las claves van entre comillas: así entran en los textos de la página). */
const TEXTOS: Record<Estado, readonly [string, string]> = {
  abriendo: ["cAbriendo", "cAbriendoB"],
  red: ["cRedT", "cRedB"],
  "no-existe": ["cNoExisteT", "cNoExisteB"],
  roto: ["cRotoT", "cRotoB"],
};

const id = /^\/c\/([^/]+)\/?$/.exec(location.pathname)?.[1] ?? "";
const clave = location.hash.slice(1);
let estado: Estado = "abriendo";

function pintar(): void {
  const [titulo, detalle] = TEXTOS[estado];
  document.body.dataset.estado = estado;
  $("c-titulo").textContent = t(titulo);
  $("c-detalle").textContent = t(detalle);
  $("c-puntos").style.display = estado === "abriendo" ? "" : "none";
  $("c-acciones").style.display = estado === "abriendo" ? "none" : "";
  // Una sola acción principal: con la red caída, probar de nuevo; si no, la portada.
  const red = estado === "red";
  $("c-otra").style.display = red ? "" : "none";
  $("c-portada").className = red ? "ghost" : "primary";
}

/**
 * Lo que la persona eligió en la dirección (idioma y tema) sigue en la página
 * del comprobante. Y por dónde llegó, para el contador del embudo
 * (src/contar.ts): desde el QR (`o=qr`, que trae el enlace corto del QR) o
 * desde el enlace corto (`o=short`) o desde el cartel de un video (`o=video`). La página la saca de la dirección al abrir.
 */
function preferencias(delEnlace = ""): string {
  const q = new URLSearchParams(location.search);
  const sigue = new URLSearchParams();
  const lang = q.get("lang");
  const tema = q.get("theme");
  if (lang === "es" || lang === "en") sigue.set("lang", lang);
  if (tema === "light" || tema === "dark") sigue.set("theme", tema);
  // Lo que dice el enlace guardado de cómo se cuenta: el modo del sorteo, y si es una parte del evento.
  const modo = requestedMode(delEnlace);
  if (modo) sigue.set("modo", modo);
  if (esDeUnaParte(delEnlace)) sigue.set("parte", "1");
  // La noche completa a la vista apagada (`?noche=0`) sigue también por el enlace corto: sin eso, quien la apaga llegaría a la página
  // con la noche prendida. Sin el parámetro, la dirección queda como antes.
  if (!nocheALaVista(location.search)) sigue.set("noche", "0");
  const o = q.get("o");
  sigue.set("o", o === "qr" || o === "video" ? o : "short");
  return `?${sigue.toString()}`;
}

async function intentar(): Promise<void> {
  estado = "abriendo";
  pintar();
  const r: Abierto = id && clave ? await abrir(id, clave) : { error: "roto" };
  if ("ruta" in r) {
    // La ruta ya viene revisada: verificar.html o evento.html de este sitio, con su fragmento.
    const destino = new URL(r.ruta, location.origin);
    // El logo del enlace (si trae uno) viaja a la otra página, atado a la ruta a la que va.
    dejarLogoEntrante(destino.pathname + destino.hash, r.logo);
    // El enlace del QR de espectadores que puede cambiar (la sala cambió el juego con el QR a la vista): la vista lo
    // vuelve a leer antes del show, así que lleva su referencia y su contador en el fragmento, que no sale del navegador.
    const hash = r.cambia && destino.hash.startsWith("#espectador=") ? `${destino.hash}.${id}.${clave}.${r.n ?? 0}` : destino.hash;
    // La pizarra de la noche (`juntos/`): la página la lee sola, con el id y la clave de este enlace en el fragmento.
    if (destino.hash === "#juntos") {
      // Con la pantalla del mundo, su página del celular (`vivo.html`).
      if (mundoActivo()) {
        irSolo(`/v/${id}${preferencias()}#${clave}`);
        return;
      }
      irSolo(`${destino.pathname}${preferencias()}#juntos=${id}.${clave}`);
      return;
    }
    // La dirección con nombre del evento (#854), si el enlace la trae: su página la revisa y ofrece volver a mirar por ella.
    const nombre = destino.pathname === "/evento.html" ? (new URLSearchParams(location.search).get("n") ?? "") : "";
    irSolo(`${destino.pathname}${preferencias(destino.search)}${/^[a-z0-9-]{1,60}$/.test(nombre) ? `&n=${nombre}` : ""}${hash}`);
    return;
  }
  estado = r.error;
  pintar();
  (estado === "red" ? $("c-otra") : $("c-portada")).focus({ preventScroll: true });
}

$("c-otra").addEventListener("click", () => void intentar());
onLangChange(pintar);
void intentar();
