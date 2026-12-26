import { t } from "../i18n";
import { app } from "../state";
import type { EventoError } from "./error-accion";
import { enfocarElPrimeroQueSeVe } from "./foco-a-la-vista";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { seEstaSellando } from "./sellando";
import { hayToqueQueEspera } from "./toque-que-espera";

/**
 * Lo que pasa en un sorteo también se oye (#593). Toda la herramienta escribe lo que hay que oír en un solo lugar, `#sig-aviso`, y
 * había tres momentos en los que nadie lo oía:
 *
 * - con una ventana abierta (Tu gente en el celular, los premios), porque lo de afuera de un `<dialog>` no existe para el lector. El
 *   aviso se escribe también adentro de la ventana de adelante, en una sola región que va de una a otra;
 * - al sellar: la tecla dice que se está guardando y nadie lo leía, y al apagarse perdía el foco;
 * - si el sorteo no pudo seguir: el motivo quedaba escrito junto al botón, y el foco en ningún lado.
 */

/** Los pasos del guardado, que son del programa: para quien escucha es uno solo. Lo demás que dice la tecla es algo que hay que hacer o esperar. */
const PASOS = ["txStarting", "txSimulating", "txSending", "txVerifying", "txRetrying", "txOtraRonda", "txPreparing", "txFunding", "txCubriendo"] as const;

/** Quién dice por qué no se siguió: la línea de la tecla o, si frenó la red, el saldo o el costo, su caja. */
const FRENAN = ["#seal-status.bad", "#red-estado.rojo"] as const;

/** El motivo que está a la vista, sin el nombre de los botones que lo arreglan: esos se leen al llegar a ellos. */
function elMotivo(): string {
  const caja = FRENAN.map((x) => document.querySelector<HTMLElement>(x)).find((e) => e && e.style.display !== "none");
  const dice = (caja?.querySelector(".red-texto") ?? caja)?.cloneNode(true) as HTMLElement | undefined;
  for (const b of dice?.querySelectorAll("button, a") ?? []) b.remove();
  return dice?.textContent?.trim() ?? "";
}

/** Cada cuánto y cuántas veces se busca la tecla que toma el lugar de la de sortear: el mundo se pinta un instante después del sello. */
const BUSCAR_MS = 100, VECES = 30;

/** Cuánto espera una región recién puesta antes de escribirse: el lector anuncia los cambios de una que ya estaba. */
const RECIEN_PUESTA_MS = 80;

/** Se llama una vez. Devuelve cómo dejar de mirar. */
export function queSeOiga(): () => void {
  const aviso = document.getElementById("sig-aviso");
  if (!aviso) return () => undefined;
  const dejar = [enLaVentana(aviso), alSellar(aviso), siNoPudoSeguir(aviso)];
  return () => {
    for (const f of dejar) f();
  };
}

function enLaVentana(aviso: HTMLElement): () => void {
  const voz = document.createElement("p");
  voz.className = "sr-only";
  voz.dataset.voz = "";
  voz.setAttribute("role", "status");
  /** Las que están abiertas, en el orden en que se abrieron. */
  let abiertas: Element[] = [];
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const deAdelante = (): Element | undefined => {
    abiertas = abiertas.filter((d) => d.isConnected && d.hasAttribute("open"));
    return abiertas[abiertas.length - 1];
  };
  const decir = (): void => {
    const d = deAdelante(), dice = aviso.textContent ?? "";
    clearTimeout(reloj);
    if (!d) return;
    // La ventana ya lo dice en su propia línea.
    if (dice && [...d.querySelectorAll("[role=status]")].some((e) => e !== voz && e.textContent?.includes(dice))) return;
    if (voz.parentElement === d) return void (voz.textContent = dice);
    voz.textContent = "";
    d.append(voz);
    reloj = setTimeout(() => void (voz.textContent = dice), RECIEN_PUESTA_MS);
  };
  const ventanas = new MutationObserver((cambios) => {
    for (const { target } of cambios) if (target instanceof HTMLDialogElement) abiertas = [...abiertas.filter((d) => d !== target), target];
    const d = deAdelante();
    clearTimeout(reloj);
    voz.textContent = "";
    // Vacía y puesta desde que se abre.
    if (d && voz.parentElement !== d) d.append(voz);
  });
  ventanas.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
  const escrito = new MutationObserver(decir);
  escrito.observe(aviso, { childList: true, characterData: true, subtree: true });
  // Deshacer se lleva la línea que contaba lo que se sacó: sin esto no se oye nada. Si no se pudo, la línea sigue y dice por qué.
  const alTocar = (e: Event): void => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>(".mu-linea > button") : null;
    if (!b || b.textContent !== t("standDeshacer")) return;
    setTimeout(() => {
      if (!b.hidden) return;
      aviso.textContent = t("sigDeshecho");
      // El botón se fue con el foco puesto. Va a la X, como al abrirla: no abre el teclado del celular.
      if (document.activeElement === document.body) b.closest("dialog")?.querySelector<HTMLElement>(".mu-cerrar")?.focus({ preventScroll: true });
    }, 0);
  };
  document.addEventListener("click", alTocar, true);
  return () => {
    document.removeEventListener("click", alTocar, true);
    ventanas.disconnect();
    escrito.disconnect();
    clearTimeout(reloj);
    voz.remove();
  };
}

