import { conSusEstilos, conTodosSusEstilos } from "../../carga-con-salida";
import { paraMostrar } from "../../equipos/etiquetas";
import { getLang } from "../../i18n";
import { isTurnOrder } from "../../modos/turnos";
import { nombreDePersona } from "../../participaciones";
import { app } from "../../state";
import { lugaresVistos, lugarRecienVisto } from "../../ui/orden-de-premios";
import { premioDeLugarEn } from "../../ui/lugares-de-meta";
import { dibujar, nodo, quieto } from "../../ui/mundo/piezas";
import { SOMBRA } from "../../personajes/sombra";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import type { Disposicion, Medir } from "../../ui/show/disposicion";
import type { Ganador } from "../../ui/show/ganaron";
import { ts } from "../../ui/show/textos";
import type { Salio } from "../pizarra";
import { deSinVer } from "../sin-ver";
import { bailar } from "./baile";

/**
 * Lo que salió, en el celular (#773): quien ganó con su premio en alto, y al final todos. Es la misma escena del show
 * (`ui/show/escena.ts`), que acá sigue bailando desde donde el show la dejó.
 *
 * Sale solo de lo que la sala ya mostró (`app.drawn.revelados`, que pone `../celular.ts`). Lo que falta no se nombra ni se cuenta de
 * otra manera que cuántos premios quedan.
 */
export interface LoQueSalio {
  /** La ronda de ese sorteo: dice cuál es. */
  readonly ronda: number;
  readonly nombres: readonly string[];
  /** Quiénes ganaron este sorteo, por su lugar en `nombres`. Es de este y no del que sigue, que puede empezar con esto a la vista. */
  readonly ganadores: readonly number[];
  /** Los lugares que ya se vieron, desde cero, y el último. Sin uno último, salieron todos juntos. */
  readonly vistos: readonly number[];
  readonly recien: number | null;
  /** Los que la sala ya mostró y acá no se vieron (#955). Se ven cerrados: quién los ganó no se dice. */
  readonly cerrados: readonly number[];
  readonly total: number;
  readonly turnos: boolean;
  readonly premio: string;
  /** Entre cuántas personas, si en `nombres` no están todas (`loDeAntes`). */
  readonly personas?: number;
}

export function loQueSalio(cerrados: readonly number[] = []): LoQueSalio | null {
  const { frozen, drawn } = app;
  if (!frozen || !drawn) return null;
  const total = drawn.winners.length, turnos = isTurnOrder(frozen.names.length, total, frozen.prize), de = turnos ? undefined : drawn.revelados;
  const recien = total === 1 && !turnos ? 0 : lugarRecienVisto(total, de, frozen.prize);
  return {
    ronda: frozen.round,
    nombres: paraMostrar(frozen.names),
    ganadores: drawn.winners,
    vistos: lugaresVistos(total, de, frozen.prize).filter((k) => !cerrados.includes(k)),
    recien: recien !== null && cerrados.includes(recien) ? null : recien,
    cerrados,
    total, turnos, premio: frozen.prize,
  };
}
/** Lo mismo del sorteo de antes, con lo que dice la pizarra: solo quienes ganaron y quienes se llaman igual. `sinVer`: los lugares que acá no se vieron ganar. */
export function loDeAntes(d: Salio, sinVer: readonly number[] = []): LoQueSalio {
  const ganadores = Array.from({ length: d.w }, () => -1);
  d.g.forEach(([k], i) => (ganadores[k] = i));
  return { ronda: d.r, nombres: [...d.g.map(([, n]) => n), ...(d.n ?? [])], ganadores, vistos: d.g.map(([k]) => k).filter((k) => !sinVer.includes(k)).sort((a, b) => a - b), cerrados: sinVer, recien: null, total: d.w, turnos: false, premio: d.z ?? "", personas: d.q };
}

export const premioDe = (s: LoQueSalio, k: number): string => (s.turnos ? "" : (premioDeLugarEn(s.premio, k + 1) ?? s.premio));

