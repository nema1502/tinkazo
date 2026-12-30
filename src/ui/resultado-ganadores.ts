import { esc } from "../dom";
import { T, getLang, t } from "../i18n";
import { paraMostrar } from "../equipos/etiquetas";
import { modesVisible } from "../modos/bandera";
import { isTurnOrder } from "../modos/turnos";
import { nombreDePersona, salieronVariasVeces } from "../participaciones";
import { app } from "../state";
import { caraHtml } from "./cara-de-persona";
import { htmlDeTurnos } from "./lista-de-turnos";
import { premioDeLugarEn, vaConNumero } from "./lugares-de-meta";

/**
 * Los ganadores en la página del resultado (`#winner-cards`).
 *
 * Hasta seis, una tarjeta amarilla cada uno, con su cara, como siempre: es lo que se lee desde el fondo y lo que
 * recorren los auditores. Con más (el contrato admite hasta 300) las tarjetas no sirven: trescientas tarjetas de 130 px son una
 * página de 39.000 px, y la gente que busca su nombre no la recorre. Entonces el primero queda en su tarjeta grande (es
 * el primer premio, como en el cartel del juego) y los demás van en una lista numerada de renglones cortos, en columnas
 * donde hay lugar (el proyector) y de a uno en el celular, cada uno con su «No está» al lado.
 *
 * El HTML se arma acá, sin tocar el documento, para probarlo sin pantalla. Solo la pregunta de «No está» mira el sorteo a la vista. También viven acá el botón de «No está», su
 * pregunta y el cambio de uno a otra; lo que pasa al confirmar (sortear de nuevo ese premio) lo hace quien llama (`draw.ts`).
 */

/** Hasta cuántos ganadores se muestran cada uno en su tarjeta. Con más, el primero en tarjeta y los demás en lista. */
export const MAX_TARJETAS = 6;

export interface DatosDeGanadores {
  names: readonly string[];
  winners: readonly number[];
  prize: string;
  /** Queda con quién volver a sortear: cada ganador ofrece «No está». */
  reemplazo: boolean;
  /** Cada línea como la leyó la sala en el juego (`paraMostrar`): de ahí sale la cara. Sin esto, del nombre de la tarjeta. */
  enElJuego?: readonly string[];
  /**
   * ¿La lista se lee por persona? Es la lectura ya calculada por quien llama con `seCuentaPorPersona`, no la
   * bandera de los modos: con ella se muestra el nombre sin la marca de la línea sellada y se avisa quién salió
   * varias veces. Quien decide a quién se saca con «No está» usa otra cosa y no pasa por acá.
   */
  porPersona?: boolean;
  /** Una ronda del stand: nadie gana, salen personas. Solo cambia el título de la lista de más de seis. */
  stand?: boolean;
  /**
   * Con los lugares de a uno, los lugares (desde cero) que la sala ya vio (`lugaresVistos`, issue #630). Con premios
   * distintos se ven del último al primero, así que no son siempre los primeros: cada uno va con su número de lugar, y
   * No está con el suyo. Sin esto, todos.
   */
  visibles?: readonly number[];
  /** Es una tanda de un evento de la v3: nunca es un orden de turnos, aunque salgan todos (`modos/turnos.ts`). */
  deUnEvento?: boolean;
}

/**
 * El botón «No está» de un ganador; describe a quién se refiere con su nombre (`wn-<k>`). En un renglón de la lista va el
 * corto («No está»): el de la tarjeta («¿No está? Sortear de nuevo») no entra al lado del nombre.
 */
export const botonAusente = (k: number, corto = false): string => {
  const clave = corto ? "ausenteBtnCorto" : "ausenteBtn";
  return `<button class="ausente-btn" type="button" data-ausente aria-describedby="wn-${k}" data-i="${clave}">${esc(t(clave))}</button>`;
};

/**
 * De quién es la pregunta y qué se sortea de nuevo: con varios ganadores a la vista, "su premio" no dice cuál. Quien salió más de
 * una vez se va con todos sus premios, igual que al confirmar (`newDraw`). Mientras falte salir alguno se nombra solo el que se tocó.
 */
export function preguntaDeNoEsta(k: number): string {
  const { frozen, drawn } = app, persona = modesVisible() ? nombreDePersona : (n: string): string => n;
  const quien = drawn?.winners[k], linea = frozen?.names[quien ?? -1];
  if (!frozen || !drawn || quien === undefined || linea === undefined) return t("ausenteQ");
  const faltan = (drawn.revelados ?? drawn.winners.length) < drawn.winners.length;
  const suyos = faltan ? [k] : drawn.winners.flatMap((i, p) => (persona(frozen.names[i] ?? "") === persona(linea) ? [p] : []));
  const cuales = [...new Set(suyos.map((p) => (premioDeLugarEn(frozen.prize, p + 1) ?? frozen.prize).trim()).filter(Boolean))];
  return T[getLang()].ausenteDe(persona(paraMostrar(frozen.names)[quien] ?? linea), suyos.length, cuales.join(", "));
}

