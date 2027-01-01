import { sinGrabar } from "../../ensayo-modo";
import { laCuentaDelProveedor } from "../../ingreso/por-el-proveedor";
import { modesVisible } from "../../modos/bandera";
import type { Clave } from "../../personajes/clave";
import { semilla } from "../../personajes/semilla";
import { verifyRoundAsync } from "../../protocol/firma";
import { bytesToHex, randomnessOf } from "../../protocol/quicknet";
import { resultadoDelSello } from "../../sorteo-local";
import { app, type Drawn, type Frozen } from "../../state";
import { network } from "../../stellar/config";
import { paraMostrar } from "../../equipos/etiquetas";
import { newDraw, retomarElResultado, type LoQueSeDeja } from "../draw";
import { juegoParaVerDeNuevo, resumeFrozen, setGame, unfreeze } from "../freeze";
import { laOtraDe } from "../misma-persona";
import { elDeTodos, retomarElDeTodos } from "../juego-por-premio";
import { premioDeLugarEn } from "../lugares-de-meta";
import { apartarLaNoche, CLAVE_DE_LA_NOCHE, esDeLaCuenta, leerDe, terminada, traerLaApartada } from "../noche-guardada";
import { ordenDeMuestra } from "../orden-de-premios";
import { parseNames, setList } from "../participants";
import { aparecio, seVaAReemplazar } from "../quien-no-esta";
import { laGenteDe, type Gentio } from "../show/gentio";
import { ESCENA_LISTA, pantallaDelShow } from "../show/enganche";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { cerrarElDeAparte, loQueSeVio } from "../show-aparte";
import { laSalaMira, vaAparte } from "../tapa-la-sala";
import { currentSession } from "../wallet-ui";
import { esDeUnaCampana } from "./de-campana";
import { escribirPremios, leerPremios, type Premio } from "./premios-pagina";

/**
 * Lo que va saliendo en el evento (#773): el resultado a la vista y los de antes cuando alguien no estaba y su premio se sorteó de
 * nuevo. Con esto la repisa sigue mostrando a quién le tocó cada premio, quien no estaba puede volver, y recargar la página deja
 * todo en el mismo lugar.
 *
 * No decide nada ni guarda a nadie como ganador. En la pestaña queda la lista sellada con el número público, y quién ganó se vuelve
 * a calcular con la misma cuenta de siempre (`../../sorteo-local.ts`), con la firma del número comprobada: si algo no cierra, no se
 * muestra. Los ejemplos (la demo, el ensayo, el stand) no guardan nada.
 */

/** Un premio que se sorteó o se va a sortear, y a quién le tocó si ya se vio. */
export interface Salida {
  /** Su lugar en lo sellado, contando desde cero. */
  readonly lugar: number;
  readonly premio: string;
  /** Quién, o `null` si todavía no salió. */
  readonly quien: { readonly nombre: string; readonly clave: Clave | null } | null;
  /** De cuántos premios es el sorteo. */
  readonly de: number;
  /** De un sorteo anterior del mismo evento: ya no se vuelve a sortear. Con su comprobante. */
  readonly anterior: boolean;
  readonly enlace: string;
  /** A quién reemplaza. */
  readonly enLugarDe: string;
}

interface Paso {
  frozen: Frozen;
  drawn: Drawn;
  /** Quiénes no estaban, uno por premio que se sortea de nuevo (`LoQueSeDeja`). */
  faltaron: readonly string[];
  /** De qué lugares eran esos premios. Lo guardado antes de anotarlos no los tiene. */
  lugares?: readonly number[] | undefined;
  enlace: string;
  /** Cómo quedaron la lista y los premios para el reemplazo: si cambiaron, volver los pierde y se pregunta antes. */
  quedo?: number | undefined;
}