type Show = typeof import("../../ui/show/show");
type Ganaron = typeof import("../../ui/show/ganaron");
type Escena = typeof import("../../ui/show/escena");
let piezas: Promise<[Show, Escena, Ganaron]> | null = null;
/** Baja la escena del show. Ya bajó con él: acá se pide por si se entra con todo terminado. */
export const bajarLaEscena = (): Promise<[Show, Escena, Ganaron]> =>
  (piezas ??= conTodosSusEstilos(Promise.all([import("../../ui/show/show"), import("../../ui/show/escena"), import("../../ui/show/ganaron")])).catch((e: unknown) => {
    piezas = null;
    throw e;
  }));

/** Cada cuánto se vuelve a pedir lo que no llegó, como mucho, y cuántas veces. */
const OTRA_VEZ_MS = 15_000, VECES = 12;
/** Pide algo que baja aparte hasta que llega. Null si no llegó nunca, o si ya no hace falta. */
export async function conPaciencia<T>(pedir: () => Promise<T>, sigue: () => boolean): Promise<T | null> {
  for (let vez = 0; vez < VECES && sigue(); vez++) {
    try {
      return await pedir();
    } catch (e) {
      console.warn("[vivo] la escena no bajó", e);
      await new Promise((r) => setTimeout(r, Math.min(1_000 * 2 ** vez, OTRA_VEZ_MS)));
    }
  }
  return null;
}

/** Lo más que la escena le deja a los botones, para que la persona se vea siempre. */
const LO_MAS_ABAJO = 0.52;
/** Lo que mide el pie con la letra de siempre (vivo.css): la escena ya le deja ese lugar. */
const PIE_DE_SIEMPRE = 66;
/**
 * Cuánto ocupan de verdad los botones de lo que salió, contando desde abajo: con la letra grande o en un teléfono angosto son más de
 * dos renglones, y no pueden tapar el nombre. Sin botones, el pie, si creció con la letra del teléfono. Cero si no hay.
 */
export function loDeAbajo(caja: HTMLElement, alto: number): number {
  const pie = caja.closest("#vivo")?.querySelector<HTMLElement>(".vv-pie:not([hidden])");
  const y = caja.querySelector<HTMLElement>(".vv-acciones")?.offsetTop || (pie && pie.offsetHeight > PIE_DE_SIEMPRE ? pie.offsetTop : 0);
  return y > 0 ? Math.min(alto - y, alto * LO_MAS_ABAJO) : 0;
}

/** Dónde empieza el renglón de En vivo y del parlante: en un teléfono con muesca, debajo de ella (vivo.css). */
export function loDeArriba(caja: HTMLElement): number {
  const fila = caja.closest("#vivo")?.querySelector(".espera-top");
  return fila ? Number.parseFloat(getComputedStyle(fila).top) || 0 : 0;
}

/** El aviso de Sin internet, si se ve arriba de la escena. La ventana de ¡Ganaste! lo tapa entero. */
const avisoDeRed = (caja: HTMLElement): DOMRect | null => {
  const r = caja.matches("dialog") ? undefined : caja.closest("#vivo")?.querySelector(".jv-red:not([hidden])")?.getBoundingClientRect();
  return r?.height ? r : null;
};
/** Lo mismo, sin decírselo en grande. */
const sinTitular = <T extends { readonly titular?: unknown }>({ titular: _, ...resto }: T): Omit<T, "titular"> => resto;
/** Si ese aviso queda encima de lo que se le dice en grande a quien ganó. */
export function pisaElTitular(titular: Disposicion["titular"], aviso: Pick<DOMRect, "left" | "right" | "bottom">, medir: Medir): boolean {
  if (!titular) return false;
  const medio = medir(ts("ganasteYa"), titular.px) / 2;
  return titular.x - medio < aviso.right && titular.x + medio > aviso.left && titular.y - titular.px * 0.76 < aviso.bottom;
}

/**
 * La persona del lugar `k` con su premio en alto, en un lienzo a pantalla completa. `desde` es cuándo fue el golpe (reloj
 * monótono): si el show la acaba de mostrar, sigue bailando sin un salto. Sin él, la escena entra entera. Lo que baja puede tardar: si
 * para entonces `sigue` dice que no, porque ya se ve otra cosa, no se pinta encima. `suya`: si es de quien mira, y se le dice en grande.
 */
