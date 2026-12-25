// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { clave, claveSola, SEPARADOR } from "../personajes/clave";
import { losElegidosDe } from "../personajes-elegidos";
import { olvidarLaGente, quienEsQuien } from "../quien-es-quien";
import type { SalaDeCampana } from "../sala/campana-org";
import { app } from "../state";
import { marcarTocoSellar } from "../ui/logo-a-tiempo";
import { datosDelEnlace, enlaceEspectador, type DatosEspectador } from "../ui/espectador-enlace";
import { codigoDe, escribir, NADA } from "./codigo";
import { adelantarlos, OTRA_VEZ_MS, reponerlos, soltarlos, traerlos, traerlosYaSellada } from "./en-la-pantalla";
import { ACA, DE_LA_LISTA } from "./puesto";
import { CAMBIO, poner, vestirALaLista } from "./registro";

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
    const elegido = losElegidosDe(L);
    expect(L.map(elegido)).toEqual([undefined, RULOS, PIEL]);
  });

  it("el botón y Tu cuenta de quien organiza no toman lo que eligió alguien que se llama igual", async () => {
    ACA.cuenta = () => ({ address: "GORG", name: "Ana Quispe" });
    try {
      await una();
      expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
      expect(codigoDe(clave("Ana Quispe") ?? "")).toBe("");
      poner(ACA.cuenta(), RULOS);
      expect(codigoDe(clave("Ana Quispe") ?? "")).toBe(RULOS);
    } finally {
      ACA.cuenta = () => null;
    }
  });

  it("si nadie eligió no se dibuja nada de nuevo antes de Sellar, y quien organiza igual no viste a quien se llama como él", async () => {
    const cambio = vi.fn();
    document.addEventListener(CAMBIO, cambio);
    contesta = () => Response.json({ personajes: [] });
    await una();
    expect(sessionStorage.getItem(DE_LA_LISTA)).toBe("[]");
    expect(cambio).not.toHaveBeenCalled();
    poner({ address: "GORG", name: "Ana Quispe" }, RULOS);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
    document.removeEventListener(CAMBIO, cambio);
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

  it("con la lista cerrada alcanza con una lectura, y si la sala no contesta se le pregunta otra vez hasta que contesta", async () => {
    const esperas: number[] = [];
    let vez = 0;
    contesta = () => (++vez < 6 ? Response.json({}, { status: 503 }) : Response.json({ personajes: [[L[2], RULOS]] }));
    await traerlos(SALA, () => cuadro, async (ms) => void esperas.push(ms));
    expect(esperas).toEqual([...OTRA_VEZ_MS, OTRA_VEZ_MS.at(-1), OTRA_VEZ_MS.at(-1)]);
    expect(vez).toBe(6);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(RULOS);
    // Con la sala de antes se deja de preguntar.
    soltarlos();
    vez = 0;
    contesta = () => (vez++, Response.json({ error: "no-existe" }, { status: 404 }));
    await traerlos(SALA, () => cuadro, async () => undefined);
    expect(vez).toBe(1);
  });

  it("la lectura que se pidió mientras la lista pasaba al cuadro sirve, y la de otra sala no", async () => {
    adelantarlos(SALA);
    await traerlos(SALA, () => cuadro);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    adelantarlos({ ...SALA, id: "ZzZzZz99" });
    await traerlos(SALA, () => cuadro);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("al retomar una campaña cerrada el panel avisa por cada nombre que lee: con cientos, igual es una sola lectura", async () => {
    let suelta: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (suelta = r))));
    // Como `alCerrarReal`: uno pide antes de tiempo, y todos los que esperaban lo mismo siguen a la vez.
    const van = Array.from({ length: 150 }, () => (adelantarlos(SALA), traerlos(SALA, () => cuadro)));
    suelta(contesta());
    await Promise.all(van);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    // Y los nombres que se terminan de leer un momento después.
    for (let i = 0; i < 20; i++) {
      adelantarlos(SALA);
      await traerlos(SALA, () => cuadro);
    }
    expect(fetch).toHaveBeenCalledTimes(1);
    // Si se reabrió y se cerró de nuevo, se lee otra vez.
    soltarlos();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ personajes: [[L[2], RULOS]] })));
    await traerlos(SALA, () => cuadro);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(RULOS);
  });

  it("con la pestaña escondida no pregunta, y al volver a ella pregunta enseguida", async () => {
    vi.useFakeTimers();
    const escondida = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    contesta = () => Response.json({}, { status: 503 });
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
    } finally {
      soltarlos();
      escondida.mockRestore();
      vi.useRealTimers();
    }
  });

  it("al retomar una campaña ya sellada en otra pestaña se leen una vez, y nunca con un juego o un resultado a la vista", async () => {
    const sellada = { names: L } as unknown as typeof app.frozen;
    await traerlosYaSellada(SALA, () => cuadro);
    expect(fetch).not.toHaveBeenCalled();
    app.frozen = sellada;
    document.body.toggleAttribute("data-show", true);
    await traerlosYaSellada(SALA, () => cuadro);
    expect(fetch).not.toHaveBeenCalled();
    document.body.toggleAttribute("data-show", false);
    // El juego empezó mientras la sala contestaba: tarde.
    let suelta: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (suelta = r))));
    const trae = traerlosYaSellada(SALA, () => cuadro);
    document.body.toggleAttribute("data-show", true);
    suelta(contesta());
    await trae;
    expect(elDe(NOMBRES, "Ana Quispe")).toBe("");
    document.body.toggleAttribute("data-show", false);
    vi.stubGlobal("fetch", vi.fn(async () => contesta()));
    await traerlosYaSellada(SALA, () => cuadro);
    expect(elDe(NOMBRES, "Ana Quispe")).toBe(PIEL);
    // La que selló ya los tiene.
    await traerlosYaSellada(SALA, () => cuadro);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("elegir una sola cosa en la sala no le cambia lo demás a nadie: sigue la vuelta que le tocó en su lista", async () => {
    // Con el mismo nombre que otra persona, le toca otra vuelta.
    const nombres = ["Ana Quispe", "Nora Paz", "ANA QUISPE"];
    ponerEtiquetas(new Map(L.map((l, i) => [l, nombres[i]!])), "personas");
    olvidarLaGente();
    const antes = quienEsQuien(nombres).clave("ANA QUISPE")!, de = (): { pelo: string; cuerpo: string; cara: string; detalle: string } => { const { pelo, cuerpo, cara, detalle } = elegirMuneco(quienEsQuien(nombres).clave("ANA QUISPE")!); return { pelo, cuerpo, cara, detalle }; }, era = de();
    expect(antes.split(SEPARADOR)[1]).not.toBe("0");
    await una();
    expect(elDe(nombres, "ANA QUISPE")).toBe(PIEL);
    expect(de()).toEqual(era);
  });

  it("quien organiza no viste con lo suyo a quien se anotó y se llama igual, haya elegido alguien o no", async () => {
    poner({ address: "GORG", name: "Jose Paz" }, RULOS);
    expect(elDe(NOMBRES, "José Paz")).toBe(RULOS);
    contesta = () => Response.json({ personajes: [] });
    await una();
    expect(NOMBRES.map((n) => elDe(NOMBRES, n))).toEqual(["", "", ""]);
    // En una lista pegada sí va el suyo.
    cuadro = ["Beto Rojas", "Jose Paz"];
    olvidarLaGente();
    expect(elDe(cuadro, "Jose Paz")).toBe(RULOS);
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
  it("van todos los que se ven vestidos en la pantalla, también el de quien organiza con su nombre en la lista", () => {
    const codigo = escribir({ ...NADA, piel: 6 }, true), lista = ["Beto Rojas", "Ana Quispe", "Nora Paz"];
    poner({ address: "GANA", name: "Ana Quispe" }, codigo);
    expect(lista.map(losElegidosDe(lista))).toEqual([undefined, codigo, undefined]);
    expect(quienEsQuien(lista).clave("Ana Quispe")).toBe([claveSola("Ana Quispe"), "", codigo].join(SEPARADOR));
    poner(null);
    expect(lista.map(losElegidosDe(lista))).toEqual([undefined, undefined, undefined]);
  });

  const datos: DatosEspectador = { r: 1000, g: "race", p: "normal", w: 1, n: L, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "128", e: L.map((l, i) => [l, NOMBRES[i]!]), q: 1 };
  const ida = (d: object): DatosEspectador | null => datosDelEnlace(new URL(enlaceEspectador(d as DatosEspectador, "https://tinkazo.app")).hash);

  it("van con la lista, y lo que no es un personaje se ignora sin romper el enlace", () => {
    expect(ida({ ...datos, m: [[1, RULOS], [2, "200000" + "8"]] })?.m).toEqual([[1, RULOS], [2, "2000008"]]);
    expect(ida(datos)).not.toHaveProperty("m");
    const raro = ida({ ...datos, m: [[1, "<b>"], [9, PIEL], [-1, PIEL], ["1", PIEL], 7, [2, PIEL]] });
    expect(raro?.m).toEqual([[2, PIEL]]);
    expect(ida({ ...datos, m: "x" })?.n).toEqual(L);
  });
});