function alSellar(aviso: HTMLElement): () => void {
  const tecla = document.getElementById("btn-freeze") as HTMLButtonElement | null, casa = tecla?.closest<HTMLElement>(".tecla");
  if (!tecla || !casa) return () => undefined;
  /** Lo que ya se dijo de este toque: cada cosa, una vez. */
  let dicho = new Set<string>();
  /** Lo que decía la tecla al tocarla: al apagarse lo sigue diciendo un instante. */
  let antes = "";
  /** El foco estaba en la tecla: mientras está apagada lo guarda el lugar donde vive. */
  let conFoco = false;
  /** Hubo un toque, y durante él se escribió junto a la tecla: lo que quedó ahí es de este toque y no de uno anterior. */
  let huboToque = false, escrito = false;
  const enCurso = (): boolean => !app.frozen && (seTocoSellar() || seEstaSellando() || hayToqueQueEspera());
  const decir = (texto: string): void => {
    if (!texto || dicho.has(texto)) return;
    dicho.add(texto);
    aviso.textContent = texto;
  };
  let reloj: ReturnType<typeof setTimeout> | undefined, voz: ReturnType<typeof setTimeout> | undefined;
  /** Por qué no se pudo. El mismo motivo dos veces seguidas también es un cambio: primero se vacía. */
  const decirElMotivo = (texto: string): void => {
    if (aviso.textContent !== texto || dicho.has(texto)) return decir(texto);
    aviso.textContent = "";
    voz = setTimeout(() => void (aviso.textContent = texto), RECIEN_PUESTA_MS);
  };
  /** El foco sigue en la tecla, o en la que tomó su lugar, si nadie lo llevó a otro lado. */
  const seguir = (quedan: number): void => {
    const suyo = document.activeElement === casa || document.activeElement === document.body;
    if (suyo && !enfocarElPrimeroQueSeVe(app.frozen ? ["#mundo-sigue:not([data-otro])"] : [tecla]) && quedan > 0) return void (reloj = setTimeout(() => seguir(quedan - 1), BUSCAR_MS));
    casa.removeAttribute("tabindex");
    casa.style.borderRadius = "";
  };
  const terminar = (): void => {
    // Hay frenos que llegan antes de apagar la tecla (la lista de una campaña que cambió, por ejemplo): sin nada dicho, también se oyen.
    if ((dicho.size || escrito) && !app.frozen) {
      const motivo = elMotivo();
      if (motivo) decirElMotivo(motivo);
    }
    dicho = new Set();
    huboToque = escrito = false;
    if (!conFoco) return;
    conFoco = false;
    seguir(VECES);
  };
  const mirar = (): void => {
    if (!enCurso()) return terminar();
    if (!tecla.disabled) return;
    if (document.activeElement === tecla) {
      conFoco = true;
      casa.tabIndex = -1;
      casa.style.borderRadius = getComputedStyle(tecla).borderRadius;
      casa.focus({ preventScroll: true });
    }
    const dice = tecla.textContent?.trim() ?? "";
    // Que ya se guardó lo dice el aviso de la lista cerrada, que llega enseguida.
    if (dice === antes || dice === t("txConfirmed")) return;
    decir(PASOS.some((p) => t(p) === dice) ? t("txSending") : dice);
  };
  const mo = new MutationObserver(mirar);
  mo.observe(tecla, { attributes: true, attributeFilter: ["disabled"], childList: true, characterData: true, subtree: true });
  const loEscrito = new MutationObserver(() => void (escrito ||= huboToque));
  for (const e of document.querySelectorAll("#seal-status, #red-estado")) loEscrito.observe(e, { attributes: true, attributeFilter: ["class", "style"], childList: true, characterData: true, subtree: true });
  // El toque termina en el mismo instante en que se escribe por qué no se pudo: se mira cuando ya está escrito.
  const dejarDeOir = alCambiarElToqueDeSellar(() => {
    if (seTocoSellar()) {
      antes = tecla.textContent?.trim() ?? "";
      huboToque = true;
      clearTimeout(voz);
    }
    setTimeout(mirar, 0);
  });
  return () => {
    mo.disconnect();
    loEscrito.disconnect();
    clearTimeout(reloj);
    clearTimeout(voz);
    dejarDeOir();
  };
}

function siNoPudoSeguir(aviso: HTMLElement): () => void {
  let voz: ReturnType<typeof setTimeout> | undefined, foco: ReturnType<typeof setTimeout> | undefined;
  /** El botón se apagó con el toque y soltó el foco: vuelve a él, o a la tecla que lo reemplaza, si la persona no está en otra cosa. */
  const volver = (quedan: number): void => {
    if (document.activeElement !== document.body || enfocarElPrimeroQueSeVe(["#btn-draw", "#mundo-sigue:not([data-otro])"]) || quedan <= 0) return;
    foco = setTimeout(() => volver(quedan - 1), BUSCAR_MS);
  };
  const alFallar = (e: Event): void => {
    const { detail, sigueSolo } = e as EventoError;
    // Lo del sellado lo dice `alSellar`, y la línea de la grabación ya se lee sola.
    if (!detail || document.getElementById("draw-status")?.textContent?.trim() !== detail) return;
    clearTimeout(voz);
    clearTimeout(foco);
    voz = setTimeout(() => {
      // La espera en grande lo muestra y lo dice ella.
      if (e.defaultPrevented) return;
      document.dispatchEvent(new Event("tinkazo:destapar"));
      if (!sigueSolo) volver(VECES);
      // Vacía primero: el mismo motivo dos veces seguidas también es un cambio.
      aviso.textContent = "";
      voz = setTimeout(() => void (aviso.textContent = detail), RECIEN_PUESTA_MS);
    }, 0);
  };
  document.addEventListener("tinkazo:error", alFallar);
  return () => {
    document.removeEventListener("tinkazo:error", alFallar);
    clearTimeout(voz);
    clearTimeout(foco);
  };
}
