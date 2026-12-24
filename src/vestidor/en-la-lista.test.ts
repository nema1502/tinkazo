// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { clave } from "../personajes/clave";
import { personajeElegido } from "../personajes-elegidos";
import { quienEsQuien } from "../quien-es-quien";
import type { SalaDeCampana } from "../sala/campana-org";
import { app } from "../state";
import { marcarTocoSellar } from "../ui/logo-a-tiempo";
import { datosDelEnlace, enlaceEspectador, type DatosEspectador } from "../ui/espectador-enlace";
import { codigoDe, escribir, NADA } from "./codigo";
import { CADA_MS, DESPUES_MS, reponerlos, soltarlos, traerlos } from "./en-la-pantalla";
import { DE_LA_LISTA } from "./puesto";
import { poner, vestirALaLista } from "./registro";

/** Los personajes de quienes se anotaron, en la pantalla de quien organiza y en el enlace para mirar. */
const RULOS = escribir({ ...NADA, peinado: 8 }), PIEL = escribir({ ...NADA, piel: 6 });
const SALA = { id: "AbCdEf12", token: "t".repeat(22), clave: "c".repeat(22), servicio: "https://sala.example.org", evento: "feria", red: "testnet" } as unknown as SalaDeCampana;
const L = ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa", "p1:bbbbbbbbbbbbbbbbbbbbbbbbbb", "p1:cccccccccccccccccccccccccc"];
const NOMBRES = ["José Paz", "Jose Paz", "Ana Quispe"];
const elDe = (nombres: readonly string[], quien: string): string => codigoDe(quienEsQuien(nombres).clave(quien) ?? "");
let cuadro: string[] = [], contesta: () => Response;
const una = async (): Promise<void> => {
  // Una sola vuelta: la espera hasta la próxima no termina.
  void traerlos(SALA, () => cuadro, () => new Promise(() => undefined));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r));
};

beforeEach(() => {
  marcarTocoSellar(false);
  app.frozen = null;
  soltarlos();
  sessionStorage.clear();
  localStorage.clear();
  poner(null);
  cuadro = [...L];
  ponerEtiquetas(new Map(L.map((l, i) => [l, NOMBRES[i]!])), "personas");
  contesta = () => Response.json({ personajes: [[L[1], RULOS], [L[2], PIEL]] });
  vi.stubGlobal("fetch", vi.fn(async () => contesta()));
});

