import { acortar as enCorto, ponerLogoDeRuta, rutaDe } from "../enlace-corto";
import { claveDelEvento, esDePrueba } from "../nombre/de-evento";
import { cualEs } from "../nombre/en-compartir";
import { anotado, apartar, dejarLaDeAntes, dejarNombre, deQueEs, elQueCumple, OTRA_VEZ_MS, ponerNombre, seguir } from "../nombre/mio";
import { type Enlace, estaLibre } from "../nombre/red";
import { motivoDe, otras, paraBuscar, proponer } from "../nombre/reglas";
import { eventoUrl, type SorteoDelEvento } from "../protocol/evento";
import { app } from "../state";
import { network } from "../stellar/config";
import { enOrdenDeSalida } from "../ui/agrupar";
import { aSorteoDelEvento, crearEvento, type EventoGuardado, guardarEventos, leerEventos, nuevoId, renombrarEvento, type SorteoGuardado, sorteosDelEvento } from "../ui/eventos";
import { conNumero, direccionPara, direccionPuesta } from "./direccion";
import { conEl, direccionDeEse, porLlevar, sinLosBorrados, unaLista } from "./cambiar";
import { anotar, CAMBIO_EL_EVENTO, type DeAhora, elUltimo, EN_PAUSA, enPausa, esDeUno, eventoDeAhora, eventoDeAntes, eventoEnUso, juntarAlEvento, laCuenta, loAnotado, PAUSA_MS, SACADO, seLlama, sinEvento } from "./cual";

export { direccionPara, direccionPuesta } from "./direccion";

/**
 * Lo que pasa con el evento de ahora (#854): empieza, cambia de nombre, se le juntan los sorteos y su dirección abre siempre los últimos.
 *
 * El nombre vale desde el toque, haya internet o no: los sorteos se guardan en este navegador apenas terminan, y lo que va a la red va aparte.
 * La dirección se pide recién cuando la persona aceptó el nombre sabiendo quién la puede ver, y nunca le quita la suya a otra cosa: si ya
 * tiene dueño se ofrecen dos parecidas. La que se saca, acá o en Mis sorteos, no vuelve sola.
 */
export type Direccion =
  /** `red`: no llegó. `sin`: por ahora no se puede. `quieta`: no tiene, y no se pide sola. `pausa`: espera a que se diga si el evento sigue. */
  | { como: "naciendo" | "listo" | "red" | "sin" | "quieta" | "pausa" }
  | { como: "no"; dir: string; otras: string[] };

let estado: { id: string; va: Direccion } | null = null;
/** Lo que va a la red: por evento, el envío que todavía no salió. El que está saliendo es uno solo. */
const porSalir = new Map<string, Promise<void>>();
let saliendo = "";
/** Cómo va la dirección de ese evento. Del que ya se cerró no se dice nada: a la vista está otro. */
function cambiar(id: string, va: Direccion): void {
  if (loAnotado().ahora?.id !== id) return;
  estado = { id, va };
  document.dispatchEvent(new Event(CAMBIO_EL_EVENTO));
}
export function comoVa(e: DeAhora | null = eventoDeAhora()): Direccion {
  const va = e && estado?.id === e.id ? estado.va : null;
  // Le falta algo y nadie lo está llevando, también si fue antes de recargar: se dice, y se ofrece probar.
  if (e?.dir) return { como: e.falta && (va?.como === "red" || !(porSalir.has(e.id) || saliendo === e.id)) ? "red" : "listo" };
  if (e && !e.pide) return { como: "quieta" };
  if (e && enPausa(e)) return { como: "pausa" };
  // Sin nadie pidiéndola no se está preparando: se ofrece probar.
  return va ?? { como: "red" };
}
/** Lo que se manda y lleva el QR: su dirección, si ya abre. Un enlace corto no: queda con los sorteos de ese momento, y no muestra los que siguen. */
export const loQueAbre = (e: DeAhora | null = eventoDeAhora()): string => (e?.dir ? `${location.origin}/${e.dir}` : "");
/** La que sigue abriendo aunque la nueva todavía no: la que tiene, o la de antes de cambiarle el nombre. */
export const laQueAbreHoy = (e: DeAhora): string => e.dir ?? e.era ?? "";
/** Los que terminaron con el evento en pausa hace poco: si se dice que sigue, entran. */
export const losQueEsperan = (e: DeAhora): NonNullable<DeAhora["esperan"]> => (e.esperan ?? []).filter((x) => Math.abs(Date.now() - x.t) < PAUSA_MS);

