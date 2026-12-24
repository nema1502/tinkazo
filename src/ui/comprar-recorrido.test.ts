// @vitest-environment jsdom
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ponerPorEvento } from "../evento-cuenta";
import { olvidarLoDeAntes, ponerLoDeAntes, anotarLeida } from "../ingreso/las-de-antes";
import { hacerDeLaTecla, ponerAcciones } from "../ingreso/tecla";
import { olvidarOferta } from "../stellar/alta-oferta";
import { USDC_MAINNET } from "../stellar/pagos";
import type { ResultadoDeLaCompra } from "../stellar/wallet-pollar";

/**
 * El recorrido entero de comprar con Mis dólares (#725) desde la sesión propia: de sumar eventos a Listo, y cada salida mala. Son de verdad
 * la hoja, la ventana, la cuenta aparte, lo que se arma y lo que se pregunta al servicio. De mentira, el proveedor de cuentas, el servicio y
 * la red. En todos los casos la persona sigue en su sesión: la página no cambia nunca de cuenta.
 */

const ANA = `tk:${"a".repeat(64)}`;
const G = Keypair.random().publicKey();
const ANA_NUEVA = `tk:${"b".repeat(64)}`;
const AJENA = Keypair.random().publicKey();
const COBROS = Keypair.random().publicKey();
const PORTERO = "https://portero.example.org";

// jsdom trae su propio Uint8Array, y lo que arma el pago pide el de Node: en un navegador hay uno solo.
vi.hoisted(() => {
  globalThis.Uint8Array = Object.getPrototypeOf(Buffer) as Uint8ArrayConstructor;
});
const h = vi.hoisted(() => ({
  sesion: null as null | { label: string; address: string; mail: string },
  guardada: null as string | null,
  entra: null as string | Error | null,
  correoDelProveedor: "ana@example.org",
  ventanas: 0,
  compras: [] as { xdr: string; pedido: Record<string, string> }[],
  resultado: [] as unknown[],
  pagada: true as boolean | "corte",
  /** Lo que ya tenía pagado la orden antes de la compra. */
  recibido: "0",
  /** La llave contesta qué atiende. Sin respuesta, null. */
  contesta: true,
  vendidos: [] as unknown[][],
  usdc: "0.49",
  momento: false,
  preguntasConOtra: 0,
  yaSalio: false,
  venta: true,
  cargas: [] as { falta: string; alVolver: () => void }[],
  cobros: "",
}));

vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet", networkPassphrase: "Public Global Stellar Network ; September 2015" } }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("./cuenta-tapada", () => ({ tocaronLaCuentaQueSalio: () => h.yaSalio }));
vi.mock("../ingreso/plata", () => ({ cargarMisDolares: (o: (typeof h.cargas)[number]) => void h.cargas.push(o) }));
vi.mock("./cuenta-que-paga", () => ({ hayLaQuePaga: () => h.guardada !== null, soltarLaGuardada: () => void (h.guardada = null) }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ sesionGuardada: () => ({ sesion: "tk1.x.y" }) }) }));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: {
    restore: async () => h.guardada,
    connect: async () => {
      h.ventanas++;
      if (h.entra instanceof Error) throw h.entra;
      return h.entra;
    },
    profile: () => ({ mail: h.correoDelProveedor }),
    comprar: async (xdr: string, pedido: Record<string, string>) => {
      h.compras.push({ xdr, pedido });
      return h.resultado.shift() ?? { estado: "salio", hash: "f".repeat(64) };
    },
    laCompraTermino: () => undefined,
  },
}));
vi.mock("./llave-comprado", () => ({
  // Como la de verdad: con otra cuenta en la página no pregunta.
  pagoConLaLlave: async (_id: string, _persona: string, sigueSiendo: () => boolean) => {
    if (!sigueSiendo()) h.preguntasConOtra++;
    if (!sigueSiendo() || (h.compras.length > 0 && h.pagada === "corte")) return { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    return h.compras.length > 0 && h.pagada
      ? { ok: true, datos: { pagada: true, sorteos: { quedan: 5, proximoVence: null }, sigue: "lista" } }
      : { ok: true, datos: { pagada: false, recibido: h.recibido, total: "2.45", minimo: "2.45" } };
  },
  loCompradoConLaLlave: async () => !h.contesta ? null : ({
    ofrece: { cupon: true, venta: h.venta },
    canjear: vi.fn(),
    orden: async (producto: string, cantidad: number) => {
      h.vendidos.push([producto, cantidad]);
      const usdc = (0.49 * cantidad).toFixed(2);
      return { ok: true, datos: { id: "7KQ2M9XA", producto, usdc, sorteos: cantidad, destino: h.cobros, nota: "tk:o:7KQ2M9XA", memoId: "1", enlace: "", vence: Date.now() + 3_600_000 } };
    },
    pago: async () => {
      throw new Error("esta puede abrir Google: la que corre sola es pagoConLaLlave");
    },
  }),
  abrirCuponConLaLlave: async () => true,
}));

/** Lo que dicen el servicio y la red. */
const red = { compra: true as boolean | undefined, saldo: "10.0000000" };
const json = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status });
function contestar(donde: URL): Response {
  if (donde.origin === PORTERO && donde.pathname === "/v1/patrocinio/cupo") return json({ red: "mainnet", pagos: { premio: true, retiro: true, compra: red.compra, costoRetiro: null, costoPremio: null, enCurso: null } });
  if (donde.origin === PORTERO && donde.pathname === "/v1/alta/precios")
    return json({ red: "mainnet", pago: true, alta: null, paquetes: [], unidad: { id: "sorteo", usdc: h.usdc, dias: 365, minimo: 1, maximo: 50, paso: 1, pausado: false }, porEvento: true });
  if (donde.pathname === `/accounts/${G}`) return json({ sequence: "10", balances: [{ asset_type: "credit_alphanum4", asset_code: USDC_MAINNET.code, asset_issuer: USDC_MAINNET.issuer, balance: red.saldo, limit: "1000000.0000000", is_authorized: true }] });
  return json({}, 404);
}

