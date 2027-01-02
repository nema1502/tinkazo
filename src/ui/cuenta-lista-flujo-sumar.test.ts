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
  llave: false,
  contesto: true,
  vacia: false,
  /** El cupón y la compra con la llave (#552): null si el portero no los tiene. */
  loComprado: null as null | { canjear: ReturnType<typeof vi.fn>; orden: ReturnType<typeof vi.fn>; pago: ReturnType<typeof vi.fn>; ofrece: { cupon: boolean; venta: boolean } },
  cuponesConLlave: [] as unknown[],
  cuponConLlave: true,
  /** Cuántas veces se dijo que no se pudo cargar. */
  noCargo: 0,
  /** Comprar con Mis dólares (#725): lo que recibió, y con cuántos se probó de nuevo. */
  compra: null as null | { pago: (id: string) => unknown },
  deNuevo: [] as (number | null)[],
  deFondo: [] as unknown[][],
  activa: null as unknown,
  /** Se está en el momento del sorteo, y si se toca Sellar mientras la hoja se prepara. */
  momento: false,
  tocaSellar: false,
  /** Un pack de eventos (#486): lo que pasa mientras se pregunta. El servicio no le vende ninguno. */
  alPreguntarPorElPack: (): void => undefined,
}));
vi.mock("../packs/arranque", () => ({ comprarUnPack: async () => (h.alPreguntarPorElPack(), null) }));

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
  activeWallet: () => h.activa ?? ({ submitsItself: true, address: "GAAA", label: "Google", estadoOficialLocal: () => ({}), estadoOficial: async () => ({}) }),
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
vi.mock("../ingreso/tecla", async (orig) => ({ ...(await orig<typeof import("../ingreso/tecla")>()), enElMomento: () => h.momento }));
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
          oferta: async (): Promise<Oferta> => ({ alta: null, paquetes: h.vacia ? [] : [UNIDAD] }),
          orden: vi.fn(),
          pago: vi.fn(),
        }
      : {}),
  }),
}));
vi.mock("../llave/sin-resolver", () => ({ hayCuentaGuardada: (_red: string, _almacen: unknown, persona: string | null) => h.llave && persona === "GAAA" }));
vi.mock("../stellar/alta-oferta", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-oferta")>()), ofertaContesto: () => h.contesto }));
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
vi.mock("./aviso-no-cargo", async (orig) => ({
  ...(await orig<typeof import("./aviso-no-cargo")>()),
  avisarQueNoCargo: () => void h.noCargo++,
}));
vi.mock("./comprar-flujo", () => ({
  misDolaresDeLaPagina: (o: { pago: (id: string) => unknown }) => {
    h.compra = o;
    return { fuente: { leer: async () => null }, quien: { deNuevo: async (n: number | null) => h.deNuevo.push(n) > 0 } };
  },
}));
vi.mock("./llave-comprado", () => ({
  pagoConLaLlave: async (id: string, persona: string, sigue: () => boolean) => void h.deFondo.push([id, persona, sigue()]),
  loCompradoConLaLlave: async () => {
    if (h.tocaSellar) h.momento = true;
    return h.loComprado;
  },
  abrirCuponConLaLlave: async (l: unknown) => {
    h.cuponesConLlave.push(l);
    return h.cuponConLlave;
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
  h.llave = false;
  h.contesto = true;
  h.vacia = false;
  h.loComprado = null;
  h.cuponesConLlave = [];
  h.cuponConLlave = true;
  Object.assign(h, { compra: null, deNuevo: [], deFondo: [], activa: null, momento: false, tocaSellar: false });
  h.noCargo = 0;
  vi.unstubAllEnvs();
});

describe("abrirSumarSorteos abre la hoja y hace lo que se eligió", () => {
  it("con la cuenta de quien ya salió en otra pestaña no abre nada, ni la hoja ni el pago, y cada toque lo dice (#718)", async () => {
    const { alTocarLaCuentaQueSalio, mirarSiLaCuentaYaSalio } = await import("./cuenta-tapada");
    let dicho = 0;
    alTocarLaCuentaQueSalio(() => void dicho++);
    h.eleccion = { que: "pagar", producto: UNIDAD, cantidad: 1 };
    mirarSiLaCuentaYaSalio(() => true);
    try {
      await expect(flujo.abrirSumarSorteos()).resolves.toBe(false);
      await expect(flujo.abrirSumarSorteos({ desde: "sello" })).resolves.toBe(false);
      expect(h.hojas).toEqual([]);
      expect(h.paquetes).toEqual([]);
      expect(dicho).toBe(2);
    } finally {
      mirarSiLaCuentaYaSalio(() => false);
    }
    await expect(flujo.abrirSumarSorteos()).resolves.toBe(true);
    expect(dicho).toBe(2);
    alTocarLaCuentaQueSalio(() => undefined);
  });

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

  it.each(["cuenta", "ficha"] as const)("desde %s nadie está sellando: el cupón abre el paso como al entrar, con Seguir al final", async (desde) => {
    h.eleccion = { que: "cupon" };
    await expect(flujo.abrirSumarSorteos({ desde })).resolves.toBe(true);
    expect(h.pasos).toHaveLength(1);
    expect((h.pasos[0] as { cupon?: string }).cupon).toBe("escribir");
    expect((h.pasos[0] as { para?: string }).para).toBe("entrada");
  });

  it.each([
    ["cuenta", "entrada"],
    ["ficha", "entrada"],
    ["sello", "sello"],
  ] as const)("abrirElCupon desde %s abre el campo del cupón para %s", async (desde, para) => {
    await expect(flujo.abrirElCupon(desde)).resolves.toBe(true);
    expect(h.pasos).toHaveLength(1);
    expect((h.pasos[0] as { cupon?: string }).cupon).toBe("escribir");
    expect((h.pasos[0] as { para?: string }).para).toBe(para);
  });

  it("Prueba llama a practicarEnPrueba y devuelve false", async () => {
    h.eleccion = { que: "prueba" };
    await expect(flujo.abrirSumarSorteos({ desde: "sello" })).resolves.toBe(false);
    expect(h.practicar).toHaveBeenCalledTimes(1);
    expect(h.paquetes).toEqual([]);
  });

  it("por el enlace de sumar eventos, si mientras se preguntaba por el pack se puso con su lista, la hoja no se abre encima", async () => {
    vi.stubEnv("VITE_PACKS_QR", "1");
    let sigue = true;
    h.alPreguntarPorElPack = () => void (sigue = false);
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta", sigue: () => sigue })).resolves.toBe(false);
    expect(h.hojas).toEqual([]);
    h.alPreguntarPorElPack = () => undefined;
    // Y tampoco si se puso después, mientras bajaba la hoja.
    let miradas = 0;
    await flujo.abrirSumarSorteos({ desde: "cuenta", sigue: () => ++miradas < 2 });
    expect([h.hojas, miradas]).toEqual([[], 2]);
    await flujo.abrirSumarSorteos({ desde: "cuenta", sigue: () => true });
    expect(h.hojas).toHaveLength(1);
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

  it("en un aparato que sella con la llave y un portero sin el cupón y la compra con la llave, la hoja no ofrece pagar ni el cupón", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    for (const desde of ["sello", "ficha", "cuenta"] as const) {
      h.hojas = [];
      await flujo.abrirSumarSorteos({ desde });
      expect(h.hojas[0]?.venta, desde).toBe(false);
      expect(h.hojas[0]?.cupon, desde).toBe(false);
      // El regalo del mes sí le sirve a la llave: la hoja lo sigue ofreciendo.
      expect(typeof h.hojas[0]?.regalo, desde).toBe("function");
    }
    // Aunque la hoja eligiera pagar o el cupón, no sigue a ningún lado.
    for (const eleccion of [{ que: "pagar", producto: UNIDAD, cantidad: 1 }, { que: "cupon" }] as EleccionDeLaHoja[]) {
      h.eleccion = eleccion;
      await expect(flujo.abrirSumarSorteos({ desde: "ficha" })).resolves.toBe(false);
    }
    expect(h.paquetes).toEqual([]);
    expect(h.pasos).toEqual([]);
    // Sin la llave guardada para esta persona, como siempre.
    h.llave = false;
    h.hojas = [];
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    expect(h.hojas[0]?.venta).toBe(true);
    expect(h.hojas[0]?.cupon).toBe(true);
  });

  it("en un aparato que sella con la llave y un portero con el cupón y la compra con la llave, la hoja los ofrece y van por la llave", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    const llave = { canjear: vi.fn(), orden: vi.fn(async () => ({ ok: true })), pago: vi.fn(async () => ({ ok: true })), ofrece: { cupon: true, venta: true } };
    h.loComprado = llave;
    for (const desde of ["sello", "ficha", "cuenta"] as const) {
      h.hojas = [];
      await flujo.abrirSumarSorteos({ desde });
      expect(h.hojas[0]?.venta, desde).toBe(true);
      expect(h.hojas[0]?.cupon, desde).toBe(true);
      // Con la llave no hace falta el acceso de la cuenta de Google: también desde Tu cuenta.
      await expect(h.hojas[0]?.acceso(), desde).resolves.toBe(true);
    }
    // Pagar: la ventana de los paquetes pide la orden y el pago a la llave, nunca a la cuenta de Google.
    h.eleccion = { que: "pagar", producto: UNIDAD, cantidad: 3 };
    await expect(flujo.abrirSumarSorteos({ desde: "ficha" })).resolves.toBe(true);
    const [compra] = h.paquetes[0] as [{ orden: (p: string, n?: number) => Promise<unknown>; pago: (id: string) => Promise<unknown> }];
    await compra.orden("unidad", 3);
    await compra.pago("ABCD2345");
    expect(llave.orden).toHaveBeenCalledWith("unidad", 3);
    expect(llave.pago).toHaveBeenCalledWith("ABCD2345");
    // El cupón: la ventana del cupón con la llave, y no el campo de Dejá tu cuenta lista.
    h.eleccion = { que: "cupon" };
    await expect(flujo.abrirSumarSorteos({ desde: "sello" })).resolves.toBe(true);
    expect(h.cuponesConLlave).toEqual([llave]);
    expect(h.pasos).toEqual([]);
    h.cuponConLlave = false;
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta" })).resolves.toBe(false);
    // Tengo un cupón desde Tu cuenta, igual.
    h.cuponConLlave = true;
    await expect(flujo.abrirElCupon("cuenta")).resolves.toBe(true);
    expect(h.cuponesConLlave).toHaveLength(3);
    expect(h.pasos).toEqual([]);
  });

  it("Tengo un cupón desde Tu cuenta con la llave y el portero sin el cupón o sin contestar: nunca el campo de la cuenta de Google, dice que no se pudo", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    const base = { canjear: vi.fn(), orden: vi.fn(), pago: vi.fn() };
    for (const loComprado of [null, { ...base, ofrece: { cupon: false, venta: true } }]) {
      h.loComprado = loComprado;
      await expect(flujo.abrirElCupon("cuenta")).resolves.toBe(false);
    }
    expect(h.pasos).toEqual([]);
    expect(h.cuponesConLlave).toEqual([]);
    expect(h.noCargo).toBe(2);
  });

  it("con la llave, la hoja ofrece solo lo que el portero atiende hoy: el cupón sin la venta, o la venta sin el cupón", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    const base = { canjear: vi.fn(), orden: vi.fn(async () => ({ ok: true })), pago: vi.fn(async () => ({ ok: true })) };
    h.loComprado = { ...base, ofrece: { cupon: true, venta: false } };
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    expect(h.hojas[0]?.venta).toBe(false);
    expect(h.hojas[0]?.cupon).toBe(true);
    h.hojas = [];
    h.loComprado = { ...base, ofrece: { cupon: false, venta: true } };
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    expect(h.hojas[0]?.venta).toBe(true);
    expect(h.hojas[0]?.cupon).toBe(false);
    // Sin el cupón en el portero, elegirlo no abre nada: ni la ventana de la llave ni el campo de la cuenta de Google.
    h.eleccion = { que: "cupon" };
    await expect(flujo.abrirSumarSorteos({ desde: "ficha" })).resolves.toBe(false);
    expect(h.cuponesConLlave).toEqual([]);
    expect(h.pasos).toEqual([]);
  });

  it("lo que se vende: vacío porque el servidor de precios no contestó es null (la fila de pagar sale sin precio), vacío contestado es vacío (en pausa, no sale)", async () => {
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    await expect(h.hojas[0]?.oferta()).resolves.toEqual({ alta: null, paquetes: [UNIDAD] });
    h.venta = true;
    h.vacia = true;
    h.contesto = false;
    h.hojas = [];
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    await expect(h.hojas[0]?.oferta()).resolves.toBeNull();
    h.contesto = true;
    await expect(h.hojas[0]?.oferta()).resolves.toEqual({ alta: null, paquetes: [] });
  });

  it("en Prueba la hoja no existe", async () => {
    h.red = "testnet";
    await expect(flujo.abrirSumarSorteos()).resolves.toBe(false);
    expect(h.hojas).toEqual([]);
  });
});

describe("Quiero más eventos en la hoja (#775)", () => {
  it("prendido va desde la ficha y desde Tu cuenta, y nunca desde el sello ni con una lista sellada sin sortear", async () => {
    const { app } = await import("../state");
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    for (const desde of ["ficha", "cuenta"] as const) {
      await flujo.abrirSumarSorteos({ desde });
      expect(h.hojas.at(-1)?.pedir?.puede(), desde).toBe(true);
    }
    await flujo.abrirSumarSorteos({ desde: "sello" });
    expect(h.hojas.at(-1)).not.toHaveProperty("pedir");
    const abierta = async (): Promise<FuentesDeLaHoja["pedir"]> => {
      await flujo.abrirSumarSorteos({ desde: "ficha" });
      return h.hojas.at(-1)?.pedir;
    };
    const antes = await abierta();
    app.frozen = {} as never;
    try {
      expect(await abierta()).toBeUndefined();
      // La que ya estaba abierta tampoco lo deja tocar.
      expect(antes?.puede()).toBe(false);
      // Entre un premio y el siguiente el sorteo no terminó, tampoco con el resultado en grande a la vista.
      app.drawn = { winners: [{}, {}], revelados: 1 } as never;
      expect(await abierta()).toBeUndefined();
      app.drawn = { winners: [{}, {}], revelados: 2 } as never;
      document.body.insertAdjacentHTML("beforeend", '<div class="sala"></div>');
      expect(await abierta()).toBeUndefined();
      document.querySelector(".sala")?.remove();
      expect((await abierta())?.puede()).toBe(true);
    } finally {
      app.frozen = null;
      app.drawn = null;
    }
    // En un aparato que sella con la llave, lo que queda es de la otra cuenta: acá no se sabe.
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    expect(await abierta()).toBeUndefined();
  });

  it("apagado no va", async () => {
    await flujo.abrirSumarSorteos({ desde: "ficha" });
    expect(h.hojas.at(-1)).not.toHaveProperty("pedir");
  });
});

describe("comprar con Mis dólares con la cuenta de siempre (#725)", () => {
  const conLaCompra = async (): Promise<void> => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
    h.activa = Object.assign((await import("../stellar/wallet-pollar")).pollarWallet, { submitsItself: true, address: "GAAA", estadoOficialLocal: () => ({}), estadoOficial: async () => ({}) });
  };

  it("en un aparato que sella con la llave, lo que se mira de fondo no pide confirmar con Google ni toca la sesión de nadie", async () => {
    await conLaCompra();
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    const queAbreGoogle = vi.fn();
    h.loComprado = { canjear: vi.fn(), orden: vi.fn(), pago: queAbreGoogle, ofrece: { cupon: true, venta: true } };
    await flujo.abrirSumarSorteos({ desde: "cuenta" });
    await h.compra?.pago("7KQ2M9XA");
    expect(h.deFondo).toEqual([["7KQ2M9XA", "GAAA", true]]);
    expect(queAbreGoogle).not.toHaveBeenCalled();
  });

  it("si toca Sellar mientras la hoja se prepara, no se abre encima del sorteo. Con el sorteo ya a la vista, su toque la abre", async () => {
    await conLaCompra();
    vi.stubEnv("VITE_LLAVE", "1");
    h.llave = true;
    h.loComprado = { canjear: vi.fn(), orden: vi.fn(), pago: vi.fn(), ofrece: { cupon: true, venta: true } };
    h.tocaSellar = true;
    expect(await flujo.abrirSumarSorteos({ desde: "cuenta" })).toBe(false);
    expect(h.hojas).toHaveLength(0);
    // La lista sellada sigue en pantalla y la persona la pide a propósito: como siempre.
    await flujo.abrirSumarSorteos({ desde: "cuenta" });
    expect(h.hojas).toHaveLength(1);
    // Desde el sello también: ahí la hoja es parte de lo que tocó.
    h.momento = false;
    await flujo.abrirSumarSorteos({ desde: "sello" });
    expect(h.hojas).toHaveLength(2);
  });

  it("la hoja va entera, también con las otras formas de pagar", async () => {
    await conLaCompra();
    await flujo.abrirSumarSorteos({ desde: "cuenta" });
    expect(h.hojas[0]).toMatchObject({ venta: true, cupon: true });
    expect(h.hojas[0]?.misDolares).toBeDefined();
  });

  it("Probar de nuevo vuelve a preguntar, con lo elegido", async () => {
    await conLaCompra();
    h.eleccion = { que: "de-nuevo", cantidad: 8 };
    await expect(flujo.abrirSumarSorteos({ desde: "cuenta" })).resolves.toBe(true);
    expect(h.deNuevo).toEqual([8]);
  });
});

describe("si la ventana no baja, pedida desde el enlace de sumar eventos", () => {
  it("con el sorteo ya empezado no se avisa nada, y con la página quieta sí", async () => {
    vi.stubEnv("VITE_PRECIO_EMPRESA", "1");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.resetModules();
    vi.doMock("./sumar-sorteos", () => {
      throw new Error("sin red");
    });
    try {
      const otra = await import("./cuenta-lista-flujo");
      await expect(otra.abrirSumarSorteos({ sigue: () => false })).resolves.toBe(false);
      expect(h.noCargo).toBe(0);
      await expect(otra.abrirSumarSorteos({ sigue: () => true })).resolves.toBe(false);
      expect(h.noCargo).toBe(1);
      // Un toque en Sumar, que no trae la pregunta, se contesta siempre.
      await otra.abrirSumarSorteos();
      expect(h.noCargo).toBe(2);
      expect(h.hojas).toEqual([]);
    } finally {
      vi.doUnmock("./sumar-sorteos");
      vi.resetModules();
    }
  });
});