const de = (e: Pick<DeAhora, "id">): string => claveDelEvento(e.id);
/** El anotado con ese id, se vea o no: la cuenta puede no haber vuelto todavía. */
const elAnotado = (id: string): DeAhora | undefined => Object.values(loAnotado()).find((e: DeAhora) => e.id === id);
const elGuardado = (id: string): EventoGuardado | undefined => leerEventos(network.name).find((x) => x.id === id);
export const cuantosSorteos = (e: DeAhora): number => elGuardado(e.id)?.sorteos.length ?? 0;
/** Ese evento, sea el de ahora o el que se acaba de cerrar: lo que ya se le juntó llega igual a su página. */
const elDe = (id: string): DeAhora | null => [eventoDeAhora(), eventoDeAntes()].find((e) => e?.id === id) ?? null;

/* ------------------------------------------------------------------ el nombre */
const limpio = (nombre: string): string => nombre.trim().replace(/\s+/g, " ").slice(0, 60);
/** Los nombres que ya se usaron acá: uno repetido juntaría dos noches con el mismo título. */
const yaSeUso = (nombre: string): boolean => leerEventos(network.name).some((e) => e.nombre.toLocaleLowerCase() === nombre.toLocaleLowerCase()) || deQueEs(proponer(nombre)) !== null;
/** El nombre que ya viene puesto: el día de la semana, y si ese ya se usó, la fecha. */
export function sugerir(lang: "es" | "en", hoy = new Date()): string {
  const dia = hoy.toLocaleDateString(lang, { weekday: "long" }), fecha = hoy.toLocaleDateString(lang, { day: "numeric", month: "long" });
  const [a, b] = lang === "es" ? [`Sorteo del ${dia}`, `Sorteo del ${fecha}`] : [`${dia} draw`, `${fecha} draw`];
  if (!yaSeUso(a)) return a;
  let nombre = b;
  for (let n = 2; yaSeUso(nombre) && n < 50; n++) nombre = `${b} ${n}`;
  return nombre;
}

/** Empieza un evento con ese nombre. Desde acá su dirección es pública: solo con un toque de la persona. `puesta`: la del nombre que venía puesto. */
export function empezar(escrito: string, puesta = ""): void {
  const nombre = limpio(escrito), x = loAnotado();
  if (!nombre) return;
  const id = nuevoId(), cuenta = laCuenta();
  guardarEventos(network.name, crearEvento(leerEventos(network.name), cuenta, nombre, id));
  // El que estaba anotado y no se veía, porque la cuenta todavía no volvió o es de otra, no se pierde.
  anotar({ ...x, ...(x.ahora ? { antes: x.ahora } : {}), ahora: { id, nombre, cuenta, t: Date.now(), pide: puesta || direccionPara(nombre), ...(puesta ? { puesta: true as const } : {}) } });
  sumarElQueSeVe();
  void ponerAlDia();
}
/** Se le sacó la dirección: no tiene, no se pide sola y no se publica nada hasta que se toque Ponerle una dirección. */
export const sinDireccion = (e: DeAhora): boolean => !(e.dir || e.pide || e.era);
export function renombrar(escrito: string): void {
  const nombre = limpio(escrito), e = eventoDeAhora();
  if (!e || !nombre || nombre === e.nombre) return;
  const esperaba = enPausa(e);
  guardarEventos(network.name, renombrarEvento(leerEventos(network.name), e.id, nombre));
  seLlama(e.id, nombre);
  const pide = direccionPara(nombre), sirve = !!e.dir && paraBuscar(e.dir) === paraBuscar(pide);
  // La de antes sigue abriendo hasta que la nueva abra. Al que se le sacó la suya le cambia solo el nombre.
  conEl(e.id, { nombre, t: Date.now(), puesta: undefined, ...(sinDireccion(e) ? {} : { falta: true as const }), ...(sirve || sinDireccion(e) ? {} : { dir: undefined, pide, era: e.dir ?? e.era }) });
  // En pausa, ponerle otro nombre es decir que sigue: entran los que esperaban.
  const hoy = eventoDeAhora();
  void (esperaba && hoy ? sigue(hoy) : ponerAlDia());
}
/** Otro evento: el de ahora queda guardado con sus sorteos y su dirección, y se puede volver. */
export function cerrarElEvento(): void {
  const { ahora } = loAnotado();
  anotar(ahora ? { antes: ahora } : {});
}
export function volverAlDeAntes(): void {
  const e = eventoDeAntes();
  if (!e) return;
  anotar({ ahora: e });
  void sigue(e);
}
/** Después de un rato largo sin usarlo: sí, es el mismo evento. */
export function seguirConEste(): void {
  const e = eventoDeAhora();
  if (e) void sigue(e);
}
/**
 * Un evento empezó con un toque: el sorteo que terminó y sigue a la vista, si no era de ninguno, también es de este. Con `esperaba`, el evento ya
 * estaba y se dijo que sigue: entra solo el que se selló con él en pausa.
 */
