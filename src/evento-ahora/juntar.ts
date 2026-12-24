import { acortar as enCorto } from "../enlace-corto";
import { claveDelEvento, esDePrueba } from "../nombre/de-evento";
import { cualEs } from "../nombre/en-compartir";
import { anotado, apartar, dejarLaDeAntes, dejarNombre, deQueEs, OTRA_VEZ_MS, ponerNombre, seguir } from "../nombre/mio";
import { type Enlace, estaLibre } from "../nombre/red";
import { acortar, motivoDe, otras, paraBuscar, proponer } from "../nombre/reglas";
import { eventoUrl, type SorteoDelEvento } from "../protocol/evento";
import { network } from "../stellar/config";
import { aSorteoDelEvento, crearEvento, type EventoGuardado, guardarEventos, leerEventos, nuevoId, renombrarEvento, type SorteoGuardado, sorteosDelEvento } from "../ui/eventos";
import { conEl, sinLosBorrados } from "./cambiar";
import { anotar, CAMBIO_EL_EVENTO, type DeAhora, enPausa, eventoDeAhora, eventoDeAntes, eventoEnUso, laCuenta, loAnotado, seLlama, sumarElQueSeVe } from "./cual";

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
/** El enlace corto de lo último que se armó: abre siempre, también si la dirección todavía no. */
let corto: { id: string; url: string } | null = null;
/** Cómo va la dirección de ese evento. Del que ya se cerró no se dice nada: a la vista está otro. */
function cambiar(id: string, va: Direccion): void {
  if (loAnotado().ahora?.id !== id) return;
  estado = { id, va };
  document.dispatchEvent(new Event(CAMBIO_EL_EVENTO));
}
export function comoVa(e: DeAhora | null = eventoDeAhora()): Direccion {
  const va = e && estado?.id === e.id ? estado.va : null;
  if (e?.dir) return { como: e.falta && va?.como === "red" ? "red" : "listo" };
  if (e && !e.pide) return { como: "quieta" };
  if (e && enPausa(e)) return { como: "pausa" };
  // Sin nadie pidiéndola no se está preparando: se ofrece probar.
  return va ?? { como: "red" };
}
/** Lo que se manda y lleva el QR: la dirección con nombre si ya abre, y si no el enlace corto. Vacío mientras nace, o si la sacó. */
export function loQueAbre(e: DeAhora | null = eventoDeAhora()): string {
  if (!e) return "";
  return e.dir ? `${location.origin}/${e.dir}` : e.pide && corto?.id === e.id ? corto.url : "";
}

const de = (e: Pick<DeAhora, "id">): string => claveDelEvento(e.id);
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

/** La dirección de un nombre escrito. Uno muy corto, o que empieza con un número, lleva la palabra adelante. */
export function direccionPara(nombre: string): string {
  const dir = proponer(nombre);
  return dir && ["corta", "letra"].includes(motivoDe(dir) ?? "") ? proponer(`evento ${dir}`) : dir;
}
/** Con un número al final. El nombre que viene puesto es el mismo para todos los que organizan ese día: así cada uno tiene la suya, y no se adivina. */
function conNumero(nombre: string): string {
  const base = acortar(proponer(nombre), 25);
  let dir = "";
  // Del 2 al 9: el cero y el uno se leen como letras.
  for (let n = 0; n < 5 && (!dir || motivoDe(dir) !== null); n++) dir = `${base}-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (x) => 2 + (x % 8)).join("")}`;
  return dir;
}
const puestas = new Map<string, string>();
/** La dirección del nombre que viene puesto: la misma que se muestra antes de aceptarlo. */
export function direccionPuesta(nombre: string): string {
  const dir = puestas.get(nombre) ?? conNumero(nombre);
  puestas.set(nombre, dir);
  return dir;
}