const { sumarConLaPropia } = await import("./comprar-flujo");
const hoja = (cual: "sumar" | "comprar"): HTMLElement | null => document.querySelector(`[data-hoja="${cual}"]`);
const tecla = (): HTMLButtonElement => hoja("sumar")?.querySelector(".tecla") as HTMLButtonElement;
const dice = (): string => hoja("comprar")?.querySelector(".compra-dice")?.textContent ?? "";
const boton = (): HTMLButtonElement => hoja("comprar")?.querySelector(".dlg-pie button") as HTMLButtonElement;
const lista = (): Promise<void> => vi.waitFor(() => expect(tecla()?.getAttribute("aria-busy")).toBeNull(), { timeout: 10_000 });
const diceQue = (t: string): Promise<void> => vi.waitFor(() => expect(dice()).toContain(t), { timeout: 10_000 });

beforeEach(() => {
  Object.assign(h, { sesion: { label: "Tinkazo", address: ANA, mail: "ana@example.org" }, guardada: null, entra: G, correoDelProveedor: "ana@example.org", ventanas: 0, compras: [], resultado: [], pagada: true, recibido: "0", contesta: true, preguntasConOtra: 0, vendidos: [], usdc: "0.49", momento: false, yaSalio: false, venta: true, cargas: [], cobros: COBROS });
  Object.assign(red, { compra: true, saldo: "10.0000000" });
  for (const [k, v] of Object.entries({ VITE_COMPRA_CON_DOLARES: "1", VITE_INGRESO_PROPIO: "1", VITE_LLAVE: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_VOTO_POR_CONTENIDO: "1", VITE_RETIRO_CUENTA: COBROS, VITE_PATROCINIO_URL_MAINNET: PORTERO })) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", async (u: string | URL | Request) => contestar(new URL(u instanceof Request ? u.url : u)));
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  olvidarOferta();
  olvidarLoDeAntes();
  ponerLoDeAntes(ANA, { cuentas: [G], marcas: [] });
  anotarLeida(ANA);
  ponerPorEvento(true);
  ponerAcciones({ "abrir-sumar": () => void sumarConLaPropia(), releer: () => undefined });
});
afterEach(() => {
  document.querySelectorAll<HTMLElement>('[data-dlg="x"]').forEach((x) => x.click());
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  ponerPorEvento(false);
});

describe("de sumar eventos a Listo", () => {
  it("en tres toques: abrir, cuántos y Confirmá con Google. La página nunca cambia de cuenta", async () => {
    hacerDeLaTecla("abrir-sumar");
    await lista();
    expect(hoja("sumar")?.textContent).toContain("5 eventos");
    expect(hoja("sumar")?.textContent).toContain("Valen un año. Tenés 10,00. Te quedan 7,55.");
    expect(tecla().textContent).toBe("Confirmá con Google");
    tecla().click();
    await diceQue("Listo, tenés 5 eventos.");
    expect(h.ventanas).toBe(1);
    expect(h.vendidos).toEqual([["sorteo", 5]]);
    expect(h.compras[0]?.pedido).toEqual({ cuenta: G, destino: COBROS, monto: "2.45", nota: "tk:o:7KQ2M9XA" });
    // Lo que se firmaría: un solo pago, de su cuenta a la de cobros, por lo que se vio.
    const t = TransactionBuilder.fromXDR(h.compras[0]?.xdr ?? "", Networks.PUBLIC);
    expect(t.operations).toHaveLength(1);
    expect(t.operations[0]).toMatchObject({ type: "payment", destination: COBROS, amount: "2.4500000" });
    expect(h.sesion?.address).toBe(ANA);
    boton().click();
    expect(hoja("comprar")).toBeNull();
  });

  it("con su cuenta guardada en este navegador, sin ninguna ventana", async () => {
    h.guardada = G;
    hacerDeLaTecla("abrir-sumar");
    await lista();
    expect(tecla().textContent).toBe("Pagar US$ 2,45");
    tecla().click();
    await diceQue("Listo");
    expect(h.ventanas).toBe(0);
  });
});