function sumarElQueSeVe(esperaba = false): void {
  const e = eventoDeAhora(), ultimo = elUltimo(), era = ultimo?.[0].evento;
  if (!e || !ultimo || ultimo[0] !== app.frozen || esDeUno(era) || era === SACADO || (esperaba && era !== EN_PAUSA + e.id)) return;
  ultimo[0].evento = e.id;
  seLlama(e.id, e.nombre);
  juntarAlEvento(...ultimo);
}
/** Entran los que esperaban, y no el que está a la vista si era de otro momento: la persona no lo vio venir. */
function sigue(e: DeAhora): Promise<void> {
  const esperan = losQueEsperan(e);
  conEl(e.id, { t: Date.now(), esperan: esperan.length ? esperan : undefined });
  for (const { enlace, ganadores } of esperan) void juntar({ enlace, ganadores }, e.id);
  sumarElQueSeVe(true);
  return ponerAlDia();
}

/* ---------------------------------------------------------------- los sorteos */
/** De a uno: dos a la vez se pisarían lo guardado, o la dirección. */
function fila(): <T>(f: () => Promise<T>) => Promise<T> {
  let cola: Promise<unknown> = Promise.resolve();
  return (f) => {
    const este = cola.then(f, f);
    cola = este.catch(() => undefined);
    return este;
  };
}
/** Guardar no espera a la red: un sorteo terminado queda en su evento aunque el anterior todavía esté viajando. */
const alGuardar = fila(), enLaRed = fila();

const esElMismo = (a: SorteoDelEvento | null, b: SorteoDelEvento): boolean => !!a && cualEs(a) === cualEs(b) && a.names.join("\n") === b.names.join("\n");

/**
 * Suma un sorteo terminado a ese evento, y devuelve en cuál quedó. Si ya estaba, en este o en otro, queda ahí, en el mismo lugar y con su
 * comprobante más nuevo. En uno que se borró no entra: no vuelve solo. Con un signo de pregunta adelante, el evento estaba en pausa al sellar:
 * si sigue así, el sorteo espera, también mientras la cuenta no vuelve. Null si la persona lo sacó a mano de un evento en Mis sorteos: no
 * vuelve solo a ninguno.
 */
