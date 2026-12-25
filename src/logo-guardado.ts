import { conDemo } from "./ensayo-modo";
import { huellaLogo, validarLogo, type Logo, type LogoLeido } from "./logo";

/**
 * Dónde queda el logo en este navegador, y cuál va en el próximo sorteo.
 *
 * `localStorage["tinkazo.logos"]` guarda `{ actual: huella, m: { [huella]: { t, b, w, h, u } } }`:
 * el archivo que viaja de hasta ocho logos, y si entra uno más se descarta el de
 * uso más viejo (`u`) que ningún sorteo de Mis sorteos tenga anotado. `actual` es
 * el que se pone en el próximo sorteo, y ninguna otra llave lo repite. Los demás
 * quedan para que un sorteo de septiembre vuelva a compartirse con el logo de
 * septiembre y no con el de octubre (`Frozen.logo` y `Entry.logo` guardan solo
 * la huella). Lo que permite volver a editar (la imagen que se trajo y su
 * arreglo) vive aparte, en `logo-recientes.ts`, y baja con la ventana.
 *
 * Si el almacenamiento no responde, el logo vale hasta recargar y la
 * interfaz lo dice (`guardarLogo` devuelve `false`). Nada de esto sale del
 * navegador salvo dentro del enlace corto, cifrado (`enlace-corto.ts`).
 *
 * No toca la página y no importa `i18n`: la ventana vive en `ui/logo-ventana.ts`.
 */

const CLAVE = "tinkazo.logos";
const MAX = 8;

interface Guardado extends Logo {
  w: number;
  h: number;
  /** La última vez que se usó, en milisegundos. */
  u: number;
  /** Se borró de Tus logos y queda solo porque un sorteo lo usa: no vuelve a Tus logos y se olvida cuando nadie lo usa. */
  o?: 1;
}

interface Almacen {
  actual?: string;
  m: Record<string, Guardado>;
}

/** Lo que vale hasta recargar si `localStorage` no deja guardar. */
let respaldo: Almacen = { m: {} };
/** `localStorage` no dejó guardar (está lleno o bloqueado): lo que vale es el respaldo, aunque haya una copia vieja. */
let respaldoManda = false;
const oyentes: Array<() => void> = [];

/** Los logos de prueba (`?logo=prueba`) y los que no se pudieron guardar: nunca van a `localStorage`. */
const enMemoria = new Map<string, Logo>();

function limpio(x: unknown): Almacen {
  const salida: Almacen = { m: {} };
  if (!x || typeof x !== "object") return salida;
  const { actual, m } = x as { actual?: unknown; m?: unknown };
  if (m && typeof m === "object") {
    for (const [h, g] of Object.entries(m as Record<string, unknown>)) {
      const ok = validarLogo(g);
      if (!ok || huellaLogo(ok.logo) !== h) continue;
      const u = (g as { u?: unknown }).u;
      salida.m[h] = { ...ok.logo, w: ok.w, h: ok.h, u: typeof u === "number" ? u : 0, ...((g as { o?: unknown }).o === 1 ? { o: 1 as const } : {}) };
    }
  }
  if (typeof actual === "string" && Object.prototype.hasOwnProperty.call(salida.m, actual)) salida.actual = actual;
  return salida;
}

function leer(): Almacen {
  if (respaldoManda) return respaldo;
  try {
    const raw = localStorage.getItem(CLAVE);
    if (raw) return limpio(JSON.parse(raw));
  } catch {
    /* sin almacenamiento, o con datos rotos: vale el respaldo */
  }
  return respaldo;
}

function escribir(a: Almacen): boolean {
  respaldo = a;
  let guardado = true;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(a));
    respaldoManda = false;
  } catch {
    guardado = false;
    respaldoManda = true;
  }
  for (const fn of oyentes) {
    try {
      fn();
    } catch {
      /* un oyente roto no frena a los demás */
    }
  }
  return guardado;
}

