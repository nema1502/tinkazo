import { webcrypto } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { prepararAparato, sujetoDelToken, type ContextoDelAparato, type ResultadoDePreparar } from "./aparato";
import { DESPLEGADOR_DE_PRUEBA, HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, autenticadorDePrograma, redDeMentira } from "./ayuda-de-pruebas";
import { aBase64url } from "./contrato-portero";
import type { AlmacenLocal } from "./estado";
import { tokenParaElToque, type IngresoListo, type OpcionesDelIngreso, type TokenDeGoogle } from "./ingreso";
import { montarP0a, type OpcionesDeP0a } from "./p0a";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";

/**
 * El botón de Google y el pedido de la passkey son toques separados, nunca uno que haga las dos cosas (paquete I1): P0a entrega
 * el token de Google sin pedir la passkey, y la passkey se pide recién en el toque de Preparar este celular, que es otro y
 * llega después. Se prueba de punta a punta con la preparación de verdad (`prepararAparato`) y un autenticador de programa.
 *
 * Corre en Node, con un documento de jsdom puesto a mano solo para el botón: con el entorno de jsdom entero, los bytes que da
 * `TextEncoder` son de otro mundo que los del sitio y el registro de la passkey no se lee.
 */

const T0 = 1_800_000_000_000;
const SUB_ANA = "108843210987654321098";
const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };

/** Lo que se usa de una ventana de jsdom (el proyecto no trae sus tipos). */
interface VentanaDePrueba {
  document: Document;
  MouseEvent: typeof MouseEvent;
  MutationObserver: typeof MutationObserver;
  Element: typeof Element;
  close(): void;
}
let dom: { window: VentanaDePrueba };
const GLOBALES = ["document", "window", "MutationObserver", "Element"] as const;
const antes = new Map<string, PropertyDescriptor | undefined>();
const global = globalThis as Record<string, unknown>;

beforeAll(async () => {
  // Con el nombre en una variable: jsdom no trae tipos en el proyecto, y se usa solo esta forma.
  const libreria = "jsdom";
  const { JSDOM } = (await import(/* @vite-ignore */ libreria)) as { JSDOM: new (html: string, o: { url: string }) => { window: VentanaDePrueba } };
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4173/" });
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
  delete (globalThis.navigator as { credentials?: unknown }).credentials;
  dom.window.document.body.replaceChildren();
  vi.restoreAllMocks();
});

const jwtCon = (carga: Record<string, unknown>): string =>
  `${aBase64url(new TextEncoder().encode('{"alg":"RS256"}'))}.${aBase64url(new TextEncoder().encode(JSON.stringify(carga)))}.${aBase64url(new Uint8Array(64).fill(3))}`;

interface Inicio {
  nonce?: string;
  callback: (r: { credential?: unknown }) => void;
}

/** Google de mentira: guarda la configuración del último initialize y, cuando la persona elige su cuenta, llama a su callback. */
function googleDeMentira() {
  const inicios: Inicio[] = [];
  const api: GoogleId = {
    initialize: (c) => void inicios.push(c as Inicio),
    renderButton: (contenedor) => {
      const boton = dom.window.document.createElement("div");
      boton.className = "boton-de-google";
      contenedor.append(boton);
    },
  };
  return { api, inicios, entregar: (jwt: string) => inicios.at(-1)?.callback({ credential: jwt }) };
}

function porteroDeDesafios() {
  const emitidos: string[] = [];
  let n = 0;
  const cliente: OpcionesDelIngreso["cliente"] = {
    desafio: async () => {
      const desafio = aBase64url(new Uint8Array(32).fill(++n));
      emitidos.push(desafio);
      return { tipo: "ok", estado: 200, cuerpo: { desafio, vence: T0 + 300_000 } };
    },
    entrar: async () => ({ tipo: "sin-respuesta", detalle: "corte" }),
  };
  return { cliente, emitidos };
}

const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** Un clic en la página con la marca de tiempo que se diga. */
function clic(timeStamp: number): Event {
  const e = new dom.window.MouseEvent("click", { bubbles: true });
  Object.defineProperty(e, "timeStamp", { value: timeStamp });
  return e;
}