export function juntar(s: SorteoGuardado, cual: string = eventoEnUso()?.id ?? ""): Promise<string | null> {
  const id = cual.replace("?", "");
  return alGuardar(async () => {
    const nuevo = await aSorteoDelEvento(s.enlace, s.ganadores), iguales = new Set([s.enlace]);
    if (!nuevo) return "";
    for (const x of [...leerEventos(network.name).flatMap((ev) => ev.sorteos), ...(elAnotado(id)?.esperan ?? [])]) if (esElMismo(await aSorteoDelEvento(x.enlace, x.ganadores), nuevo)) iguales.add(x.enlace);
    const sacado = new Set([s.enlace]);
    for (const enlace of new Set(leerEventos(network.name).flatMap((ev) => ev.quitados ?? []))) if (esElMismo(await aSorteoDelEvento(enlace, []), nuevo)) sacado.add(enlace);
    // Desde acá no se espera nada: lo que se lee es lo que se guarda.
    const lista = leerEventos(network.name), estaba = lista.filter((ev) => ev.sorteos.some((x) => iguales.has(x.enlace))).map((ev) => ev.id);
    const en = estaba.includes(id) ? id : (estaba[0] ?? (lista.some((ev) => ev.id === id) ? id : ""));
    if (!en) {
      sinLosBorrados();
      return "";
    }
    if (!estaba.length && lista.some((ev) => ev.quitados?.some((x) => sacado.has(x)))) return null;
    const suyo = elDe(en), espera = elAnotado(en), esperan = espera?.esperan?.filter((x) => !iguales.has(x.enlace)) ?? [];
    // Se selló en pausa y no es de ninguno: entra solo si se dijo que el evento sigue. Del que ya no está anotado no se sabe.
    if (cual !== id && !estaba.length && (!espera || enPausa(espera))) {
      if (espera) conEl(en, { esperan: [...losQueEsperan({ ...espera, esperan }), { ...s, t: Date.now() }] });
      return "";
    }
    guardarEventos(
      network.name,
      lista.map((ev) =>
        estaba.includes(ev.id)
          ? { ...ev, sorteos: ev.sorteos.map((x) => (iguales.has(x.enlace) ? s : x)) }
          : ev.id === en && !estaba.length
            ? { ...ev, organizer: (suyo && laCuenta()) || ev.organizer, sorteos: [...ev.sorteos, s] }
            : ev,
      ),
    );
    // El que se sumó recién dice que el evento sigue. Uno de antes que cambió su comprobante, no.
    if (suyo) conEl(en, { usado: true, esperan: esperan.length ? esperan : undefined, cuenta: laCuenta() || suyo.cuenta, ...(estaba.length && enPausa(suyo) ? {} : { t: Date.now() }) });
    llevarSuPagina(en);
    return en;
  });
}

/* --------------------------------------------------------------- la dirección */
/** Lo más largo que guarda el servicio en un enlace es 256 KB. Va en un dato para que la prueba lo achique. */
export const CABE = { letras: 250_000 };

/**
 * El enlace con los sorteos del evento, el mismo que arma Compartir el evento en Mis sorteos: en su orden, con el logo si es uno para todos,
 * y sin los que están en duda. Si no entran todos, van los últimos, y `entran` dice cuántos. Con `solo`, van los de esa lista que siguen
 * estando, y `igual` dice que están todos.
 */
async function elEnlace(guardado: EventoGuardado, solo?: readonly string[]): Promise<{ enlace: Enlace; entran: number | undefined } | "igual" | null> {
  const h = await import("../ui/history").catch(() => null);
  if (!h) return null;
  const { ev, logo } = h.paraSuPagina(guardado), todos = enOrdenDeSalida(await sorteosDelEvento(ev)).filter((s) => !solo || solo.includes(cualEs(s))), cabe = CABE.letras - (logo?.b.length ?? 0);
  if (solo && todos.length === solo.length) return "igual";
  let van = todos, largo = await eventoUrl(ev.nombre, van);
  while (largo.length > cabe && van.length > 1) {
    van = van.slice(-Math.max(1, Math.min(van.length - 1, Math.floor((van.length * cabe) / largo.length))));
    largo = await eventoUrl(ev.nombre, van);
  }
  ponerLogoDeRuta(rutaDe(largo), logo);
  const c = await enCorto(largo);
  if (!c?.borrar) return null;
  return { enlace: { id: c.id, clave: c.corto.split("#")[1] ?? "", permiso: c.borrar, sorteos: van.map(cualEs) }, entran: van.length < todos.length ? van.length : undefined };
}

/** Dos parecidas que están libres. Las primeras son las de siempre, si también tienen dueño, con un número, y si el nombre no se puede usar, sin él. */
async function ofrecer(id: string, dir: string): Promise<void> {
  const candidatas = [...otras(dir), ...[dir, dir, dir, "", "", ""].map(conNumero)].filter((c, i, l) => l.indexOf(c) === i && motivoDe(c) === null && deQueEs(c) === null);
  const libres: string[] = [];
  for (const c of candidatas) {
    if (libres.length === 2) break;
    const r = await estaLibre(c);
    if (r === "red") return cambiar(id, { como: "red" });
    if (r === "libre") libres.push(c);
  }
  cambiar(id, libres.length ? { como: "no", dir, otras: libres } : { como: "sin" });
}