/** Avisa cada vez que se pone, se cambia o se quita el logo. */
export function alCambiarLogo(fn: () => void): void {
  oyentes.push(fn);
}

/** Los logos de un sorteo sellado que no queda en Mis sorteos (el ensayo): su huella y cuándo se selló. */
const EN_USO = "tinkazo.logos.enUso";
/** Lo que dura esa marca: más que cualquier evento. */
export const DURA_EN_USO = 24 * 3600 * 1000;
/** Si ya no hay respuesta de `localStorage`, la marca vale en esta pestaña. */
const enUsoAca = new Map<string, number>();

function leerEnUso(ahora = Date.now()): Map<string, number> {
  const vivos = new Map<string, number>();
  const sumar = (h: string, t: unknown): void => {
    if (typeof t === "number" && ahora - t < DURA_EN_USO && /^[A-Za-z0-9_-]{22}$/.test(h)) vivos.set(h, Math.max(t, vivos.get(h) ?? 0));
  };
  try {
    const x = JSON.parse(localStorage.getItem(EN_USO) ?? "{}") as unknown;
    if (x && typeof x === "object") for (const [h, t] of Object.entries(x)) sumar(h, t);
  } catch {
    /* sin almacenamiento o con datos rotos: vale lo de esta pestaña */
  }
  for (const [h, t] of enUsoAca) sumar(h, t);
  return vivos;
}

/**
 * Anota que un sorteo sellado lleva este logo, aunque no quede en Mis sorteos (el ensayo, o sin cuenta). Mientras dure la
 * marca su archivo no se descarta, tampoco desde otra pestaña: la pantalla en grande, la foto y el enlace corto lo necesitan.
 */
export function marcarEnUso(huella: string): void {
  const ahora = Date.now();
  enUsoAca.set(huella, ahora);
  const vivos = leerEnUso(ahora);
  vivos.set(huella, ahora);
  try {
    localStorage.setItem(EN_USO, JSON.stringify(Object.fromEntries(vivos)));
  } catch {
    /* sin almacenamiento: queda la marca de esta pestaña */
  }
}

/**
 * Las huellas de logo que usa algún sorteo: las que anotan los sorteos de Mis sorteos (`Entry.logo`), en todas las redes, y
 * las de un sorteo sellado hace menos de un día que no queda anotado (`marcarEnUso`). Se leen del texto guardado: así este
 * archivo no importa el historial. Lo que un sorteo usa no se descarta, para que vuelva a compartirse con su logo.
 */
export function huellasDeSorteos(): Set<string> {
  const usadas = new Set<string>(leerEnUso().keys());
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith("tinkazo.history.")) continue;
      for (const m of (localStorage.getItem(k) ?? "").matchAll(/"logo":"([A-Za-z0-9_-]{22})"/g)) if (m[1]) usadas.add(m[1]);
    }
  } catch {
    /* sin almacenamiento: no hay sorteos que cuidar */
  }
  return usadas;
}

/**
 * Los archivos guardados en este navegador, del uso más nuevo al más viejo, con su último uso (`u`). `oculto`: se borró de
 * Tus logos y se guarda solo porque un sorteo lo usa.
 */
export function huellasGuardadas(): { huella: string; oculto: boolean; u: number }[] {
  return Object.entries(leer().m)
    .sort((a, b) => b[1].u - a[1].u)
    .map(([huella, g]) => ({ huella, oculto: g.o === 1, u: g.u }));
}

/**
 * Olvida los archivos ocultos (se borraron de Tus logos y quedaban porque un sorteo los usaba) que ya ningún sorteo usa:
 * se borró ese sorteo de Mis sorteos, o pasó el día de la marca de un ensayo. Corre al abrir la página del sorteo, al
 * guardar un logo y al borrar otro, así ninguno queda guardado sin verse más de lo que dicen los Términos.
 */
