import { getLang, onLangChange, t } from "../i18n";
import { MAX_WINNERS } from "../protocol/select";
import { topeDeGanadores } from "../stellar/config";

/**
 * Cuántos ganan: un contador con menos y más, pegado al premio, que dice Gana 1 o Ganan 3.
 *
 * La persona nunca escribe un número. Los botones cambian de a uno. Los atajos 3, 5 y 10 salen después del primer toque en
 * más, para que nadie toque diez veces y para que quien sortea uno no los vea nunca. El campo
 * escondido `#nw` sigue siendo la única fuente de verdad, como `#prize`: el sello, el resumen, las bases y el borrador
 * lo leen con `ganadoresPedidos()`. `#nw-valor` muestra esa cantidad y los botones solo la cambian mediante el campo.
 *
 * Hasta el 16 de noviembre de 2026 era un campo numérico dentro del pliegue. Salió de ahí porque varios premios de un
 * mismo evento se pueden sortear juntos, y el contador evita teclear en un celular.
 *
 * Dos topes, y no son lo mismo. El que se **ofrece** es el de la red (`topeDeGanadores`): el contrato de testnet de hoy
 * admite 32, y el sitio no ofrece lo que la red devolvería como error. El que se **acepta al leer** es el del protocolo
 * (`MAX_WINNERS`): un sorteo ya sellado con más de lo que esta compilación ofrece (se retoma desde el historial) tiene
 * que leerse tal cual, no recortado.
 *
 * Lo que decide qué número queda es una función pura aparte (`acotar`), para probarla sin pantalla.
 */

/** Los atajos, en el orden en que se ven. */
export const ATAJOS: readonly number[] = [3, 5, 10];

/** El rótulo del contador con uno y con varios, en el sorteo y en el stand. */
const ROTULOS: readonly (readonly [string, string])[] = [
  ["winnersUno", "winners"],
  ["standSaleUno", "standSalen"],
];

/** Los atajos que caben en un tope. */
export const atajosHasta = (tope: number): number[] => ATAJOS.filter((a) => a <= tope);

/**
 * Un entero entre 1 y `tope`, también para valores viejos o escritos por otro código: vacío, letras, un decimal (`3.7`
 * es 3), un negativo o `1e2` (100). Nunca devuelve algo que no sea un número válido.
 */
export function acotar(valor: unknown, tope: number = MAX_WINNERS): number {
  const crudo = typeof valor === "number" ? valor : Number(String(valor ?? "").trim());
  if (!Number.isFinite(crudo)) return 1;
  return Math.max(1, Math.min(Math.floor(crudo), Math.max(1, tope)));
}

const campo = (): HTMLInputElement | null => {
  const el = document.getElementById("nw");
  return el instanceof HTMLInputElement ? el : null;
};
const atajos = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("#nw-atajos button[data-n]")];
const boton = (id: string): HTMLButtonElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLButtonElement ? el : null;
};

/** La lista se está sellando o ya está sellada (`cerrarLista`). */
let cerrado = false;
/** El modo Orden de turnos fija la cantidad a la de la lista (`fijarGanadores`). */
let fijo = false;
/** Una campaña de empresa fija la cantidad a la de sus premios firmados (`fijarPorCampana`): la sala no acepta otra. */
let deCampana = false;
/** El modo stand (`ponerContadorDelStand`): el contador se llama Cuántos salen y el tope es la lista de la ronda. */
let enElStand = false;
/** Ya se tocó más (o la cantidad vino puesta en más de uno): los atajos están a la vista y no se van al bajar a uno. */
let conAtajos = false;
/** Cuántas líneas tiene la lista ahora (`lineasDeLaLista`, desde `renderNames`). */
let lineas = 0;

/**
 * Cuántos ganadores se piden, ya acotado: lo que leen el sello, el sorteo, el resumen y las bases. Sin el campo (la
 * página de verificación no lo tiene) es 1. Acota al tope del protocolo, no al de la red: ver arriba.
 */
export function ganadoresPedidos(): number {
  return acotar(campo()?.value);
}

/**
 * Lo que se ofrece: el tope de la red y, con una lista que ya se puede sortear, además sus líneas. Con tres nombres no se
 * piden diez ganadores: se sellaban tres y la pantalla decía diez. Antes de tener dos nombres la cantidad se elige igual,
 * y el stand espera a la lista. Con la cantidad fija (turnos, una campaña) manda lo que ya se decidió.
 */
const topeAhora = (): number =>
  enElStand || (lineas >= 2 && !fijo && !deCampana) ? Math.max(1, Math.min(lineas, topeDeGanadores())) : topeDeGanadores();