export async function pintarAQuienGano(caja: HTMLElement, s: LoQueSalio, k: number, desde: number | null, sigue: () => boolean, suya: () => boolean = () => true): Promise<void> {
  const [{ datosDeGano, DORADO, medirTexto, munecosDelFinal, traerLosDelFinal }, { armarEscena, pintarGano }] = await bajarLaEscena();
  const linea = s.ganadores[k];
  if (!sigue() || linea === undefined) return;
  const lienzo = nodo("canvas", "vv-lienzo"), c = lienzo.getContext("2d", { alpha: false });
  // Sin dónde dibujar, un lienzo vacío taparía el nombre: va escrito, con todos.
  if (!c) throw new Error("Este navegador no da un lienzo");
  lienzo.setAttribute("aria-hidden", "true");
  caja.prepend(lienzo);
  // Se vuelve a leer al medir: quien se busca con el resultado a la vista, y ganó, también se entera en grande.
  const datos = (): ReturnType<typeof datosDeGano> => {
    const d = datosDeGano({ nombres: s.nombres, ganadores: [linea], premio: s.premio, lugar: k + 1, vistos: s.vistos.filter((v) => v !== k), total: s.total, turnos: false, stand: false }, linea);
    return suya() ? d : { ...sinTitular(d), rotulo: ts("gano") };
  };
  // Los mismos muñecos con que terminó el show: nadie cambia de cara al pasar de uno a la otra. Los que falten llegan después.
  const ellos = munecosDelFinal(datos().clave);
  const nace = desde ?? performance.now(), quieta = quieto(), fin = new AbortController();
  let e: ReturnType<typeof armarEscena> | null = null, dpr = 1, abajo = 0, hastaElAviso = 0;
  const pintar = (t: number): void => {
    if (!e) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    pintarGano(c, e, t, { quieta });
  };
  const esta = (): boolean => {
    if (!lienzo.isConnected) fin.abort();
    return lienzo.isConnected;
  };
  let ahora = (): number => (quieta ? 0 : Math.max(0, (performance.now() - nace) / 1000)), despertar = (): void => pintar(0);
  const medir = (): void => {
    if (!esta()) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    lienzo.width = Math.round(innerWidth * dpr);
    lienzo.height = Math.round(innerHeight * dpr);
    abajo = loDeAbajo(caja, innerHeight);
    const armar = (d: ReturnType<typeof datos>, muesca: number): ReturnType<typeof armarEscena> => armarEscena({ ...d, abajo, muesca, munecos: ellos }, innerWidth, innerHeight, medirTexto), arriba = loDeArriba(caja), aviso = avisoDeRed(caja);
    e = armar(datos(), arriba);
    hastaElAviso = aviso?.bottom ?? 0;
    // En un celular angosto ¡Ganaste! va en el renglón del parlante. Sin internet ese lugar es del aviso: Ganaste ya lo dice la placa, y quien
    // ganó sigue del mismo tamaño.
    if (aviso && pisaElTitular(e.donde.titular, aviso, medirTexto)) e = armar(sinTitular(datos()), Math.max(arriba, aviso.bottom));
    pintar(ahora());
  };
  medir();
  void traerLosDelFinal(ellos, datos(), { lado: () => DORADO * (e?.donde.figura ?? 1) * dpr, sigue: esta, hora: () => ahora(), pintar: () => despertar(), medir });
  addEventListener("resize", medir, { signal: fin.signal });
  // Los botones cambian de alto si la persona se busca y ganó, o si algo no salió y se lo dicen ahí. Debajo puede estar Buscarme.
  // Y arriba puede aparecer el aviso de Sin internet, o irse.
  const alLado = [caja.querySelector(".vv-acciones"), caja.parentElement?.querySelector(".jv-soy-lugar"), caja.closest("#vivo")?.querySelector(".vv-pie"), caja.closest("#vivo")?.querySelector(".jv-red")].filter((x) => !!x);
  if (alLado.length && typeof ResizeObserver === "function") {
    const mira = new ResizeObserver(() => (Math.abs(loDeAbajo(caja, innerHeight) - abajo) > 1 || (avisoDeRed(caja)?.bottom ?? 0) !== hastaElAviso) && medir());
    for (const x of alLado) mira.observe(x);
    fin.signal.addEventListener("abort", () => mira.disconnect());
  }
  if (quieta) return;
  const baile = bailar({ pintar, nace, esta, tapada: () => caja.closest(".detras") !== null });
  ahora = baile.ahora;
  // Quien llegó cuando el baile ya se había quedado quieto igual entra.
  despertar = baile.volver;
  document.addEventListener("pointerdown", baile.volver, { signal: fin.signal });
  document.addEventListener("visibilitychange", () => document.hidden || baile.volver(), { signal: fin.signal });
}

