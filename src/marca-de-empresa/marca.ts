import type { ColorDeCampana, TipoDePaso } from "../campana/modelo";
import { seVeDesde } from "../campana/de-quien";
import { cuentaConectada } from "../campana/en-curso";
import { huellaLogo, validarLogo, type Logo } from "../logo";

/**
 * La marca de quien organiza un sorteo de empresa (docs/ux.md, "Tu marca"): su nombre, su logo, su color, sus redes y las bases que
 * escribió. Queda en este navegador, atada a la cuenta, y nada de esto es parte del sorteo: no cambia lo que se sella ni quién gana.
 *
 * Una marca guardada sin cuenta vale para la primera que entre, igual que el borrador de una campaña (`campana/borrador.ts`). La de
 * otra cuenta no se ve ni se borra. Quien ya hizo una campaña y todavía no guardó su marca la encuentra armada con lo de la última.
 *
 * `marcaActiva()` es la marca con la que se está sorteando ahora, o null. Es lo que miran las demás pantallas: sin ella, la
 * herramienta no ofrece logo de ninguna forma. Este archivo baja con la herramienta: no trae nada pesado ni toca la página. Poner y
 * sacar la marca de un sorteo está en `activa.ts`.
 */

export interface RedDeMarca {
  tipo: TipoDePaso;
  url: string;
}
/**
 * Las bases que se guardaron: lo escrito a mano en cada idioma, o null si en ese no se escribió nada, con las que se escribían solas en esa
 * campaña. Con eso, al usarlas en otra con otro premio u otra fecha, el creador sabe que no coinciden y lo dice (`crear/bases.ts`).
 */
export interface BasesDeMarca {
  es: string | null;
  en: string | null;
  moldeEs: string | null;
  moldeEn: string | null;
}
export interface Marca {
  nombre: string;
  /** El logo de siempre, el que va en el sorteo. */
  logo: Logo | null;
  /** El que va sobre lo oscuro (el show), si quien organiza hizo uno. */
  oscuro: Logo | null;
  color: ColorDeCampana | null;
  redes: RedDeMarca[];
  bases: BasesDeMarca | null;
}
interface Guardada extends Marca {
  duena: string | null;
  /** La última vez que se tocó, en milisegundos. */
  u: number;
}
interface Almacen {
  marcas: Guardada[];
  activa: { duena: string | null; desde: number } | null;
  aviso: AvisoDeMarca | null;
}
/**
 * Lo que la herramienta tiene para decir de la marca, en una línea. `puesto`: el logo de antes sigue en los sorteos y ahora se cambia en Tu
 * marca. `espera`: Tu marca ya tenía otro logo, y el de antes no va. `sigue`: la marca viene puesta de otro día. Nunca se saca sola.
 */
export type AvisoDeMarca = "puesto" | "espera" | "sigue";
const AVISOS: readonly AvisoDeMarca[] = ["puesto", "espera", "sigue"];

export const CLAVE_DE_LA_MARCA = "tinkazo.marca.v1";
/** Dónde deja su formulario Crear campaña (`CLAVE_DE_GUARDADO` de `crear/estado.ts`, que una prueba ata). */
export const CLAVE_DEL_FORMULARIO = "tinkazo.crear-campana.v1";
/** El borrador de una campaña por activar (`CLAVE_DEL_BORRADOR` de `campana/borrador.ts`, que una prueba ata). */
export const CLAVE_DEL_BORRADOR = "tinkazo.campana.borrador";
export const CLAVE_DE_LA_CUENTA_DEL_BORRADOR = "tinkazo.campana.borrador.cuenta";
/** Pasado un día sin sortear con ella, al abrir se dice que la marca sigue puesta. No se saca: quien la dejó lista la encuentra igual. */
export const DURA_ACTIVA = 24 * 3_600_000;
/** Lo más que pesa el logo de una marca: lo mismo que acepta una campaña (`crear/logo.ts`), así el mismo archivo sirve en los dos lados. */
export const MAXIMO_DEL_LOGO_DE_MARCA = 40 * 1024;
/** Si un logo entra en una campaña. Los de la herramienta de antes podían pesar un poco más (`LOGO_MAX_BYTES`). */
export const entraEnUnaCampana = (l: Logo): boolean => (l.b.length / 4) * 3 - (l.b.endsWith("==") ? 2 : l.b.endsWith("=") ? 1 : 0) <= MAXIMO_DEL_LOGO_DE_MARCA;
export const MAXIMO_DEL_NOMBRE = 40;
/** Las marcas de cuántas cuentas se recuerdan en un mismo aparato. */
const MAX_MARCAS = 3;
const MAX_REDES = 6;
const COLORES: readonly ColorDeCampana[] = ["rojo", "naranja", "amarillo", "verde", "azul", "morado"];
export const REDES_DE_MARCA: readonly TipoDePaso[] = ["instagram", "tiktok", "facebook", "whatsapp", "x", "youtube", "enlace"];