/** Lo más que se espera al volver a comprobar el número con la tecla apagada. Si tarda más se puede seguir, y se avisa que falta. */
export const TOPE_DE_REPONER_MS = 8000;
/** Se está volviendo a un sorteo después de recargar: hasta saber si ya había salido, nada se puede tocar. */
let reponiendo = false;
export const seEstaReponiendo = (): boolean => reponiendo;
/** Lo que la sala ya había visto y todavía se está comprobando: queda anotado y vuelve solo cuando el número cierra. */
let porComprobar: { sello: Frozen; drawn: Drawn } | null = null;
export const faltaComprobar = (): boolean => porComprobar !== null && porComprobar.sello === app.frozen && !app.drawn;
/** Cómo se le avisa al mundo que cambió algo (`oirLaNoche`). */
let avisar = (): void => undefined;
/** Los resultados de antes, del más viejo al más nuevo: en cada uno faltó alguien. */
let pila: Paso[] = [];
/** Mientras un resultado vuelve a su lugar, lo que se deja no se anota. */
let volviendo = false;

/** Su gente, siempre como se la ve en los demás lados: si alguien cambia de personaje, acá también (`laGenteDe` la recuerda y la vuelve a armar). */
function gentioDe(f: Frozen): { g: Gentio; nombres: string[] } {
  const nombres = paraMostrar(f.names);
  return { nombres, g: laGenteDe(nombres) };
}

/** Los premios de un sorteo en el orden en que salen, con quién ganó los que ya se vieron. */
export function salidasDe(frozen: Frozen, drawn: Drawn | null, vistos = drawn ? (drawn.revelados ?? drawn.winners.length) : 0): Salida[] {
  const { g, nombres } = gentioDe(frozen), total = drawn?.winners.length ?? frozen.numWinners ?? 1;
  return ordenDeMuestra(total, frozen.prize).map((lugar, i) => {
    const linea = i < vistos ? nombres[drawn?.winners[lugar] ?? -1] : undefined;
    return {
      lugar, de: total, anterior: false, enlace: "", enLugarDe: "",
      premio: premioDeLugarEn(frozen.prize, lugar + 1) ?? frozen.prize,
      quien: linea === undefined ? null : { nombre: g.persona(linea), clave: g.clave(linea) },
    };
  });
}

/** Todo lo del evento: lo que quedó de los sorteos de antes y, si hay un sello, los premios de ahora. `revelado`: su primer resultado ya se vio. */
export function loQueSale(revelado: boolean): Salida[] {
  const antes = pila.flatMap((p) => salidasDe(p.frozen, p.drawn).filter((s) => s.quien && !(p.lugares?.includes(s.lugar) ?? p.faltaron.includes(s.quien.nombre))).map((s) => ({ ...s, anterior: true, enlace: p.enlace })));
  if (!app.frozen) return antes;
  const de = elDeAntes()?.faltaron ?? [];
  return [...antes, ...salidasDe(app.frozen, revelado ? app.drawn : null).map((s) => ({ ...s, enLugarDe: de[s.lugar] ?? de[0] ?? "" }))];
}

/** Las que entran en la repisa. Si son demasiadas se van las más viejas: se ve a quien acaba de ganar, con los que siguen, y al final el premio mayor. */
export function lasQueEntran(todas: readonly Salida[], tope: number): Salida[] {
  const desde = Math.max(0, Math.min(todas.length, todas.filter((s) => s.quien).length + 5) - tope);
  return todas.slice(desde, desde + tope);
}

/** El último resultado en el que faltó alguien. */
const elDeAntes = (): Paso | undefined => pila[pila.length - 1];
/** Quiénes no estaban en el último cambio, y todavía pueden volver. */
export const quienesPuedenVolver = (): string[] => [...new Set(elDeAntes()?.faltaron)];
/** La lista y los premios de ahora, en un número. Los premios, del último al 1: así era antes del 26 de diciembre de 2026, y lo que quedó anotado en la pestaña sigue valiendo. */
const laMesa = (): number => semilla(JSON.stringify([parseNames(), leerPremios().reverse()]));
/** Desde que se sacó a quien no estaba, alguien tocó la lista o los premios. */
export const cambioDesdeQueFalto = (): boolean => ![undefined, laMesa()].includes(elDeAntes()?.quedo);

