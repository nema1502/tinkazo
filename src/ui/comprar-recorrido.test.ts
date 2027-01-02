// @vitest-environment jsdom
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ponerPorEvento } from "../evento-cuenta";
import { olvidarLoDeAntes, ponerLoDeAntes, anotarLeida } from "../ingreso/las-de-antes";
import { anotarDelMomento, hacerDeLaTecla, ponerAcciones } from "../ingreso/tecla";
import { deLaEntrada } from "../entrar-con-la-huella/enganche";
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
  sesion: null as null | { label: string; address: string; mail?: string },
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
  repreguntas: 0,
  vendidos: [] as unknown[][],
  usdc: "0.49",
  momento: false,
  preguntasConOtra: 0,
  yaSalio: false,
  venta: true,
  cupon: true,
  cupones: 0,
  cargas: [] as { falta: string; alVolver: () => void }[],
  /** El saldo que abre la cuenta de Google de siempre. */
  saldos: [] as { falta: string; alCerrar: (sigueEnOtra: boolean) => void }[],
  cobros: "",
}));

vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet", networkPassphrase: "Public Global Stellar Network ; September 2015" } }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("./cuenta-tapada", () => ({ tocaronLaCuentaQueSalio: () => h.yaSalio }));
vi.mock("../ingreso/plata", () => ({ cargarMisDolares: (o: (typeof h.cargas)[number]) => void h.cargas.push(o) }));
vi.mock("./saldo", () => ({ abrirSaldo: (_o: unknown, _d: unknown, op: (typeof h.saldos)[number]) => void h.saldos.push(op) }));
vi.mock("./cuenta-que-paga", () => ({ soltarLaGuardada: () => guardar(null), soltarLaGuardadaSiEstaLibre: () => (guardar(null), true) }));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: {
    restore: async () => h.guardada,
    pedirElCorreoOtraVez: async () => h.guardada,
    connect: async () => {
      h.ventanas++;
      if (h.entra instanceof Error) throw h.entra;
      return h.entra;
    },
    profile: () => ({ mail: h.correoDelProveedor }),
    comprar: async (xdr: string, pedido: Record<string, string>) => {
      h.compras.push({ xdr, pedido });
      const r = (h.resultado.shift() ?? { estado: "salio", hash: "f".repeat(64) }) as { estado: string };
      if (r.estado !== "no-salio") localStorage.setItem(`tinkazo.pago-compra.${pedido.nota}`, String(Math.floor(Date.now() / 1000) + 360));
      return r;
    },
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
  conoceLoComprado: async () => (h.contesta ? { cupon: h.cupon, venta: h.venta } : null),
  volverAPreguntar: () => void h.repreguntas++,
  // Como la de verdad: sin nada que atienda tampoco hay nada.
  loCompradoConLaLlave: async () => !h.contesta || (!h.cupon && !h.venta) ? null : ({
    ofrece: { cupon: h.cupon, venta: h.venta },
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
  abrirCuponConLaLlave: async () => ++h.cupones > 0,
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

const conRed = (): void => void vi.stubGlobal("fetch", async (u: string | URL | Request) => contestar(new URL(u instanceof Request ? u.url : u)));

const { misDolaresDeLaPagina, sumarConLaPropia } = await import("./comprar-flujo");
/** La cuenta del proveedor que quedó abierta en este navegador. */
function guardar(cuenta: string | null): void {
  h.guardada = cuenta;
  localStorage.removeItem("pollar:abc:session");
  if (cuenta === null) return;
  localStorage.setItem("pollar:abc:session", "{}");
  localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
}
const hoja = (cual: "sumar" | "comprar"): HTMLElement | null => document.querySelector(`[data-hoja="${cual}"]`);
const tecla = (): HTMLButtonElement => hoja("sumar")?.querySelector(".dlg-pie .tecla") as HTMLButtonElement;
const dice = (): string => hoja("comprar")?.querySelector(".compra-dice")?.textContent ?? "";
const boton = (): HTMLButtonElement => hoja("comprar")?.querySelector(".dlg-pie button") as HTMLButtonElement;
const lista = (): Promise<void> => vi.waitFor(() => { expect(tecla()).toBeTruthy(); expect(tecla()?.getAttribute("aria-busy")).toBeNull(); }, { timeout: 10_000 });
const diceQue = (t: string): Promise<void> => vi.waitFor(() => expect(dice()).toContain(t), { timeout: 10_000 });

beforeEach(() => {
  Object.assign(h, { sesion: { label: "Tinkazo", address: ANA, mail: "ana@example.org" }, guardada: null, entra: G, correoDelProveedor: "ana@example.org", ventanas: 0, compras: [], resultado: [], pagada: true, recibido: "0", contesta: true, preguntasConOtra: 0, vendidos: [], usdc: "0.49", momento: false, yaSalio: false, venta: true, cupon: true, cupones: 0, cargas: [], saldos: [], repreguntas: 0, cobros: COBROS });
  Object.assign(red, { compra: true, saldo: "10.0000000" });
  for (const [k, v] of Object.entries({ VITE_COMPRA_CON_DOLARES: "1", VITE_INGRESO_PROPIO: "1", VITE_LLAVE: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_VOTO_POR_CONTENIDO: "1", VITE_RETIRO_CUENTA: COBROS, VITE_PATROCINIO_URL_MAINNET: PORTERO })) vi.stubEnv(k, v);
  conRed();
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
  it("en tres toques: abrir, cuántos y Pagar con Google. La página nunca cambia de cuenta", async () => {
    hacerDeLaTecla("abrir-sumar");
    await lista();
    expect(hoja("sumar")?.textContent).toContain("5 eventos");
    expect(hoja("sumar")?.textContent).toContain("Valen un año. Quedan US$ 7,55.");
    expect(tecla().textContent).toBe("Pagar US$ 2,45 con Google");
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
    guardar(G);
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
    expect(hoja("sumar")?.textContent).not.toMatch(/Quedan|Faltan/);
    expect(tecla().textContent).toBe("Pagar US$ 2,45 con Google");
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
    guardar(G);
    h.cargas[0]?.alVolver();
    await lista();
    expect(hoja("sumar")?.textContent).toContain("Quedan US$ 7,55.");
    tecla().click();
    await diceQue("Listo");
    expect(h.ventanas).toBe(1);
  });
});

describe("quien entró con la huella, sin su correo (#557)", () => {
  /** Lo que contesta la ventana de confirmar, y para qué se la pidió. */
  const confirma = (si: boolean): string[] => {
    const para: string[] = [];
    deLaEntrada.confirmar = async (x) => {
      para.push(x);
      if (si) h.sesion = { label: "Tinkazo", address: ANA, mail: "ana@example.org" };
      return si;
    };
    return para;
  };
  beforeEach(() => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    h.sesion = { label: "Tinkazo", address: ANA };
  });
  afterEach(() => void delete deLaEntrada.confirmar);

  it("la hoja se abre en el acto, y el cupón no le pide nada", async () => {
    const para = confirma(false);
    const r = sumarConLaPropia();
    await lista();
    expect(tecla().textContent).toBe("Pagar US$ 2,45 con Google");
    // Sin su correo no se nombra ninguno, ni queda el hueco.
    expect(hoja("sumar")?.textContent).not.toMatch(/Elegí|\{correo\}/);
    hoja("sumar")?.querySelector<HTMLElement>('[data-accion="cupon"]')?.click();
    expect(await r).toBe(true);
    expect(h.cupones).toBe(1);
    expect(para).toEqual([]);
  });

  it("confirma recién al elegir pagar. La otra ventana de Google pide su propio toque, con lo elegido", async () => {
    const para = confirma(true);
    void sumarConLaPropia(7);
    await lista();
    expect(hoja("sumar")?.textContent).toContain("7 eventos");
    tecla().click();
    await vi.waitFor(() => expect(hoja("sumar")?.textContent).toContain("ana@example.org"), { timeout: 10_000 });
    await lista();
    expect(para).toEqual(["comprar"]);
    expect(h.ventanas).toBe(0);
    expect(hoja("sumar")?.textContent).toContain("7 eventos");
    tecla().click();
    await diceQue("Listo");
    expect(para).toEqual(["comprar"]);
    expect(h.vendidos).toEqual([["sorteo", 7]]);
  });

  it("con su cuenta de los dólares abierta en este navegador, confirma y paga sin otro toque", async () => {
    guardar(G);
    confirma(true);
    void sumarConLaPropia();
    await lista();
    tecla().click();
    await diceQue("Listo");
    expect(h.ventanas).toBe(0);
    expect(h.compras[0]?.pedido.cuenta).toBe(G);
  });

  it("si dijo Ahora no, vuelve la hoja con lo elegido y el cupón a mano, y no se cobra nada", async () => {
    const para = confirma(false);
    const r = sumarConLaPropia(7);
    await lista();
    tecla().click();
    await vi.waitFor(() => expect(para).toEqual(["comprar"]));
    await lista();
    expect(hoja("sumar")?.textContent).toContain("7 eventos");
    expect(h.vendidos).toEqual([]);
    hoja("sumar")?.querySelector<HTMLElement>('[data-accion="cupon"]')?.click();
    expect(await r).toBe(true);
  });

  it("si mientras confirmaba salió o empezó un sorteo, no se abre nada", async () => {
    for (const pasa of [() => (h.sesion = null), () => (h.momento = true)]) {
      Object.assign(h, { sesion: { label: "Tinkazo", address: ANA }, momento: false });
      deLaEntrada.confirmar = async () => (pasa(), false);
      const r = sumarConLaPropia();
      await lista();
      tecla().click();
      expect(await r).toBe(false);
      expect(hoja("sumar")).toBeNull();
      expect(hoja("comprar")).toBeNull();
    }
  });
});

describe("al tocar Sumar", () => {
  it("la hoja se abre en el acto, y lo que tarda se ve adentro", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    h.contesta = false;
    hacerDeLaTecla("abrir-sumar");
    await Promise.resolve();
    await Promise.resolve();
    expect(hoja("sumar")).not.toBeNull();
    expect(tecla().getAttribute("aria-busy")).toBe("true");
  });

  it("si el servicio no atiende la compra, la hoja queda con el cupón, y para quien no tiene ninguno con pedir más", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    anotarDelMomento({ de: ANA, quedan: 0 });
    for (const cambia of [() => (red.compra = false), () => (red.compra = undefined), () => { red.compra = true; h.venta = false; }]) {
      cambia();
      const r = sumarConLaPropia();
      await vi.waitFor(() => expect(hoja("sumar")?.textContent).toContain("Quiero más eventos"), { timeout: 10_000 });
      expect(hoja("sumar")?.textContent).not.toContain("Mis dólares");
      expect(tecla().hidden).toBe(true);
      hoja("sumar")?.querySelector<HTMLElement>('[data-accion="cupon"]')?.click();
      expect(await r).toBe(true);
    }
    expect(h.cupones).toBe(3);
    expect(h.compras).toEqual([]);
  });

  it("si no atiende nada, dice dónde se piden los gratis. Si no contestó, lo dice, y Probar de nuevo pregunta otra vez y vuelve a vender", async () => {
    Object.assign(h, { venta: false, cupon: false });
    void sumarConLaPropia();
    await vi.waitFor(() => expect(hoja("sumar")?.textContent).toContain("Los gratis se piden"), { timeout: 10_000 });
    hoja("sumar")?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
    await new Promise((r) => setTimeout(r));

    Object.assign(h, { venta: true, cupon: true });
    const CORTES: [string, () => void, () => void][] = [
      ["la llave", () => (h.contesta = false), () => (h.contesta = true)],
      ["el cupo", () => vi.stubGlobal("fetch", async (u: string | URL | Request) => { const donde = new URL(u instanceof Request ? u.url : u); if (donde.pathname === "/v1/patrocinio/cupo") throw new Error("sin red"); return contestar(donde); }), conRed],
      ["los precios", () => vi.stubGlobal("fetch", async (u: string | URL | Request) => { const donde = new URL(u instanceof Request ? u.url : u); if (donde.pathname === "/v1/alta/precios") throw new Error("sin red"); return contestar(donde); }), conRed],
    ];
    for (const [cual, corta, vuelve] of CORTES) {
      olvidarOferta();
      corta();
      const antes = h.repreguntas;
      void sumarConLaPropia();
      await vi.waitFor(() => expect(tecla()?.textContent, cual).toBe("Probar de nuevo"), { timeout: 10_000 });
      expect(hoja("sumar")?.textContent, cual).toContain("No hubo respuesta");
      vuelve();
      tecla().click();
      await vi.waitFor(() => expect(tecla()?.textContent, cual).toBe("Pagar US$ 2,45 con Google"), { timeout: 10_000 });
      expect(h.repreguntas, cual).toBe(antes + 1);
      hoja("sumar")?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
      await new Promise((r) => setTimeout(r));
    }
  });

  it("el cupón que hoy no se atiende lo dice junto a la tecla", async () => {
    h.cupon = false;
    const btn = document.createElement("button");
    btn.id = "btn-freeze";
    document.body.append(btn);
    const r = sumarConLaPropia();
    await lista();
    hoja("sumar")?.querySelector<HTMLElement>('[data-accion="cupon"]')?.click();
    expect(await r).toBe(false);
    expect(document.getElementById("llave-espera")?.textContent).toContain("Ahora no se puede usar un cupón.");
  });

  it("con otra ventana a la vista no se abre encima", async () => {
    const otra = document.createElement("div");
    otra.className = "in-ventana";
    document.body.append(otra);
    expect(await sumarConLaPropia()).toBe(false);
    expect(hoja("sumar")).toBeNull();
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

  const cerrarLaCompra = async (): Promise<void> => {
    boton().click();
    // El toque siguiente llega después de que la ventana terminó de cerrarse, como con el dedo.
    await new Promise((r) => setTimeout(r));
  };

  it("al volver a sumar se abre la hoja, que lo dice en una línea y deja seguir. Lo comprado aparece solo", async () => {
    const releer = vi.fn();
    ponerAcciones({ "abrir-sumar": () => void sumarConLaPropia(), releer });
    await dejarEnCamino();
    await cerrarLaCompra();
    hacerDeLaTecla("abrir-sumar");
    await vi.waitFor(() => expect(tecla()?.textContent).toContain("Pagar US$ 2,45"), { timeout: 10_000 });
    expect(hoja("comprar")).toBeNull();
    expect(hoja("sumar")?.textContent).toContain("Hay una compra en camino.");
    // La misma orden: no se paga otra vez.
    tecla().click();
    await diceQue("Tu pago está en camino");
    expect(h.compras).toHaveLength(1);
    await cerrarLaCompra();
    h.pagada = true;
    await vi.waitFor(() => expect([releer.mock.calls.length > 0, localStorage.getItem("tinkazo.pago-compra.tk:o:7KQ2M9XA")]).toEqual([true, null]), { timeout: 10_000 });
    hacerDeLaTecla("abrir-sumar");
    await vi.waitFor(() => expect(tecla()?.textContent).toContain("Pagar US$ 2,45"), { timeout: 10_000 });
    expect(hoja("sumar")?.textContent).not.toContain("en camino");
  });

  it("si la hoja se abre después de recargar, también se mira de fondo", async () => {
    localStorage.setItem("tinkazo.pago-compra.tk:o:7KQ2M9XC", String(Math.floor(Date.now() / 1000) + 300));
    h.compras.push({ xdr: "", pedido: {} });
    const releer = vi.fn();
    ponerAcciones({ "abrir-sumar": () => void sumarConLaPropia(), releer });
    hacerDeLaTecla("abrir-sumar");
    await lista();
    // Las dos juntas: lo que la prueba de antes dejó mirando de fondo también relee, y puede llegar primero.
    await vi.waitFor(() => expect([releer.mock.calls.length > 0, localStorage.getItem("tinkazo.pago-compra.tk:o:7KQ2M9XC")]).toEqual([true, null]), { timeout: 10_000 });
  });

  it("si ya se pagó cuando se abre la hoja, la línea no llega a salir y la página se entera", async () => {
    localStorage.setItem("tinkazo.pago-compra.tk:o:7KQ2M9XD", String(Math.floor(Date.now() / 1000) + 300));
    const nada = vi.fn();
    const alListo = vi.fn();
    const pago = vi.fn(async () => ({ ok: true as const, datos: { pagada: true as const, sorteos: { quedan: 5, proximoVence: null }, sigue: "lista" as const } }));
    const fuente = misDolaresDeLaPagina({ cuenta: G, correo: "ana@example.org", cantidad: null, orden: nada, pago, alListo, reabrir: nada })?.fuente;
    expect(fuente?.enCamino?.()).toBe(true);
    await fuente?.leer();
    expect(pago).toHaveBeenCalledWith("7KQ2M9XD");
    expect(fuente?.enCamino?.()).toBe(false);
    expect(alListo).toHaveBeenCalledTimes(1);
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
    expect(hoja("sumar")?.textContent).toContain("Quedan US$ 7,55.");
  });

  it("no le alcanza desde el principio: la tecla ya lo dice, y vuelve con los que eligió", async () => {
    red.saldo = "1.0000000";
    hacerDeLaTecla("abrir-sumar");
    await lista();
    hoja("sumar")?.querySelector<HTMLElement>('[data-accion="mas"]')?.click();
    expect(tecla().textContent).toBe("Cargar dólares");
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

});

describe("cargar con la cuenta de Google de siempre", () => {
  it("vuelve a la hoja solo si cerró el saldo: con otra ventana pedida, o ya sorteando, no va encima", async () => {
    const reabrir = vi.fn(async () => true);
    const nada = vi.fn();
    const deMis = misDolaresDeLaPagina({ cuenta: G, correo: "ana@example.org", cantidad: null, orden: nada, pago: nada, alListo: nada, reabrir });
    deMis?.quien.cargar("1.4500000", 6);
    await vi.waitFor(() => expect(h.saldos).toHaveLength(1));
    expect(h.saldos[0]?.falta).toBe("1,45");
    h.saldos[0]?.alCerrar(true);
    h.momento = true;
    h.saldos[0]?.alCerrar(false);
    expect(reabrir).not.toHaveBeenCalled();
    h.momento = false;
    h.saldos[0]?.alCerrar(false);
    expect(reabrir.mock.calls).toEqual([[6]]);
  });
});

describe("la cuenta de Google de siempre, sin respuesta del servicio", () => {
  it("no es lo mismo que no se venda: lo dice, así la fila queda y ofrece probar de nuevo", async () => {
    const nada = vi.fn();
    const leer = (): Promise<unknown> | undefined => misDolaresDeLaPagina({ cuenta: G, correo: "ana@example.org", cantidad: null, orden: nada, pago: nada, alListo: nada, reabrir: nada })?.fuente.leer();
    expect(await leer()).toEqual({ saldo: "10.0000000", ventana: false, correo: "ana@example.org" });
    red.compra = false;
    expect(await leer()).toBeNull();
    vi.stubGlobal("fetch", async () => { throw new Error("sin red"); });
    expect(await leer()).toBe("sin-respuesta");
  });
});

describe("cuándo no se ofrece", () => {
  it("en el momento del sorteo, con la bandera apagada, con la venta cerrada o sin la sesión propia no abre ni pregunta nada", async () => {
    const pedidos = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", pedidos);
    // En el momento del sorteo tampoco la pantalla de antes: quien llamó no sigue.
    h.momento = true;
    expect(await sumarConLaPropia()).toBe(false);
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
});