export const marcaVacia = (): Marca => ({ nombre: "", logo: null, oscuro: null, color: null, redes: [], bases: null });
/** Si todavía no tiene nada que la distinga. */
export const sinNada = (m: Marca): boolean => m.nombre.trim() === "" && !m.logo && !m.color && m.redes.length === 0;

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, tope: number): string => (typeof x === "string" ? x.slice(0, tope) : "");
const logoDe = (x: unknown): Logo | null => validarLogo(x)?.logo ?? null;
/** El logo de una campaña guarda los mismos bytes con otros nombres. */
const logoDeCampana = (x: unknown): Logo | null => (esObjeto(x) ? logoDe({ t: x.tipo, b: x.datos }) : null);
const colorDe = (x: unknown): ColorDeCampana | null => COLORES.find((c) => c === x) ?? null;
function redesDe(x: unknown): RedDeMarca[] {
  const vistas = new Set<string>(), salen: RedDeMarca[] = [];
  for (const r of Array.isArray(x) ? (x as unknown[]) : []) {
    if (!esObjeto(r) || typeof r.url !== "string" || !/^https:\/\//u.test(r.url) || r.url.length > 300) continue;
    const tipo = REDES_DE_MARCA.find((t) => t === r.tipo);
    if (!tipo || vistas.has(tipo) || salen.length >= MAX_REDES) continue;
    vistas.add(tipo);
    salen.push({ tipo, url: r.url });
  }
  return salen;
}
const unasBases = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" && x.length <= 6001 ? x : null);
function basesDe(x: unknown): BasesDeMarca | null {
  if (!esObjeto(x)) return null;
  const es = unasBases(x.es), en = unasBases(x.en);
  return es === null && en === null ? null : { es, en, moldeEs: es && unasBases(x.moldeEs), moldeEn: en && unasBases(x.moldeEn) };
}

function guardadaDe(x: unknown): Guardada | null {
  if (!esObjeto(x)) return null;
  return {
    nombre: texto(x.nombre, MAXIMO_DEL_NOMBRE), logo: logoDe(x.logo), oscuro: logoDe(x.oscuro), color: colorDe(x.color), redes: redesDe(x.redes), bases: basesDe(x.bases),
    duena: typeof x.duena === "string" && x.duena !== "" ? x.duena : null, u: typeof x.u === "number" ? x.u : 0,
  };
}
const vacio = (): Almacen => ({ marcas: [], activa: null, aviso: null });
function limpio(x: unknown): Almacen {
  if (!esObjeto(x)) return vacio();
  const a = x.activa;
  return {
    marcas: (Array.isArray(x.marcas) ? (x.marcas as unknown[]) : []).map(guardadaDe).filter((m): m is Guardada => m !== null).slice(0, MAX_MARCAS),
    activa: esObjeto(a) && typeof a.desde === "number" ? { duena: typeof a.duena === "string" && a.duena !== "" ? a.duena : null, desde: a.desde } : null,
    aviso: AVISOS.find((v) => v === x.aviso) ?? null,
  };
}

/** Lo leído la última vez, con el texto de donde salió: mirar la marca es algo que se hace seguido, y su logo se valida una vez. */
let leido: { crudo: string | null; a: Almacen } | null = null;
/** Lo que vale hasta recargar si el navegador no deja guardar. */
let respaldo: Almacen | null = null;
const oyentes = new Set<() => void>();

function leer(): Almacen {
  if (respaldo) return respaldo;
  try {
    const crudo = localStorage.getItem(CLAVE_DE_LA_MARCA);
    if (leido && leido.crudo === crudo) return leido.a;
    const a = crudo === null ? vacio() : limpio(JSON.parse(crudo));
    leido = { crudo, a };
    return a;
  } catch {
    return vacio();
  }
}
function escribir(a: Almacen, callado = false): boolean {
  let guardado = true;
  try {
    localStorage.setItem(CLAVE_DE_LA_MARCA, JSON.stringify({ v: 1, ...a }));
    respaldo = null;
  } catch {
    respaldo = a;
    guardado = false;
  }
  if (!callado) avisar();
  return guardado;
}
function avisar(): void {
  for (const fn of [...oyentes]) fn();
}
/** Avisa cada vez que cambia la marca, o si se sortea con ella. Devuelve con qué dejar de oír. */
export function alCambiarLaMarca(fn: () => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === CLAVE_DE_LA_MARCA) avisar();
  });
}