/* ------------------------------------------------------------- en la pestaña */
interface Foto {
  sello: Omit<Frozen, "raffleId" | "v3"> & { raffleId?: string };
  /** El número público, por su ronda y su firma: lo demás sale de ahí. */
  firma?: string;
  drawn?: Omit<Drawn, "beacon" | "winners">;
  /** El juego de todos los premios que no tienen el suyo. */
  juego?: string;
  faltaron?: readonly string[];
  lugares?: readonly number[] | undefined;
  /** Lo guardado antes de que se pudieran marcar varios: uno solo. */
  falto?: string;
  enlace?: string;
  quedo?: number | undefined;
}
interface Guardada {
  red: string;
  /** La cuenta con la que se selló, o `null` si fue sin cuenta (`../noche-guardada.ts`). */
  cuenta?: string | null;
  pila: Foto[];
  ahora: Foto | null;
  /** A mitad de un reemplazo no hay sello puesto: lo escrito y sus premios, que al salir de la cuenta se vacían. `delMayor`: del 1 para abajo. Hasta el 25 de diciembre de 2026 iban al revés, en `premios`. */
  mesa?: { lista: string; premios?: Premio[]; delMayor?: Premio[] };
}

function fotoDe(frozen: Frozen, drawn: Drawn | null): Foto {
  const { raffleId, v3: _v3, ...sello } = frozen;
  const { beacon, winners: _w, ...resto } = drawn ?? { beacon: null, winners: [] };
  return { sello: { ...sello, ...(raffleId !== undefined ? { raffleId: String(raffleId) } : {}) }, ...(beacon ? { firma: beacon.signature, drawn: resto } : {}) };
}

function deLaFoto(f: Foto): { frozen: Frozen; drawn: Drawn | null } {
  const { raffleId, ...sello } = f.sello, frozen: Frozen = { ...sello, ...(raffleId !== undefined ? { raffleId: BigInt(raffleId) } : {}) };
  if (!f.firma) return { frozen, drawn: null };
  const beacon = { round: frozen.round, signature: f.firma, randomness: bytesToHex(randomnessOf(f.firma)) };
  const winners = resultadoDelSello({ listHash: frozen.listHash, count: frozen.names.length, numWinners: frozen.numWinners ?? 1 }, beacon);
  return { frozen, drawn: { ...f.drawn, beacon, winners } };
}

/** De qué cuenta es cada sello de esta página, por su huella y su hora: se anota la primera vez que se lo ve. */
const cuentas = new Map<string, string | null | undefined>();
const selloDe = (f: Frozen): string => `${f.listHash}|${f.ts}`;
const elPuesto = (): string => {
  const f = app.frozen ?? elDeAntes()?.frozen;
  return f ? selloDe(f) : "";
};
const adentro = (): string | null => currentSession()?.address ?? null;
/** De quién es el sorteo que está puesto. Sin saberlo todavía, de quien está adentro. */
function deQuienEs(): string | null | undefined {
  const k = elPuesto();
  if (!k) return undefined;
  if (cuentas.get(k) === undefined) cuentas.set(k, (app.frozen ?? elDeAntes()?.frozen)?.sinCuenta ? null : (adentro() ?? undefined));
  return cuentas.get(k);
}

