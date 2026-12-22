import { webcrypto } from "node:crypto";
import { Address, xdr } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { DESPLEGADOR_DE_PRUEBA, HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira, type Autenticador, type OpcionesDelAutenticador } from "./ayuda-de-pruebas";
import type { Camino } from "./camino";
import { aBase64url, deBase64url, type LlaveDeEstado } from "./contrato-portero";
import type { Aparato } from "./dispositivo";
import { marcaPara } from "./dueno";
import { sembrarCuenta, type AlmacenLocal } from "./estado";
import type { ContextoDeLaLlave } from "./modulo";
import { crearLlaveDeLaPagina, type AccionesDeLaPagina, type DatosDeLaPagina, type LlaveDeLaPagina } from "./pagina";
import { pantallaAbierta } from "./pantalla";
import { bajarLoDelPiloto } from "./piloto-bajado";
import { guardarPendiente, pendienteDe, pendienteDeLaLista } from "./pendiente";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";
import { ahoraNoVigente, enDescanso, misCuentas } from "./sin-resolver";
import { ahoraNoDeHoy } from "../ingreso/piloto-cuenta";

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
  // Bajar jsdom por primera vez, en una máquina fría, pasa a veces de los 10 s de siempre.
}, 30_000);

// Lo del piloto de la cuenta (#662) baja aparte (`piloto-bajado.ts`): el módulo lo pide con la página quieta, mucho antes de cualquier
// pantalla. Las pruebas lo esperan una vez, así ninguna depende de cuánto tarda en bajar.
beforeAll(async () => {
  await bajarLoDelPiloto();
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
  semilla?: string;
  autenticador?: Partial<OpcionesDelAutenticador>;
  /** Un caso por pedido de cada ruta (el primero, el primer pedido). Sin caso, lo de siempre. */
  guion?: Partial<Record<string, string[]>>;
  quedan?: number;
  regalo?: string;
  /** Lo que le toca es el de un mes siguiente al primero. */
  renovacion?: boolean;
  /** Cada cuánto se relee el ledger y cuánto se espera para revisar otra vez (para no esperar 20 s de verdad). */
  tiempos?: { releerMs?: number; revisarOtraVezMs?: number; topeDeRevisandoMs?: number; graciaAlVolverMs?: number; topeDeLaUnionMs?: number };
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
  /** La marca del piloto de la cuenta (#662) prendida en esta pestaña. */
  piloto?: boolean;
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
  /** Las uniones que el portero no contestó todavía (`colgada`). */
  const unionColgada: Array<() => void> = [];
  const soltarUnion = (): void => {
    for (const f of unionColgada.splice(0)) f();
  };
  const desafios: string[] = [];
  const llaves = new Map<string, LlaveDeEstado>();
  const guion: Partial<Record<string, string[]>> = o.guion ?? {};
  /** Los sorteos oficiales de la persona y sus gratis, que cambian cuando los pide. */
  const libro = { quedan: o.quedan ?? 3, regalo: o.regalo ?? "dado", renovacion: o.renovacion === true };
  const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado });
  const portero = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    red2.n++;
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length);
    const cuerpo = typeof init?.body === "string" ? init.body : "";
    pedidos.push({ ruta, cuerpo });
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
        const lista = [...llaves.values()];
        return json({
          llaves: lista,
          sorteos: { quedan: libro.quedan, venceProximo: null },
          cupoMes: { sellos: 0, max: 20, liberaEn: T0 },
          regalo: { estado: libro.regalo, ...(libro.renovacion ? { renovacion: true } : {}) },
          topes: { activas: lista.length, maxActivas: 4, puedeCrear: true, proximaEn: null },
        });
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
        if (caso === "ajena") return json({ motivo: "ajena" }, 403);
        if (caso === "sin-llave") return json({ motivo: "sin-llave" }, 404);
        if (caso === "token-viejo") return json({ motivo: "token", razon: "viejo" }, 401);
        if (caso === "token-del-sitio") return json({ motivo: "token", razon: "audiencia" }, 401);
        const p = JSON.parse(cuerpo) as { cuenta: string };
        for (const [id, l] of llaves) if (l.cuenta === p.cuenta) llaves.set(id, { ...l, estado: "perdida" });
        return json({ estado: "perdida", sesion: SESION, vence: T0 + 43_200_000 });
      }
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
        return json({ estado: "activa", credentialId: p.credentialId, cuenta: nacida.cuenta, publicKey: p.publicKey, nacimiento, sesion: SESION, vence: T0 + 43_200_000 });
      }
      case "sellar": {
        const p = JSON.parse(cuerpo) as { auth: string };
        const nonce = nonceDe(p.auth);
        if (caso === "ronda-cerca") return json({ motivo: "ronda-cerca" }, 409);
        if (caso === "sin-sorteos") return json({ motivo: "sin-sorteos", vencieron: 0 }, 402);
        if (caso === "sin-sorteos-con-regalo") return json({ motivo: "sin-sorteos", vencieron: 0, regalo: true }, 402);
        if (caso === "bolsa") return json({ motivo: "bolsa" }, 503);
        if (caso === "cupo-mes") return json({ motivo: "cupo-mes", liberaEn: T0 + 1, max: 20 }, 429);
        if (caso === "llave-perdida") return json({ motivo: "llave-perdida" }, 403);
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
    return json({ motivo: "no-existe" }, 404);
  }) as typeof fetch;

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
      return autenticador.create(op);
    },
    get: (op: CredentialRequestOptions) => {
      enElPedido.push({ que: "get", red: red2.n });
      if (!colgar.get) return autenticador.get(op);
      return new Promise((listo, mal) => {
        colgados.push(() => void autenticador.get(op).then(listo, mal));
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
    aparato: APARATO,
    idioma: () => "es",
    confiar: () => true,
    persona: () => adentro.quien?.direccion ?? null,
    correoDeLaSesion: () => adentro.quien?.correo ?? null,
    ...(o.piloto ? { pilotoDeLaCuenta: () => true } : {}),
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
  const otraPestana = (): LlaveDeLaPagina => crearLlaveDeLaPagina(ctx, { ...opciones, pestana: almacen() });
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
  return { libro, autenticador, red, redContada, red2, rpcCaida, colgar, soltarColgados, soltarUnion, guion, pedidos, llaves, lp, ctx, acciones, sellados, otras, entregar, enElPedido, reloj, almacen: a, pestana, otraPestana, recargada, adentro };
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
    // Sigue por el camino de hoy en ese mismo toque.
    expect(m.otras).toEqual([undefined]);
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

  it("cancelar el desbloqueo es F1, y al segundo seguido la principal es Sellar de otra forma", async () => {
    const { m, fin } = await sellado({ autenticador: { falla: { get: "NotAllowedError" } } });
    expect(fin).toEqual({ tipo: "fallo", fallo: "F1" });
    expect(m.pedidos.filter((p) => p.ruta === "sellar")).toHaveLength(0);
    m.lp.mostrarFallo("F1", m.acciones);
    expect(pantalla()).toBe("F1");
    expect(armazon()?.dataset.sello).toBe("no-sellada");
    expect(principal()?.textContent).toBe("Probar de nuevo");
    armazon()?.querySelector<HTMLButtonElement>(".cl-volver")?.dispatchEvent(clic());
    m.lp.mostrarFallo("F1", m.acciones);
    expect(principal()?.textContent).toBe("Sellar de otra forma");
    expect(armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.textContent).toBe("Probar de nuevo");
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
    // La pantalla sabe que solo pregunta: no dice Desbloqueá para sellar.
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
  async function prepararCon(o: OpcionesDelMundo) {
    const m = mundo(o);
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

  it("cancelar dos veces al preparar sigue en Probar de nuevo, y Ahora no solo cierra: no anota nada ni abre la otra forma (#694)", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    expect(pantalla()).toBe("F1");
    principal()?.dispatchEvent(clic());
    await calma(200);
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

  it("Ahora no después de cancelar el aviso del sistema deja un descanso en esta pestaña, y Probar de nuevo vuelve a pedir la llave cada vez (#694)", async () => {
    const m = await prepararCon({ autenticador: { falla: { create: "NotAllowedError" } } });
    const pedidas = (): number => m.enElPedido.filter((p) => p.que === "create").length;
    const antes = pedidas();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pedidas()).toBe(antes + 1);
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(false);
    armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    // Solo en esta pestaña: nada en el almacén de siempre, y Ahora no de 30 días tampoco.
    expect(enDescanso("testnet", ANA.direccion, m.pestana)).toBe(true);
    expect(enDescanso("testnet", ANA.direccion, m.almacen)).toBe(false);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });

  it("al guardar la llave, la segunda vez seguida de F3, F6 o no-se-pudo deja Sellar de otra forma de texto: su toque lleva a la otra forma, con Ahora no anotado (#694)", async () => {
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
      // La persona eligió la otra forma: la pantalla de preparar no se vuelve a abrir sola por un tiempo, ni Probar de nuevo es Ahora no.
      expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen), f).toBe(true);
      m.almacen.datos.clear();
    }
  });

  it("varios aparatos (F4c) y el tope del día (F4a): una sola principal, Sellar de otra forma", async () => {
    for (const [caso, fallo] of [
      ["tope-activas", "F4c"],
      ["tope-dia", "F4a"],
    ] as const) {
      const m = await prepararCon({ guion: { crear: [caso] }, semilla: caso });
      expect(pantalla(), caso).toBe(fallo);
      // El del día dice la causa y cuánto falta, con la hora que dio el servicio.
      if (caso === "tope-dia") expect(armazon()?.textContent).toContain("Vas a poder preparar otro en 20 horas.");
      expect(principal()?.textContent, caso).toBe("Sellar de otra forma");
      principal()?.dispatchEvent(clic());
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

describe("el panel de la cuenta y Ya no uso este aparato", () => {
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

  it("dice con qué aparato sella, cuántos sorteos oficiales le quedan para sellar así y sus aparatos", async () => {
    const { lugar } = await conElPanel({ quedan: 2 });
    expect(lugar.querySelector(".ll-panel h3")?.textContent).toBe("Sellás con este celular");
    expect(lugar.querySelector(".ll-panel-sorteos")?.textContent).toBe("Tenés 2 sorteos oficiales para sellar así.");
    expect(lugar.querySelector(".ll-panel-aparatos")?.textContent).toBe("Tus aparatos: Este celular.");
    expect(lugar.querySelector(".ll-panel-premios")?.textContent).toBe("Los premios en dólares van por tu cuenta de siempre.");
    lugar.remove();
  });

  it("con el piloto, la línea de los premios no se repite en Tu cuenta: ya está la fila de Tus dólares digitales", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const { lugar } = await conElPanel({ piloto: true });
      expect(lugar.querySelector<HTMLElement>(".ll-panel-premios")?.hidden).toBe(true);
      expect(lugar.querySelector<HTMLElement>(".ll-ya-no-uso")?.hidden).toBe(false);
      lugar.remove();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("Ya no uso este aparato pide Google otra vez, marca la cuenta y este aparato deja de sellar", async () => {
    const { m, lugar, cuenta } = await conElPanel();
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

  /** Toca Ya no uso este aparato y elige su cuenta de Google. */
  async function marcar(m: Mundo, lugar: HTMLElement): Promise<void> {
    lugar.querySelector<HTMLButtonElement>(".ll-ya-no-uso")?.dispatchEvent(clic());
    await calma();
    expect(pantalla()).toBe("ya-no-usa");
    m.entregar();
    await calma();
  }

  it("si Google o el servicio fallan sin arreglo, la pantalla sigue siendo la del panel: escribirnos, con Volver a la lista", async () => {
    const { m, lugar } = await conElPanel();
    m.guion.desafio = ["apagado"];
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
    m.reloj.t += 61_000;
    expect(m.lp.estadoDelBoton()).toBe("revisando");
    await hasta(() => m.lp.estadoDelBoton() === "listo");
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

  it("F2a: si Chrome no se abrió, el botón pasa a Copiar el enlace y lo dice", async () => {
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
        abrirAfuera: async () => "no-salio",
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
      expect(ver(".ll-panel-aviso")).toBeNull();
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

describe("la llave con el piloto de la cuenta (#662)", () => {
  const SUJETO = "c".repeat(64);
  const base: DatosDeLaPagina = { ingreso: "google", redDeLaPagina: "testnet", cuentaDelProveedorActiva: false, yaSello: false };

  afterEach(() => {
    pantallaAbierta()?.cerrar();
    vi.unstubAllEnvs();
  });

  it("Ahora no solo cierra: no sigue por otra forma, no abre nada y no anota los 30 días, vale hasta mañana", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const alAhoraNo = vi.fn();
    m.lp.prepararConSesion?.({ ...m.acciones, alAhoraNo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana Pérez" });
    await calma();
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Usá tu huella o tu PIN");
    const ahoraNo = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(ahoraNo?.textContent).toBe("Ahora no");
    ahoraNo?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(m.otras).toEqual([]);
    expect(alAhoraNo).toHaveBeenCalledTimes(1);
    expect(dom.window.document.querySelectorAll(".ll-aparato, .in-ventana, .modal-back")).toHaveLength(0);
    // Vale hasta mañana: el de hoy quedó anotado y el camino lo ve (ya no pide la llave en el toque). El de los 30 días no se anotó.
    expect(ahoraNoDeHoy("testnet", ANA.direccion, m.reloj.t, m.almacen)).toBe(true);
    expect(m.lp.camino(base)).not.toBe("pedir-aparato");
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });

  it("Escape en la oferta es Ahora no, y la página sabe que fue con Escape: nunca sigue sellando", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const alAhoraNo = vi.fn();
    m.lp.prepararConSesion?.({ ...m.acciones, alAhoraNo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana Pérez" });
    await calma();
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(armazon()).toBeNull();
    expect(alAhoraNo).toHaveBeenCalledWith({ conEscape: true });
  });

  it("desde Tu cuenta, la salida de un fallo al guardar solo cierra: no anota el Ahora no de hoy ni el de los 30 días (#694)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true, guion: { crear: ["tope-dia"] } });
    m.lp.prepararConSesion?.({ ...m.acciones, sinLista: true, soloCerrarAlAhoraNo: true }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana Pérez" });
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("F4a");
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(ahoraNoDeHoy("testnet", ANA.direccion, m.reloj.t, m.almacen)).toBe(false);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(false);
  });

  it("sin la marca, Ahora no desde Tu cuenta es el de siempre: se recuerda y sigue por el camino de hoy, como en main", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: false });
    m.lp.abrirAparato({ ...m.acciones, sinLista: true, soloCerrarAlAhoraNo: true });
    await calma();
    const ahoraNo = armazon()?.querySelector<HTMLButtonElement>(".ll-secundario");
    expect(ahoraNo?.textContent).toBe("Ahora no");
    ahoraNo?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(m.otras).toEqual([undefined]);
    expect(ahoraNoVigente("testnet", m.reloj.t, ANA.direccion, m.almacen)).toBe(true);
  });

  it("Listo festeja con el primer nombre y los sorteos que quedan, y Armar mi sorteo cierra y avisa a la página", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const listo = vi.fn();
    const sellar = vi.fn();
    m.lp.prepararConSesion?.({ ...m.acciones, sellar, alQuedarListo: listo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana Pérez" });
    await calma();
    principal()?.dispatchEvent(clic());
    await calma(200);
    expect(pantalla()).toBe("P3");
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Listo, Ana");
    expect(armazon()?.querySelector(".cl-bajada")?.textContent).toBe("Tu llave quedó guardada. Te quedan 3 sorteos oficiales.");
    expect(principal()?.textContent).toBe("Armar mi sorteo");
    principal()?.dispatchEvent(clic());
    expect(armazon()).toBeNull();
    expect(listo).toHaveBeenCalledTimes(1);
    expect(sellar).not.toHaveBeenCalled();
  });

  it("desde Tu cuenta (sin lista), Listo festeja con el primer nombre y solo cierra: no manda a armar un sorteo ni mueve el foco a la lista", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const ta = dom.window.document.createElement("textarea");
    ta.id = "ta";
    dom.window.document.body.append(ta);
    try {
      // Con la página avisada (la tecla) y sin ella (el panel de siempre): las dos dicen Listo.
      for (const alQuedarListo of [vi.fn(), undefined]) {
        const m = mundo({ piloto: true });
        m.lp.prepararConSesion?.({ ...m.acciones, sinLista: true, ...(alQuedarListo ? { alQuedarListo } : {}) }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana Pérez" });
        await calma();
        principal()?.dispatchEvent(clic());
        await calma(200);
        expect(pantalla()).toBe("P3");
        expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Listo, Ana");
        expect(principal()?.textContent).toBe("Listo");
        principal()?.dispatchEvent(clic());
        expect(armazon()).toBeNull();
        if (alQuedarListo) expect(alQuedarListo).toHaveBeenCalledTimes(1);
        expect(dom.window.document.activeElement).not.toBe(ta);
        m.lp.vigilar(() => null, () => undefined);
      }
    } finally {
      ta.remove();
    }
  });

  it("mientras guarda, la x solo esconde: la llave se sigue guardando y, al terminar, la pantalla se cierra sola y lo dice la página", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const listo = vi.fn();
    const esconder = vi.fn();
    m.lp.prepararConSesion?.({ ...m.acciones, alQuedarListo: listo, alEsconder: esconder }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    expect(pantalla()).toBe("P2");
    armazon()?.querySelector<HTMLButtonElement>(".ll-esconder")?.dispatchEvent(clic());
    expect(esconder).toHaveBeenCalledTimes(1);
    expect(armazon()?.hidden).toBe(true);
    await calma(200);
    expect(armazon()).toBeNull();
    expect(listo).toHaveBeenCalledTimes(1);
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
  });

  it("escondida mientras guarda y con el sorteo en curso: al terminar no se cierra, no avisa ni mueve el foco hasta que pasa el momento", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const listo = vi.fn();
    let momento = false;
    let soltar: () => void = () => undefined;
    const quieta = new Promise<void>((r) => {
      soltar = r;
    });
    m.lp.prepararConSesion?.({ ...m.acciones, alEsconder: () => undefined, alQuedarListo: listo, enElMomento: () => momento, cuandoEsteQuieta: () => quieta }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    armazon()?.querySelector<HTMLButtonElement>(".ll-esconder")?.dispatchEvent(clic());
    expect(armazon()?.hidden).toBe(true);
    // Se tocó Sellar con la pantalla escondida: desde acá, nada nuevo.
    momento = true;
    const tecla = dom.window.document.createElement("button");
    dom.window.document.body.append(tecla);
    tecla.focus();
    await calma(200);
    expect(listo).not.toHaveBeenCalled();
    expect(armazon()?.hidden).toBe(true);
    expect(dom.window.document.activeElement).toBe(tecla);
    // Pasó el momento: ahora sí se cierra y la página lo dice.
    momento = false;
    soltar();
    await calma();
    expect(armazon()).toBeNull();
    expect(listo).toHaveBeenCalledTimes(1);
    tecla.remove();
  });

  it("escondida mientras guarda y con el sorteo en curso: lo que pide a la persona no tapa el sorteo, y sale cuando pasa", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true, quedan: 0, regalo: "otro-camino" });
    let momento = false;
    let soltar: () => void = () => undefined;
    const quieta = new Promise<void>((r) => {
      soltar = r;
    });
    m.lp.prepararConSesion?.({ ...m.acciones, alEsconder: () => undefined, alQuedarListo: vi.fn(), enElMomento: () => momento, cuandoEsteQuieta: () => quieta }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    armazon()?.querySelector<HTMLButtonElement>(".ll-esconder")?.dispatchEvent(clic());
    momento = true;
    await calma(200);
    expect(pantalla()).toBe("F8");
    expect(armazon()?.hidden).toBe(true);
    expect(dom.window.document.documentElement.classList.contains("con-cuenta-lista")).toBe(false);
    momento = false;
    soltar();
    await calma();
    expect(armazon()?.hidden).toBe(false);
    expect(pantalla()).toBe("F8");
  });

  it("escondida mientras guarda y con la lista a medio armar: lo que pide a la persona no tapa la lista, se dice junto a la tecla y Crear lo muestra", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true, quedan: 0, regalo: "otro-camino" });
    const falta = vi.fn();
    let armando = false;
    m.lp.prepararConSesion?.({ ...m.acciones, alEsconder: () => undefined, alQuedarListo: vi.fn(), enElMomento: () => false, seEstaArmando: () => armando, alFalloEscondida: falta }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    armazon()?.querySelector<HTMLButtonElement>(".ll-esconder")?.dispatchEvent(clic());
    // La persona vuelve a la lista y escribe.
    armando = true;
    await calma(200);
    expect(pantalla()).toBe("F8");
    expect(armazon()?.hidden).toBe(true);
    expect(dom.window.document.documentElement.classList.contains("con-cuenta-lista")).toBe(false);
    expect(falta).toHaveBeenCalledTimes(1);
    // Crear llave de acceso la vuelve a mostrar, con lo que pide.
    m.lp.abrirAparato(m.acciones);
    expect(armazon()?.hidden).toBe(false);
    expect(pantalla()).toBe("F8");
  });

  it("sin quien diga junto a la tecla que la llave se sigue guardando, Guardando tu llave no trae la x: no se esconde a escondidas", async () => {
    // Las pantallas que abren la oferta con calma y la fila vieja de Tu cuenta no pasan `alEsconder`: escondida, nadie diría que la
    // llave se guarda, lo que pidiera taparía la lista y el Listo quedaría sin verse.
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    const listo = vi.fn();
    m.lp.prepararConSesion?.({ ...m.acciones, alQuedarListo: listo }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    expect(pantalla()).toBe("P2");
    const x = armazon()?.querySelector<HTMLButtonElement>(".ll-esconder") ?? null;
    expect(x === null || x.hidden).toBe(true);
    // Al terminar, el Listo se ve en la pantalla.
    await calma(200);
    expect(armazon()?.hidden).toBe(false);
    expect(pantalla()).toBe("P3");
  });

  it("escondida mientras guarda, otro toque de Crear la vuelve a mostrar sin empezar otra", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo({ piloto: true });
    m.lp.prepararConSesion?.({ ...m.acciones, alEsconder: () => undefined }, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    principal()?.dispatchEvent(clic());
    armazon()?.querySelector<HTMLButtonElement>(".ll-esconder")?.dispatchEvent(clic());
    expect(armazon()?.hidden).toBe(true);
    const antes = armazon();
    m.lp.abrirAparato(m.acciones);
    expect(armazon()).toBe(antes);
    expect(armazon()?.hidden).toBe(false);
    await calma(200);
    expect(m.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
  });

  it("sin el piloto, Ahora no sigue como en main", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const m = mundo();
    m.lp.prepararConSesion?.(m.acciones, { sesion: SESION, sujeto: SUJETO, nombre: "Ana" });
    await calma();
    expect(armazon()?.querySelector(".cl-titulo")?.textContent).toBe("Prepará este celular para sellar");
    armazon()?.querySelector<HTMLButtonElement>(".ll-secundario")?.dispatchEvent(clic());
    expect(m.otras).toEqual([undefined]);
    expect(m.lp.camino(base)).toBe("proveedor");
  });
});