describe("quien nunca unió una cuenta de dólares", () => {
  beforeEach(() => ponerLoDeAntes(ANA_NUEVA, { cuentas: [], marcas: [] }));

  it("puede comprar: no se le dice que tiene cero, confirma con Google y paga", async () => {
    h.sesion = { label: "Tinkazo", address: ANA_NUEVA, mail: "ana@example.org" };
    hacerDeLaTecla("abrir-sumar");
    await lista();
    expect(hoja("sumar")?.textContent).not.toContain("Tenés");
    expect(tecla().textContent).toBe("Confirmá con Google");
    tecla().click();
    await diceQue("Listo, tenés 5 eventos.");
    expect(h.cargas).toEqual([]);
  });

  it("si no le alcanza, carga y al volver ya se sabe cuál es la suya: no vuelve a empezar", async () => {
    const persona = `tk:${"c".repeat(64)}`;
    ponerLoDeAntes(persona, { cuentas: [], marcas: [] });
    h.sesion = { label: "Tinkazo", address: persona, mail: "ana@example.org" };
    red.saldo = "1.0000000";
    hacerDeLaTecla("abrir-sumar");
    await lista();
    tecla().click();
    await diceQue("Te faltan US$ 1,45.");
    boton().click();
    await vi.waitFor(() => expect(h.cargas).toHaveLength(1));
    red.saldo = "10.0000000";
    h.guardada = G;
    h.cargas[0]?.alVolver();
    await lista();
    expect(hoja("sumar")?.textContent).toContain("Tenés 10,00.");
    tecla().click();
    await diceQue("Listo");
    expect(h.ventanas).toBe(1);
  });
});

describe("la compra en camino", () => {
  const dejarEnCamino = async (): Promise<void> => {
    h.resultado = [{ estado: "incierto" } satisfies ResultadoDeLaCompra];
    h.pagada = "corte";
    hacerDeLaTecla("abrir-sumar");
    await lista();
    tecla().click();
    await diceQue("Tu pago está en camino");
  };

  it("se resuelve cuando vuelve internet, aunque el servicio no contestara al retomarla", async () => {
    await dejarEnCamino();
    boton().click();
    await new Promise((r) => setTimeout(r));
    h.contesta = false;
    h.venta = false;
    hacerDeLaTecla("abrir-sumar");
    await diceQue("Tu pago está en camino");
    h.pagada = true;
    await diceQue("Listo, tenés 5 eventos.");
    expect(h.compras).toHaveLength(1);
  });

  it("con la cuenta de los dólares en la página no pregunta ni abre nada, y al volver sigue", async () => {
    await dejarEnCamino();
    h.sesion = { label: "Google", address: G, mail: "ana@example.org" };
    await vi.waitFor(() => expect(h.preguntasConOtra).toBeGreaterThan(0), { timeout: 10_000 });
    expect(h.ventanas).toBe(1);
    expect(dice()).toContain("en camino");
    h.sesion = { label: "Tinkazo", address: ANA, mail: "ana@example.org" };
    h.pagada = true;
    await diceQue("Listo");
  });
});