let anotado = "";
/** Anota dónde está el evento, si cambió. `revelado`: antes de que la sala vea a nadie, el resultado no se anota. */
export function recordarLaNoche(revelado: boolean): void {
  if (volviendo || sinGrabar()) return;
  const { frozen } = app, drawn = revelado ? app.drawn : porComprobar?.sello === frozen ? (porComprobar?.drawn ?? null) : null, ultimo = elDeAntes();
  if (ultimo && !frozen) ultimo.quedo ??= laMesa();
  // Un sorteo de un evento del contrato nuevo no se sabe reponer desde acá. Lo anotado era de otro: al recargar pasaría por el de ahora.
  if (frozen?.v3 || pila.some((p) => p.frozen.v3)) return olvidarLoAnotado();
  const cuenta = deQuienEs();
  const ahora = [cuenta, frozen?.listHash, frozen?.ts, String(frozen?.raffleId), drawn?.beacon.round, drawn?.revelados, drawn?.guardado, drawn?.ausentes, JSON.stringify(drawn?.pagos), drawn?.noCoincide, drawn?.drawTx, frozen ? elDeTodos() : laMesa(), pila.length, ultimo?.quedo].join("|");
  if (ahora === anotado) return;
  // Con el panel de una campaña por llegar no se repuso nada: lo de antes sigue esperando y no se borra.
  if (!frozen && !pila.length && esDeUnaCampana()) return;
  anotado = ahora;
  try {
    if (!frozen && !pila.length) return sessionStorage.removeItem(CLAVE_DE_LA_NOCHE);
    const todo: Guardada = {
      red: network.name,
      ...(cuenta !== undefined ? { cuenta } : {}),
      pila: pila.map((p) => ({ ...fotoDe(p.frozen, p.drawn), faltaron: p.faltaron, lugares: p.lugares, enlace: p.enlace, quedo: p.quedo })),
      ahora: frozen ? { ...fotoDe(frozen, drawn), juego: elDeTodos() } : null,
      ...(!frozen ? { mesa: { lista: document.querySelector<HTMLTextAreaElement>("#ta")?.value ?? "", delMayor: leerPremios() } } : {}),
    };
    sessionStorage.setItem(CLAVE_DE_LA_NOCHE, JSON.stringify(todo));
  } catch {
    /* sin lugar en la pestaña, el evento dura lo que la página, y Mis sorteos lo tiene igual */
  }
}

function olvidarLoAnotado(): void {
  anotado = "";
  try {
    sessionStorage.removeItem(CLAVE_DE_LA_NOCHE);
  } catch {
    /* sin almacenamiento tampoco había nada */
  }
}

let laPaginaSola = new AbortController();
/** El mundo se fue y la página sigue sola: lo anotado vale para recargar, hasta que empieza otro sorteo que acá nadie anota. */
export function dejarDeAnotar(): void {
  laPaginaSola = new AbortController();
  for (const e of ["tinkazo:se-deja", "tinkazo:sellado"]) document.addEventListener(e, olvidarLoAnotado, { signal: laPaginaSola.signal });
}

function leer(): Guardada | null {
  const g = leerDe(CLAVE_DE_LA_NOCHE) as Guardada | null;
  return g?.red === network.name ? g : null;
}

/* -------------------------------------------------------- volver a su lugar */
/** Pone un sello en la página por el camino de siempre (`resumeFrozen`), que vuelve a mirar que la lista dé la misma huella. */
function ponerElSello(f: Frozen): boolean {
  // Lo demás, con su logo y su evento, se llama igual en los dos.
  resumeFrozen({ ...f, sealedAt: f.ts, numWinners: f.numWinners ?? 1, ...(f.raffleId !== undefined ? { id: String(f.raffleId) } : {}) });
  if (app.frozen?.listHash !== f.listHash || app.frozen.ts !== f.ts) return false;
  if (f.sinCuenta) app.frozen.sinCuenta = true;
  if (f.selladaConLlave) app.frozen.selladaConLlave = true;
  if (f.deAntes) app.frozen.deAntes = f.deAntes;
  return true;
}

/** Al recargar, lo que falta salir sigue con el juego elegido y no con el que pondría una página recién abierta. */
function ponerElJuego(f: Frozen, juego: unknown): void {
  const g = retomarElDeTodos(juego, f.prize, f.numWinners ?? 1, f.names.length);
  if (g && g !== app.game) setGame(g);
}

