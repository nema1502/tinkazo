import { t } from "../../i18n";
import { isMuted } from "../../sound";
import { quedanPremios } from "../lo-que-sigue";
import { nodo, unCuadro } from "./piezas";
import { tx } from "./textos";
import type { Ventana } from "./ventana";

/**
 * Lo que vive en Detalles con la lista sellada (#773). Cada uno dice lo mismo que el botón de siempre y lo toca: los de la página siguen
 * donde estaban, escondidos, con sus ids y su lógica de cuándo se ofrecen.
 */
export interface DetallesDespues {
  pintar(sellado: boolean, revelado: boolean): void;
}

/** `show`: mientras falte uno. Con todos los premios a la vista, cómo se ve y cómo suena ya no sirve. */
type Cuando = "siempre" | "antes" | "salio" | "show";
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
  el !== null && el.style.display !== "none" && !el.matches('[hidden], :disabled, [aria-disabled="true"], a:not([href])');

/** La duración elegida, como la dice su selector: con lo que dura ahora (`../duracion.ts`). */
const elRitmo = (): string => {
  const r = $("pace") as HTMLSelectElement;
  return `${t("paceLabel")}: ${r.options[r.selectedIndex]?.text}`;
};

/**
 * Lo que sirve en cada momento, y nada más (#854): en cuadros lo que se usa, y chico, en una línea, lo que casi nadie busca. La lista
 * cerrada está en Tu gente y opinar en Ayuda.
 */
const AZULEJOS: readonly Azulejo[] = [
  { id: "mundo-invitar", de: "btn-invitar", ico: "celular", cuando: "siempre", dice: () => t("jvInvitar") },
  // Donde no se puede invitar, el código para verlo en vivo.
  { id: "mundo-en-vivo", de: "btn-ver-en-vivo", ico: "qr", cuando: "salio", si: () => !seOfrece($("btn-invitar")) },
  // Las bases son para otra persona: se mandan. Copiarlas, para pegarlas en la invitación, va abajo.
  { id: "mundo-bases-mandar", de: "btn-rules-mandar", ico: "bases", cuando: "antes", seQueda: true },
  { id: "mundo-ver-pagos", de: "pagos-box", ico: "regalo", cuando: "salio", dice: () => tx("pagos") },
  { id: "mundo-oficial", de: "btn-pasar-oficial", ico: "oficial", cuando: "salio", dice: () => t("switchToLive"), seQueda: true },
  // Para quien quiere comprobar cómo se guardó: chicos, en una línea.
  { id: "mundo-sello", de: "btn-sello-espera", cuando: "siempre", dice: () => t("selloVer") },
  { id: "mundo-registro", de: "btn-registro", cuando: "salio" },
  // Cómo se ve y cómo suena el show que falta. Con el sonido apagado la música no suena: no hay qué elegir.
  { id: "mundo-musica", de: "btn-music", cuando: "show", si: () => !isMuted(), seQueda: true },
  { id: "mundo-vibrar", de: "btn-vibrar", cuando: "show", seQueda: true },
  { id: "mundo-bases-copiar", de: "btn-rules", cuando: "antes", seQueda: true },
  { id: "mundo-para-compartir", de: "btn-compartir", cuando: "show", seQueda: true },
  { id: "mundo-ritmo", de: "pace", cuando: "antes", dice: elRitmo, seQueda: true },
  // El mensaje con quienes ganaron, para pegarlo o por correo: Compartir manda la foto y el enlace.
  { id: "mundo-copiar", de: "btn-copy", cuando: "salio", seQueda: true },
  { id: "mundo-correo", de: "btn-email", cuando: "salio" },
  // Otro sorteo sigue sin quienes ganaron. Por acá se vuelve a la lista, con Devolver a la lista. Si la tecla ya lo hace, no va.
  { id: "mundo-otra-lista", de: "btn-again-nueva", cuando: "salio", si: () => !$("btn-again-nueva")?.matches(".primary") },
];

export function montarDetallesDespues(detalles: Ventana, azulejos: HTMLElement, op: { mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void; verPagos: () => void; alCerrar: () => void; signal: AbortSignal }): DetallesDespues {
  const numero = nodo("p", "mu-numero-del-sorteo"), chicos = nodo("div", "mu-enlaces mu-chicos");
  detalles.cuerpo.prepend(numero);
  azulejos.after(chicos);
  // Si no se pueden copiar las bases, el texto queda a la vista para copiarlo a mano: va acá, que es donde se mira.
  op.mover($("rules-text"), detalles.cuerpo);
  let estado = { sellado: false, revelado: false };

  const tocar = (a: Azulejo): void => {
    if (!a.seQueda) {
      void detalles.cerrar(true);
      if (a.de === "pagos-box") return op.verPagos();
      op.alCerrar();
    }
    const suyo = $(a.de);
    if (suyo instanceof HTMLSelectElement) {
      // La duración: un toque pasa a la que sigue.
      suyo.selectedIndex = (suyo.selectedIndex + 1) % suyo.options.length;
      suyo.dispatchEvent(new Event("change", { bubbles: true }));
    } else suyo?.click();
    if (!a.seQueda) return;
    pintar();
    // Copiadas dura un momento en el botón de siempre: acá también se lee, y vuelve.
    for (const ms of [80, 1800]) setTimeout(pintar, ms);
  };
  const botones = AZULEJOS.map((a) => {
    const b = unCuadro(a.id, a.ico ?? "", () => tocar(a));
    (a.ico ? azulejos : chicos).append(b);
    return [a, b] as const;
  });

  function pintar(): void {
    const { sellado, revelado } = estado;
    chicos.hidden = !sellado;
    detalles.caja.toggleAttribute("data-sellado", sellado);
    // El número del sorteo, para anotarlo o sacarle una foto.
    const id = $("wait-id"), dice = sellado && id?.style.display !== "none" ? (id?.textContent ?? "") : "";
    numero.hidden = !dice;
    if (numero.textContent !== dice) numero.textContent = dice;
    const toca: Record<Cuando, boolean> = { siempre: true, antes: !revelado, salio: revelado, show: !revelado || quedanPremios() };
    for (const [a, b] of botones) {
      const suyo = $(a.de), va = sellado && toca[a.cuando] && (a.si?.() ?? true) && seOfrece(suyo);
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
