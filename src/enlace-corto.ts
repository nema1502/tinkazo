import { sha256 } from "@noble/hashes/sha2.js";
import { huellaLogo, validarLogo, type Logo } from "./logo";
import { requestedMode } from "./modos/bandera";
import { esDeUnaParte } from "./noche-bandera";
import { avisarError } from "./errores/aviso";
import { conEspera } from "./con-espera";

/**
 * El enlace corto de un comprobante: `tinkazo.app/c/<id>#<clave>`.
 *
 * El enlace de siempre lleva la lista entera después del `#`. Con doscientos
 * nombres pasa de mil caracteres: su QR no se lee en una foto de WhatsApp y
 * algunos chats lo cortan al pegarlo. El corto deja ese enlace guardado en
 * `c.tinkazo.app` (el Worker de `workers/enlaces/`), con dos reglas:
 *
 * - **Se guarda protegido.** El navegador lo cifra antes de mandarlo (AES-GCM,
 *   con una clave nueva de 16 bytes para cada enlace), y la clave viaja solo en
 *   el fragmento del enlace corto, que el navegador no le manda a ningún
 *   servidor. El servicio guarda bytes que no puede leer.
 * - **Nunca frena compartir.** Si el servicio no contesta en unos segundos, o
 *   cualquier cosa falla, `acortar` devuelve null y se comparte el enlace largo.
 *
 * Lo que se cifra es `{"v":1,"u":"/verificar.html#…"}`: la ruta y el fragmento
 * del enlace largo, sin el dominio. Al abrirlo, `abrir` solo acepta una ruta de
 * `verificar.html` o de `evento.html` de este mismo sitio: un enlace corto no
 * puede llevar a otra página ni a otro dominio.
 *
 * Desde el 2 de noviembre de 2026 puede llevar también `"l":{"t":"image/webp","b":"…"}`,
 * el logo de la comunidad de quien armó el enlace (`logo.ts`). Va solo en el
 * corto: el enlace largo y el comprobante no cambian, y el logo no es parte de
 * lo que se comprueba. `v` sigue en 1: `abrir` mira `v` y `u` e ignora el
 * resto, así que los cortos de antes abren igual y un `l` roto se ignora: un
 * logo malo nunca rompe la comprobación. Con logo la llave de lo recordado
 * cambia (si no, cambiar de logo devolvería el corto viejo); sin logo es la
 * misma de siempre, y los cortos ya recordados siguen sirviendo.
 *
 * Lo que se manda es `[1][IV de 12 bytes][cifrado]`: el 1 es la versión.
 *
 * Este equipo se acuerda de los cortos que armó (en memoria y en
 * `localStorage`, por la huella de la ruta), con el permiso para borrarlos:
 * compartir dos veces lo mismo no crea dos enlaces. Desde el 21 de octubre de
 * 2026 la interfaz no ofrece borrarlos (cortaba la verificación de todos los
 * que ya lo tenían y se tocaba sin querer): el permiso se sigue guardando en
 * silencio, y un enlace se borra a pedido, con el secreto del Worker
 * (`workers/enlaces/README.md`).
 */

/**
 * El servicio de enlaces cortos. Un build propio puede apuntar a otro con `VITE_ENLACES` (por ejemplo el servicio local
 * de `wrangler dev`, para probar un cambio del servicio antes de desplegarlo). La producción no lo define.
 */
export const SERVICIO = (import.meta.env?.VITE_ENLACES as string | undefined) || "https://c.tinkazo.app";
const VERSION = 1;
/** Lo que se espera al crear uno antes de compartir el largo. */
const ESPERA_CREAR_MS = 5_000;
/**
 * Lo que dura el pedido de uno nuevo. Quien lo pidió deja de esperar antes, y el pedido sigue: cortarlo no deshace el que el servicio ya
 * creó, y pedir otro gastaba el cupo de toda la sala. Si contesta tarde, queda para el que sigue.
 */
export const ESPERA_ALTA_MS = 100_000;
/**
 * Desde cuándo un pedido sin respuesta no frena a los demás: si alguien vuelve a necesitar el corto (Mandar), sale otro a la par. El primero no
 * se corta, y vale el que conteste antes: uno lento se aprovecha, y uno que se trabó con el wifi no deja a nadie esperando.
 */
