import { getLang, t } from "../../i18n";
import { topeDeGanadores } from "../../stellar/config";
import { ganadoresPedidos, ponerGanadores } from "../ganadores";
import { abrir, latir, viajar, medir } from "../movimiento";
import { leerRecientes, nombrarElAvisoCon, opciones, premiosDeLaReserva, premiosQueSalieron, primerLugarQueNoEntra, recortar, reponerLugares, sugeridos } from "../premios";
import { anotarRecorte, ganabanAntes, loRecortado } from "./recorte";

/**
 * Los premios de la mesa (#626, parte 1a): un renglón por premio, cada uno con su contador. Tres termos y una bici son dos
 * renglones, Termo con Ganan 3 y Bici con Gana 1, que dicen lo que la gente piensa. El de arriba es el primer lugar, el mayor,
 * y la sala ve los lugares del último al primero: la bici sale primero y el termo del primer lugar, al final (#630).
 *
 * Los renglones no guardan nada propio: **escriben en lo que ya existe**. Cada renglón se repite tantas veces como gana, y esa
 * lista de lugares va a lo de siempre: la cantidad al campo escondido `#nw`, el primer lugar al cuadro de siempre `#prize` y los
 * demás a los campos de cada lugar (`#prize-lugares`), con `reponerLugares`. Así el sello, el borrador, el resumen y el aviso de
 * largo los leen como siempre. Si todos los lugares dicen lo mismo se sella como el premio único de siempre.
 *
 * Cada renglón: el premio, y al lado el menos, Gana N y el más. Al tocar el más salen los atajos 3, 5 y 10, que se van al salir
 * del renglón. Con más de un renglón, el menos en 1 es el tacho: Sacar, con Deshacer. El que acaba de llegar a 1 se ve apagado
 * una pausa corta y recién después se vuelve el tacho, así los toques seguidos para bajar no se llevan el premio. Un botón que se
 * apaga con el foco adentro se lo pasa a su vecino: nadie con teclado queda fuera. Con más de un renglón, Gana va solo en
 * el primero y los de abajo muestran el número solo, como en una tabla. Sumar premio aparece cuando el primero ya tiene
 * nombre. Con dos renglones o más, Ordenar muestra Subir y Bajar en cada uno, y Alt con las flechas los mueve sin abrir nada.
 *
 * Lo que decide qué se escribe vive arriba, sin página, para probarlo. Nada de esto decide quién gana.
 */

/* ---------------------------------------------------------------- sin página */

/** Lo que los renglones escriben en la página. */
export interface PlanDeLasFilas {
  /** Cuántos ganan: uno por lugar. Va a `#nw`. */
  ganadores: number;
  /** El premio del cuadro de siempre (`#prize`). */
  primero: string;
  /** Los premios del 2.º lugar en adelante (`#prize-lugares`). Vacíos cuando todos los lugares dicen lo mismo. */
  lugares: string[];
  /** Todos los lugares dicen lo mismo: se sella como un premio único. */
  iguales: boolean;
}

/** Un premio como se compara: sin espacios en las puntas ni repetidos adentro. */
const comparable = (s: string): string => s.trim().replace(/\s+/g, " ");

/** De los lugares a lo que se escribe en la página. Sin lugares es un premio sin escribir, como el cuadro vacío. */
export function planDeLasFilas(filas: readonly string[]): PlanDeLasFilas {
  const lista = filas.length > 0 ? filas : [""];
  const [primero = ""] = lista;
  const iguales = lista.every((f) => comparable(f) === comparable(primero));
  return {
    ganadores: lista.length,
    primero,
    lugares: lista.slice(1).map((f) => (iguales ? "" : f)),
    iguales,
  };
}

/**
 * Los lugares que corresponden a lo que ya está escrito en la página (un borrador, la demo, el sorteo que sigue): `cuantos`.
 * Con los lugares del 2.º en adelante vacíos, todos se llevan el premio del cuadro de siempre.
 */
export function filasDeLoEscrito(primero: string, resto: readonly string[], cuantos: number): string[] {
  const n = Math.max(1, Math.floor(Number.isFinite(cuantos) ? cuantos : 1));
  const otros = Array.from({ length: n - 1 }, (_, i) => resto[i] ?? "");
  if (otros.every((p) => p.trim() === "")) return Array.from({ length: n }, () => primero);
  return [primero, ...otros];
}

/** Cuántos lugares se pueden tener: uno por persona y nunca más que lo que admite la red. Al menos uno. */
export const topeDeFilas = (personas: number, red: number): number => Math.max(1, Math.min(personas, red));

/** Los elementos con uno cambiado de lugar. Fuera de la lista, quedan como estaban. */
export function moverFila<T>(filas: readonly T[], de: number, a: number): T[] {
  if (de === a || de < 0 || a < 0 || de >= filas.length || a >= filas.length) return [...filas];
  const out = [...filas];
  const [fila] = out.splice(de, 1);
  out.splice(a, 0, fila as T);
  return out;
}

/**
 * Los lugares (contando desde 0) que no entran en lo que se sella (160 bytes). Con premios distintos, el primero que queda
 * fuera. Con todos iguales es un solo texto: si no entra, no entra ninguno.
 */
export function filasQueNoEntran(filas: readonly string[], lang: "es" | "en"): number[] {
  const plan = planDeLasFilas(filas);
  const fuera = primerLugarQueNoEntra([plan.primero, ...plan.lugares], lang);
  if (fuera === null) return [];
  return plan.iguales ? filas.map((_, i) => i) : [fuera - 1];
}

/** Un renglón de los premios: su premio y cuántos ganan con él. La clave lo sigue al moverlo, sacarlo y deshacer. */
export interface Renglon {
  clave: string;
  premio: string;
  cuantos: number;
}

/** Los lugares de los renglones, en orden: cada renglón se repite tantas veces como gana. */
export function lugaresDe(renglones: readonly Pick<Renglon, "premio" | "cuantos">[]): string[] {
  return renglones.flatMap((r) => Array.from({ length: Math.max(1, Math.floor(r.cuantos)) }, () => r.premio));
}

/** Cuántos ganan en total. */
export const totalDe = (renglones: readonly Pick<Renglon, "cuantos">[]): number => renglones.reduce((s, r) => s + Math.max(1, Math.floor(r.cuantos)), 0);