function almacen(): AlmacenLocal {
  const datos = new Map<string, string>();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

/** Lo que prepararAparato necesita, con un portero que anota cada pedido de crear y contesta que no hay bolsa. */
function contexto(autenticador: ReturnType<typeof autenticadorDePrograma>) {
  const red = redDeMentira();
  const crear: string[] = [];
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    if (String(entrada).endsWith("/v1/llave/crear")) crear.push(typeof init?.body === "string" ? init.body : "");
    return new Response(JSON.stringify({ motivo: "bolsa" }), { status: 503 });
  }) as typeof fetch;
  const c: ContextoDelAparato = {
    fila,
    rp: RP,
    desplegador: DESPLEGADOR_DE_PRUEBA.publicKey(),
    cliente: crearClientePortero({ base: "http://127.0.0.1:8793", fetch: f }),
    rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }),
    fuentes: { rpc: [RPC_DE_MENTIRA], horizon: HORIZON_DE_MENTIRA, fetch: red.fetch },
    almacen: almacen(),
    credenciales: autenticador,
    azar: webcrypto as unknown as Crypto,
    subtle: webcrypto.subtle as SubtleCrypto,
    ahora: () => T0,
    dormir: async () => undefined,
    latido: () => () => undefined,
    pestana: null,
    ventana: null,
  };
  return { c, crear };
}

/** P0a de crear montada en un armazón de mentira, con lo que se le diga. */
async function p0aDeCrear(extra: Partial<OpcionesDeP0a> = {}) {
  const doc = dom.window.document;
  const contenido = doc.createElement("div");
  const accion = doc.createElement("div");
  doc.body.append(contenido, accion);
  const google = googleDeMentira();
  const portero = porteroDeDesafios();
  const listos: IngresoListo[] = [];
  const reloj = { marca: 500 };
  const p0a = montarP0a(
    { contenido, accion },
    {
      proposito: "crear",
      cliente: portero.cliente,
      clienteDeGoogle: "cliente-de-prueba.apps.example.org",
      red: "testnet",
      idioma: () => "es",
      alListo: (r) => void listos.push(r),
      google: async () => google.api,
      botonDeLasCampanas: async () => botonDeLasCampanas,
      ahora: () => T0,
      marca: () => reloj.marca,
      reloj: { cada: () => () => undefined },
      documento: null,
      pestana: null,
      ...extra,
    },
  );
  await calma();
  return { p0a, accion, google, portero, listos, reloj };
}

/** P0a con el token ya recibido, la passkey a mano y el toque de Preparar armado como lo arma la pantalla siguiente. */
async function conP0aYPreparar() {
  const autenticador = autenticadorDePrograma({ semilla: "toques", rpId: RP.rpId, origen: RP.origenes[0] as string });
  // Lo que pidiera la passkey por el navegador también se ve.
  const navegador = { create: vi.fn(), get: vi.fn() };
  Object.defineProperty(globalThis.navigator, "credentials", { value: navegador, configurable: true });
  const { c, crear } = contexto(autenticador);
  const m = await p0aDeCrear();
  const jwt = jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA, name: "Ana Pérez" });
  // La persona toca el botón de Google y elige su cuenta: Google llama a su callback. En esta página no hay ningún clic.
  m.reloj.marca = 2_000;
  m.google.entregar(jwt);
  await calma();
  const listo = m.listos[0];
  if (listo?.tipo !== "token") throw new Error("sin token");
  const token: TokenDeGoogle = listo.token;
  const preparar = dom.window.document.createElement("button");
  m.accion.append(preparar);
  const resultados: Array<Promise<ResultadoDePreparar>> = [];
  const pedidosAlSalirDelClic: string[][] = [];
  let negados = 0;
  preparar.addEventListener("click", (ev) => {
    // El único lugar donde sale el token de crear: el toque de Preparar este celular.
    const elToken = tokenParaElToque(token, ev, { ahora: () => T0 + 10_000, confiar: () => true });
    if (!elToken) {
      negados++;
      return;
    }
    resultados.push(prepararAparato(c, { token: elToken, nombreVisible: "Sorteos de Ana", etiqueta: "celular", excluir: [] }));
    pedidosAlSalirDelClic.push(autenticador.pedidos.map((p) => p.que));
  });
  return { m, jwt, token, autenticador, navegador, preparar, resultados, pedidosAlSalirDelClic, negados: () => negados, crear, c };
}

