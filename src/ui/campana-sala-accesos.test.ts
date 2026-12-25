// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Qué accesos dicen que Tus campañas los recupera (#845): el token y el intento de una campaña de Oficial que se tomó desde la cuenta. Los
 * de un archivo firmado a mano no lo dicen, porque pueden ser lo único que vuelve a abrir su sala, y Salir no los borra.
 */

vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return { ...real, network: new Proxy(real.network, { get: (t, k) => (k === "name" ? "mainnet" : Reflect.get(t, k)) }) };
});
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { AHORA, type Mundo, archivoDe, boton, cerrarTodos, elegirArchivo, mundo, nuevoPanel, suelta } from "./campana-sala-mundo";

const ANA = cuentaDePrueba(5);
const ARCHIVO = archivoDe({ red: "mainnet", organizadora: ANA });
const MARCA = '"enTusCampanas":true';

afterEach(() => {
  cerrarTodos();
  document.body.innerHTML = "";
});

function enOficial(): { m: Mundo; intento: () => string } {
  const m = mundo();
  m.red = "mainnet";
  m.cuenta = ANA;
  let intento = "";
  const crear = m.deps.crear;
  // El intento está guardado mientras se pide la sala, y se olvida cuando llega la respuesta.
  m.deps.crear = (a, de) => {
    intento = m.almacen.getItem("tinkazo.campana.intentos") ?? "";
    return crear(a, de);
  };
  return { m, intento: () => intento };
}
const tokens = (m: Mundo): string => m.almacen.getItem("tinkazo.campana.eventos") ?? "";

describe("los accesos que guarda el panel", () => {
  it("los de la campaña tomada desde Tus campañas llevan la marca", async () => {
    const { m, intento } = enOficial();
    m.deps.sesion = async () => "sesion-de-prueba";
    m.deps.tus = {
      alAbrir: () => true,
      disponible: async () => true,
      listar: async () => ({ ok: true, campanas: [{ evento: "evento-uno", empresa: "Alcancía Andina", zona: "America/La_Paz", estado: "activada", abreMs: AHORA, cierraMs: AHORA + 3_600_000, sorteoMs: AHORA + 7_200_000 }] }),
      recuperar: async () => ({ ok: true, estado: "activada", archivo: JSON.parse(ARCHIVO) as { texto: string; firma: string }, anterior: null }),
      armarSorteo: async () => true,
      ayuda: () => "mailto:hola@example.org",
    };
    const p = nuevoPanel(m);
    await suelta(8);
    boton(p, "Usar en esta compu").click();
    await vi.waitFor(() => expect(tokens(m)).toContain("evento-uno"));
    expect(tokens(m)).toContain(MARCA);
    expect(intento()).toContain(MARCA);
  });

  it("los de un archivo firmado a mano no", async () => {
    const { m, intento } = enOficial();
    const p = nuevoPanel(m);
    await elegirArchivo(m, p, ARCHIVO);
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(tokens(m)).toContain("evento-uno"));
    expect(intento()).toContain("evento-uno");
    expect(tokens(m) + intento()).not.toContain("enTusCampanas");
  });
});