/**
 * Lo escrito en la página, en renglones: los lugares seguidos que dicen lo mismo van juntos. Tres termos y una bici son dos
 * renglones. Sin nada escrito, un renglón vacío con todos los ganadores.
 */
export function renglonesDeLosLugares(lugares: readonly string[]): Array<Pick<Renglon, "premio" | "cuantos">> {
  const out: Array<Pick<Renglon, "premio" | "cuantos">> = [];
  for (const lugar of lugares.length > 0 ? lugares : [""]) {
    const ultimo = out[out.length - 1];
    if (ultimo && comparable(ultimo.premio) === comparable(lugar)) ultimo.cuantos++;
    else out.push({ premio: lugar, cuantos: 1 });
  }
  return out;
}

/** El renglón (desde 0) en el que cae un lugar (desde 0). */
export function renglonDelLugar(renglones: readonly Pick<Renglon, "cuantos">[], lugar: number): number {
  let hasta = 0;
  for (let i = 0; i < renglones.length; i++) {
    hasta += Math.max(1, Math.floor(renglones[i]?.cuantos ?? 1));
    if (lugar < hasta) return i;
  }
  return Math.max(0, renglones.length - 1);
}

/**
 * El primer renglón vacío (desde 0) cuando hay otros escritos, o `null`. Un renglón vacío entre premios escritos no se sella:
 * lo que se sella filtra los lugares vacíos. Si todos están vacíos es el sorteo sin premio de siempre, y vale.
 */
export function filaSinEscribir(filas: readonly string[]): number | null {
  if (filas.length < 2 || filas.every((f) => f.trim() === "")) return null;
  const i = filas.findIndex((f) => f.trim() === "");
  return i < 0 ? null : i;
}

/** Lo que frena en los premios: la clave del texto que lo dice y su número. */
export interface FrenoDeLasFilas {
  clave: "momFrenoPersonas" | "momFrenoRed" | "momFrenoPersonasBajar" | "momFrenoRedBajar" | "momFrenoLargo" | "momFrenoVacio";
  n: number;
}

/**
 * Lo que no deja sellar desde los premios, de lo más grave a lo menos: más ganadores que personas o que lo que admite la red, un
 * premio que no entra en lo que se sella y un renglón vacío entre premios escritos. `null` si nada frena. Los números de lo que
 * frena son de los renglones, como se ven. Si sobran ganadores pero no renglones, lo que destraba es bajar un contador (con un
 * solo renglón no hay premio para sacar): el texto lo dice así.
 */
export function frenoDeLosRenglones(renglones: readonly Pick<Renglon, "premio" | "cuantos">[], personas: number, red: number, lang: "es" | "en"): FrenoDeLasFilas | null {
  const total = totalDe(renglones);
  const tope = topeDeFilas(personas, red);
  if (personas >= 2 && total > tope) {
    const bajar = renglones.length <= tope;
    if (red < personas) return { clave: bajar ? "momFrenoRedBajar" : "momFrenoRed", n: red };
    return { clave: bajar ? "momFrenoPersonasBajar" : "momFrenoPersonas", n: personas };
  }
  const [fuera] = filasQueNoEntran(lugaresDe(renglones), lang);
  if (fuera !== undefined) return { clave: "momFrenoLargo", n: renglonDelLugar(renglones, fuera) + 1 };
  const vacia = filaSinEscribir(renglones.map((r) => r.premio));
  if (vacia !== null) return { clave: "momFrenoVacio", n: vacia + 1 };
  return null;
}

/** Lo mismo, con los lugares uno por uno (la forma de antes): cada lugar es un renglón de un ganador. */
export function frenoDeLasFilas(filas: readonly string[], personas: number, red: number, lang: "es" | "en"): FrenoDeLasFilas | null {
  return frenoDeLosRenglones(
    filas.map((premio) => ({ premio, cuantos: 1 })),
    personas,
    red,
    lang,
  );
}

/** Lo que dice el contador de un renglón: Gana 1, Ganan 3, o el número solo en los de abajo cuando hay más de uno. */
export function textoDelContador(cuantos: number, i: number, renglones: number, tx: (clave: "momGanaUno" | "momGanaN") => string): string {
  if (renglones >= 2 && i > 0) return String(cuantos);
  return cuantos === 1 ? tx("momGanaUno") : tx("momGanaN").replace("{n}", String(cuantos));
}

/* ---------------------------------------------------------------- pantalla */

/** Lo que la mesa le pide a los renglones. */
export interface FilasDePremios {
  /** Vuelve a leer los premios de la página (el borrador, la demo, el sorteo que sigue). Solo baja cuántos ganan si no entran. */
  cargar(personas?: number): void;
  /** Pinta los renglones, los contadores y Sumar premio según cuántas personas hay. */
  pintar(personas: number): void;
  /** Cuántos ganan en total. */
  cuantas(): number;
  /** Lo escrito en cada lugar, en orden (un renglón con Ganan 3 son tres lugares). */
  textos(): string[];
  /** Los renglones como se ven: premio y cuántos ganan. */
  renglones(): Array<Pick<Renglon, "premio" | "cuantos">>;
  /** Lo que no deja sellar, ya escrito para la pantalla, o `null`. */
  freno(personas: number): string | null;
  /** El renglón (desde 1) que hay que tocar para destrabar: el que frena, o el último si sobran ganadores. */
  renglonDelFreno(personas: number): number | null;
}

const campo = (id: string): HTMLInputElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el : null;
};

const llenar = (clave: string, datos: Record<string, string | number>): string =>
  Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(clave));

/** Lo que dice la página cuando no se pueden sumar más ganadores: cuántas personas hay, o hasta dónde llega la red. */
function textoDelTope(personas: number): string {
  const red = topeDeGanadores();
  return red < personas ? llenar("momHastaPremios", { n: red }) : llenar("momHayPersonas", { n: personas });
}

/** Escribe los renglones donde vive el dato: el primer lugar en `#prize`, cuántos ganan en `#nw` y los demás en su campo. Avisa como siempre. */
export function escribirLosRenglones(renglones: readonly Pick<Renglon, "premio" | "cuantos">[], prize: HTMLInputElement, nw: HTMLInputElement): void {
  const plan = planDeLasFilas(lugaresDe(renglones));
  prize.value = recortar(plan.primero);
  if (ganadoresPedidos() !== plan.ganadores) {
    ponerGanadores(plan.ganadores);
    nw.dispatchEvent(new Event("change", { bubbles: true }));
  }
  reponerLugares(plan.lugares);
  prize.dispatchEvent(new Event("input", { bubbles: true }));
  prize.dispatchEvent(new CustomEvent("tinkazo:premio"));
}

