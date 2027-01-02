import { readFileSync } from "node:fs";
import { Account, Asset, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { USDC_MAINNET } from "../stellar/pagos";

/**
 * El pago de la comisión con la cuenta de Google, con todo lo de afuera de mentira: Mandar, la billetera, la red y el
 * servicio de comisiones. Lo que se comprueba es el orden y lo que no se hace: nada se manda sin la prueba de que la red
 * está al día, y ningún caso que sale mal deja algo en el aire.
 */

const h = vi.hoisted(() => ({
  costo: null as { stroops: bigint; destino: string } | null,
  preparado: { ok: true, xdr: "" } as { ok: true; xdr: string } | { ok: false; motivo: string },
  enviado: "listo" as string,
  llamadas: [] as string[],
  /** Por cada cierre de sesión, si se pidió para cambiar de cuenta. */
  paraCambiar: [] as boolean[],
  /** Otra pestaña está usando la cuenta: no se cierra. */
  laUsaOtra: false,
  datos: null as unknown,
  marca: null as number | null,
  /** La marca que deja la billetera al firmar: aparece recién cuando el pago sale. */
  marcaAlEnviar: null as number | null,
  prueba: { tipo: "al-dia" } as { tipo: string; hash?: string },
  pruebas: [] as bigint[],
  pagos: { tipo: "pagos", pagos: { premio: true, retiro: true, costoRetiro: 5_000_000n, enCurso: null } } as unknown,
  cuentaMirada: { secuencia: "1000", saldos: [] } as unknown,
  rpc: "no-se-sabe" as string,
  /** La billetera entrada: por defecto una sin nada que la haga pagar con un toque. */
  billetera: { address: "x" } as Record<string, unknown> | null,
  /** Si Google entra directo (hay llave del proveedor y no es el navegador de una app). */
  conGoogle: true,
}));

vi.mock("./mandar-usdc", () => ({
  depsDelSitio: () => ({
    costo: async () => h.costo,
    preparar: async (d: unknown) => {
      h.llamadas.push("preparar");
      h.datos = d;
      return h.preparado;
    },
    enviar: async () => {
      h.llamadas.push("enviar");
      if (h.marcaAlEnviar !== null) h.marca = h.marcaAlEnviar;
      return h.enviado;
    },
  }),
}));
vi.mock("../stellar/wallet-pollar", () => ({
  MARCA_DEL_RETIRO: "marca",
  leerMarcaDeLaCuenta: () => h.marca,
  submitsItself: (w: Record<string, unknown>) => w.submitsItself === true,
}));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("./wallet-ui", () => ({
  cerrarSesion: async (opciones?: { paraCambiar?: boolean }) => {
    if (h.laUsaOtra) throw new Error("salir-pendiente");
    h.llamadas.push("cerrar");
    h.paraCambiar.push(opciones?.paraCambiar === true);
    // Cerrar la sesión deja sin billetera, como la de verdad.
    h.billetera = null;
  },
  currentSession: () => h.billetera,
  entraConGoogle: () => h.conGoogle,
  entrar: async (opciones?: { soloGoogle?: boolean }) => void h.llamadas.push(`entrar:${opciones?.soloGoogle === true ? "soloGoogle" : "todo"}`),
  openPicker: async (pedido?: { sinHuella?: boolean }) => void h.llamadas.push(pedido?.sinHuella ? "selector:sinHuella" : "selector"),
}));
vi.mock("./pagar-premio", () => ({ cargarEnSaldo: () => void h.llamadas.push("cargar") }));
vi.mock("../stellar/patrocinio-config", () => ({ configDelPortero: () => ({ url: "https://portero.ejemplo", porDefecto: false }) }));
vi.mock("../stellar/pago-portero", () => ({ mirarPagos: async () => h.pagos }));
vi.mock("../stellar/usdc-cuenta", () => ({ mirarCuenta: async () => h.cuentaMirada }));
vi.mock("../campana/comision-red", async (original) => ({
  ...(await original<typeof import("../campana/comision-red")>()),
  pruebaDeSecuencia: async (_o: string, secuencia: bigint) => {
    h.llamadas.push("prueba");
    h.pruebas.push(secuencia);
    return h.prueba;
  },
  estadoPorRpc: async () => h.rpc,
}));

import { network } from "../stellar/config";
import type { PedidoDePagoDeComision } from "./campana-comision";
import { cambiarDeCuentaReal, depsDeComisionReales, entrarConGoogleReal } from "./campana-comision-real";
import { alTocarLaCuentaQueSalio, mirarSiLaCuentaYaSalio } from "./cuenta-tapada";

const ORIGEN = cuentaDePrueba(5);
const CUENTA = cuentaDePrueba(2);
const COBROS = cuentaDePrueba(1);

/** Un pago armado de verdad con el SDK: la secuencia de la cuenta es 1000 y la de la transacción 1001. */
function xdrArmado(): string {
  const usdc = new Asset(USDC_MAINNET.code, USDC_MAINNET.issuer);
  return new TransactionBuilder(new Account(ORIGEN, "1000"), { fee: "1000", networkPassphrase: network.networkPassphrase })
    .addOperation(Operation.payment({ destination: CUENTA, asset: usdc, amount: "1.9000000" }))
    .addOperation(Operation.payment({ destination: COBROS, asset: usdc, amount: "0.5000000" }))
    .setTimeout(240)
    .build()
    .toXDR();
}

function pedido(): PedidoDePagoDeComision & { marcas: Array<[string, string | null]> } {
  const marcas: Array<[string, string | null]> = [];
  return {
    origen: ORIGEN,
    cuenta: CUENTA,
    cobros: COBROS,
    costo: 5_000_000n,
    sale: 24_000_000n,
    nota: "710126854477769",
    alMandar: (seq, hash) => void marcas.push([seq, hash]),
    marcas,
  };
}

beforeEach(() => {
  h.costo = { stroops: 5_000_000n, destino: COBROS };
  h.preparado = { ok: true, xdr: xdrArmado() };
  h.enviado = "listo";
  h.llamadas = [];
  h.paraCambiar = [];
  h.laUsaOtra = false;
  h.conGoogle = true;
  h.datos = null;
  h.marca = null;
  h.marcaAlEnviar = null;
  h.prueba = { tipo: "al-dia" };
  h.pruebas = [];
  h.pagos = { tipo: "pagos", pagos: { premio: true, retiro: true, costoRetiro: 5_000_000n, enCurso: null } };
  h.cuentaMirada = { secuencia: "1000", saldos: [] };
  h.rpc = "no-se-sabe";
  h.billetera = { address: "x" };
});

describe("pagar con la cuenta", () => {
  it("con todo en regla arma, prueba la secuencia, pone la marca y manda, en ese orden", async () => {
    const p = pedido();
    const r = await depsDeComisionReales().pagar(p);
    expect(h.llamadas).toEqual(["preparar", "prueba", "enviar"]);
    expect(r.tipo).toBe("listo");
    expect(p.marcas).toHaveLength(1);
    expect(p.marcas[0]?.[0]).toBe("1001");
    expect(p.marcas[0]?.[1]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("pide armar el pago con la nota como número, el costo del retiro y lo que sale", async () => {
    await depsDeComisionReales().pagar(pedido());
    expect(h.datos).toMatchObject({
      origen: ORIGEN,
      destino: CUENTA,
      monto: 24_000_000n,
      nota: { tipo: "id", valor: "710126854477769" },
      costo: { stroops: 5_000_000n, destino: COBROS },
    });
  });

  it("la prueba de secuencia se hace con la secuencia de la cuenta, no con la de la transacción", async () => {
    await depsDeComisionReales().pagar(pedido());
    expect(h.pruebas).toEqual([1000n]);
  });

  it("una secuencia nueva con los pagos viejos da sin-mirar y no manda", async () => {
    h.prueba = { tipo: "atrasada" };
    const p = pedido();
    expect((await depsDeComisionReales().pagar(p)).tipo).toBe("sin-mirar");
    expect(h.llamadas).not.toContain("enviar");
    expect(p.marcas).toHaveLength(0);
  });

  it("sin poder ver la red tampoco manda", async () => {
    h.prueba = { tipo: "sin-consulta" };
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("sin-mirar");
    expect(h.llamadas).not.toContain("enviar");
  });

  it("una transacción de la cuenta con la nota ya en la red no se paga de nuevo", async () => {
    h.prueba = { tipo: "ya-hay-pago", hash: "c".repeat(64) };
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("ya-hay-pago");
    expect(h.llamadas).not.toContain("enviar");
  });

  it("un costo del retiro distinto del pedido no se paga", async () => {
    h.costo = { stroops: 7_000_000n, destino: COBROS };
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("ahora-no");
    expect(h.llamadas).toEqual([]);
  });

  it("una cuenta sin costo de retiro (no es de Google) no se paga", async () => {
    h.costo = null;
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("ahora-no");
  });

  it("con otra marca de la billetera viva no arma nada", async () => {
    h.marca = Math.floor(Date.now() / 1000) + 200;
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("ocupada");
    expect(h.llamadas).toEqual([]);
  });

  it("una marca de la billetera ya vencida no frena", async () => {
    h.marca = Math.floor(Date.now() / 1000) - 10;
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("listo");
  });

  it("sin saldo al preparar es sin-saldo", async () => {
    h.preparado = { ok: false, motivo: "sin-saldo" };
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("sin-saldo");
  });

  it("sin red al preparar es sin-mirar", async () => {
    h.preparado = { ok: false, motivo: "sin-red" };
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("sin-mirar");
  });

  it("una cuenta que no recibe, una regla o datos malos es ahora-no", async () => {
    for (const motivo of ["no-recibe", "regla", "datos", "sin-retiro", "apagado"]) {
      h.preparado = { ok: false, motivo };
      expect((await depsDeComisionReales().pagar(pedido())).tipo, motivo).toBe("ahora-no");
    }
  });

  it("un pago que quizás salió es en-curso, con hasta cuándo vive la marca de la billetera", async () => {
    h.enviado = "en-curso";
    h.marcaAlEnviar = 1_900_000_000;
    expect(await depsDeComisionReales().pagar(pedido())).toEqual({ tipo: "en-curso", hasta: 1_900_000_000_000 });
  });

  it("no-coincide-tope pide recargar y el resto de lo que no salió es no-salio", async () => {
    h.enviado = "no-coincide-tope";
    expect((await depsDeComisionReales().pagar(pedido())).tipo).toBe("recargar");
    for (const e of ["no-aprobado", "no-salio", "no-coincide"]) {
      h.enviado = e;
      expect((await depsDeComisionReales().pagar(pedido())).tipo, e).toBe("no-salio");
    }
  });
});

describe("el servicio de comisiones", () => {
  it("atiende retiros con el costo del cobro", async () => {
    expect(await depsDeComisionReales().portero(ORIGEN, 5_000_000n)).toBe("atiende");
  });

  it("con los retiros apagados dice que no", async () => {
    h.pagos = { tipo: "pagos", pagos: { premio: true, retiro: false, costoRetiro: 5_000_000n, enCurso: null } };
    expect(await depsDeComisionReales().portero(ORIGEN, 5_000_000n)).toBe("no");
  });

  it("con otro costo dice que no", async () => {
    expect(await depsDeComisionReales().portero(ORIGEN, 6_000_000n)).toBe("no");
  });

  it("mientras cambia el costo atiende con el nuevo o con el de antes, y con otro no", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO", "0.30");
    vi.stubEnv("VITE_RETIRO_CUENTA", COBROS);
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    // El servicio que todavía no cambió, y después el del cambio.
    expect(await depsDeComisionReales().portero(ORIGEN, 3_000_000n)).toBe("atiende");
    const pagos = { premio: true, retiro: true, costoRetiro: 5_000_000n, costoPremio: 5_000_000n, enCurso: null };
    h.pagos = { tipo: "pagos", pagos: { ...pagos, costos: { premio: [], retiro: [3_000_000n, 5_000_000n] } } };
    expect(await depsDeComisionReales().portero(ORIGEN, 3_000_000n)).toBe("atiende");
    h.pagos = { tipo: "pagos", pagos: { ...pagos, costoRetiro: 4_000_000n } };
    expect(await depsDeComisionReales().portero(ORIGEN, 3_000_000n)).toBe("no");
    // Y el pago sale con el que eligió la ventana de mandar, si es uno de los dos: de la cuenta sale lo mismo.
    expect((await depsDeComisionReales().pagar({ ...pedido(), costo: 3_000_000n })).tipo).toBe("listo");
    expect(h.datos).toMatchObject({ monto: 24_000_000n, costo: { stroops: 5_000_000n } });
    h.costo = { stroops: 4_000_000n, destino: COBROS };
    expect((await depsDeComisionReales().pagar({ ...pedido(), costo: 3_000_000n })).tipo).toBe("ahora-no");
    vi.unstubAllEnvs();
  });

  it("sin el bloque de pagos dice que no, y sin respuesta, sin-respuesta", async () => {
    h.pagos = { tipo: "sin-pagos" };
    expect(await depsDeComisionReales().portero(ORIGEN, 5_000_000n)).toBe("no");
    h.pagos = { tipo: "sin-respuesta" };
    expect(await depsDeComisionReales().portero(ORIGEN, 5_000_000n)).toBe("sin-respuesta");
  });

  it("con otro pago de la cuenta en el aire, ahora no se puede mirar", async () => {
    h.pagos = { tipo: "pagos", pagos: { premio: true, retiro: true, costoRetiro: 5_000_000n, enCurso: { hash: "d".repeat(64), forma: "retiro", vence: 1 } } };
    expect(await depsDeComisionReales().portero(ORIGEN, 5_000_000n)).toBe("sin-respuesta");
  });
});

describe("después de que venció un pago", () => {
  it("si la cuenta no llegó a la secuencia del pago, se puede volver a ofrecer", async () => {
    h.cuentaMirada = { secuencia: "1000", saldos: [] };
    expect(await depsDeComisionReales().puedeVolverALista(ORIGEN, "1001", "1")).toBe(true);
    expect(h.llamadas).not.toContain("prueba");
  });

  it("si llegó y el listado consistente no muestra el pago, se puede volver a ofrecer", async () => {
    h.cuentaMirada = { secuencia: "1001", saldos: [] };
    h.prueba = { tipo: "al-dia" };
    expect(await depsDeComisionReales().puedeVolverALista(ORIGEN, "1001", "1")).toBe(true);
  });

  it("si llegó y el listado no es consistente, no", async () => {
    h.cuentaMirada = { secuencia: "1001", saldos: [] };
    h.prueba = { tipo: "atrasada" };
    expect(await depsDeComisionReales().puedeVolverALista(ORIGEN, "1001", "1")).toBe(false);
  });

  it("si la cuenta no se puede mirar, no", async () => {
    h.cuentaMirada = "sin-red";
    expect(await depsDeComisionReales().puedeVolverALista(ORIGEN, "1001", "1")).toBe(false);
  });
});

describe("el respaldo y la configuración", () => {
  it("el RPC confirma un hash conocido", async () => {
    h.rpc = "entro";
    expect(await depsDeComisionReales().confirmar("e".repeat(64))).toBe(true);
    h.rpc = "fallo";
    expect(await depsDeComisionReales().confirmar("e".repeat(64))).toBe(false);
    h.rpc = "no-esta";
    expect(await depsDeComisionReales().confirmar("e".repeat(64))).toBeNull();
  });

  it("solo la cuenta que entró con Google paga con un toque: la que entró con correo es otra cosa", async () => {
    const delProveedor = (label: string): Record<string, unknown> => ({ address: ORIGEN, label, submitsItself: true, votaPorContenido: () => true });
    h.billetera = delProveedor("Google");
    expect(await depsDeComisionReales().billetera()).toBe("google");
    h.billetera = delProveedor("Email");
    expect(await depsDeComisionReales().billetera()).toBe("correo");
  });

  it("las billeteras que firman en su ventana, sin el voto a mano o sin entrar siguen siendo otra", async () => {
    h.billetera = { address: ORIGEN, label: "Varial" };
    expect(await depsDeComisionReales().billetera()).toBe("otra");
    h.billetera = { address: ORIGEN, label: "Google", submitsItself: true, votaPorContenido: () => false };
    expect(await depsDeComisionReales().billetera()).toBe("otra");
    h.billetera = null;
    expect(await depsDeComisionReales().billetera()).toBe("otra");
  });

  it("entrar con Google desde una cuenta de correo cierra antes esa sesión: el panel no vuelve a ver la de correo como de Google", async () => {
    h.billetera = { address: ORIGEN, label: "Email", submitsItself: true, votaPorContenido: () => true };
    expect(await depsDeComisionReales().billetera()).toBe("correo");
    let alAbrir: string | null = null;
    await cambiarDeCuentaReal(async () => {
      h.llamadas.push("abrir");
      alAbrir = await depsDeComisionReales().billetera();
    });
    expect(h.llamadas).toEqual(["cerrar", "abrir"]);
    // Con la ventana abierta ya no hay cuenta de correo que se pueda cobrar: hasta que entre Google, no es google.
    expect(alAbrir).toBe("otra");
  });

  it("con la cuenta de Google también cierra antes, para que elegir otra cuenta no devuelva la misma", async () => {
    h.billetera = { address: ORIGEN, label: "Google", submitsItself: true, votaPorContenido: () => true };
    await cambiarDeCuentaReal(async () => void h.llamadas.push("abrir"));
    expect(h.llamadas).toEqual(["cerrar", "abrir"]);
    // Es para entrar con otra cuenta, no Salir: lo demás que el proveedor guardó en el navegador queda.
    expect(h.paraCambiar).toEqual([true]);
  });

  it("si otra pestaña está usando la cuenta no abre nada: la sesión y el panel quedan como estaban (#718)", async () => {
    h.billetera = { address: ORIGEN, label: "Email", submitsItself: true, votaPorContenido: () => true };
    h.laUsaOtra = true;
    await cambiarDeCuentaReal(async () => void h.llamadas.push("abrir"));
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual([]);
    expect(await depsDeComisionReales().billetera()).toBe("correo");
    // Con la otra pestaña ya libre, el mismo botón anda.
    h.laUsaOtra = false;
    await cambiarDeCuentaReal(async () => void h.llamadas.push("abrir"));
    expect(h.llamadas).toEqual(["cerrar", "abrir"]);
  });

  it("con las demás billeteras solo abre la ventana, como antes", async () => {
    for (const b of [{ address: ORIGEN, label: "Varial" }, null]) {
      h.llamadas = [];
      h.billetera = b;
      await cambiarDeCuentaReal(async () => void h.llamadas.push("abrir"));
      expect(h.llamadas).toEqual(["abrir"]);
    }
  });

  it("entrarConGoogleReal con el correo abierto: cierra esa sesión y entra directo con Google, sin el selector", async () => {
    h.billetera = { address: ORIGEN, label: "Email", submitsItself: true, votaPorContenido: () => true };
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual(["cerrar", "entrar:soloGoogle"]);
  });

  it("entrarConGoogleReal con el correo abierto y el toque vencido: solo cierra la sesión, sin abrir una ventana que saldría bloqueada", async () => {
    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    try {
      h.billetera = { address: ORIGEN, label: "Email", submitsItself: true, votaPorContenido: () => true };
      await entrarConGoogleReal();
      expect(h.llamadas).toEqual(["cerrar"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("entrarConGoogleReal con el correo abierto y el toque vivo: cierra y entra con Google en el mismo toque", async () => {
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    try {
      h.billetera = { address: ORIGEN, label: "Email", submitsItself: true, votaPorContenido: () => true };
      await entrarConGoogleReal();
      expect(h.llamadas).toEqual(["cerrar", "entrar:soloGoogle"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("entrarConGoogleReal sin nadie adentro entra directo con Google", async () => {
    h.billetera = null;
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual(["entrar:soloGoogle"]);
  });

  it("entrarConGoogleReal con otra billetera, o donde Google no entra, deja la ventana de siempre", async () => {
    h.billetera = { address: ORIGEN, label: "Varial" };
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual(["selector"]);
    h.llamadas = [];
    h.billetera = null;
    h.conGoogle = false;
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual(["selector"]);
  });

  it("con la huella a la vista, elegir otra cuenta no la pide: volvería a la de antes. Lo mismo en el panel", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    try {
      h.billetera = { address: ORIGEN, label: "Varial" };
      await entrarConGoogleReal();
      expect(h.llamadas).toEqual(["selector:sinHuella"]);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(readFileSync("src/ui/campana-sala.ts", "utf8")).toMatch(/cambiarDeCuenta: .*VITE_HUELLA_ENTRA.*cambiarDeCuentaReal\(\(\) => openPicker\(\{ sinHuella: true \}\)\)/);
  });

  it("fuera de la red principal la comisión está apagada", () => {
    expect(network.name).not.toBe("mainnet");
    expect(depsDeComisionReales().comision()).toBeNull();
  });
});

describe("con la cuenta de quien ya salió en otra pestaña (#718)", () => {
  const toques = vi.fn();
  beforeEach(() => {
    toques.mockClear();
    h.billetera = { address: ORIGEN, label: "Google", submitsItself: true, votaPorContenido: () => true };
    mirarSiLaCuentaYaSalio(() => true);
    alTocarLaCuentaQueSalio(toques);
  });
  afterEach(() => {
    mirarSiLaCuentaYaSalio(() => false);
    alTocarLaCuentaQueSalio(() => undefined);
  });

  it("no paga: no arma ni manda nada, y no deja la marca de un pago que quizás salió", async () => {
    const p = pedido();
    expect(await depsDeComisionReales().pagar(p)).toEqual({ tipo: "ahora-no" });
    expect(h.llamadas).toEqual([]);
    expect(p.marcas).toEqual([]);
  });

  it("entrar con otra cuenta o con Google desde el panel no le cierra la cuenta al sorteo sellado: dice qué hacer", async () => {
    await cambiarDeCuentaReal(async () => void h.llamadas.push("abrir"));
    await entrarConGoogleReal();
    expect(h.llamadas).toEqual([]);
    expect(toques).toHaveBeenCalledTimes(2);
  });

  it("cargar no abre la dirección de esa cuenta: dice qué hacer", async () => {
    depsDeComisionReales().cargar(ORIGEN, () => undefined);
    expect(toques).toHaveBeenCalledTimes(1);
    // Con la cuenta de siempre sí la abre: es lo único que llegó.
    mirarSiLaCuentaYaSalio(() => false);
    depsDeComisionReales().cargar(ORIGEN, () => undefined);
    await vi.waitFor(() => expect(h.llamadas).toContain("cargar"));
    expect(h.llamadas).toEqual(["cargar"]);
    expect(toques).toHaveBeenCalledTimes(1);
  });
});
