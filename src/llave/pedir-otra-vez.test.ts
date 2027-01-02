// @vitest-environment jsdom
/** La huella que no abre ninguna ventana: un botón para pedirla otra vez, en el mismo toque, sin apurar a quien la está poniendo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CON_ALGO_ENCIMA_MS, ID_DE_OTRA_VEZ, SIN_VENTANA_MS, TEXTO_DE_OTRA_VEZ, credencialesConOtraVez } from "./pedir-otra-vez";

interface Pedida {
  signal: AbortSignal;
  listo: (c: Credential | null) => void;
  no: (e: unknown) => void;
}
let pedidas: Pedida[] = [];
let adelante = true;
const navegador = {
  create: (o?: CredentialCreationOptions) => new Promise<Credential | null>((listo, no) => void pedidas.push({ signal: o?.signal as AbortSignal, listo, no })),
  get: (o?: CredentialRequestOptions) => new Promise<Credential | null>((listo, no) => void pedidas.push({ signal: o?.signal as AbortSignal, listo, no })),
};
const boton = (): HTMLButtonElement | null => document.getElementById(ID_DE_OTRA_VEZ) as HTMLButtonElement | null;
const CRED = { id: "x" } as Credential;

beforeEach(() => {
  vi.useFakeTimers();
  pedidas = [];
  adelante = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => adelante);
  document.body.replaceChildren(Object.assign(document.createElement("button"), { id: "btn-freeze" }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("la huella que no abre ninguna ventana", () => {
  it("se pide en el mismo turno, y si la persona la pone enseguida no aparece nada", async () => {
    const r = credencialesConOtraVez(() => navegador).get({});
    expect(pedidas).toHaveLength(1);
    vi.advanceTimersByTime(SIN_VENTANA_MS - 1_000);
    pedidas[0]?.listo(CRED);
    expect(await r).toBe(CRED);
    vi.advanceTimersByTime(CON_ALGO_ENCIMA_MS);
    expect(boton()).toBeNull();
  });

  it("con la página adelante y nada abierto, el botón la pide otra vez y corta la de antes", async () => {
    const r = credencialesConOtraVez(() => navegador).create({});
    vi.advanceTimersByTime(SIN_VENTANA_MS);
    expect(boton()?.textContent).toBe(TEXTO_DE_OTRA_VEZ.es);
    expect(pedidas).toHaveLength(1);
    boton()?.click();
    expect(pedidas).toHaveLength(2);
    expect([pedidas[0]?.signal.aborted, pedidas[1]?.signal.aborted]).toEqual([true, false]);
    expect(boton()).toBeNull();
    // Lo que diga la cortada no corta a la nueva.
    pedidas[0]?.no(new DOMException("cortada", "AbortError"));
    pedidas[1]?.listo(CRED);
    expect(await r).toBe(CRED);
  });

  it("a quien tiene la ventana del sistema encima no se lo apura", () => {
    adelante = false;
    void credencialesConOtraVez(() => navegador).get({});
    vi.advanceTimersByTime(CON_ALGO_ENCIMA_MS - 1_000);
    expect(boton()).toBeNull();
    vi.advanceTimersByTime(1_000);
    expect(boton()).not.toBeNull();
  });

  it("el corte de quien la pidió corta la que está en camino y saca el botón", async () => {
    const corte = new AbortController();
    const r = credencialesConOtraVez(() => navegador).get({ signal: corte.signal });
    vi.advanceTimersByTime(SIN_VENTANA_MS);
    boton()?.click();
    vi.advanceTimersByTime(SIN_VENTANA_MS);
    corte.abort();
    expect(pedidas[1]?.signal.aborted).toBe(true);
    expect(boton()).toBeNull();
    pedidas[1]?.no(new DOMException("cortada", "AbortError"));
    await expect(r).rejects.toThrow("cortada");
  });

  it("en la pantalla de preparar el aparato va ahí adentro", () => {
    const pantalla = document.createElement("div");
    pantalla.className = "ll-aparato";
    const accion = document.createElement("div");
    accion.className = "cl-accion";
    pantalla.append(accion);
    document.body.append(pantalla);
    void credencialesConOtraVez(() => navegador).create({});
    vi.advanceTimersByTime(SIN_VENTANA_MS);
    expect(accion.firstElementChild).toBe(boton());
  });
});
