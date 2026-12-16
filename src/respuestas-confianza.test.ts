import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EN_CAMINO_MS, PLAZO_MS, crearRespuestas } from "./respuestas-confianza";
import { SERVICIO_CONFIANZA } from "./confianza-activacion";
import { CONTADOR, refDe } from "./contar";
import deployments from "./stellar/deployments.json";
const ref = { net: "testnet", contract: deployments.testnet.contractId, id: "278" } as const;
const url = "https://simulado.example/v1/contar";
const MARCA = `tinkazo.confianza:testnet:${deployments.testnet.contractId}:278`;
/** Un almacenamiento en memoria, compartido por las instancias como el de un navegador entre pestañas y recargas. */
function memoria(): Storage & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, String(v)); },
    removeItem: (k: string) => { datos.delete(k); },
    clear: () => datos.clear(),
    key: (i: number) => [...datos.keys()][i] ?? null,
    get length() { return datos.size; },
  };
}
let fetcher = vi.fn();
let almacen = memoria();
/** La hora de las marcas: avanza solo cuando la prueba lo dice. */
let ahora = 1_800_000_000_000;
/** Pasa el plazo de los envíos en camino: lo que sigue sin confirmar pasa a ser duda. */
const vencePlazo = (): void => { ahora += EN_CAMINO_MS; };
beforeEach(() => {
  ahora = 1_800_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => ahora);
  fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  almacen = memoria();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "" });
  vi.stubGlobal("navigator", { doNotTrack: null });
  vi.stubGlobal("document", { prerendering: false });
  vi.stubGlobal("localStorage", almacen);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("el servicio de respuestas está prendido con su propia dirección, aparte del contador del embudo", () => {
  // El contador se prende aparte (src/contar.ts); este servicio tiene su propia constante.
  expect(typeof CONTADOR).toBe("string");
  expect(SERVICIO_CONFIANZA).toBe("https://c.tinkazo.app/v1/contar");
  expect(crearRespuestas().disponible(ref)).toBe(true);
});
it("prendido, la pregunta sigue sin aparecer en localhost, en la demo, en un ensayo ni sin un sorteo anclado", () => {
  const sender = crearRespuestas();
  vi.stubGlobal("location", { hostname: "localhost", search: "" });
  expect(sender.disponible(ref)).toBe(false);
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "?demo=wheel" });
  expect(sender.disponible(ref)).toBe(false);
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "" });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => k === "tinkazo.ensayo" ? "1" : null });
  expect(sender.disponible(ref)).toBe(false);
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  expect(sender.disponible({ ...ref, contract: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" })).toBe(false);
  expect(sender.disponible(ref)).toBe(true);
});

it("un comprobante sin anclar no llega a montar la pregunta", () => {
  // verificar.html monta la pregunta solo si refDe da una referencia: sin red, contrato y número no hay.
  expect(refDe({})).toBeUndefined();
  expect(refDe({ net: "testnet", contract: deployments.testnet.contractId })).toBeUndefined();
});
it.each(["yes", "no", "unsure"] as const)("solo transmite la respuesta %s y la referencia, con CORS legible y un plazo", async (answer) => {
  const sender = crearRespuestas(url);
  expect(await sender.enviar(ref, answer)).toBe("recibida");
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(url, {
    method: "POST", mode: "cors", credentials: "omit", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({ e: "proof_trust", p: { answer }, ref }),
    signal: expect.any(AbortSignal),
  });
  expect(await sender.enviar(ref, answer)).toBe("recibida");
  expect(fetcher).toHaveBeenCalledTimes(1);
  // La marca dice solo que ya respondiste, nunca la respuesta.
  expect([...almacen.datos.entries()]).toEqual([[MARCA, "1"]]);
});
it("el envío lleva un plazo de diez segundos", async () => {
  const signal = new AbortController().signal;
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  await crearRespuestas(url).enviar(ref, "yes");
  expect(PLAZO_MS).toBe(10_000);
  expect(timeout).toHaveBeenCalledWith(10_000);
  expect(fetcher.mock.calls[0]![1].signal).toBe(signal);
});
it("marca el envío antes de mandarlo, bloquea doble clic y recuerda la confirmación en este navegador", async () => {
  let resolve!: (x: Response) => void;
  fetcher.mockImplementation(() => new Promise<Response>((r) => { resolve = r; }));
  const sender = crearRespuestas(url);
  const first = sender.enviar(ref, "yes");
  expect(almacen.getItem(MARCA)).toMatch(/^saliendo:./);
  expect(await sender.enviar(ref, "no")).toBe("pendiente");
  resolve(new Response(null, { status: 204 }));
  expect(await first).toBe("recibida");
  expect(almacen.getItem(MARCA)).toBe("1");
  expect(crearRespuestas(url).confirmada(ref)).toBe(true);
  expect(crearRespuestas(url).enDuda(ref)).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("otra pestaña con un envío en camino: esta lo ve en camino y no manda, ni como reintento", async () => {
  let resolve!: (x: Response) => void;
  fetcher.mockImplementation(() => new Promise<Response>((r) => { resolve = r; }));
  const unaPestana = crearRespuestas(url);
  const otraPestana = crearRespuestas(url);
  const first = unaPestana.enviar(ref, "yes");
  expect(otraPestana.enCamino(ref)).toBe(EN_CAMINO_MS);
  // La que manda no se ve a sí misma en camino.
  expect(unaPestana.enCamino(ref)).toBe(0);
  expect(await otraPestana.enviar(ref, "no")).toBe("pendiente");
  expect(await otraPestana.enviar(ref, "no", true)).toBe("pendiente");
  expect(fetcher).toHaveBeenCalledTimes(1);
  resolve(new Response(null, { status: 204 }));
  await first;
  expect(await otraPestana.enviar(ref, "no")).toBe("recibida");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([400, 403, 411, 413, 429])("con %s seguro no se guardó: da rechazada, borra la marca y se puede probar de nuevo sin aviso", async (status) => {
  fetcher.mockResolvedValue(new Response(null, { status }));
  const sender = crearRespuestas(url);
  expect(await sender.enviar(ref, "no")).toBe("rechazada");
  expect(sender.confirmada(ref)).toBe(false);
  expect(sender.enDuda(ref)).toBe(false);
  expect(almacen.getItem(MARCA)).toBeNull();
  // Sin ninguna duda, tampoco queda la anotación del envío rechazado.
  expect(almacen.datos.size).toBe(0);
  fetcher.mockResolvedValue(new Response(null, { status: 204 }));
  expect(await sender.enviar(ref, "no")).toBe("recibida");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it.each([500, 503, 200, "perdida", "plazo"])("con %s queda en duda, también al recargar, y solo un reintento pedido vuelve a mandar", async (caso) => {
  if (typeof caso === "number") fetcher.mockResolvedValue(new Response(null, { status: caso }));
  else if (caso === "plazo") fetcher.mockRejectedValue(new DOMException("plazo vencido", "TimeoutError"));
  else fetcher.mockRejectedValue(new Error("red"));
  const sender = crearRespuestas(url);
  expect(await sender.enviar(ref, "no")).toBe("incierta");
  expect(sender.confirmada(ref)).toBe(false);
  expect(almacen.getItem(MARCA)).toMatch(/^saliendo:./);
  // Sin pedir el reintento no sale nada, ni en esta página ni después de recargar.
  expect(await sender.enviar(ref, "no")).toBe("incierta");
  // Recargada antes del plazo, lo ve en camino. Después, en duda.
  expect(crearRespuestas(url).enCamino(ref)).toBeGreaterThan(0);
  vencePlazo();
  const recargada = crearRespuestas(url);
  expect(recargada.enCamino(ref)).toBe(0);
  expect(recargada.enDuda(ref)).toBe(true);
  expect(await recargada.enviar(ref, "yes")).toBe("incierta");
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockResolvedValue(new Response(null, { status: 204 }));
  expect(await recargada.enviar(ref, "yes", true)).toBe("recibida");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(almacen.getItem(MARCA)).toBe("1");
});
it.each([400, 403, 411, 413, 429])("un reintento rechazado con %s después de una duda no se toma como duda propia y deja la marca de antes", async (status) => {
  almacen.setItem(MARCA, "saliendo");
  fetcher.mockResolvedValue(new Response(null, { status }));
  const sender = crearRespuestas(url);
  expect(await sender.enviar(ref, "yes", true)).toBe("otraEnDuda");
  expect(sender.enDuda(ref)).toBe(true);
  expect(almacen.getItem(MARCA)).toBe("saliendo");
});
/** Un fetch que no contesta hasta que la prueba lo decide, uno por envío, en orden. */
function colgados(): Array<(x: Response) => void> {
  const resolvers: Array<(x: Response) => void> = [];
  fetcher.mockImplementation(() => new Promise<Response>((r) => { resolvers.push(r); }));
  return resolvers;
}
it("un rechazo en una pestaña no borra la confirmación que dejó otra", async () => {
  const resolvers = colgados();
  const una = crearRespuestas(url);
  const otra = crearRespuestas(url);
  const primero = una.enviar(ref, "yes");
  vencePlazo();
  const segundo = otra.enviar(ref, "yes", true);
  resolvers[1]!(new Response(null, { status: 204 }));
  expect(await segundo).toBe("recibida");
  resolvers[0]!(new Response(null, { status: 429 }));
  expect(await primero).toBe("recibida");
  expect(almacen.getItem(MARCA)).toBe("1");
  expect(crearRespuestas(url).confirmada(ref)).toBe(true);
});
it("un rechazo en una pestaña no toca la marca del envío en camino de otra, y no dice que no se guardó", async () => {
  const resolvers = colgados();
  const una = crearRespuestas(url);
  const otra = crearRespuestas(url);
  const primero = una.enviar(ref, "yes");
  const marcaDeUna = almacen.getItem(MARCA);
  vencePlazo();
  const segundo = otra.enviar(ref, "no", true);
  const marcaDeOtra = almacen.getItem(MARCA);
  expect(marcaDeOtra).toMatch(/^saliendo:./);
  expect(marcaDeOtra).not.toBe(marcaDeUna);
  resolvers[0]!(new Response(null, { status: 400 }));
  // No se guardó este, pero el de la otra sigue en camino: no dice que no se guardó.
  expect(await primero).toBe("otraEnDuda");
  expect(almacen.getItem(MARCA)).toBe(marcaDeOtra);
  // El envío de la otra se queda sin confirmar: al recargar, la duda sigue.
  resolvers[1]!(new Response(null, { status: 503 }));
  expect(await segundo).toBe("incierta");
  expect(crearRespuestas(url).enDuda(ref)).toBe(true);
});
it("si los dos envíos se rechazan, cada uno deshace solo lo suyo y queda sin marca", async () => {
  const resolvers = colgados();
  const una = crearRespuestas(url);
  const otra = crearRespuestas(url);
  const primero = una.enviar(ref, "yes");
  const marcaDeUna = almacen.getItem(MARCA);
  vencePlazo();
  const segundo = otra.enviar(ref, "no", true);
  resolvers[1]!(new Response(null, { status: 429 }));
  // La otra devuelve la marca de la primera, que sigue sin respuesta.
  expect(await segundo).toBe("otraEnDuda");
  expect(almacen.getItem(MARCA)).toBe(marcaDeUna);
  resolvers[0]!(new Response(null, { status: 429 }));
  expect(await primero).toBe("rechazada");
  expect(almacen.getItem(MARCA)).toBeNull();
  expect(almacen.datos.size).toBe(0);
});
it("si los dos envíos se rechazan y el primero que salió se rechaza antes, tampoco queda una duda para siempre", async () => {
  const resolvers = colgados();
  const una = crearRespuestas(url);
  const otra = crearRespuestas(url);
  const primero = una.enviar(ref, "yes");
  vencePlazo();
  const segundo = otra.enviar(ref, "no", true);
  resolvers[0]!(new Response(null, { status: 429 }));
  // El de la otra sigue en camino: no dice que no se guardó.
  expect(await primero).toBe("otraEnDuda");
  resolvers[1]!(new Response(null, { status: 429 }));
  // La otra devolvería la marca de la primera, que ya se sabe rechazada: no queda nada.
  expect(await segundo).toBe("rechazada");
  expect(almacen.getItem(MARCA)).toBeNull();
  expect(almacen.datos.size).toBe(0);
  const recargada = crearRespuestas(url);
  expect(recargada.enDuda(ref)).toBe(false);
  expect(recargada.enCamino(ref)).toBe(0);
});
it("un envío sin respuesta pasa de en camino a duda cuando vence su plazo", async () => {
  colgados();
  void crearRespuestas(url).enviar(ref, "yes");
  const otra = crearRespuestas(url);
  expect(otra.enCamino(ref)).toBe(EN_CAMINO_MS);
  ahora += EN_CAMINO_MS - 1;
  expect(otra.enCamino(ref)).toBe(1);
  ahora += 1;
  expect(otra.enCamino(ref)).toBe(0);
  expect(otra.enDuda(ref)).toBe(true);
  expect(EN_CAMINO_MS).toBeGreaterThan(PLAZO_MS);
});
it("si no se puede escribir la marca después de una duda, no sale nada y sigue en duda", async () => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => k === MARCA ? "saliendo" : null, setItem: () => { throw Error("lleno"); }, removeItem: () => undefined });
  expect(await crearRespuestas(url).enviar(ref, "yes", true)).toBe("otraEnDuda");
  expect(fetcher).not.toHaveBeenCalled();
});
it("si el navegador deja de guardar la marca con la pregunta a la vista, no sale nada y lo dice como del navegador", async () => {
  const sender = crearRespuestas(url);
  expect(sender.disponible(ref)).toBe(true);
  almacen.setItem = () => { throw Error("lleno"); };
  expect(await sender.enviar(ref, "yes")).toBe("sinGuardar");
  expect(fetcher).not.toHaveBeenCalled();
});
it("la prueba de guardar usa el largo de la marca real: un almacenamiento casi lleno no la pasa", () => {
  // Entra una clave y un valor chicos (como la prueba de antes, 25 caracteres), pero no los de la marca.
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => almacen.getItem(k),
    setItem: (k: string, v: string) => { if (k.length + v.length > 40) throw Error("lleno"); almacen.setItem(k, v); },
    removeItem: (k: string) => almacen.removeItem(k),
  });
  expect(MARCA.length).toBeGreaterThan(40);
  expect(crearRespuestas(url).disponible(ref)).toBe(false);
});
it("la prueba de escritura queda para disponible: enviar no la repite", async () => {
  const escritas: string[] = [];
  const setItem = almacen.setItem;
  almacen.setItem = (k: string, v: string) => { escritas.push(k); setItem(k, v); };
  expect(await crearRespuestas(url).enviar(ref, "yes")).toBe("recibida");
  expect(escritas).toEqual([MARCA, MARCA]);
});
it("si el navegador no deja escribir y leer, la pregunta no se ofrece y no sale nada", async () => {
  vi.stubGlobal("localStorage", { getItem: () => { throw Error(); }, setItem: () => { throw Error(); }, removeItem: () => { throw Error(); } });
  expect(crearRespuestas(url).disponible(ref)).toBe(false);
  // Si igual se intenta, no sale nada, y lo que falla es el navegador, no el servicio.
  expect(await crearRespuestas(url).enviar(ref, "unsure")).toBe("sinGuardar");
  // Uno que acepta escribir pero no guarda nada tampoco sirve para recordar.
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  expect(crearRespuestas(url).disponible(ref)).toBe(false);
  expect(await crearRespuestas(url).enviar(ref, "unsure")).toBe("sinGuardar");
  expect(fetcher).not.toHaveBeenCalled();
});
it("avisa cuando otra pestaña cambia la marca de este sorteo, y no por otras claves", () => {
  const oyentes: Array<(e: { key: string | null }) => void> = [];
  vi.stubGlobal("addEventListener", (tipo: string, fn: (e: { key: string | null }) => void) => { if (tipo === "storage") oyentes.push(fn); });
  const fn = vi.fn();
  crearRespuestas(url).alCambiar(ref, fn);
  expect(oyentes).toHaveLength(1);
  oyentes[0]!({ key: "tinkazo.lang" });
  expect(fn).not.toHaveBeenCalled();
  oyentes[0]!({ key: MARCA });
  oyentes[0]!({ key: null });
  expect(fn).toHaveBeenCalledTimes(2);
});
it("respeta privacidad, práctica, demo, host, prerender y referencia", async () => {
  const sender = crearRespuestas(url);
  for (const nav of [{ doNotTrack: "1" }, { globalPrivacyControl: true }, { webdriver: true }]) {
    vi.stubGlobal("navigator", nav);
    expect(await sender.enviar(ref, "yes")).toBe("bloqueada");
  }
  vi.stubGlobal("navigator", {});
  for (const hostname of ["localhost", "www.tinkazo.app", "preview.vercel.app"]) {
    vi.stubGlobal("location", { hostname, search: "" });
    expect(await sender.enviar(ref, "yes")).toBe("bloqueada");
  }
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "?demo=wheel" });
  expect(await sender.enviar(ref, "yes")).toBe("bloqueada");
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "" });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => k === "tinkazo.ensayo" ? "1" : null });
  expect(await sender.enviar(ref, "yes")).toBe("bloqueada");
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal("document", { prerendering: true });
  expect(await sender.enviar(ref, "yes")).toBe("bloqueada");
  vi.stubGlobal("document", {});
  expect(await sender.enviar({ ...ref, id: "0" }, "yes")).toBe("bloqueada");
  // Sin dirección (la pregunta apagada) no sale nada.
  expect(await crearRespuestas("").enviar(ref, "yes")).toBe("bloqueada");
  expect(fetcher).not.toHaveBeenCalled();
  expect(almacen.datos.size).toBe(0);
});