/** La que se ve desde esta cuenta: la suya, después la que no es de nadie y, sin haber entrado, la última que se usó. */
function laQueSeVe(a: Almacen, cuenta: string | null): Guardada | null {
  const vistas = a.marcas.filter((m) => seVeDesde(m.duena, cuenta)).sort((x, y) => y.u - x.u);
  return vistas.find((m) => cuenta !== null && m.duena === cuenta) ?? vistas[0] ?? null;
}
const sinDuena = ({ duena: _, u: __, ...m }: Guardada): Marca => m;

/* ------------------------------------------------------------- la última campaña */

/** La marca con que se armó una campaña: su formulario (Crear campaña) o la campaña ya armada (el borrador). */
export function marcaDeUnaCampana(x: unknown): Marca | null {
  if (!esObjeto(x)) return null;
  const empresa = esObjeto(x.empresa) ? x.empresa : null;
  // Las bases no: nombran el premio y la fecha de esa campaña, y se guardan solo si alguien lo pide.
  const m: Marca = {
    nombre: texto(empresa ? empresa.nombre : x.nombre, MAXIMO_DEL_NOMBRE).trim(),
    logo: logoDeCampana(empresa ? empresa.logo : x.logo),
    oscuro: null,
    color: colorDe(empresa ? empresa.color : x.color),
    redes: redesDe(x.pasos),
    bases: null,
  };
  return m.nombre === "" && !m.logo ? null : m;
}
function deLaUltimaCampana(cuenta: string | null): Marca | null {
  const abrir = (clave: string): Marca | null => {
    try {
      const crudo = localStorage.getItem(clave);
      return crudo && crudo.length <= 400_000 ? marcaDeUnaCampana(JSON.parse(crudo)) : null;
    } catch {
      return null;
    }
  };
  let duena: string | null = null;
  try {
    duena = localStorage.getItem(CLAVE_DE_LA_CUENTA_DEL_BORRADOR) || null;
  } catch {
    /* sin almacenamiento tampoco hay campaña */
  }
  return seVeDesde(duena, cuenta) ? abrir(CLAVE_DEL_FORMULARIO) ?? abrir(CLAVE_DEL_BORRADOR) : null;
}

/* ------------------------------------------------------------- leer y guardar */

/** La marca de esta cuenta. Si no guardó ninguna, la de su última campaña. Null si no hay ninguna de las dos. */
export function leerMarca(cuenta: string | null = cuentaConectada()): Marca | null {
  const g = laQueSeVe(leer(), cuenta);
  return g ? sinDuena(g) : deLaUltimaCampana(cuenta);
}
/** Solo la que se guardó, sin mirar la última campaña. */
export function marcaGuardada(cuenta: string | null = cuentaConectada()): Marca | null {
  const g = laQueSeVe(leer(), cuenta);
  return g && sinDuena(g);
}
/** Si este logo es el de la marca de otra cuenta que usó este aparato: no es de quien está ahora. */
export const esDeOtraCuenta = (huella: string, cuenta: string | null = cuentaConectada()): boolean =>
  leer().marcas.some((m) => m.logo !== null && !seVeDesde(m.duena, cuenta) && huellaLogo(m.logo) === huella);
/** Guarda lo que cambió de la marca de esta cuenta. Devuelve si quedó en el navegador: si no, vale hasta cerrarlo. */
export function guardarMarca(cambio: Partial<Marca>, cuenta: string | null = cuentaConectada()): boolean {
  const a = leer(), antes = laQueSeVe(a, cuenta), base = antes ? sinDuena(antes) : deLaUltimaCampana(cuenta) ?? marcaVacia();
  const nueva: Guardada = { ...base, ...cambio, duena: antes?.duena ?? cuenta, u: Date.now() };
  nueva.nombre = nueva.nombre.slice(0, MAXIMO_DEL_NOMBRE);
  const otras = a.marcas.filter((m) => m !== antes).sort((x, y) => y.u - x.u).slice(0, MAX_MARCAS - 1);
  return escribir({ ...a, marcas: [nueva, ...otras] });
}