export const PARECE_COLGADO_MS = 30_000;
/** Lo que se espera al abrir uno: quien lo abre no tiene otro camino. */
const ESPERA_ABRIR_MS = 10_000;
/** El tope del servicio, en bytes. */
const MAX_BYTES = 256 * 1024;
export const ES_ID = /^[0-9A-Za-z]{8}$/;
/** 16 bytes en base64url, sin relleno. */
const ES_CLAVE = /^[A-Za-z0-9_-]{22}$/;
/**
 * Lo único a lo que lleva un enlace corto: el comprobante de un sorteo o un evento. La verificación puede llevar el modo del sorteo y
 * `parte=1`, que dice que sus tandas se cuentan dentro de una parte del evento (`evento.ts`).
 */
const ES_RUTA = /^\/(?:verificar|evento)\.html(?:\?(?:modo=(?:turnos|varias)(?:&parte=1)?|parte=1))?#[A-Za-z0-9_-]{2,}$/;
/** La vista de espectador vive en la página de la herramienta, con todo el enlace en el fragmento (`ui/espectador.ts`). */
const ES_RUTA_ESPECTADOR = /^\/#espectador=[A-Za-z0-9_-]+$/;
/** La pizarra de la noche (`juntos/pizarra.ts`): lleva a la herramienta, que la vuelve a leer con el id y la clave del enlace. */
export const RUTA_JUNTOS = "/#juntos";
const GUARDADOS = "tinkazo.cortos";
const MAX_GUARDADOS = 300;

export interface Corto {
  /** El enlace para compartir: `<origen>/c/<id>#<clave>`. */
  corto: string;
  id: string;
  /** El permiso para borrarlo. Vacío si este equipo no lo creó: solo lo abrió. */
  borrar: string;
}

/** Para las pruebas: otro servicio, otro origen, otra espera u otro `fetch`. `callado`: si no sale, nadie lo estaba esperando y no se avisa. */
export interface Opciones {
  servicio?: string;
  origen?: string;
  espera?: number;
  fetch?: typeof fetch;
  callado?: boolean;
}

/**
 * Lo que dio abrir un enlace corto. `cambia`: el servicio dice que ese enlace se puede reescribir (el del QR de
 * espectadores, `acortarEspectador`); entonces `n` es el contador de su contenido. Solo la vista de espectador abre uno
 * así: un comprobante o un evento nunca cambian.
 */
export type Abierto = { ruta: string; corto: Corto; logo?: Logo; cambia?: boolean; n?: number } | { error: "no-existe" | "red" | "roto" };

/* ------------------------------------------------------------------ formato */

export const b64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const deB64url = (s: string): Uint8Array<ArrayBuffer> => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Una ruta a la que puede llevar un enlace corto: un comprobante, un evento o la vista de espectador. */
export function esRuta(u: unknown): u is string {
  return typeof u === "string" && (ES_RUTA.test(u) || ES_RUTA_ESPECTADOR.test(u) || u === RUTA_JUNTOS);
}

/** La ruta y el fragmento de un enlace largo de Tinkazo, o null si no es un comprobante ni un evento. */
export function rutaDe(enlace: string): string | null {
  try {
    const u = new URL(enlace, "https://tinkazo.app");
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    // La dirección corta de la página también vale: el enlace corto guarda siempre la entera.
    const pagina = u.pathname === "/verificar" ? "/verificar.html" : u.pathname;
    const comprobar = pagina === "/verificar.html", modo = comprobar ? requestedMode(u.search) : null;
    const lleva = [...(modo && modo !== "amigo" ? [`modo=${modo}`] : []), ...(comprobar && esDeUnaParte(u.search) ? ["parte=1"] : [])];
    const ruta = pagina + (lleva.length ? `?${lleva.join("&")}` : "") + u.hash;
    return esRuta(ruta) ? ruta : null;
  } catch {
    return null;
  }
}

/** `[1][IV][cifrado]` con la clave dada. */
export async function cifrar(texto: string, clave: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey("raw", clave, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(texto)));
  const out = new Uint8Array(1 + iv.length + cifrado.length);
  out[0] = VERSION;
  out.set(iv, 1);
  out.set(cifrado, 1 + iv.length);
  return out;
}

/** Lo contrario de `cifrar`. Tira si la versión no es la conocida o si la clave no es la que lo cerró. */
export async function descifrar(bytes: Uint8Array<ArrayBuffer>, clave: Uint8Array<ArrayBuffer>): Promise<string> {
  if (bytes.length < 1 + 12 + 16 || bytes[0] !== VERSION) throw new Error("corto-formato");
  const k = await crypto.subtle.importKey("raw", clave, "AES-GCM", false, ["decrypt"]);
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(1, 13) }, k, bytes.slice(13));
  return new TextDecoder().decode(claro);
}

