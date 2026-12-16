// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Oferta } from "../stellar/alta-oferta";
import type { EleccionDeLaHoja, FuentesDeLaHoja } from "./sumar-sorteos";

/**
 * `abrirSumarSorteos` del flujo: abre la hoja (`sumar-sorteos.ts`) y hace lo que eligió la persona. Pagar abre la ventana
 * de los paquetes con el producto y la cantidad, el cupón abre su campo en Dejá tu cuenta lista y Prueba pasa a Prueba.
 * La hoja, la ventana, el paso y el servidor son de mentira.
 */

const UNIDAD = { id: "unidad", usdc: "0.5", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } };

const h = vi.hoisted(() => ({
  red: "mainnet",
  venta: true,
  eleccion: { que: "cerrar" } as EleccionDeLaHoja,
  hojas: [] as FuentesDeLaHoja[],
  paquetes: [] as unknown[][],
  pagado: true,
  pasos: [] as unknown[],
  practicar: vi.fn(() => true),
  puede: true,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("@stellar/stellar-sdk", () => ({}));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enPractica: () => false }));
vi.mock("../stellar/cuenta-al-sorteo", () => ({ cuentaAlSorteo: () => false }));
vi.mock("../stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-config")>()), altaActiva: () => true, compraQrActiva: () => false }));
vi.mock("../stellar/wallet-lite", () => ({
  activeWallet: () => ({ submitsItself: true, address: "GAAA", label: "Google", estadoOficialLocal: () => ({}), estadoOficial: async () => ({}) }),
}));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { label: "Google", tokenDeSesion: async () => "t", sesionViva: () => true }, puedeUsarDesbloqueo: () => false }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA", mail: "ana@example.org" }), cerrarSesion: vi.fn(), entrar: vi.fn(), openPicker: vi.fn() }));
vi.mock("./modo-ui", () => ({
  practicarEnPrueba: () => h.practicar(),
  puedeCambiarDeModo: () => h.puede,
  pasarAModo: vi.fn(),
  haceFaltaConfirmar: () => false,
  yaConfirmoPrimerOficial: () => true,
  marcarPrimerOficial: vi.fn(),
}));
vi.mock("./cuenta-lista-acceso", () => ({
  fuenteDelAcceso: () => ({
    estado: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }),
    canjear: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }),
    cuponGuardado: () => null,
    guardarCupon: () => undefined,
    olvidarCupon: () => undefined,
    refrescarCupo: () => undefined,
    cuenta: () => "GAAA",
    ...(h.venta
      ? {
          oferta: async (): Promise<Oferta> => ({ alta: null, paquetes: [UNIDAD] }),
          orden: vi.fn(),
          pago: vi.fn(),
        }
      : {}),
  }),
}));
vi.mock("./sumar-sorteos", () => ({
  abrirHojaDeSumar: async (f: FuentesDeLaHoja) => {
    h.hojas.push(f);
    return h.eleccion;
  },
}));
vi.mock("./pago-paquete", () => ({
  abrirSumarSorteos: async (...a: unknown[]) => {
    h.paquetes.push(a);
    return h.pagado;
  },
}));
vi.mock("./cuenta-lista", () => ({
  abrirCuentaLista: async (_w: unknown, _acc: unknown, op: unknown) => {
    h.pasos.push(op);
    return true;
  },
}));

const flujo = await import("./cuenta-lista-flujo");

beforeEach(() => {
  h.red = "mainnet";
  h.venta = true;
  h.eleccion = { que: "cerrar" };
  h.hojas = [];
  h.paquetes = [];
  h.pagado = true;
  h.pasos = [];
  h.practicar.mockClear();
  h.puede = true;
});

describe("abrirSumarSorteos abre la hoja y hace lo que se eligió", () => {
  it("sin parámetros devuelve un booleano y abre la hoja desde la ficha, y cerrarla devuelve false", async () => {
    await expect(flujo.abrirSumarSorteos()).resolves.toBe(false);
    expect(h.hojas).toHaveLength(1);
    expect(h.hojas[0]?.desde).toBe("ficha");
    expect(h.hojas[0]?.venta).toBe(true);
    expect(h.hojas[0]?.cupon).toBe(true);
    expect(h.hojas[0]?.qrActiva).toBe(false);
    // Desde la ficha ya tiene acceso: por eso llegó ahí.
    await expect(h.hojas[0]?.acceso()).resolves.toBe(true);
    expect(h.paquetes).toEqual([]);
  });

  it("Pagar llega a la ventana de los paquetes con el producto y la cantidad, y devuelve lo que ella devuelve", async () => {
    h.eleccion = { que: "pagar", producto: UNIDAD, cantidad: 7 };
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta" })).resolves.toBe(true);
    const [, opciones] = h.paquetes[0] as [unknown, Record<string, unknown>];
    expect(opciones.cantidad).toBe(7);
    // Desde Tu cuenta no hay Prueba en el pie.
    expect(opciones.conPrueba).toBeUndefined();
    h.pagado = false;
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta" })).resolves.toBe(false);
  });

  it("desde el sello, el paso de pagar lleva Prueba en el pie, que pasa a Prueba", async () => {
    h.eleccion = { que: "pagar", producto: UNIDAD, cantidad: 1 };
    await flujo.abrirSumarSorteos({ desde: "sello" });
    const [, opciones] = h.paquetes[0] as [unknown, { conPrueba?: () => void }];
    expect(typeof opciones.conPrueba).toBe("function");
    opciones.conPrueba?.();
    expect(h.practicar).toHaveBeenCalledTimes(1);
  });

  it("el cupón abre el campo del cupón de Dejá tu cuenta lista y devuelve lo que devuelve", async () => {
    h.eleccion = { que: "cupon" };
    await expect(flujo.abrirSumarSorteos({ desde: "sello" })).resolves.toBe(true);
    expect(h.pasos).toHaveLength(1);
    expect((h.pasos[0] as { cupon?: string; para?: string }).cupon).toBe("escribir");
    expect((h.pasos[0] as { para?: string }).para).toBe("sello");
  });

  it("Prueba llama a practicarEnPrueba y devuelve false", async () => {
    h.eleccion = { que: "prueba" };
    await expect(flujo.abrirSumarSorteos({ desde: "sello" })).resolves.toBe(false);
    expect(h.practicar).toHaveBeenCalledTimes(1);
    expect(h.paquetes).toEqual([]);
  });

  it("el regalo que llegó en la hoja devuelve true", async () => {
    h.eleccion = { que: "regalo" };
    await expect(flujo.abrirSumarSorteos({ desde: "ficha" })).resolves.toBe(true);
  });

  it("sin la venta a la vista, la hoja se abre igual y no ofrece pagar ni pregunta nada de la venta", async () => {
    h.venta = false;
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta" })).resolves.toBe(false);
    expect(h.hojas[0]?.venta).toBe(false);
    await expect(h.hojas[0]?.oferta()).resolves.toEqual({ alta: null, paquetes: [] });
  });

  it("en Prueba la hoja no existe", async () => {
    h.red = "testnet";
    await expect(flujo.abrirSumarSorteos()).resolves.toBe(false);
    expect(h.hojas).toEqual([]);
  });
});