const preguntaAusente = (k: number): string =>
  `<p class="ausente-q">${esc(preguntaDeNoEsta(k))}</p>` +
  `<button class="ausente-btn si" type="button" data-ausente-si data-i="ausenteSi">${esc(t("ausenteSi"))}</button>` +
  `<button class="ausente-btn" type="button" data-ausente-no data-i="ausenteNo">${esc(t("ausenteNo"))}</button>`;

/**
 * Un toque en «No está» (de una tarjeta o de un renglón): pide confirmación en el mismo lugar, porque un clic de más
 * frente a la sala no puede borrar al ganador de la pantalla. «Sí» llama a `alConfirmar` con el premio `k`; «Cancelar»
 * vuelve al botón, con el texto que le corresponde a su lugar.
 */
export function alTocarAusente(e: Event, alConfirmar: (k: number) => void): void {
  const b = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button");
  const caja = b?.closest<HTMLElement>(".ausente");
  if (!b || !caja) return;
  const k = Number(caja.dataset.k);
  if (b.dataset.ausenteSi !== undefined) {
    alConfirmar(k);
    return;
  }
  const preguntar = b.dataset.ausente !== undefined;
  caja.innerHTML = preguntar ? preguntaAusente(k) : botonAusente(k, caja.closest(".winner-fila") !== null);
  // El foco va a "Cancelar": con él en "Sí", dos Enter seguidos borraban al ganador.
  caja.querySelector<HTMLButtonElement>(preguntar ? "[data-ausente-no]" : "[data-ausente]")?.focus({ preventScroll: true });
}

/** ¿Alcanzan las tarjetas o van en lista? */
export const enLista = (cuantos: number): boolean => cuantos > MAX_TARJETAS;

/** El nombre como se muestra: si la lista se lee por persona (`porPersona`, la lectura que ya calculó quien llama), el de la persona, sin el sufijo de la línea sellada. */
function nombreParaMostrar(d: DatosDeGanadores, k: number): string {
  const sellado = d.names[d.winners[k] as number] ?? "";
  // Lo sellado no cambia: es solo cómo se lee, y lo decide la misma regla que la cuenta (`seCuentaPorPersona`).
  return (d.porPersona ?? true) ? nombreDePersona(sellado) : sellado;
}

/**
 * Lo que se lleva el ganador `k`: con un premio por lugar, el de su lugar (`k + 1`, en el orden que dio el sorteo), o
 * "" si ese lugar quedó sin premio. Sin lugares, el premio sellado entero, el mismo para todos, como siempre.
 */
const premioDe = (d: DatosDeGanadores, k: number): string => premioDeLugarEn(d.prize, k + 1) ?? d.prize;

/** `varios`: hay más de un ganador a la vista. */
function tarjeta(d: DatosDeGanadores, k: number, varios: boolean): string {
  const name = nombreParaMostrar(d, k);
  const premio = premioDe(d, k);
  // Con varios y un premio por lugar, el lugar va delante con su rótulo («2.º premio: Termo»). Con un premio para todos, el
  // premio va una sola vez, arriba de las tarjetas (`htmlDeGanadores`), y cada una lleva su número delante del nombre:
  // pegado detrás («Termo #2») se leía como el termo número dos.
  const porLugar = varios && premioDeLugarEn(d.prize, k + 1) !== null;
  const lleva = porLugar
    ? `${vaConNumero(d.prize, premio) ? "" : `<span>${esc(T[getLang()].prizeLugar(k + 1))}:</span> `}${esc(premio)}`
    : `<span data-i="winsPrize">${esc(t("winsPrize"))}</span> ${esc(premio)}`;
  const tag = premio && (porLugar || !varios) ? `<p class="winner-prize">${lleva}</p>` : "";
  // «Premio 8» ya trae el suyo, que cuenta en el orden en que salen: al lado del lugar serían dos números distintos.
  const numero = varios && !(porLugar && vaConNumero(d.prize, premio)) ? `<span class="winner-lugar">${k + 1}</span>` : "";
  return `<div class="winner-card" style="transform: rotate(${k % 2 ? 1.5 : -1.5}deg)">${numero}
        ${caraHtml(name, 128, undefined, d.enElJuego?.[d.winners[k] as number])}
        <div>
          <p class="winner-name" id="wn-${k}">${esc(name)}</p>
          ${tag}
          ${d.reemplazo ? `<div class="ausente" data-k="${k}">${botonAusente(k)}</div>` : ""}
        </div>
      </div>`;
}

/**
 * Un renglón de la lista: su número, su nombre (con el id que lee `aria-describedby` del botón) y «No está». Con un
 * premio por lugar, el de ese lugar va debajo del nombre; sin lugares, el premio de todos va una vez arriba de la lista.
 */