/** Le queda algo por llegar a su página. En pausa también llega lo que ya es suyo, y no se pide la dirección de uno sin sorteos. */
const queda = (e: DeAhora): boolean => !!(e.dir ? e.falta : e.pide && (!enPausa(e) || cuantosSorteos(e)));
/** Las vueltas que esperan, cada evento con las suyas: empezar otro no deja sin llegar lo del anterior. */
const vueltas = new Map<string, { van: number; reloj?: ReturnType<typeof setTimeout> }>();
/** Llegó, o se pide de nuevo: no hay ninguna vuelta esperando. */
function desdeCero(id: string): void {
  clearTimeout(vueltas.get(id)?.reloj);
  vueltas.delete(id);
}
/** Lleva a la red lo que haya cuando le toque: pedido otra vez antes de salir, es el mismo envío. */
function enviar(id: string): Promise<void> {
  const ya = porSalir.get(id);
  if (ya) return ya;
  porLlevar.poner(id, true);
  const este = enLaRed(() => {
    porSalir.delete(id);
    saliendo = id;
    // Lo que falle acá es lo mismo que no haber llegado: se dice y se prueba otra vez.
    return llevar(id).catch(() => noLlego(id));
  }).finally(() => {
    saliendo = "";
    if (loAnotado().ahora?.id === id) document.dispatchEvent(new Event(CAMBIO_EL_EVENTO));
  });
  porSalir.set(id, este);
  return este;
}
/** No llegó: se dice, y se prueba otra vez sola unas pocas veces. Cada vuelta arma lo último que haya, y no hace esperar a nadie. */
function noLlego(id: string): void {
  conEl(id, { falta: true });
  cambiar(id, { como: "red" });
  const van = vueltas.get(id)?.van ?? 0, espera = OTRA_VEZ_MS[van];
  clearTimeout(vueltas.get(id)?.reloj);
  if (espera === undefined) return void vueltas.delete(id);
  vueltas.set(id, { van: van + 1, reloj: setTimeout(() => {
    const e = elDe(id);
    if (!e || queda(e)) void enviar(id);
  }, espera) });
}

/** Lo que hace este archivo con la dirección no es una novedad para él: `emparejar` mira lo que se cambió en otro lado. */
let mia = false;
/** En Compartir el evento, desde Mis sorteos, la dirección también se cambia y se saca: acá pasa a ser la misma. */
export function emparejar(): void {
  if (mia) return;
  sinLosBorrados();
  for (const e of [eventoDeAhora(), eventoDeAntes()]) {
    const dir = e ? anotado(de(e))?.dir : undefined;
    // Con una pedida, la que está anotada es la de antes, que sigue abriendo. Si esa ya no está, la sacaron: tampoco se pide la nueva.
    if (!e || (e.pide ? (dir ? dir === e.era : !e.era) : dir === e.dir)) continue;
    if (dir && e.era) void soltar(e.era);
    conEl(e.id, { dir, pide: undefined, era: undefined, ...(dir ? {} : { falta: undefined, entran: undefined }) });
  }
}

/** Toma esa dirección para el evento. La que ya abre otra cosa de este navegador no, salvo la del ensayo en Prueba, que pasa al evento de verdad. */
async function tomarla(e: DeAhora, dir: string, enlace: Enlace): Promise<Awaited<ReturnType<typeof ponerNombre>>> {
  const suya = deQueEs(dir), delEnsayo = network.name === "mainnet" && suya !== null && esDePrueba(suya);
  return motivoDe(dir) !== null || (suya !== null && suya !== de(e) && !delEnsayo) ? "no" : ponerNombre(de(e), dir, enlace);
}

/**
 * El enlace con que se pidió cada dirección, mientras no se sepa si salió: el servicio se la vuelve a dar a ese, y a otro le diría que ya tiene
 * dueño. Va aparte del evento: aunque cambie de nombre, se borre o venga otro, hay con qué cerrarla.
 */