describe("el botón de Google y el pedido de la passkey son toques separados", () => {
  it("el toque de Google no pide la passkey: P0a entrega el token y nada más", async () => {
    const t = await conP0aYPreparar();
    expect(t.token).toMatchObject({ proposito: "crear", sujeto: sujetoDelToken(t.jwt) });
    expect(t.autenticador.pedidos).toEqual([]);
    expect(t.navegador.create).not.toHaveBeenCalled();
    expect(t.navegador.get).not.toHaveBeenCalled();
    expect(t.crear).toEqual([]);
  });

  it("la passkey se pide recién en el toque de Preparar, dentro de ese clic, y el token de ese toque es el que va a crear", async () => {
    const t = await conP0aYPreparar();
    t.preparar.dispatchEvent(clic(2_001));
    // Dentro del mismo clic: el registro es lo primero que espera algo.
    expect(t.pedidosAlSalirDelClic).toEqual([["create"]]);
    const r = await t.resultados[0];
    // El portero de mentira contesta que no hay bolsa: lo que importa es qué llegó y en qué orden.
    expect(r).toMatchObject({ tipo: "rechazada", motivo: "bolsa" });
    expect(t.autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(t.crear).toHaveLength(1);
    expect(JSON.parse(t.crear[0] ?? "{}")).toMatchObject({ token: t.jwt, etiqueta: "celular" });
    // La passkey no salió por el navegador: la pidió la preparación, con sus credenciales.
    expect(t.navegador.create).not.toHaveBeenCalled();
  });

  it("un clic de antes del token, o del mismo instante, no sirve: no se pide la passkey", async () => {
    const t = await conP0aYPreparar();
    t.preparar.dispatchEvent(clic(1_999));
    t.preparar.dispatchEvent(clic(2_000));
    expect(t.negados()).toBe(2);
    expect(t.autenticador.pedidos).toEqual([]);
    expect(t.crear).toEqual([]);
  });

  it("desde el callback de Google no hay forma de sacar el token: ni con el último clic de la página", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "atajo", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const { c, crear } = contexto(autenticador);
    // El último clic de la página fue el que abrió P0a.
    const elQueAbrio = clic(100);
    const intentos: Array<string | null> = [];
    const m = await p0aDeCrear({
      alListo: (r) => {
        if (r.tipo !== "token") return;
        // Lo que no se tiene que poder: pedir la passkey con el mismo toque de Google.
        const robado = tokenParaElToque(r.token, elQueAbrio, { ahora: () => T0, confiar: () => true });
        intentos.push(robado);
        if (robado) void prepararAparato(c, { token: robado, nombreVisible: "x", etiqueta: "celular", excluir: [] });
      },
    });
    m.reloj.marca = 2_000;
    m.google.entregar(jwtCon({ nonce: m.portero.emitidos[0], sub: SUB_ANA }));
    await calma();
    expect(intentos).toEqual([null]);
    expect(autenticador.pedidos).toEqual([]);
    expect(crear).toEqual([]);
  });

  it("sin decir en quién confiar, solo vale un clic de la persona: uno armado por código no pide la passkey", async () => {
    const t = await conP0aYPreparar();
    const sinConfiar: string[] = [];
    const otro = dom.window.document.createElement("button");
    otro.addEventListener("click", (ev) => {
      const elToken = tokenParaElToque(t.token, ev, { ahora: () => T0 + 10_000 });
      if (elToken) void prepararAparato(t.c, { token: elToken, nombreVisible: "x", etiqueta: "celular", excluir: [] });
      else sinConfiar.push("negado");
    });
    otro.dispatchEvent(clic(5_000));
    expect(sinConfiar).toEqual(["negado"]);
    expect(t.autenticador.pedidos).toEqual([]);
  });
});