export function barrerOcultos(): void {
  const a = leer();
  const ocultos = Object.entries(a.m).filter(([h, g]) => g.o === 1 && h !== a.actual);
  if (!ocultos.length) return;
  const usadas = huellasDeSorteos();
  const salen = ocultos.filter(([h]) => !usadas.has(h));
  if (!salen.length) return;
  const m = { ...a.m };
  for (const [h] of salen) delete m[h];
  escribir({ ...(a.actual ? { actual: a.actual } : {}), m });
}

/**
 * Pone este logo como el de los próximos sorteos. Devuelve su huella y si quedó guardado en este navegador. Si los de Tus
 * logos pasan de ocho, sale el de uso más viejo que no esté puesto ni lo use un sorteo, y si todos los usa uno, el más viejo
 * igual. Con
 * `poner` en falso solo guarda el archivo y deja puesto el que estaba (Deshacer después de borrar uno de Tus logos).
 */
export function guardarLogo(l: LogoLeido, poner = true): { huella: string; guardado: boolean } {
  barrerOcultos();
  const a = leer();
  const huella = huellaLogo(l.logo);
  const actual = poner ? huella : a.actual;
  const m: Record<string, Guardado> = { ...a.m, [huella]: { ...l.logo, w: l.w, h: l.h, u: Date.now() } };
  // El tope de ocho cuenta los de Tus logos: un oculto que usa un sorteo no echa el archivo de un renglón que se ve. Los
  // ocultos tienen su propio tope de ocho, y sale el más viejo.
  const viejos = Object.entries(m).filter(([h]) => h !== huella && h !== actual).sort((x, y) => x[1].u - y[1].u);
  const ocultos = viejos.filter(([, g]) => g.o === 1);
  const visibles = viejos.filter(([, g]) => g.o !== 1);
  const sobranVisibles = Object.values(m).filter((g) => g.o !== 1).length - MAX;
  if (sobranVisibles > 0) {
    const usadas = huellasDeSorteos();
    const libres = visibles.filter(([h]) => !usadas.has(h));
    for (const [h] of [...libres, ...visibles.filter(([q]) => usadas.has(q))].slice(0, sobranVisibles)) delete m[h];
  }
  for (const [h] of ocultos.slice(0, Math.max(0, ocultos.length - MAX))) delete m[h];
  const guardado = escribir({ ...(actual ? { actual } : {}), m });
  if (!guardado) enMemoria.set(huella, l.logo);
  return { huella, guardado };
}

/**
 * Guarda un logo para un solo sorteo: el de la empresa de una campaña. No queda puesto para los que vienen, no sale en Tus logos y no
 * echa a ninguno de los que se ven ahí: es uno de los que se guardan sin mostrarse. Dura mientras un sorteo lo lleve, y un día si ese
 * sorteo nunca se hizo. No avisa a nadie, porque el logo puesto es el mismo. Sin lugar para guardarlo vale hasta cerrar la página.
 */
export function guardarParaUnSorteo(l: LogoLeido): string {
  const huella = huellaLogo(l.logo);
  marcarEnUso(huella);
  const a = leer(), estaba = Object.prototype.hasOwnProperty.call(a.m, huella) ? a.m[huella] : undefined;
  const m: Record<string, Guardado> = { ...a.m, [huella]: { ...l.logo, w: l.w, h: l.h, u: Date.now(), ...(estaba && estaba.o !== 1 ? {} : { o: 1 as const }) } };
  const ocultos = Object.entries(m).filter(([h, g]) => g.o === 1 && h !== huella && h !== a.actual).sort((x, y) => y[1].u - x[1].u);
  for (const [h] of ocultos.slice(MAX - 1)) delete m[h];
  const nuevo: Almacen = { ...a, m };
  try {
    localStorage.setItem(CLAVE, JSON.stringify(nuevo));
    respaldo = nuevo;
    respaldoManda = false;
  } catch {
    enMemoria.set(huella, l.logo);
  }
  return huella;
}