const porSaber = unaLista(() => `tinkazo.direcciones-por-saber.${network.name}`);
const aMedias = (): Array<[string, Enlace & { dir: string }]> => porSaber.leer().map((x) => [x, JSON.parse(x) as Enlace & { dir: string }]);
const A_MEDIAS = "a-medias";
/** La que se pidió sin saber si salió y ya no la pide nadie: puede estar abierta con los sorteos de entonces. Se recupera su permiso y se deja. */
async function dejarLasDeAMedias(): Promise<void> {
  for (const [x, m] of aMedias()) {
    const { ahora, antes } = loAnotado();
    if (ahora?.pide === m.dir || antes?.pide === m.dir) continue;
    // La que ya es de otra cosa de acá, o la que se soltó sola porque su enlace lleva otra, no se toca.
    const deOtra = elQueCumple((de, suyo) => de !== A_MEDIAS && (suyo.dir === m.dir || suyo.enlace === m.id));
    const r = deOtra === null ? await ponerNombre(A_MEDIAS, m.dir, m) : "no";
    if (r === "no" || (r === "listo" && (await dejarNombre(A_MEDIAS)))) porSaber.poner(x, false);
  }
}

/** Pide esa dirección. Si la vez pasada no se supo si salió, primero con el enlace de entonces, y de ahí pasa a este. */
async function pedirla(e: DeAhora, dir: string, enlace: Enlace): Promise<Awaited<ReturnType<typeof ponerNombre>>> {
  const [cual, medio] = aMedias().find(([, m]) => m.dir === dir) ?? [], { id, clave, permiso } = enlace;
  if (!medio) porSaber.poner(JSON.stringify({ dir, id, clave, permiso }), true);
  else if (medio.id !== id) {
    const r = await tomarla(e, dir, medio);
    if (r !== "listo" && r !== "no") return r;
  }
  const r = await tomarla(e, dir, enlace);
  if (r !== "red") porSaber.poner(cual ?? JSON.stringify({ dir, id, clave, permiso }), false);
  return r;
}

/** Lo que se guardó o se pidió mientras viajaba `llevo` sigue faltando, también si se cierra la página antes de que salga. */
const sigueFaltando = (id: string, llevo: string): boolean => porSalir.has(id) || JSON.stringify(elGuardado(id)) !== llevo;

/**
 * Uno de más antes, que solo está en Mis sorteos: si tiene dirección, abre lo último. La que se puso cuando todavía no cambiaban solas cambia
 * recién al mandarla, así que acá solo deja de mostrar lo que se sacó.
 */
async function llevarElDeMasAntes(ev: EventoGuardado): Promise<void> {
  const llevo = JSON.stringify(ev);
  await direccionDeEse(ev.id);
  const m = anotado(de(ev));
  if (m) {
    const hecho = await elEnlace(ev, m.aMano && m.sorteos);
    if (!hecho || (hecho !== "igual" && (await seguir(de(ev), hecho.enlace)) === "red")) return noLlego(ev.id);
  }
  desdeCero(ev.id);
  porLlevar.poner(ev.id, sigueFaltando(ev.id, llevo));
}

async function llevar(id: string): Promise<void> {
  emparejar();
  const e = elDe(id), ev = elGuardado(id);
  if (ev && !e) return llevarElDeMasAntes(ev);
  if (!e || !ev || !(e.dir || e.pide)) return porLlevar.poner(id, false);
  const llevo = JSON.stringify(ev), hecho = await elEnlace(ev);
  if (!hecho || hecho === "igual") return noLlego(id);
  const { enlace, entran } = hecho;
  /** Llegó. */
  const falta = (): true | undefined => {
    const sigue = sigueFaltando(id, llevo);
    porLlevar.poner(id, sigue);
    return sigue || undefined;
  };
  mia = true;
  try {
    let { pide, puesta } = e;
    if (e.dir) {
      const r = await seguir(de(e), enlace);
      if (r === "red") return noLlego(id);
      if (r !== "perdido") {
        desdeCero(id);
        if (r === "listo") conEl(id, { falta: falta(), entran });
        return cambiar(id, { como: "listo" });
      }
      // Pasó mucho tiempo sin que entrara nadie y ya no es suya: se pide de nuevo.
      conEl(id, { dir: undefined, pide: e.dir });
      pide = e.dir;
      puesta = undefined;
    }
    let dir = pide ?? "", r = await pedirla(e, dir, enlace);
    for (let n = 0; r === "no" && puesta && n < 3; n++) r = await pedirla(e, (dir = conNumero(e.nombre)), enlace);
    if (r === "listo") {
      desdeCero(id);
      if (e.era && e.era !== dir) void soltar(e.era);
      // Lo borraron mientras se pedía: no queda abierta.
      if (!elGuardado(id)) return dejarLaDelBorrado(id);
    }
    // Mientras tanto pidió otra: esa va detrás, y esta se deja cuando la otra abra. Otra pestaña pudo anotar esta misma, y no es otra.
    const hoy = elDe(id);
    if (hoy?.pide !== pide && !(r === "listo" && hoy?.dir === dir)) return r === "listo" ? conEl(id, { era: dir }) : undefined;
    // La de antes, que puede estar mandada, trae lo último mientras se consigue otra.
    if (r !== "listo" && r !== "red" && e.era) await seguir(de(e), enlace);
    if (r === "no") return await ofrecer(id, dir);
    if (r === "red") return noLlego(id);
    if (r !== "listo") return cambiar(id, { como: "sin" });
    conEl(id, { dir, entran, pide: undefined, falta: falta(), era: undefined });
    cambiar(id, { como: "listo" });
  } finally {
    mia = false;
    emparejar();
    void enLaRed(dejarLasDeAMedias);
  }
}

