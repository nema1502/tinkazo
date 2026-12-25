// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Borrar la campaña al salir la suelta de verdad (#845): el panel abierto en esa página, y el de otra pestaña, dejan de manejar la sala, y
 * nada la vuelve a guardar.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { CLAVE_BORRADAS, type SalaDeCampana, guardarOrg, guardarTokenDeEvento } from "../sala/campana-org";
import { AHORA, SALA, TOKEN, type Mundo, type Panel, alta, boton, botones, cerrarTodos, confirmarCierre, filasDe, mundo, nuevoPanel, suelta, vistaDe } from "./campana-sala-mundo";
import { depsReales } from "./campana-sala";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { mirarLaCampanaAlSalir } from "./salir-campana";
import { marcarToqueQueEspera } from "./toque-que-espera";

const ANA = cuentaDePrueba(5);
const DE_ANA: SalaDeCampana = { ...SALA, red: "mainnet" };

beforeEach(() => {
  // Solo la fecha: el reloj de las esperas es el de verdad.
  vi.useFakeTimers({ toFake: ["Date"], now: AHORA });
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => {
  cerrarTodos();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** El panel con la campaña abierta de Ana, que ya salió de su cuenta: sin sesión la sala se maneja con su token. */
async function conSuCampana(preparar: (d: Mundo["deps"]) => void = () => undefined): Promise<{ m: Mundo; p: Panel; enElCuadro: unknown[] }> {
  guardarOrg(localStorage, { sala: DE_ANA, cuenta: ANA, fase: "abierta", activada: true }, AHORA);
  guardarTokenDeEvento(localStorage, { evento: DE_ANA.evento, token: TOKEN, cuenta: ANA });
  const m = mundo({ almacen: localStorage });
  m.red = "mainnet";
  m.cuenta = null;
  m.sala.fase = "abierta";
  const enElCuadro: unknown[] = [];
  m.deps.alApartar = (_s, laQuePuso) => void enElCuadro.push(laQuePuso);
  preparar(m.deps);
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  await alta(m, 1, "Ana");
  await alta(m, 2, "Nora");
  await vi.waitFor(() => expect(filasDe(p)).toHaveLength(2));
  return { m, p, enElCuadro };
}
const todo = (): string => JSON.stringify(Object.keys(localStorage).map((k) => localStorage.getItem(k)));
async function borrarla(): Promise<void> {
  await mirarLaCampanaAlSalir([ANA], { cuandoSePueda: (f) => f(), ocupada: () => false, decir: () => undefined }, async () => true);
  [...document.querySelectorAll<HTMLButtonElement>(".salir-campana button")].find((b) => b.textContent === "Borrarla")?.click();
}
/** La lista de Ana cerrada, y el paso que la lleva al cuadro ya terminado. `puesta`: la huella con que lo dejó, o nada si no lo tocó. */
async function conLaListaCerrada(puesta: string): Promise<{ m: Mundo; p: Panel; cuadro: { huella: string }; enElCuadro: unknown[] }> {
  const cuadro = { huella: "" };
  let miradas = 0;
  const { m, p, enElCuadro } = await conSuCampana((d) => {
    const cerrar = d.alCerrar;
    d.alCerrar = async (...x) => {
      await cerrar(...x);
      cuadro.huella = puesta;
    };
    d.huellaDelCuadro = () => cuadro.huella;
    d.listaPasada = () => (miradas++, cuadro.huella === "la-de-ana");
  });
  miradas = 0;
  boton(p, "Cerrar la lista").click();
  await confirmarCierre(m, p, "Cerrar con 2 personas");
  await vi.waitFor(() => expect(m.cerradas).toHaveLength(1));
  await vi.waitFor(() => expect(miradas).toBeGreaterThan(0));
  return { m, p, cuadro, enElCuadro };
}
/** Lo mismo, pero en otra pestaña: esta página no oye el aviso de la suya. */
async function borrarlaEnOtraPestana(): Promise<void> {
  const callado = vi.spyOn(document, "dispatchEvent").mockReturnValue(true);
  await borrarla();
  callado.mockRestore();
}
function yaNoLaManeja(m: Mundo, p: Panel): void {
  expect(vistaDe(p)).toBe("elegir");
  expect(filasDe(p)).toEqual([]);
  expect(m.paradas).toBeGreaterThan(0);
  expect(botones(p).map((b) => b.textContent)).not.toContain("Cerrar la lista");
  expect(todo()).not.toContain(TOKEN);
}

describe("la campaña que se borró al salir", () => {
  it("el panel de esa página la suelta en el acto, y lo que quedaba pendiente no la vuelve a guardar ni a mover", async () => {
    const { m, p } = await conSuCampana();
    boton(p, "15 minutos más").click();
    await vi.waitFor(() => expect(m.fases).toHaveLength(1));
    await borrarla();
    yaNoLaManeja(m, p);
    await m.correr(60 * 60_000);
    expect(m.fases).toHaveLength(1);
    yaNoLaManeja(m, p);
  });

  it("el de otra pestaña tampoco la vuelve a guardar, y la suelta apenas se entera", async () => {
    const { m, p } = await conSuCampana();
    await borrarlaEnOtraPestana();
    expect(vistaDe(p)).toBe("abierta");
    // Todavía no oyó nada: alguien se va de la lista y el panel guarda lo suyo.
    m.escucha().alEquipoQuitado?.(1);
    await vi.waitFor(() => expect(filasDe(p)).toHaveLength(1));
    expect(todo()).not.toContain(TOKEN);
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: localStorage.getItem(CLAVE_BORRADAS) }));
    yaNoLaManeja(m, p);
  });

  it("una pestaña dormida que no oyó nada la suelta al volver a verse", async () => {
    const { m, p } = await conSuCampana();
    await borrarlaEnOtraPestana();
    document.dispatchEvent(new Event("visibilitychange"));
    yaNoLaManeja(m, p);
  });

  it("con la lista ya pasada al sorteo, el cuadro se vacía con ella", async () => {
    const { m, p, cuadro, enElCuadro } = await conLaListaCerrada("la-de-ana");
    expect(cuadro.huella).toBe("la-de-ana");
    await borrarla();
    expect(enElCuadro).toEqual(["la-de-ana"]);
    yaNoLaManeja(m, p);
  });

  it.each([
    ["el paso terminó sin poner su lista y hay una propia", "", "una-propia", undefined],
    ["la suya se puso y después se cambió", "la-de-ana", "una-propia", "la-de-ana"],
  ])("si %s, el cuadro recibe lo que la campaña puso de verdad", async (_cual, puesta, despues, laQuePuso) => {
    const { m, p, cuadro, enElCuadro } = await conLaListaCerrada(puesta);
    cuadro.huella = despues;
    await borrarlaEnOtraPestana();
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: "x" }));
    expect(enElCuadro).toEqual([laQuePuso]);
    yaNoLaManeja(m, p);
  });

  it("otro sorteo ya hecho y todavía a la vista no la retiene", async () => {
    const { m, p, enElCuadro } = await conSuCampana((d) => {
      d.listaBloqueada = () => true;
      d.sorteoTerminado = () => true;
      d.huellaDelCuadro = () => "la-del-otro";
    });
    await borrarla();
    expect(enElCuadro).toEqual([undefined]);
    yaNoLaManeja(m, p);
  });

  it("si el sorteo ya hecho es el de su lista, la conserva", async () => {
    const { m, p } = await conLaListaCerrada("la-de-ana");
    m.deps.listaBloqueada = () => true;
    m.deps.sorteoTerminado = () => true;
    await borrarlaEnOtraPestana();
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: "x" }));
    expect(vistaDe(p)).toBe("cerrada");
  });

  it("con otro sorteo sin terminar espera, y la suelta cuando se destraba", async () => {
    let trabada = true;
    const { m, p } = await conSuCampana((d) => {
      d.listaBloqueada = () => trabada;
    });
    await borrarla();
    expect(vistaDe(p)).toBe("abierta");
    trabada = false;
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1, clave: "sigLista" } }));
    yaNoLaManeja(m, p);
  });

  /** La campaña de Ana con la lista cerrada y ya en el cuadro, y la sala sin contestar: el panel todavía no tiene la sala. */
  async function sinConexion(): Promise<{ m: Mundo; p: Panel; cuadro: { huella: string }; enElCuadro: unknown[] }> {
    guardarOrg(localStorage, { sala: DE_ANA, cuenta: ANA, fase: "cerrada", activada: true }, AHORA);
    const m = mundo({ almacen: localStorage });
    m.red = "mainnet";
    m.cuenta = null;
    m.deps.estado = async () => "red";
    const cuadro = { huella: "la-de-ana" }, enElCuadro: unknown[] = [];
    m.deps.huellaDelCuadro = () => cuadro.huella;
    m.deps.listaPasada = () => cuadro.huella === "la-de-ana";
    m.deps.alApartar = (s, laQuePuso) => void enElCuadro.push([s.id, laQuePuso]);
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sin-red"));
    return { m, p, cuadro, enElCuadro };
  }

  it("sin conexión con la sala, el cuadro también se vacía", async () => {
    const { p, enElCuadro } = await sinConexion();
    await borrarla();
    expect(enElCuadro).toEqual([[DE_ANA.id, "la-de-ana"]]);
    expect(vistaDe(p)).toBe("elegir");
  });

  it("y si después de eso se cambió la lista, el cuadro igual sabe cuál era la de la campaña", async () => {
    const { cuadro, enElCuadro } = await sinConexion();
    cuadro.huella = "otra";
    await borrarla();
    expect(enElCuadro).toEqual([[DE_ANA.id, "la-de-ana"]]);
  });

  it("el panel la suelta mientras lo anotado todavía dice qué lista pasó, y después se borra", async () => {
    const { m } = await sinConexion();
    localStorage.setItem("tinkazo.campana.sorteos", JSON.stringify([{ evento: DE_ANA.evento, red: "mainnet", contrato: "C1", huella: "aa", premios: 1, organizadora: ANA, pasadaEn: AHORA }]));
    let alSoltar: string | null = null;
    m.deps.alApartar = () => void (alSoltar = localStorage.getItem("tinkazo.campana.sorteos"));
    await borrarla();
    expect(alSoltar).toContain('"huella":"aa"');
    expect(localStorage.getItem("tinkazo.campana.sorteos")).toBeNull();
  });

  it("con el toque de Sellar en curso no la suelta, y la suelta si ese toque termina sin sellar", async () => {
    let enCurso = true;
    let termino: () => void = () => undefined;
    const dejo = vi.fn();
    const { m, p } = await conSuCampana((d) => {
      d.toqueDeSellar = { enCurso: () => enCurso, alCambiar: (f) => ((termino = f), dejo) };
    });
    await borrarlaEnOtraPestana();
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: "x" }));
    expect(vistaDe(p)).toBe("abierta");
    enCurso = false;
    termino();
    yaNoLaManeja(m, p);
    p.detener();
    expect(dejo).toHaveBeenCalledOnce();
  });

  it("en el sitio, el toque de Sellar cuenta mientras corre y mientras espera, y avisa al empezar y al terminar", () => {
    const toque = depsReales().toqueDeSellar;
    const oye = vi.fn();
    const dejar = toque?.alCambiar(oye);
    for (const marcar of [marcarTocoSellar, (v: boolean) => marcarToqueQueEspera(v ? Date.now() + 60_000 : null)]) {
      oye.mockClear();
      marcar(true);
      expect(toque?.enCurso()).toBe(true);
      marcar(false);
      expect(toque?.enCurso()).toBe(false);
      expect(oye).toHaveBeenCalledTimes(2);
    }
    dejar?.();
    marcarTocoSellar(true);
    marcarTocoSellar(false);
    expect(oye).toHaveBeenCalledTimes(2);
  });

  it("si justo se estaba leyendo, tampoco aparece después", async () => {
    guardarOrg(localStorage, { sala: DE_ANA, cuenta: ANA, fase: "abierta", activada: true }, AHORA);
    const m = mundo({ almacen: localStorage });
    m.red = "mainnet";
    m.sala.fase = "abierta";
    let contestar: () => void = () => undefined;
    const estado = m.deps.estado;
    m.deps.estado = async (s) => {
      await new Promise<void>((r) => (contestar = r));
      return estado(s);
    };
    const p = nuevoPanel(m);
    await suelta();
    await borrarla();
    contestar();
    await suelta();
    expect(vistaDe(p)).toBe("elegir");
    expect(m.escuchas).toBe(0);
    expect(todo()).not.toContain(TOKEN);
  });

  it("si esta pestaña justo la había sellado, no se corta: termina con lo que tiene", async () => {
    guardarOrg(localStorage, { sala: DE_ANA, cuenta: ANA, fase: "sellada", activada: true }, AHORA);
    const m = mundo({ almacen: localStorage });
    m.red = "mainnet";
    m.sala.fase = "sellada";
    const p = nuevoPanel(m);
    await vi.waitFor(() => expect(vistaDe(p)).toBe("sellada"));
    localStorage.setItem(CLAVE_BORRADAS, JSON.stringify([{ id: DE_ANA.id, vence: AHORA + 1_000 }]));
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: "x" }));
    expect(vistaDe(p)).toBe("sellada");
  });

  it("la de otra cuenta que está a la vista no se toca", async () => {
    const { p } = await conSuCampana();
    localStorage.setItem(CLAVE_BORRADAS, JSON.stringify([{ id: "OtraSala", vence: AHORA + 1_000 }]));
    window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_BORRADAS, newValue: "x" }));
    expect(vistaDe(p)).toBe("abierta");
  });
});