/** Al sellar con uno de esos: su huella si su archivo está, marcado en uso para que no se vaya durante el sorteo. En la demo, ninguno. */
export function usarEnUnSorteo(huella: string | undefined): string | undefined {
  if (conDemo() || !huella || !logoPorHuella(huella)) return undefined;
  marcarEnUso(huella);
  return huella;
}

/**
 * Quitar: el próximo sorteo va sin logo. El archivo queda, para Deshacer, para Tus logos y para los sorteos que ya lo
 * llevan: borrar uno es otra cosa (`olvidarArchivo`).
 */
export function quitarLogo(): void {
  const a = leer();
  escribir({ m: a.m });
}

/** Vuelve a poner un logo que ya está guardado (Deshacer después de Quitar). Devuelve si estaba. */
export function ponerGuardado(huella: string): boolean {
  const a = leer();
  if (!Object.prototype.hasOwnProperty.call(a.m, huella)) return false;
  const g = a.m[huella];
  if (!g) return false;
  const { o: _, ...visible } = g;
  escribir({ actual: huella, m: { ...a.m, [huella]: { ...visible, u: Date.now() } } });
  return true;
}

/**
 * Olvida el archivo de un logo que ya no está en Tus logos, o la versión vieja de uno que se editó. Se queda si está
 * puesto, y también si un sorteo lo usa (`huellasDeSorteos`): ese sorteo se tiene que poder compartir con su logo. En ese
 * caso queda oculto, fuera de Tus logos, y se olvida cuando ningún sorteo lo usa (`barrerOcultos`, y en la ventana `huerfanos`).
 */
export function olvidarArchivo(huella: string): void {
  barrerOcultos();
  const a = leer();
  const g = Object.prototype.hasOwnProperty.call(a.m, huella) ? a.m[huella] : undefined;
  if (a.actual === huella || !g) return;
  const m = { ...a.m };
  if (huellasDeSorteos().has(huella)) {
    if (g.o === 1) return;
    m[huella] = { ...g, o: 1 };
  } else delete m[huella];
  escribir({ ...(a.actual ? { actual: a.actual } : {}), m });
}

/** El logo que no salió en el último show de este aparato: no entró en la banda de arriba o no se pudo abrir. */
const NO_SALIO = "tinkazo.logo.noSalio";

/**
 * Anota si el logo salió en el show de este aparato. El show nunca avisa nada (es el momento del sorteo): la llama vuelve
 * sola. Lo anotado lo muestra la ventana Tu logo la próxima vez que se abre, en la pantalla donde no salió.
 */
export function anotarShow(huella: string, salio: boolean): void {
  try {
    if (!salio) localStorage.setItem(NO_SALIO, huella);
    else if (localStorage.getItem(NO_SALIO) === huella) localStorage.removeItem(NO_SALIO);
  } catch {
    /* sin almacenamiento: no queda anotado */
  }
}

/** La huella del logo que no salió en el último show de este aparato, o null. */
export function noSalioEnElShow(): string | null {
  try {
    return localStorage.getItem(NO_SALIO);
  } catch {
    return null;
  }
}

/**
 * Si el logo puesto para el próximo sorteo ya no está: lo guardado dice cuál era, pero su archivo falta o se rompió. La
 * ficha lo dice con un reloj: un logo no se quita en silencio.
 */
export function puestoPerdido(): boolean {
  if (respaldoManda) return false;
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { actual?: unknown } | null;
    return typeof raw?.actual === "string" && raw.actual !== "" && !logoActual();
  } catch {
    return false;
  }
}

/** Si este logo vale solo hasta cerrar el navegador: no se pudo guardar. La ficha y Tus logos lo dicen con un reloj. */
export function soloEnMemoria(huella: string): boolean {
  return respaldoManda && enMemoria.has(huella);
}