/** El id de la línea que dice que un premio trae un dato de una persona (`../premio-publico.ts`), la de siempre y la del renglón. */
const lineaPublicaDeSiempre = (lugar: number): string => `prize-publico-${lugar}`;
const lineaPublicaDelRenglon = (i: number): string => `momento-premio-${i}-publico`;

/**
 * Cuánto tiene que quedarse quieto el menos que acaba de llegar a 1 para volverse el tacho. Quien baja de Ganan 3 a Gana 1 con
 * toques seguidos no saca el premio con el toque de más: mientras dura la pausa el menos sigue siendo el menos, se ve apagado
 * (`aria-disabled`, que no le saca el foco) y el toque de más no hace nada y vuelve a esperar. Después se vuelve el tacho, que
 * saca, con Deshacer.
 */
export const PAUSA_DEL_TACHO_MS = 600;

/** Los atajos de la cantidad, como en el contador de siempre, con el nombre que oye el lector. */
const ATAJOS = [3, 5, 10] as const;
const ARIA_ATAJO: Readonly<Record<(typeof ATAJOS)[number], string>> = { 3: "winnersAtajo3", 5: "winnersAtajo5", 10: "winnersAtajo10" };

/**
 * Arma los renglones antes de `antesDe` (el campo del premio de siempre), y esconde lo que reemplazan: el cuadro de siempre con
 * sus sugerencias y el contador de cuántos ganan. El aviso de largo y el de pagar el premio quedan a la vista, debajo. Todo lo
 * que cambia en piezas que ya existían queda anotado en `deshacer`.
 */
