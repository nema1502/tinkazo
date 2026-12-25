// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Si lo que hace falta para seguir un evento sin abrir no se pudo bajar, su fila queda: puede estar pagado, y nadie lee que no hay nada. */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("./campana-lugar", () => {
  throw new Error("no bajó");
});

import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { AHORA, botones, cerrarTodos, mundo, nuevoPanel, vistaDe } from "./campana-sala-mundo";

beforeEach(() => vi.stubEnv("VITE_PRECIO_EMPRESA", "1"));
afterEach(() => {
  cerrarTodos();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

it("la fila de lo pagado sigue a la vista, con su botón", async () => {
  const m = mundo();
  m.red = "mainnet";
  m.cuenta = cuentaDePrueba(5);
  m.deps.sesion = async () => "sesion";
  m.deps.apartarLugar = async () => ({ ok: true, hastaMs: Infinity });
  m.deps.tus = {
    alAbrir: () => true,
    listar: async () => ({
      ok: true,
      campanas: [{ evento: "evento-uno", empresa: "Casa Andina", zona: "America/La_Paz", abreMs: AHORA, cierraMs: AHORA + 1, sorteoMs: AHORA + 2, estado: "por-abrir", pagado: true }],
    }),
    recuperar: async () => ({ ok: false, motivo: "red" }),
    armarSorteo: async () => true,
    ayuda: () => "",
  };
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("tus"), { timeout: 10_000 });
  expect(p.raiz.textContent).toContain("Casa Andina");
  expect(p.raiz.textContent).toContain("Probá de nuevo.");
  expect(botones(p).map((b) => b.textContent)).toContain("Usar en esta compu");
});