export { conEspera };

/* ------------------------------------------------- lo que recuerda este equipo */

interface Guardado {
  c: string;
  i: string;
  b: string;
  t: number;
}

const memoria = new Map<string, Corto>();
const enCurso = new Map<string, Alta>();
/** A los que el servicio les dijo que no: el cupo está lleno o el enlace es enorme. Pedirlos enseguida otra vez no sirve. */
const dijoQueNo = new Set<string>();
const oyentes = new Set<(ruta: string, c: Corto) => void>();

/** La huella de la ruta: el enlace largo de un evento puede pesar cientos de KB y no se guarda dos veces. */
const llave = (ruta: string): string => b64url(sha256(new TextEncoder().encode(ruta)));

/** El logo que va con cada ruta al acortarla (`ponerLogoDeRuta`). Vive en esta página: no se guarda. */
const logosDeRuta = new Map<string, Logo>();

/**
 * Con qué logo se acorta esta ruta. Quienes llaman a `acortar` (el resultado,
 * compartir, el resultado en grande) no cambian: el logo se registra una vez al
 * armar el comprobante. Sin logo (o con uno que no pasa `validarLogo`), la ruta
 * se acorta como siempre.
 */
export function ponerLogoDeRuta(ruta: string | null, logo: Logo | null | undefined): void {
  if (!ruta) return;
  const ok = logo ? validarLogo(logo) : null;
  if (ok) logosDeRuta.set(ruta, ok.logo);
  else logosDeRuta.delete(ruta);
}

/** El logo registrado para una ruta o para un enlace largo, si hay. */
export function logoDeRuta(rutaOEnlace: string): Logo | null {
  return logosDeRuta.get(rutaOEnlace) ?? logosDeRuta.get(rutaDe(rutaOEnlace) ?? "") ?? null;
}

/**
 * La clave de lo que se recuerda: la ruta sola si no hay logo (igual que antes
 * de existir el logo), y la ruta más la huella del logo si lo hay.
 */
const clave = (ruta: string): string => {
  const l = logosDeRuta.get(ruta);
  return l ? `${ruta}\u0000logo:${huellaLogo(l)}` : ruta;
};

const ES_CORTO = /\/c\/([0-9A-Za-z]{8})#[A-Za-z0-9_-]{22}$/;

function valido(g: unknown): g is Guardado {
  if (!g || typeof g !== "object") return false;
  const x = g as Partial<Guardado>;
  return typeof x.c === "string" && typeof x.i === "string" && typeof x.b === "string" && typeof x.t === "number" &&
    ES_ID.test(x.i) && ES_CORTO.exec(x.c)?.[1] === x.i;
}

function leerGuardados(): Record<string, Guardado> {
  try {
    const raw = localStorage.getItem(GUARDADOS);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Guardado>) : {};
  } catch {
    return {};
  }
}

function escribirGuardados(g: Record<string, Guardado>): void {
  try {
    const entradas = Object.entries(g).sort((a, b) => b[1].t - a[1].t).slice(0, MAX_GUARDADOS);
    localStorage.setItem(GUARDADOS, JSON.stringify(Object.fromEntries(entradas)));
  } catch {
    /* sin almacenamiento, se recuerda hasta recargar */
  }
}

function deRuta(ruta: string): Corto | null {
  const m = memoria.get(clave(ruta));
  if (m) return m;
  const g = leerGuardados()[llave(clave(ruta))];
  if (!valido(g)) return null;
  const c: Corto = { corto: g.c, id: g.i, borrar: g.b };
  memoria.set(clave(ruta), c);
  return c;
}

function recordar(ruta: string, c: Corto, claveDeRuta = clave(ruta)): void {
  const g = leerGuardados();
  const k = llave(claveDeRuta);
  const antes = g[k];
  // Abrir el propio enlace no le saca el permiso de borrarlo.
  const borrar = c.borrar || (valido(antes) && antes.i === c.id ? antes.b : "");
  const final: Corto = { ...c, borrar };
  memoria.set(claveDeRuta, final);
  g[k] ={ c: final.corto, i: final.id, b: final.borrar, t: Date.now() };
  escribirGuardados(g);
  for (const fn of oyentes) {
    try {
      fn(ruta, final);
    } catch {
      /* un oyente roto no frena a los demás */
    }
  }
}