/** El logo que se pondría en el próximo sorteo, si hay. Con `?logo=prueba`, el de prueba. */
export function logoActual(): { huella: string; logo: Logo } | null {
  if (esDePrueba()) return { huella: huellaLogo(LOGO_DE_PRUEBA), logo: LOGO_DE_PRUEBA };
  const a = leer();
  const g = a.actual && Object.prototype.hasOwnProperty.call(a.m, a.actual) ? a.m[a.actual] : undefined;
  return a.actual && g ? { huella: a.actual, logo: { t: g.t, b: g.b } } : null;
}

/** El logo de una huella (la de un sorteo ya sellado). Null si este navegador no lo tiene: sin logo, nunca error. */
export function logoPorHuella(huella: string | undefined): Logo | null {
  if (!huella) return null;
  if (esDePrueba() && huella === huellaLogo(LOGO_DE_PRUEBA)) return LOGO_DE_PRUEBA;
  const guardados = leer().m;
  const g = Object.prototype.hasOwnProperty.call(guardados, huella) ? guardados[huella] : undefined;
  if (g) return { t: g.t, b: g.b };
  return enMemoria.get(huella) ?? null;
}

/**
 * El logo de un evento: el de sus sorteos si todos tienen el mismo; si
 * difieren, o a alguno le falta, ninguno. Así un evento nunca lleva el logo de
 * un solo sorteo como si fuera de todos.
 */
export function logoComun(huellas: ReadonlyArray<string | undefined>): Logo | null {
  const primera = huellas[0];
  if (!primera || huellas.some((h) => h !== primera)) return null;
  return logoPorHuella(primera);
}

/**
 * La huella del logo que se sella con el sorteo, o undefined. La demo
 * (`?demo=`) nunca lleva logo, para que los auditores miren lo mismo de
 * siempre; solo `?logo=prueba` lo pone. El ensayo sí lo lleva: es donde quien
 * organiza prueba cómo se ve. Cuenta como uso, para no descartarlo primero, y su archivo queda marcado en uso aunque el
 * sorteo no se anote en Mis sorteos.
 */
export function logoParaSellar(): string | undefined {
  if (conDemo() && !esDePrueba()) return undefined;
  const a = logoActual();
  if (!a) return undefined;
  if (!esDePrueba()) {
    const l = leer();
    const g = l.m[a.huella];
    if (g) escribir({ ...l, m: { ...l.m, [a.huella]: { ...g, u: Date.now() } } });
    marcarEnUso(a.huella);
  }
  return a.huella;
}

/**
 * Pide que el navegador no borre lo guardado (Safari lo hace a los siete días sin visitas), solo donde lo decide solo y en
 * silencio. Firefox muestra un permiso al lado de Listo, sin explicación: ahí no se pide. Devuelve si se pidió.
 */
export function pedirQuedarse(nav: Pick<Navigator, "userAgent"> & { storage?: { persist?: () => Promise<boolean> } } = navigator): boolean {
  if (typeof nav.storage?.persist !== "function" || /firefox|fxios/i.test(nav.userAgent)) return false;
  nav.storage.persist().catch(() => undefined);
  return true;
}

/* ------------------------------------------------------------- el logo de prueba */

/**
 * `?logo=prueba`: un PNG chico de 128 × 64, solo para auditores y capturas, y
 * también junto con `?demo=`. Nunca viene de un enlace ni de la interfaz. Es
 * una marca inventada (un club de remo con su escudo, apaisado de 2 a 1) que no
 * se parece a Tinkazo: en una captura se ve qué es de la comunidad y qué es
 * nuestro.
 */
export const LOGO_DE_PRUEBA: Logo = {
  t: "image/png",
  b: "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",
};

/** Si la dirección pide el logo de prueba. */
export function esDePrueba(): boolean {
  try {
    return typeof location !== "undefined" && new URLSearchParams(location.search).get("logo") === "prueba";
  } catch {
    return false;
  }
}