/** Lo último va a su página, sin decir nada mientras tanto. */
export function llevarSuPagina(id: string): void {
  desdeCero(id);
  void enviar(id);
  // Después de pedirlo, así se lee que va en camino.
  conEl(id, { falta: true });
}
/**
 * La dirección abre el evento con todos sus sorteos. Si todavía no tiene una, pide la de su nombre, o `pedida`, que es la que se tocó. Sin
 * internet no frena nada: los sorteos ya están juntos acá, y se prueba otra vez.
 */
export function ponerAlDia(pedida?: string, id = eventoDeAhora()?.id): Promise<void> {
  if (!id) return Promise.resolve();
  const antes = elDe(id);
  if (pedida) conEl(id, { pide: pedida, t: Date.now() });
  // En pausa, pedirla es decir que sigue: entran los que esperaban.
  if (pedida && antes && enPausa(antes)) return sigue(antes);
  const e = elDe(id);
  if (!e || !(e.dir || e.pide)) return Promise.resolve();
  desdeCero(id);
  const va = enviar(id);
  cambiar(id, { como: e.dir ? "listo" : "naciendo" });
  return va;
}
/** La dirección que le toca por su nombre. Con el que venía puesto es otra vez una con número, que no se adivina. */
export const laDeSuNombre = (e: DeAhora): string => (e.puesta ? direccionPuesta(e.nombre) : direccionPara(e.nombre));

const porDejar = unaLista(() => "tinkazo.direcciones-por-dejar");
/** Esa dirección deja de abrir. Si ahora no se puede, se prueba al volver a abrir la herramienta. */
async function soltar(dir?: string): Promise<void> {
  if (dir) porDejar.poner(dir, true);
  for (const una of porDejar.leer()) if (await dejarLaDeAntes(una)) porDejar.poner(una, false);
  // En la misma fila en que se piden: ninguna se deja mientras se la está pidiendo.
  await enLaRed(dejarLasDeAMedias);
}
export function dejarLaDelBorrado(id: string): void {
  void soltar(apartar(claveDelEvento(id)));
}
/** La persona saca la que abre hoy, aunque haya pedido otra: deja de abrir, y no se pide ninguna hasta que lo toque. False si no se pudo, y entonces sigue. */
export function sacarLaDireccion(): Promise<boolean> {
  // La del que se está viendo: mientras le toca su turno se puede empezar otro evento.
  const e = eventoDeAhora();
  return enLaRed(async () => {
    if (!e || !(await dejarNombre(de(e)))) return false;
    desdeCero(e.id);
    emparejar();
    void soltar();
    return true;
  });
}

/** Al abrir la herramienta, al entrar con la cuenta y al volver internet: lo que quedó sin llegar a la página, llega. */
export function alAbrir(): void {
  emparejar();
  void soltar();
  const e = eventoDeAhora(), antes = eventoDeAntes();
  if (e && queda(e)) void ponerAlDia();
  if (antes && queda(antes)) llevarSuPagina(antes.id);
  if (sinEvento()) return;
  // Los de más antes. El de ahora y el anterior van arriba, cuando vuelve su cuenta.
  const x = loAnotado();
  for (const id of porLlevar.leer()) if (id !== x.ahora?.id && id !== x.antes?.id) llevarSuPagina(id);
}