function olvidar(ruta: string): void {
  memoria.delete(clave(ruta));
  const g = leerGuardados();
  delete g[llave(clave(ruta))];
  escribirGuardados(g);
}

/** Avisa cada vez que hay un corto nuevo para una ruta: el resultado cambia su QR y sus avisos al corto. Devuelve cómo dejar de escuchar. */
export function alAcortar(fn: (ruta: string, c: Corto) => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}

/** El corto que este equipo ya tiene para un enlace largo, sin ir a la red. */
export function cortoGuardado(enlaceLargo: string): Corto | null {
  const ruta = rutaDe(enlaceLargo);
  return ruta ? deRuta(ruta) : null;
}

/** Si este equipo creó el corto de ese enlace y lo puede borrar. */
export const puedeBorrar = (enlaceLargo: string): boolean => !!cortoGuardado(enlaceLargo)?.borrar;

/* ------------------------------------------------------------------ la red */

/**
 * El enlace corto de un comprobante o de un evento, o null si no sale (el
 * servicio no contesta, el enlace no es de Tinkazo, pesa más de 256 KB…).
 * Nunca tira. Pedido dos veces el mismo, se arma una sola vez, y cada quien lo espera lo suyo (`espera`).
 */
export function acortar(enlaceLargo: string, op: Opciones = {}): Promise<Corto | null> {
  const ruta = rutaDe(enlaceLargo);
  if (!ruta) return Promise.resolve(null);
  let ya: Corto | null = null;
  try {
    ya = deRuta(ruta);
  } catch {
    /* sin huella, se arma de nuevo */
  }
  if (ya) return Promise.resolve(ya);
  const k = clave(ruta);
  const pendiente = enCurso.get(k);
  pendiente?.siTarda();
  const alta = pendiente ?? empezar(ruta, k, op);
  // Avisa quien lo pidió primero: es una sola falla.
  const callado = op.callado || !!pendiente;
  return conEspera(op.espera ?? ESPERA_CREAR_MS, () => alta.sale)
    .then((c) => {
      if (!c && !callado) avisarError("corto-no-salio", "compartir");
      return c;
    })
    .catch((e: unknown) => {
      // Sin el corto, el QR sale con el enlace largo y se lee peor de lejos: se comparte igual, pero se avisa.
      if (!callado) avisarError("corto-no-salio", "compartir", e);
      return null;
    });
}

/** Si volver a pedir el corto que no salió puede servir: el servicio falló o no se llegó a él, y no es que haya dicho que no. */
export const valeInsistir = (enlaceLargo: string): boolean => !dijoQueNo.has(clave(rutaDe(enlaceLargo) ?? ""));

/**
 * El enlace de un QR que la sala mira en ese momento: el del resultado en
 * grande, que se lee desde las sillas.
 *
 * Espera al corto (`pedido`, de `acortar`) hasta `gracia` milisegundos. Si
 * sale, `ahora` es el corto y el QR se dibuja una sola vez. Si no salió a
 * tiempo, `ahora` es el largo, para que el QR salga enseguida, y `despues` trae
 * el corto cuando salga (dentro de la espera de `acortar`) para cambiarlo. Si
 * falla, o no hay pedido (la demo), el largo y nada más. Nunca tira.
 */
export async function enlaceParaElQr(
  largo: string,
  pedido: Promise<Corto | null> | null,
  gracia: number,
): Promise<{ ahora: string; despues: Promise<string | null> }> {
  const nada = Promise.resolve(null);
  if (!pedido) return { ahora: largo, despues: nada };
  const corto = pedido.then(
    (c) => c?.corto ?? null,
    () => null,
  );
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vence = new Promise<undefined>((r) => {
    reloj = setTimeout(() => r(undefined), gracia);
  });
  const antes = await Promise.race([corto, vence]);
  clearTimeout(reloj);
  if (antes === undefined) return { ahora: largo, despues: corto };
  return { ahora: antes ?? largo, despues: nada };
}

/** El corto de una ruta que se está pidiendo. */
interface Alta {
  /** El primero que llegue. Null o un error si no salió ninguno. */
  sale: Promise<Corto | null>;
  /** Alguien más lo necesita: si el último pedido ya tarda demasiado, sale otro. */
  siTarda: () => void;
}