/**
 * Lo que muestra el contador: lo pedido sin pasar de la lista, que es lo que se va a sellar. Lo pedido (`#nw`) no se
 * toca, y si la lista vuelve a crecer, vuelve a lo pedido.
 */
const mostrado = (): number => (fijo || deCampana ? ganadoresPedidos() : Math.min(ganadoresPedidos(), topeAhora()));

/**
 * Lo mismo que dice el contador: cuántos ganan con la lista de ahora. Lo leen los campos de premio por lugar y la línea
 * del cupo, para no ofrecer el 5.º premio con tres nombres en la lista. El sello sigue leyendo `ganadoresPedidos()` y
 * lo acota a la lista él mismo.
 */
export const ganadoresMostrados = (): number => mostrado();

/**
 * El aviso de que cambió lo que muestra el contador sin que cambie lo pedido (la lista creció o se achicó). Va por el
 * campo `#nw`, pero no es `change`: lo pedido no cambió, así que el borrador y el resumen no tienen nada que guardar.
 */
export const CAMBIO_MOSTRADO = "tinkazo:ganadores-mostrados";

/**
 * El número y su palabra en el orden del idioma, en el documento y no solo a la vista: "Gana 1" y "1 winner". Así lo leen
 * el lector de pantalla y quien copia. Solo mueve los nodos si el orden no es el del idioma.
 */
function ordenarElContador(): void {
  const valor = document.getElementById("nw-valor");
  const rotulo = document.getElementById("nw-etiqueta");
  const dice = valor?.parentElement;
  if (!valor || !rotulo || !dice || rotulo.parentElement !== dice) return;
  const numeroPrimero = getLang() === "en";
  const yaEsta = !!(valor.compareDocumentPosition(rotulo) & Node.DOCUMENT_POSITION_FOLLOWING) === numeroPrimero;
  if (!yaEsta) dice.replaceChildren(...(numeroPrimero ? [valor, " ", rotulo] : [rotulo, " ", valor]));
}

/** El número visible, el atajo elegido y los botones que se pueden tocar con el tope que corresponde. */
function sincronizar(): void {
  ordenarElContador();
  const tope = topeAhora();
  const actual = mostrado();
  // En el stand el contador aparece cuando la ronda se puede empezar: con menos de dos nombres sería un control sin uso.
  const control = document.getElementById("ganadores-control");
  if (control && enElStand) control.hidden = lineas < 2;
  const visible = document.getElementById("nw-valor");
  if (visible) visible.textContent = String(actual);
  // Gana 1, Ganan 3. En el stand, Sale 1, Salen 3. Con otro rótulo puesto (el del orden de turnos), no se toca.
  const rotulo = document.getElementById("nw-etiqueta");
  const par = ROTULOS.find((r) => r.includes(rotulo?.dataset.i ?? ""));
  if (rotulo && par) {
    rotulo.dataset.i = par[actual === 1 ? 0 : 1];
    rotulo.textContent = t(rotulo.dataset.i);
  }
  // Una cantidad que puso el modo de turnos no es un toque en más: los atajos no salen por eso.
  if (actual > 1 && !fijo) conAtajos = true;
  const grupo = document.getElementById("nw-atajos");
  if (grupo) grupo.hidden = !conAtajos || !atajosHasta(tope).length;
  const bloqueado = cerrado || fijo || deCampana;
  for (const b of atajos()) {
    const n = Number(b.dataset.n);
    b.hidden = n > tope;
    b.disabled = bloqueado;
    b.setAttribute("aria-pressed", String(n === actual));
  }
  const menos = boton("nw-menos");
  const mas = boton("nw-mas");
  if (menos) menos.disabled = bloqueado || actual <= 1;
  if (mas) mas.disabled = bloqueado || actual >= tope;
}

/** Escribe la cantidad en el campo escondido y refleja el cambio en el contador y los atajos. No avisa con un evento. */
export function ponerGanadores(n: number): void {
  const el = campo();
  if (!el) return;
  el.value = String(acotar(n));
  sincronizar();
}

function aplicarBloqueo(): void {
  const el = campo();
  if (el) el.disabled = cerrado || fijo || deCampana;
  sincronizar();
}

/** Bloquea o libera el contador y los atajos juntos (la lista se está sellando o ya está sellada: `cerrarLista`). */
export function bloquearGanadores(si: boolean): void {
  cerrado = si;
  aplicarBloqueo();
}

/**
 * En el modo Orden de turnos la cantidad es la de la lista y no se toca (`src/ui/turnos.ts`): el contador y los atajos
 * quedan bloqueados aunque la lista esté abierta. Al apagar el modo vuelven, salvo que la lista esté cerrada.
 */
export function fijarGanadores(si: boolean): void {
  fijo = si;
  aplicarBloqueo();
}

