import { t } from "../../i18n";
import type { Pace } from "../../state";
import { etiquetaDelRitmo } from "../duracion";
import { esCelular } from "../mandar";
import { boton, nodo } from "./piezas";
import { tx } from "./textos";
import type { Ventana } from "./ventana";

/**
 * Lo que vive en Detalles con la lista sellada (#773): que lo vean en su celular, las bases, los premios pagados, pasar a Oficial, la
 * duración, el sello y el registro. Cada azulejo dice lo mismo que el botón de siempre y lo toca: los de la página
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
  /** Con su dibujo va en un cuadro. Sin él, chico y abajo. */
  ico?: string;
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

/** La duración elegida, con lo que dura ahora y su número pegado a la unidad. */
const elRitmo = (): string => {
  const r = ritmo();
  return r?.value ? etiquetaDelRitmo(r.value as Pace).replace(/(\d+) (s|min)/, "$1\u00a0$2") : "";
};

/**
 * Lo que sirve en cada momento, y nada más (#854). La lista cerrada está en Tu gente, copiar y el correo en Compartir, cambiar la lista en
 * Otro sorteo, la música y la vibración en Sonido, y opinar en Ayuda.
 */
const AZULEJOS: readonly Azulejo[] = [
  { id: "mundo-invitar", de: "btn-invitar", ico: "celular", cuando: "siempre", dice: () => t("jvInvitar") },
  // Donde no se puede invitar, el código para verlo en vivo.
  { id: "mundo-en-vivo", de: "btn-ver-en-vivo", ico: "qr", cuando: "salio", si: () => !seOfrece($("btn-invitar")) },
  // Las bases son para otra persona: en el celular se mandan, y en la compu se copian para pegarlas en la invitación.
  { id: "mundo-bases-mandar", de: "btn-rules-mandar", ico: "bases", cuando: "antes", si: esCelular, seQueda: true },
  { id: "mundo-bases-copiar", de: "btn-rules", ico: "bases", cuando: "antes", si: () => !esCelular(), seQueda: true },
  { id: "mundo-ver-pagos", de: "pagos-box", ico: "regalo", cuando: "salio", dice: () => tx("pagos") },
  { id: "mundo-oficial", de: "btn-pasar-oficial", ico: "oficial", cuando: "salio", dice: () => t("switchToLive"), seQueda: true },
  { id: "mundo-ritmo", de: "pace", ico: "contador", cuando: "antes", seQueda: true, dice: () => tx("ritmo", { ritmo: elRitmo() }) },
  // Para quien quiere comprobar cómo se guardó: chicos, en una línea.
  { id: "mundo-sello", de: "btn-sello-espera", cuando: "siempre", dice: () => t("selloVer") },
  { id: "mundo-registro", de: "btn-registro", cuando: "salio" },
];

export function montarDetallesDespues(detalles: Ventana, azulejos: HTMLElement, op: { mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void; verPagos: () => void; alCerrar: () => void; signal: AbortSignal }): DetallesDespues {
  const caja = nodo("div", "mu-azulejos mu-de-despues"), numero = nodo("p", "mu-numero-del-sorteo"), chicos = nodo("div", "mu-enlaces mu-chicos");
  caja.id = "mundo-azulejos-despues";
  detalles.cuerpo.prepend(numero);
  azulejos.prepend(caja);
  azulejos.after(chicos);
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
    const b = boton(a.ico ? "mu-azulejo" : "", a.ico, a.id);
    b.append(nodo("b"));
    b.addEventListener("click", () => tocar(a));
    (a.ico ? caja : chicos).append(b);
    return [a, b] as const;
  });

  function pintar(): void {
    const { sellado, revelado } = estado;
    caja.hidden = chicos.hidden = !sellado;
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
    if (!detalles.cuerpo.contains(pregunta)) op.mover(pregunta, detalles.cuerpo, chicos);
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