function empezar(ruta: string, k: string, op: Opciones): Alta {
  let vivos = 0, desde = 0, pedir = (): void => undefined;
  const sale = new Promise<Corto | null>((listo, falla) => {
    pedir = () => {
      // Nunca más de dos a la vez: cada uno gasta del cupo de toda la sala.
      if (vivos > 1) return;
      vivos++;
      desde = performance.now();
      crear(ruta, op).then(
        (c) => {
          vivos--;
          if (c || !vivos) listo(c);
        },
        (e: unknown) => {
          vivos--;
          if (!vivos) falla(e);
        },
      );
    };
  }).finally(() => {
    enCurso.delete(k);
    globalThis.removeEventListener?.("online", pedir);
  });
  // Volvió internet y este seguía sin respuesta: el que salió antes del corte ya no la va a tener.
  globalThis.addEventListener?.("online", pedir);
  const alta: Alta = { sale, siTarda: () => void (performance.now() - desde >= PARECE_COLGADO_MS && pedir()) };
  enCurso.set(k, alta);
  pedir();
  return alta;
}

async function crear(ruta: string, op: Opciones): Promise<Corto | null> {
  const f = op.fetch ?? fetch;
  const origen = op.origen ?? location.origin;
  const secreto = crypto.getRandomValues(new Uint8Array(16));
  // La clave se fija ahora: si mientras se espera al servicio cambia el logo de la ruta, este corto se recuerda con lo que se mandó.
  const claveAlEmpezar = clave(ruta);
  const logo = logosDeRuta.get(ruta);
  let cuerpo = await cifrar(JSON.stringify(logo ? { v: VERSION, u: ruta, l: logo } : { v: VERSION, u: ruta }), secreto);
  // Con logo no entra: se reintenta sin él. El logo nunca frena compartir.
  if (logo && cuerpo.length > MAX_BYTES) cuerpo = await cifrar(JSON.stringify({ v: VERSION, u: ruta }), secreto);
  if (cuerpo.length > MAX_BYTES) {
    // No le va a entrar nunca: es lo mismo que si el servicio dijera que no.
    dijoQueNo.add(claveAlEmpezar);
    return null;
  }
  // Sin Content-Type: así el pedido es "simple" y no hace falta la consulta previa de CORS.
  const j = await conEspera(ESPERA_ALTA_MS, async (signal) => {
    const r = await f(`${op.servicio ?? SERVICIO}/v1`, { method: "POST", body: cuerpo, signal });
    if (r.status >= 400 && r.status < 500) dijoQueNo.add(claveAlEmpezar);
    if (r.status !== 201) throw new Error(`corto-${r.status}`);
    return (await r.json()) as { id?: unknown; borrar?: unknown };
  });
  if (!j || typeof j.id !== "string" || !ES_ID.test(j.id) || typeof j.borrar !== "string" || !j.borrar) return null;
  // Se pidieron dos y el otro llegó antes: ya se compartió, y el QR no cambia de nuevo.
  const ya = memoria.get(claveAlEmpezar);
  if (ya) return ya;
  const c: Corto = { corto: `${origen}/c/${j.id}#${b64url(secreto)}`, id: j.id, borrar: j.borrar };
  recordar(ruta, c, claveAlEmpezar);
  return c;
}

/**
 * Abre un enlace corto: trae los bytes, los descifra con la clave del
 * fragmento y devuelve la ruta a la que lleva, solo si es un comprobante o un
 * evento de este sitio. Nunca tira: dice qué pasó.
 */