/** Lo que ya se vio vuelve a la página, con el juego con que se vio: es con el que se ve de nuevo. */
function volverALoVisto(drawn: Drawn): void {
  retomarElResultado(drawn);
  if (app.drawn && drawn.juego && drawn.juego !== app.game) juegoParaVerDeNuevo(drawn.juego);
}

/** La escena de quien ganó todavía no bajó: se le cuenta al llegar (`oirLaNoche`). */
let sinContarle = false;
/** La escena de quien ganó vuelve a saber a quién se reemplazó y quiénes siguen: se le cuenta de nuevo, en orden. */
function contarleALaEscena(): void {
  const pantalla = pantallaDelShow(), { frozen, drawn } = app;
  sinContarle = !pantalla;
  if (!pantalla) return;
  pantalla.noEstaba(null);
  for (const p of pila) {
    app.frozen = p.frozen;
    app.drawn = p.drawn;
    pantalla.noEstaba({ nombres: p.faltaron, premio: p.frozen.prize, lugares: p.lugares });
  }
  app.frozen = frozen;
  app.drawn = drawn;
}

/** Al volver a la herramienta después de recargar: el mismo sello, con lo que ya había salido. Devuelve si repuso algo. */
export async function reponerLaNoche(): Promise<boolean> {
  if (sinGrabar() || app.frozen || pila.length) return false;
  const g = leer();
  if (!g) return false;
  volviendo = reponiendo = true;
  aCiegas = adentro() === null;
  try {
    for (const f of [...g.pila, ...(g.ahora ? [g.ahora] : [])]) if (g.cuenta !== undefined) cuentas.set(`${f.sello.listHash}|${f.sello.ts}`, g.cuenta);
    const antes = g.pila.map((f) => ({ ...deLaFoto(f), faltaron: f.faltaron ?? (f.falto ? [f.falto] : []), lugares: f.lugares, enlace: f.enlace ?? "", quedo: f.quedo }));
    pila = antes.filter((p): p is typeof p & { drawn: Drawn } => p.drawn !== null && p.faltaron.length > 0);
    const { frozen, drawn } = g.ahora ? deLaFoto(g.ahora) : { frozen: null, drawn: null };
    // Solo sobre un cuadro vacío: nunca encima de otra lista.
    if (!frozen && pila.length && g.mesa && !parseNames().length) {
      setList(g.mesa.lista);
      escribirPremios(g.mesa.delMayor ?? [...(g.mesa.premios ?? [])].reverse());
    }
    // Lo que quedó arriba de la pila es siempre lo que se está reemplazando, con el sello nuevo ya puesto o sin él.
    const ultimo = elDeAntes();
    if (ultimo) seVaAReemplazar(ultimo.faltaron, ultimo);
    const puesto = frozen !== null && ponerElSello(frozen);
    if (puesto) ponerElJuego(frozen, g.ahora?.juego);
    if (puesto && drawn) {
      const sello = app.frozen;
      // El número se vuelve a comprobar antes de decir quién ganó. Si no cierra queda la lista sellada, y se sortea como siempre.
      const cierra = verifyRoundAsync(drawn.beacon.round, drawn.beacon.signature).catch(() => false), tope = new Promise<"tarda">((r) => setTimeout(() => r("tarda"), TOPE_DE_REPONER_MS));
      const como = await Promise.race([cierra, tope]);
      if (como === "tarda" && sello) void terminarDeComprobar({ sello, drawn }, cierra);
      else if (como && app.frozen === sello && !app.drawn) volverALoVisto(drawn);
    }
    contarleALaEscena();
    // La espera en grande baja ya: si después se corta internet, volver al viaje igual anda.
    if (app.frozen && !app.drawn) void import("../espera").catch(() => undefined);
    return pila.length > 0 || app.frozen !== null;
  } catch (e) {
    // Lo guardado no se entiende: queda la herramienta como recién abierta, y Mis sorteos tiene el sorteo.
    console.warn("[mundo] no se pudo volver al sorteo", e);
    pila = [];
    return false;
  } finally {
    volviendo = reponiendo = false;
  }
}