/**
 * Una campaña de empresa fija la cantidad de ganadoras a la de sus premios (`campana-pasar.ts`): el contador y los atajos
 * quedan bloqueados, y apagar el modo de turnos no los suelta. Se apaga al sellar, al soltar el sello y al olvidar la campaña.
 */
export function fijarPorCampana(si: boolean): void {
  deCampana = si;
  aplicarBloqueo();
  // La lista se vuelve a pintar (participants.ts): con la cantidad fijada, lo que se dice de ella cambia (issue 624).
  campo()?.dispatchEvent(new CustomEvent(CAMPANA_FIJA));
}

/** El aviso de que una campaña fijó o soltó la cantidad, en el campo de cuántos ganan. */
export const CAMPANA_FIJA = "tinkazo:campana-fija";

/** Si la cantidad está fija por una campaña. */
export const fijoPorCampana = (): boolean => deCampana;

/** El aviso del tope, solo cuando un valor anterior lo superaba y bajó. El stand no lo tiene: su tope es la lista. */
function avisarTope(si: boolean): void {
  const nota = document.getElementById("nw-nota");
  if (!nota) return;
  const ver = si && !enElStand;
  nota.textContent = ver ? t("winnersTope").replace("{n}", String(topeDeGanadores())) : "";
  nota.hidden = !ver;
}

/**
 * Cuántas líneas tiene la lista ahora. La llama `renderNames` cada vez que la lista cambia: mueve el tope y, en el
 * stand, muestra o esconde el contador.
 */
export function lineasDeLaLista(n: number): void {
  const antes = mostrado();
  lineas = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  sincronizar();
  if (mostrado() !== antes) campo()?.dispatchEvent(new CustomEvent(CAMBIO_MOSTRADO));
}

/**
 * El contador del modo stand: Cuántos salen, desde 1 y con el tope en la lista de la ronda. El stand no sortea con
 * premio ni habla de ganar: sus rondas dicen quién salió. La cantidad sigue en el mismo campo escondido (`#nw`), así
 * que el sello de la ronda, la elección del juego y el resumen la leen sin enterarse. Lo pedido se respeta en cada
 * ronda: con la lista más corta muestra y saca las que hay, y si vuelve a crecer, vuelve a lo pedido.
 *
 * Es de un solo sentido: salir del stand recarga la página, y el borrador (`participants.ts`) repone el valor y el
 * rótulo de siempre. Llamarlo otra vez no hace nada.
 */
export function ponerContadorDelStand(): void {
  if (enElStand) return;
  enElStand = true;
  const rotulo = document.getElementById("nw-etiqueta");
  if (rotulo) {
    rotulo.dataset.i = "standSalen";
    rotulo.textContent = t("standSalen");
  }
  const grupo = document.getElementById("nw-atajos");
  if (grupo) {
    grupo.dataset.iAria = "standSalenAtajos";
    grupo.setAttribute("aria-label", t("standSalenAtajos"));
  }
  avisarTope(false);
  ponerGanadores(1);
}

let montado = false;

/**
 * Arma el contador y los atajos: pone los límites de la red, cambia la cantidad solo con botones y refleja en pantalla
 * los valores que ponen el borrador, un sello retomado o el modo de turnos. Se llama una vez al cargar.
 */
export function montarGanadores(): void {
  const el = campo();
  if (!el || montado) return;
  montado = true;
  const tope = topeDeGanadores();
  el.min = "1";
  el.max = String(tope);
  el.step = "1";
  let avisado = false;
  const recortar = (): void => {
    const n = Number(el.value);
    avisado = Number.isFinite(n) && n > tope;
    if (avisado) el.value = String(tope);
    avisarTope(avisado);
    sincronizar();
  };
  // Los valores que llegan por código se acotan igual: el campo escondido no se escribe a mano.
  el.addEventListener("input", recortar);
  el.addEventListener("change", () => {
    const hubo = avisado;
    el.value = String(acotar(el.value, tope));
    avisarTope(hubo);
    sincronizar();
  });
  const elegir = (n: number): void => {
    if (el.disabled) return;
    ponerGanadores(n);
    avisado = false;
    avisarTope(false);
    // Lo escuchan el borrador y el resumen de Sellar la lista.
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  // Menos y más parten de lo que se ve: con la lista más corta que lo pedido, no de lo pedido.
  boton("nw-menos")?.addEventListener("click", () => elegir(Math.max(1, mostrado() - 1)));
  boton("nw-mas")?.addEventListener("click", () => elegir(Math.min(topeAhora(), mostrado() + 1)));
  document.getElementById("nw-atajos")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-n]");
    if (!b) return;
    elegir(Number(b.dataset.n));
  });
  onLangChange(() => {
    avisarTope(avisado);
    ordenarElContador();
  });
  sincronizar();
}