export async function abrir(id: string, secreto: string, op: Opciones = {}): Promise<Abierto> {
  if (!ES_ID.test(id) || !ES_CLAVE.test(secreto)) return { error: "roto" };
  const f = op.fetch ?? fetch;
  let bytes: Uint8Array<ArrayBuffer> | null;
  let cambia = false;
  try {
    bytes = await conEspera(op.espera ?? ESPERA_ABRIR_MS, async (signal) => {
      const r = await f(`${op.servicio ?? SERVICIO}/v1/${id}`, { signal });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`corto-${r.status}`);
      cambia = r.headers.get("X-Enlace-Cambia") === "1";
      return new Uint8Array(await r.arrayBuffer());
    });
  } catch (e) {
    avisarError("corto-no-abrio", "abrir", e);
    return { error: "red" };
  }
  if (!bytes) return { error: "no-existe" };
  try {
    const j = JSON.parse(await descifrar(bytes, deB64url(secreto))) as { v?: unknown; u?: unknown; l?: unknown; n?: unknown };
    if (j.v !== VERSION || !esRuta(j.u)) return { error: "roto" };
    // Un enlace que puede cambiar es solo el de la vista de espectador: si llevara a un comprobante o a un evento, quien
    // lo armó podría cambiarlo después de compartirlo por el de otro sorteo. No se abre.
    if (cambia && !ES_RUTA_ESPECTADOR.test(j.u) && j.u !== RUTA_JUNTOS) return { error: "roto" };
    // El logo, si viene bien: un `l` roto se ignora y el comprobante abre igual.
    const logo = j.l === undefined ? null : (validarLogo(j.l)?.logo ?? null);
    const corto: Corto = { corto: `${op.origen ?? location.origin}/c/${id}#${secreto}`, id, borrar: "" };
    // La pizarra dice siempre lo mismo de su ruta y cambia por dentro: no hay nada que recordar para volver a compartirlo.
    if (j.u === RUTA_JUNTOS) return cambia ? { ruta: j.u, corto, cambia: true, n: contadorDe(j.n) } : { error: "roto" };
    try {
      // Con el logo registrado, el corto queda recordado con su llave: compartir desde la página de comprobar da este mismo.
      ponerLogoDeRuta(j.u, logo);
      recordar(j.u, corto);
    } catch {
      /* recordar es para volver a compartirlo; abrirlo no depende de eso */
    }
    return { ruta: j.u, corto, ...(logo ? { logo } : {}), ...(cambia ? { cambia: true, n: contadorDe(j.n) } : {}) };
  } catch {
    return { error: "roto" };
  }
}

/* ------------------------------------------- el enlace del QR de espectadores */

/** El contenido de un enlace que puede cambiar se rellena hasta un múltiplo de esto, con esta holgura. */
const RELLENO = 256;
const HOLGURA = 64;
const largoEnBytes = (texto: string): number => new TextEncoder().encode(texto).length;
/**
 * El largo fijo del contenido: todas las versiones de un enlace miden lo mismo, así el servicio no ve, por el largo,
 * qué juego se eligió (el nombre del juego cambia el largo) ni en qué va el sorteo. Lo que sí se ve es cuándo se escribe y
 * cuántas veces: el servicio cuenta las versiones, y se las dice a quien lee el enlace. Si una versión no entra en el largo
 * de antes, pasa al siguiente múltiplo.
 */
export const largoFijo = (texto: string, antes = 0): number => (antes >= largoEnBytes(texto) ? antes : Math.ceil((largoEnBytes(texto) + HOLGURA) / RELLENO) * RELLENO);
/** El texto con espacios al final hasta el largo fijo: `JSON.parse` no los mira. */
export const rellenar = (texto: string, largo: number): string => texto + " ".repeat(Math.max(0, largo - largoEnBytes(texto)));
const contadorDe = (n: unknown): number => (typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0);

/** El enlace corto del QR de espectadores, con lo que hace falta para reescribirlo. */
export interface CortoQueCambia extends Corto {
  /** La clave del fragmento (base64url de 16 bytes): las versiones nuevas se cifran con la misma. */
  clave: string;
  /** El servicio dijo que se puede reescribir. El de hoy no lo dice, y entonces no se intenta. */
  cambia: boolean;
  /** La versión que tiene el servicio: reescribir pide esa y no pisa una más nueva. */
  version: string | null;
  /** El largo fijo del contenido. */
  largo: number;
  /** El contador del contenido: el celular nunca vuelve a uno menor. */
  n: number;
}

/**
 * El enlace corto del QR de espectadores. Se pide que pueda cambiar (`?cambia=1`): si el servicio lo deja, la sala lo
 * puede reescribir después con el mismo permiso (`actualizarCorto`) y el QR no cambia. El servicio de hoy no mira el
 * pedido y lo crea como siempre (`cambia: false`). No pasa por lo que recuerda este equipo: lo anota la sala por sello
 * (`ui/espectadores-de-la-sala.ts`). null si no sale.
 */