describe("cada salida mala", () => {
  async function hastaPagar(): Promise<void> {
    hacerDeLaTecla("abrir-sumar");
    await lista();
    tecla().click();
  }

  it("cerró Google, y al probar de nuevo sigue con lo elegido", async () => {
    h.entra = new Error("popup-closed");
    await hastaPagar();
    await diceQue("Se cerró Google");
    expect(h.compras).toEqual([]);
    h.entra = G;
    boton().click();
    await diceQue("Listo");
    expect(h.vendidos).toEqual([["sorteo", 5]]);
  });

  it("eligió otro correo: no se pide la orden, y dice cuál elegir", async () => {
    h.entra = AJENA;
    h.correoDelProveedor = "otra@example.org";
    await hastaPagar();
    await diceQue("Elegí ana@example.org");
    expect(h.vendidos).toEqual([]);
    expect(h.compras).toEqual([]);
  });

  it("el saldo cambió después de elegir: cuánto falta, y Cargar vuelve con lo elegido", async () => {
    hacerDeLaTecla("abrir-sumar");
    await lista();
    red.saldo = "1.0000000";
    tecla().click();
    await diceQue("Tu saldo cambió");
    expect(dice()).toContain("Te faltan US$ 1,45.");
    boton().click();
    await vi.waitFor(() => expect(h.cargas).toHaveLength(1));
    expect(h.cargas[0]?.falta).toBe("1,45");
    red.saldo = "10.0000000";
    h.cargas[0]?.alVolver();
    await lista();
    expect(hoja("sumar")?.textContent).toContain("Te quedan 7,55.");
  });

  it("no le alcanza desde el principio: la tecla ya lo dice, y vuelve con los que eligió", async () => {
    red.saldo = "1.0000000";
    hacerDeLaTecla("abrir-sumar");
    await lista();
    hoja("sumar")?.querySelector<HTMLElement>('[data-accion="mas"]')?.click();
    expect(tecla().textContent).toBe("Cargar mi cuenta");
    tecla().click();
    await vi.waitFor(() => expect(h.cargas).toHaveLength(1));
    red.saldo = "10.0000000";
    h.cargas[0]?.alVolver();
    await lista();
    expect(hoja("sumar")?.textContent).toContain("6 eventos");
    expect(h.compras).toEqual([]);
  });

  it.each([
    ["vencio", "Se pasó el tiempo"],
    ["pausa", "Ahora no se puede"],
    ["otro-en-curso", "Tenés otro pago en camino"],
  ] as const)("%s", async (motivo, titulo) => {
    h.resultado = [{ estado: "no-salio", motivo } satisfies ResultadoDeLaCompra];
    await hastaPagar();
    await diceQue(titulo);
  });

  it("el pago quedó en el aire: no se ofrece pagar, y al volver a sumar se sigue mirando el mismo", async () => {
    h.resultado = [{ estado: "incierto" } satisfies ResultadoDeLaCompra];
    h.pagada = "corte";
    await hastaPagar();
    await diceQue("Tu pago está en camino");
    expect(boton().textContent).toBe("Cerrar");
    boton().click();
    // El toque siguiente llega después de que la ventana terminó de cerrarse, como con el dedo.
    await new Promise((r) => setTimeout(r));
    hacerDeLaTecla("abrir-sumar");
    await diceQue("Tu pago está en camino");
    expect(hoja("sumar")).toBeNull();
    h.pagada = true;
    await diceQue("Listo, tenés 5 eventos.");
    expect(h.compras).toHaveLength(1);
  });
});

describe("cuándo no se ofrece", () => {
  it("el servicio en pausa, sin la compra o sin la venta: contesta que no, y quien llamó sigue como antes", async () => {
    for (const cambia of [() => (red.compra = false), () => (red.compra = undefined), () => { red.compra = true; h.venta = false; }]) {
      cambia();
      expect(await sumarConLaPropia()).toBeNull();
      expect(hoja("sumar")).toBeNull();
    }
  });

  it("si el servicio no atiende o tarda, no se abre ninguna hoja que después se cierre sola", async () => {
    const abiertas: string[] = [];
    const mira = new MutationObserver(() => hoja("sumar") && abiertas.push("sumar"));
    mira.observe(document.body, { childList: true });
    red.compra = false;
    expect(await sumarConLaPropia()).toBeNull();
    h.contesta = false;
    red.compra = true;
    expect(await sumarConLaPropia()).toBeNull();
    h.contesta = true;
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    expect(await sumarConLaPropia()).toBeNull();
    mira.disconnect();
    expect(abiertas).toEqual([]);
  });

  it("en el momento del sorteo, con la bandera apagada, con la venta cerrada o sin la sesión propia no abre ni pregunta nada", async () => {
    const pedidos = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", pedidos);
    h.momento = true;
    expect(await sumarConLaPropia()).toBeNull();
    h.momento = false;
    for (const k of ["VITE_COMPRA_CON_DOLARES", "VITE_VENTA_ABIERTA"]) {
      vi.stubEnv(k, "0");
      expect(await sumarConLaPropia(), k).toBeNull();
      vi.stubEnv(k, "1");
    }
    h.sesion = { label: "Google", address: G, mail: "" };
    expect(await sumarConLaPropia()).toBeNull();
    expect(pedidos).not.toHaveBeenCalled();
    expect(document.querySelector(".modal-back")).toBeNull();
  });

  it("con la cuenta que ya salió en otra pestaña no abre nada, ni la pantalla de antes", async () => {
    h.yaSalio = true;
    expect(await sumarConLaPropia()).toBe(false);
    expect(document.querySelector(".modal-back")).toBeNull();
  });

  it("si el sorteo empieza mientras se revisa, no queda nada abierto", async () => {
    const r = sumarConLaPropia();
    h.momento = true;
    expect(await r).toBe(false);
    expect(document.querySelector(".modal-back")).toBeNull();
  });
});
