// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as botonDeLasCampanas from "../campana/google";
import type { GoogleId } from "../campana/google";
import { abrirVentanaDeEntrar } from "../ingreso/ventana";
import { TEXTOS_DE_LA_ENTRADA } from "../ingreso/escena/textos";
import { aBase64url } from "./contrato-portero";
import { TOPE_SIN_GOOGLE_MS, vigilarQueAbraGoogle } from "./google-no-abre";
import { montarIngreso } from "./ingreso";
import { montarP0a } from "./p0a";
import { TEXTOS_LLAVE } from "./textos";

/**
 * Google que no abre su ventana (#793): a los ocho segundos del toque la pantalla dice qué hacer, con el botón de Google a la vista. Con
 * el botón de verdad (`montarIngreso`) y Google de mentira, que como el de verdad no avisa nada si el navegador bloquea su ventana.
 */

vi.mock("../errores/aviso", () => ({ avisarError: () => undefined }));

/** Si la página tiene el foco: con la ventana de Google abierta lo tiene ella. */
let adelante = true;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
  adelante = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => adelante);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function google() {
  const toques: Array<() => void> = [];
  const inicios: Array<{ nonce?: string; callback: (r: { credential?: unknown }) => void }> = [];
  const api: GoogleId = {
    initialize: (c) => void inicios.push(c),
    renderButton: (lugar, o) => {
      const b = document.createElement("div");
      b.className = "boton-de-google";
      lugar.append(b);
      if (o.click_listener) toques.push(o.click_listener);
    },
  };
  const jwt = (): string => {
    const parte = (x: unknown): string => aBase64url(new TextEncoder().encode(JSON.stringify(x)));
    return `${parte({ alg: "RS256" })}.${parte({ sub: "1088", name: "Ana Flores", nonce: inicios.at(-1)?.nonce })}.${aBase64url(new Uint8Array(64).fill(3))}`;
  };
  return { api, tocar: () => toques.at(-1)?.(), elegir: () => inicios.at(-1)?.callback({ credential: jwt() }) };
}
const cliente = {
  desafio: async () => ({ tipo: "ok" as const, estado: 200, cuerpo: { desafio: aBase64url(new Uint8Array(32).fill(1)), vence: Date.now() + 300_000 } }),
  // La entrada queda en camino: la pantalla dice que está entrando.
  entrar: () => new Promise<never>(() => undefined),
};
const pasar = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

describe("mirar si Google abrió", () => {
  it("avisa una vez a los ocho segundos con la página adelante, y no si se deja de mirar", async () => {
    const aviso = vi.fn();
    vigilarQueAbraGoogle(aviso);
    await pasar(TOPE_SIN_GOOGLE_MS - 1_000);
    expect(aviso).not.toHaveBeenCalled();
    await pasar(60_000);
    expect(aviso).toHaveBeenCalledOnce();
    const otro = vi.fn();
    vigilarQueAbraGoogle(otro)();
    await pasar(60_000);
    expect(otro).not.toHaveBeenCalled();
  });

  it("con la ventana de Google abierta espera lo que haga falta, y cuenta desde que la persona vuelve", async () => {
    const aviso = vi.fn();
    vigilarQueAbraGoogle(aviso);
    await pasar(2_000);
    adelante = false;
    await pasar(300_000);
    expect(aviso).not.toHaveBeenCalled();
    adelante = true;
    await pasar(TOPE_SIN_GOOGLE_MS - 1_000);
    expect(aviso).not.toHaveBeenCalled();
    await pasar(1_000);
    expect(aviso).toHaveBeenCalledOnce();
  });

  it("en el celular, con la página tapada por la de Google, tampoco avisa", async () => {
    const aviso = vi.fn();
    vigilarQueAbraGoogle(aviso, { visibilityState: "hidden", hasFocus: () => true });
    await pasar(60_000);
    expect(aviso).not.toHaveBeenCalled();
  });
});

describe("la ventana de entrar", () => {
  const abrir = async (): Promise<{ g: ReturnType<typeof google>; cerrar: () => void; linea: () => string }> => {
    const g = google();
    const v = abrirVentanaDeEntrar({
      modo: "entrar",
      llave: { montarIngreso: (lugar, o) => montarIngreso(lugar, { ...o, google: async () => g.api, botonDeLasCampanas: async () => botonDeLasCampanas }), cliente, clienteDeGoogle: "x.example.org", red: "testnet" },
      alEntrar: () => undefined,
    });
    await pasar(0);
    expect(document.querySelector(".ent-goo-lugar .boton-de-google")).not.toBeNull();
    // La línea se ve solo cuando tiene algo que decir.
    return { g, cerrar: v.cerrar, linea: () => document.querySelector("#ent-linea:not([hidden])")?.textContent ?? "" };
  };

  it("si Google no abre, a los ocho segundos dice qué hacer con su botón a la vista, sin abrir nada ni mover el foco", async () => {
    const ventanas = vi.spyOn(window, "open").mockReturnValue(null);
    const { g, linea } = await abrir();
    const foco = document.activeElement;
    // Sin un toque, nada: la ventana abierta no apura a nadie.
    await pasar(20_000);
    expect(linea()).toBe("");
    g.tocar();
    await pasar(7_000);
    expect(linea()).toBe("");
    await pasar(1_000);
    expect(linea()).toBe(TEXTOS_DE_LA_ENTRADA.es.noAbre);
    expect(document.querySelector("#ent-linea")?.getAttribute("role")).toBe("status");
    expect(document.querySelector(".ent-goo-lugar .boton-de-google")).not.toBeNull();
    expect(document.activeElement).toBe(foco);
    expect(ventanas).not.toHaveBeenCalled();
  });

  it("tocarlo otra vez saca la línea, y si ahora abre y elige su cuenta, sigue de una", async () => {
    const { g, linea } = await abrir();
    g.tocar();
    await pasar(8_000);
    g.tocar();
    expect(linea()).toBe("");
    adelante = false;
    await pasar(30_000);
    g.elegir();
    adelante = true;
    await pasar(20_000);
    expect(document.querySelector(".ent-espera:not([hidden])")?.textContent).toBe(TEXTOS_DE_LA_ENTRADA.es.tarda);
  });

  it("cerrada la ventana de entrar, no queda nada contando", async () => {
    const { g, cerrar } = await abrir();
    g.tocar();
    cerrar();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("la pantalla que confirma con Google", () => {
  it("lo dice en su línea, con el botón de Google como única acción, y el toque siguiente la saca", async () => {
    const lugar = document.createElement("div");
    document.body.append(lugar);
    const g = google();
    const tocado = vi.fn();
    const p = montarP0a(
      { contenido: lugar },
      { proposito: "crear", cliente, clienteDeGoogle: "x.example.org", red: "testnet", idioma: () => "es", alListo: () => undefined, alTocar: tocado, google: async () => g.api, botonDeLasCampanas: async () => botonDeLasCampanas },
    );
    await pasar(0);
    const estado = (): string => lugar.querySelector(".cl-estado")?.textContent ?? "(sin línea)";
    g.tocar();
    await pasar(8_000);
    expect(estado()).toBe(TEXTOS_LLAVE.es.llP0aNoAbre);
    expect(lugar.querySelector<HTMLElement>(".ll-google")?.hidden).toBe(false);
    expect(lugar.querySelector<HTMLElement>(".cl-principal")?.hidden).toBe(true);
    g.tocar();
    expect(estado()).toBe("");
    expect(tocado).toHaveBeenCalledTimes(2);
    p.sacar();
    expect(vi.getTimerCount()).toBe(0);
  });
});