/**
 * Un lugar que la sala ya mostró y acá no se vio, en su puesto: la sombra de alguien y qué se llevó. Quién fue se ve en el show.
 */
export function ponerLosCerrados(lista: HTMLOListElement, s: LoQueSalio): HTMLOListElement {
  const van = [...s.vistos, ...s.cerrados].sort((a, b) => a - b);
  for (const k of van.filter((x) => s.cerrados.includes(x))) {
    const premio = premioDe(s, k), li = nodo("li", "vv-cerrado"), figura = nodo("span", "sg-quien vv-nadie"), dice = nodo("div", "sg-dice");
    dibujar(figura, SOMBRA);
    li.append(figura);
    if (premio) {
      const cosa = nodo("span", "sg-cosa");
      dibujar(cosa, premioSvg(cualPremio(premio, getLang())));
      li.append(cosa);
    }
    dice.append(nodo("b", "", premio || "?"), nodo("span", "sr-only", deSinVer("cerrado")));
    li.append(dice);
    lista.insertBefore(li, lista.children[van.indexOf(k)] ?? null);
  }
  return lista;
}

/** Lo mismo que la tabla de abajo, escrito y sin bajar nada: quién ganó se sabe aunque el show no haya llegado. */
export function listaDeTexto(s: LoQueSalio, yo: string | null): HTMLOListElement {
  const lista = nodo("ol", "vv-llana espectador-ganadores");
  for (const k of s.vistos) {
    const nombre = nombreDePersona(s.nombres[s.ganadores[k] ?? -1] ?? ""), premio = premioDe(s, k), li = nodo("li", nombre === yo ? "soy" : "");
    li.append(nodo("b", "", s.turnos ? `${k + 1}. ${nombre}` : nombre));
    if (premio) li.append(" ", nodo("span", "", premio));
    lista.append(li);
  }
  return ponerLosCerrados(lista, s);
}

/** Todos los que salieron, cada quien con lo suyo. Quien mira va marcado. */
export async function tablaDeTodos(s: LoQueSalio, yo: string | null): Promise<HTMLOListElement> {
  const [{ gentioDe, munecosEnLaTabla }, , { tablaDeGanadores }] = await bajarLaEscena();
  const g = gentioDe(s.nombres);
  const ganadores = s.vistos.map((k): Ganador => {
    const linea = s.nombres[s.ganadores[k] ?? -1] ?? "";
    return { nombre: g.persona(linea), clave: g.clave(linea), premio: premioDe(s, k), lugar: k };
  });
  // Siempre la lista: los bloques del escenario los acomoda el show, y acá nadie los mide.
  const tabla = tablaDeGanadores(ganadores, { turnos: s.turnos, enElMundo: true });
  munecosEnLaTabla(tabla, ganadores.map((g) => g.clave), 0, !s.turnos);
  tabla.classList.add("espectador-ganadores");
  [...tabla.children].forEach((li, i) => li.classList.toggle("soy", yo !== null && ganadores[i]?.nombre === yo));
  return ponerLosCerrados(tabla, s);
}

/**
 * Mandar su foto: quien ganó, sola y con su premio en alto. Sin el enlace del sorteo: puede tener premios que la sala todavía no
 * mostró, y el enlace los abre todos.
 *
 * La ventana baja con el toque y puede tardar: si para entonces `sigue` dice que no, porque ya empezó otro sorteo, no se abre encima.
 */
export async function mandarMiFoto(s: LoQueSalio, nombre: string, premio: string, red: string | undefined, sigue: () => boolean): Promise<void> {
  const [{ abrirSorteo }, [{ gentioDe }]] = await Promise.all([conSusEstilos(import("../../ui/compartir")), bajarLaEscena()]);
  if (!sigue()) return;
  const g = gentioDe(s.nombres), gente = [...new Set(s.nombres.map((n) => g.persona(n)))];
  abrirSorteo({ enlace: "", ganadores: [nombre], total: s.personas ?? gente.length, premio, gente, ...(app.frozen ? { fecha: app.frozen.ts } : {}), ...(red ? { red } : {}) }, getLang(), { corto: false, miFoto: true });
}
