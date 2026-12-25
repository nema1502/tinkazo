// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { ana, NADA, REVISION, servicioDeMentira, SESION, VALE } from "./ayuda-de-pruebas";
import { abrir, anular, borrar, mostrar, volvio } from "./pedidos";
import { estado, llego } from "./servicio";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("cada pedido va a su ruta con la sesión en la cabecera, y anular va sin ninguna", async () => {
  const s = servicioDeMentira({});
  const q = ana(), datos = { nombre: "Ana", apellido: "Rojas Poma", idioma: "es", vuelta: "/", texto: "x" } as const;
  await estado(q);
  await abrir(q, datos);
  await volvio(q, REVISION);
  await mostrar(q, "corto");
  await borrar(q, false);
  await borrar(q, true);
  await anular("mainnet", REVISION);
  expect(s.pedidos.map((p) => p.ruta)).toEqual(["GET /", "POST /abrir", "POST /vuelta", "POST /mostrar", "DELETE /", "DELETE /?todo=1", "POST /anular"]);
  expect(s.pedidos.map((p) => p.sesion)).toEqual([...Array<string>(6).fill(`Bearer ${SESION}`), null]);
  expect(s.pedidos[1]?.cuerpo).toEqual(datos);
  expect(s.pedidos[6]?.cuerpo).toEqual({ revision: REVISION });
  // Ni la sesión ni el nombre viajan en una dirección.
  for (const [u] of vi.mocked(fetch).mock.calls) expect(String(u)).not.toMatch(/tk1|Ana/u);
});

it("sin sesión no sale ningún pedido, y sin servicio tampoco", async () => {
  const s = servicioDeMentira({ "GET /": [[200, NADA]] });
  expect(await estado(ana({ token: async () => null }))).toEqual({ tipo: "sesion" });
  for (const url of ["", "http://portero.example.org", "cualquier cosa"]) {
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", url);
    expect(await estado(ana())).toEqual({ tipo: "apagado" });
  }
  expect(s.pedidos).toEqual([]);
});

it("sin internet, o con una respuesta que no se entiende, no lanza", async () => {
  servicioDeMentira({ "GET /": ["sin-red", [200, "hola"]] });
  expect(await estado(ana())).toEqual({ tipo: "sin-red" });
  expect(await estado(ana())).toEqual({ tipo: "fallo" });
});

it("si el servicio tarda más que el plazo no se dice que no hay internet. Sin conexión, sí", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const linea = vi.spyOn(navigator, "onLine", "get");
  for (const [hay, tipo] of [[true, "fallo"], [false, "sin-red"]] as const) {
    vi.resetModules();
    linea.mockReturnValue(hay);
    servicioDeMentira({});
    vi.stubGlobal("fetch", (_: string, o: RequestInit) => new Promise((_listo, falla) => o.signal?.addEventListener("abort", () => falla(new DOMException("corte", "AbortError")))));
    const va = (await import("./servicio")).estado(ana());
    await vi.advanceTimersByTimeAsync(12_100);
    expect(await va).toEqual({ tipo });
  }
  linea.mockRestore();
  vi.useRealTimers();
});

it("el vale de su conexión viaja al abrir y al volver. Sin vale, o con algo que no lo es, se sigue igual", async () => {
  const q = ana(), datos = { nombre: "Ana", apellido: "Rojas", idioma: "es", vuelta: "/", texto: "x" } as const;
  const s = servicioDeMentira({}, { vale: VALE });
  await abrir(q, datos);
  await volvio(q, REVISION);
  expect(await llego(q)).not.toBeNull();
  expect(s.pedidos.map((p) => [p.ruta, p.cuerpo])).toEqual([["POST /abrir", { ...datos, vale: VALE }], ["POST /vuelta", { revision: REVISION, vale: VALE }], ["POST /vuelta", { vale: VALE }]]);
  for (const vale of [null, "<b>", "1_2_3"]) {
    const otro = servicioDeMentira({}, { vale });
    await volvio(q, REVISION);
    expect(await llego(q)).toBeNull();
    expect(otro.pedidos.map((p) => p.cuerpo)).toEqual([{ revision: REVISION }]);
  }
});

it("un portero sin estas rutas frena el pedido con sesión: es apagado, y no falta de internet", async () => {
  const casos = [["falta", "apagado"], ["sin-red", "sin-red"], ["esta", "sin-red"]] as const;
  for (const [sinSesion, tipo] of casos) {
    vi.resetModules();
    const { estado: preguntar } = await import("./servicio");
    servicioDeMentira({ "GET /": ["sin-red"] }, { sinSesion });
    expect(await preguntar(ana()), sinSesion).toEqual({ tipo });
  }
  // Si ya había contestado, lo que falla después es la conexión.
  vi.resetModules();
  const { estado: preguntar } = await import("./servicio");
  servicioDeMentira({ "GET /": [[200, NADA], "sin-red"] }, { sinSesion: "falta" });
  expect((await preguntar(ana())).tipo).toBe("visto");
  expect(await preguntar(ana())).toEqual({ tipo: "sin-red" });
});

it("una sesión que tarda en llegar es una falla del momento. Una que ya no está pide entrar", async () => {
  const s = servicioDeMentira({});
  expect(await estado(ana({ token: async () => { throw new Error("tarda"); } }))).toEqual({ tipo: "fallo" });
  expect(await estado(ana({ token: async () => null }))).toEqual({ tipo: "sesion" });
  expect(s.pedidos).toEqual([]);
});