export function armarLasFilas(antesDe: HTMLElement, deshacer: Array<() => void>): FilasDePremios {
  let siguienteClave = 1;
  const nuevaClave = (): string => `p${siguienteClave++}`;
  let filas: Renglon[] = [{ clave: nuevaClave(), premio: "", cuantos: 1 }];
  /** Los renglones mismos están escribiendo en la página: su aviso no los vuelve a leer. */
  let escribiendo = false;
  /** Cuántas personas hay en la lista, de la última vez que se pintó. */
  let personasAhora = 0;
  /** Con Ordenar tocado, cada renglón muestra Subir y Bajar. */
  let ordenando = false;
  /** El renglón cuyo más se tocó: muestra los atajos hasta que el foco sale de él. */
  let atajosDe: string | null = null;
  /** El renglón cuyo menos acaba de llegar a 1: se ve apagado y todavía no es el tacho, hasta que pase `PAUSA_DEL_TACHO_MS`. */
  let tachoQuieto: string | null = null;
  let relojDelTacho: ReturnType<typeof setTimeout> | null = null;

  const cab = document.createElement("div");
  cab.className = "momento-filas-cab";
  const ordenar = document.createElement("button");
  ordenar.type = "button";
  ordenar.className = "ghost mini momento-ordenar";
  ordenar.id = "momento-ordenar";
  ordenar.dataset.ico = "ordenar";
  ordenar.dataset.i = "momOrdenar";
  ordenar.textContent = t("momOrdenar");
  ordenar.dataset.iTitle = "momOrdenarAyuda";
  ordenar.title = t("momOrdenarAyuda");
  ordenar.setAttribute("aria-pressed", "false");
  ordenar.setAttribute("aria-describedby", "momento-ordenar-ayuda");
  const ayudaOrdenar = document.createElement("span");
  ayudaOrdenar.className = "sr-only";
  ayudaOrdenar.id = "momento-ordenar-ayuda";
  ayudaOrdenar.dataset.i = "momOrdenarAyuda";
  ayudaOrdenar.textContent = t("momOrdenarAyuda");
  cab.append(ayudaOrdenar);

  const lista = document.createElement("ol");
  lista.className = "momento-filas";
  lista.id = "momento-premios-filas";
  const ops = document.createElement("div");
  ops.className = "momento-filas-ops";
  const otro = document.createElement("button");
  otro.type = "button";
  otro.className = "ghost";
  otro.id = "momento-otro-premio";
  otro.dataset.ico = "mas";
  // A la vista, el más y Premio. El nombre entero lo oye el lector y sale al pasar el mouse.
  otro.dataset.i = "momMasPremio";
  otro.textContent = t("momMasPremio");
  otro.dataset.iAria = "momOtroPremio";
  otro.dataset.iTitle = "momOtroPremio";
  otro.setAttribute("aria-label", t("momOtroPremio"));
  otro.title = t("momOtroPremio");
  const tope = document.createElement("p");
  tope.className = "note";
  tope.id = "momento-premios-tope";
  // La región está siempre, vacía mientras no hay tope: así el lector dice el texto cuando llega. Escondida y mostrada ya con su
  // texto, no lo decía (#646).
  tope.setAttribute("role", "status");
  // Ordenar va al lado de Sumar premio: arriba de los renglones ocupaba una fila entera y empujaba la tecla fuera de la pantalla.
  ops.append(otro, ordenar, tope);
  // Lo que se sacó, con Deshacer, debajo de los renglones: queda hasta el próximo cambio en los premios, sin reloj. La región
  // está desde el principio, vacía, para que el lector la anuncie.
  const sacado = document.createElement("p");
  sacado.className = "note momento-sacado";
  sacado.id = "momento-premios-sacado";
  sacado.setAttribute("role", "status");
  const sacadoTexto = document.createElement("span");
  const deshacerSacar = document.createElement("button");
  deshacerSacar.type = "button";
  deshacerSacar.className = "ghost";
  deshacerSacar.id = "momento-premios-deshacer";
  deshacerSacar.dataset.ico = "volver";
  deshacerSacar.dataset.i = "standDeshacer";
  deshacerSacar.textContent = t("standDeshacer");
  deshacerSacar.hidden = true;
  sacado.append(sacadoTexto, deshacerSacar);
  /** El renglón que se sacó y dónde estaba, mientras se pueda deshacer. */
  let ultimoSacado: { i: number; fila: Renglon } | null = null;
  // Las sugerencias y los premios que ya se usaron, justo después del renglón vacío que tiene el foco.
  const sugeridas = document.createElement("div");
  sugeridas.className = "momento-sugeridos";
  sugeridas.id = "momento-premio-sugeridos";
  sugeridas.setAttribute("role", "group");
  sugeridas.hidden = true;
  antesDe.before(cab, lista, sacado, ops);

  // Lo que los renglones reemplazan: el cuadro de siempre con sus sugerencias y el contador. Siguen ahí, escondidos.
  const ocultos = [antesDe.querySelector<HTMLElement>(".premio-fila"), document.getElementById("prize-chips"), document.getElementById("ganadores-control")];
  for (const el of ocultos) {
    if (!el || el.hidden) continue;
    el.hidden = true;
    deshacer.push(() => {
      el.hidden = false;
    });
  }
  // El aviso de largo nombra el renglón que no entra, no su lugar: Bici debajo de tres termos es el premio 2, no el 4.
  // La pantalla del mundo los muestra en el orden en que salen, del último lugar al primero (`../mundo/premios-pagina.ts`).
  const comoSeVe = (n: number): number => (document.body.dataset.mundo === "1" ? filas.length + 1 - n : n);
  nombrarElAvisoCon((lugar) => comoSeVe(renglonDelLugar(filas, lugar - 1) + 1));
  deshacer.push(() => {
    nombrarElAvisoCon(null);
    anotarRecorte(null);
    if (relojDelTacho !== null) clearTimeout(relojDelTacho);
    cab.remove();
    lista.remove();
    sacado.remove();
    ops.remove();
  });

  const bloqueados = (): boolean => campo("nw")?.disabled === true || campo("prize")?.disabled === true;
  const entradas = (): HTMLInputElement[] => [...lista.querySelectorAll<HTMLInputElement>("input[data-fila]")];
  const items = (): HTMLLIElement[] => [...lista.querySelectorAll<HTMLLIElement>("li.momento-fila")];
  const indiceDe = (clave: string | undefined): number => filas.findIndex((f) => f.clave === clave);
  const elTope = (): number => topeDeFilas(personasAhora, topeDeGanadores());
  const lleno = (): boolean => personasAhora >= 2 && totalDe(filas) >= elTope();

  /** Escribe los renglones en la página: `#nw`, `#prize` y los campos de cada lugar, con los avisos de siempre. */
  function escribir(): void {
    const nw = campo("nw");
    const prize = campo("prize");
    if (!nw || !prize || bloqueados()) return;
    // La persona tocó los premios como los ve: lo recortado ya no vuelve.
    anotarRecorte(null);
    escribiendo = true;
    try {
      escribirLosRenglones(filas, prize, nw);
    } finally {
      escribiendo = false;
    }
    marcar();
  }

  /** Lo que cada renglón le dice al lector además de su nombre: si no entra (apunta a `#prize-largo`) y si trae un dato de una persona. */
  function marcar(): void {
    copiarAvisosPublicos();
    const fuera = new Set(filasQueNoEntran(lugaresDe(filas), getLang()).map((l) => renglonDelLugar(filas, l)));
    entradas().forEach((input, i) => {
      if (fuera.has(i)) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      const publica = document.getElementById(lineaPublicaDelRenglon(i + 1));
      const describe = [fuera.has(i) ? "prize-largo" : "", publica?.textContent ? publica.id : ""].filter(Boolean).join(" ");
      if (describe) input.setAttribute("aria-describedby", describe);
      else input.removeAttribute("aria-describedby");
    });
  }

  /** La línea de que el premio lo ven todos (`../premio-publico.ts`): cada renglón lleva la de su primer lugar. */
  function copiarAvisosPublicos(): void {
    let lugar = 1;
    filas.forEach((f, i) => {
      const linea = document.getElementById(lineaPublicaDelRenglon(i + 1));
      const texto = document.getElementById(lineaPublicaDeSiempre(lugar))?.textContent ?? "";
      if (linea && linea.textContent !== texto) linea.textContent = texto;
      lugar += f.cuantos;
    });
  }

  const boton = (clase: string, id: string, i: number): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `ghost momento-fila-paso ${clase}`;
    b.id = id;
    b.dataset.fila = String(i);
    return b;
  };

  /**
   * El botón con el foco que se acaba de apagar se lo pasa a su vecino: el más al menos, el menos al más, y si los dos están
   * apagados, al premio del renglón. Sumar premio, al último premio. Así nadie con teclado o lector queda fuera.
   */
  function pasarElFoco(antes: Element | null): void {
    if (!(antes instanceof HTMLButtonElement) || !antes.disabled) return;
    const enLaFila = (b: HTMLButtonElement | null | undefined): b is HTMLButtonElement => !!b && b.isConnected && !b.disabled;
    if (antes === otro) {
      const todas = entradas();
      todas[todas.length - 1]?.focus();
      return;
    }
    const li = antes.closest<HTMLLIElement>("li.momento-fila");
    if (!li || !lista.contains(li)) return;
    const vecino = antes.classList.contains("momento-mas") ? li.querySelector<HTMLButtonElement>(".momento-menos") : antes.classList.contains("momento-menos") ? li.querySelector<HTMLButtonElement>(".momento-mas") : null;
    if (enLaFila(vecino)) vecino.focus();
    else li.querySelector<HTMLInputElement>("input[data-fila]")?.focus();
  }

  /** Los textos de cada renglón, que dicen su lugar: cambian al mover, sacar, sumar o cambiar de idioma. */
  function rotular(): void {
    const conFoco = document.activeElement;
    const total = filas.length;
    const apagado = bloqueados();
    const sinLugar = lleno();
    items().forEach((li, i) => {
      const f = filas[i];
      if (!f) return;
      const input = li.querySelector<HTMLInputElement>("input[data-fila]");
      if (input) {
        input.setAttribute("aria-label", llenar("momPremioFila", { n: i + 1, total }));
        input.placeholder = t("prizePh");
        input.disabled = apagado;
      }
      const grupo = li.querySelector<HTMLElement>(".momento-contador");
      grupo?.setAttribute("aria-label", llenar("momGrupoPremio", { n: i + 1 }));
      const dice = li.querySelector<HTMLElement>(".momento-contador-n");
      const texto = textoDelContador(f.cuantos, i, total, (k) => t(k));
      if (dice && dice.textContent !== texto) dice.textContent = texto;
      const menos = li.querySelector<HTMLButtonElement>(".momento-menos");
      if (menos) {
        // El menos en 1 es el tacho, con más de un renglón: Sacar, con Deshacer. Con uno solo, apagado. Recién llegado a 1, una
        // pausa apagado a la vista, sin perder el foco, antes de volverse el tacho.
        const quieto = f.cuantos <= 1 && total > 1 && tachoQuieto === f.clave;
        const tacho = f.cuantos <= 1 && total > 1 && !quieto;
        menos.dataset.ico = tacho ? "borrar" : "menos";
        menos.setAttribute("aria-label", tacho ? llenar("momSacarPremioAria", { n: i + 1 }) : t("winnersMenos"));
        menos.title = menos.getAttribute("aria-label") ?? "";
        menos.disabled = apagado || (f.cuantos <= 1 && total <= 1);
        if (quieto && !apagado) menos.setAttribute("aria-disabled", "true");
        else menos.removeAttribute("aria-disabled");
        // El tacho lleva su palabra a la vista, debajo del dibujo y en 14 px: solo el tacho se ensancha lo que pida la palabra.
        const palabra = tacho ? t("momSacarCorto") : "";
        if (menos.textContent !== palabra) menos.textContent = palabra;
      }
      const mas = li.querySelector<HTMLButtonElement>(".momento-mas");
      if (mas) {
        mas.setAttribute("aria-label", t("winnersMas"));
        mas.title = t("winnersMas");
        mas.disabled = apagado || sinLugar;
      }
      const atajos = li.querySelector<HTMLElement>(".momento-atajos");
      if (atajos) {
        atajos.hidden = atajosDe !== f.clave || apagado;
        for (const b of atajos.querySelectorAll<HTMLButtonElement>("button[data-n]")) {
          const n = Number(b.dataset.n) as (typeof ATAJOS)[number];
          b.setAttribute("aria-label", t(ARIA_ATAJO[n] ?? "winnersAtajo3"));
          b.setAttribute("aria-pressed", String(f.cuantos === n));
          b.disabled = apagado || (personasAhora >= 2 && totalDe(filas) - f.cuantos + n > elTope());
        }
      }
      const subir = li.querySelector<HTMLButtonElement>(".momento-subir");
      const bajar = li.querySelector<HTMLButtonElement>(".momento-bajar");
      for (const [b, clave, deshabilitado] of [
        [subir, "momSubir", i === 0],
        [bajar, "momBajar", i >= total - 1],
      ] as const) {
        if (!b) continue;
        b.hidden = !ordenando || total < 2;
        b.textContent = t(clave);
        b.setAttribute("aria-label", llenar(clave === "momSubir" ? "momSubirAria" : "momBajarAria", { n: i + 1 }));
        b.disabled = apagado || deshabilitado;
      }
    });
    ordenar.hidden = total < 2;
    if (total < 2 && ordenando) ordenando = false;
    ordenar.setAttribute("aria-pressed", String(ordenando));
    ordenar.disabled = apagado;
    // Sumar premio aparece cuando el primero ya tiene nombre: con el renglón vacío no hay nada que sumar todavía.
    otro.hidden = comparable(filas[0]?.premio ?? "") === "" && total < 2;
    if (ultimoSacado !== null) escribirSacado(ultimoSacado);
    pasarElFoco(conFoco);
  }

  /** Vuelve a armar los renglones desde `filas`. */
  function dibujar(): void {
    lista.replaceChildren(
      ...filas.map((f, i) => {
        const li = document.createElement("li");
        li.className = "momento-fila";
        li.dataset.clave = f.clave;
        const premio = document.createElement("div");
        premio.className = "momento-fila-premio";
        premio.dataset.ico = "regalo";
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 60;
        input.autocomplete = "off";
        input.id = `momento-premio-${i + 1}`;
        input.dataset.fila = String(i);
        input.setAttribute("enterkeyhint", "next");
        input.value = f.premio;
        premio.append(input);
        // El contador del renglón: menos (o el tacho), cuántos ganan y más. Solo botones: nunca un número para escribir.
        const contador = document.createElement("div");
        contador.className = "momento-contador";
        contador.setAttribute("role", "group");
        const menos = boton("momento-menos solo-ico", `momento-premio-${i + 1}-menos`, i);
        // El número no se anuncia solo: el cambio lo dice `#sig-aviso` con el nombre del premio (`avisarCuantos`).
        const dice = document.createElement("output");
        dice.className = "momento-contador-n";
        const mas = boton("momento-mas solo-ico", `momento-premio-${i + 1}-mas`, i);
        mas.dataset.ico = "mas";
        contador.append(menos, dice, mas);
        const atajos = document.createElement("div");
        atajos.className = "momento-atajos";
        atajos.setAttribute("role", "group");
        atajos.dataset.iAria = "winnersAtajos";
        atajos.setAttribute("aria-label", t("winnersAtajos"));
        atajos.hidden = true;
        for (const n of ATAJOS) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ghost";
          b.dataset.n = String(n);
          b.dataset.fila = String(i);
          b.textContent = String(n);
          atajos.append(b);
        }
        const mueve = document.createElement("div");
        mueve.className = "momento-fila-mueve";
        const subir = boton("momento-subir", `momento-premio-${i + 1}-subir`, i);
        subir.dataset.ico = "arriba";
        subir.setAttribute("aria-keyshortcuts", "Alt+ArrowUp");
        const bajar = boton("momento-bajar", `momento-premio-${i + 1}-bajar`, i);
        bajar.dataset.ico = "abajo";
        bajar.setAttribute("aria-keyshortcuts", "Alt+ArrowDown");
        mueve.append(subir, bajar);
        const publica = document.createElement("p");
        publica.id = lineaPublicaDelRenglon(i + 1);
        publica.className = "note aviso-premio momento-fila-publico";
        publica.dataset.ico = "info";
        publica.setAttribute("role", "status");
        li.append(premio, contador, atajos, mueve, publica);
        return li;
      }),
    );
    rotular();
    marcar();
  }

  /** Dibuja con la medida de antes: los renglones que cambiaron de lugar viajan por su clave, nunca su número. */
  function dibujarViajando(): void {
    const antes = medir(items(), (li) => li.dataset.clave ?? "");
    dibujar();
    viajar(antes, items(), (li) => li.dataset.clave ?? "", { dura: 180 });
  }

  /** Anuncia, una vez, dónde quedó el renglón movido. */
  function anunciar(i: number): void {
    const aviso = document.getElementById("sig-aviso");
    if (!aviso) return;
    const premio = comparable(filas[i]?.premio ?? "");
    const datos = { premio, n: i + 1, total: filas.length };
    aviso.textContent = premio ? llenar("momFilaMovida", datos) : llenar("momFilaMovidaSola", datos);
  }

  /** Las flechas contra el borde no mueven nada: se dice que el renglón ya está arriba de todo o abajo de todo. */
  function avisarElBorde(i: number, paso: -1 | 1): void {
    const aviso = document.getElementById("sig-aviso");
    if (!aviso) return;
    const premio = comparable(filas[i]?.premio ?? "");
    const clave = paso < 0 ? (premio ? "momFilaYaPrimera" : "momFilaYaPrimeraSola") : premio ? "momFilaYaUltima" : "momFilaYaUltimaSola";
    const texto = llenar(clave, { premio });
    if (aviso.textContent !== texto) {
      aviso.textContent = texto;
      return;
    }
    aviso.textContent = "";
    setTimeout(() => {
      if (aviso.textContent === "") aviso.textContent = texto;
    }, 100);
  }

  /** Mueve un renglón un lugar (`paso`: -1 sube, 1 baja), lo escribe y lo anuncia. El foco sigue al renglón. */
  function moverRenglon(de: number, paso: -1 | 1, foco: "subir" | "bajar" | "premio"): void {
    const a = de + paso;
    if (!(de in filas) || bloqueados()) return;
    if (!(a in filas)) {
      avisarElBorde(de, paso);
      return;
    }
    filas = moverFila(filas, de, a);
    atajosDe = null;
    olvidarSacado();
    dibujarViajando();
    escribir();
    const destino = foco === "premio" ? `momento-premio-${a + 1}` : `momento-premio-${a + 1}-${foco}`;
    const el = document.getElementById(destino) as HTMLButtonElement | null;
    // En la punta el botón queda apagado: el foco va al otro, nunca se pierde.
    if (el && !el.disabled) el.focus();
    else document.getElementById(`momento-premio-${a + 1}-${foco === "subir" ? "bajar" : "subir"}`)?.focus();
    anunciar(a);
  }

  /** Saca un renglón, sin ventana para confirmar: se dice qué se sacó y el foco va a Deshacer. */
  function sacar(i: number): void {
    if (!(i in filas) || filas.length < 2 || bloqueados()) return;
    const fila = filas[i] as Renglon;
    atajosDe = null;
    filas = filas.filter((_, k) => k !== i);
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    anotarSacado(i, fila);
  }

  /** Dice una vez, con el nombre del premio, cuántos ganan ahora con él: el número solo no dice de qué premio es. */
  function avisarCuantos(i: number): void {
    const aviso = document.getElementById("sig-aviso");
    const f = filas[i];
    if (!aviso || !f) return;
    const premio = comparable(f.premio);
    const cuantos = textoDelContador(f.cuantos, 0, 1, (k) => t(k)).toLocaleLowerCase(getLang());
    aviso.textContent = premio ? llenar("momCuantosDe", { premio, cuantos }) : llenar("momCuantosDeN", { n: i + 1, cuantos });
  }

  /** El menos de `clave` acaba de llegar a 1: queda apagado a la vista la pausa entera, que cada toque de más vuelve a empezar. */
  function aquietarElTacho(clave: string): void {
    tachoQuieto = clave;
    if (relojDelTacho !== null) clearTimeout(relojDelTacho);
    relojDelTacho = setTimeout(() => {
      relojDelTacho = null;
      tachoQuieto = null;
      rotular();
    }, PAUSA_DEL_TACHO_MS);
  }

  /** Cambia cuántos ganan con un renglón. El número late hacia donde cambió. */
  function ponerCuantos(i: number, n: number): void {
    const f = filas[i];
    if (!f || bloqueados()) return;
    const libre = personasAhora >= 2 ? elTope() - (totalDe(filas) - f.cuantos) : Infinity;
    const nuevo = Math.max(1, Math.min(Math.floor(n), libre));
    if (nuevo === f.cuantos) return;
    const signo = nuevo > f.cuantos ? 1 : -1;
    f.cuantos = nuevo;
    olvidarSacado();
    rotular();
    escribir();
    pintarElTope(personasAhora);
    const dice = items()[i]?.querySelector<HTMLElement>(".momento-contador-n");
    if (dice) latir(dice, signo);
    avisarCuantos(i);
  }

  /** Lo que se sacó deja de poder deshacerse: hubo otro cambio en los premios. */
  function olvidarSacado(): void {
    ultimoSacado = null;
    if (sacadoTexto.textContent !== "") sacadoTexto.textContent = "";
    deshacerSacar.hidden = true;
  }

  function anotarSacado(i: number, fila: Renglon): void {
    ultimoSacado = { i, fila };
    escribirSacado(ultimoSacado);
    deshacerSacar.hidden = false;
    deshacerSacar.focus();
  }

  function escribirSacado(s: { i: number; fila: Renglon }): void {
    const premio = comparable(s.fila.premio);
    const texto = premio ? llenar("momSacado", { premio }) : llenar("momSacadoN", { n: s.i + 1 });
    if (sacadoTexto.textContent !== texto) sacadoTexto.textContent = texto;
  }

  deshacerSacar.addEventListener("click", () => {
    const s = ultimoSacado;
    if (!s || bloqueados()) return;
    // Si ya no entra (cambió el tope desde que se sacó), no se suma: se dice por qué.
    if (personasAhora >= 2 && totalDe(filas) + s.fila.cuantos > elTope()) {
      const aviso = document.getElementById("sig-aviso");
      if (aviso) aviso.textContent = textoDelTope(personasAhora);
      return;
    }
    const lugar = Math.min(Math.max(0, s.i), filas.length);
    filas = [...filas.slice(0, lugar), s.fila, ...filas.slice(lugar)];
    olvidarSacado();
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    entradas()[lugar]?.focus();
  });

  /** Las sugerencias del renglón vacío con el foco: los premios que se usaron antes, primero, y después los de siempre. */
  function sugerir(input: HTMLInputElement | null): void {
    if (input === null || input.value.trim() !== "" || input.disabled) {
      sugeridas.hidden = true;
      return;
    }
    const salieron = new Set(premiosQueSalieron().map((p) => comparable(p).toLocaleLowerCase()));
    const angosta = typeof matchMedia === "function" && matchMedia("(max-width: 899px)").matches;
    const todas = opciones(sugeridos(), leerRecientes());
    sugeridas.setAttribute("aria-label", t("momPremios"));
    sugeridas.replaceChildren(
      ...(angosta ? todas.slice(0, 5) : todas).map((o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.premio = o.texto;
        const ya = salieron.has(comparable(o.texto).toLocaleLowerCase());
        if (o.reciente) {
          b.classList.add("reciente");
          b.dataset.ico = "historial";
        }
        if (ya) b.classList.add("salio");
        const marcas = [o.reciente ? t("prizeRecent") : "", ya ? t("prizeUsed") : ""].filter(Boolean).join(", ");
        if (marcas) b.title = marcas;
        b.append(o.texto);
        if (marcas) {
          const dice = document.createElement("span");
          dice.className = "sr-only";
          dice.textContent = ` (${marcas})`;
          b.append(dice);
        }
        return b;
      }),
    );
    // Debajo del renglón, después de su contador: lo que se ve y el orden del teclado van parejos.
    const contador = input.closest("li")?.querySelector(".momento-contador");
    if (contador && contador.nextElementSibling !== sugeridas) contador.after(sugeridas);
    sugeridas.hidden = sugeridas.childElementCount === 0;
  }

  // Tocar una sugerencia no le saca el foco al renglón: si se lo sacara, se irían antes de recibir el toque.
  sugeridas.addEventListener("mousedown", (e) => e.preventDefault());
  // Lo mismo con cualquier otro botón de los premios mientras las sugerencias se ven: nada se corre debajo del dedo.
  const alApretar = (e: MouseEvent): void => {
    if (sugeridas.hidden || e.button !== 0) return;
    const b = (e.target as Element | null)?.closest("button");
    if (b && !sugeridas.contains(b)) e.preventDefault();
  };
  const zona = antesDe.closest<HTMLElement>("section") ?? antesDe.parentElement;
  zona?.addEventListener("mousedown", alApretar);
  deshacer.push(() => zona?.removeEventListener("mousedown", alApretar));
  sugeridas.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-premio]");
    const input = sugeridas.closest("li")?.querySelector<HTMLInputElement>("input[data-fila]");
    if (!b || !input || input.disabled) return;
    const i = Number(input.dataset.fila);
    const f = filas[i];
    if (!f) return;
    input.value = recortar(b.dataset.premio ?? "");
    f.premio = input.value;
    olvidarSacado();
    rotular();
    escribir();
    sugerir(null);
    input.focus();
  });

  lista.addEventListener(
    "focus",
    (e) => {
      const input = e.target;
      if (input instanceof HTMLInputElement && input.dataset.fila !== undefined) sugerir(input);
    },
    true,
  );
  lista.addEventListener(
    "blur",
    (e) => {
      const destino = (e as FocusEvent).relatedTarget;
      if (!(destino instanceof Node) || !sugeridas.contains(destino)) sugerir(null);
      // Los atajos se van al salir del renglón.
      const li = (e.target as Element | null)?.closest<HTMLLIElement>("li.momento-fila");
      if (li && atajosDe === li.dataset.clave && !(destino instanceof Node && li.contains(destino))) {
        atajosDe = null;
        rotular();
      }
    },
    true,
  );

  lista.addEventListener("input", (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.dataset.fila === undefined) return;
    const f = filas[Number(input.dataset.fila)];
    if (!f) return;
    const antes = comparable(filas[0]?.premio ?? "");
    f.premio = recortar(input.value);
    olvidarSacado();
    rotular();
    escribir();
    sugerir(input);
    // Un premio queda escrito: aparece Sumar premio, que se abre en su lugar.
    if (antes === "" && comparable(filas[0]?.premio ?? "") !== "" && !otro.hidden) abrir(otro);
  });

  lista.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const li = b.closest<HTMLLIElement>("li.momento-fila");
    const i = indiceDe(li?.dataset.clave);
    const f = filas[i];
    if (!f) return;
    if (b.classList.contains("momento-mas")) {
      atajosDe = f.clave;
      ponerCuantos(i, f.cuantos + 1);
      rotular();
    } else if (b.classList.contains("momento-menos")) {
      if (f.cuantos <= 1 && filas.length > 1) {
        if (tachoQuieto === f.clave) aquietarElTacho(f.clave);
        else sacar(i);
      } else {
        // El que llega a 1 nace quieto: ya en la primera pintada se ve el menos apagado, nunca un tacho por un instante.
        const llegaAUno = f.cuantos === 2 && filas.length > 1;
        if (llegaAUno) tachoQuieto = f.clave;
        ponerCuantos(i, f.cuantos - 1);
        if (llegaAUno && f.cuantos === 1) aquietarElTacho(f.clave);
        else if (llegaAUno) {
          tachoQuieto = null;
          rotular();
        }
      }
    } else if (b.dataset.n) {
      ponerCuantos(i, Number(b.dataset.n));
      rotular();
    } else if (b.classList.contains("momento-subir")) moverRenglon(i, -1, "subir");
    else if (b.classList.contains("momento-bajar")) moverRenglon(i, 1, "bajar");
  });

  // Enter en un premio lleva al renglón que sigue y, en el último, a Sumar premio. Un solo Enter nunca suma un renglón.
  lista.addEventListener("keydown", (e) => {
    const input = e.target;
    if (e.key !== "Enter" || !(input instanceof HTMLInputElement) || input.dataset.fila === undefined || e.isComposing) return;
    e.preventDefault();
    const i = Number(input.dataset.fila);
    const siguiente = entradas()[i + 1];
    if (siguiente) siguiente.focus();
    else if (!otro.disabled && !otro.hidden) otro.focus();
  });

  // Alt y las flechas de arriba y abajo, en cualquier parte del renglón, lo mueven sin abrir nada. Las flechas solas no.
  lista.addEventListener("keydown", (e) => {
    if (bloqueados() || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const paso = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (paso === 0) return;
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li.momento-fila");
    const i = indiceDe(li?.dataset.clave);
    if (i < 0) return;
    e.preventDefault();
    const quien = (e.target as Element).closest("input") ? "premio" : paso < 0 ? "subir" : "bajar";
    moverRenglon(i, paso, quien);
  });

  ordenar.addEventListener("click", () => {
    if (ordenar.disabled || filas.length < 2) return;
    ordenando = !ordenando;
    rotular();
  });

  otro.addEventListener("click", () => {
    if (otro.disabled || bloqueados() || lleno()) return;
    // El foco se va al renglón nuevo: los atajos del que se tocó antes se guardan.
    atajosDe = null;
    filas = [...filas, { clave: nuevaClave(), premio: "", cuantos: 1 }];
    olvidarSacado();
    dibujar();
    escribir();
    pintarElTope(personasAhora);
    const li = items()[filas.length - 1];
    if (li) abrir(li);
    entradas()[filas.length - 1]?.focus();
  });

  // La demo, el borrador o el modo de turnos ponen otro premio por código (`ponerPremio`): los renglones lo siguen.
  const alPremio = (): void => {
    if (escribiendo) return;
    anotarRecorte(null);
    cargar();
  };
  campo("prize")?.addEventListener("tinkazo:premio", alPremio);
  deshacer.push(() => campo("prize")?.removeEventListener("tinkazo:premio", alPremio));

  const vigiaPublica = new MutationObserver(() => marcar());
  for (const raiz of [antesDe, document.getElementById("prize-lugares")]) {
    if (raiz) vigiaPublica.observe(raiz, { childList: true, subtree: true, characterData: true });
  }
  deshacer.push(() => vigiaPublica.disconnect());

  function pintarElTope(personas: number): void {
    const conFoco = document.activeElement;
    personasAhora = personas;
    const estaLleno = lleno();
    otro.disabled = estaLleno || bloqueados();
    const texto = estaLleno && !otro.hidden ? textoDelTope(personas) : "";
    if (tope.textContent !== texto) tope.textContent = texto;
    rotular();
    pasarElFoco(conFoco);
  }

  /** Lo escrito en la página es lo que escribieron los renglones de ahora: volver a leerlo no cambiaría nada. */
  function coincideConLaPagina(): boolean {
    const plan = planDeLasFilas(lugaresDe(filas));
    const reserva = premiosDeLaReserva();
    return recortar(plan.primero) === (campo("prize")?.value ?? "") && plan.ganadores === ganadoresPedidos() && plan.lugares.every((v, i) => recortar(v) === (reserva[i] ?? ""));
  }

  function cargar(personas = personasAhora): void {
    olvidarSacado();
    const pedidos = ganadoresPedidos();
    const cuantos = personas >= 2 ? Math.min(pedidos, topeDeFilas(personas, topeDeGanadores())) : pedidos;
    const vistos = coincideConLaPagina();
    if (!(vistos && totalDe(filas) <= cuantos)) leerLosRenglones(cuantos);
    bajarLosGanadores(pedidos, cuantos, vistos);
    dibujar();
    pintarElTope(personas);
  }

  /** Los renglones, con lo escrito en la página y tantos ganadores. */
  function leerLosRenglones(cuantos: number): void {
    const lugares = filasDeLoEscrito(campo("prize")?.value ?? "", premiosDeLaReserva(), cuantos);
    filas = renglonesDeLosLugares(lugares).map((r) => ({ clave: nuevaClave(), ...r }));
  }

  const enPremios = (): boolean => (document.getElementById("modo-botones")?.dataset.modo ?? "sorteo") === "sorteo";

  /**
   * Los renglones se recortaron porque hay menos gente: la cantidad escondida (`#nw`) baja con ellos, así lo que se ve es lo que se
   * sella (#646). Los premios escritos no se tocan, y si estaban a la vista (`vistos`) se recuerda cuántos eran, para que vuelvan con la
   * gente. Una cantidad que nadie vio en los renglones no vuelve.
   */
  function bajarLosGanadores(pedidos: number, cuantos: number, vistos: boolean): void {
    if (cuantos >= pedidos || bloqueados() || !enPremios()) return;
    const antes = ganabanAntes(pedidos) ?? (vistos ? pedidos : null);
    anotarRecorte(antes === null ? null : { pedidos: antes, puestos: cuantos });
    escribirCuantosGanan(cuantos);
  }

  /** La lista volvió a tener gente: los premios que se habían recortado vuelven a sus renglones, los que entran, y a lo que se sella. */
  function reponerLoRecortado(personas: number): void {
    const recortado = loRecortado();
    if (recortado === null) return;
    const { pedidos, puestos } = recortado;
    if (bloqueados() || !enPremios() || ganadoresPedidos() !== puestos || totalDe(filas) !== puestos) {
      anotarRecorte(null);
      return;
    }
    const cuantos = personas >= 2 ? Math.min(pedidos, topeDeFilas(personas, topeDeGanadores())) : puestos;
    if (cuantos <= puestos) return;
    anotarRecorte(cuantos < pedidos ? { pedidos, puestos: cuantos } : null);
    leerLosRenglones(cuantos);
    escribirCuantosGanan(cuantos);
    dibujar();
  }

  /** Cambia la cantidad que se sella sin tocar los premios escritos. */
  function escribirCuantosGanan(cuantos: number): void {
    const escritos = premiosDeLaReserva();
    escribiendo = true;
    try {
      ponerGanadores(cuantos);
      campo("nw")?.dispatchEvent(new Event("change", { bubbles: true }));
      reponerLugares(escritos);
    } finally {
      escribiendo = false;
    }
  }

  cargar();
  return {
    cargar,
    pintar(personas: number): void {
      personasAhora = personas;
      reponerLoRecortado(personas);
      otro.textContent = t("momMasPremio");
      ordenar.textContent = t("momOrdenar");
      rotular();
      marcar();
      pintarElTope(personas);
    },
    cuantas: () => totalDe(filas),
    textos: () => lugaresDe(filas),
    renglones: () => filas.map((f) => ({ premio: f.premio, cuantos: f.cuantos })),
    freno(personas: number): string | null {
      const f = frenoDeLosRenglones(filas, personas, topeDeGanadores(), getLang());
      return f ? llenar(f.clave, { n: f.clave === "momFrenoLargo" || f.clave === "momFrenoVacio" ? comoSeVe(f.n) : f.n }) : null;
    },
    renglonDelFreno(personas: number): number | null {
      const f = frenoDeLosRenglones(filas, personas, topeDeGanadores(), getLang());
      if (!f) return null;
      if (f.clave === "momFrenoPersonas" || f.clave === "momFrenoRed") return filas.length;
      // Hay que bajar un contador: el último renglón que tiene más de un ganador.
      if (f.clave === "momFrenoPersonasBajar" || f.clave === "momFrenoRedBajar") {
        for (let i = filas.length - 1; i >= 0; i--) if ((filas[i]?.cuantos ?? 1) > 1) return i + 1;
        return filas.length;
      }
      return f.n;
    },
  };
}
