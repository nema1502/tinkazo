import { createHash, webcrypto } from "node:crypto";
import { Address, xdr } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { hablarDeEventos } from "../evento-textos";
import { guardarSesionPropia, sesionPropia, tomarLaSesionDeCrear } from "../ingreso/sesion-propia";
import { DESPLEGADOR_DE_PRUEBA, HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira, reglaDePermiso, type Autenticador, type OpcionesDelAutenticador } from "./ayuda-de-pruebas";
import type { Camino } from "./camino";
import { aBase64url, deBase64url, type LlaveDeEstado } from "./contrato-portero";
import type { Aparato } from "./dispositivo";
import { marcaPara } from "./dueno";
import { claveDe, sembrarCuenta, type AlmacenLocal } from "./estado";
import type { ContextoDeLaLlave } from "./modulo";
import { crearLlaveDeLaPagina, type AccionesDeLaPagina, type DatosDeLaPagina, type LlaveDeLaPagina } from "./pagina";
import { pantallaAbierta } from "./pantalla";
import { cierreDeAhora, guardarSesion, olvidarSesiones } from "./sesion";
import { guardarPendiente, marcarFirmando, pendienteDe, pendienteDeLaLista, soltarFirmando } from "./pendiente";
import { MAX_PERMISOS_ABIERTOS, VIDA_DEL_PERMISO_LEDGERS, leerLlamadaDePermiso, leerReglaDePermiso, reglaDeLaFirmaEnXdr } from "./permiso";
import { guardaDelPermiso } from "./permiso-aparato";
import { PAUSA_PARA_PREGUNTAR_MS, PAUSA_TRAS_UN_RECHAZO_MS, TOPE_PARA_SABERLO_MS, TOPE_PARA_VERLO_MS, VOLVER_A_MIRAR_MS } from "./permiso-pagina";
import { textoDelPermiso } from "./permiso-textos";
import { PARA_ENTRAR_SIN_GOOGLE } from "./textos";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";
import { DESCANSO_MS, VIDA_DE_LA_MARCA_MS, VIDA_DE_LO_QUE_DIJO_MS, ahoraNoVigente, anotarSiAtiendeElPermiso, claveDeAtiendeElPermiso, claveDeLaMarca, claveDelPermisoCerrado, enDescanso, llavePerdidaEnEsteAparato, misCuentas } from "./sin-resolver";

/**
 * La llave en la página (paquete F), de punta a punta y sin red de verdad: un portero y una red de mentira, un autenticador
 * de programa, Google de mentira y el armazón en un documento de jsdom. Lo que se prueba:
 * - el camino de sello para cada tipo de persona;
 * - el orden de los gestos: Google (P0a) y Preparar son dos toques, el registro es lo primero que espera algo en el de
 *   Preparar, y el desbloqueo es lo primero en el de Sellar, sin ningún pedido de red entre el clic y el pedido;
 * - cada fallo, con una sola acción principal y lo que se dice de la lista;
 * - un sello que pudo salir: el toque siguiente pregunta antes de firmar otro.
 *
 * Corre en Node con un documento de jsdom puesto a mano (como `toques.test.ts`): con el entorno de jsdom entero, los bytes
 * de `TextEncoder` son de otro mundo y el registro de la passkey no se lee.
 */