/**
 * El número tarda en comprobarse: lo que la sala ya vio sigue anotado y vuelve a su lugar solo, nunca encima de un juego ni de la
 * espera en grande. Si no cierra se suelta, y queda la lista sellada. Si mientras tanto se jugó de nuevo, sale lo mismo.
 */
async function terminarDeComprobar(p: { sello: Frozen; drawn: Drawn }, cierra: Promise<boolean>): Promise<void> {
  porComprobar = p;
  const si = await cierra;
  while (si && porComprobar === p && (laSalaMira() || sorteoEnMarcha())) await new Promise((r) => setTimeout(r, 400));
  if (porComprobar !== p) return;
  porComprobar = null;
  if (si && app.frozen === p.sello && !app.drawn) {
    volviendo = true;
    try {
      volverALoVisto(p.drawn);
      contarleALaEscena();
    } finally {
      volviendo = false;
    }
  }
  avisar();
}

/** Se llegó con un enlace de otra página del sitio: ni una recarga, ni atrás, ni la vuelta de entrar con Google. */
function llegoDeOtraPagina(): boolean {
  const [como] = (performance.getEntriesByType?.("navigation") ?? []) as PerformanceNavigationTiming[];
  if (como?.type !== "navigate" || !document.referrer) return false;
  const de = new URL(document.referrer);
  return de.origin === location.origin && de.pathname !== location.pathname;
}

/** `esDeLaCuenta`, con las dos direcciones de una persona como una sola. */
const esSuya = (de: string | null | undefined, cuenta: string | null): boolean => esDeLaCuenta(de, cuenta) || (cuenta !== null && !!de && de === laOtraDe(cuenta));

/** Trae lo que esperaba a esta persona, a cualquiera de sus dos direcciones. */
function traerLoSuyo(cuenta: string): boolean {
  const otra = laOtraDe(cuenta), cuadro = parseNames();
  return traerLaApartada(network.name, cuenta, cuadro) || (otra !== null && traerLaApartada(network.name, otra, cuadro));
}

/**
 * ¿Hay un sorteo de esta pestaña esperando volver a su lugar? Quien ya lo terminó y vuelve de otra página con el botón de sortear viene a
 * hacer otro: encuentra la mesa limpia, y el de antes está en Mis sorteos. Con otra cuenta adentro el sorteo no vuelve: espera a la suya.
 */
export function hayNochePorReponer(): boolean {
  if (sinGrabar() || app.frozen || pila.length) return false;
  const cuenta = adentro();
  let g = leer();
  if (g && !esSuya(g.cuenta, cuenta)) {
    apartarLaNoche(null);
    g = null;
  }
  if (!g && cuenta !== null && traerLoSuyo(cuenta)) g = leer();
  if (g && terminada(g) && llegoDeOtraPagina()) {
    olvidarLoAnotado();
    return false;
  }
  return g !== null;
}

/** Se repuso sin nadie adentro todavía: la primera cuenta que llega dice si era suyo. */
let aCiegas = false;
/** Hay que soltar lo que está puesto apenas nadie lo esté mirando: su cuenta salió, o la que llegó es otra. */
let porSoltar: { porque: "salio" | "otra"; quien: string | null } | null = null;

/** La cuenta de esta página salió. */
export function alSalirLaCuenta(quien: string | null): void {
  porSoltar = { porque: "salio", quien };
  soltarLoQueNoEsSuyo();
}

/**
 * Suelta de la página el sorteo de quien ya no está, sin perderlo: lo que faltaba terminar o guardar lo espera, y vuelve solo cuando entra
 * su cuenta (`../noche-guardada.ts`). Un juego en marcha o la pantalla grande no se cortan: se suelta al terminar. El que sigue aparte
 * (`../show-aparte.ts`) sí: volvería encima de quien entre después, con gente que no es la suya. Queda en Mis sorteos, con su show por ver.
 */