function fila(d: DatosDeGanadores, k: number): string {
  const name = nombreParaMostrar(d, k);
  const premio = premioDeLugarEn(d.prize, k + 1);
  const nombre = `<span class="winner-name" id="wn-${k}">${esc(name)}</span>`;
  // El nombre queda en su propio elemento, como siempre: lo que lo busca en la página lo encuentra igual.
  const quien = premio ? `<span class="winner-fila-quien">${nombre}<span class="winner-fila-premio">${esc(premio)}</span></span>` : nombre;
  return `<li class="winner-fila" value="${k + 1}">
        <span class="winner-num" aria-hidden="true">${premio && vaConNumero(d.prize, premio) ? "" : `#${k + 1}`}</span>
        ${quien}
        ${d.reemplazo ? `<div class="ausente" data-k="${k}">${botonAusente(k, true)}</div>` : ""}
      </li>`;
}

/**
 * Las tarjetas, o la tarjeta del primero y debajo la lista de los demás. Los ids (`wn-<k>`) y los `data-k` son los de
 * siempre, con `k` desde cero en el orden de los premios: «No está» sortea de nuevo el premio `k`. Si el sorteo es un
 * orden de turnos (`isTurnOrder`), es la lista de turnos de `lista-de-turnos.ts`: «Turno 1 ... Turno N» desde el primero,
 * sin tarjeta grande, sin «Se lleva» y sin «No está».
 */
export function htmlDeGanadores(d: DatosDeGanadores): string {
  // Con más de ocho turnos, «Mandar el orden» va también arriba de la lista: el de abajo queda.
  if (!d.deUnEvento && isTurnOrder(d.names.length, d.winners.length, d.prize)) {
    const f = app.frozen;
    const clave = f ? `${f.listHash}:${f.round}` : "";
    return htmlDeTurnos(d.names, d.winners, { avisar: true, clave, sinSufijos: d.porPersona ?? true, copiarArriba: d.winners.length > 8 });
  }
  // Los lugares a la vista, de menor a mayor: cada uno con su número de lugar de verdad.
  const ks = d.visibles
    ? [...new Set(d.visibles)].filter((k) => k >= 0 && k < d.winners.length).sort((a, b) => a - b)
    : d.winners.map((_, k) => k);
  const n = ks.length;
  const aLaVista = new Set(ks);
  // Quien tiene varias participaciones puede salir más de una vez: abajo de los ganadores, con cuáles premios. Solo con
  // los lugares que ya se vieron: los que faltan no se adelantan.
  const varias = salieronVariasVeces(d.names, d.winners, d.porPersona ?? true)
    .map((v) => ({ ...v, puestos: v.puestos.filter((p) => aLaVista.has(p)) }))
    .filter((v) => v.puestos.length > 1)
    .map((v) => `<p class="again-note veces">${esc(T[getLang()].salioVarias(v.nombre, v.puestos.length, v.puestos))}</p>`)
    .join("");
  // «Cada quien se lleva» solo con un premio para todos: con premios por lugar, cada tarjeta o cada renglón dice el suyo.
  const porLugar = premioDeLugarEn(d.prize, 1) !== null;
  const premio =
    d.prize && !porLugar ? `<p class="winner-prize winner-lista-premio"><span>${esc(t("winnersCadaUno"))}</span> ${esc(d.prize)}</p>` : "";
  const varios = n > 1;
  if (!enLista(n)) return (varios ? premio : "") + ks.map((k) => tarjeta(d, k, varios)).join(" ") + varias;
  const [primero = 0, ...resto] = ks;
  return (
    tarjeta(d, primero, varios) +
    `<h3 class="winner-lista-t" id="winner-lista-t">${esc(t(d.stand ? "standOtros" : "winnersOtros").replace("{n}", String(n - 1)))}</h3>${premio}` +
    `<ol class="winner-lista" aria-labelledby="winner-lista-t" start="${(resto[0] ?? 1) + 1}">${resto.map((k) => fila(d, k)).join("")}</ol>` +
    varias
  );
}

/** Cuántos nombres dice el lector al abrirse la lista de quienes ganaron. Los demás se recorren en ella. */
const SE_DICEN = 10;

/**
 * Lo que el lector dice al abrirse la escena de quien ganó, todo en su nombre: qué pasó, quiénes son y lo demás. La lista no se lee sola,
 * y en la página de atrás, que está tapada (`lo-tapado.ts`), ya no se oye nada.
 */
export function decirEscena(raiz: HTMLElement, que: string, quienes: readonly string[], ...ademas: (string | null | undefined)[]): void {
  const faltan = quienes.length - SE_DICEN;
  raiz.setAttribute("aria-label", [que, ...quienes.slice(0, SE_DICEN), faltan > 0 && t("standYMas").replace("{n}", String(faltan)), ...ademas].filter(Boolean).join(", "));
}
