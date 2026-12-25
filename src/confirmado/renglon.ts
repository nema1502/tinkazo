/**
 * El renglón de después del resultado (#849): uno solo, arriba de la tecla, con su equis, que vale como Ahora no. Una vez por semana como
 * mucho y tres en total. No sale en la demostración, el ensayo ni el stand, ni donde haya otra cosa que hacer primero.
 */
import "./tarjeta.css";
import "./renglon.css";
import { sinGrabar } from "../ensayo-modo";
import { onLangChange } from "../i18n";
import { app } from "../state";
import { ponerBajoLaCabecera } from "../ui/bajo-la-cabecera";
import { boton, equis, pin } from "./dibujos";
import { decirAhoraNo, marcar, marcasDe, RENGLONES, vaElRenglon } from "./marcas";
import { quienEstaAdentro } from "./pagina";
import { AVISO, preguntar } from "./seguir";
import type { Quien } from "./servicio";
import { tx } from "./textos";

const ID = "cf-renglon";

const seVe = (x: Element | null): boolean => x instanceof HTMLElement && !x.hidden && x.style.display !== "none" && x.textContent?.trim() !== "";
/** Falta guardar o pagar, algo no salió, o ya hay otra línea: eso va antes. */
const hayOtraCosa = (): boolean =>
  document.getElementById("in-premio") !== null || document.querySelector(".mu-nota:not(:empty), #tecla .txstatus.bad:not(:empty)") !== null ||
  ["#mundo-lado-pagar", "#mundo-lado-verpagos", "#mundo-lado-guardar"].some((id) => document.querySelector(id) !== null) ||
  ["pendiente", "aprobar", "error", "recuperar", "guardando"].includes(document.getElementById("grab-estado")?.dataset.grabacion ?? "") ||
  (seVe(document.getElementById("pagos-box")) && document.querySelector("#pagos-box .gan-est:is(.pendiente, .vencido, .sin-consulta)") !== null);

/** Con menos alto que esto, el renglón taparía a quien ganó. */
export const ALTO_MINIMO = 600;

/** El resultado se cerró y no queda nada pendiente, tampoco un premio por sortear de nuevo. Con el resultado en duda, lo que toca es revisarlo. */
const seCerroBien = (): boolean => app.frozen !== null && app.drawn !== null && app.drawn.noCoincide !== true && !app.drawn.ausentes?.length && !sinGrabar() && !hayOtraCosa();

/** El que está puesto: de qué sorteo y de quién es, y cómo se escribe de nuevo si cambia el idioma. */
let puesto: { sorteo: unknown; persona: string; escribir: () => void } | null = null, oyendo = false;
/** Es de después de ese resultado y de esa persona: con la lista siguiente, o con otra cuenta, se va. */
function oir(): void {
  if (oyendo) return;
  oyendo = true;
  document.addEventListener("tinkazo:paso", () => puesto && app.frozen !== puesto.sorteo && sacarElRenglon());
  document.addEventListener("tinkazo:sesion", () => puesto && quienEstaAdentro()?.persona !== puesto.persona && sacarElRenglon());
  onLangChange(() => puesto?.escribir());
}

export function sacarElRenglon(): void {
  puesto = null;
  document.getElementById(ID)?.remove();
}

/** Mira si va, le pregunta al servicio y lo pone. Nunca lanza ni dice nada si no va. */
export async function ofrecerElRenglon(q: Quien): Promise<void> {
  if (document.getElementById(ID) || innerHeight < ALTO_MINIMO || !seCerroBien() || !vaElRenglon(q.persona)) return;
  const sorteo = app.drawn, r = await preguntar(q);
  // Quien ya la verificó no tiene más renglones. A quien la tiene en marcha se le vuelve a preguntar recién en otra semana.
  if (r.tipo === "visto" && r.visto.estado !== "nada") marcar(q.persona, r.visto.estado === "lista" ? { veces: RENGLONES } : { ultima: Date.now() });
  // Mientras contestaba, la persona pudo empezar otro sorteo.
  if (r.tipo !== "visto" || r.visto.estado !== "nada" || !r.visto.hay || r.visto.frenado || app.drawn !== sorteo || !seCerroBien() || document.getElementById(ID)) return;
  const linea = document.createElement("div");
  linea.id = ID;
  linea.className = "cf-renglon";
  linea.setAttribute("role", "group");
  const frase = document.createTextNode("");
  const dice = boton("cf-r-va", frase, () => void import("./ventana").then((m) => m.abrirVentana(q, "que")).catch(() => undefined));
  dice.prepend(pin());
  const no = boton("cf-r-no", equis(), () => {
    decirAhoraNo(q.persona);
    sacarElRenglon();
    document.dispatchEvent(new Event(AVISO));
    document.querySelector<HTMLElement>("#mundo-sigue, #btn-again-nueva")?.focus({ preventScroll: true });
  });
  const escribir = (): void => {
    linea.setAttribute("aria-label", tx("t"));
    frase.data = tx("renglon");
    no.setAttribute("aria-label", tx("no"));
  };
  escribir();
  linea.append(dice, no);
  oir();
  puesto = { sorteo: app.frozen, persona: q.persona, escribir };
  marcar(q.persona, { veces: (marcasDe(q.persona).veces ?? 0) + 1, ultima: Date.now() });
  ponerBajoLaCabecera(linea, true);
}