/** Empieza un evento con ese nombre. Desde acá su dirección es pública: solo con un toque de la persona. `puesta`: la del nombre que venía puesto. */
export function empezar(escrito: string, puesta = ""): void {
  const nombre = limpio(escrito), x = loAnotado();
  if (!nombre) return;
  const id = nuevoId(), cuenta = laCuenta();
  guardarEventos(network.name, crearEvento(leerEventos(network.name), cuenta, nombre, id));
  anotar({ ...x, ahora: { id, nombre, cuenta, t: Date.now(), pide: puesta || direccionPara(nombre), ...(puesta ? { puesta: true as const } : {}) } });
  sumarElQueSeVe();
  void ponerAlDia();
}
export function renombrar(escrito: string): void {
  const nombre = limpio(escrito), e = eventoDeAhora();
  if (!e || !nombre || nombre === e.nombre) return;
  guardarEventos(network.name, renombrarEvento(leerEventos(network.name), e.id, nombre));
  seLlama(e.id, nombre);
  const pide = direccionPara(nombre), sirve = !!e.dir && paraBuscar(e.dir) === paraBuscar(pide);
  // La de antes sigue abriendo hasta que la nueva abra.
  conEl(e.id, { nombre, t: Date.now(), falta: true, ...(sirve ? {} : { dir: undefined, pide, puesta: undefined, era: e.dir ?? e.era }) });
  void ponerAlDia();
}
/** Otro evento: el de ahora queda guardado con sus sorteos y su dirección, y se puede volver. */
export function cerrarElEvento(): void {
  const { ahora } = loAnotado();
  anotar(ahora ? { antes: ahora } : {});
}
export function volverAlDeAntes(): void {
  const e = eventoDeAntes();
  if (!e) return;
  anotar({ ahora: { ...e, t: Date.now() } });
  sumarElQueSeVe();
  void ponerAlDia();
}
/** Después de un rato largo sin usarlo: sí, es el mismo evento. */
export function seguirConEste(): void {
  const e = eventoDeAhora();
  if (!e) return;
  conEl(e.id, { t: Date.now() });
  sumarElQueSeVe();
  void ponerAlDia();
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
 * comprobante más nuevo. En uno que se borró no entra: no vuelve solo.
 */
export function juntar(s: SorteoGuardado, id: string = eventoEnUso()?.id ?? ""): Promise<string> {
  return alGuardar(async () => {
    const nuevo = await aSorteoDelEvento(s.enlace, s.ganadores), iguales = new Set([s.enlace]);
    if (!nuevo) return "";
    for (const x of leerEventos(network.name).flatMap((ev) => ev.sorteos)) if (esElMismo(await aSorteoDelEvento(x.enlace, x.ganadores), nuevo)) iguales.add(x.enlace);
    // Desde acá no se espera nada: lo que se lee es lo que se guarda.
    const lista = leerEventos(network.name), estaba = lista.filter((ev) => ev.sorteos.some((x) => iguales.has(x.enlace))).map((ev) => ev.id);
    const en = estaba.includes(id) ? id : (estaba[0] ?? (lista.some((ev) => ev.id === id) ? id : ""));
    if (!en) {
      sinLosBorrados();
      return "";
    }
    guardarEventos(
      network.name,
      lista.map((ev) =>
        estaba.includes(ev.id)
          ? { ...ev, sorteos: ev.sorteos.map((x) => (iguales.has(x.enlace) ? s : x)) }
          : ev.id === en && !estaba.length
            ? { ...ev, organizer: laCuenta() || ev.organizer, sorteos: [...ev.sorteos, s] }
            : ev,
      ),
    );
    const e = elDe(en);
    if (!e) return en;
    // El que se sumó recién dice que el evento sigue. Uno de antes que cambió su comprobante, no.
    const sigue = !estaba.length || !enPausa(e);
    conEl(en, { falta: true, cuenta: laCuenta() || e.cuenta, ...(sigue ? { t: Date.now() } : {}) });
    if (sigue) llevarSuPagina(en);
    return en;
  });
}

/* --------------------------------------------------------------- la dirección */
/** Lo más largo que guarda el servicio en un enlace es 256 KB. Va en un dato para que la prueba lo achique. */
export const CABE = { letras: 250_000 };

/** El enlace con los sorteos del evento. Si no entran todos, van los últimos, y `entran` dice cuántos. */
async function elEnlace(ev: EventoGuardado): Promise<{ enlace: Enlace; entran: number | undefined } | null> {
  const todos = await sorteosDelEvento(ev);
  let van = todos, largo = await eventoUrl(ev.nombre, van);
  while (largo.length > CABE.letras && van.length > 1) {
    van = van.slice(-Math.max(1, Math.min(van.length - 1, Math.floor((van.length * CABE.letras) / largo.length))));
    largo = await eventoUrl(ev.nombre, van);
  }
  const c = await enCorto(largo);
  if (!c?.borrar) return null;
  corto = { id: ev.id, url: c.corto };
  return { enlace: { id: c.id, clave: c.corto.split("#")[1] ?? "", permiso: c.borrar, sorteos: van.map(cualEs) }, entran: van.length < todos.length ? van.length : undefined };
}

/** Dos parecidas que están libres. Las primeras son las de siempre, y si también tienen dueño, con un número. */
async function ofrecer(id: string, dir: string): Promise<void> {
  const candidatas = [...otras(dir), conNumero(dir), conNumero(dir), conNumero(dir)].filter((c, i, l) => l.indexOf(c) === i && motivoDe(c) === null && deQueEs(c) === null);
  const libres: string[] = [];
  for (const c of candidatas) {
    if (libres.length === 2) break;
    const r = await estaLibre(c);
    if (r === "red") return cambiar(id, { como: "red" });
    if (r === "libre") libres.push(c);
  }
  cambiar(id, libres.length ? { como: "no", dir, otras: libres } : { como: "sin" });
}

let reloj: ReturnType<typeof setTimeout> | undefined, vuelta = 0;
/** Llegó, o se pide de nuevo: no hay ninguna vuelta esperando. */
function desdeCero(): void {
  clearTimeout(reloj);
  vuelta = 0;
}
/** No llegó: se dice, y se prueba otra vez sola unas pocas veces. Cada vuelta arma lo último que haya, y no hace esperar a nadie. */
function noLlego(id: string): void {
  conEl(id, { falta: true });
  cambiar(id, { como: "red" });
  const espera = OTRA_VEZ_MS[vuelta++];
  clearTimeout(reloj);
  if (espera === undefined) return;
  reloj = setTimeout(() => {
    const e = elDe(id);
    if (e && !enPausa(e)) void enLaRed(() => llevar(id));
  }, espera);
}

/** Lo que hace este archivo con la dirección no es una novedad para él: `emparejar` mira lo que se cambió en otro lado. */
let mia = false;
/** En Compartir el evento, desde Mis sorteos, la dirección también se cambia y se saca: acá pasa a ser la misma. */
export function emparejar(): void {
  if (mia) return;
  sinLosBorrados();
  for (const e of [eventoDeAhora(), eventoDeAntes()]) {
    const dir = e ? anotado(de(e))?.dir : undefined;
    // Con una pedida, la que está anotada es la de antes, que sigue abriendo.
    if (!e || dir === e.dir || (e.pide && (!dir || dir === e.era))) continue;
    if (e.era && e.era !== dir) void soltar(e.era);
    conEl(e.id, { dir, pide: undefined, puesta: undefined, era: undefined, ...(dir ? {} : { falta: undefined, entran: undefined }) });
  }
}

/** Toma esa dirección para el evento. La que ya abre otra cosa de este navegador no, salvo la del ensayo en Prueba, que pasa al evento de verdad. */
async function tomarla(e: DeAhora, dir: string, enlace: Enlace): Promise<Awaited<ReturnType<typeof ponerNombre>>> {
  const suya = deQueEs(dir), delEnsayo = network.name === "mainnet" && suya !== null && esDePrueba(suya);
  return motivoDe(dir) !== null || (suya !== null && suya !== de(e) && !delEnsayo) ? "no" : ponerNombre(de(e), dir, enlace);
}

async function llevar(id: string): Promise<void> {
  emparejar();
  const e = elDe(id), ev = elGuardado(id);
  if (!e || !ev || !(e.dir || e.pide)) return;
  const hecho = await elEnlace(ev);
  if (!hecho) return noLlego(id);
  const { enlace, entran } = hecho;
  mia = true;
  try {
    let { pide, puesta } = e;
    if (e.dir) {
      const r = await seguir(de(e), enlace);
      if (r === "red") return noLlego(id);
      if (r !== "perdido") {
        desdeCero();
        // Un sorteo que se sumó mientras tanto viene detrás, con su propia vuelta.
        if (r === "listo") conEl(id, { falta: undefined, entran });
        return cambiar(id, { como: "listo" });
      }
      // Pasó mucho tiempo sin que entrara nadie y ya no es suya: se pide de nuevo.
      conEl(id, { dir: undefined, pide: e.dir });
      pide = e.dir;
      puesta = undefined;
    }
    let dir = pide ?? "", r = await tomarla(e, dir, enlace);
    for (let n = 0; r === "no" && puesta && n < 3; n++) r = await tomarla(e, (dir = conNumero(e.nombre)), enlace);
    if (r === "listo") {
      desdeCero();
      if (e.era && e.era !== dir) void soltar(e.era);
      // Lo borraron mientras se pedía: no queda abierta.
      if (!elGuardado(id)) return dejarLaDelBorrado(id);
    }
    // Mientras tanto pidió otra: esa va detrás, y esta se deja cuando la otra abra.
    if (elDe(id)?.pide !== pide) return r === "listo" ? conEl(id, { era: dir }) : undefined;
    if (r === "no") return await ofrecer(id, dir);
    if (r === "red") return noLlego(id);
    if (r !== "listo") return cambiar(id, { como: "sin" });
    conEl(id, { dir, entran, pide: undefined, puesta: undefined, falta: undefined, era: undefined });
    cambiar(id, { como: "listo" });
  } finally {
    mia = false;
    emparejar();
  }
}

/** Lo último va a su página, sin decir nada mientras tanto. */
export function llevarSuPagina(id: string): void {
  desdeCero();
  void enLaRed(() => llevar(id));
}
/**
 * La dirección abre el evento con todos sus sorteos. Si todavía no tiene una, pide la de su nombre, o `pedida`, que es la que se tocó. Sin
 * internet no frena nada: los sorteos ya están juntos acá, y se prueba otra vez.
 */
export function ponerAlDia(pedida?: string, id = eventoDeAhora()?.id): Promise<void> {
  if (!id) return Promise.resolve();
  if (pedida) conEl(id, { pide: pedida, puesta: undefined, t: Date.now() });
  const e = elDe(id);
  if (!e || !(e.dir || e.pide)) return Promise.resolve();
  desdeCero();
  cambiar(id, { como: e.dir ? "listo" : "naciendo" });
  return enLaRed(() => llevar(id));
}

const POR_DEJAR = "tinkazo.direcciones-por-dejar";
const lasPorDejar = (): string[] => {
  try {
    const l = JSON.parse(localStorage.getItem(POR_DEJAR) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const anotarPorDejar = (l: string[]): void => {
  try {
    if (l.length) localStorage.setItem(POR_DEJAR, JSON.stringify(l));
    else localStorage.removeItem(POR_DEJAR);
  } catch {
    /* sin almacenamiento tampoco quedó anotada como suya */
  }
};
/** Esa dirección deja de abrir. Si ahora no se puede, se prueba al volver a abrir la herramienta. */
async function soltar(dir?: string): Promise<void> {
  if (dir) anotarPorDejar([...new Set([...lasPorDejar(), dir])]);
  for (const una of lasPorDejar()) if (await dejarLaDeAntes(una)) anotarPorDejar(lasPorDejar().filter((x) => x !== una));
}
export function dejarLaDelBorrado(id: string): void {
  const dir = apartar(claveDelEvento(id));
  if (dir) void soltar(dir);
}
/** La persona la saca: deja de abrir, y no se pide otra hasta que lo toque. False si no se pudo, y entonces sigue. */
export function sacarLaDireccion(): Promise<boolean> {
  return enLaRed(async () => {
    const e = eventoDeAhora();
    if (!e || !(await dejarNombre(de(e)))) return false;
    corto = null;
    emparejar();
    return true;
  });
}

/** Al abrir la herramienta, al entrar con la cuenta y al volver internet: lo que quedó sin llegar a la página, llega. */
export function alAbrir(): void {
  emparejar();
  void soltar();
  const e = eventoDeAhora(), antes = eventoDeAntes();
  const queda = (x: DeAhora | null): x is DeAhora => !!x && !enPausa(x) && !!(x.pide || (x.dir && x.falta));
  if (queda(e)) void ponerAlDia();
  if (queda(antes)) llevarSuPagina(antes.id);
}