export async function acortarEspectador(enlaceLargo: string, op: Opciones = {}): Promise<CortoQueCambia | null> {
  const ruta = rutaDe(enlaceLargo);
  if (!ruta || !ES_RUTA_ESPECTADOR.test(ruta)) return null;
  const f = op.fetch ?? fetch;
  const secreto = crypto.getRandomValues(new Uint8Array(16));
  const texto = JSON.stringify({ v: VERSION, u: ruta, n: 1 });
  const largo = largoFijo(texto);
  const cuerpo = await cifrar(rellenar(texto, largo), secreto);
  if (cuerpo.length > MAX_BYTES) return null;
  try {
    // Sin Content-Type: el pedido es "simple", sin consulta previa, también con el servicio de hoy.
    const j = await conEspera(op.espera ?? ESPERA_CREAR_MS, async (signal) => {
      const r = await f(`${op.servicio ?? SERVICIO}/v1?cambia=1`, { method: "POST", body: cuerpo, signal });
      return r.status === 201 ? ((await r.json()) as { id?: unknown; borrar?: unknown; cambia?: unknown; version?: unknown }) : null;
    });
    if (!j || typeof j.id !== "string" || !ES_ID.test(j.id) || typeof j.borrar !== "string" || !j.borrar) return null;
    const cambia = j.cambia === true;
    return {
      corto: `${op.origen ?? location.origin}/c/${j.id}#${b64url(secreto)}`,
      id: j.id,
      borrar: j.borrar,
      clave: b64url(secreto),
      cambia,
      version: cambia && typeof j.version === "string" ? j.version : null,
      largo,
      n: 1,
    };
  } catch {
    return null;
  }
}

/**
 * Lo que dio reescribir. Los dos topes llegan con un 429 y volver a probar enseguida solo gasta pedidos:
 *
 * - `tope`: este enlace ya no deja más cambios, o el servicio llegó a los del día. No se arregla esperando un rato.
 * - `cupo`: el tope de pedidos por hora de esta conexión. Pasa solo, en una hora como mucho (issue #632).
 */
export type Reescritura = { ok: true; version: string | null; n: number; largo: number } | { ok: false; motivo: "version" | "no-cambia" | "tope" | "cupo" | "red" };

/** Cuál de los dos topes es un 429. Lo dice el cuerpo: el navegador no deja leer `Retry-After` desde otra dirección. */
async function motivoDelTope(r: Response): Promise<"tope" | "cupo"> {
  const j = (await r.json().catch(() => null)) as { error?: unknown } | null;
  return j?.error === "cupo-ip" ? "cupo" : "tope";
}

/**
 * Reescribe el enlace del QR de espectadores con otro contenido (el juego nuevo), con la misma clave y su permiso. Pide
 * la versión que tiene anotada: si otra pestaña o un reintento ya la cambió, el servicio dice que no (`version`) y no
 * pisa lo más nuevo. Con el servicio de hoy el navegador frena el pedido (`red`): la sala arma otro QR.
 */
export async function actualizarCorto(c: Pick<CortoQueCambia, "id" | "borrar" | "clave" | "version" | "largo" | "n">, enlaceLargo: string, op: Opciones = {}): Promise<Reescritura> {
  const ruta = rutaDe(enlaceLargo);
  if (!ruta || !ES_RUTA_ESPECTADOR.test(ruta) || !ES_ID.test(c.id) || !ES_CLAVE.test(c.clave)) return { ok: false, motivo: "red" };
  const f = op.fetch ?? fetch;
  const n = c.n + 1;
  const texto = JSON.stringify({ v: VERSION, u: ruta, n });
  const largo = largoFijo(texto, c.largo);
  const cuerpo = await cifrar(rellenar(texto, largo), deB64url(c.clave));
  if (cuerpo.length > MAX_BYTES) return { ok: false, motivo: "red" };
  try {
    const r = await conEspera(op.espera ?? ESPERA_CREAR_MS, (signal) =>
      f(`${op.servicio ?? SERVICIO}/v1/${c.id}`, {
        method: "PUT",
        body: cuerpo,
        headers: { Authorization: `Bearer ${c.borrar}`, ...(c.version ? { "If-Match": c.version } : {}) },
        signal,
      }),
    );
    if (r.status === 204) return { ok: true, version: r.headers.get("ETag"), n, largo };
    if (r.status === 412) return { ok: false, motivo: "version" };
    if (r.status === 409) return { ok: false, motivo: "no-cambia" };
    if (r.status === 429) return { ok: false, motivo: await motivoDelTope(r) };
    return { ok: false, motivo: "red" };
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/**
 * Vuelve a leer el enlace del QR de espectadores, sin caché: lo que dice ahora (la ruta, con el juego que eligió la sala
 * a último momento), su contador y su versión. null si no contesta o no se entiende: quien mira sigue con lo que tiene.
 */
export async function releerCorto(id: string, clave: string, op: Opciones = {}): Promise<{ ruta: string; n: number; version: string | null; cambia: boolean } | null> {
  if (!ES_ID.test(id) || !ES_CLAVE.test(clave)) return null;
  const f = op.fetch ?? fetch;
  try {
    const r = await conEspera(op.espera ?? ESPERA_ABRIR_MS, (signal) => f(`${op.servicio ?? SERVICIO}/v1/${id}`, { cache: "no-store", signal }));
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    const j = JSON.parse(await descifrar(bytes, deB64url(clave))) as { v?: unknown; u?: unknown; n?: unknown };
    if (j.v !== VERSION || typeof j.u !== "string" || !ES_RUTA_ESPECTADOR.test(j.u)) return null;
    return { ruta: j.u, n: contadorDe(j.n), version: r.headers.get("ETag"), cambia: r.headers.get("X-Enlace-Cambia") === "1" };
  } catch {
    return null;
  }
}

/**
 * Borra el corto de un enlace largo, si este equipo lo creó. Después de esto,
 * quien tenga el enlace corto o el QR ya no lo puede abrir. Devuelve si quedó
 * borrado (también si el servicio ya no lo tenía).
 */
export async function borrarCorto(enlaceLargo: string, op: Opciones = {}): Promise<boolean> {
  const ruta = rutaDe(enlaceLargo);
  const c = ruta ? deRuta(ruta) : null;
  if (!ruta || !c?.borrar) return false;
  if (!(await borrarId(c.id, c.borrar, op))) return false;
  olvidar(ruta);
  return true;
}

/** El DELETE de un id con su permiso. Borrado, o ya no estaba: true. */
async function borrarId(id: string, permiso: string, op: Opciones): Promise<boolean> {
  const f = op.fetch ?? fetch;
  try {
    const estado = await conEspera(op.espera ?? ESPERA_CREAR_MS, async (signal) => {
      const r = await f(`${op.servicio ?? SERVICIO}/v1/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${permiso}` },
        signal,
      });
      return r.status;
    });
    return estado === 204 || estado === 404;
  } catch {
    return false;
  }
}