describe("los personajes de la gente de una campaña", () => {
  it("cada quien sale con el suyo, y quien se llama casi igual sigue con el de su nombre", async () => {
    const antes = quienEsQuien(NOMBRES).clave("José Paz");
    await una();
    expect(NOMBRES.map((n) => elDe(NOMBRES, n))).toEqual(["", RULOS, PIEL]);
    expect(quienEsQuien(NOMBRES).clave("José Paz")).toBe(antes);
    // Por el nombre suelto, solo si hay una persona sola que se llama así.
    expect([codigoDe(clave("Jose Paz") ?? ""), codigoDe(clave("Ana Quispe") ?? "")]).toEqual(["", PIEL]);
    expect([personajeElegido(L[1]!), personajeElegido(L[0]!)]).toEqual([RULOS, undefined]);
  });

  it("en una lista pegada nadie cambia, aunque se llame igual", async () => {
    await una();
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    cuadro = ["Ana Quispe", "Beto Rojas"];
    expect(elDe(cuadro, "Ana Quispe")).toBe("");
  });

  it("al reabrir la lista vuelven los de sus nombres, y con el sorteo en marcha se quedan", async () => {
    await una();
    app.frozen = { names: L } as unknown as typeof app.frozen;
    soltarlos();
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    app.frozen = null;
    soltarlos();
    expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
    expect(sessionStorage.getItem(DE_LA_LISTA)).toBeNull();
  });

  it("lo que llega con Sellar ya tocado no cambia a nadie", async () => {
    let suelta: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (suelta = r))));
    const trae = traerlos(SALA, () => cuadro);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    app.frozen = { names: L } as unknown as typeof app.frozen;
    suelta(contesta());
    await trae;
    expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
  });

  it("quien cambia con la lista cerrada también se ve, y con la sala de antes se deja de preguntar", async () => {
    const esperas: number[] = [];
    let vez = 0;
    contesta = () => (vez++ === 0 ? Response.json({ personajes: [[L[2], PIEL]] }) : vez === 2 ? Response.json({ personajes: [[L[2], RULOS]] }) : Response.json({ error: "no-existe" }, { status: 404 }));
    await traerlos(SALA, () => cuadro, async (ms) => void esperas.push(ms));
    expect(esperas).toEqual([CADA_MS, CADA_MS]);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(RULOS);
  });

  it("sigue mirando mientras la lista esté cerrada, por más que pase el rato", async () => {
    const esperas: number[] = [];
    let vez = 0;
    // Recién mucho después de los diez minutos alguien cambia de personaje.
    contesta = () => (++vez < 120 ? Response.json({ personajes: [[L[2], PIEL]] }) : vez === 120 ? Response.json({ personajes: [[L[2], RULOS]] }) : Response.json({ error: "no-existe" }, { status: 404 }));
    await traerlos(SALA, () => cuadro, async (ms) => void esperas.push(ms));
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(RULOS);
    expect([esperas[0], esperas.at(-1)]).toEqual([CADA_MS, DESPUES_MS]);
  });

  it("con la pestaña escondida no pregunta ni gasta vueltas, y al volver a ella pregunta enseguida", async () => {
    vi.useFakeTimers();
    const escondida = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    try {
      void traerlos(SALA, () => cuadro);
      await vi.advanceTimersByTimeAsync(0);
      expect(fetch).toHaveBeenCalledTimes(1);
      escondida.mockReturnValue(true);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(fetch).toHaveBeenCalledTimes(1);
      escondida.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(fetch).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(CADA_MS);
      expect(fetch).toHaveBeenCalledTimes(3);
    } finally {
      soltarlos();
      escondida.mockRestore();
      vi.useRealTimers();
    }
  });

  it("desde el toque de Sellar nadie cambia, aunque el sello todavía no haya salido, y si no sale se sigue mirando", async () => {
    let suelta: (r: Response) => void = () => undefined, vuelta: () => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (suelta = r))));
    void traerlos(SALA, () => cuadro, () => new Promise<void>((r) => (vuelta = r)));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    marcarTocoSellar(true);
    suelta(contesta());
    await new Promise((r) => setTimeout(r));
    expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
    // Mientras dura el toque tampoco pregunta.
    vuelta();
    await new Promise((r) => setTimeout(r));
    expect(fetch).toHaveBeenCalledTimes(1);
    marcarTocoSellar(false);
    vuelta();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    suelta(contesta());
    await vi.waitFor(() => expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL));
  });

  it("si la lista se suelta en pleno toque, los de sus nombres vuelven recién al terminar", async () => {
    await una();
    vi.useFakeTimers();
    try {
      marcarTocoSellar(true);
      soltarlos();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
      marcarTocoSellar(false);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("al recargar siguen, sin un solo nombre guardado, y lo roto no viste a nadie", async () => {
    await una();
    const guardado = sessionStorage.getItem(DE_LA_LISTA)!;
    for (const n of NOMBRES) expect(guardado).not.toContain(n);
    soltarlos();
    sessionStorage.setItem(DE_LA_LISTA, guardado);
    reponerlos(() => cuadro);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    for (const malo of ["{", "7", '[["a"]]', `[["${L[2]}","<b>"]]`, `[["${L[2]}",7]]`]) {
      soltarlos();
      sessionStorage.setItem(DE_LA_LISTA, malo);
      reponerlos(() => cuadro);
      expect(elDe(NOMBRES, "Ana Quispe"), malo).toBe("");
    }
  });

  it("el personaje de la cuenta de este aparato y los de la lista andan juntos", () => {
    poner({ address: "GBETO", name: "Beto Rojas" }, RULOS);
    vestirALaLista(() => new Map([["Ana Quispe", PIEL]]));
    const van = ["Beto Rojas", "Ana Quispe", "Nora Paz"];
    expect(van.map((n) => elDe(van, n))).toEqual([RULOS, PIEL, ""]);
    vestirALaLista(null);
    expect(van.map((n) => elDe(van, n))).toEqual([RULOS, "", ""]);
  });
});

describe("en el enlace para mirar desde el celular", () => {
  const datos: DatosEspectador = { r: 1000, g: "race", p: "normal", w: 1, n: L, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "128", e: L.map((l, i) => [l, NOMBRES[i]!]), q: 1 };
  const ida = (d: object): DatosEspectador | null => datosDelEnlace(new URL(enlaceEspectador(d as DatosEspectador, "https://tinkazo.app")).hash);

  it("van con la lista, y lo que no es un personaje se ignora sin romper el enlace", () => {
    expect(ida({ ...datos, m: [[1, RULOS], [2, PIEL]] })?.m).toEqual([[1, RULOS], [2, PIEL]]);
    expect(ida(datos)).not.toHaveProperty("m");
    const raro = ida({ ...datos, m: [[1, "<b>"], [9, PIEL], [-1, PIEL], ["1", PIEL], 7, [2, PIEL]] });
    expect(raro?.m).toEqual([[2, PIEL]]);
    expect(ida({ ...datos, m: "x" })?.n).toEqual(L);
  });
});