const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const BASE = "http://127.0.0.1:8793";
const T0 = 1_800_000_000_000;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`;
const SUB_ANA = "108843210987654321098";
/** Dos personas que entran en el mismo navegador: la dirección de la sesión de cada una y el correo de su cuenta de Google. */
const ANA = { direccion: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY", correo: "ana@example.org", sub: SUB_ANA };
const BETO = { direccion: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7", correo: "beto@example.org", sub: "115500000000000000002" };
const HASH = "ab".repeat(32);
const APARATO: Aparato = { enApp: false, puedeSellar: true, tipo: "celular" };
const ANDROID_INSTAGRAM =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";

interface VentanaDePrueba {
  document: Document;
  MouseEvent: typeof MouseEvent;
  KeyboardEvent: typeof KeyboardEvent;
  MutationObserver: typeof MutationObserver;
  Element: typeof Element;
  HTMLElement: typeof HTMLElement;
  close(): void;
  addEventListener: Window["addEventListener"];
  removeEventListener: Window["removeEventListener"];
  dispatchEvent: Window["dispatchEvent"];
  Event: typeof Event;
}
let dom: { window: VentanaDePrueba };
const GLOBALES = ["document", "window", "MutationObserver", "Element", "HTMLElement"] as const;
const antes = new Map<string, PropertyDescriptor | undefined>();
const global = globalThis as Record<string, unknown>;

beforeAll(async () => {
  const libreria = "jsdom";
  const { JSDOM } = (await import(/* @vite-ignore */ libreria)) as { JSDOM: new (html: string, o: { url: string }) => { window: VentanaDePrueba } };
  dom = new JSDOM("<!doctype html><html><body><main id='pagina'><button id='btn-freeze'>Sellar la lista</button></main></body></html>", { url: "http://localhost:4173/" });
  for (const n of GLOBALES) {
    antes.set(n, Object.getOwnPropertyDescriptor(globalThis, n));
    Object.defineProperty(globalThis, n, { value: n === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[n], configurable: true, writable: true });
  }
});

afterAll(() => {
  for (const n of GLOBALES) {
    const d = antes.get(n);
    if (d) Object.defineProperty(globalThis, n, d);
    else delete global[n];
  }
  dom.window.close();
});

afterEach(() => {
  for (const el of [...dom.window.document.body.children]) if (el.id !== "pagina") el.remove();
  dom.window.document.documentElement.classList.remove("con-cuenta-lista");
  for (const el of [...dom.window.document.body.children]) {
    (el as HTMLElement).removeAttribute("inert");
  }
});

const jwtCon = (carga: Record<string, unknown>): string =>
  `${aBase64url(new TextEncoder().encode('{"alg":"RS256"}'))}.${aBase64url(new TextEncoder().encode(JSON.stringify(carga)))}.${aBase64url(new Uint8Array(64).fill(3))}`;

/** Un almacén en memoria. `noGuarda`: las claves que no deja escribir (como un navegador lleno o bloqueado). */
function almacen(noGuarda?: (clave: string) => boolean): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      if (noGuarda?.(k)) throw new Error("el almacén no deja guardar");
      datos.set(k, v);
    },
    removeItem: (k) => void datos.delete(k),
  };
}

/**
 * Corre sin `navigator.locks` (Node 24 lo tiene, y un navegador viejo no): así se prueba lo que cuida sin el candado, la marca y
 * el sello guardado. Al terminar vuelve el de siempre.
 */
async function sinCandados<T>(f: () => Promise<T>): Promise<T> {
  const nav = globalThis.navigator as unknown as Record<string, unknown>;
  Object.defineProperty(nav, "locks", { value: undefined, configurable: true });
  try {
    return await f();
  } finally {
    delete nav.locks;
  }
}

/** Espera con relojes de verdad (y cortos, con `tiempos`) a que se cumpla algo. Falla a los 4 s. */
async function hasta(cumple: () => boolean, ms = 4000): Promise<void> {
  const fin = Date.now() + ms;
  while (!cumple()) {
    if (Date.now() > fin) throw new Error("no llegó a tiempo");
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Lo que tarda en pasar todo lo que no espera a nadie: promesas y relojes de 0 ms. */
async function calma(vueltas = 60): Promise<void> {
  for (let i = 0; i < vueltas; i++) await new Promise((r) => setTimeout(r, 0));
}

/** Un clic de la persona, con su marca de tiempo. */
function clic(timeStamp = 10_000): MouseEvent {
  const e = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "timeStamp", { value: timeStamp });
  return e;
}

/** El nonce de una entrada firmada (como lo lee el portero de mentira). */
function nonceDe(auth: string): string {
  const e = xdr.SorobanAuthorizationEntry.fromXdr(auth, "base64");
  const c = e.credentials.type === "sorobanCredentialsAddress" ? e.credentials.address : e.credentials.type === "sorobanCredentialsAddressV2" ? e.credentials.addressV2 : null;
  if (!c) throw new Error("la entrada no es de una dirección");
  // La cuenta tiene que ser una C: es la de este aparato.
  if (!Address.fromScAddress(c.address).toString().startsWith("C")) throw new Error("no es una cuenta de contrato");
  return String(c.nonce);
}

interface OpcionesDelMundo {
  enElMomento?: () => boolean;
  alQuedarQuieta?: (hacer: () => void) => void;
  alPerderLaCuenta?: () => void;
  idioma?: () => "es" | "en";
  semilla?: string;
  autenticador?: Partial<OpcionesDelAutenticador>;
  /** Un caso por pedido de cada ruta (el primero, el primer pedido). Sin caso, lo de siempre. */
  guion?: Partial<Record<string, string[]>>;
  quedan?: number;
  regalo?: string;
  /** Lo que le toca es el de un mes siguiente al primero. */
  renovacion?: boolean;
  /** Cada cuánto se relee el ledger y cuánto se espera para revisar otra vez (para no esperar 20 s de verdad). */
  tiempos?: { releerMs?: number; revisarOtraVezMs?: number; topeDeRevisandoMs?: number; graciaAlVolverMs?: number; topeDeLaUnionMs?: number; topeDeLasLlavesMs?: number; esperasDelPermisoMs?: readonly number[]; topeDelPermisoMs?: number; sinVentanaMs?: readonly [number, number] };
  /** Claves que el almacén no deja guardar. */
  noGuarda?: (clave: string) => boolean;
  /** Lo mismo con el almacén de la pestaña (`sessionStorage`). */
  pestanaNoGuarda?: (clave: string) => boolean;
  /** El token de la sesión del proveedor abierta en este navegador (#570). Sin esto, no hay ninguna. */
  tokenDelProveedor?: string;
  /** La persona ya activó su cuenta del proveedor o ya selló con ella (#570). */
  usaLaCuentaDelProveedor?: boolean;
  /** Se llama cada vez que la llave pide el token del proveedor, antes de que vuelva (#570). */
  alPedirElToken?: () => void;
  /** El token del proveedor nunca llega: el proveedor lento (#570). */
  tokenColgado?: boolean;
  /** Lo que recibe la página con la sesión que devolvió crear con el Google de crear (#656). */
  alSesionDeCrear?: NonNullable<Parameters<typeof crearLlaveDeLaPagina>[1]>["alSesionDeCrear"];
  /** De quién es la cuenta, si el Google de la persona abre la de un correo (#854): lo dicen crear y marcar perdida. */
  sujetoUnido?: string;
  /** El navegador todavía no contestó qué aparato es (`revisarAparato`). */
  aparatoSinMirar?: boolean;
  /** Lo que el servicio dice de los topes de preparar aparatos. */
  topes?: Partial<{ activas: number; puedeCrear: boolean; proximaEn: number }>;
  /** Y lo que dice después de sacar uno. */
  topesAlSacar?: Partial<{ activas: number; puedeCrear: boolean; proximaEn: number }>;
  /** Lo que el servicio dice del evento de hoy, si cuenta el evento entero como uno. */
  evento?: Record<string, unknown>;
  /** Con el gratis por mes: el mes del regalo según el servicio. */
  gratisMes?: { mes: string; faltaMs: number };
  /** La sesión con la que la persona acaba de entrar, si todavía sirve para crear (#792). */
  sesionReciente?: NonNullable<Parameters<typeof crearLlaveDeLaPagina>[1]>["sesionReciente"];
  /** El servicio atiende el permiso por horas (issue 850). */
  permiso?: boolean;
}

/** El portero, la red, el autenticador, Google y la llave de la página, con un contador de todo pedido de red. */
function mundo(o: OpcionesDelMundo = {}) {
  const autenticador: Autenticador = autenticadorDePrograma({ semilla: o.semilla ?? "pagina", rpId: RP.rpId, origen: RP.origenes[0] as string, ...(o.autenticador ?? {}) });
  const red = redDeMentira([], { ultimoLedger: 900_000 });
  const red2 = { n: 0 };
  /** La red de Stellar deja de contestar (el RPC): con un corte, o colgada (no contesta nunca). */
  const rpcCaida = { si: false, colgada: false };
  const redContada = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    red2.n++;
    if (rpcCaida.si) throw new TypeError("fetch failed");
    if (rpcCaida.colgada) return new Promise<Response>(() => undefined);
    return red.fetch(entrada, init);
  }) as typeof fetch;
  const pedidos: Array<{ ruta: string; cuerpo: string }> = [];
  /** La sesión que llevó cada pedido de sellar y del permiso por horas, o null. */
  const conSesion: Array<{ ruta: string; sesion: string | null }> = [];
  /** Las llaves del navegador para el permiso (issue 850). */
  const cajon = new Map<string, unknown>();
  /** El navegador no deja borrar esa llave. */
  const cajonRoto: { borrar: boolean; guardar: boolean; leer: Promise<void> | null } = { borrar: false, guardar: false, leer: null };
  /** La llave del permiso no firma: el navegador rechaza. */
  const firmaRota = { si: false };
  /** La red muestra recién ahora el permiso que se dio con `tarda-en-verse`. */
  const permisoTarda: { soltar: () => void } = { soltar: () => undefined };
  /** Las uniones que el portero no contestó todavía (`colgada`). */
  const unionColgada: Array<() => void> = [];
  const soltarUnion = (): void => {
    for (const f of unionColgada.splice(0)) f();
  };
  const desafios: string[] = [];
  const llaves = new Map<string, LlaveDeEstado>();
  const guion: Partial<Record<string, string[]>> = o.guion ?? {};
  /** Los sorteos oficiales de la persona y sus gratis, que cambian cuando los pide. */
  const libro = { quedan: o.quedan ?? 3, regalo: o.regalo ?? "dado", renovacion: o.renovacion === true, topes: o.topes ?? {} };
  /** El servicio lento: el estado espera a esto antes de contestar. */
  /** `trasLeer`: ya leyó, y lo que tarda es la respuesta, que llega con lo de antes. */
  const lento: { estado: Promise<void> | null; trasLeer: Promise<void> | null; cerrar: Promise<void> | null; perdida: Promise<void> | null; permiso: Promise<void> | null } = { estado: null, trasLeer: null, cerrar: null, perdida: null, permiso: null };
  const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado });
  const unido = o.sujetoUnido ? { sujeto: o.sujetoUnido } : {};
  const portero = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    red2.n++;
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length);
    const cuerpo = typeof init?.body === "string" ? init.body : "";
    pedidos.push({ ruta, cuerpo });
    if (ruta === "sellar" || ruta === "permiso") conSesion.push({ ruta, sesion: new Headers(init?.headers).get("Authorization") });
    const caso = guion[ruta]?.shift();
    if (caso === "corte") throw new TypeError("fetch failed");
    switch (ruta) {
      case "desafio": {
        if (caso === "apagado") return json({ motivo: "apagado", detalle: "pausa" }, 503);
        const d = aBase64url(new Uint8Array(32).fill(desafios.length + 1));
        desafios.push(d);
        return json({ desafio: d, vence: T0 + 300_000 });
      }
      case "entrar":
        return json({ sesion: SESION, vence: T0 + 43_200_000 });
      case "unir":
        if (caso === "otra-cuenta") return json({ motivo: "otra-cuenta" }, 409);
        if (caso === "union-ocupada") return json({ motivo: "union-ocupada" }, 409);
        if (caso === "pollar") return json({ motivo: "pollar", razon: "caido" }, 502);
        // El portero no contesta la unión (verifica con el proveedor, que anda lento); `soltarUnion` la contesta, unida.
        if (caso === "colgada") return new Promise<Response>((listo) => void unionColgada.push(() => listo(json({ cuentas: [] }))));
        return json({ cuentas: [] });
      case "estado": {
        if (lento.estado) await lento.estado;
        if (caso === "cortada") return json({ motivo: "sesion", razon: "cortada" }, 401);
        if (caso === "sin-sesion") return json({ motivo: "sesion", razon: "forma" }, 401);
        const lista = [...llaves.values()];
        const leido = json({
          llaves: lista,
          sorteos: { quedan: libro.quedan, venceProximo: null },
          cupoMes: { sellos: 0, max: 20, liberaEn: T0 },
          regalo: { estado: libro.regalo, ...(libro.renovacion ? { renovacion: true } : {}) },
          topes: { activas: lista.length, maxActivas: 4, puedeCrear: true, proximaEn: null, ...libro.topes },
          ...(o.evento ? { evento: o.evento } : {}),
          ...(o.gratisMes ? { gratisMes: o.gratisMes } : {}),
        });
        if (lento.trasLeer) await lento.trasLeer;
        return leido;
      }
      case "regalo":
        if (caso === "ya") return json({ dado: false, motivo: "ya" });
        if (caso === "otro-camino") return json({ dado: false, motivo: "otro-camino" });
        if (caso === "freno") return json({ motivo: "freno", que: "mes" }, 429);
        if (caso === "sesion") return json({ motivo: "sesion", razon: "cortada" }, 401);
        libro.quedan += 3;
        libro.regalo = "dado";
        return json({ dado: true, sorteos: 3, vence: T0 + 1_000_000 });
      case "perdida": {
        if (lento.perdida) await lento.perdida;
        if (caso === "ajena") return json({ motivo: "ajena" }, 403);
        if (caso === "sin-llave") return json({ motivo: "sin-llave" }, 404);
        if (caso === "falta-codigo") return json({ motivo: "falta-codigo" }, 409);
        if (caso === "token-viejo") return json({ motivo: "token", razon: "viejo" }, 401);
        if (caso === "token-del-sitio") return json({ motivo: "token", razon: "audiencia" }, 401);
        const p = JSON.parse(cuerpo) as { cuenta: string };
        for (const [id, l] of llaves) if (l.cuenta === p.cuenta) llaves.set(id, { ...l, estado: "perdida" });
        libro.topes = o.topesAlSacar ?? libro.topes;
        return json({ estado: "perdida", sesion: SESION, vence: T0 + 43_200_000, ...unido });
      }
      case "cerrar-sesiones":
        if (caso === "cortada") return json({ motivo: "sesion", razon: "cortada" }, 401);
        if (caso === "interno") return json({ motivo: "interno" }, 500);
        if (lento.cerrar) await lento.cerrar;
        return json({});
      case "crear": {
        if (caso === "tope-activas") return json({ motivo: "tope-persona", que: "activas", liberaEn: T0 + 1 }, 429);
        if (caso === "tope-dia") return json({ motivo: "tope-persona", que: "dia", liberaEn: T0 + 20 * 3600_000 }, 429);
        if (caso === "token-viejo") return json({ motivo: "token", razon: "viejo" }, 401);
        if (caso === "token-firma") return json({ motivo: "token", razon: "firma" }, 401);
        if (caso === "nacimiento-falso") {
          const p = JSON.parse(cuerpo) as { credentialId: string; publicKey: string };
          // Una creación con el sobre de otra cosa: no se comprueba (F5).
          return json({ estado: "activa", credentialId: p.credentialId, cuenta: cuentaNacida(fila, autenticador.llave, autenticador.credencial).cuenta, publicKey: p.publicKey, nacimiento: { hash: HASH, hashInterno: HASH, ledger: 5, sobre: "AAAA" }, sesion: SESION, vence: T0 + 43_200_000 });
        }
        const p = JSON.parse(cuerpo) as { credentialId: string; publicKey: string; etiqueta: "celular" | "compu" };
        const nacida = cuentaNacida(fila, deBase64url(p.publicKey) as Uint8Array, deBase64url(p.credentialId) as Uint8Array);
        red.cuentas.set(nacida.cuenta, nacida);
        const nacimiento = { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre };
        llaves.set(p.credentialId, { credentialId: p.credentialId, cuenta: nacida.cuenta, publicKey: p.publicKey, rpId: RP.rpId, estado: "activa", etiqueta: p.etiqueta, creada: T0, nacimiento });
        return json({ estado: "activa", credentialId: p.credentialId, cuenta: nacida.cuenta, publicKey: p.publicKey, nacimiento, sesion: SESION, vence: T0 + 43_200_000, ...unido });
      }
      case "sellar": {
        const p = JSON.parse(cuerpo) as { auth: string };
        const nonce = nonceDe(p.auth);
        if (caso === "firma") return json({ motivo: "firma", razon: "permiso" }, 400);
        if (caso === "cortado") return json({ motivo: "firma", razon: "cortado" }, 400);
        if (caso === "sesion") return json({ motivo: "sesion", razon: "cortada" }, 401);
        if (caso === "sesion-vencida") return json({ motivo: "sesion", razon: "vencida" }, 401);
        if (caso === "ronda-cerca") return json({ motivo: "ronda-cerca" }, 409);
        if (caso === "sin-sorteos") return json({ motivo: "sin-sorteos", vencieron: 0 }, 402);
        if (caso === "sin-sorteos-con-regalo") return json({ motivo: "sin-sorteos", vencieron: 0, regalo: true }, 402);
        if (caso === "bolsa") return json({ motivo: "bolsa" }, 503);
        if (caso === "cupo-mes") return json({ motivo: "cupo-mes", liberaEn: T0 + 1, max: 20 }, 429);
        if (caso === "llave-perdida" || caso === "llave-desconocida") return json({ motivo: caso }, 403);
        if (caso === "red") return json({ motivo: "red", detalle: "rpc-corte" }, 502);
        if (caso === "sin-saber") return json({ motivo: "red", detalle: "sin-saber", nonce }, 502);
        if (caso === "ajeno") return json({ estado: "ajeno", hash: HASH, nonce });
        if (caso === "ajeno-con-numero") return json({ estado: "ajeno", hash: HASH, nonce, sorteo: "9" });
        if (caso === "ok") return json({ estado: "ok", hash: HASH, nonce, sorteo: "42" });
        return json({ estado: "enviado", hash: HASH, nonce });
      }
      case "sello":
        if (caso === "enviado") return json({ estado: "enviado", hash: HASH, venceLedger: 1_000_000 });
        if (caso === "no-recibido") return json({ estado: "no-recibido" });
        // No recibido, y mientras tanto el reloj cruza el límite de 55 s de la ronda (la ronda nace a 90 s del toque).
        if (caso === "no-recibido-tarde") {
          reloj.t += 40_000;
          return json({ estado: "no-recibido" });
        }
        // Un ajeno con el número del sorteo que la entrada dejó en el contrato, cuando el portero lo leyó (paquete D).
        if (caso === "ajeno-con-numero") return json({ estado: "ajeno", sorteo: "9", venceLedger: 1_000_000 });
        if (caso === "corte-sello") throw new TypeError("fetch failed");
        return json({ estado: "ok", hash: HASH, sorteo: "42", venceLedger: 1_000_000 });
    }
    if (ruta === "comprado" && caso === "pausa") return json({ motivo: "apagado", detalle: "pausa" }, 503);
    if (ruta === "comprado" && caso === "no-atiende") return json({ cupon: true, venta: true });
    if (ruta === "comprado" && caso === "colgado") return new Promise<Response>(() => undefined);
    if (ruta === "comprado" && caso === "sin-lugar") return json({ cupon: true, venta: true, permiso: true, permisoSinLugar: true });
    if (ruta === "comprado" && o.permiso) return json({ cupon: true, venta: true, permiso: true });
    if (ruta === "permiso" && o.permiso) {
      if (caso === "lleno") return json({ motivo: "no-permitida", razon: "lleno" }, 400);
      if (caso === "no-llego") return json({ motivo: "red", detalle: "sin-saber" }, 502);
      // El servicio lo vio entrar, y el nodo que lee la página todavía no: contesta con la cuenta de antes hasta `permisoTarda.soltar()`.
      if (caso === "tarda-en-verse") {
        const antes = [...(red.cuentas.get((JSON.parse(cuerpo) as { cuenta: string }).cuenta)?.permisos ?? [])];
        const cuenta = (JSON.parse(cuerpo) as { cuenta: string }).cuenta;
        queueMicrotask(() => {
          const c = red.cuentas.get(cuenta);
          const con = c?.permisos;
          if (!c) return;
          c.permisos = antes;
          permisoTarda.soltar = () => void (con && (c.permisos = con));
        });
      }
      const p = JSON.parse(cuerpo) as { cuenta: string; func: string };
      const func = xdr.HostFunction.fromXdr(p.func, "base64");
      const pide = func.type === "hostFunctionTypeInvokeContract" ? leerLlamadaDePermiso(fila, p.cuenta, func.invokeContract) : null;
      const nacida = red.cuentas.get(p.cuenta);
      if (!pide || !nacida) return json({ motivo: "no-permitida", razon: "funcion" }, 400);
      nacida.permisos ??= [];
      if (pide.que === "abrir") nacida.permisos.push(reglaDePermiso(fila, { regla: nacida.permisos.length + 1, llave: pide.llave, vence: pide.hasta }));
      else {
        const vieja = leerReglaDePermiso(nacida.permisos[pide.regla - 1] ?? "", pide.regla, fila);
        if (!("permiso" in vieja)) return json({ motivo: "no-permitida", razon: "regla" }, 400);
        nacida.permisos[pide.regla - 1] = reglaDePermiso(fila, { ...vieja.permiso, vence: pide.hasta });
      }
      // Ya entró, y la respuesta todavía está en camino.
      if (lento.permiso) await lento.permiso;
      if (caso === "entro-sin-avisar") throw new TypeError("fetch failed");
      return json({ estado: "abierto", hash: HASH });
    }
    return json({ motivo: "no-existe" }, 404);
  }) as typeof fetch;

  /** El autenticador que contesta ahora: el de siempre, o el mismo aparato después de borrarle la llave (otro, vacío). */
  const enUso = { a: autenticador };
  // El autenticador, con lo que había salido a la red en el instante de cada pedido.
  const enElPedido: Array<{ que: "create" | "get"; red: number }> = [];
  /** El desbloqueo queda abierto (la persona todavía no puso la huella) hasta `soltarColgados`. */
  const colgar = { get: false };
  const colgados: Array<() => void> = [];
  /** La persona pone la huella en los desbloqueos que estaban abiertos. */
  const soltarColgados = (): void => {
    for (const f of colgados.splice(0)) f();
  };
  const credenciales = {
    create: (op: CredentialCreationOptions) => {
      enElPedido.push({ que: "create", red: red2.n });
      return enUso.a.create(op);
    },
    get: (op: CredentialRequestOptions) => {
      enElPedido.push({ que: "get", red: red2.n });
      if (!colgar.get) return enUso.a.get(op);
      return new Promise((listo, mal) => {
        colgados.push(() => void enUso.a.get(op).then(listo, mal));
      }) as ReturnType<typeof autenticador.get>;
    },
  };

  // Google de mentira: el último initialize se guarda y `entregar` llama a su callback como si la persona eligiera su cuenta.
  const inicios: Array<{ callback: (r: { credential?: unknown }) => void }> = [];
  const google: GoogleId = {
    initialize: (c) => void inicios.push(c as { callback: (r: { credential?: unknown }) => void }),
    renderButton: (contenedor) => {
      const b = dom.window.document.createElement("div");
      b.className = "boton-de-google";
      contenedor.append(b);
    },
  };
  const marca = { t: 1_000 };
  const reloj = { t: T0 };
  const a = almacen(o.noGuarda);
  const pestana = almacen(o.pestanaNoGuarda);
  /** Quién está adentro del sitio ahora, o null. */
  const adentro: { quien: { direccion: string; correo: string | null } | null } = { quien: ANA };
  const ctx: ContextoDeLaLlave = {
    fila,
    rp: RP,
    desplegador: DESPLEGADOR_DE_PRUEBA.publicKey(),
    cliente: crearClientePortero({ base: BASE, fetch: portero }),
    rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: redContada }),
    horizon: HORIZON_DE_MENTIRA,
    rpcUrls: [RPC_DE_MENTIRA],
    clienteDeGoogle: "cliente-de-prueba.apps.example.org",
  };
  const opciones: Parameters<typeof crearLlaveDeLaPagina>[1] = {
    almacen: a,
    pestana,
    ahora: () => reloj.t,
    ...(o.aparatoSinMirar ? {} : { aparato: APARATO }),
    idioma: o.idioma ?? (() => "es"),
    confiar: () => true,
    persona: () => adentro.quien?.direccion ?? null,
    ...(o.enElMomento ? { enElMomento: o.enElMomento } : {}),
    ...(o.alQuedarQuieta ? { alQuedarQuieta: o.alQuedarQuieta } : {}),
    ...(o.alPerderLaCuenta ? { alPerderLaCuenta: o.alPerderLaCuenta } : {}),
    correoDeLaSesion: () => adentro.quien?.correo ?? null,
    ...(o.tokenDelProveedor
      ? {
          tokenDelProveedor: async () => {
            o.alPedirElToken?.();
            if (o.tokenColgado) await new Promise(() => undefined);
            return o.tokenDelProveedor as string;
          },
        }
      : {}),
    ...(o.usaLaCuentaDelProveedor !== undefined ? { usaLaCuentaDelProveedor: () => o.usaLaCuentaDelProveedor === true } : {}),
    ...(o.alSesionDeCrear ? { alSesionDeCrear: o.alSesionDeCrear } : {}),
    ...(o.sesionReciente ? { sesionReciente: o.sesionReciente } : {}),
    guardaDelPermiso: guardaDelPermiso({
      subtle: {
        generateKey: webcrypto.subtle.generateKey.bind(webcrypto.subtle),
        exportKey: webcrypto.subtle.exportKey.bind(webcrypto.subtle),
        importKey: webcrypto.subtle.importKey.bind(webcrypto.subtle),
        verify: webcrypto.subtle.verify.bind(webcrypto.subtle),
        sign: async (...a: Parameters<typeof webcrypto.subtle.sign>) => {
          if (firmaRota.si) throw new Error("no firmó");
          return webcrypto.subtle.sign(...a);
        },
      } as unknown as SubtleCrypto,
      cajon: {
        leer: async (k) => {
          await cajonRoto.leer;
          return cajon.get(k);
        },
        guardar: async (k, v) => {
          if (cajonRoto.guardar) throw new Error("no se pudo guardar");
          cajon.set(k, v);
        },
        borrar: async (k) => {
          if (cajonRoto.borrar) throw new Error("no se pudo borrar");
          cajon.delete(k);
        },
      },
    }),
    extra: {
      fuentes: { rpc: [RPC_DE_MENTIRA], horizon: HORIZON_DE_MENTIRA, fetch: redContada },
      credenciales,
      azar: webcrypto as unknown as Crypto,
      subtle: webcrypto.subtle as SubtleCrypto,
      dormir: async (ms) => void (reloj.t += ms),
      latido: () => () => undefined,
      ventana: null,
    },
    deP0a: {
      google: async () => google,
      botonDeLasCampanas: async () => botonDeLasCampanas,
      marca: () => marca.t,
      reloj: { cada: () => () => undefined },
      documento: null,
      ahora: () => reloj.t,
    },
    ...(o.tiempos ? { tiempos: o.tiempos } : {}),
  };
  const lp = crearLlaveDeLaPagina(ctx, opciones);
  /** Otra pestaña de la misma página: el mismo aparato (almacén, red, portero y autenticador), con su propia pestaña. */
  const otraPestana = (suya = almacen()): LlaveDeLaPagina => crearLlaveDeLaPagina(ctx, { ...opciones, pestana: suya });
  /** Esta misma pestaña después de recargar: el mismo almacén de la pestaña (`sessionStorage` sobrevive a la recarga). */
  const recargada = (): LlaveDeLaPagina => crearLlaveDeLaPagina(ctx, { ...opciones });
  const sellados: Array<() => void> = [];
  const otras: Array<{ cupon?: boolean } | undefined> = [];
  const acciones: AccionesDeLaPagina = {
    sellar: () => sellados.forEach((f) => f()),
    otraForma: (op) => void otras.push(op),
    volverA: dom.window.document.getElementById("btn-freeze"),
    modo: "test",
    salidas: { cerrarSesion: () => undefined },
  };
  /** Google entrega el token de crear: la persona eligió su cuenta. */
  const entregar = (sub = SUB_ANA, email = ANA.correo): void => {
    marca.t = 2_000;
    inicios.at(-1)?.callback({ credential: jwtCon({ nonce: desafios.at(-1), sub, name: "Ana Pérez", email }) });
  };
  return { libro, lento, enUso, autenticador, red, redContada, red2, rpcCaida, colgar, soltarColgados, soltarUnion, guion, pedidos, conSesion, cajon, cajonRoto, firmaRota, permisoTarda, llaves, lp, ctx, acciones, sellados, otras, entregar, enElPedido, reloj, almacen: a, pestana, otraPestana, recargada, adentro };
}

type Mundo = ReturnType<typeof mundo>;

/** La parte del aparato abierta, si hay una. */
const armazon = (): HTMLElement | null => dom.window.document.querySelector<HTMLElement>(".ll-aparato");
const pantalla = (): string | undefined => armazon()?.dataset.pantalla;
const principal = (): HTMLButtonElement | null => {
  const b = armazon()?.querySelector<HTMLButtonElement>(".cl-principal");
  return b && !b.hidden ? b : null;
};
const LISTA = { huella: new Uint8Array(32).fill(7), huellaHex: "07".repeat(32), cantidad: 20, ganadores: 1, meta: "Una mochila" };
/** Lo que contesta el servicio a quien tiene un evento abierto hace unas horas: hasta 49 premios más entran en él sin gastar. */
const EVENTO_ABIERTO = {
  prendida: true,
  horas: 12,
  tandas: 8,
  premios: 50,
  abierto: { faltaMs: 5 * 3_600_000, lleva: 1, quedan: 7 },
  usa: [{ hasta: 49, usa: 0 }, { hasta: 300, usa: 1 }],
  cortesia: 2,
  lugar: true,
  tope: { quedan: 11, max: 12, faltaMs: null },
};
/** Lo que sabe la página de una persona con Google en la red de prueba. */
const DATOS_LLAVE: DatosDeLaPagina = { ingreso: "google", redDeLaPagina: "testnet", cuentaDelProveedorActiva: false, yaSello: false };

/** Del principio hasta P3 con la cuenta sembrada: P0a, el token, Preparar, y la revisión hecha. */
async function hastaP3(m: Mundo): Promise<void> {
  m.lp.abrirAparato(m.acciones);
  await calma();
  expect(pantalla()).toBe("P0a");
  m.entregar();
  await calma();
  expect(pantalla()).toBe("P0");
  principal()?.dispatchEvent(clic());
  await calma(200);
  expect(pantalla()).toBe("P3");
}

describe("el camino de sello para cada tipo de persona", () => {
  const base: DatosDeLaPagina = { ingreso: "google", redDeLaPagina: "testnet", cuentaDelProveedorActiva: false, yaSello: false };
  const casos: Array<[string, Partial<DatosDeLaPagina>, Camino]> = [
    ["Google, nueva", {}, "pedir-aparato"],
    ["Google con la cuenta del proveedor activada", { cuentaDelProveedorActiva: true }, "proveedor"],
    ["Google que ya selló", { yaSello: true }, "proveedor"],
    // Con el portero que junta en una bolsa lo de la llave y lo de la cuenta del proveedor (#570), la llave se le ofrece en Tu cuenta,
    // nunca en el toque de Sellar: el toque sigue por el camino de siempre.
    ["Google con la cuenta del proveedor activada y la bolsa única", { cuentaDelProveedorActiva: true, bolsaUnica: true }, "proveedor"],
    ["Google que ya selló y la bolsa única", { yaSello: true, cuentaDelProveedorActiva: true, bolsaUnica: true }, "proveedor"],
    ["con su correo y la bolsa única", { ingreso: "correo", cuentaDelProveedorActiva: true, bolsaUnica: true }, "proveedor"],
    ["con su correo", { ingreso: "correo" }, "proveedor"],
    ["con Varial", { ingreso: "varial" }, "proveedor"],
    ["con la cuenta de prueba", { ingreso: "prueba" }, "proveedor"],
    ["sin entrar", { ingreso: null }, "proveedor"],
    ["en la página de la otra red", { redDeLaPagina: "mainnet" }, "proveedor"],
  ];
  it.each(casos)("%s", (_nombre, cambios, esperado) => {
    const m = mundo();
    expect(m.lp.camino({ ...base, ...cambios })).toBe(esperado);
  });

  it("con la cuenta de este aparato sembrada sella con la llave, aunque ya haya sellado o tenga la del proveedor", async () => {
    const m = mundo();
    await hastaP3(m);
    expect(m.lp.camino(base)).toBe("llave");
    expect(m.lp.camino({ ...base, yaSello: true, cuentaDelProveedorActiva: true })).toBe("llave");
    // Quien entró de otra forma nunca la ve, aunque el aparato la tenga.
    expect(m.lp.camino({ ...base, ingreso: "correo" })).toBe("proveedor");
  });

  it("Ahora no se recuerda: no vuelve a ofrecer preparar el aparato", async () => {
    const m = mundo();
    m.lp.abrirAparato(m.acciones);
    await calma();
    const ahoraNo = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(ahoraNo?.textContent).toBe("Ahora no");
    ahoraNo?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    // Solo cierra: no lleva a ninguna otra forma de sellar (#792). El toque siguiente sigue por el camino de hoy.
    expect(m.otras).toEqual([]);
    expect(m.lp.camino(base)).toBe("proveedor");
  });

  it("sin el cliente de Google no se ofrece preparar el aparato", () => {
    const m = mundo();
    const sinGoogle = crearLlaveDeLaPagina({ ...m.ctx, clienteDeGoogle: null }, { almacen: almacen(), aparato: APARATO });
    expect(sinGoogle.camino(base)).toBe("proveedor");
  });

  it("dentro de una app con la cuenta sembrada: salir de la app (F2a); y un aparato que no puede no la ve", async () => {
    const m = mundo();
    await hastaP3(m);
    const enApp = crearLlaveDeLaPagina(m.ctx, { persona: () => ANA.direccion, almacen: m.almacen, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } });
    expect(enApp.camino(base)).toBe("salir-de-la-app");
    const noPuede = crearLlaveDeLaPagina(m.ctx, { persona: () => ANA.direccion, almacen: almacen(), aparato: { enApp: false, puedeSellar: false, tipo: "compu" } });
    expect(noPuede.camino(base)).toBe("proveedor");
  });
});

describe("al preparar el aparato se une la cuenta de siempre (#570)", () => {
  const TOKEN = "tok_proveedor_de_ana_xxxxxxxxxxxxxxxx";
  const unires = (m: Mundo) => m.pedidos.filter((p) => p.ruta === "unir");

  it("con la sesión del proveedor abierta, une las dos una sola vez, antes de leer los sorteos, sin mostrar nada", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true });
    await hastaP3(m);
    expect(unires(m).map((p) => JSON.parse(p.cuerpo))).toEqual([{ pollar: TOKEN }]);
    const rutas = m.pedidos.map((p) => p.ruta);
    expect(rutas.indexOf("unir")).toBeLessThan(rutas.lastIndexOf("estado"));
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("");
    // La sesión propia nunca va en el cuerpo, ni hacia el proveedor.
    expect(unires(m)[0]?.cuerpo).not.toContain(SESION);
  });

  it("si es otra cuenta, P3 lo dice sin pedir nada imposible y no se vuelve a unir en la página", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, guion: { unir: ["otra-cuenta"] } });
    await hastaP3(m);
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("Tu cuenta de siempre es de otro correo. Sus sorteos siguen en ella y sellás como siempre.");
    expect(unires(m)).toHaveLength(1);
    expect(await m.lp.reintentarLaUnion()).toBe(false);
    expect(unires(m)).toHaveLength(1);
  });

  it("si la unión no sale (otra cuenta, o ya unida a otra persona), no se vuelve a pedir al recargar la página, por un día", async () => {
    for (const caso of ["otra-cuenta", "union-ocupada"]) {
      const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, guion: { unir: [caso, caso] } });
      await hastaP3(m);
      expect(unires(m)).toHaveLength(1);
      // Otra carga de la página: lo que contestó el portero ya no está en la memoria, pero sí en el navegador.
      const otra = m.recargada();
      m.reloj.t += 3 * 60_000;
      expect(await otra.reintentarLaUnion()).toBe(false);
      expect(unires(m)).toHaveLength(1);
      // Sigue pendiente: sella por el camino de siempre, donde están sus sorteos.
      expect(otra.camino({ ...DATOS_LLAVE, cuentaDelProveedorActiva: true, yaSello: true, bolsaUnica: true })).toBe("proveedor");
      // Pasado un día se puede probar otra vez (con una sesión del portero que siga viva).
      m.almacen.datos.forEach((v, k) => {
        if (k.includes(".unir.")) m.almacen.datos.set(k, v.replace(/\d+$/, String(m.reloj.t - 25 * 3600_000)));
      });
      expect(await otra.reintentarLaUnion()).toBe(false);
      expect(unires(m)).toHaveLength(2);
    }
  });

  // Quien ya usa la cuenta del proveedor recibe la oferta (en Tu cuenta) solo con el aviso de la bolsa única.
  const DE_ANTES: DatosDeLaPagina = { ...DATOS_LLAVE, cuentaDelProveedorActiva: true, yaSello: true, bolsaUnica: true };

  it("si es otra cuenta y nunca usó la cuenta del proveedor, P3 no avisa nada: sella con la llave y no hay nada que perder", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: false, guion: { unir: ["otra-cuenta"] } });
    await hastaP3(m);
    await calma(100);
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("");
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
  });

  it("quien ya usa su cuenta del proveedor queda por el camino de siempre desde antes de que exista la cuenta de este aparato", async () => {
    // Si la página se corta mientras se pide la unión, la cuenta de este aparato ya existe: la marca tiene que estar desde antes.
    const vistos: Camino[] = [];
    let m: Mundo | null = null;
    m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, alPedirElToken: () => void (m && m.lp.cuentaDeEsteAparato() && vistos.push(m.lp.camino(DE_ANTES))) });
    await hastaP3(m);
    expect(vistos).toEqual(["proveedor"]);
    expect(m.lp.camino(DE_ANTES)).toBe("llave");
  });

  it("quien ya usa su cuenta del proveedor y se unió: sella con la llave", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true });
    await hastaP3(m);
    expect(m.lp.camino(DE_ANTES)).toBe("llave");
  });

  it("quien ya usa su cuenta del proveedor y la unión no salió: sigue como siempre, sin F8, y la unión se prueba de nuevo de fondo", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, quedan: 0, guion: { unir: ["pollar"] } });
    // Con la llave sola no le quedan sorteos, pero los de su cuenta de siempre siguen ahí: nunca F8.
    await hastaP3(m);
    // Mientras la unión no esté hecha, el camino de siempre, donde están sus sorteos.
    expect(m.lp.camino(DE_ANTES)).toBe("proveedor");
    // De fondo, la unión se pregunta otra vez pasados dos minutos, con la sesión de la pestaña.
    expect(await m.lp.reintentarLaUnion()).toBe(false);
    expect(unires(m)).toHaveLength(1);
    m.reloj.t += 3 * 60_000;
    expect(await m.lp.reintentarLaUnion()).toBe(true);
    expect(unires(m)).toHaveLength(2);
    expect(m.lp.camino(DE_ANTES)).toBe("llave");
    // Ya unida, no se vuelve a preguntar.
    expect(await m.lp.reintentarLaUnion()).toBe(false);
    expect(unires(m)).toHaveLength(2);
  });

  it("quien ya usa su cuenta del proveedor y se unió: si el portero deja de avisar la bolsa, vuelve al camino de siempre", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true });
    await hastaP3(m);
    expect(m.lp.camino({ ...DE_ANTES, bolsaUnica: true })).toBe("llave");
    // El portero volvió a su versión anterior: sus sorteos de la cuenta de siempre no se ven con la llave.
    expect(m.lp.camino({ ...DE_ANTES, bolsaUnica: false })).toBe("proveedor");
    // Si ya no usa la cuenta del proveedor (nada activado ni sellado con ella), la llave sigue.
    expect(m.lp.camino({ ...DATOS_LLAVE, bolsaUnica: false })).toBe("llave");
  });

  it("quien nunca usó la cuenta del proveedor no espera la unión: P3 lee sus sorteos aunque el proveedor no conteste", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: false, tokenColgado: true });
    await hastaP3(m);
    await calma(100);
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 3 sorteos oficiales.");
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
  });

  it("quien ya usa su cuenta del proveedor y es otra cuenta: sigue como siempre", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, guion: { unir: ["otra-cuenta"] } });
    await hastaP3(m);
    expect(m.lp.camino(DE_ANTES)).toBe("proveedor");
  });

  it("quien nunca usó la cuenta del proveedor sella con la llave aunque la unión no salga", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: false, guion: { unir: ["pollar"] } });
    await hastaP3(m);
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
    // La unión se pidió igual, de fondo.
    expect(unires(m)).toHaveLength(1);
  });

  it("quien ya usa su cuenta del proveedor no se queda en Revisando si la unión no contesta: sigue como siempre, y se une de fondo", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true, guion: { unir: ["colgada"] }, tiempos: { topeDeLaUnionMs: 40 } });
    await hastaP3(m);
    // Pasado el tope de la unión, P3 sigue sin esperarla: lee la revisión y enciende Sellar la lista, por el camino de siempre.
    await hasta(() => principal()?.disabled === false);
    expect(principal()?.textContent).toBe("Sellar la lista");
    expect(m.lp.camino(DE_ANTES)).toBe("proveedor");
    expect(unires(m)).toHaveLength(1);
    // La unión contesta tarde: queda hecha sin otro pedido, y la página se entera para repintar el botón.
    const avisos: number[] = [];
    m.lp.vigilar(() => DE_ANTES, () => void avisos.push(1));
    const antes = avisos.length;
    m.soltarUnion();
    await hasta(() => m.lp.camino(DE_ANTES) === "llave");
    expect(unires(m)).toHaveLength(1);
    expect(avisos.length).toBeGreaterThan(antes);
    m.lp.vigilar(() => null, () => undefined);
  });

  it("preparado desde Tu cuenta, sin lista: P3 termina con Listo, que solo cierra", async () => {
    const m = mundo({ tokenDelProveedor: TOKEN, usaLaCuentaDelProveedor: true });
    m.lp.abrirAparato({ ...m.acciones, sinLista: true });
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(principal()?.textContent).toBe("Listo");
    expect(principal()?.disabled).toBe(false);
    principal()?.dispatchEvent(clic());
    await calma();
    expect(armazon()).toBeNull();
    expect(m.lp.camino(DE_ANTES)).toBe("llave");
  });

  it("sin sesión del proveedor no se pide unir", async () => {
    const m = mundo();
    await hastaP3(m);
    expect(unires(m)).toEqual([]);
  });
});

describe("el orden de los gestos", () => {
  it("Google y Preparar son dos toques: el de Google no pide nada, y en el de Preparar el registro es lo primero, sin red", async () => {
    const m = mundo();
    m.lp.abrirAparato(m.acciones);
    await calma();
    // P0a: la principal es el botón de Google; el de la casa no se ve.
    expect(armazon()?.dataset.principal).toBe("google");
    expect(principal()).toBeNull();
    m.entregar();
    await calma();
    expect(m.enElPedido).toEqual([]);
    expect(pantalla()).toBe("P0");
    const antesDelClic = m.red2.n;
    principal()?.dispatchEvent(clic());
    // Dentro del mismo clic, antes de que vuelva: el registro, y nada salió a la red entre el clic y el registro.
    expect(m.enElPedido).toEqual([{ que: "create", red: antesDelClic }]);
    await calma(200);
    expect(pantalla()).toBe("P3");
  });

  it("en P3, Sellar la lista espera la revisión, y su toque pide el desbloqueo primero, sin ningún pedido de red", async () => {
    const m = mundo();
    let toque: Promise<unknown> | null = null;
    m.sellados.push(() => {
      toque = m.lp.tocarSellar(LISTA, () => undefined);
    });
    await hastaP3(m);
    await calma(100);
    expect(principal()?.textContent).toBe("Sellar la lista");
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 3 sorteos oficiales.");
    const antesDelClic = m.red2.n;
    principal()?.dispatchEvent(clic());
    expect(toque).not.toBeNull();
    expect(m.enElPedido.at(-1)).toEqual({ que: "get", red: antesDelClic });
    expect(armazon()).toBeNull();
  });

  it("con la revisión vencida el toque no pide nada y vuelve a revisar", async () => {
    const m = mundo();
    await hastaP3(m);
    await calma(100);
    expect(m.lp.estadoDelBoton()).toBe("listo");
    m.reloj.t += 61_000;
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    // Una lectura vieja es como ninguna: el toque no pide nada (el botón vuelve a Revisando) y se revisa de nuevo.
    expect(m.lp.tocarSellar(LISTA, () => undefined)).toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
  });
});

describe("el sello con la llave y sus finales", () => {
  async function sellado(o: OpcionesDelMundo) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    // Se cierra P3 con Volver: el toque de Sellar se prueba aparte, acá se mira cómo termina.
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    const r = m.lp.tocarSellar(LISTA, () => undefined);
    if (!r) throw new Error("sin toque");
    const resuelto = await r;
    const resolver = async (i: { hash?: string }) => (i.hash ? { estado: "entro" as const, raffleId: "42", hash: i.hash } : { estado: "no-se-sabe" as const, error: new Error("no") });
    const fin = await m.lp.seguirSello(resuelto, LISTA, resolver);
    return { m, resuelto, fin };
  }

  it("bien: se manda, se sigue por el hash hasta el número, y el pendiente se olvida", async () => {
    const { m, fin } = await sellado({});
    expect(fin).toMatchObject({ tipo: "sellado", raffleId: 42n, hash: HASH });
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
  });

  it.each([
    ["ronda-cerca", "F6"],
    ["sin-sorteos", "F8"],
    ["bolsa", "F4b"],
    ["cupo-mes", "F4b-mes"],
  ] as const)("el portero dice %s: %s, sin mandar otra cosa", async (caso, fallo) => {
    const { m, fin } = await sellado({ guion: { sellar: [caso] } });
    expect(fin).toEqual({ tipo: "fallo", fallo });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
  });

  it("contando por evento, el tope de la persona dice cuándo vuelve y el botón vuelve a la lista", async () => {
    hablarDeEventos(true);
    try {
      const { m, fin } = await sellado({ guion: { sellar: ["cupo-mes"] } });
      expect(fin).toEqual({ tipo: "fallo", fallo: "F4b-mes", hasta: T0 + 1 });
      m.lp.mostrarFallo("F4b-mes", m.acciones, { hasta: m.reloj.t + 2 * 3_600_000 });
      expect(armazon()?.textContent).toContain("Podés volver a sellar ");
      expect(armazon()?.textContent).not.toContain("de otra forma");
      expect(principal()?.textContent).toBe("Volver a la lista");
      principal()?.dispatchEvent(clic());
      expect(armazon()).toBeNull();
      expect(m.otras).toEqual([]);
      // El del mes vuelve justo al empezar un mes: ese no frena la otra forma de sellar.
      const mes = new Date(m.reloj.t);
      m.lp.mostrarFallo("F4b-mes", m.acciones, { hasta: Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 1) });
      expect(principal()?.textContent).toBe("Volver a la lista");
      expect(armazon()?.textContent).toContain("Sellar de otra forma");
    } finally {
      hablarDeEventos(false);
    }
  });

  it("cancelar el desbloqueo es F1: Probar de nuevo es el botón grande a la primera y a la quinta, y la otra forma queda de texto (#792)", async () => {
    const { m, fin } = await sellado({ autenticador: { falla: { get: "NotAllowedError" } } });
    expect(fin).toEqual({ tipo: "fallo", fallo: "F1" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    m.lp.mostrarFallo("F1", m.acciones);
    expect(pantalla()).toBe("F1");
    expect(armazon()?.dataset.sello).toBe("no-sellada");
    expect(principal()?.textContent).toBe("Probar de nuevo");
    const deTexto = (): string | null => {
      const b = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
      return b && !b.hidden ? b.textContent : null;
    };
    expect(deTexto()).toBeNull();
    for (let vez = 2; vez <= 5; vez++) {
      armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
      m.lp.mostrarFallo("F1", m.acciones);
      expect(principal()?.textContent, `la vez ${vez}`).toBe("Probar de nuevo");
      expect(deTexto(), `la vez ${vez}`).toBe("Sellar de otra forma");
    }
    expect(m.otras).toEqual([]);
  });

  it("la primera huella que no sale se dice en una línea y cuenta: la segunda seguida abre la pantalla con sus salidas (#850)", async () => {
    const { m } = await sellado({ autenticador: { falla: { get: "NotAllowedError" } } });
    expect(m.lp.primeraVezSinHuella()).toBe(true);
    expect(armazon()).toBeNull();
    expect(m.lp.primeraVezSinHuella()).toBe(false);
    m.lp.mostrarFallo("F1", m.acciones);
    expect(principal()?.textContent).toBe("Probar de nuevo");
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.hidden).toBe(false);
  });

  it("cancelar una vez con otra lista, o al preparar, no cuenta como la segunda seguida (#792)", async () => {
    const { m } = await sellado({ autenticador: { falla: { get: "NotAllowedError" } } });
    m.lp.mostrarFallo("F1", m.acciones);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    await m.lp.tocarSellar({ ...LISTA, huellaHex: "08".repeat(32) }, () => undefined);
    m.lp.mostrarFallo("F1", m.acciones);
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.hidden).toBe(true);
  });

  it("una firma que no se comprueba no sale de la página (F5)", async () => {
    const { m, fin } = await sellado({ autenticador: { firmaMala: true } });
    expect(fin).toEqual({ tipo: "fallo", fallo: "F5" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
  });

  it("lo que pudo salir queda guardado: el toque siguiente pregunta por la ruta 9 y no pide otro desbloqueo", async () => {
    const { m, fin } = await sellado({ guion: { sellar: ["sin-saber"], sello: ["corte-sello", "ok"] } });
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).not.toBeNull();
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    // El toque siguiente, con la misma lista: pregunta y no firma.
    const otro = m.lp.tocarSellar(LISTA, () => undefined);
    expect(otro).not.toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets);
    const r = await otro;
    const fin2 = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin2).toMatchObject({ tipo: "sellado", raffleId: 42n });
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
  });

  it("un pedido que solo pregunta, sin nada en duda, no pide el desbloqueo ni manda nada: nadie tocó", async () => {
    const m = mundo();
    await hastaP3(m);
    await calma(100);
    expect(m.lp.estadoDelBoton()).toBe("listo");
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    expect(m.lp.tocarSellar(LISTA, () => undefined, undefined, undefined, undefined, true)).toBeNull();
    await calma(20);
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets);
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
  });

  it("ajeno con el número que leyó el portero: queda sellada con ese número; sin número y sin encontrarlo, pudo quedar", async () => {
    const con = await sellado({ guion: { sellar: ["ajeno-con-numero"] } });
    expect(con.fin).toMatchObject({ tipo: "sellado", raffleId: 9n });
    const sin = await sellado({ guion: { sellar: ["ajeno"] } });
    expect(sin.fin).toEqual({ tipo: "fallo", fallo: "ajeno" });
    sin.m.lp.mostrarFallo("ajeno", sin.m.acciones);
    expect(armazon()?.dataset.sello).toBe("pudo-quedar");
    expect(principal()?.textContent).toBe("Volver a la lista");
  });

  it("se corta la respuesta y se cruza el límite de 55 s: no es F6 sino incierto, y el toque siguiente pregunta sin llamar a credentials.get", async () => {
    const { m, fin } = await sellado({ guion: { sellar: ["corte"], sello: ["no-recibido-tarde", "no-recibido"] } });
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).not.toBeNull();
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    let desbloqueos = 0;
    let preguntas = 0;
    const otro = m.lp.tocarSellar(
      LISTA,
      () => void desbloqueos++,
      () => void preguntas++,
    );
    expect(otro).not.toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets);
    // La pantalla sabe que solo pregunta: no espera la huella.
    expect(preguntas).toBe(1);
    const fin2 = await m.lp.seguirSello((await otro) as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin2).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    expect(desbloqueos).toBe(0);
    // La misma firma no se volvió a mandar sin tiempo, y nunca se firmó otra.
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).not.toBeNull();
  });

  it("la ruta 9 dice ajeno con el número que leyó el portero: queda sellada con ese número", async () => {
    const { m, fin } = await sellado({ guion: { sellar: ["sin-saber"], sello: ["corte-sello", "ajeno-con-numero"] } });
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    const r = await m.lp.tocarSellar(LISTA, () => undefined);
    const fin2 = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin2).toMatchObject({ tipo: "sellado", raffleId: 9n });
  });

  function momento() {
    const pendientes: (() => void)[] = [];
    return {
      activo: false,
      pendientes,
      alQuedarQuieta: (hacer: () => void) => void pendientes.push(hacer),
      terminar() {
        this.activo = false;
        for (const hacer of pendientes.splice(0)) hacer();
      },
    };
  }

  it.each(["llave-perdida", "llave-desconocida"])("%s: el rechazo la olvida sin esperar a la página quieta, y solo la pérdida se recuerda al recargar", async (motivo) => {
    const paso = momento();
    paso.activo = true;
    const { m, fin } = await sellado({ enElMomento: () => paso.activo, alQuedarQuieta: paso.alQuedarQuieta, guion: { sellar: [motivo] } });
    expect(fin).toEqual({ tipo: "fallo", fallo: "F5b-perdida" });
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(paso.pendientes).toHaveLength(0);
    expect(m.recargada().cuentaDeEsteAparato()).toBeNull();
    expect(llavePerdidaEnEsteAparato("testnet", ANA.direccion, Date.now(), m.almacen)).toBe(motivo === "llave-perdida");
    expect(pendienteDeLaLista("testnet", LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
  });

  /** La cuenta de este aparato, ya sembrada, y cómo la da el servicio de ahí en más. */
  async function conLaCuenta(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    const cuenta = m.lp.cuentaDeEsteAparato()!;
    const dice = (estado: LlaveDeEstado["estado"]): void => {
      for (const [id, l] of m.llaves) m.llaves.set(id, { ...l, estado });
    };
    return { m, cuenta, dice };
  }

  /** El aviso que le llega a esta pestaña cuando otra escribe en el almacén. */
  function avisoDelAlmacen(clave: string): void {
    const ev = new (window as unknown as { Event: typeof Event }).Event("storage");
    Object.defineProperty(ev, "key", { value: clave });
    window.dispatchEvent(ev);
  }

  it("con la página ocupada, varias lecturas que la dan por perdida dejan una sola espera, y se olvida una sola vez", async () => {
    const paso = momento();
    const alPerder = vi.fn();
    const { m, dice } = await conLaCuenta({ enElMomento: () => paso.activo, alQuedarQuieta: paso.alQuedarQuieta, alPerderLaCuenta: alPerder });
    dice("perdida");
    paso.activo = true;
    for (let i = 0; i < 5; i++) expect(await m.lp.refrescarMisCuentas()).toBe(true);
    expect(paso.pendientes).toHaveLength(1);
    expect(m.lp.cuentaDeEsteAparato()).not.toBeNull();
    expect(alPerder).not.toHaveBeenCalled();
    paso.terminar();
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(alPerder).toHaveBeenCalledOnce();
    // Nada quedó esperando: la que sigue empieza de cero.
    expect(paso.pendientes).toHaveLength(0);
    expect(await m.lp.refrescarMisCuentas()).toBe(true);
    expect(alPerder).toHaveBeenCalledOnce();
  });

  it("si al quedar quieta la última lectura ya no la da por perdida, la cuenta queda", async () => {
    const paso = momento();
    const { m, cuenta, dice } = await conLaCuenta({ enElMomento: () => paso.activo, alQuedarQuieta: paso.alQuedarQuieta });
    paso.activo = true;
    dice("perdida");
    await m.lp.refrescarMisCuentas();
    dice("activa");
    await m.lp.refrescarMisCuentas();
    paso.terminar();
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
  });

  it("no la olvida mientras otra pestaña sella con ella, y la olvida una vez cuando esa termina", async () => {
    const alPerder = vi.fn();
    const { m, cuenta, dice } = await conLaCuenta({ alPerderLaCuenta: alPerder });
    dice("perdida");
    marcarFirmando("testnet", cuenta.cuenta, LISTA.huellaHex, m.reloj.t, m.almacen, "otra-pestana");
    for (let i = 0; i < 3; i++) await m.lp.refrescarMisCuentas();
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
    // La otra ya firmó y lo está mandando: el sello guardado la sigue cuidando.
    const func = Buffer.from("func").toString("base64");
    const guardado = { cuenta: cuenta.cuenta, huella: LISTA.huellaHex, cantidad: 20, ganadores: 1, meta: LISTA.meta, ronda: 5, nonce: "77", vence: 9, func, auth: func, desde: m.reloj.t };
    expect(guardarPendiente("testnet", guardado, m.reloj.t, m.almacen)).toBe(true);
    soltarFirmando("testnet", cuenta.cuenta, LISTA.huellaHex, m.almacen, "otra-pestana");
    avisoDelAlmacen(claveDeLaMarca("testnet"));
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
    // No se sabe si entró, y la otra pestaña se cerró: pasado su tope se olvida la cuenta, y ese sello no se toca.
    m.reloj.t += VIDA_DE_LA_MARCA_MS + 1;
    avisoDelAlmacen("otra-cosa");
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
    avisoDelAlmacen(claveDeLaMarca("testnet"));
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(alPerder).toHaveBeenCalledOnce();
    expect(pendienteDeLaLista("testnet", LISTA.huellaHex, m.reloj.t, m.almacen)?.nonce).toBe("77");
    avisoDelAlmacen(claveDeLaMarca("testnet"));
    expect(alPerder).toHaveBeenCalledOnce();
  });

  it("si en esa espera se toca Sellar acá, sigue esperando a que esta página quede quieta", async () => {
    const paso = momento();
    const { m, cuenta, dice } = await conLaCuenta({ enElMomento: () => paso.activo, alQuedarQuieta: paso.alQuedarQuieta });
    dice("perdida");
    marcarFirmando("testnet", cuenta.cuenta, LISTA.huellaHex, m.reloj.t, m.almacen, "otra-pestana");
    await m.lp.refrescarMisCuentas();
    paso.activo = true;
    soltarFirmando("testnet", cuenta.cuenta, LISTA.huellaHex, m.almacen, "otra-pestana");
    avisoDelAlmacen(claveDeLaMarca("testnet"));
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
    expect(paso.pendientes).toHaveLength(1);
    paso.terminar();
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
  });

  it.each(["misma", "otra persona", "otra credencial"])("el estado vuelve tras tocar Sellar: espera a la lista siguiente y comprueba la cuenta (%s)", async (caso) => {
    const paso = momento();
    const m = mundo({ enElMomento: () => paso.activo, alQuedarQuieta: paso.alQuedarQuieta });
    await hastaP3(m);
    await calma(100);
    if (caso === "misma") {
      // Dos cuentas de la misma persona: la lectura tiene que olvidar ambas, no solo la que hoy elegiría el botón.
      const otra = autenticadorDePrograma({ semilla: "segunda-perdida", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const datos = { cuenta: cuentaNacida(fila, otra.llave, otra.credencial).cuenta, credentialId: aBase64url(otra.credencial), publicKey: aBase64url(otra.llave) };
      sembrarCuenta("testnet", { ...m.lp.cuentaDeEsteAparato()!, ...datos }, m.almacen);
      m.llaves.set(datos.credentialId, { ...[...m.llaves.values()][0]!, ...datos });
    }
    const cuenta = m.lp.cuentaDeEsteAparato();
    for (const [id, l] of m.llaves) m.llaves.set(id, { ...l, estado: "perdida" });
    const lectura = m.lp.refrescarMisCuentas();
    paso.activo = true;
    expect(await lectura).toBe(true);
    expect(m.lp.cuentaDeEsteAparato()).toEqual(cuenta);
    const pedidos = m.pedidos.length;
    if (caso === "otra persona") m.adentro.quien = null;
    if (caso === "otra credencial") {
      m.almacen.datos.delete(claveDe("testnet", "cuentas"));
      sembrarCuenta("testnet", { ...cuenta!, credentialId: aBase64url(new Uint8Array(32).fill(9)) }, m.almacen);
    }
    paso.terminar();
    m.adentro.quien = ANA;
    expect(m.lp.cuentaDeEsteAparato() === null).toBe(caso === "misma");
    expect(m.pedidos).toHaveLength(pedidos);
  });

  it("la cuenta de este aparato se marcó perdida desde otro: el aparato la olvida y la pantalla ofrece prepararlo de nuevo", async () => {
    const { m, fin } = await sellado({ guion: { sellar: ["llave-perdida"] } });
    expect(fin).toEqual({ tipo: "fallo", fallo: "F5b-perdida" });
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(m.lp.camino(DATOS_LLAVE)).toBe("pedir-aparato");
    m.lp.mostrarFallo("F5b-perdida", m.acciones);
    expect(armazon()?.dataset.sello).toBe("no-sellada");
    expect(principal()?.textContent).toBe("Preparar este celular");
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.textContent).toBe("Sellar de otra forma");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("P0a");
  });

  it("la cuenta se olvidó con la página quieta y se preparó otra: lo revisado de la anterior no deja la tecla en Sellar (#608)", async () => {
    const m = mundo();
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    expect(m.lp.estadoDelBoton()).toBe("listo");
    const vieja = m.lp.cuentaDeEsteAparato()?.cuenta;
    // Lo que hace `olvidarLasPerdidas` al leer el estado: la cuenta sale del almacén sin pasar por la llave de la página.
    m.almacen.datos.delete("tinkazo.llave.testnet.cuentas");
    const otra = autenticadorDePrograma({ semilla: "otra-del-mismo-aparato", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const nacida = cuentaNacida(fila, otra.llave, otra.credencial);
    sembrarCuenta("testnet", { credentialId: aBase64url(otra.credencial), publicKey: aBase64url(otra.llave), cuenta: nacida.cuenta, rpId: RP.rpId, etiqueta: "celular", nacimiento: { hash: nacida.hash, ledger: nacida.ledger, confianza: "plena" }, sembrada: m.reloj.t, dueno: marcaPara(ANA.direccion) as string }, m.almacen);
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).toBe(nacida.cuenta);
    expect(nacida.cuenta).not.toBe(vieja);
    // La tecla no dice Sellar con lo revisado de la cuenta vieja: espera la revisión de la nueva, y el toque vuelve a revisar sin pedir el desbloqueo.
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    expect(m.lp.tocarSellar(LISTA, () => undefined)).toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
  });

  it("el estado leído con la página quieta dice que la cuenta de este aparato está perdida: se olvida antes del toque, con cualquier sesión (#608)", async () => {
    const m = mundo();
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    expect(m.lp.cuentaDeEsteAparato()).not.toBeNull();
    let avisos = 0;
    m.lp.vigilar(() => DATOS_LLAVE, () => void avisos++);
    // Desde otro aparato la marcaron perdida.
    for (const [id, l] of m.llaves) m.llaves.set(id, { ...l, estado: "perdida" });
    const antes = avisos;
    expect(await m.lp.refrescarMisCuentas()).toBe(true);
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(m.lp.camino(DATOS_LLAVE)).toBe("pedir-aparato");
    expect(avisos).toBeGreaterThan(antes);
    // Nada se firmó ni se mandó: se supo antes del toque.
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    m.lp.vigilar(() => null, () => undefined);
  });
});

describe("los fallos al preparar el aparato", () => {
  async function prepararCon(o: OpcionesDelMundo, premios?: number) {
    const m = mundo(o);
    if (premios !== undefined) m.acciones.premios = () => premios;
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    return m;
  }

  it("cancelar el registro es F1: sin hablar de una lista (es guardar la llave), y Probar de nuevo vuelve a registrar en su toque", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    expect(pantalla()).toBe("F1");
    expect(armazon()?.dataset.sello).toBeUndefined();
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Probá de nuevo.");
    const antesDelClic = m.red2.n;
    principal()?.dispatchEvent(clic());
    expect(m.enElPedido.at(-1)).toEqual({ que: "create", red: antesDelClic });
  });

  it("cancelar dos veces al preparar sigue en Probar de nuevo, y aparece Sellar de otra forma de texto, sin anotar Ahora no (#737)", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("F1");
    expect(principal()?.textContent).toBe("Probar de nuevo");
    const otra = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(otra?.textContent).toBe("Sellar de otra forma");
    // Ahora no sigue en su lugar, y es la única salida que solo cierra.
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-medio")?.textContent).toBe("Ahora no");
    expect(armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.hidden).toBe(true);
    otra?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    // La página abre su ventana, que nombra a dónde va. Ninguna falla es un Ahora no, y la pantalla no se vuelve a abrir sola.
    expect(m.otras).toEqual([undefined]);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(true);
  });

  it("los errores del navegador que pueden ser pasajeros se prueban de nuevo, y ninguno manda a otro lado (#792)", async () => {
    const PANTALLA_DEL_ERROR: Record<string, string> = { NotSupportedError: "F2b", ConstraintError: "F2c", NotReadableError: "F2c", TypeError: "F2c", DataError: "F2c", UnknownError: "F1", OperationError: "F1" };
    for (const nombre of Object.keys(PANTALLA_DEL_ERROR)) {
      const m = await prepararCon({ semilla: nombre, autenticador: { falla: { create: nombre } } });
      expect(principal()?.textContent, nombre).toBe("Probar de nuevo");
      // Lo que sale igual cada vez no dice que faltó un desbloqueo, y deja la salida a mano desde la primera.
      expect(pantalla(), nombre).toBe(PANTALLA_DEL_ERROR[nombre]);
      const pedidas = (): number => m.enElPedido.filter((p) => p.que === "create").length;
      expect(pedidas(), nombre).toBe(1);
      principal()?.dispatchEvent(clic());
      await calma(100);
      expect(pedidas(), nombre).toBe(2);
      expect(principal()?.textContent, nombre).toBe("Probar de nuevo");
      expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.textContent, nombre).toBe("Sellar de otra forma");
      expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen), nombre).toBe(false);
      expect(m.otras, nombre).toEqual([]);
      pantallaAbierta()?.cerrar();
    }
  });

  it("si el navegador dice que la llave no va con la dirección de esta página, no manda a probar de nuevo sin fin: ofrece la otra forma", async () => {
    const m = await prepararCon({ semilla: "sitio", autenticador: { falla: { create: "SecurityError" } } });
    expect(pantalla()).toBe("apagada");
    expect(principal()?.textContent).toBe("Sellar de otra forma");
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });

  it("Ahora no en la oferta avisa a la página para que la tecla se vuelva a pintar, y no abre nada (#792)", async () => {
    const m = mundo();
    const ahoraNo = vi.fn();
    m.lp.abrirAparato({ ...m.acciones, ahoraNo });
    await calma();
    armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(ahoraNo).toHaveBeenCalledTimes(1);
    expect(m.otras).toEqual([]);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(true);
  });

  it("cancelar una vez al preparar: Probar de nuevo, y Ahora no solo cierra, sin anotar nada ni abrir la otra forma (#694)", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    expect(pantalla()).toBe("F1");
    expect(principal()?.textContent).toBe("Probar de nuevo");
    const ahoraNo = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(ahoraNo?.hidden).toBe(false);
    expect(ahoraNo?.textContent).toBe("Ahora no");
    // Una sola salida: Volver haría lo mismo que Ahora no.
    expect(armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.hidden).toBe(true);
    ahoraNo?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(m.otras).toEqual([]);
    // Sin ningún Ahora no anotado: la oferta sigue en pie.
    expect(m.lp.camino(DATOS_LLAVE)).toBe("pedir-aparato");
  });

  it("Ahora no después de cancelar el aviso del sistema deja un descanso, y Probar de nuevo vuelve a pedir la llave cada vez (#694)", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    const pedidas = (): number => m.enElPedido.filter((p) => p.que === "create").length;
    const antes = pedidas();
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(false);
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pedidas()).toBe(antes + 1);
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(false);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(true);
    // Y unas horas en las pestañas nuevas (#737), nunca los 30 días de Ahora no.
    expect(enDescanso("testnet", ANA.direccion, almacen(), m.almacen, m.reloj.t + 3600_000)).toBe(true);
    expect(enDescanso("testnet", ANA.direccion, almacen(), m.almacen, m.reloj.t + DESCANSO_MS)).toBe(false);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });

  it("al guardar la llave, la segunda vez seguida de F3, F6 o no-se-pudo deja Sellar de otra forma de texto: su toque lleva a la otra forma, sin anotar Ahora no (#694, #792)", async () => {
    for (const f of ["F3", "F6", "no-se-pudo"] as const) {
      const m = mundo({ semilla: f });
      m.lp.abrirAparato(m.acciones);
      await calma();
      pantallaAbierta()?.pintar({ p: "fallo", fallo: f, repetido: true, sinLista: true });
      expect(pantalla(), f).toBe(f);
      expect(principal()?.textContent, f).toBe("Probar de nuevo");
      const otra = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
      expect(otra?.hidden, f).toBe(false);
      expect(otra?.textContent, f).toBe("Sellar de otra forma");
      expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen), f).toBe(false);
      otra?.dispatchEvent(clic());
      expect(armazon(), f).toBeNull();
      expect(m.otras, f).toEqual([undefined]);
      // La pantalla de preparar no se vuelve a abrir sola por un rato, y la falla no se anota como un Ahora no.
      expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen), f).toBe(false);
      expect(enDescanso("testnet", ANA.direccion, m.pestana), f).toBe(true);
      m.almacen.datos.clear();
    }
  });

  it("varios aparatos (F4c) y el tope del día (F4a): una sola principal, y Sellar de otra forma siempre está", async () => {
    for (const [caso, fallo] of [
      ["tope-activas", "F4c"],
      ["tope-dia", "F4a"],
    ] as const) {
      const m = await prepararCon({ guion: { crear: [caso] }, semilla: caso });
      expect(pantalla(), caso).toBe(fallo);
      // El del día dice la causa y cuánto falta, con la hora que dio el servicio.
      if (caso === "tope-dia") expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 20 horas.");
      // Con los lugares llenos lo que lo arregla es sacar uno (#754), y Sellar de otra forma queda de texto. Sin la lista de sus llaves no
      // se promete que alcance.
      if (caso === "tope-activas") expect(armazon()?.textContent).toContain("Podés sacar uno que ya no uses.");
      expect(principal()?.textContent, caso).toBe(caso === "tope-activas" ? "Ver mis aparatos" : "Sellar de otra forma");
      (caso === "tope-activas" ? armazon()?.querySelector(".ll-secundario") : principal())?.dispatchEvent(clic());
      expect(m.otras, caso).toEqual([undefined]);
      expect(armazon(), caso).toBeNull();
    }
  });

  it("un token viejo pide Google otra vez (F7), sin registrar otra passkey", async () => {
    const m = await prepararCon({ guion: { crear: ["token-viejo"] } });
    expect(pantalla()).toBe("F7");
    expect(armazon()?.dataset.principal).toBe("google");
    expect(m.enElPedido.filter((p) => p.que === "create")).toHaveLength(1);
  });

  it("una creación que no se comprueba es F5 y no se siembra nada", async () => {
    const m = await prepararCon({ guion: { crear: ["nacimiento-falso"] } });
    expect(pantalla()).toBe("F5");
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
  });

  it("sin sorteos oficiales ni regalo: F8 en lugar de P3, con Usar un cupón", async () => {
    const m = await prepararCon({ quedan: 0, regalo: "otro-camino" });
    expect(pantalla()).toBe("F8");
    expect(principal()?.textContent).toBe("Usar un cupón");
    principal()?.dispatchEvent(clic());
    expect(m.otras).toEqual([{ cupon: true }]);
  });

  describe("sin ningún evento más, con el servicio contando el evento entero como uno", () => {
    beforeEach(() => void hablarDeEventos(true));
    afterEach(() => void hablarDeEventos(false));

    it("con el último abierto, un segundo aparato sigue hasta Sellar la lista: sin Te quedaste sin eventos y sin contar los que quedan", async () => {
      for (const evento of [EVENTO_ABIERTO, { ...EVENTO_ABIERTO, usa: [{ hasta: 300, usa: 1 }] }]) {
        const m = await prepararCon({ quedan: 0, regalo: "otro-camino", evento });
        await calma(100);
        expect(pantalla()).toBe("P3");
        expect(armazon()?.textContent).not.toContain("Te quedaste sin eventos");
        expect(armazon()?.textContent).not.toMatch(/Tenés (\d+|1) evento/u);
        expect(principal()?.textContent).toBe("Sellar la lista");
        expect(m.otras).toEqual([]);
        pantallaAbierta()?.cerrar();
      }
    });

    it("con el último abierto y una lista que no entra en él, lo dice antes del toque", async () => {
      await prepararCon({ quedan: 0, regalo: "otro-camino", evento: EVENTO_ABIERTO }, 60);
      expect(pantalla()).toBe("F8");
      expect(armazon()?.textContent).toContain("Te quedaste sin eventos");
      expect(principal()?.textContent).toBe("Usar un cupón");
    });

    it("sin ninguno abierto, o con uno que ya terminó, F8 como siempre", async () => {
      const nuevo = { usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0 };
      for (const evento of [{ ...EVENTO_ABIERTO, ...nuevo, abierto: null }, { ...EVENTO_ABIERTO, ...nuevo, abierto: { faltaMs: 0, lleva: 1, quedan: 7 } }]) {
        await prepararCon({ quedan: 0, regalo: "otro-camino", evento });
        expect(pantalla()).toBe("F8");
        expect(armazon()?.textContent).toContain("Te quedaste sin eventos");
        pantallaAbierta()?.cerrar();
      }
    });
  });

  it("con el regalo para dar, P3 dice los sorteos que trajo", async () => {
    const m = await prepararCon({ quedan: 0, regalo: "disponible" });
    expect(pantalla()).toBe("P3");
    await calma(100);
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 3 sorteos oficiales.");
    expect(m.pedidos.filter((p) => p.ruta === "regalo")).toHaveLength(1);
  });
});

describe("el armazón", () => {
  it("tapa la página, se cierra con Volver o Escape, y deja el foco en el botón de sellar", async () => {
    const m = mundo();
    m.lp.mostrarFallo("F6", m.acciones);
    const pagina = dom.window.document.getElementById("pagina");
    expect(pagina?.hasAttribute("inert")).toBe(true);
    expect(dom.window.document.documentElement.classList.contains("con-cuenta-lista")).toBe(true);
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(armazon()).toBeNull();
    expect(pagina?.hasAttribute("inert")).toBe(false);
    expect(dom.window.document.activeElement?.id).toBe("btn-freeze");
  });

  it("cada fallo dice si la lista se selló y tiene una sola principal a la vista", () => {
    const m = mundo();
    for (const f of ["F1", "F2a", "F2b", "F2c", "F3", "F3-incierto", "F4a", "F4b", "F4b-mes", "F4c", "F5", "F5b", "F5b-perdida", "F6", "F8", "ajeno", "no-se-pudo", "apagada", "ayuda"] as const) {
      m.lp.mostrarFallo(f, m.acciones);
      const a = armazon();
      expect(a?.dataset.sello, f).toMatch(/^(no-sellada|no-se-sabe|pudo-quedar)$/u);
      const principales = [...(a?.querySelectorAll<HTMLElement>(".cl-principal") ?? [])].filter((b) => !b.hidden);
      expect(principales, f).toHaveLength(1);
      expect(a?.querySelector(".cl-bajada")?.textContent?.length, f).toBeGreaterThan(0);
      a?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    }
  });
});

describe("el panel de la cuenta y sacar un aparato", () => {
  /** Con la cuenta de este aparato ya preparada, la parte del aparato cerrada y el panel de la cuenta pintado. */
  async function conElPanel(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta;
    expect(cuenta).toMatch(/^C/u);
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    m.lp.panel(lugar, m.acciones);
    await calma();
    return { m, lugar, cuenta: cuenta as string };
  }

  /** La lista de aparatos, abierta desde la línea de este. */
  const abrirLaLista = async (lugar: HTMLElement): Promise<void> => {
    lugar.querySelector<HTMLButtonElement>(".ll-panel-listo")?.dispatchEvent(clic());
    await calma();
  };
  const nombres = (lugar: HTMLElement): (string | null)[] => [...lugar.querySelectorAll(".ll-aparato-fila b")].map((x) => x.textContent);

  it("dice cuántos sorteos oficiales le quedan y que este aparato está listo, y sus aparatos quedan a un toque", async () => {
    const { lugar } = await conElPanel({ quedan: 2 });
    expect(lugar.querySelector(".ll-panel-sorteos")?.textContent).toBe("Tenés 2 sorteos oficiales para sellar así.");
    const linea = lugar.querySelector<HTMLButtonElement>(".ll-panel-listo");
    expect(linea?.textContent).toBe("Este celular ya está listo para sortear");
    expect(linea?.getAttribute("aria-expanded")).toBe("false");
    expect(lugar.querySelector(".ll-ya-no-uso")).toBeNull();
    await abrirLaLista(lugar);
    expect(linea?.getAttribute("aria-expanded")).toBe("true");
    expect(nombres(lugar)).toEqual(["Este celular"]);
    expect(lugar.querySelector(".ll-aparato-texto span")?.textContent).toMatch(/^Desde el \d/u);
    expect(lugar.querySelector(".ll-ya-no-uso")?.textContent).toBe("Sacar");
    lugar.remove();
  });

  it("con la lista sellada esperando su sorteo, el panel muestra los aparatos pero no Sacar (#854)", async () => {
    const { m, lugar } = await conElPanel();
    lugar.replaceChildren();
    m.lp.panel(lugar, m.acciones, { enElMomento: () => true });
    await abrirLaLista(lugar);
    expect(nombres(lugar)).toEqual(["Este celular"]);
    expect(lugar.querySelector(".ll-ya-no-uso")).toBeNull();
    expect(lugar.querySelector(".ll-panel-aparatos .ll-panel-aviso")?.textContent).toBe("Cuando termine el sorteo podés sacar uno.");
    lugar.remove();
  });

  it("lo que Tu cuenta necesita saber, de una vez: lo que le queda, el regalo, sus aparatos y sus cuentas", async () => {
    const { m, lugar } = await conElPanel({ quedan: 2 });
    expect(await m.lp.loDeTuCuenta()).toMatchObject({ tipo: "sabido", quedan: 2, sigueAbierto: false, aparatos: 1, cuentas: [] });
    lugar.remove();
  });

  it("sin ningún evento más y con el de hoy abierto, dice que sigue abierto; cuando termina, que no le quedan", async () => {
    try {
      const abierto = await conElPanel({ quedan: 0, regalo: "otro-camino", evento: EVENTO_ABIERTO });
      expect(abierto.lugar.querySelector(".ll-panel-sorteos")?.textContent).toBe("Tu evento de hoy sigue abierto.");
      // El mismo panel, vuelto a abrir a la noche.
      const cerrado = { ...EVENTO_ABIERTO, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0 };
      const terminado = await conElPanel({ semilla: "a-la-noche", quedan: 1, evento: cerrado });
      terminado.m.libro.quedan = 0;
      terminado.m.lp.panel(terminado.lugar, terminado.m.acciones);
      await calma();
      expect([...terminado.lugar.querySelectorAll(".ll-panel-sorteos")].at(-1)?.textContent).toBe("No te quedan eventos.");
      for (const { lugar } of [abierto, terminado]) lugar.remove();
    } finally {
      hablarDeEventos(false);
    }
  });

  it("Sacar este aparato pide Google otra vez, marca la cuenta y este aparato deja de sellar", async () => {
    const { m, lugar, cuenta } = await conElPanel();
    await abrirLaLista(lugar);
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("ya-no-usa");
    expect(armazon()?.dataset.principal).toBe("google");
    expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(0);
    m.entregar();
    await calma();
    const marcadas = m.pedidos.filter((p) => p.ruta === "perdida");
    expect(marcadas).toHaveLength(1);
    expect((JSON.parse(marcadas[0]?.cuerpo ?? "{}") as { cuenta?: string }).cuenta).toBe(cuenta);
    expect(pantalla()).toBe("ya-no-usa-hecho");
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    lugar.remove();
  });

  /** Toca Sacar y elige su cuenta de Google. */
  async function marcar(m: Mundo, lugar: HTMLElement): Promise<void> {
    await abrirLaLista(lugar);
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("ya-no-usa");
    m.entregar();
    await calma();
  }

  it("si Google o el servicio fallan sin arreglo, la pantalla sigue siendo la del panel: escribirnos, con Volver a la lista", async () => {
    const { m, lugar } = await conElPanel();
    m.guion.desafio = ["apagado"];
    await abrirLaLista(lugar);
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("ya-no-usa-ayuda");
    expect(armazon()?.textContent).not.toContain("como siempre");
    expect(m.lp.cuentaDeEsteAparato()).not.toBeNull();
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    lugar.remove();
  });

  it("lo que sale mal no habla de la lista, y su principal hace algo en el panel", async () => {
    // La cuenta de otra persona: este aparato la olvida igual, y marcarla le toca a su dueña (escribirnos).
    {
      const { m, lugar } = await conElPanel({ guion: { perdida: ["ajena"] } });
      await marcar(m, lugar);
      expect(pantalla()).toBe("ya-no-usa-ayuda");
      expect(armazon()?.dataset.sello).toBeUndefined();
      expect(armazon()?.textContent).not.toContain("lista no se selló");
      expect(m.lp.cuentaDeEsteAparato()).toBeNull();
      principal()?.dispatchEvent(clic());
      expect(armazon()).toBeNull();
      lugar.remove();
    }
    // El servicio no la conoce: no queda nada por marcar y este aparato deja de usarla.
    {
      const { m, lugar } = await conElPanel({ guion: { perdida: ["sin-llave"] }, semilla: "sin-llave" });
      await marcar(m, lugar);
      expect(pantalla()).toBe("ya-no-usa-hecho");
      expect(m.lp.cuentaDeEsteAparato()).toBeNull();
      lugar.remove();
    }
    // Sin conexión: la cuenta sigue, y Probar de nuevo vuelve a pedir Google (el token de antes ya se usó).
    {
      const { m, lugar } = await conElPanel({ guion: { perdida: ["corte"] }, semilla: "corte" });
      await marcar(m, lugar);
      expect(pantalla()).toBe("ya-no-usa-sin-conexion");
      expect(m.lp.cuentaDeEsteAparato()).not.toBeNull();
      principal()?.dispatchEvent(clic());
      expect(pantalla()).toBe("ya-no-usa");
      await calma();
      m.entregar();
      await calma();
      expect(pantalla()).toBe("ya-no-usa-hecho");
      expect(m.lp.cuentaDeEsteAparato()).toBeNull();
      lugar.remove();
    }
    // Un token vencido vuelve a pedir Google. Uno que este sitio no puede dar bien no da vueltas: escribirnos.
    {
      const { m, lugar } = await conElPanel({ guion: { perdida: ["token-viejo", "token-del-sitio"] }, semilla: "token" });
      await marcar(m, lugar);
      expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(1);
      expect(pantalla()).toBe("ya-no-usa");
      await calma();
      m.entregar();
      await calma();
      expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(2);
      expect(pantalla()).toBe("ya-no-usa-ayuda");
      expect(m.lp.cuentaDeEsteAparato()).not.toBeNull();
      lugar.remove();
    }
  });
});

describe("dos pestañas con la misma lista", () => {
  it("mientras una pestaña espera la huella, la otra no pide otro desbloqueo: dice que todavía no se sabe", async () => {
    const m = mundo({ tiempos: { releerMs: 50, revisarOtraVezMs: 50 } });
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    const b = m.otraPestana();
    b.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => b.estadoDelBoton() === "listo");
    // La pestaña A toca Sellar y su desbloqueo queda abierto.
    m.colgar.get = true;
    expect(m.lp.tocarSellar(LISTA, () => undefined)).not.toBeNull();
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    let preguntas = 0;
    const r = b.tocarSellar(LISTA, () => undefined, () => void preguntas++);
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets);
    expect(preguntas).toBe(1);
    expect(await r).toMatchObject({ tipo: "incierto" });
    const fin = await b.seguirSello((await r) as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F3-incierto" });
    b.vigilar(() => null, () => undefined);
    // A pone la huella: su sello sale (era la única que firmaba), y su candado y su marca se sueltan.
    m.soltarColgados();
    await calma(100);
  });
});

describe("la revisión previa al sello", () => {
  it("si la relectura del ledger falla, el botón no queda en Revisando sin salida: a la segunda falla el toque muestra F3", async () => {
    const m = mundo({ tiempos: { releerMs: 20, revisarOtraVezMs: 20 } });
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    m.lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => m.lp.estadoDelBoton() === "listo");
    // La red deja de contestar y la lectura envejece.
    m.rpcCaida.si = true;
    expect(m.lp.sinRevision()).toBe(false);
    m.reloj.t += 61_000;
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    await hasta(() => m.lp.estadoDelBoton() === "listo");
    // Encendida para decirlo, no para pedir la huella: la tecla no la anuncia.
    expect(m.lp.sinRevision()).toBe(true);
    const r = await m.lp.tocarSellar(LISTA, () => undefined);
    const fin = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F3" });
    m.lp.vigilar(() => null, () => undefined);
  });
});

describe("la revisión que falla no se repite sin pausa", () => {
  it("con la red caída y un botón que al pintarse vuelve a vigilar, espera el tiempo entre reintentos, sigue probando y se recupera", async () => {
    const m = mundo({ tiempos: { releerMs: 60_000, revisarOtraVezMs: 150 } });
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    m.rpcCaida.si = true;
    // La página recién abierta, sin ninguna revisión hecha. Su botón se pinta con cada aviso y al pintarse vuelve a vigilar, como el de
    // la herramienta (`caminoDelBoton`). El tope de pintadas es para que la prueba falle en lugar de no terminar.
    const otra = m.otraPestana();
    let pintadas = 0;
    let vivo = true;
    const pintar = (): void => {
      pintadas += 1;
      if (pintadas < 300) otra.vigilar(() => (vivo ? DATOS_LLAVE : null), pintar);
    };
    const desde = Date.now();
    otra.vigilar(() => DATOS_LLAVE, pintar);
    await hasta(() => pintadas >= 1);
    await new Promise((r) => setTimeout(r, 700));
    // Una pintada por falla, y entre falla y falla la espera de los 150 ms.
    expect(pintadas).toBeLessThanOrEqual(Math.floor((Date.now() - desde) / 150) + 1);
    // Sigue probando sola, sin ningún toque.
    expect(pintadas).toBeGreaterThanOrEqual(2);
    // La red vuelve: la revisión siguiente lo deja listo y no pide nada más.
    m.rpcCaida.si = false;
    const antes = pintadas;
    await hasta(() => pintadas > antes);
    expect(otra.estadoDelBoton()).toBe("listo");
    const r = await otra.tocarSellar(LISTA, () => undefined);
    expect(r?.tipo).toBe("enviado");
    vivo = false;
    otra.vigilar(() => null, () => undefined);
  });
});

describe("las salidas que antes no hacían nada", () => {
  it("F2a dentro de una app de Android: Abrir en el navegador va a Chrome con la dirección de la página, en el mismo toque", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const ua = navigator.userAgent;
    Object.defineProperty(nav, "userAgent", { value: ANDROID_INSTAGRAM, configurable: true });
    try {
      const m = mundo();
      const idas: string[] = [];
      m.lp.mostrarFallo("F2a", {
        ...m.acciones,
        abrirAfuera: async (url) => {
          idas.push(url);
          return "salio";
        },
      });
      expect(principal()?.textContent).toBe("Abrir en el navegador");
      principal()?.dispatchEvent(clic());
      // En el mismo toque, con la dirección de la página: el ayudante arma el enlace de Chrome con ella.
      expect(idas).toEqual(["http://localhost:4173/"]);
      await calma();
      expect(pantalla()).toBe("F2a");
      expect(principal()?.textContent).toBe("Abrir en el navegador");
    } finally {
      delete nav.userAgent;
      if (navigator.userAgent !== ua) Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
    }
  });

  it.each(["no-salio", "no-seguro"] as const)("F2a: si Chrome no se abrió (%s), el botón pasa a Copiar el enlace y lo dice", async (resultado) => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const ua = navigator.userAgent;
    Object.defineProperty(nav, "userAgent", { value: ANDROID_INSTAGRAM, configurable: true });
    try {
      const m = mundo();
      const copias: number[] = [];
      m.lp.mostrarFallo("F2a", {
        ...m.acciones,
        copiarEnlace: async () => {
          copias.push(1);
          return true;
        },
        abrirAfuera: async () => resultado,
      });
      principal()?.dispatchEvent(clic());
      await hasta(() => principal()?.textContent === "Copiar el enlace", 4000);
      expect(armazon()?.textContent).toContain("Si no se abrió");
      principal()?.dispatchEvent(clic());
      await hasta(() => (armazon()?.textContent ?? "").includes("Copiado"), 4000);
      expect(copias).toHaveLength(1);
    } finally {
      delete nav.userAgent;
      if (navigator.userAgent !== ua) Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
    }
  });

  describe("F2a: quien sí pasó al otro navegador y vuelve no ve que no se abrió", () => {
    async function conAviso(resultado: "no-salio" | "no-seguro", alVolver: () => void) {
      const nav = globalThis.navigator as unknown as Record<string, unknown>;
      const ua = navigator.userAgent;
      Object.defineProperty(nav, "userAgent", { value: ANDROID_INSTAGRAM, configurable: true });
      try {
        const m = mundo();
        m.lp.mostrarFallo("F2a", { ...m.acciones, abrirAfuera: async () => resultado });
        principal()?.dispatchEvent(clic());
        await hasta(() => principal()?.textContent === "Copiar el enlace", 4000);
        expect(armazon()?.textContent).toContain("Si no se abrió");
        alVolver();
      } finally {
        delete nav.userAgent;
        if (navigator.userAgent !== ua) Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
      }
    }

    it("si no se supo (no-seguro), al volver el foco la línea se retira y el botón vuelve a Abrir en el navegador", async () => {
      await conAviso("no-seguro", () => dom.window.dispatchEvent(new dom.window.Event("focus")));
      expect(armazon()?.textContent).not.toContain("Si no se abrió");
      expect(principal()?.textContent).toBe("Abrir en el navegador");
    });

    it("si no se abrió pero Chrome pasa al frente un poco después, perder el foco también la retira", async () => {
      await conAviso("no-salio", () => dom.window.dispatchEvent(new dom.window.Event("blur")));
      expect(armazon()?.textContent).not.toContain("Si no se abrió");
      expect(principal()?.textContent).toBe("Abrir en el navegador");
    });

    it("quien ya tocó Copiar el enlace no ve cambiar el botón al volver el foco", async () => {
      await conAviso("no-seguro", () => {
        principal()?.dispatchEvent(clic());
      });
      await hasta(() => (armazon()?.textContent ?? "").includes("No pudimos copiarlo"), 4000);
      dom.window.dispatchEvent(new dom.window.Event("focus"));
      expect(principal()?.textContent).toBe("Copiar el enlace");
    });
  });

  it("F2a: dos toques mientras espera salen una sola vez, y Abrir en el navegador lleva su icono", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const ua = navigator.userAgent;
    Object.defineProperty(nav, "userAgent", { value: ANDROID_INSTAGRAM, configurable: true });
    try {
      const m = mundo();
      let soltar: (r: "no-salio") => void = () => undefined;
      let salidas = 0;
      m.lp.mostrarFallo("F2a", {
        ...m.acciones,
        abrirAfuera: () => {
          salidas += 1;
          return new Promise((r) => (soltar = r));
        },
      });
      expect(principal()?.querySelector("svg.abrir-afuera-icono")?.getAttribute("aria-hidden")).toBe("true");
      expect(principal()?.textContent).toBe("Abrir en el navegador");
      principal()?.dispatchEvent(clic());
      principal()?.dispatchEvent(clic(10_500));
      expect(salidas).toBe(1);
      soltar("no-salio");
      await hasta(() => principal()?.textContent === "Copiar el enlace", 4000);
      // Copiar el enlace no lleva el icono de abrir afuera.
      expect(principal()?.querySelector("svg")).toBeNull();
    } finally {
      delete nav.userAgent;
      if (navigator.userAgent !== ua) Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
    }
  });

  it("F2a: si la página volvió a cargar después de intentar salir, empieza en Copiar el enlace y dice que no se abrió", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const ua = navigator.userAgent;
    Object.defineProperty(nav, "userAgent", { value: ANDROID_INSTAGRAM, configurable: true });
    const ventana = dom.window as unknown as { location: Location; sessionStorage: Storage };
    Object.defineProperty(globalThis, "location", { value: ventana.location, configurable: true, writable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: ventana.sessionStorage, configurable: true, writable: true });
    try {
      const { recuerdoDeLaPestana } = await import("../ui/abrir-afuera");
      recuerdoDeLaPestana().anotar("http://localhost:4173/");
      const m = mundo();
      let salidas = 0;
      m.lp.mostrarFallo("F2a", {
        ...m.acciones,
        abrirAfuera: async () => {
          salidas += 1;
          return "salio";
        },
      });
      expect(principal()?.textContent).toBe("Copiar el enlace");
      expect(armazon()?.textContent).toContain("Si no se abrió");
      expect(salidas).toBe(0);
    } finally {
      ventana.sessionStorage.clear();
      delete global.location;
      delete global.sessionStorage;
      delete nav.userAgent;
      if (navigator.userAgent !== ua) Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
    }
  });

  it("F2a: sin portapapeles (el navegador de una app), Copiar el enlace muestra el enlace para copiarlo a mano", async () => {
    const m = mundo();
    m.lp.mostrarFallo("F2a", m.acciones);
    expect(principal()?.textContent).toBe("Copiar el enlace");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("F2a");
    expect(armazon()?.textContent).toContain("http://localhost:4173/");
    expect(armazon()?.textContent).toContain("No pudimos copiarlo");
  });

  it("si el almacén no deja guardar la creación: primero borrar la llave que sobra, y después Sellar de otra forma (sin otra passkey)", async () => {
    const m = mundo({ noGuarda: (clave) => clave === "tinkazo.llave.testnet.creacion" });
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("huerfana");
    const creates = m.enElPedido.filter((p) => p.que === "create").length;
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("sin-almacen");
    expect(m.enElPedido.filter((p) => p.que === "create")).toHaveLength(creates);
  });
});

describe("la vuelta 2 de la revisión", () => {
  /** Hasta P3 y con P3 cerrado: la cuenta de este aparato sembrada y la revisión hecha. */
  async function listo(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    return m;
  }

  it("un sello retomado se busca y queda con SUS ganadores y SU premio, no con el formulario de ahora", async () => {
    const m = await listo({ guion: { sellar: ["sin-saber"], sello: ["corte-sello", "enviado"] } });
    const TRES = { ...LISTA, ganadores: 3, meta: "Tres mochilas" };
    const primero = m.lp.tocarSellar(TRES, () => undefined);
    const fin = await m.lp.seguirSello((await primero) as never, TRES, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    // La persona cambia el formulario a un ganador y otro premio, y toca de nuevo: la misma lista.
    const UNO = { ...LISTA, ganadores: 1, meta: "Una gorra" };
    const buscados: Array<{ numWinners: number; meta: string; count: number }> = [];
    const r = await m.lp.tocarSellar(UNO, () => undefined);
    const fin2 = await m.lp.seguirSello(r as never, UNO, async (i) => {
      buscados.push(i);
      return { estado: "entro", raffleId: "42", hash: HASH };
    });
    expect(buscados).toHaveLength(1);
    expect(buscados[0]).toMatchObject({ numWinners: 3, meta: "Tres mochilas", count: LISTA.cantidad });
    expect(fin2).toMatchObject({ tipo: "sellado", raffleId: 42n, retomado: { ganadores: 3, meta: "Tres mochilas" } });
  });

  it("una recarga en medio del desbloqueo no traba esta pestaña, y la otra sigue frenada mientras la marca viva", () =>
    // Sin candados: al recargar, el navegador suelta los de la página, y acá la página de antes sigue viva en la prueba.
    sinCandados(async () => {
    const m = await listo();
    m.colgar.get = true;
    expect(m.lp.tocarSellar(LISTA, () => undefined)).not.toBeNull();
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    // Otra pestaña ve la marca y no firma.
    const otra = m.otraPestana();
    otra.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => otra.estadoDelBoton() === "listo");
    expect(await otra.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "incierto" });
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets);
    otra.vigilar(() => null, () => undefined);
    // Esta misma pestaña se recarga: su marca no la frena (no salió nada, no hay sello guardado) y vuelve a pedir el desbloqueo.
    m.colgar.get = false;
    const misma = m.recargada();
    misma.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => misma.estadoDelBoton() === "listo");
    const r = misma.tocarSellar(LISTA, () => undefined);
    expect(r).not.toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets + 1);
    expect((await r)?.tipo).toBe("enviado");
    // Una sola firma salió: la del desbloqueo de antes de recargar nunca terminó.
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
    misma.vigilar(() => null, () => undefined);
  }));

  it("al irse de la página (pagehide) la pestaña suelta su marca: la otra ya no queda frenada", async () => {
    const m = await listo();
    m.colgar.get = true;
    expect(m.lp.tocarSellar(LISTA, () => undefined)).not.toBeNull();
    dom.window.dispatchEvent(new dom.window.Event("pagehide"));
    m.colgar.get = false;
    const otra = m.otraPestana();
    otra.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => otra.estadoDelBoton() === "listo");
    const gets = m.enElPedido.filter((p) => p.que === "get").length;
    const deLaOtra = otra.tocarSellar(LISTA, () => undefined);
    expect(deLaOtra).not.toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(gets + 1);
    expect((await deLaOtra)?.tipo).toBe("enviado");
    otra.vigilar(() => null, () => undefined);
  });

  it("dos pestañas que firmaron a la vez, sin candados: la que llega segunda a mandar ve el sello guardado de la otra y no manda", () =>
    sinCandados(async () => {
    const m = await listo();
    // La pestaña A toca y su desbloqueo queda abierto.
    m.colgar.get = true;
    const a = m.lp.tocarSellar(LISTA, () => undefined);
    expect(a).not.toBeNull();
    // Las dos escribieron su marca a la vez y la de A se perdió: B no la ve, firma, guarda su sello y lo manda.
    m.almacen.datos.delete("tinkazo.llave.testnet.firmando");
    m.colgar.get = false;
    const b = m.otraPestana();
    b.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => b.estadoDelBoton() === "listo");
    expect((await b.tocarSellar(LISTA, () => undefined))?.tipo).toBe("enviado");
    // Ahora A pone la huella: su firma no sale (la de B ya está guardada), y todavía no se sabe en qué queda.
    m.soltarColgados();
    expect(await a).toMatchObject({ tipo: "incierto" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
    b.vigilar(() => null, () => undefined);
  }));

  it("dos pestañas que firmaron a la vez, con candados: la que no tiene el candado de la lista no manda", async () => {
    const m = await listo();
    // A toca primero: tiene el candado, y su desbloqueo queda abierto. Su marca se pierde (las dos escribieron a la vez).
    m.colgar.get = true;
    const a = m.lp.tocarSellar(LISTA, () => undefined);
    expect(a).not.toBeNull();
    await calma();
    m.almacen.datos.delete("tinkazo.llave.testnet.firmando");
    m.colgar.get = false;
    const b = m.otraPestana();
    b.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => b.estadoDelBoton() === "listo");
    // B firma, pero el candado es de A: su firma no sale.
    expect(await b.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "incierto" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    // A pone la huella y manda: una sola.
    m.soltarColgados();
    expect((await a)?.tipo).toBe("enviado");
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
    b.vigilar(() => null, () => undefined);
  });

  it("sin almacén al sellar es la pantalla de este navegador, no la de comprobar el aparato; y las que cierran tienen una sola salida", () => {
    const m = mundo();
    m.lp.mostrarFallo("ajeno", m.acciones);
    expect(principal()?.textContent).toBe("Volver a la lista");
    expect(armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.hidden).toBe(true);
    m.lp.mostrarFallo("F6", m.acciones);
    expect(armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.hidden).toBe(false);
  });

  it("F2a: el enlace a la vista se parte donde haga falta", async () => {
    const m = mundo();
    m.lp.mostrarFallo("F2a", m.acciones);
    principal()?.dispatchEvent(clic());
    await calma();
    expect(armazon()?.querySelector<HTMLElement>(".cl-estado")?.style.overflowWrap).toBe("anywhere");
  });
});

describe("la vuelta 3 de la revisión", () => {
  async function listo(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    return m;
  }

  it("con el RPC colgado, Revisando tiene tope: el botón vuelve y el toque muestra F3 con su salida", async () => {
    const m = await listo({ tiempos: { releerMs: 20, revisarOtraVezMs: 20, topeDeRevisandoMs: 60 } });
    m.lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => m.lp.estadoDelBoton() === "listo");
    // La red se cuelga y la lectura envejece: Revisando… un rato, nunca para siempre.
    m.rpcCaida.colgada = true;
    m.reloj.t += 61_000;
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    await hasta(() => {
      m.reloj.t += 20;
      return m.lp.estadoDelBoton() === "listo";
    });
    const r = await m.lp.tocarSellar(LISTA, () => undefined);
    const fin = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F3" });
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
    m.lp.vigilar(() => null, () => undefined);
  });

  it("lo que va después del desbloqueo en el mismo toque (la pantalla completa) se llama recién con el desbloqueo ya pedido", async () => {
    const m = await listo();
    const gets: number[] = [];
    const r = m.lp.tocarSellar(LISTA, () => undefined, undefined, () => gets.push(m.enElPedido.filter((p) => p.que === "get").length));
    // Sincrónico, en el mismo turno del toque, y con el pedido del desbloqueo ya hecho.
    expect(gets).toEqual([1]);
    const fin = await m.lp.seguirSello((await r) as never, LISTA, async () => ({ estado: "entro", raffleId: "42", hash: HASH }));
    expect(fin).toMatchObject({ tipo: "sellado" });
  });

  it("un toque que solo pregunta por un sello guardado no pide desbloqueo, y tampoco llama a lo de después", async () => {
    const m = await listo({ guion: { sellar: ["sin-saber"], sello: ["corte-sello"] } });
    const primero = m.lp.tocarSellar(LISTA, () => undefined);
    await m.lp.seguirSello((await primero) as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    const llamadas: string[] = [];
    const pregunta = m.lp.tocarSellar(LISTA, () => undefined, () => llamadas.push("pregunta"), () => llamadas.push("desbloqueo"));
    expect(llamadas).toEqual(["pregunta"]);
    await pregunta;
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(1);
  });

  it("un sello retomado trae el premio como lo escribió la persona y la hora en que se selló", async () => {
    const m = await listo({ guion: { sellar: ["sin-saber"], sello: ["corte-sello", "enviado"] } });
    // El premio vacío se sella con el nombre de siempre, pero lo que se anota es el campo vacío.
    const VACIO = { ...LISTA, meta: "Sorteo de comunidad", premio: "" };
    const desde = m.reloj.t;
    const primero = m.lp.tocarSellar(VACIO, () => undefined);
    await m.lp.seguirSello((await primero) as never, VACIO, async () => ({ estado: "no-se-sabe", error: null }));
    m.reloj.t += 5_000;
    const r = await m.lp.tocarSellar({ ...LISTA, premio: "Otra cosa" }, () => undefined);
    const fin = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "entro", raffleId: "42", hash: HASH }));
    expect(fin).toMatchObject({ tipo: "sellado", retomado: { premio: "", meta: "Sorteo de comunidad", desde } });
  });

  it("si la página se fue en medio del desbloqueo y volvió, esa firma no sale y no es incierto: no se selló", async () => {
    const m = await listo();
    m.colgar.get = true;
    const a = m.lp.tocarSellar(LISTA, () => undefined);
    expect(a).not.toBeNull();
    dom.window.dispatchEvent(new dom.window.Event("pagehide"));
    m.soltarColgados();
    const r = await a;
    expect(r).toMatchObject({ tipo: "no-se-desbloqueo" });
    const fin = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F1" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
  });

  /** Desde una F7: Google otra vez (entrar, o el token de crear) y Preparar, hasta el próximo pedido de crear. */
  async function hastaElProximoCrear(m: ReturnType<typeof mundo>): Promise<string[]> {
    const cuantos = (): number => m.pedidos.filter((p) => p.ruta === "crear").length;
    const antes = cuantos();
    const vistas: string[] = [];
    for (let i = 0; i < 6 && cuantos() === antes; i++) {
      if (pantalla() === "F7") m.entregar();
      else if (pantalla() === "P0") principal()?.dispatchEvent(clic());
      else break;
      await calma(200);
      vistas.push(pantalla() ?? "");
    }
    return vistas;
  }

  it("la firma del token rechazada dos veces seguidas al preparar no da vueltas: a la segunda, la llave no anda ahora", async () => {
    const m = mundo({ guion: { crear: ["token-firma", "token-firma"] } });
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    // La primera: Google otra vez (puede ser una llave de Google rotada).
    expect(pantalla()).toBe("F7");
    // Entrar y el token nuevo no cortan la cuenta: la segunda firma rechazada seguida es apagada, con Sellar como siempre.
    const vistas = await hastaElProximoCrear(m);
    expect(pantalla(), vistas.join(" ")).toBe("apagada");
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(2);
    expect(m.enElPedido.filter((p) => p.que === "create")).toHaveLength(1);
  });

  it("con otro rechazo del token en el medio, la firma no cuenta como seguida", async () => {
    const m = mundo({ guion: { crear: ["token-firma", "token-viejo", "token-firma"] } });
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("F7");
    // El viejo: Google otra vez. Y la firma de después es la primera de otra cuenta: Google otra vez, no apagada.
    const antes = await hastaElProximoCrear(m);
    expect(pantalla(), antes.join(" ")).toBe("F7");
    const despues = await hastaElProximoCrear(m);
    expect(pantalla(), despues.join(" ")).toBe("F7");
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(3);
  });

  it("Copiar el enlace con un portapapeles que nunca contesta: al tope, el enlace a la vista", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    Object.defineProperty(nav, "clipboard", { value: { writeText: () => new Promise(() => undefined) }, configurable: true });
    try {
      const m = mundo();
      m.lp.mostrarFallo("F2a", m.acciones);
      principal()?.dispatchEvent(clic());
      await hasta(() => (armazon()?.textContent ?? "").includes("No pudimos copiarlo"), 4000);
      expect(armazon()?.textContent).toContain("http://localhost:4173/");
    } finally {
      delete nav.clipboard;
    }
  });
});

describe("la vuelta 4 de la revisión", () => {
  async function listo(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    return m;
  }

  /** Un toque cuyo sello pudo salir y del que el servicio no dice en qué quedó: la ruta 8 dice que no sabe y la 9 no contesta. */
  async function sinRespuesta(o: OpcionesDelMundo = {}) {
    const m = await listo({ guion: { sellar: ["sin-saber"], sello: ["corte-sello"] }, ...o });
    const r = m.lp.tocarSellar(LISTA, () => undefined);
    if (!r) throw new Error("sin toque");
    const resuelto = await r;
    expect(resuelto).toMatchObject({ tipo: "incierto" });
    return { m, resuelto, cuenta: m.lp.cuentaDeEsteAparato()?.cuenta ?? "" };
  }

  it("si la ruta 9 no contesta, lo dice la red: no entró y ya no puede entrar, el sello guardado se olvida y recién ahí se ofrece otra forma", async () => {
    const { m, resuelto, cuenta } = await sinRespuesta();
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).not.toBeNull();
    const buscados: Array<Record<string, unknown>> = [];
    const fin = await m.lp.seguirSello(resuelto, LISTA, async (i) => (buscados.push(i), { estado: "no-entro" }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F3-no-entro" });
    // Se buscó el sello de ese toque: su cuenta, su lista, su cantidad y su ronda.
    expect(buscados).toHaveLength(1);
    expect(buscados[0]).toMatchObject({ organizer: cuenta, listHash: LISTA.huellaHex, count: LISTA.cantidad, numWinners: LISTA.ganadores });
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
    // La pantalla: la lista no se selló, Sellar de otra forma es la principal y Probar de nuevo queda de texto.
    m.lp.mostrarFallo("F3-no-entro", m.acciones);
    expect(pantalla()).toBe("F3-no-entro");
    expect(armazon()?.dataset.sello).toBe("no-sellada");
    expect(principal()?.textContent).toBe("Sellar de otra forma");
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.textContent).toBe("Probar de nuevo");
    principal()?.dispatchEvent(clic());
    expect(m.otras).toHaveLength(1);
    // Una sola firma salió.
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
  });

  it("si la ruta 9 no contesta y la red dice que entró, queda sellada con ese número, sin firmar otro", async () => {
    const { m, resuelto, cuenta } = await sinRespuesta();
    const fin = await m.lp.seguirSello(resuelto, LISTA, async () => ({ estado: "entro", raffleId: "77", hash: HASH }));
    expect(fin).toMatchObject({ tipo: "sellado", raffleId: 77n, hash: HASH });
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
  });

  it("si la red tampoco puede decirlo: F3-incierto con cuánto falta para poder saberlo, sin otra forma, y el sello sigue guardado", async () => {
    const { m, resuelto, cuenta } = await sinRespuesta();
    const fin = await m.lp.seguirSello(resuelto, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F3-incierto" });
    const hasta = (fin as { hasta?: number }).hasta;
    expect(typeof hasta).toBe("number");
    // Hasta que la ronda de ese sello ya no lo acepta (la red todavía puede tomarlo): falta un rato, nunca nada.
    expect((hasta as number) - m.reloj.t).toBeGreaterThan(0);
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).not.toBeNull();
    m.lp.mostrarFallo("F3-incierto", m.acciones, { hasta: hasta as number });
    expect(armazon()?.dataset.sello).toBe("no-se-sabe");
    expect(armazon()?.textContent).toMatch(/vamos a poder saberlo/);
    expect(principal()?.textContent).toBe("Probar de nuevo");
    const aLaVista = [...(armazon()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.hidden).map((b) => b.textContent);
    expect(aLaVista).not.toContain("Sellar de otra forma");
  });

  it("lo que no salió de la página (otra pestaña llegó primero) no se busca en la red: sigue sin saberse", () =>
    sinCandados(async () => {
      const m = await listo();
      m.colgar.get = true;
      const a = m.lp.tocarSellar(LISTA, () => undefined);
      m.almacen.datos.delete("tinkazo.llave.testnet.firmando");
      m.colgar.get = false;
      const b = m.otraPestana();
      b.vigilar(() => DATOS_LLAVE, () => undefined);
      await hasta(() => b.estadoDelBoton() === "listo");
      expect((await b.tocarSellar(LISTA, () => undefined))?.tipo).toBe("enviado");
      m.soltarColgados();
      const deA = await a;
      expect(deA).toMatchObject({ tipo: "incierto" });
      let buscadas = 0;
      const fin = await m.lp.seguirSello(deA as never, LISTA, async () => (buscadas++, { estado: "no-entro" }));
      expect(fin).toEqual({ tipo: "fallo", fallo: "F3-incierto" });
      expect(buscadas).toBe(0);
      b.vigilar(() => null, () => undefined);
    }));

  it("con dos sellos guardados de la misma lista, que la red diga que uno no entró no la libera: el otro todavía se pregunta", async () => {
    const m = await listo({ guion: { sello: ["corte-sello"] } });
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    const base = { cuenta, huella: LISTA.huellaHex, cantidad: LISTA.cantidad, ganadores: 1, meta: "Una mochila", ronda: 100, vence: 1_000, func: "AAAA", auth: "BBBB" };
    guardarPendiente("testnet", { ...base, nonce: "11", desde: m.reloj.t - 2_000 }, m.reloj.t, m.almacen);
    guardarPendiente("testnet", { ...base, nonce: "12", desde: m.reloj.t - 1_000 }, m.reloj.t, m.almacen);
    const r = m.lp.tocarSellar(LISTA, () => undefined);
    if (!r) throw new Error("sin toque");
    const fin = await m.lp.seguirSello(await r, LISTA, async () => ({ estado: "no-entro" }));
    expect(fin).toEqual({ tipo: "fallo", fallo: "F3-incierto" });
    expect(pendienteDeLaLista("testnet", LISTA.huellaHex, m.reloj.t, m.almacen)?.nonce).toBe("12");
  });

  it("al volver a la pestaña con la lectura vieja, el botón sigue encendido unos segundos mientras se renueva; si no llega, Revisando", async () => {
    const m = await listo({ tiempos: { releerMs: 600_000, revisarOtraVezMs: 600_000, graciaAlVolverMs: 300 } });
    m.lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => m.lp.estadoDelBoton() === "listo");
    const doc = dom.window.document;
    let visible: "visible" | "hidden" = "hidden";
    Object.defineProperty(doc, "visibilityState", { configurable: true, get: () => visible });
    try {
      // La pestaña quedó oculta un buen rato (con la pestaña oculta no se relee) y al volver la red tarda en contestar.
      m.rpcCaida.colgada = true;
      m.reloj.t += 120_000;
      visible = "visible";
      doc.dispatchEvent(new dom.window.Event("visibilitychange"));
      expect(m.lp.estadoDelBoton()).toBe("listo");
      // Su toque, con la lectura vieja, no firma: vuelve a revisar (el botón dice Revisando).
      expect(m.lp.tocarSellar(LISTA, () => undefined)).toBeNull();
      expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
      // Pasada la gracia sin la lectura nueva: Revisando, como siempre (con su tope).
      m.reloj.t += 400;
      expect(m.lp.estadoDelBoton()).toBe("revisando");
    } finally {
      Reflect.deleteProperty(doc, "visibilityState");
      m.lp.vigilar(() => null, () => undefined);
    }
  });

  it("la línea de la página con la lista sin resolver dice cuánto falta en F3-incierto, y lo de siempre en ajeno", () => {
    const m = mundo();
    const titulo = "Todavía no sabemos si se selló.";
    expect(m.lp.lineaSinResolver("F3-incierto", m.reloj.t + 40_000)).toBe(`${titulo} En unos segundos vamos a poder saberlo. Probá de nuevo entonces. No vamos a sellar dos veces.`);
    expect(m.lp.lineaSinResolver("F3-incierto", m.reloj.t + 95_000)).toBe(`${titulo} En un minuto vamos a poder saberlo. Probá de nuevo entonces. No vamos a sellar dos veces.`);
    expect(m.lp.lineaSinResolver("F3-incierto", m.reloj.t + 300_000)).toBe(`${titulo} En 5 minutos vamos a poder saberlo. Probá de nuevo entonces. No vamos a sellar dos veces.`);
    for (const hasta of [m.reloj.t - 1, undefined]) expect(m.lp.lineaSinResolver("F3-incierto", hasta)).toBe(`${titulo} Esperá un momento y probá de nuevo. No vamos a sellar dos veces.`);
    expect(m.lp.lineaSinResolver("ajeno")).toBe("La lista pudo quedar sellada. Si se selló, aparece en Mis sorteos cuando vuelvas a abrir la página. Si no, te devolvemos tu sorteo oficial. Si tarda más de un día, escribinos a hola@tinkazo.app.");
  });
});

describe("en una compu compartida, cada persona sella solo con la cuenta que preparó ella", () => {
  /** La lista de la página de Ana lista para sellar con su cuenta de este aparato. */
  async function conLaCuentaDeAna(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
    expect(m.lp.estadoDelBoton()).toBe("listo");
    return m;
  }

  it("Beto entra con su Google: no hay cuenta suya acá, se le ofrece preparar la suya o sella como hoy, y nunca se pide la huella de Ana", async () => {
    const m = await conLaCuentaDeAna();
    m.adentro.quien = BETO;
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(m.lp.camino(DATOS_LLAVE)).toBe("pedir-aparato");
    expect(m.lp.camino({ ...DATOS_LLAVE, yaSello: true })).toBe("proveedor");
    expect(m.lp.tocarSellar(LISTA, () => undefined)).toBeNull();
    expect(m.enElPedido.filter((p) => p.que === "get")).toHaveLength(0);
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    // Y el panel de su cuenta no muestra los aparatos de ella.
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    m.lp.panel(lugar, m.acciones);
    expect(lugar.children).toHaveLength(0);
    // Vuelve Ana: su cuenta sigue acá, con su revisión de nuevo.
    m.adentro.quien = ANA;
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
  });

  it("no guarda a la vista de quién es: ni la dirección, ni el correo, ni el identificador de Google", async () => {
    const m = await conLaCuentaDeAna();
    const todo = [...m.almacen.datos.values(), ...m.pestana.datos.values()].join(" ");
    for (const suyo of [ANA.direccion, ANA.correo, ANA.sub]) expect(todo).not.toContain(suyo);
    const [cuenta] = JSON.parse(m.almacen.datos.get("tinkazo.llave.testnet.cuentas") ?? "[]") as Array<{ dueno?: string }>;
    expect(cuenta?.dueno).toMatch(/^[0-9a-f]{32}\.[0-9a-f]{64}$/);
  });

  it("una cuenta de antes, sin decir de quién es, no la usa nadie: se ofrece preparar el aparato", async () => {
    const m = await conLaCuentaDeAna();
    const clave = "tinkazo.llave.testnet.cuentas";
    const sinMarca = (JSON.parse(m.almacen.datos.get(clave) ?? "[]") as Array<Record<string, unknown>>).map(({ dueno: _d, ...c }) => c);
    m.almacen.datos.set(clave, JSON.stringify(sinMarca));
    for (const quien of [ANA, BETO]) {
      m.adentro.quien = quien;
      expect(m.lp.cuentaDeEsteAparato()).toBeNull();
      expect(m.lp.camino(DATOS_LLAVE)).toBe("pedir-aparato");
    }
  });

  it("las dos con su cuenta en el mismo aparato: cada una ve la suya, y preparar la de Beto no choca con la llave de Ana", async () => {
    const m = mundo({ semilla: "beto" });
    // La cuenta de Ana ya estaba en este aparato, de otro día.
    const deAna = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const nacida = cuentaNacida(fila, deAna.llave, deAna.credencial);
    sembrarCuenta("testnet", { credentialId: aBase64url(deAna.credencial), publicKey: aBase64url(deAna.llave), cuenta: nacida.cuenta, rpId: RP.rpId, etiqueta: "compu", nacimiento: { hash: nacida.hash, ledger: nacida.ledger, confianza: "plena" }, sembrada: T0, dueno: marcaPara(ANA.direccion) as string }, m.almacen);
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).toBe(nacida.cuenta);
    m.adentro.quien = BETO;
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar(BETO.sub, BETO.correo);
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("P3");
    // La llave de Ana no va entre las que el aparato no puede volver a registrar: con ella ahí, diría que ya tiene una y no dejaría.
    const registro = m.autenticador.pedidos.find((p) => p.que === "create")?.opciones as CredentialCreationOptions;
    expect(registro.publicKey?.excludeCredentials).toEqual([]);
    const deBeto = m.lp.cuentaDeEsteAparato()?.cuenta;
    expect(deBeto).toBeDefined();
    expect(deBeto).not.toBe(nacida.cuenta);
    m.adentro.quien = ANA;
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).toBe(nacida.cuenta);
  });

  it("si cambia la sesión con la huella a medias, esa firma no sale", async () => {
    const m = await conLaCuentaDeAna();
    m.colgar.get = true;
    const toque = m.lp.tocarSellar(LISTA, () => undefined);
    expect(toque).not.toBeNull();
    m.adentro.quien = BETO;
    m.soltarColgados();
    const r = await toque;
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    const fin = await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    expect(fin).toMatchObject({ tipo: "fallo", fallo: "F1" });
  });

  it("un sello de Ana que quedó sin saberse no lo sigue Beto: ni se pregunta, ni se reenvía, ni queda a su nombre", async () => {
    const m = await conLaCuentaDeAna({ guion: { sellar: ["sin-saber"], sello: ["corte-sello"] } });
    const r = await m.lp.tocarSellar(LISTA, () => undefined);
    await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    const antes = m.pedidos.length;
    m.adentro.quien = BETO;
    let preguntas = 0;
    expect(m.lp.tocarSellar(LISTA, () => undefined, () => void preguntas++)).toBeNull();
    await calma();
    expect(preguntas).toBe(0);
    expect(m.pedidos).toHaveLength(antes);
    // A Ana sí se le pregunta.
    m.adentro.quien = ANA;
    const otro = await m.lp.tocarSellar(LISTA, () => undefined, () => void preguntas++);
    expect(preguntas).toBe(1);
    expect(otro).toMatchObject({ tipo: "sellado" });
  });

  it("en la confirmación elige la cuenta de Google de otra persona: no se usa ni se manda, y el botón vuelve para elegir la suya", async () => {
    const m = mundo();
    m.adentro.quien = BETO;
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar(ANA.sub, ANA.correo);
    await calma();
    expect(pantalla()).toBe("P0a");
    expect(armazon()?.querySelector(".cl-error-texto")?.textContent).toBe("Esa no es la cuenta con la que entraste. Elegí la misma.");
    expect(armazon()?.querySelector(".boton-de-google")).not.toBeNull();
    // Con la suya (aunque el correo venga con otras mayúsculas), sigue.
    m.entregar(BETO.sub, "Beto@Example.org");
    await calma();
    expect(pantalla()).toBe("P0");
  });

  it("si la sesión todavía no dice su correo, no se supone que es la misma: se prueba de nuevo en un momento", async () => {
    const m = mundo();
    m.adentro.quien = { ...ANA, correo: null };
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    expect(pantalla()).toBe("P0a");
    expect(armazon()?.querySelector(".cl-error-texto")?.textContent).toBe("Ahora no pudimos confirmar que sos vos. Probá de nuevo en un momento.");
    m.adentro.quien = ANA;
    m.entregar();
    await calma();
    expect(pantalla()).toBe("P0");
  });

  it("quien cambia el correo de su cuenta de Google sigue sellando con la cuenta de su aparato", async () => {
    const m = await conLaCuentaDeAna();
    m.adentro.quien = { ...ANA, correo: "ana.nueva@example.org" };
    expect(m.lp.camino(DATOS_LLAVE)).toBe("llave");
    expect((await m.lp.tocarSellar(LISTA, () => undefined))?.tipo).toBe("enviado");
  });

  it("la sesión del servicio que dejó Ana en la pestaña no le sirve a Beto", async () => {
    const m = await conLaCuentaDeAna();
    expect(await m.lp.refrescarMisCuentas()).toBe(true);
    const antes = m.pedidos.filter((p) => p.ruta === "estado").length;
    m.adentro.quien = BETO;
    expect(await m.lp.refrescarMisCuentas()).toBe(false);
    expect(m.pedidos.filter((p) => p.ruta === "estado")).toHaveLength(antes);
    expect(misCuentas("testnet", BETO.direccion, m.almacen).cuentas).toEqual([]);
  });
});

describe("las cuentas de los otros aparatos, para Mis sorteos", () => {
  it("buscar pide confirmar con Google, pregunta el estado y deja anotadas las cuentas de la persona, también la marcada perdida", async () => {
    const m = mundo();
    const otro = cuentaNacida(fila, m.autenticador.llave, m.autenticador.credencial);
    const base = { publicKey: aBase64url(m.autenticador.llave), rpId: RP.rpId, etiqueta: "celular" as const, creada: T0, nacimiento: { hash: otro.hash, hashInterno: otro.hashInterno, ledger: otro.ledger, sobre: otro.sobre } };
    m.llaves.set("a", { ...base, credentialId: aBase64url(m.autenticador.credencial), cuenta: otro.cuenta, estado: "perdida" });
    let supo = 0;
    m.lp.buscarMisCuentas(m.acciones, () => void supo++);
    await calma();
    expect(pantalla()).toBe("buscar");
    expect(armazon()?.dataset.principal).toBe("google");
    m.entregar();
    await calma();
    expect(supo).toBe(1);
    expect(armazon()).toBeNull();
    // Saberlas no es haber buscado sus sorteos: eso lo anota Mis sorteos cuando los trae.
    expect(misCuentas("testnet", ANA.direccion, m.almacen)).toEqual({ cuentas: [otro.cuenta], confirmadas: null });
    expect(m.enElPedido).toHaveLength(0);
  });

  it("si el servicio no contesta, lo dice y deja probar de nuevo, sin otra confirmación", async () => {
    const m = mundo({ guion: { estado: ["corte", "corte", "corte"] } });
    let supo = 0;
    m.lp.buscarMisCuentas(m.acciones, () => void supo++);
    await calma();
    m.entregar();
    await calma();
    expect(pantalla()).toBe("buscar-sin-conexion");
    m.guion.estado = [];
    principal()?.dispatchEvent(clic());
    await calma();
    expect(supo).toBe(1);
  });
});

describe("la sesión para el cupón y la compra con la llave (#552)", () => {
  it("sin la sesión de la pestaña pide confirmar con Google y da la nueva; con ella, la da sin pantalla", async () => {
    const m = mundo();
    const pedida = m.lp.sesionConGoogle(m.acciones);
    await calma();
    expect(pantalla()).toBe("buscar");
    expect(armazon()?.dataset.principal).toBe("google");
    m.entregar();
    await calma();
    const sesion = await pedida;
    expect(sesion).toMatch(/^tk1\./);
    expect(armazon()).toBeNull();
    await expect(m.lp.sesionConGoogle(m.acciones)).resolves.toBe(sesion);
    expect(armazon()).toBeNull();
  });

  it("si la pestaña no deja guardar la sesión, da igual la que acaba de entregar el portero", async () => {
    const m = mundo({ pestanaNoGuarda: () => true });
    const pedida = m.lp.sesionConGoogle(m.acciones);
    await calma();
    expect(pantalla()).toBe("buscar");
    m.entregar();
    await calma();
    await expect(pedida).resolves.toMatch(/^tk1\./);
    expect(armazon()).toBeNull();
    expect(m.pestana.datos.size).toBe(0);
  });

  it("si vuelve sin confirmar, no hay sesión y no se pide nada al portero", async () => {
    const m = mundo();
    const pedida = m.lp.sesionConGoogle(m.acciones);
    await calma();
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    await expect(pedida).resolves.toBeNull();
    expect(armazon()).toBeNull();
    expect(m.pedidos.filter((p) => p.ruta !== "desafio")).toEqual([]);
  });
});

describe("los sorteos gratis, los primeros y los de cada mes", () => {
  afterEach(() => vi.unstubAllEnvs());
  const conElMes = (): void => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
  };
  const regalos = (m: Mundo): number => m.pedidos.filter((p) => p.ruta === "regalo").length;
  const estado = (): string | null | undefined => armazon()?.querySelector(".cl-estado")?.textContent;

  /** Con el aparato preparado y P3 cerrado, sella sin sorteos: el portero dice que los gratis están para pedir. */
  async function sinSorteos(o: OpcionesDelMundo = {}) {
    const m = mundo({ quedan: 1, ...o, guion: { sellar: ["sin-sorteos-con-regalo"], ...(o.guion ?? {}) } });
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    m.libro.quedan = 0;
    m.libro.regalo = "disponible";
    m.libro.renovacion = true;
    const toque = await m.lp.tocarSellar(LISTA, () => undefined);
    const fin = await m.lp.seguirSello(toque as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }));
    return { m, fin };
  }

  it("al quedarse sin sorteos, un botón los pide y después ofrece Sellar la lista, que sella en ese toque", async () => {
    conElMes();
    const { m, fin } = await sinSorteos();
    expect(fin).toEqual({ tipo: "fallo", fallo: "F8", regalo: true });
    let sellos = 0;
    m.sellados.push(() => void sellos++);
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    expect(pantalla()).toBe("F8");
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("La lista no se selló.");
    expect(principal()?.textContent).toBe("Recibir mis sorteos gratis");
    // El cupón de siempre queda como acción de texto.
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.textContent).toBe("Usar un cupón");
    principal()?.dispatchEvent(clic());
    // Mientras se piden, otro toque no hace nada.
    expect(principal()?.disabled).toBe(true);
    principal()?.dispatchEvent(clic());
    await calma();
    expect(regalos(m)).toBe(1);
    expect(pantalla()).toBe("recibido");
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Listo, ya podés sellar");
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 3 sorteos oficiales.");
    principal()?.dispatchEvent(clic());
    expect(sellos).toBe(1);
    expect(armazon()).toBeNull();
  });

  it("sin el gratis por mes en el sitio, aunque el servicio lo diga, la pantalla es la del cupón", async () => {
    const { fin } = await sinSorteos();
    expect(fin).toEqual({ tipo: "fallo", fallo: "F8" });
  });

  it("otro día, sin la sesión en la pestaña: primero Google, y al entrar se piden solos", async () => {
    conElMes();
    const { m } = await sinSorteos();
    m.pestana.datos.clear();
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("P0a");
    expect(regalos(m)).toBe(0);
    m.entregar();
    await calma();
    expect(regalos(m)).toBe(1);
    expect(pantalla()).toBe("recibido");
  });

  it("si el servicio ya no acepta la sesión, pide Google una vez y sigue", async () => {
    conElMes();
    const { m } = await sinSorteos({ guion: { regalo: ["sesion"] } });
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("P0a");
    m.entregar();
    await calma();
    expect(pantalla()).toBe("recibido");
    expect(regalos(m)).toBe(2);
  });

  it("sin conexión deja probar de nuevo; si ya no hay o ya los recibió, lo dice y queda el cupón", async () => {
    conElMes();
    const { m } = await sinSorteos({ guion: { regalo: ["corte", "freno"] } });
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(estado()).toBe("No pudimos darte tus sorteos gratis. Probá de nuevo.");
    expect(principal()?.textContent).toBe("Recibir mis sorteos gratis");
    const secundario = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(secundario?.hidden).toBe(false);
    expect(secundario?.textContent).toBe("Usar un cupón");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(estado()).toBe("Ahora no hay sorteos gratis para dar.");
    expect(principal()?.textContent).toBe("Usar un cupón");
    principal()?.dispatchEvent(clic());
    expect(m.otras.at(-1)).toEqual({ cupon: true });
    m.guion.regalo = ["ya"];
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(estado()).toBe("Los sorteos gratis de este mes ya los recibiste.");
    expect(principal()?.textContent).toBe("Usar un cupón");
  });

  it("si los recibió con otra cuenta lo dice así, no como un ahora no hay; y sin el gratis por mes, ya recibidos no habla del mes", async () => {
    conElMes();
    const { m } = await sinSorteos({ guion: { regalo: ["otro-camino"] } });
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    // Con el gratis por mes, dice además desde dónde se piden los de cada mes.
    expect(estado()).toBe("Tus sorteos gratis llegan por tu otra cuenta. Los de cada mes se piden desde esa cuenta.");
    expect(principal()?.textContent).toBe("Usar un cupón");
    vi.unstubAllEnvs();
    m.guion.regalo = ["otro-camino"];
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(estado()).toBe("Tus sorteos gratis ya los recibiste con otra cuenta.");
    m.guion.regalo = ["ya"];
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(estado()).toBe("Tus sorteos gratis ya los recibiste.");
  });

  /** Prepara el aparato hasta que se ve lo que sigue a P3: la persona no toca nada después de preparar. */
  async function prepararAparato(m: Mundo): Promise<void> {
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
  }

  it("al terminar de preparar un aparato, los del mes no se piden solos: con sorteos sigue a sellar, y sin ninguno los ofrece con su botón", async () => {
    conElMes();
    const con = mundo({ quedan: 2, regalo: "disponible", renovacion: true });
    await prepararAparato(con);
    expect(pantalla()).toBe("P3");
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 2 sorteos oficiales.");
    expect(regalos(con)).toBe(0);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    const sin = mundo({ semilla: "sin", quedan: 0, regalo: "disponible", renovacion: true });
    await prepararAparato(sin);
    expect(pantalla()).toBe("F8");
    expect(regalos(sin)).toBe(0);
    expect(principal()?.textContent).toBe("Recibir mis sorteos gratis");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(regalos(sin)).toBe(1);
    expect(pantalla()).toBe("recibido");
  });

  it("al terminar de preparar un aparato, los primeros llegan solos; si la conexión falla, se vuelven a ofrecer", async () => {
    conElMes();
    const m = mundo({ quedan: 0, regalo: "disponible" });
    await hastaP3(m);
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tenés 3 sorteos oficiales.");
    expect(regalos(m)).toBe(1);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    const otro = mundo({ semilla: "otra", quedan: 0, regalo: "disponible", guion: { regalo: ["corte"] } });
    otro.lp.abrirAparato(otro.acciones);
    await calma();
    otro.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("F8");
    expect(principal()?.textContent).toBe("Recibir mis sorteos gratis");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("recibido");
  });

  it("recibirRegalo contesta lo mismo que el de la cuenta de Google, para cualquier pantalla que lo llame", async () => {
    const { m } = await sinSorteos({ guion: { regalo: ["ya", "freno", "corte"] } });
    expect(await m.lp.recibirRegalo()).toBe("ya");
    expect(await m.lp.recibirRegalo()).toBe("lleno");
    expect(await m.lp.recibirRegalo()).toBe("error");
    expect(await m.lp.recibirRegalo()).toBe("dado");
  });

  describe("en el panel de la cuenta", () => {
    async function conPanel(o: OpcionesDelMundo, antesDelPanel: (m: Mundo) => void = () => undefined) {
      conElMes();
      const m = mundo({ quedan: 1, ...o });
      await hastaP3(m);
      armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
      antesDelPanel(m);
      const lugar = dom.window.document.createElement("div");
      dom.window.document.getElementById("pagina")?.append(lugar);
      m.lp.panel(lugar, m.acciones);
      await calma();
      const ver = <T extends HTMLElement>(sel: string): T | null => {
        const x = lugar.querySelector<T>(sel);
        return x && !x.hidden ? x : null;
      };
      return { m, lugar, ver };
    }
    const delMes = (m: Mundo): void => {
      m.libro.regalo = "disponible";
      m.libro.renovacion = true;
    };

    it("con los del mes para pedir, un toque los suma y el botón se va", async () => {
      const { m, lugar, ver } = await conPanel({}, delMes);
      expect(ver(".ll-panel-sorteos")?.textContent).toBe("Tenés 1 sorteo oficial para sellar así.");
      expect(ver(".ll-ver-sorteos")).toBeNull();
      ver<HTMLButtonElement>(".ll-recibir")?.dispatchEvent(clic());
      await calma();
      expect(regalos(m)).toBe(1);
      expect(ver(".ll-panel-sorteos")?.textContent).toBe("Tenés 4 sorteos oficiales para sellar así.");
      expect(ver(".ll-recibir")).toBeNull();
      // Vacío y sin esconder: el lector oye su primer mensaje cuando llega.
      expect(ver(".ll-panel-aviso")?.textContent).toBe("");
      lugar.remove();
    });

    it("si no hay para pedir, ni el botón; y si falla, lo dice y queda para probar de nuevo", async () => {
      const sin = await conPanel({});
      expect(sin.ver(".ll-recibir")).toBeNull();
      sin.lugar.remove();
      const { ver, lugar } = await conPanel({ semilla: "dos", guion: { regalo: ["corte"] } }, delMes);
      ver<HTMLButtonElement>(".ll-recibir")?.dispatchEvent(clic());
      await calma();
      expect(ver(".ll-panel-aviso")?.textContent).toBe("No pudimos darte tus sorteos gratis. Probá de nuevo.");
      // Es nuestro: lleva su código junto al aviso.
      await vi.waitFor(() => expect(ver(".ll-panel-aviso")?.getAttribute("data-codigo-de-error")).toBe("Código LLAVE 08"));
      expect(ver<HTMLButtonElement>(".ll-recibir")?.disabled).toBe(false);
      lugar.remove();
    });

    it("otro día, sin la sesión en la pestaña: Ver mis sorteos oficiales pide Google y muestra los del mes para pedir", async () => {
      const { m, ver, lugar } = await conPanel({}, (x) => {
        delMes(x);
        x.pestana.datos.clear();
      });
      expect(ver(".ll-recibir")).toBeNull();
      ver<HTMLButtonElement>(".ll-ver-sorteos")?.dispatchEvent(clic());
      await calma();
      expect(armazon()?.dataset.principal).toBe("google");
      m.entregar();
      await calma();
      expect(armazon()).toBeNull();
      expect(ver(".ll-ver-sorteos")).toBeNull();
      expect(ver(".ll-panel-sorteos")?.textContent).toBe("Tenés 1 sorteo oficial para sellar así.");
      expect(ver(".ll-recibir")?.textContent).toBe("Recibir mis sorteos gratis");
      lugar.remove();
    });
  });
});

describe("preparar al entrar con el ingreso propio (#557)", () => {
  const SUJETO = "c".repeat(64);

  it("con la bandera empieza en Preparar, sin Google, y crea con la sesión recién hecha", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = mundo();
      expect(m.lp.prepararConSesion).toBeTypeOf("function");
      m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
      await calma();
      expect(pantalla()).toBe("P0");
      expect(m.pedidos.filter((p) => p.ruta === "desafio")).toEqual([]);
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla()).toBe("P3");
      const crear = m.pedidos.find((p) => p.ruta === "crear");
      expect(JSON.parse(crear?.cuerpo ?? "{}")).not.toHaveProperty("token");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("preparado al entrar, sin lista de por medio: la pantalla se cierra sola en vez de ofrecer Sellar la lista", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = mundo();
      const listo = vi.fn();
      const sellar = vi.fn();
      m.lp.prepararConSesion?.({ ...m.acciones, sellar, alQuedarListo: listo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
      await calma();
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(listo).toHaveBeenCalledTimes(1);
      expect(pantalla()).not.toBe("P3");
      expect(sellar).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("con el último evento abierto y ninguno más, preparado al entrar: la pantalla se cierra sola y no anota que se quedó sin", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = mundo({ quedan: 0, regalo: "otro-camino", evento: EVENTO_ABIERTO });
      const listo = vi.fn();
      m.lp.prepararConSesion?.({ ...m.acciones, alQuedarListo: listo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
      await calma();
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla()).toBeUndefined();
      expect(listo.mock.calls).toEqual([[null]]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("si Preparar se toca cuando la sesión recién hecha ya no sirve para crear, la misma pantalla pide Google con la línea de por qué, sin registrar nada", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = mundo();
      m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: SUJETO, nombre: "Ana", sirveHasta: m.reloj.t + 60_000 });
      await calma();
      expect(pantalla()).toBe("P0");
      const titulo = armazon()?.querySelector(".cl-titulo")?.textContent;
      // La persona deja la pantalla abierta más de lo que el servicio acepta.
      m.reloj.t += 61_000;
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla()).toBe("F7");
      // La misma pantalla, con su título: no hay otro título ni se habla de una lista.
      expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe(titulo);
      expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("Por seguridad, confirmá con Google otra vez.");
      expect(armazon()?.textContent).not.toContain("La lista no se selló");
      expect(armazon()?.textContent).not.toContain("Pasó mucho tiempo");
      expect(armazon()?.dataset.sello).toBeUndefined();
      expect(m.pedidos.filter((p) => p.ruta === "crear")).toEqual([]);
      expect(m.enElPedido.filter((p) => p.que === "create")).toEqual([]);
      pantallaAbierta()?.cerrar();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("a segundos de entrar, abrir la pantalla desde la tecla o Tu cuenta usa esa misma sesión, sin otro Google; cuando ya no sirve, Google (#792)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const reciente = { si: true };
      const m = mundo({ sesionReciente: () => (reciente.si ? { sesion: SESION, sujeto: SUJETO, nombre: "Ana", sirveHasta: T0 + 60_000 } : null) });
      m.lp.abrirAparato(m.acciones);
      await calma();
      expect(pantalla()).toBe("P0");
      expect(m.pedidos.filter((p) => p.ruta === "desafio")).toEqual([]);
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla()).toBe("P3");
      expect(JSON.parse(m.pedidos.find((p) => p.ruta === "crear")?.cuerpo ?? "{}")).not.toHaveProperty("token");
      pantallaAbierta()?.cerrar();
      reciente.si = false;
      m.lp.abrirAparato(m.acciones);
      await calma();
      expect(pantalla()).toBe("P0a");
      pantallaAbierta()?.cerrar();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin la bandera no existe, y la parte del aparato empieza en Confirmá que sos vos", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    try {
      const m = mundo();
      expect(m.lp.prepararConSesion).toBeUndefined();
      m.lp.abrirAparato(m.acciones);
      await calma();
      expect(pantalla()).toBe("P0a");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("la pantalla de la llave sin sorpresas (#656)", () => {
  const SUJETO = "c".repeat(64);
  /** Con los relojes de mentira, lo que tarda en pasar todo lo que no espera a nadie: promesas y relojes de 0 ms. */
  const calmaFalsa = async (vueltas = 60): Promise<void> => {
    for (let i = 0; i < vueltas; i++) await vi.advanceTimersByTimeAsync(0);
  };
  const estado = (): string | null | undefined => armazon()?.querySelector(".cl-estado")?.textContent;

  afterEach(() => {
    pantallaAbierta()?.cerrar();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("pasada la ventana con la pantalla abierta, la misma pantalla pide Google sin que se toque nada, y después Preparar crea con el Google de crear", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const deCrear = vi.fn();
    const m = mundo({ alSesionDeCrear: deCrear });
    m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: SUJETO, nombre: "Ana", sirveHasta: m.reloj.t + 60_000 });
    await calmaFalsa();
    expect(pantalla()).toBe("P0");
    const titulo = armazon()?.querySelector(".cl-titulo")?.textContent;
    // Antes de la hora, nada cambia.
    m.reloj.t += 59_000;
    await vi.advanceTimersByTimeAsync(59_000);
    expect(pantalla()).toBe("P0");
    // A la hora, sin ningún toque: el botón de Google en lugar de Preparar, con la línea de estado que lo dice.
    m.reloj.t += 1_000;
    await vi.advanceTimersByTimeAsync(1_000);
    await calmaFalsa();
    expect(pantalla()).toBe("P0a");
    expect(armazon()?.dataset.principal).toBe("google");
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe(titulo);
    expect(estado()).toBe("Primero confirmá con Google que sos vos.");
    expect(armazon()?.textContent).not.toContain("La lista no se selló");
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toEqual([]);
    // Google entrega el token de crear: vuelve Preparar, con la línea de que ya confirmó.
    m.entregar();
    await calmaFalsa();
    expect(pantalla()).toBe("P0");
    expect(estado()).toBe("Listo, confirmamos que sos vos.");
    principal()?.dispatchEvent(clic());
    await calmaFalsa(200);
    expect(pantalla()).toBe("P3");
    // Creó con el token de crear, sin pedir otro Google.
    const crear = m.pedidos.filter((p) => p.ruta === "crear");
    expect(crear).toHaveLength(1);
    expect(JSON.parse(crear[0]?.cuerpo ?? "{}")).toHaveProperty("token");
    expect(m.pedidos.filter((p) => p.ruta === "desafio")).toHaveLength(1);
    // La sesión que devolvió crear queda como la propia, con el sujeto de ese Google para comprobar que es la misma persona.
    expect(deCrear).toHaveBeenCalledTimes(1);
    expect(deCrear.mock.calls[0]?.[0]).toBe("testnet");
    expect(deCrear.mock.calls[0]?.[1]).toMatchObject({ sesion: SESION, sujeto: expect.stringMatching(/^[0-9a-f]{64}$/u) });
  });

  it("el token de crear también vence con la pantalla abierta: vuelve Google, en la misma pantalla", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const m = mundo();
    m.lp.abrirAparato(m.acciones);
    await calmaFalsa();
    expect(pantalla()).toBe("P0a");
    m.entregar();
    await calmaFalsa();
    expect(pantalla()).toBe("P0");
    // El token sirve para crear hasta 90 s antes de que lo deje de aceptar el servicio (300 s desde el desafío).
    m.reloj.t += 300_000;
    await vi.advanceTimersByTimeAsync(300_000);
    await calmaFalsa();
    expect(pantalla()).toBe("P0a");
    expect(estado()).toBe("Primero confirmá con Google que sos vos.");
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toEqual([]);
  });

  it("con la llave ya guardada, el reloj no vuelve a pedir Google", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const m = mundo();
    m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: SUJETO, nombre: "Ana", sirveHasta: m.reloj.t + 60_000 });
    await calmaFalsa();
    principal()?.dispatchEvent(clic());
    await calmaFalsa(200);
    expect(pantalla()).toBe("P3");
    m.reloj.t += 61_000;
    await vi.advanceTimersByTimeAsync(61_000);
    await calmaFalsa();
    expect(pantalla()).not.toMatch(/^(P0a|F7)$/u);
    expect(m.pedidos.filter((p) => p.ruta === "desafio")).toEqual([]);
  });

  it("ninguna pantalla de guardar la llave dice La lista no se selló", async () => {
    for (const caso of ["tope-dia", "tope-activas", "token-firma"]) {
      const m = mundo({ guion: { crear: [caso, caso] } });
      m.lp.abrirAparato(m.acciones);
      await calma();
      m.entregar();
      await calma();
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla(), caso).toMatch(/^(F4a|F4c|F7|P0a)$/u);
      expect(armazon()?.textContent, caso).not.toContain("La lista no se selló");
      expect(armazon()?.dataset.sello, caso).toBeUndefined();
      pantallaAbierta()?.cerrar();
    }
  });

});

/** La persona ya tiene una llave en otro aparato: el servicio la conoce y este navegador no. Devuelve su credencial. */
function otraLlave(m: Mundo, etiqueta: "celular" | "compu" | null, semilla = `otra-${String(etiqueta)}`): string {
  const otra = autenticadorDePrograma({ semilla, rpId: RP.rpId, origen: RP.origenes[0] as string });
  const n = cuentaNacida(fila, otra.llave, otra.credencial);
  m.red.cuentas.set(n.cuenta, n);
  const credentialId = aBase64url(otra.credencial);
  m.llaves.set(credentialId, { credentialId, cuenta: n.cuenta, publicKey: aBase64url(otra.llave), rpId: RP.rpId, estado: "activa", etiqueta, creada: T0 - 86_400_000, nacimiento: { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre } });
  return credentialId;
}

describe("la segunda compu te reconoce (#792)", () => {
  /** La sesión del servicio en la pestaña, como la deja el ingreso propio. */
  const conSesion = (m: Mundo): void => void expect(guardarSesion("testnet", { sesion: SESION, vence: T0 + 43_200_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion)).toBe(true);
  const titulo = (): string | null | undefined => armazon()?.querySelector(".cl-titulo")?.textContent;
  const linea = (): string | null | undefined => armazon()?.querySelector(".cl-bajada")?.textContent;
  const creaciones = (m: Mundo): string[][] =>
    m.autenticador.pedidos.filter((p) => p.que === "create").map((p) => ((p.opciones as CredentialCreationOptions).publicKey?.excludeCredentials ?? []).map((c) => aBase64url(new Uint8Array(c.id as ArrayBuffer))));
  /** Una promesa que se suelta a mano: lo que tarda el servicio. */
  const trabada = (): { hasta: Promise<void>; soltar: () => void } => {
    let soltar: () => void = () => undefined;
    const hasta = new Promise<void>((r) => (soltar = r));
    return { hasta, soltar };
  };
  /** La pantalla de preparar abierta con el Google de crear ya confirmado. */
  async function preparar(m: Mundo): Promise<void> {
    m.lp.abrirAparato(m.acciones);
    await calma();
    m.entregar();
    await calma();
    expect(pantalla()).toBe("P0");
  }

  afterEach(() => pantallaAbierta()?.cerrar());

  it("con una llave en otra compu lo dice antes de pedir nada, y si cancela, que la otra sigue sellando", async () => {
    const m = mundo({ autenticador: { falla: { create: "NotAllowedError" } } });
    const otra = otraLlave(m, "compu");
    conSesion(m);
    m.lp.abrirAparato(m.acciones);
    await calma();
    // Ya en la pantalla de Google, que dice para qué es.
    expect(pantalla()).toBe("P0a");
    expect(titulo()).toBe("Prepará también este celular");
    m.entregar();
    await calma();
    expect(titulo()).toBe("Prepará también este celular");
    expect(linea()).toBe("Aceptá el aviso y desbloqueá el celular. Si tu llave ya está acá, usamos esa misma.");
    principal()?.dispatchEvent(clic());
    await calma(100);
    expect(pantalla()).toBe("F1");
    expect(linea()).toBe("Tu compu sigue sellando. Probá de nuevo cuando quieras.");
    expect(creaciones(m)).toEqual([[otra]]);
  });

  it("la respuesta que llega con la pantalla ya abierta la repinta, sin mover el botón", async () => {
    const m = mundo();
    otraLlave(m, "celular");
    conSesion(m);
    const t = trabada();
    m.lento.estado = t.hasta;
    await preparar(m);
    expect(titulo()).toBe("Prepará este celular para sellar");
    t.soltar();
    await calma();
    expect(titulo()).toBe("Prepará también este celular");
    expect(principal()?.textContent).toBe("Preparar este celular");
    expect(principal()?.disabled).toBe(false);
  });

  it("un toque apurado espera al servicio con Un momento, y el pedido lleva siempre la llave que ya tiene", async () => {
    const m = mundo();
    const otra = otraLlave(m, "compu");
    conSesion(m);
    const t = trabada();
    m.lento.estado = t.hasta;
    await preparar(m);
    principal()?.dispatchEvent(clic());
    expect(principal()?.textContent).toBe("Un momento…");
    expect(principal()?.disabled).toBe(true);
    await calma();
    expect(creaciones(m)).toEqual([]);
    t.soltar();
    await calma(200);
    // El mismo toque sigue solo, y con la lista: el sistema no crea otra si la llave ya está acá.
    expect(creaciones(m)).toEqual([[otra]]);
    expect(pantalla()).toBe("P3");
  });

  it("si el servicio tarda más del tope, no crea nada: lo dice, y al llegar la respuesta el toque siguiente lleva la lista", async () => {
    const m = mundo({ tiempos: { topeDeLasLlavesMs: 30 } });
    const otra = otraLlave(m, "compu");
    conSesion(m);
    const t = trabada();
    m.lento.estado = t.hasta;
    await preparar(m);
    principal()?.dispatchEvent(clic());
    await hasta(() => principal()?.disabled === false);
    expect(creaciones(m)).toEqual([]);
    expect(pantalla()).toBe("P0");
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("Está tardando. Probá de nuevo en un momento.");
    t.soltar();
    await calma();
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("");
    expect(titulo()).toBe("Prepará también este celular");
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(creaciones(m)).toEqual([[otra]]);
  });

  it("si el servicio no contesta, no crea a ciegas: No pudimos conectarnos, y Probar de nuevo vuelve a preguntar", async () => {
    const m = mundo({ guion: { estado: ["corte", "corte"] } });
    const otra = otraLlave(m, "compu");
    conSesion(m);
    await preparar(m);
    principal()?.dispatchEvent(clic());
    await calma(100);
    expect(pantalla()).toBe("F3");
    expect(creaciones(m)).toEqual([]);
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(creaciones(m)).toEqual([[otra]]);
    expect(pantalla()).toBe("P3");
  });

  it("con el gesto vencido mientras esperaba, no pide la llave: lo dice y alcanza con otro toque", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    Object.defineProperty(nav, "userActivation", { value: { isActive: false, hasBeenActive: true }, configurable: true });
    try {
      const m = mundo();
      const otra = otraLlave(m, "compu");
      conSesion(m);
      const t = trabada();
      m.lento.estado = t.hasta;
      await preparar(m);
      principal()?.dispatchEvent(clic());
      t.soltar();
      await calma();
      expect(creaciones(m)).toEqual([]);
      expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("Ya está. Tocá Preparar otra vez.");
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(creaciones(m)).toEqual([[otra]]);
    } finally {
      delete nav.userActivation;
    }
  });

  it("si la pestaña no pudo guardar la sesión con que acaba de entrar, pregunta igual con ella: tampoco crea a ciegas", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = mundo();
      const otra = otraLlave(m, "compu");
      m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: "c".repeat(64), nombre: "Ana" });
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(m.pestana.getItem("tinkazo.llave.testnet.sesion")).not.toBeNull();
      expect(creaciones(m)).toEqual([[otra]]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin ninguna otra llave, la pantalla de la primera vez queda como estaba", async () => {
    const m = mundo({ autenticador: { falla: { create: "NotAllowedError" } } });
    conSesion(m);
    await preparar(m);
    expect(titulo()).toBe("Prepará este celular para sellar");
    principal()?.dispatchEvent(clic());
    await calma(100);
    expect(linea()).toBe("Probá de nuevo.");
  });

  it("una compu nunca dice celular, aunque el navegador todavía no haya contestado qué aparato es", async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    Object.defineProperty(nav, "userAgent", { value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36", configurable: true });
    try {
      const m = mundo({ aparatoSinMirar: true });
      otraLlave(m, "compu");
      conSesion(m);
      m.lp.abrirAparato(m.acciones);
      await calma();
      m.entregar();
      await calma();
      expect(titulo()).toBe("Prepará también esta compu");
      expect(linea()).toBe("Aceptá el aviso con tu PIN, tu huella o tu cara. Si tu llave ya está acá, usamos esa misma.");
      expect(armazon()?.querySelector(".cl-contenido")?.textContent).not.toContain("celular");
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(JSON.parse(m.pedidos.find((p) => p.ruta === "crear")?.cuerpo ?? "{}")).toMatchObject({ etiqueta: "compu" });
    } finally {
      delete nav.userAgent;
    }
  });

  it("si la llave de este aparato ya no abre sola, Tus aparatos dice cómo entrar otra vez sin Google, solo si alcanza con sacarlo (#557)", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    vi.stubEnv("VITE_LLAVE", "prueba");
    let guardado = "";
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "tinkazo.ingreso.huella.testnet" ? guardado : null) });
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    try {
      const m = mundo();
      await hastaP3(m);
      pantallaAbierta()?.cerrar();
      const mia = m.lp.cuentaDeEsteAparato()?.credentialId ?? "";
      const dice = async (o: Parameters<typeof m.lp.pintarAparatos>[2] = {}): Promise<string> => {
        m.lp.pintarAparatos(lugar, m.acciones, o);
        await calma();
        return lugar.querySelector(".ll-panel-aviso")?.textContent ?? "";
      };
      const anotar = (pide: object): void => void (guardado = JSON.stringify({ llaves: [{ id: mia, no: 0, desde: 0, ...pide }] }));
      anotar({});
      expect(await dice()).toBe("");
      anotar({ pide: true });
      expect(await dice()).toBe(PARA_ENTRAR_SIN_GOOGLE.es.celular);
      // En pleno sorteo no se ofrece, ni con la huella apagada.
      expect(await dice({ enElMomento: () => true })).toBe("Cuando termine el sorteo podés sacar uno.");
      vi.stubEnv("VITE_HUELLA_ENTRA", "");
      expect(await dice()).toBe("");
      vi.stubEnv("VITE_HUELLA_ENTRA", "1");
      // Hoy ya preparó dos: sacar este lo dejaría sin sortear hasta mañana, y no se dice.
      const otra = m.llaves.get(otraLlave(m, "compu")) as LlaveDeEstado;
      m.llaves.set(otra.credentialId, { ...otra, creada: T0 });
      expect(await dice()).toBe("");
      expect(lugar.querySelectorAll(".ll-aparato-fila")).toHaveLength(2);
    } finally {
      pantallaAbierta()?.cerrar();
      lugar.remove();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("Tu cuenta nombra la otra compu aunque acá falte preparar, y la puede sacar sin tocar nada de este aparato (#854)", async () => {
    const m = mundo();
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    conSesion(m);
    let cambios = 0;
    m.lp.pintarAparatos(lugar, m.acciones, { alCambiar: () => cambios++ });
    await calma();
    expect(lugar.textContent).toContain("No tenés ningún aparato listo.");
    otraLlave(m, "compu");
    m.lp.pintarAparatos(lugar, m.acciones, { alCambiar: () => cambios++ });
    await calma();
    expect([...lugar.querySelectorAll(".ll-aparato-fila b")].map((x) => x.textContent)).toEqual(["Otra compu"]);
    const guardado = m.almacen.datos.size;
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("ya-no-usa");
    // Dice cuál se saca, como en la lista que tapa, y lo que va a pasar con ese aparato, no con este.
    expect(linea()).toMatch(/^Otra compu, desde el \d+ de [a-z]+\.$/u);
    expect(armazon()?.querySelector(".cl-nota")?.textContent).toBe("Elegí tu cuenta de Google. Ese aparato no va a sortear más, ni otro con su misma llave. Tus sorteos no cambian. En tus otros aparatos, entrá de nuevo.");
    m.entregar();
    await calma();
    expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(1);
    expect(pantalla()).toBe("ya-no-usa-hecho");
    expect(cambios).toBe(1);
    expect(m.almacen.datos.size).toBe(guardado);
    lugar.remove();
  });

  it("con un Google que abre la cuenta de un correo, sacar un aparato y prepararlo dejan la sesión a nombre de esa cuenta (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const deLaCuenta = "c".repeat(64);
      const nueva = vi.fn();
      const m = mundo({ alSesionDeCrear: nueva, sujetoUnido: deLaCuenta });
      const lugar = dom.window.document.createElement("div");
      dom.window.document.getElementById("pagina")?.append(lugar);
      conSesion(m);
      otraLlave(m, "compu");
      m.lp.pintarAparatos(lugar, m.acciones);
      await calma();
      lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
      await calma();
      m.entregar();
      await calma();
      pantallaAbierta()?.cerrar();
      lugar.remove();
      expect(nueva.mock.calls.map((x) => x[1])).toMatchObject([{ sesion: SESION, sujeto: deLaCuenta }]);
      // Quien está adentro tiene la sesión de esa cuenta: la nueva la reemplaza, en lugar de quedar con una cortada.
      const guardado = new Map<string, string>();
      const almacenPropio = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) };
      guardarSesionPropia("testnet", { sesion: "tk1.vieja.vieja", vence: T0 + 3_600_000, sujeto: deLaCuenta, google: T0 - 1, acepto: T0 - 1, nombre: "Ana", foto: "", correo: "ana@example.org" }, almacenPropio);
      const [red, s] = nueva.mock.calls[0] as Parameters<NonNullable<OpcionesDelMundo["alSesionDeCrear"]>>;
      expect(tomarLaSesionDeCrear(red, s, T0, almacenPropio)).toBe(true);
      // Y crear, con el Google de crear.
      const crear = vi.fn();
      const p = mundo({ alSesionDeCrear: crear, sujetoUnido: deLaCuenta, semilla: "unida-crear" });
      await hastaP3(p);
      expect(crear.mock.calls.map((x) => x[1])).toMatchObject([{ sesion: SESION, sujeto: deLaCuenta }]);
    } finally {
      pantallaAbierta()?.cerrar();
      vi.unstubAllEnvs();
    }
  });

  it("al sacar un aparato, si falta el código, ese Google ya no abre la cuenta de antes: se borra la marca de este navegador (#854)", async () => {
    const m = mundo({ guion: { perdida: ["falta-codigo"] }, semilla: "falta-codigo" });
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    conSesion(m);
    otraLlave(m, "compu");
    const sujetoDeAna = createHash("sha256").update(`tinkazo.llave.sujeto.v1:${SUB_ANA}`).digest("hex");
    m.almacen.setItem(claveDe("testnet", "unidas"), JSON.stringify([[sujetoDeAna, "c".repeat(64)]]));
    m.lp.pintarAparatos(lugar, m.acciones);
    await calma();
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    m.entregar();
    await calma();
    expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(1);
    expect(m.almacen.getItem(claveDe("testnet", "unidas"))).toBeNull();
    pantallaAbierta()?.cerrar();
    lugar.remove();
  });

  it("sacar un aparato corta las demás sesiones: la nueva queda como la propia, también con la pantalla ya cerrada (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      for (const cerrada of [false, true]) {
        const nueva = vi.fn();
        const m = mundo({ alSesionDeCrear: nueva });
        const lugar = dom.window.document.createElement("div");
        dom.window.document.getElementById("pagina")?.append(lugar);
        conSesion(m);
        otraLlave(m, "compu");
        m.lp.pintarAparatos(lugar, m.acciones);
        await calma();
        lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
        await calma();
        m.entregar();
        if (cerrada) pantallaAbierta()?.cerrar();
        await calma();
        expect(m.pedidos.filter((p) => p.ruta === "perdida")).toHaveLength(1);
        expect(nueva, String(cerrada)).toHaveBeenCalledTimes(1);
        // La página tenía la de antes, que el servicio cortó: con esta sigue adentro.
        const [red, s] = nueva.mock.calls[0] as Parameters<NonNullable<OpcionesDelMundo["alSesionDeCrear"]>>;
        const guardado = new Map<string, string>();
        const almacenPropio = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) };
        guardarSesionPropia(red, { sesion: "tk1.vieja.vieja", vence: T0 + 3_600_000, sujeto: s.sujeto, google: T0 - 1, acepto: T0 - 1, nombre: "Ana", foto: "", correo: "ana@example.org" }, almacenPropio);
        expect(tomarLaSesionDeCrear(red, s, T0, almacenPropio)).toBe(true);
        expect(sesionPropia(red, T0, almacenPropio)?.sesion).toBe(SESION);
        pantallaAbierta()?.cerrar();
        lugar.remove();
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("confirmar con Google desde la lista de aparatos se lo cuenta al resto de Tu cuenta, y esa sesión queda como la propia (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const nueva = vi.fn();
      const cambio = vi.fn();
      const m = mundo({ alSesionDeCrear: nueva });
      const lugar = dom.window.document.createElement("div");
      dom.window.document.getElementById("pagina")?.append(lugar);
      otraLlave(m, "compu");
      m.lp.pintarAparatos(lugar, m.acciones, { alCambiar: cambio });
      await calma();
      expect(cambio).not.toHaveBeenCalled();
      lugar.querySelector<HTMLButtonElement>(".ll-otra-vez")?.dispatchEvent(clic());
      await calma();
      m.entregar();
      await calma();
      expect([...lugar.querySelectorAll(".ll-aparato-fila b")].map((x) => x.textContent)).toEqual(["Otra compu"]);
      expect(cambio).toHaveBeenCalledTimes(1);
      expect(nueva).toHaveBeenCalledTimes(1);
      expect(nueva.mock.calls[0]?.[1]).toMatchObject({ sesion: SESION });
      lugar.remove();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("Probar de nuevo en la lista no pierde el foco, conteste o no (#854)", async () => {
    // La primera lectura y la del primer toque no llegan. La del segundo, sí.
    const m = mundo({ guion: { estado: ["corte", "corte"] } });
    const doc = dom.window.document;
    const lugar = doc.createElement("div");
    doc.getElementById("pagina")?.append(lugar);
    conSesion(m);
    otraLlave(m, "compu");
    m.lp.pintarAparatos(lugar, m.acciones);
    await calma();
    const otraVez = lugar.querySelector<HTMLButtonElement>(".ll-otra-vez");
    expect(otraVez?.hidden).toBe(false);
    for (const contesta of [false, true]) {
      otraVez?.focus();
      otraVez?.dispatchEvent(clic());
      expect(lugar.querySelector(".ll-aparatos")?.contains(doc.activeElement), String(contesta)).toBe(true);
      await calma();
      expect(lugar.querySelector(".ll-aparatos")?.contains(doc.activeElement), String(contesta)).toBe(true);
    }
    expect(doc.activeElement?.className).toContain("ll-ya-no-uso");
    lugar.remove();
  });

  it("con un sorteo sin terminar, la lista muestra los aparatos pero no Sacar ni Google, y dice cuándo se puede (#854)", async () => {
    const m = mundo();
    const doc = dom.window.document;
    const lugar = doc.createElement("div");
    doc.getElementById("pagina")?.append(lugar);
    conSesion(m);
    otraLlave(m, "compu");
    let momento = false;
    m.lp.pintarAparatos(lugar, m.acciones, { enElMomento: () => momento });
    await calma();
    const sacar = lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso");
    expect(sacar).not.toBeNull();
    // Empezó con la lista a la vista: el toque no abre nada.
    momento = true;
    sacar?.focus();
    sacar?.dispatchEvent(clic());
    await calma();
    expect(pantallaAbierta()).toBeNull();
    expect([...lugar.querySelectorAll(".ll-aparato-fila b")].map((x) => x.textContent)).toEqual(["Otra compu"]);
    expect(lugar.querySelector(".ll-ya-no-uso")).toBeNull();
    expect(lugar.querySelector(".ll-panel-aviso")?.textContent).toBe("Cuando termine el sorteo podés sacar uno.");
    expect(lugar.contains(doc.activeElement)).toBe(true);
    lugar.remove();
  });

  it("en el panel de la otra cuenta, sin la llave acá no se dice nada", async () => {
    const m = mundo();
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    conSesion(m);
    otraLlave(m, "compu");
    m.lp.panel(lugar, m.acciones);
    await calma();
    expect(lugar.textContent).toBe("");
    lugar.remove();
  });
});

describe("si la llave ya no está, se hace otra ahí mismo (#792)", () => {
  const otraVez = (): HTMLButtonElement | null => {
    const b = armazon()?.querySelector<HTMLButtonElement>(".ll-medio");
    return b && !b.hidden ? b : null;
  };
  const titulo = (): string | null | undefined => armazon()?.querySelector(".cl-titulo")?.textContent;
  const conSesion = (m: Mundo): void => void guardarSesion("testnet", { sesion: SESION, vence: T0 + 43_200_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
  /** Otro autenticador en el mismo aparato: el de siempre ya no contesta. */
  const sinLaLlave = (falla?: OpcionesDelAutenticador["falla"]): Autenticador => autenticadorDePrograma({ semilla: "la-nueva", rpId: RP.rpId, origen: RP.origenes[0] as string, ...(falla ? { falla } : {}) });

  /** La cuenta preparada, la llave borrada del aparato y dos desbloqueos seguidos que no salen, con la pantalla del segundo a la vista. */
  async function dosFallos(o: OpcionesDelMundo = {}) {
    const m = mundo(o);
    await hastaP3(m);
    await calma(100);
    pantallaAbierta()?.cerrar();
    conSesion(m);
    const vieja = m.lp.cuentaDeEsteAparato();
    if (!vieja) throw new Error("sin cuenta");
    m.enUso.a = sinLaLlave({ get: "NotAllowedError" });
    for (const vez of [1, 2]) {
      const r = await m.lp.tocarSellar(LISTA, () => undefined);
      expect(await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }))).toEqual({ tipo: "fallo", fallo: "F1" });
      m.lp.mostrarFallo("F1", m.acciones);
      // A la primera todavía no: casi siempre fue un dedo que canceló.
      expect(otraVez() !== null, `la vez ${vez}`).toBe(vez === 2);
      expect(principal()?.textContent).toBe("Probar de nuevo");
    }
    await calma();
    return { m, vieja };
  }

  afterEach(() => pantallaAbierta()?.cerrar());

  it("la llave se borró: desde el fallo hasta sellar son 4 toques, y queda una sola cuenta en este aparato", async () => {
    const { m, vieja } = await dosFallos();
    m.enUso.a = sinLaLlave();
    let toques = 0;
    expect(otraVez()?.textContent).toBe("Preparar este celular otra vez");
    otraVez()?.dispatchEvent(clic());
    toques++;
    // Lo dice desde la primera pintada, sin esperar a nadie.
    expect(titulo()).toBe("Prepará este celular otra vez");
    await calma();
    expect(pantalla()).toBe("P0a");
    expect(titulo()).toBe("Prepará este celular otra vez");
    m.entregar();
    toques++;
    await calma();
    expect(pantalla()).toBe("P0");
    principal()?.dispatchEvent(clic());
    toques++;
    await calma(200);
    // El sistema supo cuál no repetir, y con la llave nueva la lista queda a un toque.
    const crear = m.enUso.a.pedidos.find((p) => p.que === "create")?.opciones as CredentialCreationOptions;
    expect((crear.publicKey?.excludeCredentials ?? []).map((c) => aBase64url(new Uint8Array(c.id as ArrayBuffer)))).toEqual([vieja.credentialId]);
    expect(pantalla()).toBe("P3");
    expect(principal()?.textContent).toBe("Sellar la lista");
    let toque: ReturnType<LlaveDeLaPagina["tocarSellar"]> = null;
    m.sellados.push(() => void (toque = m.lp.tocarSellar(LISTA, () => undefined)));
    principal()?.dispatchEvent(clic());
    toques++;
    expect(toques).toBe(4);
    const fin = await m.lp.seguirSello((await toque) as never, LISTA, async (i) => (i.hash ? { estado: "entro", raffleId: "42", hash: i.hash } : { estado: "no-se-sabe", error: null }));
    expect(fin).toMatchObject({ tipo: "sellado", raffleId: 42n });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
    // Sella con la nueva. La vieja ya no está en este aparato, y lo que selló sigue siendo suyo en Mis sorteos.
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).not.toBe(vieja.cuenta);
    expect(JSON.parse(m.almacen.getItem("tinkazo.llave.testnet.cuentas") ?? "[]")).toHaveLength(1);
    expect(misCuentas("testnet", ANA.direccion, m.almacen).cuentas).toContain(vieja.cuenta);
  });

  it("la llave estaba: usa la misma, sin crear otra ni pedir otro desbloqueo, también si el servicio no contesta el estado", async () => {
    for (const caido of [false, true]) {
      const { m, vieja } = await dosFallos({ semilla: `estaba-${String(caido)}` });
      if (caido) m.guion.estado = Array.from({ length: 20 }, () => "corte");
      const antes = m.pedidos.filter((p) => p.ruta === "crear").length;
      m.enUso.a = sinLaLlave({ create: "InvalidStateError" });
      otraVez()?.dispatchEvent(clic());
      await calma();
      m.entregar();
      await calma();
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla(), String(caido)).toBe("P3");
      expect(m.lp.cuentaDeEsteAparato()?.cuenta).toBe(vieja.cuenta);
      expect(m.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(antes);
      expect(m.enUso.a.pedidos.map((p) => p.que)).toEqual(["create"]);
      pantallaAbierta()?.cerrar();
    }
  });

  it("la llave se borró y el servicio no contesta el estado: igual hace otra, sin dar vueltas", async () => {
    const { m, vieja } = await dosFallos();
    m.guion.estado = Array.from({ length: 20 }, () => "corte");
    m.enUso.a = sinLaLlave();
    otraVez()?.dispatchEvent(clic());
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).not.toBe(vieja.cuenta);
  });

  it("si por ahora no puede preparar otra, lo dice antes de pedirle nada, y el botón grande sella de otra forma", async () => {
    for (const [topes, donde, dice] of [
      [{ puedeCrear: false, proximaEn: T0 + 20 * 3600_000 }, "F4a", "Vas a poder preparar otro en 20 horas."],
      [{ puedeCrear: false, activas: 4 }, "F4c", "La lista no se selló. Podés sellar de otra forma."],
    ] as const) {
      const { m } = await dosFallos({ semilla: `tope-${donde}`, topes });
      otraVez()?.dispatchEvent(clic());
      await calma();
      expect(pantalla()).toBe(donde);
      expect(armazon()?.textContent).toContain(dice);
      expect(armazon()?.dataset.sello).toBe("no-sellada");
      expect(m.enUso.a.pedidos.filter((p) => p.que === "create")).toEqual([]);
      expect(principal()?.textContent).toBe("Sellar de otra forma");
      pantallaAbierta()?.cerrar();
    }
  });

  it("con los aparatos llenos y una lista esperando, la lista de los aparatos también deja sellar de otra forma (#754)", async () => {
    const { m } = await dosFallos({ topes: { puedeCrear: false, activas: 4 } });
    const texto = (): HTMLButtonElement | null | undefined => armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    otraVez()?.dispatchEvent(clic());
    await calma();
    expect(texto()?.textContent).toBe("Ver mis aparatos");
    texto()?.dispatchEvent(clic());
    await calma(100);
    expect(pantalla()).toBe("aparatos");
    expect(texto()?.hidden).toBe(false);
    expect(texto()?.textContent).toBe("Sellar de otra forma");
    texto()?.dispatchEvent(clic());
    expect(m.otras).toEqual([undefined]);
    expect(armazon()).toBeNull();
  });

  it("si al releer el estado la llave quedó marcada perdida, el botón grande no cambia solo: la pantalla lo dice recién con el toque", async () => {
    const { m } = await dosFallos();
    pantallaAbierta()?.cerrar();
    for (const [id, l] of m.llaves) m.llaves.set(id, { ...l, estado: "perdida" });
    let toquesDeSellar = 0;
    m.sellados.push(() => void toquesDeSellar++);
    m.lp.mostrarFallo("F1", m.acciones);
    await calma();
    // El servicio ya contestó y la cuenta se olvidó, y la pantalla sigue igual.
    expect(m.lp.cuentaDeEsteAparato()).toBeNull();
    expect(pantalla()).toBe("F1");
    expect(principal()?.textContent).toBe("Probar de nuevo");
    principal()?.dispatchEvent(clic());
    // Con esa cuenta no hay nada que desbloquear: lo dice en ese toque, y no lo manda a sellar.
    expect(pantalla()).toBe("F5b-perdida");
    expect(armazon()?.dataset.sello).toBe("no-sellada");
    expect(principal()?.textContent).toBe("Preparar este celular");
    expect(toquesDeSellar).toBe(0);
  });

  it("mientras Preparar espera al servicio, la pantalla sigue diciendo que es otra vez", async () => {
    const { m } = await dosFallos();
    let soltar: () => void = () => undefined;
    m.lento.estado = new Promise<void>((r) => (soltar = r));
    otraVez()?.dispatchEvent(clic());
    await calma();
    m.entregar();
    await calma();
    expect(pantalla()).toBe("P0");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(principal()?.textContent).toBe("Un momento…");
    expect(titulo()).toBe("Prepará este celular otra vez");
    soltar();
    await calma(200);
  });

  it("Ahora no ahí solo vuelve a la lista: la llave de este aparato sigue como estaba y no se anota nada", async () => {
    const { m, vieja } = await dosFallos();
    otraVez()?.dispatchEvent(clic());
    await calma();
    armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(m.otras).toEqual([]);
    expect(m.lp.cuentaDeEsteAparato()?.cuenta).toBe(vieja.cuenta);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });
});

describe("con los aparatos llenos (#754)", () => {
  const DIA = 86_400_000;
  /** Otro aparato de la persona, que este navegador no conoce, preparado hace tantos días. Devuelve su autenticador. */
  function otro(m: Mundo, semilla: string, haceDias: number, etiqueta: "celular" | "compu" = "compu"): Autenticador {
    const a = autenticadorDePrograma({ semilla, rpId: RP.rpId, origen: RP.origenes[0] as string });
    const n = cuentaNacida(fila, a.llave, a.credencial);
    m.red.cuentas.set(n.cuenta, n);
    const credentialId = aBase64url(a.credencial);
    m.llaves.set(credentialId, { credentialId, cuenta: n.cuenta, publicKey: aBase64url(a.llave), rpId: RP.rpId, estado: "activa", etiqueta, creada: T0 - haceDias * DIA, nacimiento: { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre } });
    return a;
  }
  /** De quién es la sesión: el mismo resumen que sale del token de Google de Ana. */
  const SUJETO = createHash("sha256").update(`tinkazo.llave.sujeto.v1:${SUB_ANA}`).digest("hex");
  const LLENO = { activas: 4, puedeCrear: false };
  const LIBRE = { activas: 3, puedeCrear: true };
  const VIEJOS = [90, 80, 70, 60];
  const boton = (clase: string): HTMLButtonElement | null => {
    const b = armazon()?.querySelector<HTMLButtonElement>(clase);
    return b && !b.hidden ? b : null;
  };
  const tocar = async (b: Element | null | undefined): Promise<void> => {
    expect(b).toBeTruthy();
    b?.dispatchEvent(clic());
    await calma(100);
  };
  const filas = (): Array<string | null> => [...(armazon()?.querySelectorAll(".ll-aparato-fila b") ?? [])].map((x) => x.textContent);
  const pedidosDe = (m: Mundo, que: "create" | "get"): number => [...m.autenticador.pedidos, ...(m.enUso.a === m.autenticador ? [] : m.enUso.a.pedidos)].filter((p) => p.que === que).length;
  /** La pantalla de preparar abierta con el ingreso propio, sin otro Google, y el servicio ya contestó. Devuelve los autenticadores. */
  async function preparando(o: OpcionesDelMundo & { dias?: number[]; antes?: (m: Mundo, otros: Autenticador[]) => void } = {}) {
    const m = mundo({ topes: LLENO, topesAlSacar: LIBRE, sesionReciente: () => ({ sesion: SESION, sujeto: SUJETO, nombre: "Ana", sirveHasta: T0 + 135_000 }), ...o });
    expect(guardarSesion("testnet", { sesion: SESION, vence: T0 + 43_200_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion)).toBe(true);
    const otros = (o.dias ?? VIEJOS).map((d, i) => otro(m, `aparato-${i}`, d));
    o.antes?.(m, otros);
    m.lp.abrirAparato(m.acciones);
    await calma();
    expect(pantalla()).toBe("P0");
    return { m, otros };
  }

  beforeEach(() => vi.stubEnv("VITE_INGRESO_PROPIO", "1"));
  afterEach(() => {
    pantallaAbierta()?.cerrar();
    vi.unstubAllEnvs();
  });

  it("lo dice en el toque de Preparar, antes de pedir nada, y deja usar primero la llave que ya tiene", async () => {
    const { m } = await preparando();
    // La pantalla no cambió sola.
    expect(principal()?.textContent).toBe("Preparar este celular");
    await tocar(principal());
    expect(pantalla()).toBe("F4c");
    expect(pedidosDe(m, "create") + pedidosDe(m, "get")).toBe(0);
    expect(armazon()?.textContent).toContain("Usá tu llave, o sacá uno que ya no uses.");
    expect(armazon()?.dataset.sello).toBeUndefined();
    expect([principal()?.textContent, boton(".ll-medio")?.textContent, boton(".ll-secundario")?.textContent]).toEqual(["Usar mi llave", "Ver mis aparatos", "Sellar de otra forma"]);
  });

  it("quien tiene su llave en este aparato, porque viajó sola, la usa sin sacar ni crear nada", async () => {
    const { m } = await preparando({ antes: (m, otros) => void (m.enUso.a = otros[2] as Autenticador) });
    await tocar(principal());
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(m.pedidos.filter((p) => ["crear", "perdida"].includes(p.ruta))).toEqual([]);
    expect(pedidosDe(m, "create")).toBe(0);
    expect(m.lp.cuentaDeEsteAparato()?.credentialId).toBe(aBase64url((m.enUso.a as Autenticador).credencial));
  });

  it("si la llave no está acá, lo dice en lugar de la línea, y cada botón queda donde estaba", async () => {
    const { m } = await preparando({ autenticador: { falla: { get: "NotAllowedError" } } });
    await tocar(principal());
    principal()?.dispatchEvent(clic());
    expect(principal()?.disabled).toBe(true);
    expect(pantalla()).toBe("F4c");
    await calma(100);
    expect(pantalla()).toBe("F4c");
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("No salió. Puede que tu llave no esté en este aparato.");
    expect(armazon()?.querySelector<HTMLElement>(".cl-bajada")?.hidden).toBe(true);
    expect([principal()?.textContent, boton(".ll-medio")?.textContent, boton(".ll-secundario")?.textContent]).toEqual(["Usar mi llave", "Ver mis aparatos", "Sellar de otra forma"]);
    await tocar(principal());
    expect(pedidosDe(m, "get")).toBe(2);
    await tocar(boton(".ll-secundario"));
    expect(m.otras).toEqual([undefined]);
  });

  it("sacar uno ahí mismo y seguir preparando este, hasta que queda listo", async () => {
    const { m } = await preparando();
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    expect(pantalla()).toBe("aparatos");
    expect(armazon()?.textContent).toContain("Sacá uno que ya no uses y prepará este.");
    expect(filas()).toEqual(["Otra compu", "Otra compu", "Otra compu", "Otra compu"]);
    expect(armazon()?.querySelector(".ll-salir-todos")).toBeNull();
    // Volver sin confirmar deja la lista a la vista: no lo saca del camino.
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    expect(pantalla()).toBe("ya-no-usa");
    await tocar(boton(".cl-volver"));
    expect(pantalla()).toBe("aparatos");
    expect(filas()).toHaveLength(4);
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    m.entregar();
    await calma(100);
    expect(pantalla()).toBe("ya-no-usa-hecho");
    await tocar(principal());
    expect(pantalla()).toBe("P0");
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(m.pedidos.filter((p) => ["crear", "perdida"].includes(p.ruta)).map((p) => p.ruta)).toEqual(["perdida", "crear"]);
  });

  /** Con los cuatro llenos, llega a Listo después de sacar uno, con lo que pase con la lectura que sigue. */
  async function recienSacado(alSacar: (m: Mundo) => void, o: OpcionesDelMundo & { dias?: number[]; antes?: (m: Mundo, otros: Autenticador[]) => void } = {}) {
    const { m } = await preparando(o);
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    alSacar(m);
    m.entregar();
    await calma(100);
    expect(pantalla()).toBe("ya-no-usa-hecho");
    await tocar(principal());
    return m;
  }

  it("si toca Listo antes de que el servicio conteste, no vuelve a decir que están llenos: espera y prepara", async () => {
    let soltar: () => void = () => undefined;
    const m = await recienSacado((m) => void (m.lento.estado = new Promise<void>((r) => (soltar = r))));
    expect(pantalla()).toBe("P0");
    await tocar(principal());
    // El toque espera la respuesta nueva: ni el tope de antes, ni una llave a ciegas.
    expect(pantalla()).toBe("P0");
    expect(pedidosDe(m, "create")).toBe(0);
    m.lento.estado = null;
    soltar();
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(m.pedidos.filter((p) => ["crear", "perdida"].includes(p.ruta)).map((p) => p.ruta)).toEqual(["perdida", "crear"]);
  });

  it("después de sacar uno, Preparar no repite las llaves que ya tiene aunque la lectura nueva no llegue", async () => {
    const { m } = await preparando();
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    m.entregar();
    await calma(100);
    expect(pantalla()).toBe("ya-no-usa-hecho");
    let soltar: () => void = () => undefined;
    m.lento.estado = new Promise<void>((r) => (soltar = r));
    await tocar(principal());
    expect(pantalla()).toBe("P0");
    await tocar(principal());
    const crear = m.enUso.a.pedidos.find((p) => p.que === "create")?.opciones as CredentialCreationOptions | undefined;
    const activas = [...m.llaves.values()].filter((l) => l.estado === "activa" && VIEJOS.some((d) => l.creada === T0 - d * DIA)).map((l) => l.credentialId);
    expect(activas).toHaveLength(3);
    expect((crear?.publicKey?.excludeCredentials ?? []).map((c) => aBase64url(new Uint8Array(c.id as ArrayBuffer))).sort()).toEqual(activas.sort());
    m.lento.estado = null;
    soltar();
    await calma(200);
    expect(pantalla()).toBe("P3");
  });

  it("si hay que confirmar con Google, al volver ya dice que están llenos, sin otro toque de Preparar", async () => {
    const m = mundo({ topes: LLENO });
    expect(guardarSesion("testnet", { sesion: SESION, vence: T0 + 43_200_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion)).toBe(true);
    VIEJOS.forEach((d, i) => otro(m, `aparato-${i}`, d));
    m.lp.abrirAparato(m.acciones);
    await calma();
    // La pantalla no cambió sola.
    expect(pantalla()).toBe("P0a");
    m.entregar();
    await calma();
    expect(pantalla()).toBe("F4c");
    expect(pedidosDe(m, "create") + pedidosDe(m, "get")).toBe(0);
  });

  it("al cambiar de idioma, la lista de los aparatos cambia entera", async () => {
    const { getLang, setLang } = await import("../i18n");
    await preparando({ idioma: () => (getLang() === "en" ? "en" : "es") });
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    expect(filas()).toEqual(["Otra compu", "Otra compu", "Otra compu", "Otra compu"]);
    try {
      setLang("en");
      await calma(100);
      expect(filas()).toEqual(["Another computer", "Another computer", "Another computer", "Another computer"]);
      expect(armazon()?.querySelector(".ll-ya-no-uso")?.textContent).toBe("Remove");
    } finally {
      setLang("es");
    }
    await calma(100);
    expect(filas()).toHaveLength(4);
    expect(filas()[0]).toBe("Otra compu");
  });

  it("si después de sacar uno el servicio no contesta, tampoco dice que están llenos", async () => {
    const m = await recienSacado((m) => void (m.guion.estado = ["corte", "corte", "corte"]));
    expect(pantalla()).toBe("P0");
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("F3");
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(pedidosDe(m, "create")).toBe(1);
  });

  it("una lectura de antes de sacar que llega tarde no pisa a la nueva", async () => {
    const { m } = await preparando();
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    // Confirma, y vuelve a la lista con la baja en camino: esa lista se lee antes de que quede hecha, y su respuesta tarda.
    let bajar: () => void = () => undefined;
    let llegar: () => void = () => undefined;
    m.lento.perdida = new Promise<void>((r) => (bajar = r));
    m.entregar();
    await calma(20);
    m.lento.trasLeer = new Promise<void>((r) => (llegar = r));
    await tocar(boton(".cl-volver"));
    m.lento.trasLeer = null;
    bajar();
    await calma(200);
    expect(principal()?.textContent).toBe("Preparar este celular");
    llegar();
    await calma();
    await tocar(principal());
    expect(pantalla()).toBe("P0");
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P3");
  });

  it("si volvió a la lista con la baja en camino y sigue sin poder, dice cuándo en lugar de quedarse callado", async () => {
    const { m } = await preparando({
      dias: [90, 20, 10, 5],
      topesAlSacar: { activas: 3, puedeCrear: false, proximaEn: T0 + 10 * DIA },
      antes: (m) => {
        otro(m, "sacada-antes", 60);
        const ultima = [...m.llaves.entries()].at(-1);
        if (ultima) m.llaves.set(ultima[0], { ...ultima[1], estado: "perdida" });
      },
    });
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    m.entregar();
    boton(".cl-volver")?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("F4a");
    expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 10 días.");
  });

  it("si lo saca con la pantalla ya cerrada, la lista que ve se pone al día y ofrece preparar este", async () => {
    const { m } = await preparando();
    await tocar(principal());
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    m.entregar();
    boton(".cl-volver")?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("aparatos");
    expect(filas()).toHaveLength(3);
    expect(principal()?.textContent).toBe("Preparar este celular");
    await tocar(principal());
    expect(pantalla()).toBe("P0");
  });

  it("con tres preparados en el último mes no promete que sacar alcance: dice cuándo va a poder", async () => {
    const { m } = await preparando({ dias: [90, 20, 10, 5], autenticador: { falla: { get: "NotAllowedError" } } });
    await tocar(principal());
    expect(pantalla()).toBe("F4a");
    expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 10 días.");
    expect(armazon()?.textContent).not.toMatch(/Sacá uno|sacá uno/u);
    expect(principal()?.textContent).toBe("Usar mi llave");
    await tocar(principal());
    expect([principal()?.textContent, boton(".ll-medio"), boton(".ll-secundario")?.textContent]).toEqual(["Usar mi llave", null, "Sellar de otra forma"]);
    expect(pedidosDe(m, "create")).toBe(0);
  });

  it("con el tope del día dice cuándo, también a quien tiene un solo aparato, y su llave se puede usar", async () => {
    const { m } = await preparando({ dias: [1], topes: { puedeCrear: false, proximaEn: T0 + 20 * 3_600_000 } });
    await tocar(principal());
    expect(pantalla()).toBe("F4a");
    expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 20 horas.");
    expect(principal()?.textContent).toBe("Usar mi llave");
    expect(pedidosDe(m, "create") + pedidosDe(m, "get")).toBe(0);
  });

  it("si después de sacar uno sigue sin poder, lo dice en lugar de ofrecer Preparar", async () => {
    // Sacó otro antes: el servicio pudo perdonar una de las del mes, o no. No se promete.
    const { m } = await preparando({
      dias: [90, 20, 10, 5],
      topesAlSacar: { activas: 3, puedeCrear: false, proximaEn: T0 + 10 * DIA },
      antes: (m) => {
        otro(m, "sacada-antes", 60);
        const ultima = [...m.llaves.entries()].at(-1);
        if (ultima) m.llaves.set(ultima[0], { ...ultima[1], estado: "perdida" });
      },
    });
    await tocar(principal());
    expect(pantalla()).toBe("F4c");
    expect(armazon()?.textContent).toContain("Después te decimos si ya podés preparar este.");
    expect(armazon()?.textContent).not.toContain("y prepará este");
    await tocar(boton(".ll-medio"));
    await tocar(armazon()?.querySelector(".ll-ya-no-uso"));
    m.entregar();
    await calma(100);
    await tocar(principal());
    expect(pantalla()).toBe("F4a");
    expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 10 días.");
    expect(pedidosDe(m, "create")).toBe(0);
  });

  it("si el servicio no contesta, sigue como siempre: no crea a ciegas ni habla del tope", async () => {
    const { m } = await preparando({ guion: { estado: ["corte", "corte"] } });
    await tocar(principal());
    expect(pantalla()).toBe("F3");
    expect(pedidosDe(m, "create")).toBe(0);
    // Y cuando contesta, el toque siguiente lo dice.
    await tocar(principal());
    expect(pantalla()).toBe("F4c");
  });

  it("una creación a medias sigue: ya tiene su lugar", async () => {
    // El primer Preparar sale y su respuesta se corta. Al recargar, el servicio la cuenta y dice que están llenos.
    const { m } = await preparando({ topes: LIBRE, dias: [90, 80, 70], guion: { crear: ["corte"] } });
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P2");
    pantallaAbierta()?.cerrar();
    m.libro.topes = LLENO;
    const lp = m.recargada();
    lp.abrirAparato(m.acciones);
    await calma();
    await tocar(principal());
    // Pide Google porque la respuesta no llegó, y no habla de ningún tope. Con eso termina, sin otra llave.
    expect(pantalla()).toBe("F7");
    m.entregar();
    await calma();
    await tocar(principal());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(pedidosDe(m, "create")).toBe(1);
  });

  it("si en la lista falta la sesión, dice que hay que entrar, y al entrar vuelve a la lista", async () => {
    const { m } = await preparando();
    await tocar(principal());
    m.guion.estado = ["cortada"];
    await tocar(boton(".ll-medio"));
    const lugar = armazon()?.querySelector(".cl-pasos");
    expect(lugar?.querySelector(".ll-panel-aviso")?.textContent).toBe("Entrá de nuevo para ver tus aparatos.");
    expect(lugar?.querySelector(".ll-otra-vez")?.textContent).toBe("Entrar con Google");
    await tocar(lugar?.querySelector(".ll-otra-vez"));
    expect(pantalla()).toBe("buscar");
    m.entregar();
    await calma(100);
    expect(pantalla()).toBe("aparatos");
    expect(filas()).toHaveLength(4);
  });
});

describe("Salir en todos (#754)", () => {
  /** La lista de Tu cuenta, con el Salir de siempre. */
  async function enTuCuenta(o: OpcionesDelMundo = {}, conSalir = true) {
    const m = mundo(o);
    expect(guardarSesion("testnet", { sesion: SESION, vence: T0 + 43_200_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion)).toBe(true);
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    const salir = vi.fn();
    const estado = { momento: false };
    m.lp.pintarAparatos(lugar, m.acciones, { enElMomento: () => estado.momento, ...(conSalir ? { salir } : {}) });
    await calma();
    const b = (clase: string): HTMLButtonElement | null => {
      const x = lugar.querySelector<HTMLButtonElement>(clase);
      return x && !x.hidden && !x.closest("[hidden]") ? x : null;
    };
    const linea = (): string => lugar.querySelector(".ll-salir-todos p:not([hidden])")?.textContent ?? "";
    const cierres = (): number => m.pedidos.filter((p) => p.ruta === "cerrar-sesiones").length;
    const tocar = async (clase: string): Promise<void> => {
      expect(b(clase), clase).not.toBeNull();
      b(clase)?.dispatchEvent(clic());
      await calma();
    };
    return { m, lugar, salir, estado, b, linea, cierres, tocar };
  }

  afterEach(() => {
    pantallaAbierta()?.cerrar();
    dom.window.document.querySelectorAll("#pagina > div").forEach((x) => x.remove());
  });

  it("pregunta una vez, con Ahora no primero, y al confirmar cierra todas y sale por el Salir de siempre", async () => {
    const { salir, b, linea, cierres, tocar, lugar } = await enTuCuenta();
    expect(b(".ll-salir-abrir")?.textContent).toBe("Salir en todos");
    expect(linea()).toBe("");
    await tocar(".ll-salir-abrir");
    expect(linea()).toBe("Se cierra tu sesión de Prueba. Si perdiste uno, sacalo. Donde usás la cuenta de Mis dólares, seguís adentro.");
    expect(dom.window.document.activeElement?.textContent).toBe(linea());
    expect([...lugar.querySelectorAll<HTMLButtonElement>(".ll-salir-todos button")].filter((x) => !x.hidden).map((x) => x.textContent)).toEqual(["Ahora no", "Salir en todos"]);
    await tocar(".ll-salir-no");
    expect(dom.window.document.activeElement).toBe(b(".ll-salir-abrir"));
    expect(cierres()).toBe(0);
    await tocar(".ll-salir-abrir");
    await tocar(".ll-salir-si");
    expect(cierres()).toBe(1);
    expect(salir).toHaveBeenCalledTimes(1);
  });

  it("en un celular chico la pregunta y sus botones se traen a la vista, y lo que falló también", async () => {
    const { lugar, tocar } = await enTuCuenta({ guion: { "cerrar-sesiones": ["corte"] } });
    const caja = lugar.querySelector<HTMLElement>(".ll-salir-todos");
    const vistos: string[] = [];
    if (caja) caja.scrollIntoView = () => void vistos.push([...caja.children].filter((x) => !(x as HTMLElement).hidden).map((x) => x.textContent).join(", "));
    await tocar(".ll-salir-abrir");
    expect(vistos).toEqual(["Se cierra tu sesión de Prueba. Si perdiste uno, sacalo. Donde usás la cuenta de Mis dólares, seguís adentro., Ahora no, Salir en todos"]);
    await tocar(".ll-salir-si");
    expect(vistos).toHaveLength(2);
    expect(vistos[1]).toMatch(/^No pudimos conectarnos\..*Ahora no, Probar de nuevo$/u);
  });

  it("el código del error llega después y empuja los botones: se traen a la vista otra vez", async () => {
    let crecio = (): void => undefined;
    Object.assign(dom.window, { ResizeObserver: class { constructor(alCambiar: () => void) { crecio = alCambiar; } observe(): void {} } });
    try {
      const { lugar, tocar } = await enTuCuenta({ guion: { "cerrar-sesiones": ["corte"] } });
      const caja = lugar.querySelector<HTMLElement>(".ll-salir-todos");
      const traer = vi.fn();
      if (caja) caja.scrollIntoView = traer;
      // Al aparecer la lista nadie preguntó nada: no se mueve sola.
      crecio();
      expect(traer).not.toHaveBeenCalled();
      await tocar(".ll-salir-abrir");
      await tocar(".ll-salir-si");
      const antes = traer.mock.calls.length;
      crecio();
      expect(traer).toHaveBeenCalledTimes(antes + 1);
      await tocar(".ll-salir-no");
      crecio();
      expect(traer).toHaveBeenCalledTimes(antes + 1);
    } finally {
      Reflect.deleteProperty(dom.window, "ResizeObserver");
    }
  });

  it("si el servicio no contesta o falla, lo dice, no sale de acá y deja probar de nuevo", async () => {
    for (const caso of ["corte", "interno"]) {
      const { m, salir, b, linea, cierres, tocar, lugar } = await enTuCuenta({ guion: { "cerrar-sesiones": [caso] } });
      await tocar(".ll-salir-abrir");
      await tocar(".ll-salir-si");
      expect(salir, caso).not.toHaveBeenCalled();
      expect(linea(), caso).toMatch(/^No pudimos conectarnos\. Probá de nuevo en un momento\./u);
      expect(b(".ll-salir-si")?.textContent, caso).toBe("Probar de nuevo");
      // La sesión de acá sigue: no se cerró a medias.
      expect(m.pestana.datos.size, caso).toBeGreaterThan(0);
      await tocar(".ll-salir-si");
      expect(cierres(), caso).toBe(2);
      expect(salir, caso).toHaveBeenCalledTimes(1);
      lugar.remove();
    }
  });

  it("si la primera vez salió y la respuesta se perdió, el segundo toque termina de salir", async () => {
    const { salir, tocar } = await enTuCuenta({ guion: { "cerrar-sesiones": ["corte", "cortada"] } });
    await tocar(".ll-salir-abrir");
    await tocar(".ll-salir-si");
    await tocar(".ll-salir-si");
    expect(salir).toHaveBeenCalledTimes(1);
  });

  it("si la sesión de acá ya estaba cortada, no dice que salió en todos: pide entrar", async () => {
    const { salir, tocar, b, lugar } = await enTuCuenta({ guion: { "cerrar-sesiones": ["cortada"], estado: ["", "cortada"] } });
    await tocar(".ll-salir-abrir");
    await tocar(".ll-salir-si");
    expect(salir).not.toHaveBeenCalled();
    expect(lugar.querySelector(".ll-panel-aviso")?.textContent).toBe("Entrá de nuevo para ver tus aparatos.");
    expect(b(".ll-otra-vez")?.textContent).toBe("Entrar con Google");
    expect(b(".ll-salir-abrir")).toBeNull();
  });

  it("dos toques seguidos piden una sola vez, y si mientras tanto entró otra persona no la saca a ella", async () => {
    const { m, salir, b, cierres, tocar } = await enTuCuenta();
    let soltar: () => void = () => undefined;
    m.lento.cerrar = new Promise<void>((r) => (soltar = r));
    await tocar(".ll-salir-abrir");
    await tocar(".ll-salir-si");
    expect(b(".ll-salir-si")?.getAttribute("aria-busy")).toBe("true");
    expect(b(".ll-salir-no")).toBeNull();
    await tocar(".ll-salir-si");
    expect(cierres()).toBe(1);
    m.adentro.quien = BETO;
    soltar();
    await calma();
    expect(salir).not.toHaveBeenCalled();
  });

  it("si la respuesta llega con un sorteo empezado, no sale en el medio: sale cuando termina, y solo a quien lo pidió", async () => {
    // Vueltas de verdad, que no dependen del reloj cambiado.
    const vueltas = async (): Promise<void> => {
      for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
    };
    for (const quien of [ANA, BETO]) {
      const { m, salir, estado, tocar, lugar, cierres } = await enTuCuenta();
      let soltar: () => void = () => undefined;
      m.lento.cerrar = new Promise<void>((r) => (soltar = r));
      await tocar(".ll-salir-abrir");
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        lugar.querySelector<HTMLButtonElement>(".ll-salir-si")?.dispatchEvent(clic());
        await vueltas();
        expect(cierres()).toBe(1);
        // Cierra Tu cuenta y toca Sellar con el pedido en camino.
        lugar.remove();
        estado.momento = true;
        soltar();
        await vueltas();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(salir).not.toHaveBeenCalled();
        estado.momento = false;
        m.adentro.quien = quien;
        await vi.advanceTimersByTimeAsync(10_000);
        expect(salir).toHaveBeenCalledTimes(quien === ANA ? 1 : 0);
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it("con un sorteo sin terminar no está, y si empezó con la pregunta a la vista el toque no hace nada", async () => {
    const { estado, salir, b, cierres, tocar, lugar } = await enTuCuenta();
    await tocar(".ll-salir-abrir");
    estado.momento = true;
    await tocar(".ll-salir-si");
    expect(cierres()).toBe(0);
    expect(salir).not.toHaveBeenCalled();
    expect(b(".ll-salir-abrir")).toBeNull();
    expect(lugar.contains(dom.window.document.activeElement)).toBe(true);
  });

  it("sin el Salir de Tu cuenta no se ofrece, y si no se pudo leer la lista tampoco", async () => {
    expect((await enTuCuenta({}, false)).lugar.querySelector(".ll-salir-todos")).toBeNull();
    expect((await enTuCuenta({ guion: { estado: ["corte"] } })).b(".ll-salir-abrir")).toBeNull();
  });
});

describe("el permiso por horas (issue 850)", () => {
  beforeEach(() => vi.stubEnv("VITE_PERMISO", "1"));
  afterEach(() => vi.unstubAllEnvs());

  const secundario = (): HTMLButtonElement | null => armazon()?.querySelector<HTMLButtonElement>(".ll-secundario") ?? null;
  const pedidosDe = (m: Mundo, que: "get" | "create"): number => m.enElPedido.filter((p) => p.que === que).length;
  const selloDe = (m: Mundo, i: number): { auth: string } => JSON.parse(m.pedidos.filter((p) => p.ruta === "sellar")[i]?.cuerpo ?? "{}") as { auth: string };

  /** El aparato preparado, con la sesión en la pestaña y la herramienta abierta, sin el permiso todavía. */
  async function adentro(o: OpcionesDelMundo = {}): Promise<Mundo> {
    const m = mundo({ permiso: true, ...o });
    await hastaP3(m);
    await calma(100);
    pantallaAbierta()?.cerrar();
    return m;
  }

  /** Lo mismo, con el permiso ya dado. */
  async function conPermiso(o: OpcionesDelMundo = {}): Promise<Mundo> {
    const m = await adentro(o);
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    return m;
  }

  it("con la bandera apagada no existe: nadie pregunta nada, y se sella con la huella y sin sesión", async () => {
    vi.stubEnv("VITE_PERMISO", "");
    const m = await adentro();
    expect(m.lp.permiso).toBeUndefined();
    await m.lp.tocarSellar(LISTA, () => undefined);
    expect(pedidosDe(m, "get")).toBe(1);
    expect(m.pedidos.map((p) => p.ruta)).not.toContain("comprado");
    expect(m.conSesion).toEqual([{ ruta: "sellar", sesion: null }]);
  });

  const DE_SIEMPRE = "Con tu huella, tu cara o la clave del celular sabemos que sos vos. No sale de tu celular y no mueve tu dinero.";
  const DEL_EVENTO = "Ponés tu huella, tu cara o tu clave dos veces en todo el evento. No sale de tu celular ni mueve tu dinero.";
  /** La línea de Preparar, al llegar a ella en un aparato nuevo. */
  async function alPreparar(m: Mundo, acciones: Partial<AccionesDeLaPagina> = { alQuedarListo: () => undefined }): Promise<() => string | null | undefined> {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    m.lp.abrirAparato({ ...m.acciones, ...acciones });
    await calma();
    m.entregar();
    await calma();
    expect(pantalla()).toBe("P0");
    return () => armazon()?.querySelector(".cl-bajada")?.textContent;
  }

  it("en un aparato nuevo, Preparar dice que es todo para el evento: se le pregunta al servicio ahí mismo, antes de tener una cuenta", async () => {
    const m = mundo({ permiso: true });
    const linea = await alPreparar(m);
    await hasta(() => linea() === DEL_EVENTO);
    expect(m.pedidos.filter((p) => p.ruta === "comprado")).toHaveLength(1);
    // Lo que se probó en este navegador no dejó nada guardado.
    await hasta(() => m.cajon.size === 0);
  });

  it.each(["pausa", "corte", "colgado", "sin-lugar", "no-atiende"])("si el servicio no dice que lo atiende (%s), Preparar no promete nada", async (caso) => {
    const m = mundo({ permiso: true, guion: { comprado: [caso] } });
    const linea = await alPreparar(m);
    await hasta(() => m.pedidos.some((p) => p.ruta === "comprado"));
    await calma(60);
    expect(linea()).toBe(DE_SIEMPRE);
  });

  it("si otro día lo atendía y hoy no, la línea vuelve a la de siempre apenas se sabe", async () => {
    const m = mundo({ permiso: false });
    m.almacen.setItem(claveDeAtiendeElPermiso("testnet"), "1");
    const linea = await alPreparar(m);
    await hasta(() => linea() === DE_SIEMPRE);
    expect(m.almacen.getItem(claveDeAtiendeElPermiso("testnet"))).toBe("0");
  });

  it.each([
    ["de otro día", 24 * 3_600_000, false],
    ["de recién, al abrir la ventana de entrar", VIDA_DE_LO_QUE_DIJO_MS - 60_000, true],
  ] as const)("con el servicio lento, una respuesta %s alcanza o no para prometerlo", async (_cual, hace, promete) => {
    const m = mundo({ permiso: true, guion: { comprado: ["colgado"] } });
    anotarSiAtiendeElPermiso("testnet", true, m.almacen, m.reloj.t - hace);
    const linea = await alPreparar(m);
    await hasta(() => m.pedidos.some((p) => p.ruta === "comprado"));
    await calma(60);
    expect(linea()).toBe(promete ? DEL_EVENTO : DE_SIEMPRE);
    if (!promete) return;
    // Lo que se prometió se sostiene aunque la persona tarde, con su ventana abierta: sigue la segunda huella.
    m.reloj.t += 90_000;
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso");
  });

  it("en un navegador que no puede guardar esa llave, Preparar tampoco lo promete", async () => {
    const m = mundo({ permiso: true });
    m.cajonRoto.guardar = true;
    m.almacen.setItem(claveDeAtiendeElPermiso("testnet"), "1");
    const linea = await alPreparar(m);
    await hasta(() => linea() === DE_SIEMPRE);
    await calma(60);
    expect(linea()).toBe(DE_SIEMPRE);
  });

  it.each([
    ["con una lista que espera ser sellada", {}, {}],
    ["a quien sella con su cuenta de siempre", { usaLaCuentaDelProveedor: true }, { alQuedarListo: () => undefined }],
  ] as const)("%s, después de Preparar no sigue la otra huella, y la línea no la promete", async (_quien, o, acciones) => {
    const m = mundo({ permiso: true, ...o });
    m.almacen.setItem(claveDeAtiendeElPermiso("testnet"), "1");
    const linea = await alPreparar(m, acciones);
    await calma(60);
    expect(linea()).toBe(DE_SIEMPRE);
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).not.toBe("permiso");
  });

  it.each(["eligió confirmar en cada sorteo", "dijo Ahora no hace un rato"])("a quien %s, al preparar otra vez su aparato no se le abre la pantalla que pidió no ver, y la línea no la promete", async (que) => {
    const m = mundo({ permiso: true });
    const de = marcaPara(ANA.direccion) as string;
    if (que === "eligió confirmar en cada sorteo") m.almacen.setItem("tinkazo.llave.testnet.permiso-cada-sorteo", de);
    else m.almacen.setItem("tinkazo.llave.testnet.permiso-descanso", JSON.stringify({ desde: m.reloj.t - 3_600_000, dueno: de }));
    const listo = vi.fn();
    const linea = await alPreparar(m, { alQuedarListo: listo });
    await hasta(() => m.pedidos.some((p) => p.ruta === "comprado"));
    await calma(60);
    expect(linea()).toBe(DE_SIEMPRE);
    principal()?.dispatchEvent(clic());
    await hasta(() => listo.mock.calls.length > 0);
    await calma(60);
    expect(armazon()).toBeNull();
    expect(pedidosDe(m, "get")).toBe(0);
  });

  it("apenas el aparato queda listo sigue la pantalla de confirmar una vez, aunque la red tarde: lo espera ahí, con su salida, y son dos huellas", async () => {
    const m = mundo({ permiso: true, tiempos: { revisarOtraVezMs: 15 } });
    // La red deja de contestar justo cuando el aparato queda listo.
    const listo = vi.fn(() => void (m.rpcCaida.si = true));
    const linea = await alPreparar(m, { alQuedarListo: listo });
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso");
    expect(listo).toHaveBeenCalledTimes(1);
    await calma(60);
    expect(principal()?.textContent).toBe("Un momento");
    expect(principal()?.disabled).toBe(true);
    expect(secundario()?.textContent).toBe("Ahora no");
    // Para qué es la huella lo acaba de leer en Preparar: acá queda cuánto dura, y nada más.
    const dice = [...(armazon()?.querySelectorAll(".cl-bajada, .cl-nota") ?? [])].map((e) => e.textContent).filter(Boolean);
    expect(dice).toEqual([textoDelPermiso("llPmDuraCelular", "es")]);
    // Nunca sale sola: la segunda huella es de otro toque.
    expect([pedidosDe(m, "create"), pedidosDe(m, "get")]).toEqual([1, 0]);
    m.rpcCaida.si = false;
    await hasta(() => principal()?.textContent === "Confirmar que soy yo" && principal()?.disabled === false);
    expect(pedidosDe(m, "get")).toBe(0);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    expect(armazon()).toBeNull();
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect([pedidosDe(m, "create"), pedidosDe(m, "get")]).toEqual([1, 1]);
  });

  it("quien recién recibe sus primeros sorteos gratis al preparar, también", async () => {
    const m = mundo({ permiso: true, quedan: 0, regalo: "disponible" });
    const linea = await alPreparar(m);
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso" && principal()?.disabled === false);
  });

  it("si la red no contesta nunca, lo dice ahí, antes de la lista, y se puede probar de nuevo", async () => {
    const m = mundo({ permiso: true, tiempos: { revisarOtraVezMs: 15, topeDelPermisoMs: 80 } });
    const linea = await alPreparar(m, { alQuedarListo: () => void (m.rpcCaida.si = true) });
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(armazon()?.textContent).toContain("Confirmás que sos vos cuando sortees, como siempre.");
    m.rpcCaida.si = false;
    secundario()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso" && principal()?.disabled === false);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
  });

  it.each(["dijo que no salió", "todavía esperaba"])("si la pregunta nunca estuvo lista, cerrar (%s) no es un no: se sigue ofreciendo", async (como) => {
    const m = mundo({ permiso: true, tiempos: { revisarOtraVezMs: 15, ...(como === "todavía esperaba" ? {} : { topeDelPermisoMs: 80 }) } });
    const linea = await alPreparar(m, { alQuedarListo: () => void (m.rpcCaida.si = true) });
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === (como === "todavía esperaba" ? "permiso" : "permiso-no-salio"));
    (como === "todavía esperaba" ? secundario() : principal())?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    m.rpcCaida.si = false;
    await hasta(() => m.lp.permiso?.seOfrece() === true);
  });

  it.each(["la cuenta ya abrió todos los que puede", "el navegador no puede guardar la llave"])("si no hay nada que probar de nuevo (%s), lo dice sin hablar de una falla y deja seguir", async (caso) => {
    const lleno = caso.startsWith("la cuenta");
    const m = mundo({ permiso: true });
    const linea = await alPreparar(m, {
      alQuedarListo: () => {
        if (!lleno) return void (m.cajonRoto.guardar = true);
        for (const nacida of m.red.cuentas.values()) nacida.permisos = Array.from({ length: MAX_PERMISOS_ABIERTOS }, (_, i) => reglaDePermiso(fila, { regla: i + 1, llave: new Uint8Array(32).fill(i + 1), vence: 900_000 }));
      },
    });
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso-siempre");
    expect(armazon()?.textContent).toContain(textoDelPermiso(lleno ? "llPmLleno" : "llPmNoPuedeCelular", "es"));
    expect(armazon()?.textContent).not.toContain("no salió");
    expect(secundario()?.hidden ?? true).toBe(true);
    expect(principal()?.textContent).toBe("Seguir");
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
  });

  it("si se cierra mientras espera, no vuelve sola", async () => {
    const m = mundo({ permiso: true, tiempos: { revisarOtraVezMs: 15 } });
    const linea = await alPreparar(m, { alQuedarListo: () => void (m.rpcCaida.si = true) });
    await hasta(() => linea() === DEL_EVENTO);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso");
    secundario()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    m.rpcCaida.si = false;
    await calma(150);
    expect(armazon()).toBeNull();
    expect(m.pedidos.filter((p) => p.ruta === "permiso")).toEqual([]);
  });

  it("si al pedir la huella no aparece nada, el botón vuelve, el toque la pide de nuevo y el permiso se manda una sola vez", async () => {
    const m = await adentro({ tiempos: { sinVentanaMs: [5, 30] } });
    await m.lp.permiso?.pedir(m.acciones, () => true);
    m.colgar.get = true;
    principal()?.dispatchEvent(clic());
    expect(principal()?.disabled).toBe(true);
    await hasta(() => principal()?.textContent === "Probar de nuevo" && principal()?.disabled === false);
    expect(secundario()?.textContent).toBe("Ahora no");
    m.colgar.get = false;
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    // La de antes contesta tarde: ya no es de nadie.
    m.soltarColgados();
    await calma(60);
    expect(pedidosDe(m, "get")).toBe(2);
    expect(m.pedidos.filter((p) => p.ruta === "permiso")).toHaveLength(1);
    expect(armazon()).toBeNull();
  });

  it("con la bandera apagada, Preparar es la de siempre aunque el navegador recuerde que se atendía", async () => {
    vi.stubEnv("VITE_PERMISO", "");
    const m = mundo({ permiso: true });
    m.almacen.setItem(claveDeAtiendeElPermiso("testnet"), "1");
    const linea = await alPreparar(m);
    await calma(60);
    expect(linea()).toBe(DE_SIEMPRE);
    expect(m.pedidos.map((p) => p.ruta)).not.toContain("comprado");
  });

  it("si el servicio no lo atiende, no se ofrece y se sella con la huella", async () => {
    const m = await adentro({ permiso: false });
    expect(m.lp.permiso?.seOfrece()).toBe(false);
    await m.lp.tocarSellar(LISTA, () => undefined);
    expect(pedidosDe(m, "get")).toBe(1);
    expect(m.conSesion).toEqual([{ ruta: "sellar", sesion: null }]);
  });

  it("una pantalla dice para qué es, y recién su botón pide la huella, sin ningún pedido de red antes", async () => {
    const m = await adentro();
    expect(m.lp.permiso?.seOfrece()).toBe(true);
    await m.lp.permiso?.pedir(m.acciones, () => true);
    expect(pantalla()).toBe("permiso");
    expect(armazon()?.textContent).toContain("Con tu huella, tu cara o tu clave sabemos que sos vos. No sale de tu celular y no mueve tu dinero.");
    expect(armazon()?.textContent).toContain("Vale por 12 horas en este celular. Se corta si cerrás sesión.");
    expect(pedidosDe(m, "get")).toBe(0);
    const antesDelClic = m.red2.n;
    principal()?.dispatchEvent(clic());
    expect(m.enElPedido.at(-1)).toEqual({ que: "get", red: antesDelClic });
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    expect(armazon()).toBeNull();
    expect(m.lp.permiso?.seOfrece()).toBe(false);
  });

  it("con el permiso, sellar dos listas no pide nada, y cada sello lleva la sesión y la regla del permiso", async () => {
    const m = await conPermiso();
    const antesDeSellar = pedidosDe(m, "get");
    const grande = vi.fn();
    const toque = m.lp.tocarSellar(LISTA, () => undefined, undefined, grande);
    // La pantalla completa se pide en el mismo turno del toque.
    expect(grande).toHaveBeenCalledTimes(1);
    expect(await toque).toMatchObject({ tipo: "enviado" });
    expect(await m.lp.tocarSellar({ ...LISTA, huella: new Uint8Array(32).fill(8), huellaHex: "08".repeat(32) }, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
    expect(m.conSesion.filter((p) => p.ruta === "sellar")).toEqual(Array(2).fill({ ruta: "sellar", sesion: `Bearer ${SESION}` }));
    expect(reglaDeLaFirmaEnXdr(selloDe(m, 0).auth)).toBe(1);
  });

  it.each(["firma", "sesion"])("si el servicio no toma el permiso (%s), la huella no sale sin aviso: la pide el toque siguiente, y el sorteo sale", async (caso) => {
    const m = await conPermiso({ guion: { sellar: [caso] } });
    const antesDeSellar = pedidosDe(m, "get");
    const r = await m.lp.tocarSellar(LISTA, () => undefined);
    expect(r).toEqual({ tipo: "otro-toque" });
    expect(await m.lp.seguirSello(r as never, LISTA, async () => ({ estado: "no-se-sabe", error: null }))).toEqual({ tipo: "otro-toque" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
    // Nada salió: no queda ningún sello en duda, y desde acá la tecla vuelve a avisar.
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)).toBeNull();
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar + 1);
    // El segundo es otra firma, de la huella y sin sesión. Guardado queda solo ese.
    expect(m.conSesion.filter((p) => p.ruta === "sellar").map((p) => p.sesion)).toEqual([`Bearer ${SESION}`, null]);
    expect(reglaDeLaFirmaEnXdr(selloDe(m, 1).auth)).toBeNull();
    expect(pendienteDe("testnet", cuenta, LISTA.huellaHex, m.reloj.t, m.almacen)?.nonce).toBe(nonceDe(selloDe(m, 1).auth));
  });

  it("si la llave de este navegador no firma, no sale nada y el toque siguiente sella: el candado de la lista no queda tomado", async () => {
    expect(globalThis.navigator.locks).toBeDefined();
    const m = await conPermiso();
    const antesDeSellar = pedidosDe(m, "get");
    m.firmaRota.si = true;
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
    expect(m.conSesion.filter((p) => p.ruta === "sellar")).toEqual([]);
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar + 1);
  });

  it.each([
    ["el servicio lo apaga en medio del evento", "comprado", "no-atiende"],
    ["la sesión se cerró desde otro aparato", "estado", "cortada"],
  ] as const)("si %s, la tecla vuelve a avisar sola, antes del toque", async (_que, ruta, caso) => {
    const m = await conPermiso({ tiempos: { releerMs: 15 } });
    let pintadas = 0;
    m.lp.vigilar(() => DATOS_LLAVE, () => void pintadas++);
    await calma(100);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    m.guion[ruta] = [caso];
    pintadas = 0;
    m.reloj.t += VOLVER_A_MIRAR_MS;
    await hasta(() => m.lp.permiso?.sinHuella() === false && pintadas > 0);
    m.lp.vigilar(() => null, () => undefined);
  });

  it("si no se sabe si salió, nunca firma otra: sigue como cualquier sello en duda", async () => {
    const m = await conPermiso({ guion: { sellar: ["corte"], sello: ["corte-sello"] } });
    const antesDeSellar = pedidosDe(m, "get");
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "incierto" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
    // El toque siguiente pregunta por ese mismo sello.
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "sellado", sorteo: "42" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(1);
  });

  it("sin sorteos o con otro rechazo que no es del permiso, no pide la huella: diría lo mismo", async () => {
    const m = await conPermiso({ guion: { sellar: ["sin-sorteos"] } });
    const antesDeSellar = pedidosDe(m, "get");
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "rechazado", motivo: "sin-sorteos" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
  });

  it("vencido, o sin la sesión, la tecla vuelve a avisar y se sella con la huella", async () => {
    const m = await conPermiso();
    m.pestana.removeItem("tinkazo.llave.testnet.sesion");
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    guardarSesion("testnet", { sesion: SESION, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    m.red.ultimoLedger += VIDA_DEL_PERMISO_LEDGERS;
    m.reloj.t += 61_000;
    m.lp.tocarSellar(LISTA, () => undefined);
    await calma(100);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    expect(m.lp.permiso?.seOfrece()).toBe(true);
    const antesDeSellar = pedidosDe(m, "get");
    await m.lp.tocarSellar(LISTA, () => undefined);
    expect(pedidosDe(m, "get")).toBe(antesDeSellar + 1);
    // Al darlo otra vez se renueva la misma regla: no abre otra.
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.pedidos.filter((p) => p.ruta === "permiso").length === 2);
    const func = xdr.HostFunction.fromXdr((JSON.parse(m.pedidos.filter((p) => p.ruta === "permiso")[1]?.cuerpo ?? "{}") as { func: string }).func, "base64");
    if (func.type !== "hostFunctionTypeInvokeContract") throw new Error("otra función");
    expect(String(func.invokeContract.functionName)).toBe("update_context_rule_valid_until");
  });

  it("sin sorteos para usar no se le pide la huella para nada, y cuando los tiene se ofrece", async () => {
    const m = await adentro();
    m.libro.quedan = 0;
    await m.lp.refrescarMisCuentas();
    expect(m.lp.permiso?.seOfrece()).toBe(false);
    expect(await m.lp.permiso?.pedir(m.acciones, () => true)).toBe(false);
    expect(armazon()).toBeNull();
    m.libro.quedan = 3;
    m.reloj.t += 61_000;
    expect(m.lp.permiso?.seOfrece()).toBe(true);
    expect(await m.lp.permiso?.pedir(m.acciones, () => true)).toBe(true);
    expect(pantalla()).toBe("permiso");
  });

  it("Ahora no la cierra, no se abre sola otra vez, y todo sigue con la huella", async () => {
    const m = await adentro();
    await m.lp.permiso?.pedir(m.acciones, () => true);
    expect(secundario()?.textContent).toBe("Ahora no");
    secundario()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(m.lp.permiso?.seOfrece()).toBe(false);
    expect(m.recargada().permiso?.seOfrece()).toBe(false);
    m.reloj.t += 13 * 3_600_000;
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    expect(m.lp.permiso?.seOfrece()).toBe(true);
  });

  it("si cierra la ventana del sistema, o el servicio no lo abre, dice que no pasa nada y se puede seguir", async () => {
    const m = await adentro({ guion: { permiso: ["lleno"] } });
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(principal()?.textContent).toBe("Seguir");
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
  });

  it("si mientras nacía la llave la persona empezó otra cosa, la pantalla no se abre", async () => {
    const m = await adentro();
    await m.lp.permiso?.pedir(m.acciones, () => false);
    expect(armazon()).toBeNull();
  });

  it("en Tu cuenta dice hasta qué hora, y un toque lo corta en este aparato, sin mandar nada", async () => {
    const m = await conPermiso();
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    m.lp.pintarAparatos(lugar, m.acciones);
    const linea = lugar.querySelector<HTMLElement>(".ll-panel-permiso");
    const boton = lugar.querySelector<HTMLButtonElement>(".ll-permiso");
    expect(linea?.textContent).toMatch(/^Sorteás sin volver a confirmar hasta las \d\d:\d\d( de mañana)?\.$/);
    expect(boton?.textContent).toBe("Volver a confirmar en cada sorteo");
    const antesDelToque = m.pedidos.length;
    boton?.dispatchEvent(clic());
    await calma();
    expect(linea?.textContent).toBe("Listo. Desde ahora confirmás en cada sorteo.");
    expect(boton?.hidden).toBe(true);
    expect(m.cajon.size).toBe(0);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    expect(m.pedidos.slice(antesDelToque).map((p) => p.ruta).filter((r) => r !== "estado")).toEqual([]);
    lugar.remove();
  });

  it("quien elige confirmar en cada sorteo no lo ve ofrecido otra vez, ni al abrir de nuevo otro día, hasta que lo pide ahí mismo", async () => {
    const m = await conPermiso();
    const panel = (lp: LlaveDeLaPagina): { lugar: HTMLElement; boton: () => HTMLButtonElement | null } => {
      const lugar = dom.window.document.createElement("div");
      dom.window.document.body.append(lugar);
      lp.pintarAparatos(lugar, m.acciones);
      return { lugar, boton: () => lugar.querySelector<HTMLButtonElement>(".ll-permiso") };
    };
    const antes = panel(m.lp);
    antes.boton()?.dispatchEvent(clic());
    await hasta(() => m.cajon.size === 0);
    antes.lugar.remove();
    m.reloj.t += 13 * 3_600_000;
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    const lp = m.recargada();
    const ahi = panel(lp);
    await hasta(() => ahi.boton()?.hidden === false);
    expect(ahi.boton()?.textContent).toBe("Confirmar una sola vez");
    expect(lp.permiso?.seOfrece()).toBe(false);
    ahi.boton()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso");
    principal()?.dispatchEvent(clic());
    await hasta(() => lp.permiso?.sinHuella() === true);
    expect(m.almacen.getItem("tinkazo.llave.testnet.permiso-cada-sorteo")).toBeNull();
    ahi.lugar.remove();
  });

  it("con un sorteo sin terminar, Tu cuenta no ofrece pedirlo, y si empezó con la lista a la vista el botón se va", async () => {
    const m = await adentro();
    let enSorteo = true;
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    const boton = (): HTMLButtonElement | null => lugar.querySelector<HTMLButtonElement>(".ll-permiso");
    m.lp.pintarAparatos(lugar, m.acciones, { enElMomento: () => enSorteo });
    expect(boton()?.hidden).toBe(true);
    enSorteo = false;
    m.lp.pintarAparatos(lugar, m.acciones, { enElMomento: () => enSorteo });
    expect(boton()?.hidden).toBe(false);
    expect(boton()?.textContent).toBe(textoDelPermiso("llPmPedir", "es"));
    enSorteo = true;
    boton()?.dispatchEvent(clic());
    await calma();
    expect(armazon()).toBeNull();
    expect(boton()?.hidden).toBe(true);
    expect(dom.window.document.activeElement).toBe(lugar.querySelector(".ll-aparatos"));
    lugar.remove();
  });

  it.each(["corte", "pausa"])("si la pregunta al servicio no llegó a contestarse (%s), se repite: el permiso no queda perdido hasta recargar", async (caso) => {
    const m = await conPermiso({ tiempos: { releerMs: 15 } });
    m.guion.comprado = [caso];
    // Este navegador no recuerda qué dijo la última vez.
    m.almacen.removeItem(claveDeAtiendeElPermiso("testnet"));
    const antes = m.pedidos.filter((p) => p.ruta === "comprado").length;
    const preguntas = (): number => m.pedidos.filter((p) => p.ruta === "comprado").length - antes;
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => preguntas() === 1);
    await calma(100);
    // Sin saberlo se sella con la huella, y no se vuelve a preguntar en el acto.
    expect(lp.permiso?.sinHuella()).toBe(false);
    expect(preguntas()).toBe(1);
    m.reloj.t += PAUSA_PARA_PREGUNTAR_MS;
    await hasta(() => lp.permiso?.sinHuella() === true);
    expect(preguntas()).toBe(2);
  });

  it("cortarlo en una pestaña lo corta en las otras en el acto, también si el navegador no lo pudo borrar", async () => {
    for (const noBorra of [false, true]) {
      const m = await conPermiso({ semilla: `corta-${noBorra}` });
      const otra = m.recargada();
      await hasta(() => (otra.vigilar(() => DATOS_LLAVE, () => undefined), otra.permiso?.sinHuella() === true));
      m.cajonRoto.borrar = noBorra;
      const lugar = dom.window.document.createElement("div");
      dom.window.document.body.append(lugar);
      m.lp.pintarAparatos(lugar, m.acciones);
      lugar.querySelector<HTMLButtonElement>(".ll-permiso")?.dispatchEvent(clic());
      expect(otra.permiso?.sinHuella()).toBe(false);
      await calma();
      expect(lugar.querySelector(".ll-panel-permiso")?.textContent).toBe(textoDelPermiso("llPmQuitado", "es"));
      // Tampoco vuelve al recargar, aunque la llave siga guardada.
      const despues = m.recargada();
      despues.vigilar(() => DATOS_LLAVE, () => undefined);
      await calma(200);
      expect(despues.permiso?.sinHuella()).toBe(false);
      lugar.remove();
    }
  });

  it("si no se pudo cortar de ninguna forma, no dice Listo y el botón sigue ahí", async () => {
    const m = await conPermiso({ noGuarda: (k) => k.endsWith("permiso-cortados") });
    m.cajonRoto.borrar = true;
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    m.lp.pintarAparatos(lugar, m.acciones);
    const boton = lugar.querySelector<HTMLButtonElement>(".ll-permiso");
    boton?.dispatchEvent(clic());
    await calma();
    expect(lugar.querySelector(".ll-panel-permiso")?.textContent).toBe(textoDelPermiso("llPmNoSeQuito", "es"));
    expect(boton?.hidden).toBe(false);
    expect(boton?.textContent).toBe(textoDelPermiso("llPmQuitar", "es"));
    lugar.remove();
  });

  it("la pestaña que ya estaba abierta se entera de que otra lo dio, y tampoco pide la huella al sortear", async () => {
    const m = await adentro();
    const otra = m.recargada();
    otra.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => otra.permiso?.seOfrece() === true);
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    expect(otra.permiso?.sinHuella()).toBe(false);
    // Lo que avisa el almacén a las demás pestañas.
    otra.permiso?.enOtraPestana();
    await hasta(() => otra.permiso?.sinHuella() === true);
    otra.vigilar(() => null, () => undefined);
  });

  it("si otra pestaña ya lo dio, esta usa esa llave: no la pisa ni gasta otro de los permisos de la cuenta", async () => {
    const m = await adentro();
    const otra = m.recargada();
    otra.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => otra.permiso?.seOfrece() === true);
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    const guardada = [...m.cajon.values()];
    expect(await otra.permiso?.pedir(m.acciones, () => true)).toBe(false);
    expect(armazon()).toBeNull();
    expect([...m.cajon.values()]).toEqual(guardada);
    otra.permiso?.enOtraPestana();
    await hasta(() => otra.permiso?.sinHuella() === true);
    expect(m.pedidos.filter((p) => p.ruta === "permiso")).toHaveLength(1);
  });

  it("si este navegador no puede guardarlo, el botón de Tu cuenta no queda mudo: lo dice en su lugar, con el foco ahí", async () => {
    const m = await adentro();
    m.cajonRoto.guardar = true;
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    m.lp.pintarAparatos(lugar, m.acciones);
    const linea = lugar.querySelector<HTMLElement>(".ll-panel-permiso");
    const boton = lugar.querySelector<HTMLButtonElement>(".ll-permiso");
    expect(boton?.hidden).toBe(false);
    boton?.dispatchEvent(clic());
    // Mientras lo prepara lo dice, y otro toque no junta otro pedido.
    expect(boton?.textContent).toBe(textoDelPermiso("llPmMomento", "es"));
    expect(boton?.getAttribute("aria-disabled")).toBe("true");
    boton?.dispatchEvent(clic());
    await hasta(() => linea?.textContent === textoDelPermiso("llPmNoPuedeCelular", "es"));
    expect(boton?.hidden).toBe(true);
    expect(dom.window.document.activeElement).toBe(linea);
    expect(armazon()).toBeNull();
    expect(m.lp.permiso?.seOfrece()).toBe(false);
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    lugar.remove();
  });

  it("cuando la cuenta ya no puede abrir otro, Tu cuenta lo dice en lugar de callarse", async () => {
    const m = await conPermiso();
    const cuenta = m.lp.cuentaDeEsteAparato()?.cuenta ?? "";
    const nacida = m.red.cuentas.get(cuenta);
    while (nacida?.permisos && nacida.permisos.length < MAX_PERMISOS_ABIERTOS) nacida.permisos.push(reglaDePermiso(fila, { regla: nacida.permisos.length + 1, llave: new Uint8Array(32).fill(nacida.permisos.length), vence: 900_000 }));
    m.cajon.clear();
    const lp = m.recargada();
    const lugar = dom.window.document.createElement("div");
    dom.window.document.body.append(lugar);
    lp.pintarAparatos(lugar, m.acciones);
    await hasta(() => lugar.querySelector(".ll-panel-permiso")?.textContent === textoDelPermiso("llPmLleno", "es"));
    expect(lugar.querySelector<HTMLButtonElement>(".ll-permiso")?.hidden).toBe(true);
    lugar.remove();
  });

  /** El reloj y la red avanzan estos ledgers, y la página vuelve a leer la cuenta. */
  async function pasan(m: Mundo, ledgers: number): Promise<void> {
    m.red.ultimoLedger += ledgers;
    m.reloj.t += ledgers * 5_000;
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    void m.lp.tocarSellar(LISTA, () => undefined, undefined, undefined, true);
    await calma(200);
  }

  it("si la tecla no avisó la huella y en el toque el permiso ya no está, no la pide: la avisa y la pide el toque siguiente", async () => {
    const m = await conPermiso();
    const antesDeSellar = pedidosDe(m, "get");
    // Se cortó justo entre la pintada y el toque.
    m.almacen.setItem("tinkazo.llave.testnet.permiso-cortados", JSON.stringify([aBase64url((([...m.cajon.values()][0]) as { publica: Uint8Array }).publica)]));
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    const grande = vi.fn();
    expect(await m.lp.tocarSellar(LISTA, () => undefined, undefined, grande, true)).toEqual({ tipo: "otro-toque" });
    expect(grande).not.toHaveBeenCalled();
    expect(pedidosDe(m, "get")).toBe(antesDeSellar);
    expect(m.conSesion.filter((p) => p.ruta === "sellar")).toEqual([]);
    // El toque siguiente, ya avisado, la pide.
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antesDeSellar + 1);
  });

  it("al abrir se ofrece renovarlo si lo que queda no cubre un evento largo, y con seis horas o más no", async () => {
    const m = await conPermiso();
    await pasan(m, VIDA_DEL_PERMISO_LEDGERS - 4_330);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    expect(m.lp.permiso?.seOfrece()).toBe(false);
    await pasan(m, 20);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    expect(m.lp.permiso?.seOfrece()).toBe(true);
    // Renovado antes de vencer, la página lo sabe enseguida: no espera a que venza el de antes para volver a leer.
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.pedidos.filter((p) => p.ruta === "permiso").length === 2);
    await hasta(() => m.lp.permiso?.seOfrece() === false);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
  });

  it("si la sesión se cierra con la ventana de la huella abierta, el permiso no se manda", async () => {
    const m = await adentro();
    await m.lp.permiso?.pedir(m.acciones, () => true);
    m.colgar.get = true;
    principal()?.dispatchEvent(clic());
    olvidarSesiones(m.pestana);
    guardarSesion("testnet", { sesion: SESION, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    m.soltarColgados();
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(m.pedidos.filter((p) => p.ruta === "permiso")).toEqual([]);
  });

  it("con el permiso apagado por el servicio, o rechazado una vez, Tu cuenta igual deja cortarlo", async () => {
    for (const como of ["apagado", "rechazado"] as const) {
      const m = await conPermiso({ semilla: `cortable-${como}`, tiempos: { releerMs: 15 }, ...(como === "rechazado" ? { guion: { sellar: ["firma"] } } : {}) });
      if (como === "rechazado") expect(await m.lp.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
      else {
        m.lp.vigilar(() => DATOS_LLAVE, () => undefined);
        m.guion.comprado = ["no-atiende"];
        m.reloj.t += VOLVER_A_MIRAR_MS;
        await hasta(() => m.lp.permiso?.sinHuella() === false);
        m.lp.vigilar(() => null, () => undefined);
      }
      expect(m.lp.permiso?.sinHuella()).toBe(false);
      const lugar = dom.window.document.createElement("div");
      dom.window.document.body.append(lugar);
      m.lp.pintarAparatos(lugar, m.acciones);
      const linea = lugar.querySelector<HTMLElement>(".ll-panel-permiso");
      const boton = lugar.querySelector<HTMLButtonElement>(".ll-permiso");
      expect(linea?.textContent, como).toBe(textoDelPermiso("llPmPausa", "es"));
      expect(boton?.hidden, como).toBe(false);
      expect(boton?.textContent, como).toBe(textoDelPermiso("llPmQuitar", "es"));
      boton?.dispatchEvent(clic());
      await calma();
      expect(m.cajon.size, como).toBe(0);
      expect(linea?.textContent, como).toBe(textoDelPermiso("llPmQuitado", "es"));
      lugar.remove();
    }
  });

  it("si cambió el contrato del sorteo, el permiso de antes no se usa y se ofrece uno nuevo, con la misma llave", async () => {
    const m = await conPermiso();
    const nacida = m.red.cuentas.get(m.lp.cuentaDeEsteAparato()?.cuenta ?? "");
    const vieja = leerReglaDePermiso(nacida?.permisos?.[0] ?? "", 1, fila);
    if (!nacida || !("permiso" in vieja)) throw new Error("sin permiso");
    nacida.permisos = [reglaDePermiso({ ...fila, contrato: fila.otrosContratos[0] as string }, vieja.permiso)];
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.seOfrece() === true);
    expect(lp.permiso?.sinHuella()).toBe(false);
    await lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => lp.permiso?.sinHuella() === true);
    expect(nacida.permisos).toHaveLength(2);
    expect(leerReglaDePermiso(nacida.permisos[1] ?? "", 2, fila)).toMatchObject({ permiso: { regla: 2, llave: vieja.permiso.llave } });
  });

  it("al cerrar la sesión lo que quedaba en memoria no sirve más, aunque vuelva a entrar la misma persona", async () => {
    const m = await conPermiso();
    olvidarSesiones(m.pestana);
    m.cajon.clear();
    guardarSesion("testnet", { sesion: SESION, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
  });

  /** Cierra la sesión como el sitio, y vuelve a entrar la misma persona. */
  function salirYEntrar(m: Mundo): void {
    m.reloj.t += 1_000;
    m.almacen.setItem(claveDelPermisoCerrado("testnet"), String(m.reloj.t));
    olvidarSesiones(m.pestana);
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    m.reloj.t += 1_000;
  }

  it("al volver a entrar confirma una vez y se renueva el mismo permiso: cerrar sesión no gasta otro de los pocos que tiene la cuenta", async () => {
    const m = await conPermiso();
    const llaves = [...m.cajon.values()];
    for (const vez of [1, 2, 3]) {
      salirYEntrar(m);
      // Con la llave guardada todavía, no sella sin preguntar: hace falta confirmar otra vez.
      const lp = m.recargada();
      lp.vigilar(() => DATOS_LLAVE, () => undefined);
      await hasta(() => lp.permiso?.seOfrece() === true);
      expect(lp.permiso?.sinHuella(), `vez ${vez}`).toBe(false);
      const antes = pedidosDe(m, "get");
      await lp.permiso?.pedir(m.acciones, () => true);
      principal()?.dispatchEvent(clic());
      await hasta(() => lp.permiso?.sinHuella() === true);
      expect(pedidosDe(m, "get")).toBe(antes + 1);
      lp.vigilar(() => null, () => undefined);
    }
    expect([...m.cajon.values()]).toEqual(llaves);
    expect(m.red.cuentas.get(m.lp.cuentaDeEsteAparato()?.cuenta ?? "")?.permisos).toHaveLength(1);
  });

  it("quien sale y vuelve a entrar sin recargar la página puede confirmar enseguida: no espera a la próxima lectura de la red, tampoco sin una lista", async () => {
    const m = await conPermiso({ tiempos: { releerMs: 600_000 } });
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.sinHuella() === true);
    await calma();
    expect(lp.permiso?.seOfrece()).toBe(false);
    lp.vigilar(() => null, () => undefined);
    salirYEntrar(m);
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.seOfrece() === true);
    expect(lp.permiso?.sinHuella()).toBe(false);
    lp.vigilar(() => null, () => undefined);
  });

  it.each(["al leer el estado", "al sellar", "al sacar otro aparato desde acá"])("si las sesiones se cortaron (%s), al volver a entrar no se sella sin confirmar", async (donde) => {
    const m = await conPermiso({ ...(donde === "al sellar" ? { guion: { sellar: ["sesion"] } } : {}) });
    if (donde === "al leer el estado") {
      m.guion.estado = ["cortada"];
      expect(await m.lp.refrescarMisCuentas()).toBe(false);
    } else if (donde === "al sellar") {
      m.guion.estado = ["corte", "corte", "corte"];
      expect(await m.lp.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
    } else {
      otraLlave(m, "compu");
      const lugar = dom.window.document.createElement("div");
      dom.window.document.body.append(lugar);
      m.lp.pintarAparatos(lugar, m.acciones);
      await calma();
      [...lugar.querySelectorAll<HTMLButtonElement>(".ll-ya-no-uso")].at(-1)?.dispatchEvent(clic());
      await calma();
      m.entregar();
      await calma();
      expect(pantalla()).toBe("ya-no-usa-hecho");
      pantallaAbierta()?.cerrar();
      lugar.remove();
    }
    guardarSesion("testnet", { sesion: `${SESION.slice(0, -43)}${"n".repeat(43)}`, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.seOfrece() === true);
    expect([m.lp.permiso?.sinHuella(), lp.permiso?.sinHuella()]).toEqual([false, false]);
    lp.vigilar(() => null, () => undefined);
  });

  it.each([
    ["en esta pestaña", ""],
    ["en otra pestaña", ""],
    ["en esta pestaña, sin saber si entró", "entro-sin-avisar"],
    ["en otra pestaña, sin saber si entró", "entro-sin-avisar"],
  ])("si la persona sale mientras el permiso se está guardando (%s), al volver a entrar no se sella sin confirmar", async (donde, caso) => {
    const m = await adentro({ guion: { permiso: [caso] }, tiempos: { esperasDelPermisoMs: [0, 1] } });
    const listo = vi.fn();
    await m.lp.permiso?.pedir({ ...m.acciones, alDarElPermiso: listo }, () => true);
    let contestar = (): void => undefined;
    m.lento.permiso = new Promise((r) => (contestar = r));
    principal()?.dispatchEvent(clic());
    await hasta(() => m.pedidos.some((p) => p.ruta === "permiso"));
    // Sale con el pedido en camino. En otra pestaña, a esta solo le llega la marca del almacén.
    m.reloj.t += 1_000;
    m.almacen.setItem(claveDelPermisoCerrado("testnet"), String(m.reloj.t));
    if (donde.startsWith("en esta")) olvidarSesiones(m.pestana);
    m.reloj.t += 1_000;
    contestar();
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(listo).not.toHaveBeenCalled();
    pantallaAbierta()?.cerrar();
    // Vuelve a entrar: el permiso está en la cuenta y la llave en el navegador, y hace falta confirmar.
    m.almacen.removeItem("tinkazo.llave.testnet.permiso-descanso");
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.seOfrece() === true);
    expect([m.lp.permiso?.sinHuella(), lp.permiso?.sinHuella()]).toEqual([false, false]);
    expect(m.red.cuentas.get(m.lp.cuentaDeEsteAparato()?.cuenta ?? "")?.permisos).toHaveLength(1);
    lp.vigilar(() => null, () => undefined);
  });

  it.each(["al leer el estado", "al sellar"])("una pestaña que se entera tarde de que cortaron su sesión (%s) no apaga lo que ya se confirmó en otra con una más nueva", async (donde) => {
    const m = await adentro();
    // La otra pestaña quedó con la sesión de antes, con su permiso dado.
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    const vieja = m.pestana.getItem(claveDe("testnet", "sesion")) as string;
    const suya = almacen();
    suya.setItem(claveDe("testnet", "sesion"), vieja);
    const otra = m.otraPestana(suya);
    otra.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => otra.permiso?.sinHuella() === true);
    // Cortaron todo desde otro aparato, y acá ya volvió a entrar y a confirmar.
    m.reloj.t += 1_000;
    m.almacen.setItem(claveDelPermisoCerrado("testnet"), String(m.reloj.t));
    guardarSesion("testnet", { sesion: `${SESION.slice(0, -43)}${"n".repeat(43)}`, vence: (JSON.parse(vieja) as { vence: number }).vence + 1_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    m.reloj.t += 1_000;
    await hasta(() => m.lp.permiso?.seOfrece() === true);
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    // Recién ahora la otra se entera.
    m.reloj.t += 1_000;
    if (donde === "al leer el estado") {
      m.guion.estado = ["cortada"];
      expect(await otra.refrescarMisCuentas()).toBe(false);
    } else {
      m.guion.estado = ["corte", "corte", "corte"];
      m.guion.sellar = ["sesion"];
      expect(await otra.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
    }
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    // Y si la que cortan es la nueva, también se va.
    m.guion.estado = ["cortada"];
    expect(await m.lp.refrescarMisCuentas()).toBe(false);
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    otra.vigilar(() => null, () => undefined);
  });

  it("si el servicio dice que se confirmó antes de un corte del que acá nadie se enteró, se ofrece confirmar en el acto, y eso alcanza", async () => {
    const m = await conPermiso({ guion: { sellar: ["cortado"] } });
    // Ya entró otra vez, con una sesión que nadie cortó.
    guardarSesion("testnet", { sesion: `${SESION.slice(0, -43)}${"n".repeat(43)}`, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    m.reloj.t += 1_000;
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
    expect([m.lp.permiso?.sinHuella(), m.lp.permiso?.seOfrece()]).toEqual([false, true]);
    m.reloj.t += 1_000;
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    const antes = pedidosDe(m, "get");
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antes);
  });

  it("un pedido que llega al servicio sin ninguna sesión no es un corte: lo confirmado sigue", async () => {
    const m = await conPermiso();
    m.guion.estado = ["sin-sesion"];
    expect(await m.lp.refrescarMisCuentas()).toBe(false);
    guardarSesion("testnet", { sesion: `${SESION.slice(0, -43)}${"n".repeat(43)}`, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    await hasta(() => m.lp.permiso?.sinHuella() === true);
  });

  it("si la sesión se venció, al volver a entrar el permiso sigue sirviendo: no se pide otra huella", async () => {
    const m = await conPermiso({ guion: { sellar: ["sesion-vencida"] } });
    // El servicio no contesta si la sesión sigue: con esa misma no se vuelve a probar, por más que pase un rato.
    m.guion.estado = ["corte", "corte", "corte", "corte"];
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toEqual({ tipo: "otro-toque" });
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    m.reloj.t += PAUSA_TRAS_UN_RECHAZO_MS + 1_000;
    void m.lp.tocarSellar(LISTA, () => undefined, undefined, undefined, true);
    await calma(100);
    expect(m.lp.estadoDelBoton()).toBe("listo");
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    guardarSesion("testnet", { sesion: `${SESION.slice(0, -43)}${"n".repeat(43)}`, vence: T0 + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    // Mientras lee otra vez la llave de este navegador la tecla dice Revisando, y después sella sin preguntar.
    await hasta(() => m.lp.estadoDelBoton() === "listo" && m.lp.permiso?.sinHuella() === true);
  });

  it("un rechazo suelto pasa en un minuto, y dos seguidos lo dejan de usar en esta página", async () => {
    const m = await conPermiso({ guion: { sellar: ["firma", "", "firma", "firma"] } });
    const sellar = async (n: number): Promise<unknown> => m.lp.tocarSellar({ ...LISTA, huella: new Uint8Array(32).fill(n), huellaHex: n.toString(16).padStart(2, "0").repeat(32) }, () => undefined);
    /** Pasa ese rato, con la lectura de la red al día. */
    const pasa = async (ms: number): Promise<void> => {
      m.reloj.t += ms;
      void m.lp.tocarSellar(LISTA, () => undefined, undefined, undefined, true);
      await calma(100);
    };
    expect(await sellar(1)).toEqual({ tipo: "otro-toque" });
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    await pasa(PAUSA_TRAS_UN_RECHAZO_MS + 1_000);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    // Sale, así que el rechazo de antes era pasajero: el que sigue vuelve a ser el primero.
    expect(await sellar(2)).toMatchObject({ tipo: "enviado" });
    expect(await sellar(3)).toEqual({ tipo: "otro-toque" });
    await pasa(PAUSA_TRAS_UN_RECHAZO_MS + 1_000);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    expect(await sellar(4)).toEqual({ tipo: "otro-toque" });
    await pasa(PAUSA_TRAS_UN_RECHAZO_MS * 10);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
  });

  it("si no se sabe si el permiso entró, lo dice la cuenta: si está, dice Listo y se usa", async () => {
    const m = await adentro({ guion: { permiso: ["entro-sin-avisar"] } });
    const listo = vi.fn();
    await m.lp.permiso?.pedir({ ...m.acciones, alDarElPermiso: listo }, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => listo.mock.calls.length === 1);
    expect(armazon()).toBeNull();
    expect(m.lp.permiso?.sinHuella()).toBe(true);
  });

  it("si no aparece, dice que confirma en cada sorteo, y es verdad aunque entre después", async () => {
    const m = await adentro({ guion: { permiso: ["no-llego"] }, tiempos: { esperasDelPermisoMs: [0, 1] } });
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(armazon()?.textContent).toContain(textoDelPermiso("llPmNoLinea", "es"));
    // Entra tarde, con la llave que quedó en este navegador.
    const pide = JSON.parse(m.pedidos.filter((p) => p.ruta === "permiso")[0]?.cuerpo ?? "{}") as { cuenta: string; func: string };
    const func = xdr.HostFunction.fromXdr(pide.func, "base64");
    const leido = func.type === "hostFunctionTypeInvokeContract" ? leerLlamadaDePermiso(fila, pide.cuenta, func.invokeContract) : null;
    if (leido?.que !== "abrir") throw new Error("no abre");
    const nacida = m.red.cuentas.get(pide.cuenta);
    if (nacida) nacida.permisos = [reglaDePermiso(fila, { regla: 1, llave: leido.llave, vence: leido.hasta })];
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.estadoDelBoton() === "listo");
    await calma(200);
    expect(lp.permiso?.sinHuella()).toBe(false);
    lp.vigilar(() => null, () => undefined);
  });

  it("al renovar, si no sale y el de antes todavía vale, dice hasta qué hora: no que confirma en cada sorteo", async () => {
    const m = await conPermiso();
    await pasan(m, VIDA_DEL_PERMISO_LEDGERS - 4_000);
    m.guion.permiso = ["lleno"];
    expect(await m.lp.permiso?.pedir(m.acciones, () => true)).toBe(true);
    principal()?.dispatchEvent(clic());
    await hasta(() => pantalla() === "permiso-no-salio");
    expect(armazon()?.textContent).toMatch(/Sorteás sin volver a confirmar hasta las \d\d:\d\d/);
    expect(armazon()?.textContent).not.toContain(textoDelPermiso("llPmNoLinea", "es"));
    expect(m.lp.permiso?.sinHuella()).toBe(true);
  });

  it("al recargar con el servicio lento, el permiso vale desde el principio: alcanza con lo último que dijo", async () => {
    const m = await conPermiso();
    m.guion.comprado = ["colgado"];
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.sinHuella() === true);
    lp.vigilar(() => null, () => undefined);
  });

  it("mientras se lee la llave de este navegador la tecla dice Revisando, con un tope: no pide una huella que no hace falta", async () => {
    const m = await conPermiso();
    let soltar = (): void => undefined;
    m.cajonRoto.leer = new Promise((r) => (soltar = r));
    const lp = m.recargada();
    let pintadas = 0;
    lp.vigilar(() => DATOS_LLAVE, () => void pintadas++);
    await calma(300);
    expect(lp.estadoDelBoton()).toBe("revisando");
    m.reloj.t += TOPE_PARA_SABERLO_MS;
    expect(lp.estadoDelBoton()).toBe("listo");
    m.reloj.t -= TOPE_PARA_SABERLO_MS;
    soltar();
    await hasta(() => lp.permiso?.sinHuella() === true);
    expect(lp.estadoDelBoton()).toBe("listo");
    expect(pintadas).toBeGreaterThan(0);
    lp.vigilar(() => null, () => undefined);
    // Quien nunca dio uno acá no espera nada.
    const otra = await adentro({ semilla: "nunca" });
    otra.cajonRoto.leer = new Promise(() => undefined);
    const suya = otra.recargada();
    suya.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => suya.estadoDelBoton() === "listo");
    suya.vigilar(() => null, () => undefined);
  });

  it("recién dado, mientras la red no lo muestra, la tecla dice Revisando: no pide una tercera huella a quien acaba de poner dos", async () => {
    const m = await adentro({ guion: { permiso: ["tarda-en-verse"] } });
    m.lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => m.lp.estadoDelBoton() === "listo");
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => armazon() === null);
    await calma(200);
    expect(m.lp.permiso?.sinHuella()).toBe(false);
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    // Con un tope: si la red no lo muestra, se sella con la huella como siempre.
    m.reloj.t += TOPE_PARA_VERLO_MS;
    expect(m.lp.estadoDelBoton()).toBe("listo");
    m.reloj.t -= TOPE_PARA_VERLO_MS;
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    m.permisoTarda.soltar();
    // Se vuelve a leer solo, enseguida.
    await hasta(() => m.lp.permiso?.sinHuella() === true);
    expect(m.lp.estadoDelBoton()).toBe("listo");
    const antes = pedidosDe(m, "get");
    expect(await m.lp.tocarSellar(LISTA, () => undefined)).toMatchObject({ tipo: "enviado" });
    expect(pedidosDe(m, "get")).toBe(antes);
    m.lp.vigilar(() => null, () => undefined);
  });

  it("al renovar uno que todavía vale no hay nada que esperar: la tecla sigue lista", async () => {
    const m = await conPermiso();
    m.red.ultimoLedger += VIDA_DEL_PERMISO_LEDGERS - 1_000;
    m.reloj.t += 61_000;
    guardarSesion("testnet", { sesion: SESION, vence: m.reloj.t + 90_000_000 }, null, cierreDeAhora(), m.pestana, ANA.direccion);
    void m.lp.tocarSellar(LISTA, () => undefined, undefined, undefined, true);
    await hasta(() => m.lp.permiso?.seOfrece() === true && m.lp.permiso.sinHuella());
    m.guion.permiso = ["tarda-en-verse"];
    await m.lp.permiso?.pedir(m.acciones, () => true);
    principal()?.dispatchEvent(clic());
    await hasta(() => armazon() === null);
    expect(m.lp.permiso?.sinHuella()).toBe(true);
    expect(m.lp.estadoDelBoton()).toBe("listo");
  });

  it("después de un sorteo, con la última lectura vieja, la pantalla se abre lista: alcanza con un toque", async () => {
    const m = await adentro();
    // Nadie renueva la lectura con la lista sellada.
    m.reloj.t += 10 * 60_000;
    expect(await m.lp.permiso?.pedir(m.acciones, () => true)).toBe(true);
    principal()?.dispatchEvent(clic());
    expect(pedidosDe(m, "get")).toBe(1);
    await hasta(() => m.lp.permiso?.sinHuella() === true);
  });

  it("sin lugar hoy para otro permiso no se ofrece ni se pide la huella, y el que ya está sigue sellando", async () => {
    const m = await conPermiso();
    m.guion.comprado = ["sin-lugar"];
    const lp = m.recargada();
    lp.vigilar(() => DATOS_LLAVE, () => undefined);
    await hasta(() => lp.permiso?.sinHuella() === true);
    salirYEntrar(m);
    await hasta(() => lp.estadoDelBoton() === "listo");
    await calma(100);
    expect(lp.permiso?.sinHuella()).toBe(false);
    expect(lp.permiso?.seOfrece()).toBe(false);
    expect(await lp.permiso?.pedir(m.acciones, () => true)).toBe(false);
    lp.vigilar(() => null, () => undefined);
  });
});

describe("Quiero más eventos (#775)", () => {
  const DEL_MES = { mes: "2027-01", faltaMs: 1_000_000 };
  const medio = (): HTMLButtonElement | null => armazon()?.querySelector<HTMLButtonElement>(".ll-medio:not([hidden])") ?? null;
  const secundario = (): HTMLButtonElement | null => armazon()?.querySelector<HTMLButtonElement>(".ll-secundario:not([hidden])") ?? null;
  const bajada = (): string | null | undefined => armazon()?.querySelector(".cl-bajada")?.textContent;
  const abiertos: string[] = [];
  beforeEach(() => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    hablarDeEventos(true);
    abiertos.length = 0;
    const doc = dom.window.document;
    const crear = doc.createElement.bind(doc);
    vi.spyOn(doc, "createElement").mockImplementation(((etiqueta: string) => {
      const x = crear(etiqueta);
      if (etiqueta === "a") x.click = () => void abiertos.push((x as HTMLAnchorElement).href);
      return x;
    }) as typeof doc.createElement);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    hablarDeEventos(false);
  });
  /** Con el aparato listo y la pantalla cerrada, y ya sin ningún evento. */
  async function sinEventos(o: OpcionesDelMundo = {}): Promise<Mundo> {
    const m = mundo({ quedan: 1, evento: { ...EVENTO_ABIERTO, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], abierto: null, cortesia: 0 }, gratisMes: DEL_MES, ...o });
    await hastaP3(m);
    await calma(100);
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    m.libro.quedan = 0;
    return m;
  }

  it("por la tecla: el título, cuándo tiene más, el botón que abre el mensaje, el cupón más chico y Ahora no", async () => {
    const m = await sinEventos();
    m.lp.mostrarFallo("F8", m.acciones, { sumar: true, sinNinguno: true });
    await calma();
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Te quedaste sin eventos");
    expect(bajada()).toBe("El 1 de febrero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
    expect([principal()?.textContent, medio()?.textContent, secundario()?.textContent]).toEqual(["Quiero más eventos", "Usar un cupón", "Ahora no"]);
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("");
    principal()?.focus();
    principal()?.dispatchEvent(clic());
    expect(abiertos).toHaveLength(1);
    expect(new URL(abiertos[0] as string).pathname).toBe("hola@tinkazo.app");
    for (const suyo of [ANA.correo, ANA.sub, ANA.direccion, m.lp.cuentaDeEsteAparato()?.cuenta as string]) expect(decodeURIComponent(abiertos[0] as string)).not.toContain(suyo);
    // Sigue en la pantalla, con el foco en el botón, y dice a dónde escribir si no se abrió nada.
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("¿No se abrió? Escribinos a hola@tinkazo.app.");
    expect(dom.window.document.activeElement).toBe(principal());
    // Y el mismo mensaje sale por correo con otro botón, sin copiar nada. El cupón sigue ahí.
    expect([medio()?.textContent, secundario()?.textContent]).toEqual(["Mandarlo por correo", "Usar un cupón"]);
    medio()?.dispatchEvent(clic());
    expect(abiertos).toHaveLength(2);
    expect(new URL(abiertos[1] as string).searchParams.get("to")).toBe("hola@tinkazo.app");
    expect(pantalla()).toBe("F8");
    secundario()?.dispatchEvent(clic());
    expect(m.otras).toEqual([{ cupon: true }]);
  });

  it("si todavía no se sabe la fecha, la línea va sin ella y la suma cuando el servicio contesta", async () => {
    const m = await sinEventos();
    m.adentro.quien = BETO;
    m.adentro.quien = ANA;
    m.reloj.t += DEL_MES.faltaMs + 1;
    let soltar: () => void = () => undefined;
    m.lento.estado = new Promise<void>((r) => (soltar = r));
    m.lp.mostrarFallo("F8", m.acciones, { sumar: true, sinNinguno: true });
    await calma();
    expect(bajada()).toBe("Si los necesitás ahora, escribinos.");
    expect(principal()?.textContent).toBe("Quiero más eventos");
    soltar();
    await calma();
    expect(bajada()).toBe("El 1 de febrero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
  });

  it("a quien los gratis le llegan por otra cuenta, o este mes no le tocaron, no se le promete una fecha", async () => {
    for (const regalo of ["otro-camino", "freno", "cerrado"]) {
      const m = await sinEventos({ regalo });
      m.lp.mostrarFallo("F8", m.acciones, { sumar: true, sinNinguno: true });
      await calma();
      expect(bajada(), regalo).toBe("Si los necesitás ahora, escribinos.");
      secundario()?.dispatchEvent(clic());
      expect(armazon(), regalo).toBeNull();
    }
  });

  it("con uno que no alcanza, no dice que se quedó sin ninguno", async () => {
    const m = await sinEventos();
    m.lp.mostrarFallo("F8", m.acciones, { sumar: true });
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Sumar eventos");
    expect(principal()?.textContent).toBe("Quiero más eventos");
  });

  it("en el toque de sellar no aparece: la pantalla es la de siempre", async () => {
    const m = await sinEventos();
    m.lp.mostrarFallo("F8", m.acciones);
    expect(principal()?.textContent).toBe("Usar un cupón");
    expect(bajada()).toBe("La lista no se selló. Podés usar un cupón.");
    expect(armazon()?.textContent).not.toContain("Quiero más eventos");
    // Con los gratis para pedir desde el sello, y si no llegan, tampoco.
    m.guion.regalo = ["ya"];
    m.lp.mostrarFallo("F8", m.acciones, { regalo: true });
    principal()?.dispatchEvent(clic());
    await calma();
    expect(armazon()?.textContent).not.toContain("Quiero más eventos");
  });

  it("al terminar de preparar el aparato: sin una lista está el botón, y con una lista que espera, la de siempre", async () => {
    for (const [sinLista, texto] of [[true, "Quiero más eventos"], [false, "Usar un cupón"]] as const) {
      const m = mundo({ semilla: `sin-lista-${sinLista}`, quedan: 0, regalo: "dado", gratisMes: DEL_MES });
      m.lp.abrirAparato({ ...m.acciones, ...(sinLista ? { sinLista } : {}) });
      await calma();
      m.entregar();
      await calma();
      principal()?.dispatchEvent(clic());
      await calma(200);
      expect(pantalla()).toBe("F8");
      expect(principal()?.textContent).toBe(texto);
      armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    }
  });

  it("los gratis van primero si están para pedir, y si no llegan queda Quiero más eventos con lo que pasó", async () => {
    const m = mundo({ quedan: 0, regalo: "disponible", renovacion: true, guion: { regalo: ["freno"] } });
    m.lp.abrirAparato({ ...m.acciones, sinLista: true });
    await calma();
    m.entregar();
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(principal()?.textContent).toBe("Recibir mis eventos gratis");
    principal()?.dispatchEvent(clic());
    await calma();
    expect(principal()?.textContent).toBe("Quiero más eventos");
    expect(armazon()?.querySelector(".cl-estado")?.textContent).toBe("Ahora no hay eventos gratis para dar.");
  });

  it("en el panel de la cuenta, solo cuando dice que no le quedan, y nunca con un sorteo sin terminar", async () => {
    const m = await sinEventos();
    const conPanel = async (quedan: number, enElMomento = false): Promise<HTMLElement> => {
      m.libro.quedan = quedan;
      const lugar = dom.window.document.createElement("div");
      dom.window.document.getElementById("pagina")?.append(lugar);
      m.lp.panel(lugar, m.acciones, { enElMomento: () => enElMomento });
      await calma();
      return lugar;
    };
    const sin = await conPanel(0);
    expect(sin.querySelector(".ll-panel-sorteos")?.textContent).toBe("No te quedan eventos.");
    expect(sin.querySelector(".pedir-eventos p")?.textContent).toBe("El 1 de febrero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
    expect(sin.querySelector(".pedir-eventos button")?.textContent).toBe("Quiero más eventos");
    expect((await conPanel(2)).querySelector(".pedir-eventos")).toBeNull();
    expect((await conPanel(0, true)).querySelector(".pedir-eventos")).toBeNull();
    // Si el sorteo empezó con el panel a la vista, el toque no abre nada.
    let empezo = false;
    const lugar = dom.window.document.createElement("div");
    dom.window.document.getElementById("pagina")?.append(lugar);
    m.lp.panel(lugar, m.acciones, { enElMomento: () => empezo });
    await calma();
    empezo = true;
    lugar.querySelector(".pedir-eventos button")?.dispatchEvent(clic());
    expect(abiertos).toEqual([]);
    expect(lugar.querySelector(".pedir-eventos")).toBeNull();
  });

  it("apagado, o con un número mal escrito, todo es lo de siempre", async () => {
    for (const numero of ["", "no-es-un-numero"]) {
      vi.stubEnv("VITE_PEDIR_EVENTOS", "");
      vi.stubEnv("VITE_WHATSAPP_EVENTOS", numero);
      const m = await sinEventos();
      m.lp.mostrarFallo("F8", m.acciones, { sumar: true, sinNinguno: true });
      await calma();
      expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Sumar eventos");
      expect([principal()?.textContent, medio(), secundario()?.textContent]).toEqual(["Usar un cupón", null, "Ahora no"]);
      secundario()?.dispatchEvent(clic());
      const lugar = dom.window.document.createElement("div");
      dom.window.document.getElementById("pagina")?.append(lugar);
      m.lp.panel(lugar, m.acciones);
      await calma();
      expect(lugar.querySelector(".pedir-eventos")).toBeNull();
    }
  });
});