export function soltarLoQueNoEsSuyo(): void {
  const cuenta = adentro();
  if (aCiegas && cuenta !== null) {
    aCiegas = false;
    if ((app.frozen || pila.length) && !esSuya(cuentas.get(elPuesto()), cuenta)) porSoltar = { porque: "otra", quien: null };
  }
  if (!porSoltar || reponiendo || sorteoEnMarcha() || (laSalaMira() && !vaAparte())) return;
  const suelta = porSoltar, { porque, quien } = suelta, { frozen, drawn } = app, vio = loQueSeVio();
  porSoltar = null;
  if (sinGrabar() || (!frozen && !pila.length)) return;
  // Sin terminar y sin una cuenta a la que volver (se selló sin cuenta, o no se sabe reponer), se queda: soltarlo sería perderlo.
  const acabo = frozen !== null && terminada({ ahora: fotoDe(frozen, vio) }), de = cuentas.get(elPuesto());
  if (porque === "salio" && !acabo && (frozen?.v3 || (de === undefined ? quien : de) === null)) return;
  // Si el juego todavía se arma, la pantalla se suelta apenas se pueda cerrar.
  if (!cerrarElDeAparte(avisar)) return void (porSoltar = suelta);
  anotado = "";
  recordarLaNoche(vio !== null);
  apartarLaNoche(quien);
  volviendo = true;
  try {
    pila = [];
    seVaAReemplazar([]);
    porComprobar = null;
    if (drawn) newDraw("rechazado", -1, true);
    else unfreeze("");
    contarleALaEscena();
  } finally {
    volviendo = false;
  }
  anotado = "";
  avisar();
}

/**
 * Volvió: quien no estaba aparece. Su resultado vuelve tal como estaba, con su comprobante, y el sorteo del reemplazo, si se llegó a
 * hacer, deja de estar a la vista y sigue en Mis sorteos. Si faltaban varias, solo `quien` deja de estar marcada: los premios de las demás
 * se sortean de nuevo desde ahí.
 */
export function volvio(quien: string): boolean {
  const p = elDeAntes();
  if (!p) return false;
  volviendo = true;
  try {
    if (app.drawn) newDraw("rechazado");
    if (app.drawn || !ponerElSello(p.frozen)) return false;
    pila = pila.slice(0, -1);
    seVaAReemplazar([]);
    retomarElResultado(p.drawn);
    aparecio(quien);
    contarleALaEscena();
    return true;
  } finally {
    volviendo = false;
  }
}

/** Escucha lo que se deja al pasar de un sorteo a otro. Devuelve cómo dejar de oír. */
export function oirLaNoche(alCambiar: () => void): () => void {
  avisar = alCambiar;
  const oir = (e: Event): void => {
    if (volviendo) return;
    const { frozen, drawn, faltaron, lugares, enlace } = (e as CustomEvent<LoQueSeDeja>).detail;
    pila = faltaron.length ? [...pila, { frozen, drawn, faltaron, lugares, enlace }] : [];
    if (!pantallaDelShow()) sinContarle = true;
    alCambiar();
  };
  const fuera = new AbortController(), en = { signal: fuera.signal };
  document.addEventListener("tinkazo:se-deja", oir, en);
  // La escena baja con la página quieta, y al recargar llega después que lo guardado. También si llegó mientras el mundo no estaba.
  const llego = (): void => { if (sinContarle) contarleALaEscena(); };
  document.addEventListener(ESCENA_LISTA, llego, en);
  llego();
  return () => fuera.abort();
}

/** Lo usan las pruebas: como recién abierta. */
export function olvidarLaNoche(): void {
  laPaginaSola.abort();
  pila = [];
  porComprobar = porSoltar = null;
  aCiegas = false;
  cuentas.clear();
  anotado = "";
}
