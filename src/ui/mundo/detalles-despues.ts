import { enEnsayo } from "../../ensayo-modo";
import { t } from "../../i18n";
import type { Pace } from "../../state";
import { duracionDicha } from "../duracion";
import { boton, nodo } from "./piezas";
import { tx } from "./textos";
import type { Ventana } from "./ventana";

/**
 * Lo que vive en Detalles con la lista sellada (#773): la lista cerrada, las bases, el sello, el registro, que lo vean en su
 * celular, cambiar la lista, pasar a Oficial y cómo se ve el show. Cada azulejo dice lo mismo que el botón de siempre y lo toca: los de la página
 * siguen donde estaban, escondidos, con sus ids y su lógica de cuándo se ofrecen.
 */
export interface DetallesDespues {
  pintar(sellado: boolean, revelado: boolean): void;
}

type Cuando = "siempre" | "antes" | "salio";
interface Azulejo {
  id: string;
  /** El botón de la página. */
  de: string;
  ico: string;
  cuando: Cuando;
  /** Lo que dice, si no es lo que dice el de siempre. */
  dice?: () => string;
  /** Si además hace falta algo para ofrecerlo. */
  si?: () => boolean;
  /** Cambia algo y se queda: los demás cierran Detalles y siguen. */
  seQueda?: boolean;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
/** Se ofrece en la página: ni escondido ni apagado. Un enlace se apaga quedándose sin a dónde ir. */
const seOfrece = (el: HTMLElement | null): el is HTMLElement =>
  el !== null && el.style.display !== "none" && !el.hidden && !(el instanceof HTMLButtonElement && el.disabled) && el.getAttribute("aria-disabled") !== "true" && !(el instanceof HTMLAnchorElement && !el.hasAttribute("href"));
const ritmo = (): HTMLSelectElement | null => $("pace") as HTMLSelectElement | null;

/** La duración elegida, con lo que dura ahora: la del selector se escribió al abrir la página, sin saber la gente ni los premios. */
const elRitmo = (): string => {
  const o = ritmo()?.selectedOptions[0];
  return o ? (o.textContent ?? "").replace(/\d+ s$/, duracionDicha(o.value as Pace).replace(" ", "\u00a0")) : "";
};

const AZULEJOS: readonly Azulejo[] = [
  { id: "mundo-lista-cerrada", de: "btn-sala-sellada", ico: "candado", cuando: "siempre", dice: () => tx("listaCerrada") },
  { id: "mundo-invitar", de: "btn-invitar", ico: "celular", cuando: "siempre", dice: () => t("jvInvitar") },
  { id: "mundo-bases-mandar", de: "btn-rules-mandar", ico: "bases", cuando: "antes", seQueda: true },
  { id: "mundo-bases-copiar", de: "btn-rules", ico: "copiar", cuando: "antes", seQueda: true },
  { id: "mundo-sello", de: "btn-sello-espera", ico: "candado", cuando: "siempre", dice: () => t("selloVer") },
  { id: "mundo-registro", de: "btn-registro", ico: "registro", cuando: "salio" },
  { id: "mundo-copiar", de: "btn-copy", ico: "copiar", cuando: "salio", seQueda: true },
  { id: "mundo-correo", de: "btn-email", ico: "correo", cuando: "salio" },
  { id: "mundo-en-vivo", de: "btn-ver-en-vivo", ico: "qr", cuando: "salio" },
  { id: "mundo-ver-pagos", de: "pagos-box", ico: "regalo", cuando: "salio", dice: () => tx("pagos") },
  { id: "mundo-oficial", de: "btn-pasar-oficial", ico: "oficial", cuando: "salio", dice: () => t("switchToLive"), seQueda: true },
  { id: "mundo-otra-lista", de: "btn-again-nueva", ico: "lista", cuando: "salio" },
  { id: "mundo-musica", de: "btn-music", ico: "volumen", cuando: "siempre", seQueda: true },
  { id: "mundo-ritmo", de: "pace", ico: "contador", cuando: "antes", seQueda: true, dice: () => tx("ritmo", { ritmo: elRitmo() }) },
  { id: "mundo-para-compartir", de: "btn-compartir", ico: "ampliar", cuando: "siempre", seQueda: true },
  { id: "mundo-vibrar", de: "btn-vibrar", ico: "celular", cuando: "siempre", seQueda: true },
  // El final del ejemplo guiado: quien lo hizo para entender cómo se usa sigue por acá.
  { id: "mundo-como", de: "ens-como", ico: "ayuda", cuando: "salio", si: enEnsayo },
  { id: "mundo-opinar", de: "feedback-fin", ico: "opinar", cuando: "salio" },
];

export function montarDetallesDespues(detalles: Ventana, op: { mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void; verPagos: () => void; alCerrar: () => void; signal: AbortSignal }): DetallesDespues {
  const caja = nodo("div", "mu-azulejos mu-de-despues"), numero = nodo("p", "mu-numero-del-sorteo");
  caja.id = "mundo-azulejos-despues";
  detalles.cuerpo.prepend(numero, caja);
  // Si no se pueden copiar las bases, el texto queda a la vista para copiarlo a mano: va acá, que es donde se mira.
  op.mover($("rules-text"), detalles.cuerpo);
  let estado = { sellado: false, revelado: false };

  const tocar = (a: Azulejo): void => {
    if (a.de === "pagos-box") {
      void detalles.cerrar(true);
      return op.verPagos();
    }
    if (a.de === "pace") {
      const r = ritmo();
      if (!r) return;
      r.selectedIndex = (r.selectedIndex + 1) % r.options.length;
      r.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      if (!a.seQueda) {
        void detalles.cerrar(true);
        op.alCerrar();
      }
      $(a.de)?.click();
    }
    if (!a.seQueda) return;
    pintar();
    // Copiadas dura un momento en el botón de siempre: acá también se lee, y vuelve.
    for (const ms of [80, 1800]) setTimeout(pintar, ms);
  };
  const botones = AZULEJOS.map((a) => {
    const b = boton("mu-azulejo", a.ico, a.id);
    b.append(nodo("b"));
    b.addEventListener("click", () => tocar(a));
    caja.append(b);
    return [a, b] as const;
  });

  function pintar(): void {
    const { sellado, revelado } = estado;
    caja.hidden = !sellado;
    detalles.caja.toggleAttribute("data-sellado", sellado);
    if (!sellado) {
      numero.hidden = true;
      return;
    }
    // El número del sorteo, para anotarlo o sacarle una foto.
    const id = $("wait-id"), dice = id?.style.display !== "none" ? (id?.textContent ?? "") : "";
    numero.hidden = !dice;
    if (numero.textContent !== dice) numero.textContent = dice;
    for (const [a, b] of botones) {
      const suyo = $(a.de), va = (a.cuando === "siempre" || (a.cuando === "salio") === revelado) && (a.si?.() ?? true) && seOfrece(suyo);
      b.hidden = !va;
      const p = b.firstElementChild, texto = va ? (a.dice?.() ?? suyo?.textContent?.trim() ?? "") : "";
      if (p && p.textContent !== texto) p.textContent = texto;
    }
  }
  // Pasar a Oficial pregunta antes, al lado de su botón (`../pasar-a-oficial.ts`), que acá no se ve: la pregunta se hace en Detalles,
  // también cuando el toque fue en la escena de quien ganó, que se cierra con él. Se oye en la página, después de su propio toque.
  document.addEventListener("click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("#btn-pasar-oficial, #pasar-oficial-confirma-quedar") : null, pregunta = $("pasar-oficial-confirma");
    if (!b || !pregunta) return;
    if (pregunta.hidden) {
      // Se queda: vuelve el azulejo, con el foco.
      pintar();
      return $("mundo-oficial")?.focus({ preventScroll: true });
    }
    if (!detalles.cuerpo.contains(pregunta)) op.mover(pregunta, detalles.cuerpo, caja.nextSibling);
    if (!detalles.abierta()) {
      op.alCerrar();
      detalles.abrir();
    }
    $("pasar-oficial-confirma-quedar")?.focus({ preventScroll: true });
    pregunta.scrollIntoView?.({ block: "nearest" });
  }, { signal: op.signal });

  return {
    pintar(sellado, revelado) {
      estado = { sellado, revelado };
      pintar();
    },
  };
}