/** Cuántos enlaces cortos creó este equipo y puede borrar. */
export function cortosBorrables(): number {
  return Object.values(leerGuardados()).filter((g) => valido(g) && !!g.b).length;
}

/**
 * Borra todos los enlaces cortos que creó este equipo, también los de un
 * evento al que después se le cambió el nombre o los sorteos (su enlace largo
 * ya es otro, y no hay otra forma de llegar a ellos).
 */
export async function borrarTodos(op: Opciones = {}): Promise<{ borrados: number; fallaron: number }> {
  const idos: string[] = [];
  let fallaron = 0;
  for (const [k, x] of Object.entries(leerGuardados())) {
    if (!valido(x) || !x.b) continue;
    if (await borrarId(x.i, x.b, op)) {
      idos.push(k);
      for (const [k2, c] of memoria) if (c.id === x.i) memoria.delete(k2);
    } else fallaron++;
  }
  // Se vuelve a leer: mientras se borraba pudo nacer otro corto, que se queda.
  const g = leerGuardados();
  for (const k of idos) delete g[k];
  escribirGuardados(g);
  return { borrados: idos.length, fallaron };
}

/** Para las pruebas: olvida lo que hay en memoria (lo guardado queda). */
export function olvidarMemoria(): void {
  memoria.clear();
  enCurso.clear();
  dijoQueNo.clear();
  logosDeRuta.clear();
}

/* ------------------------------------------------- de c.html a verificar.html */

const ENTRANTE = "tinkazo.logo-entrante";

/**
 * `c.ts` hace `location.replace` a la página del comprobante y el logo se
 * perdería: antes de irse lo deja en `sessionStorage`, junto con la ruta a la
 * que va. La página lo usa solo si esa ruta es la suya (`pathname + hash`): así
 * un enlace largo abierto en la misma pestaña no hereda un logo ajeno. Sin
 * `sessionStorage`, abre sin logo.
 */
export function dejarLogoEntrante(ruta: string, logo: Logo | undefined): void {
  try {
    if (logo) sessionStorage.setItem(ENTRANTE, JSON.stringify({ r: ruta, l: logo }));
    else sessionStorage.removeItem(ENTRANTE);
  } catch {
    /* sin almacenamiento, se abre sin logo */
  }
}

/** El logo que dejó `c.ts` para esta ruta, si es para esta y pasa `validarLogo`. */
export function tomarLogoEntrante(ruta: string): Logo | null {
  try {
    const raw = sessionStorage.getItem(ENTRANTE);
    if (!raw) return null;
    const j = JSON.parse(raw) as { r?: unknown; l?: unknown };
    if (j.r !== ruta) return null;
    return validarLogo(j.l)?.logo ?? null;
  } catch {
    return null;
  }
}
