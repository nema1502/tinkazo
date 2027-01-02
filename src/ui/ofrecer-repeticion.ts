import "./ofrecer-repeticion.css";
import { playableGame } from "../state";
import { conTodosSusEstilos } from "../carga-con-salida";
import { getLang, onLangChange } from "../idioma";
import type { Revision } from "../protocol/verificacion";
import { esLineaDePersona } from "../campana/forma-persona";
import { ES_CUENTA } from "../equipos/modelo";
import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { queEsEsteSorteo } from "../sin-guardar";
import { abrirElSonido, cerrarElSonido } from "../video-camino";
import type { SorteoAVer } from "./reproducir-show";
import { DE_LA_CASA, escenas } from "./repeticion-enlace";

/**
 * El show de un sorteo comprobado, si su enlace dice con qué juego se vio y se puede volver a ver igual. Si no, null. Con `sinGrabar` vale
 * también recién salido el número: la lista ya está sellada y con él quién ganó no cambia, aunque falte grabarlo.
 *
 * Uno sin guardar lleva el aviso puesto, y el de Prueba su rótulo: salen de acá, así ninguna página muestra un show sin ellos.
 */
export function elShowDe(r: Revision, show: unknown, premio: string, sinGrabar = false): SorteoAVer | null {
  if (!show || !r.firmaOk || !r.firma || !r.semilla || (r.veredicto !== "verde" && r.veredicto !== "libre" && !(sinGrabar && r.veredicto === "pendiente"))) return null;
  const n = r.nombres.length, k = r.ganadores.length, es = queEsEsteSorteo(r);
  const plan = escenas(show, k, n);
  if (es === undefined || !plan.length || isSecretSanta(n, k, premio) || isTurnOrder(n, k, premio) ||
      r.nombres.some(x => esLineaDePersona(x) || ES_CUENTA.test(x))) return null;
  // No empezar la primera escena si una posterior pediría sustituir el juego.
  return plan.every(({ juego, puestos }) => playableGame(juego, n, undefined, puestos) === juego) ? { r, plan, premio, ...(es ? { es } : {}) } : null;
}

/**
 * El show de un sorteo cuyo enlace no dice con qué juego se vio, o dice uno que no se puede mostrar. Se elige uno que ande con esa gente y
 * esos premios, y sale de la huella de la lista: el mismo sorteo se ve siempre con el mismo.
 */
export function elShowDeLaCasa(r: Revision, premio: string): SorteoAVer | null {
  const puestos = [...r.ganadores.keys()], van = DE_LA_CASA.filter((j) => playableGame(j, r.nombres.length, undefined, puestos) === j);
  const show = elShowDe(r, `1:${[van[parseInt(r.huella.slice(0, 8), 16) % van.length] ?? "", ...puestos].join(".")}`, premio, true);
  return show && { ...show, elegido: true };
}

const DICE = {
  ver: ["Ver el show", "Watch the show"],
  viene: ["Preparando el show", "Getting the show ready"],
  falto: ["No se abrió. Tocá otra vez", "It didn't open. Tap again"],
} as const;
/** Qué dice cada botón, si no es Ver el show. Va por lo que muestra y no por el botón: la lista del evento se escribe de nuevo mientras baja. */
const diciendo = new Map<string, "viene" | "falto">();
let jugando = false, oye = false;

const losDe = (clave: string): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("button[data-repeticion]")].filter((b) => b.dataset.repeticion === clave);
function pintar(boton: HTMLButtonElement): void {
  const que = diciendo.get(boton.dataset.repeticion ?? "") ?? "ver";
  boton.textContent = DICE[que][getLang() === "es" ? 0 : 1];
  if (que === "viene") boton.setAttribute("aria-busy", "true");
  else boton.removeAttribute("aria-busy");
}

/** Ver el show, en su lugar (`video/lugar.ts`): el mismo donde iría Ver el video. Lo que hace falta para mostrarlo baja recién al tocar. `alVer` corre si se vio hasta quien ganó. */
export function ponerVerElShow(lugar: HTMLElement, sorteos: readonly SorteoAVer[], alVer?: () => void): void {
  const boton = document.createElement("button"), clave = sorteos.map(({ r }) => `${r.ronda} ${r.huella}`).join(", ");
  boton.type = "button";
  boton.className = "ghost s-boton vd-show";
  boton.dataset.repeticion = clave;
  const decir = (que: keyof typeof DICE): void => {
    if (que === "ver") diciendo.delete(clave);
    else diciendo.set(clave, que);
    losDe(clave).forEach(pintar);
  };
  pintar(boton);
  if (!oye) onLangChange(() => document.querySelectorAll<HTMLButtonElement>("button[data-repeticion]").forEach(pintar));
  oye = true;
  boton.onclick = async () => {
    if (jugando) return;
    jugando = true;
    // El iPhone deja sonar solo lo que se abrió adentro del toque, y lo demás todavía tiene que bajar.
    const sonido = abrirElSonido();
    void sonido?.resume().catch(() => undefined);
    let loTomo = false;
    decir("viene");
    try {
      const { reproducir } = await conTodosSusEstilos(import("./reproducir-show"));
      loTomo = true;
      const vio = await reproducir(sorteos, sonido);
      decir("ver");
      if (vio) alVer?.();
    } catch {
      // No bajó: nadie más lo cierra, y el iPhone deja abiertos muy pocos.
      if (!loTomo) cerrarElSonido(sonido);
      decir("falto");
    } finally {
      jugando = false;
      // Si mientras tanto se escribió de nuevo, el foco va al que quedó en su lugar.
      (boton.isConnected ? boton : losDe(clave)[0] ?? document.querySelector<HTMLElement>("button[data-repeticion]"))?.focus({ preventScroll: true });
    }
  };
  lugar.prepend(boton);
}

/**
 * El renglón aparte: con Ver el show en la primera pantalla, Ver el video va acá, y en Comprobar al lado va el enlace sin nombres. La
 * primera pantalla no suma ni un botón (docs/ux.md, principio 11).
 */
export function renglonAparte(despuesDe: Element): HTMLElement {
  const estaba = document.getElementById("v-demas");
  if (estaba) return estaba;
  const caja = document.createElement("div");
  caja.id = "v-demas";
  caja.className = "s-demas";
  despuesDe.after(caja);
  return caja;
}

/** En Comprobar va debajo de la escena. Con la cara de antes, debajo de sus botones. */
export function debajoDeLaEscena(compartir: HTMLElement): HTMLElement {
  const escena = document.getElementById("s-escena"), franja = document.getElementById("logo-franja");
  return renglonAparte(escena ? (escena.nextElementSibling === franja && franja ? franja : escena) : compartir.closest(".row") ?? compartir);
}