/* ------------------------------------------------------------- con cuál se sortea */

const consulta = (): URLSearchParams | null => (typeof location === "undefined" ? null : new URLSearchParams(location.search));

/**
 * La marca con la que se está sorteando ahora, o null si es un sorteo común. En la demostración (`?demo=`) nunca hay marca. El sorteo
 * de una campaña tiene la suya, que da su sala (`ui/campana-en-la-foto.ts`): esta es la de Sortear ahora con mi marca.
 */
export function marcaActiva(cuenta: string | null = cuentaConectada()): Marca | null {
  const a = leer();
  if (!a.activa || consulta()?.has("demo") || !seVeDesde(a.activa.duena, cuenta)) return null;
  const duena = a.activa.duena, m = a.marcas.find((x) => x.duena === duena) ?? null;
  return m && sinDuena(m);
}
/** Si la herramienta puede ofrecer el logo: con una marca puesta, o con el logo de prueba de los auditores (`?logo=prueba`). */
export const conLogoALaMano = (): boolean => consulta()?.get("logo") === "prueba" || marcaActiva() !== null;

/** Anota que se sortea con la marca de esta cuenta. Devuelve false si no hay marca. La pone en la herramienta `activa.ts`. */
export function anotarActiva(si: boolean, cuenta: string | null = cuentaConectada()): boolean {
  let a = leer();
  if (!si) {
    if (a.activa) escribir({ ...a, activa: null });
    return true;
  }
  // La de la última campaña se guarda recién al usarla.
  if (!laQueSeVe(a, cuenta)) {
    const m = deLaUltimaCampana(cuenta);
    if (!m) return false;
    guardarMarca(m, cuenta);
    a = leer();
  }
  const m = laQueSeVe(a, cuenta);
  if (!m) return false;
  escribir({ ...a, activa: { duena: m.duena, desde: Date.now() } });
  return true;
}
/** Si la marca viene puesta de otro día. Se mira al abrir la página, nunca a la mitad de un evento. */
export const activaVencida = (ahora = Date.now()): boolean => {
  const a = leer().activa;
  return a !== null && ahora - a.desde > DURA_ACTIVA;
};
/** Se selló un sorteo con ella, o ya se dijo que sigue puesta: el día vuelve a empezar. No avisa a nadie: la marca es la misma. */
export function renovarActiva(ahora = Date.now()): void {
  const a = leer();
  if (a.activa) escribir({ ...a, activa: { ...a.activa, desde: ahora } }, true);
}
/** Entró una cuenta: la marca que no era de nadie pasa a ser la suya, si no tenía una. */
export function anotarDuena(cuenta: string): void {
  const a = leer();
  if (a.marcas.some((m) => m.duena === cuenta)) return;
  const libre = a.marcas.find((m) => m.duena === null);
  if (!libre) return;
  escribir({ ...a, marcas: a.marcas.map((m) => (m === libre ? { ...m, duena: cuenta } : m)), activa: a.activa && a.activa.duena === null ? { ...a.activa, duena: cuenta } : a.activa });
}
/** Lo que hay para decir de la marca, o null. En la demostración, y sin una marca que se vea desde esta cuenta, nada. */
export function avisoDeLaMarca(): AvisoDeMarca | null {
  if (consulta()?.has("demo") || !marcaGuardada()) return null;
  const { aviso } = leer();
  // Que sigue puesta se dice solo si lo está.
  return aviso === "espera" || marcaActiva() ? aviso : null;
}
export function ponerAvisoDeLaMarca(aviso: AvisoDeMarca | null): void {
  const a = leer();
  if (a.aviso !== aviso) escribir({ ...a, aviso });
}
/** El logo que va sobre lo oscuro: el que hizo quien organiza para eso o, sin uno, el de siempre. `huella` es la del sorteo. */
export function logoSobreLoOscuro(huella: string | undefined, deSiempre: Logo | null): Logo | null {
  const m = huella ? marcaActiva() : null;
  return m?.oscuro && m.logo && huellaLogo(m.logo) === huella ? m.oscuro : deSiempre;
}
