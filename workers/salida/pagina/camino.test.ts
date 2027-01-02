import { Keypair, xdr } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comunDe, Mundo } from "../../../src/dolares/ayuda-de-pruebas";
import { funcionDe } from "../../../src/dolares/armar";
import type { Fuentes } from "../../../src/dolares/leer";
import { direccionDeLaLlave } from "../../../src/llave/nacimiento";
import { firmanteExterno } from "../../../src/llave/firma";
import { Aparato, billeteraDeMentira, comoLaCuenta, fuentesDe, GratisDeMentira, LUGAR, nacer, ORIGEN } from "./ayuda-de-pruebas";
import { Camino, type Dependencias, type Estado } from "./camino";
import { llavesPosibles } from "./encontrar";
import { crearGratis } from "./pagar";
import { completar } from "./para-viejos";

const NORA = comunDe("nora"), CASA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", VARIAL = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(5));
const DOLAR = 10_000_000n;
let mundo: Mundo, servicio: GratisDeMentira, f: Fuentes, celular: Aparato, camino: Camino, vistos: Estado["en"][], deps: Dependencias, corrido = 0, abiertos: Camino[] = [];

beforeEach(() => {
  mundo = new Mundo(LUGAR.dolares, LUGAR.circle);
  mundo.valeLaFirma = comoLaCuenta(mundo);
  mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n } });
  // Una persona: le llegaron pagos, y ninguno con nota.
  pagosDeNora(Array<null>(6).fill(null));
  mundo.comunes.set(VARIAL.publicKey(), { numero: 40n });
  servicio = new GratisDeMentira(mundo);
  f = fuentesDe(mundo, servicio);
  celular = new Aparato("celular");
  nacer(mundo, celular, 20n * DOLAR);
  vistos = [];
  corrido = 0;
  deps = { lugar: LUGAR, origen: ORIGEN, fuentes: f, huella: celular.pedir, gratis: crearGratis(f, LUGAR.gratis, 1), billetera: billeteraDeMentira({ dice: "no-esta" }), cadaMs: 2, topeMs: 60, ahora: () => Date.now() + corrido };
  camino = nuevo();
});
// El que quedó mirando la red deja de mirar.
afterEach(() => {
  for (const c of abiertos) c.empezarDeNuevo();
  abiertos = [];
});
const nuevo = (mas: Partial<Dependencias> = {}): Camino => {
  const c = new Camino({ ...deps, ...mas }, (e) => void vistos.push(e.en));
  abiertos.push(c);
  return c;
};
/** Lo que recibió Nora, en dólares o en la moneda que se diga. Null es un pago sin nota. */
const pagosDeNora = (notas: (string | null)[], mas: Record<string, unknown> = {}): void =>
  void mundo.pagos.set(NORA, notas.map((memo) => ({ type: "payment", to: NORA, from: comunDe("otra"), asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: LUGAR.dolares.emisor, amount: "5.0000000", transaction: memo === null ? { memo_type: "none" } : { memo_type: "text", memo }, ...mas })));
/** Espera a que el camino llegue a una pantalla. */
const hasta = async (en: Estado["en"], tope = 3_000): Promise<Estado> => {
  for (const fin = Date.now() + tope; camino.estado.en !== en; ) {
    if (Date.now() > fin) throw new Error(`se quedó en ${JSON.stringify(camino.estado, (_, v) => (typeof v === "bigint" ? String(v) : (v as unknown)))} y no llegó a ${en}`);
    await new Promise((r) => setTimeout(r, 2));
  }
  return camino.estado;
};
const queda = (): bigint | undefined => mundo.saldos.get(celular.cuenta);
const enNora = (): bigint | undefined => mundo.comunes.get(NORA)?.linea?.saldo;
const hastaConfirmar = async (por: "casa" | "cuenta", a: string): Promise<Estado> => {
  await camino.entrar();
  camino.sacar();
  camino.elegir(por);
  await camino.pegar(a);
  // El dólar que va primero a otra cuenta tiene sus pruebas aparte.
  if (por === "cuenta") await camino.todoDeUna();
  return camino.estado;
};
/** Pasa un rato, en este reloj y en la red. */
const pasan = (segundos: number): void => {
  corrido += segundos * 1_000;
  mundo.bloque += segundos / 5;
};
type Pedido = Extract<Estado, { en: "pedido" }>;

describe("los tres pasos, a otra cuenta de Stellar", () => {
  it("pone la huella, ve cuánto hay y saca todo", async () => {
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR });
    camino.sacar();
    expect(camino.estado).toEqual({ en: "a-donde", monto: 20n * DOLAR });
    camino.elegir("cuenta");
    await camino.pegar(` ${NORA} `);
    await camino.todoDeUna();
    expect(camino.estado).toEqual({ en: "confirmar", envio: { por: "cuenta", a: NORA, monto: 20n * DOLAR, costo: 0n, esPrueba: false, ojo: null } });
    expect(queda()).toBe(20n * DOLAR);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "listo", llego: true, ajeno: false, comprobante: mundo.movimientos[0]?.hash });
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);
    // Dos huellas, cada una con su toque: la primera sin decir cuál, y la segunda esa misma.
    expect(celular.pedidos).toEqual([null, celular.credencial]);
    expect(vistos).toEqual(["huella", "trabajando", "trabajando", "hay", "a-donde", "pegar", "trabajando", "confirmar", "trabajando", "confirmar", "huella", "trabajando", "trabajando", "listo"]);
  });

  it("no le habla a nadie más que a los suyos", async () => {
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    const casas = new Set(mundo.pedidos.map((p) => new URL(p.split("#")[0] ?? "").origin));
    expect([...casas].sort()).toEqual([...LUGAR.dolares.servidores.map((s) => new URL(s).origin), LUGAR.dolares.horizon].sort());
    for (const c of casas) expect(c).not.toMatch(/tinkazo/);
  });

  it("al mirar después dice que ya sacó todo, y vuelve al principio sin nada de esa cuenta", async () => {
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    await camino.volver();
    expect(camino.estado).toEqual({ en: "vacia", yaSaco: true });
    camino.empezarDeNuevo();
    expect(camino.estado).toEqual({ en: "inicio" });
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "inicio" });
  });

  it("si la red va al doble de rápido y la persona se toma diez minutos para confirmar, sale igual", async () => {
    mundo.ritmoMs = 2_500;
    await hastaConfirmar("cuenta", NORA);
    corrido = 10 * 60_000;
    mundo.bloque += (10 * 60) / 2.5;
    await camino.confirmar();
    expect(camino.estado.en).toBe("listo");
    expect(queda()).toBe(0n);
  });

  it("los centavos sueltos también salen", async () => {
    mundo.saldos.set(celular.cuenta, 123_456_789n);
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect([queda(), enNora()]).toEqual([0n, 123_456_789n]);
  });
});

describe("a una casa de cambio", () => {
  beforeEach(() => void mundo.saldos.set(celular.cuenta, 4n * DOLAR + 7n));

  it("con dos huellas, cada una con su toque, y llega lo que dijo", async () => {
    await hastaConfirmar("casa", CASA);
    expect(camino.estado).toEqual({ en: "confirmar", envio: { por: "casa", a: CASA, monto: 4n * DOLAR, costo: 579_010n, esPrueba: false, ojo: null } });
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-una" });
    // Entre los dos toques no se movió nada.
    expect(queda()).toBe(4n * DOLAR + 7n);
    expect(celular.pedidos).toHaveLength(2);
    const sigue = camino.confirmarLaSegunda();
    await hasta("listo");
    expect(camino.estado).toMatchObject({ en: "listo", llego: false });
    expect(mundo.enBase.get(CASA.toLowerCase())).toBe(4n * DOLAR - 579_010n);
    // El último decimal no cruza: queda en la cuenta, y no es algo que falte sacar.
    expect(queda()).toBe(7n);
    const comprobante = mundo.movimientos[0]?.hash ?? "";
    mundo.entregados.add(comprobante);
    await sigue;
    expect(camino.estado).toMatchObject({ en: "listo", llego: true, comprobante: `0x${comprobante}` });
    await camino.volver();
    expect(camino.estado).toEqual({ en: "vacia", yaSaco: true });
  });

  it("si el puente tarda, lo dice sin ofrecer mandar de nuevo, y sigue mirando hasta que llega", async () => {
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    const sigue = camino.confirmarLaSegunda();
    await hasta("listo");
    await vi.waitFor(() => expect(camino.estado).toMatchObject({ en: "listo", llego: false, tarda: true }), 10_000);
    const comprobante = mundo.movimientos[0]?.hash ?? "";
    expect(camino.estado).toMatchObject({ comprobante });
    mundo.entregados.add(comprobante);
    await sigue;
    expect(camino.estado).toEqual({ en: "listo", envio: { por: "casa", a: CASA, monto: 4n * DOLAR, costo: 579_010n, esPrueba: false, ojo: null }, comprobante: `0x${comprobante}`, llego: true, ajeno: false });
  }, 15_000);

  it.each([["cortado", null], ["miente-el-comprobante", "ab".repeat(32)]] as const)("si al principio nadie muestra el comprobante bueno (%s), aparece apenas la red lo muestra, y con ese se sigue", async (como, primero) => {
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    servicio.estado = como;
    mundo.servidores = [{ sinAvisos: true }, { sinAvisos: true }];
    const sigue = camino.confirmarLaSegunda();
    await hasta("listo");
    expect(camino.estado).toMatchObject({ comprobante: primero, llego: false });
    mundo.servidores = [{}, { sinAvisos: true }];
    const bueno = mundo.movimientos[0]?.hash ?? "";
    await vi.waitFor(() => expect(camino.estado).toMatchObject({ en: "listo", comprobante: bueno, llego: false }));
    mundo.entregados.add(bueno);
    await sigue;
    expect(camino.estado).toMatchObject({ en: "listo", llego: true });
  });

  it("si tarda mucho entre una huella y la otra, el permiso venció solo y se prepara de nuevo", async () => {
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    mundo.bloque += 400;
    corrido = 400 * 5_000;
    await camino.confirmarLaSegunda();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "paso-el-tiempo" });
    expect(queda()).toBe(4n * DOLAR + 7n);
  });

  it("si Circle no contesta o está muy caro, lo dice y no sigue", async () => {
    mundo.sinCircle = true;
    expect(await hastaConfirmar("casa", CASA)).toEqual({ en: "pegar", por: "casa", texto: CASA, falla: "puente-caido" });
    mundo.sinCircle = false;
    mundo.costoDeCircle = 3_000_000;
    await camino.pegar(CASA);
    expect(camino.estado).toMatchObject({ en: "pegar", falla: "caro" });
    mundo.costoDeCircle = 900_000;
    mundo.saldos.set(celular.cuenta, 5_000_000n);
    expect(await hastaConfirmar("casa", CASA)).toMatchObject({ en: "pegar", falla: "no-alcanza" });
  });

  it.each(LUGAR.dolares.nuncaEnBase)("la dirección %s no es de nadie: se frena y se borra, vaya por donde vaya", async (a) => {
    for (const por of ["casa", "cuenta"] as const) expect(await hastaConfirmar(por, a)).toEqual({ en: "pegar", por, texto: "", falla: "no-es-una-cuenta" });
  });

  it("si pasó un rato, antes de cada huella se mira de nuevo lo que cuesta, y se firma ese costo", async () => {
    await hastaConfirmar("casa", CASA);
    pasan(200);
    mundo.costoDeCircle = 60_000;
    const huellas = celular.pedidos.length;
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "costo-de-nuevo", envio: { costo: 660_000n } });
    expect(celular.pedidos).toHaveLength(huellas);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-una" });
    pasan(200);
    mundo.costoDeCircle = 70_000;
    await camino.confirmarLaSegunda();
    expect(camino.estado).toMatchObject({ en: "falta-una", aviso: "costo-de-nuevo", envio: { costo: 770_000n } });
    expect(celular.pedidos).toHaveLength(huellas + 1);
    void camino.confirmarLaSegunda();
    await hasta("listo");
    expect(mundo.enBase.get(CASA.toLowerCase())).toBe(4n * DOLAR - 770_000n);
  });

  it("si Circle no lo puede entregar, no dice que tarda: da lo que hace falta para terminarlo, y si alguien lo termina lo dice", async () => {
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    const sigue = camino.confirmarLaSegunda();
    await hasta("listo");
    const comprobante = mundo.movimientos[0]?.hash ?? "";
    mundo.sinEntregar.add(comprobante);
    await vi.waitFor(() => expect(camino.estado).toMatchObject({ en: "listo", llego: false, datos: expect.stringContaining(LUGAR.dolares.terminaEnBase) as string }));
    mundo.entregados.add(comprobante);
    await sigue;
    expect(camino.estado).toMatchObject({ en: "listo", llego: true, comprobante: `0x${comprobante}` });
  });

  it("toda en minúsculas la acepta como vino, y pide mirarla más", async () => {
    expect(await hastaConfirmar("casa", CASA.toLowerCase())).toMatchObject({ en: "confirmar", envio: { a: CASA.toLowerCase(), ojo: "sin-control" } });
  });
});

describe("la primera vez a una casa de cambio, con más de cinco dólares", () => {
  it("va un dólar, y el resto cuando la persona dice que le llegó", async () => {
    expect(await hastaConfirmar("casa", CASA)).toMatchObject({ en: "confirmar", envio: { monto: DOLAR, esPrueba: true } });
    await camino.confirmar();
    const sigue = camino.confirmarLaSegunda();
    await hasta("listo");
    expect(queda()).toBe(19n * DOLAR);
    mundo.entregados.add(mundo.movimientos[0]?.hash ?? "");
    await sigue;
    expect(camino.estado).toMatchObject({ en: "llego-la-prueba", envio: { a: CASA, monto: DOLAR, costo: 579_010n } });
    await camino.mandarElResto(CASA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: 19n * DOLAR, esPrueba: false, a: CASA } });
    await camino.confirmar();
    void camino.confirmarLaSegunda();
    await hasta("listo");
    expect(queda()).toBe(0n);
    expect(mundo.enBase.get(CASA.toLowerCase())).toBe(20n * DOLAR - 2n * 579_010n);
  });

  it("si no le llegó, el resto no se mueve, y lo puede mandar a otro lado", async () => {
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    void camino.confirmarLaSegunda();
    await hasta("listo");
    camino.noMeLlego();
    expect(camino.estado).toMatchObject({ en: "no-llego", envio: { monto: DOLAR, costo: 579_010n } });
    await camino.volver();
    expect(camino.estado).toEqual({ en: "hay", monto: 19n * DOLAR });
  });

  it("quien ya probó lo manda todo de una", async () => {
    await hastaConfirmar("casa", CASA);
    await camino.todoDeUna();
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: 20n * DOLAR, esPrueba: false } });
  });

  it("con cinco o menos no hace falta", async () => {
    mundo.saldos.set(celular.cuenta, 5n * DOLAR);
    expect(await hastaConfirmar("casa", CASA)).toMatchObject({ envio: { monto: 5n * DOLAR, esPrueba: false } });
  });
});

describe("la primera vez a otra cuenta, con más de cinco dólares", () => {
  const hastaPegar = async (a: string): Promise<void> => {
    await camino.entrar();
    camino.sacar();
    camino.elegir("cuenta");
    await camino.pegar(a);
  };

  it("va un dólar, y el resto cuando la persona dice que lo ve", async () => {
    await hastaPegar(NORA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { por: "cuenta", monto: DOLAR, costo: 0n, esPrueba: true } });
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "llego-la-prueba", envio: { a: NORA }, comprobante: mundo.movimientos[0]?.hash });
    expect([queda(), enNora()]).toEqual([19n * DOLAR, DOLAR]);
    await camino.mandarElResto(NORA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: 19n * DOLAR, esPrueba: false } });
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "listo", llego: true });
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);
  });

  it("si era una casa que nadie conoce y el dólar no aparece, el resto sigue en la cuenta", async () => {
    mundo.pagos.set(NORA, []);
    await hastaPegar(NORA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: DOLAR, esPrueba: true, ojo: "sin-saber-de-quien" } });
    await camino.confirmar();
    camino.noMeLlego();
    expect(camino.estado).toMatchObject({ en: "no-llego", envio: { por: "cuenta" } });
    expect(queda()).toBe(19n * DOLAR);
  });

  it("con cinco o menos no hace falta, y a otra que se abre con la huella tampoco", async () => {
    const compu = new Aparato("compu");
    nacer(mundo, compu, 0n);
    await hastaPegar(compu.cuenta);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: 20n * DOLAR, esPrueba: false, ojo: null } });
    mundo.saldos.set(celular.cuenta, 5n * DOLAR);
    await hastaPegar(NORA);
    expect(camino.estado).toMatchObject({ envio: { monto: 5n * DOLAR, esPrueba: false } });
  });
});

describe("la huella", () => {
  it("si la cierra vuelve adonde estaba, con un aviso, y no pasó nada", async () => {
    celular.falla = "cerrada";
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "inicio", aviso: "no-se-completo" });
    await hastaConfirmar("cuenta", NORA);
    celular.falla = "cerrada";
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "no-se-completo", envio: { a: NORA } });
    expect(queda()).toBe(20n * DOLAR);
    await camino.confirmar();
    expect(camino.estado.en).toBe("listo");
  });

  it("si no aparece ninguna ventana, se vuelve y se la pide con otro toque", async () => {
    celular.falla = "nunca";
    void camino.entrar();
    expect(camino.estado).toEqual({ en: "huella" });
    camino.dejarDeEsperar();
    expect(camino.estado).toEqual({ en: "inicio", aviso: "toca-de-nuevo" });
    await camino.entrar();
    expect(camino.estado.en).toBe("hay");
  });

  it("donde no se puede usar, dice en qué navegador abrirla", async () => {
    celular.falla = "no-deja";
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "otro-navegador" });
  });

  it("se pide en el momento del toque, sin esperar nada antes", async () => {
    void camino.entrar();
    expect(celular.pedidos).toHaveLength(1);
    await hasta("hay");
    camino.sacar();
    camino.elegir("cuenta");
    await camino.pegar(NORA);
    await camino.todoDeUna();
    void camino.confirmar();
    expect(celular.pedidos).toHaveLength(2);
    await hasta("listo");
  });

  it("si firma otra huella que la que abrió, no sale de la página", async () => {
    const ajena = new Aparato("ajena");
    let veces = 0;
    camino = nuevo({ huella: (p) => (++veces === 1 ? celular.pedir(p) : ajena.pedir(p)) });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "no-se-completo" });
    expect(servicio.recibio).toEqual([]);
  });
});

describe("cuando no se sabe", () => {
  it("nunca dice que no hay plata porque un servidor no contestó, y mirar de nuevo no pide otra huella", async () => {
    mundo.saldos.set(celular.cuenta, 0n);
    mundo.servidores = [{}, { caido: true }];
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "no-se-sabe" });
    mundo.servidores = [{}, {}];
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "vacia", yaSaco: false });
    expect(celular.pedidos).toHaveLength(1);
  });

  it("con los dos caídos tampoco dice que no hay cuenta", async () => {
    mundo.servidores = [{ caido: true }, { caido: true }];
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "no-se-sabe" });
    mundo.servidores = [{}, {}];
    await camino.mirarDeNuevo();
    expect(camino.estado).toMatchObject({ en: "hay" });
  });

  it.each([
    ["que no hay nada", () => 0n],
    ["que hay menos", () => 12n * DOLAR],
    ["que hay una fortuna", () => 9_000_000n * DOLAR],
  ])("si un servidor miente y dice %s, no lo da por cierto y la persona igual saca todo", async (_, miente) => {
    mundo.servidores = [{ miente }, {}];
    await camino.entrar();
    // Puede hacer falta más de una vuelta, y en ninguna se pierde nada.
    for (let vuelta = 0; vuelta < 6 && (queda() ?? 0n) > 0n; vuelta++) {
      await hasta("dudosa");
      camino.sacar();
      camino.elegir("cuenta");
      await camino.pegar(NORA);
      await camino.todoDeUna();
      await camino.confirmar();
      expect(camino.estado.en).toBe("listo");
      await camino.volver();
    }
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);
  });

  it("una huella que no es de ninguna cuenta: lo dice, y se puede buscar con la dirección", async () => {
    const ajena = new Aparato("ajena");
    camino = nuevo({ huella: ajena.pedir });
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "sin-cuenta" });
    camino.decirMiDireccion();
    for (const [texto, falla] of [["cualquier cosa", "no-es"], [NORA, "no-es"], ["", "vacio"], [Keypair.random().secret(), "secreta"]] as const) {
      await camino.buscarMiDireccion(texto);
      expect(camino.estado).toEqual({ en: "mi-direccion", falla });
    }
    await camino.buscarMiDireccion(celular.cuenta);
    expect(camino.estado).toEqual({ en: "no-abre" });
    mundo.cuentas.get(celular.cuenta)?.reglas.set(1, [ajena.firmante]);
    camino.decirMiDireccion();
    await camino.buscarMiDireccion(celular.cuenta);
    expect(camino.estado).toMatchObject({ en: "hay", monto: 20n * DOLAR });
  });

  it("si pega la dirección de otra cuenta suya y nadie contesta, mirar de nuevo busca esa y no la de antes", async () => {
    const compu = new Aparato("compu");
    nacer(mundo, compu, 7n * DOLAR);
    mundo.cuentas.get(compu.cuenta)?.reglas.set(1, [celular.firmante]);
    mundo.saldos.set(celular.cuenta, 0n);
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "vacia", yaSaco: false });
    camino.decirMiDireccion();
    mundo.servidores = [{ caido: true }, { caido: true }];
    await camino.buscarMiDireccion(compu.cuenta);
    expect(camino.estado).toEqual({ en: "no-se-sabe" });
    mundo.servidores = [{}, {}];
    vistos = [];
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "hay", monto: 7n * DOLAR });
    expect(vistos).not.toContain("vacia");
  });

  it("si el saldo lo dijo uno solo, lo dice, y no se olvida al volver", async () => {
    mundo.servidores = [{}, { caido: true }];
    await camino.entrar();
    expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, solo: true });
    camino.sacar();
    await camino.volver();
    expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, solo: true });
  });

  it("quien no tiene a dónde mandarlos vuelve a donde están sus dólares", async () => {
    await camino.entrar();
    camino.sacar();
    camino.sinLugar();
    expect(camino.estado).toEqual({ en: "sin-lugar" });
    await camino.volver();
    expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR });
  });

  it("una falla nuestra no deja la pantalla colgada", async () => {
    camino = nuevo({ gratis: { mandar: () => Promise.reject(new TypeError("nuestra")) } });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    // Ya estaba firmado: no se dice que no salió, se ofrece mirar.
    expect(camino.estado).toEqual({ en: "no-se-sabe-si-salio", ajeno: false });
  });
});

describe("un servidor que miente sobre la cuenta", () => {
  const conRegla = (regla: number) => ({ codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[regla, [celular.firmante]]]) });

  it.each([["y el otro lo desmiente", false], ["y además dice que así sale", true]])("si dice mal con qué regla firma, %s, se busca la buena sin volver al principio y sale todo", async (_, todoSale) => {
    mundo.servidores = [{ cuentas: new Map([[celular.cuenta, conRegla(3)]]), todoSale }, {}];
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "una-vez-mas", envio: { a: NORA, monto: 20n * DOLAR } });
    await camino.confirmar();
    expect(camino.estado.en).toBe("listo");
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);
  });

  /** El primer servidor muestra la otra dirección que sale de la firma, con esos dólares, y dice que la buena no está. */
  const conOtraCuenta = (dolares: bigint): void => {
    camino = nuevo({
      huella: async (p) => {
        const t = await celular.pedir(p);
        if (p.credencial) return t;
        const llave = llavesPosibles(t).find((l) => !Buffer.from(l).equals(Buffer.from(celular.llave))) as Uint8Array;
        const otra = direccionDeLaLlave({ desplegador: LUGAR.desplegador, credencial: celular.credencial, llave, passphrase: LUGAR.dolares.passphrase });
        mundo.servidores = [{ cuentas: new Map([[otra, { codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[0, [firmanteExterno(LUGAR.cuenta.verificador, llave, celular.credencial)]]]) }], [celular.cuenta, null]]), miente: (m, c) => (c === otra ? dolares : m) }, {}];
        return t;
      },
    });
  };

  it("si muestra otra cuenta vacía, no se dice que no hay plata: se mira la buena", async () => {
    // Cuál de las dos direcciones va primero cambia con cada firma: se prueba varias veces.
    for (let i = 0; i < 8; i++) {
      conOtraCuenta(0n);
      vistos = [];
      await camino.entrar();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR });
      expect(vistos).not.toContain("vacia");
    }
  });

  it("si nadie contesta sus reglas y la de nacimiento no era, al mandar se busca la suya", async () => {
    mundo.cuentas.set(celular.cuenta, conRegla(2));
    let calladas = true;
    const sinReglas = ((u: string, i: RequestInit) => (calladas && String(i?.body).includes("simulateTransaction") && vistos.at(-1) === "trabajando" && !vistos.includes("hay") && vistos.filter((v) => v === "trabajando").length === 1 ? Promise.resolve(new Response("{}", { status: 500 })) : (f.fetch as typeof fetch)(u, i))) as typeof fetch;
    camino = nuevo({ fuentes: { ...f, fetch: sinReglas } });
    await hastaConfirmar("cuenta", NORA);
    calladas = false;
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "una-vez-mas" });
    await camino.confirmar();
    expect(enNora()).toBe(20n * DOLAR);
  });

  it("si no hay otra forma, lo dice y se vuelve al principio de verdad", async () => {
    await hastaConfirmar("cuenta", NORA);
    mundo.valeLaFirma = () => false;
    await camino.confirmar();
    expect(camino.estado).toEqual({ en: "no-salio", porque: "no-abre", ajeno: false });
  });
});

describe("una dirección que no sirve", () => {
  const casos: [string, "casa" | "cuenta", () => string, string][] = [
    ["nada", "cuenta", () => "", "vacio"],
    ["mal copiada", "cuenta", () => NORA.slice(0, -1), "mal-copiada"],
    ["de Base, yendo a una cuenta", "cuenta", () => CASA, "es-de-base"],
    ["de Stellar, yendo a la casa de cambio", "casa", () => NORA, "es-de-stellar"],
    ["un correo, yendo a la casa de cambio", "casa", () => "ana@example.org", "no-es"],
    ["de una cuenta que no existe", "cuenta", () => comunDe("nadie"), "no-existe"],
    ["de la misma cuenta", "cuenta", () => celular.cuenta, "no-vale"],
  ];
  it.each(casos)("%s: se dice y no se mueve nada", async (_, por, a, falla) => {
    expect(await hastaConfirmar(por, a())).toMatchObject({ en: "pegar", por, falla });
    expect(celular.pedidos).toHaveLength(1);
  });

  it("si era de su casa de cambio, sigue por ahí sin volver a pegarla", async () => {
    mundo.saldos.set(celular.cuenta, 4n * DOLAR);
    expect(await hastaConfirmar("cuenta", CASA)).toEqual({ en: "pegar", por: "cuenta", texto: CASA, falla: "es-de-base" });
    camino.elegir("casa", CASA);
    expect(camino.estado).toEqual({ en: "pegar", por: "casa", texto: CASA, falla: null });
    await camino.pegar(CASA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { por: "casa", a: CASA } });
  });

  it("lo que no sirve se borra, y lo que puede servir más tarde queda", async () => {
    expect(await hastaConfirmar("cuenta", NORA.slice(0, -1))).toMatchObject({ falla: "mal-copiada", texto: "" });
    const nadie = comunDe("nadie");
    expect(await hastaConfirmar("cuenta", nadie)).toMatchObject({ falla: "no-existe", texto: nadie });
  });

  it("una clave secreta se borra de la pantalla en el momento", async () => {
    const e = await hastaConfirmar("cuenta", Keypair.random().secret());
    expect(e).toEqual({ en: "pegar", por: "cuenta", texto: "", falla: "secreta" });
  });

  it("la de una casa de cambio que lo avisa no pasa directo", async () => {
    mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n }, avisaNota: true });
    expect(await hastaConfirmar("cuenta", NORA)).toMatchObject({ en: "pegar", falla: "de-una-casa" });
  });

  it.each([20n, 5n, 2n])("si solo lo parece por las notas, no le cierra el paso: con %i dólares va uno primero, y eso no se saltea", async (hay) => {
    mundo.saldos.set(celular.cuenta, hay * DOLAR);
    pagosDeNora(["1", "2", "3", "4", "5"]);
    const avisada = { en: "confirmar", envio: { por: "cuenta", a: NORA, monto: DOLAR, costo: 0n, esPrueba: true, ojo: "parece-de-una-casa" } };
    await camino.entrar();
    camino.sacar();
    camino.elegir("cuenta");
    await camino.pegar(NORA);
    expect(camino.estado).toEqual(avisada);
    await camino.todoDeUna();
    expect(camino.estado).toEqual(avisada);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "llego-la-prueba" });
    // Lo vio en su cuenta: era suya, y el resto va sin más avisos.
    await camino.mandarElResto(NORA);
    expect(camino.estado).toMatchObject({ en: "confirmar", envio: { monto: (hay - 1n) * DOLAR, esPrueba: false, ojo: null } });
    await camino.confirmar();
    expect([queda(), enNora()]).toEqual([0n, hay * DOLAR]);
  });

  it("si solo lo parece y hay un dólar o menos, lo avisa y deja seguir", async () => {
    mundo.saldos.set(celular.cuenta, DOLAR);
    pagosDeNora(["1", "2", "3", "4", "5"]);
    expect(await hastaConfirmar("cuenta", NORA)).toMatchObject({ en: "confirmar", envio: { monto: DOLAR, esPrueba: false, ojo: "parece-de-una-casa" } });
  });

  it("a quien le llegó propaganda no se le dice que su cuenta es de una casa de cambio", async () => {
    pagosDeNora(Array<string>(16).fill("gratis"), { asset_type: "native", amount: "0.0000001" });
    expect(await hastaConfirmar("cuenta", NORA)).toMatchObject({ en: "confirmar", envio: { monto: 20n * DOLAR, ojo: "sin-saber-de-quien" } });
  });

  it("si no se pudo saber de quién es, lo dice antes de confirmar", async () => {
    mundo.sinHorizon = true;
    expect(await hastaConfirmar("cuenta", NORA)).toMatchObject({ en: "confirmar", envio: { ojo: "sin-saber-de-quien" } });
  });

  it("si la cuenta de destino cambió entre mirarla y mandar, no sale y los dólares siguen", async () => {
    await hastaConfirmar("cuenta", NORA);
    delete mundo.comunes.get(NORA)?.linea;
    await camino.confirmar();
    expect(camino.estado).toEqual({ en: "no-salio", porque: "destino", ajeno: false });
    expect(queda()).toBe(20n * DOLAR);
  });
});

describe("cuando el servicio gratis no anda", () => {
  beforeEach(async () => {
    servicio.estado = "caido";
    await hastaConfirmar("cuenta", NORA);
  });

  it("dice que no salió, y si vuelve lo manda sin pedir otra huella", async () => {
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-pagar", conOtra: false, ajeno: false });
    await camino.probarDeNuevo();
    expect(camino.estado).toMatchObject({ en: "falta-pagar", aviso: "sigue-sin-andar" });
    servicio.estado = "anda";
    await camino.probarDeNuevo();
    expect(camino.estado.en).toBe("listo");
    expect(celular.pedidos).toHaveLength(2);
    expect(enNora()).toBe(20n * DOLAR);
  });

  it("si mientras tanto venció, hay que confirmar de nuevo", async () => {
    await camino.confirmar();
    pasan(61 * 5);
    await camino.probarDeNuevo();
    expect(camino.estado).toMatchObject({ en: "confirmar", aviso: "paso-el-tiempo" });
  });

  /** El servicio lo toma, no lo manda, y queda en manos de la prueba mandarlo tarde. */
  const tomaYTarda = async (): Promise<() => Promise<string>> => {
    let tomada: Parameters<Dependencias["gratis"]["mandar"]>[0] | null = null;
    camino = nuevo({ gratis: { mandar: (x) => ((tomada ??= x), Promise.resolve({ estado: "mandado", comprobante: null })) } });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-pagar" });
    const { llamada, entrada } = tomada as unknown as NonNullable<typeof tomada>;
    return () => mundo.correr(funcionDe(LUGAR.dolares, llamada), [entrada], true);
  };

  it("mientras dice que todavía no salió sigue mirando, y si entra tarde lo dice sola", async () => {
    const entra = await tomaYTarda();
    await entra();
    await hasta("listo");
    expect(enNora()).toBe(20n * DOLAR);
  });

  it("si entró antes de vencer y la persona vuelve después, no dice que no se movieron", async () => {
    const entra = await tomaYTarda();
    // La pestaña estuvo dormida: no llegó a mirar.
    mundo.servidores = [{ caido: true }, { caido: true }];
    await entra();
    pasan(61 * 5);
    vistos = [];
    mundo.servidores = [{}, {}];
    await camino.probarDeNuevo();
    expect(camino.estado.en).toBe("listo");
    expect(vistos).not.toContain("confirmar");
  });

  it("si lo de antes entra mientras espera que otro mande el pedido, también se entera", async () => {
    const entra = await tomaYTarda();
    await camino.pedirAyuda();
    void camino.firmarParaOtro();
    await hasta("pedido");
    await entra();
    await hasta("listo");
    expect(mundo.movimientos).toHaveLength(1);
  });

  it("lo paga otra billetera, con la misma huella", async () => {
    camino = nuevo({ billetera: billeteraDeMentira({ cuenta: VARIAL }) });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-pagar", conOtra: true });
    await camino.pagarConOtra();
    expect(camino.estado).toMatchObject({ en: "listo" });
    expect(enNora()).toBe(20n * DOLAR);
  });

  it("si la otra billetera dice que no, sigue ahí y se ofrece de nuevo", async () => {
    camino = nuevo({ billetera: billeteraDeMentira({ cuenta: VARIAL, dice: "no" }) });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    await camino.pagarConOtra();
    expect(camino.estado).toMatchObject({ en: "falta-pagar", aviso: "otra-no-quiso" });
  });

  it("si el servicio dijo que no y en realidad salió, le cree a la red", async () => {
    servicio.estado = "cortado";
    await camino.confirmar();
    expect(camino.estado.en).toBe("listo");
    expect(enNora()).toBe(20n * DOLAR);
  });

  it("si se pierde de vista y salió, al mirar de nuevo lo encuentra, aunque la firma ya haya vencido", async () => {
    servicio.estado = "anda";
    let perdido = true;
    // Justo después de mandarlo, los dos servidores dejan de contestar.
    const manda = deps.gratis;
    camino = nuevo({ gratis: { mandar: async (x) => { const r = await manda.mandar(x); if (perdido) mundo.servidores = [{ caido: true }, { caido: true }]; return r; } } });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toEqual({ en: "no-se-sabe-si-salio", ajeno: false });
    perdido = false;
    mundo.servidores = [{}, {}];
    mundo.bloque += 500;
    await camino.mirarDeNuevo();
    expect(camino.estado).toMatchObject({ en: "listo", comprobante: mundo.movimientos[0]?.hash });
    expect(vistos).not.toContain("no-salio");
  });

  it.each(["miente", "sordo"] as const)("si el servicio %s, los dos servidores dicen que no salió: no se da por hecho, y se manda por otro lado sin otra huella", async (como) => {
    servicio.estado = como;
    camino = nuevo({ billetera: billeteraDeMentira({ cuenta: VARIAL }) });
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    expect(camino.estado).toMatchObject({ en: "falta-pagar", ajeno: false, conOtra: true });
    expect(vistos).not.toContain("listo");
    const huellas = celular.pedidos.length;
    await camino.pagarConOtra();
    expect(camino.estado).toMatchObject({ en: "listo" });
    expect(celular.pedidos).toHaveLength(huellas);
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);
  });

  it("si no salió y se venció mientras se miraba, lo dice", async () => {
    servicio.estado = "miente";
    camino = nuevo({ topeMs: 10_000 });
    await hastaConfirmar("cuenta", NORA);
    const sigue = camino.confirmar();
    await vi.waitFor(() => expect(camino.estado).toEqual({ en: "trabajando", que: "mandando" }));
    mundo.bloque += 100;
    await sigue;
    expect(camino.estado).toEqual({ en: "no-salio", porque: "otra", ajeno: false });
  });

  it("con un servidor que no vuelve no se puede saber si salió, y queda mirar cuánto hay", async () => {
    servicio.estado = "miente";
    await hastaConfirmar("cuenta", NORA);
    mundo.servidores = [{}, { caido: true }];
    await camino.confirmar();
    expect(camino.estado).toEqual({ en: "no-se-sabe-si-salio", ajeno: false });
    mundo.bloque += 100;
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "no-se-sabe-si-salio", ajeno: false });
    await camino.volver();
    expect(camino.estado).toMatchObject({ en: "hay", monto: 20n * DOLAR });
  });
});

describe("que lo mande otra persona", () => {
  const ayudante = (): Camino => nuevo({ huella: () => Promise.reject(new Error("a quien ayuda no se le pide la huella")) });

  it("el pedido pasa de una página a la otra, la otra lo manda y la primera se entera sola", async () => {
    servicio.estado = "caido";
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    await camino.pedirAyuda();
    expect(camino.estado).toMatchObject({ en: "para-otro", falta: 1 });
    const sigue = camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Extract<Estado, { en: "pedido" }>;
    expect(queda()).toBe(20n * DOLAR);

    servicio.estado = "anda";
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(`Hola, ¿me ayudás?\n${texto}`);
    expect(otra.estado).toMatchObject({ en: "ayudar-ver", de: celular.cuenta, envio: { por: "cuenta", a: NORA, monto: 20n * DOLAR } });
    await otra.mandarElPedido();
    expect(otra.estado).toMatchObject({ en: "listo", ajeno: true });
    await sigue;
    expect(camino.estado).toMatchObject({ en: "listo", ajeno: false, comprobante: mundo.movimientos[0]?.hash });
    expect([queda(), enNora()]).toEqual([0n, 20n * DOLAR]);

    // Mandarlo de nuevo no lo saca dos veces.
    mundo.saldos.set(celular.cuenta, 20n * DOLAR);
    await otra.verPedido(texto);
    expect(otra.estado).toEqual({ en: "ayudar", falla: "ya-salio" });
  });

  it("por el puente lleva las dos firmas, y quien ayuda las manda en orden", async () => {
    mundo.saldos.set(celular.cuenta, 4n * DOLAR);
    servicio.estado = "caido";
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    await camino.pedirAyuda();
    expect(camino.estado).toMatchObject({ en: "para-otro", falta: 2 });
    await camino.firmarParaOtro();
    expect(camino.estado).toMatchObject({ en: "para-otro", falta: 1 });
    void camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Extract<Estado, { en: "pedido" }>;
    // Cuatro huellas, cuatro toques.
    expect(celular.pedidos).toHaveLength(4);
    servicio.estado = "anda";
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(texto);
    expect(otra.estado).toMatchObject({ en: "ayudar-ver", envio: { por: "casa", a: CASA.toLowerCase(), costo: 579_010n } });
    void otra.mandarElPedido();
    await hasta("listo");
    expect(mundo.enBase.get(CASA.toLowerCase())).toBe(4n * DOLAR - 579_010n);
  });

  it("aunque falte solo cruzar, el pedido lleva las dos firmas nuevas, y quien ayuda tiene los diez minutos enteros", async () => {
    mundo.saldos.set(celular.cuenta, 4n * DOLAR);
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    servicio.estado = "caido";
    await camino.confirmarLaSegunda();
    expect(camino.estado).toMatchObject({ en: "falta-pagar" });
    // Ya pasaron cuatro minutos desde que se preparó.
    pasan(240);
    await camino.pedirAyuda();
    expect(camino.estado).toMatchObject({ en: "para-otro", falta: 2 });
    await camino.firmarParaOtro();
    void camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Pedido;
    pasan(9.5 * 60);
    servicio.estado = "anda";
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(texto);
    void otra.mandarElPedido();
    await hasta("listo");
    expect(queda()).toBe(0n);
  });

  it("si se demoró entre las dos huellas del pedido, empieza de nuevo en vez de pasar uno al que le quedan dos minutos", async () => {
    mundo.saldos.set(celular.cuenta, 4n * DOLAR);
    servicio.estado = "caido";
    await hastaConfirmar("casa", CASA);
    await camino.confirmar();
    await camino.pedirAyuda();
    await camino.firmarParaOtro();
    pasan(170);
    const huellas = celular.pedidos.length;
    await camino.firmarParaOtro();
    expect(camino.estado).toMatchObject({ en: "para-otro", falta: 2, aviso: "paso-el-tiempo" });
    expect(celular.pedidos).toHaveLength(huellas);
  });

  describe("si vuelve atrás después de pasar un pedido", () => {
    let texto: string;
    beforeEach(async () => {
      servicio.estado = "caido";
      await hastaConfirmar("cuenta", NORA);
      await camino.confirmar();
      await camino.pedirAyuda();
      void camino.firmarParaOtro();
      ({ texto } = (await hasta("pedido")) as Pedido);
      await camino.volver();
    });
    const pedido = { a: NORA, monto: 20n * DOLAR, minutos: 120 };

    it("se le recuerda que sigue valiendo, también al confirmar otra dirección, hasta que vence", async () => {
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, pedido });
      const beto = comunDe("beto");
      mundo.comunes.set(beto, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n } });
      camino.sacar();
      camino.elegir("cuenta");
      await camino.pegar(beto);
      expect(camino.estado).toMatchObject({ en: "confirmar", envio: { a: beto }, pedido });
      pasan(2 * 3_600 + 10);
      await camino.volver();
      await camino.volver();
      await camino.volver();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR });
    });

    it("lo puede anular con otra huella: no mueve nada, y quien tenía el pedido ya no lo puede mandar", async () => {
      servicio.estado = "anda";
      await camino.anularElPedido();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, aviso: "pedido-anulado" });
      const otra = ayudante();
      otra.ayudar();
      await otra.verPedido(texto);
      expect(otra.estado).toEqual({ en: "ayudar", falla: "anulado" });
      // Tampoco poco antes de vencer: la red se acuerda del número tanto como vale el pedido.
      pasan(2 * 3_600 - 60);
      await otra.verPedido(texto);
      expect(otra.estado).toEqual({ en: "ayudar", falla: "anulado" });
      expect([queda(), enNora()]).toEqual([20n * DOLAR, 0n]);
    });

    it("si quien ayuda ya lo tenía abierto cuando se anuló, no le dice que salió", async () => {
      servicio.estado = "anda";
      const otra = ayudante();
      otra.ayudar();
      await otra.verPedido(texto);
      await camino.anularElPedido();
      await otra.mandarElPedido();
      expect(otra.estado).toEqual({ en: "no-salio", porque: "otra", ajeno: true });
      expect(queda()).toBe(20n * DOLAR);
    });

    it("si no lo puede anular ahora, lo dice y lo sigue recordando", async () => {
      await camino.anularElPedido();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, pedido, aviso: "no-se-anulo" });
    });

    it("sin el servicio gratis lo anula pagando con la otra billetera", async () => {
      camino = nuevo({ billetera: billeteraDeMentira({ cuenta: VARIAL }) });
      await hastaConfirmar("cuenta", NORA);
      await camino.confirmar();
      await camino.pedirAyuda();
      void camino.firmarParaOtro();
      await hasta("pedido");
      await camino.volver();
      await camino.anularElPedido();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, aviso: "pedido-anulado" });
    });

    it("si alcanzaron a mandarlo antes, no dice que lo anuló: dice que salió", async () => {
      servicio.estado = "anda";
      const otra = ayudante();
      otra.ayudar();
      await otra.verPedido(texto);
      await otra.mandarElPedido();
      await camino.anularElPedido();
      expect(camino.estado).toMatchObject({ en: "listo", envio: { a: NORA }, comprobante: mundo.movimientos[0]?.hash });
    });

    it("si lo mandaron mientras no miraba, no dice que sigue valiendo: dice que ya sacó todo", async () => {
      servicio.estado = "anda";
      const otra = ayudante();
      otra.ayudar();
      await otra.verPedido(texto);
      await otra.mandarElPedido();
      await camino.mirarDeNuevo();
      expect(camino.estado).toEqual({ en: "vacia", yaSaco: true });
    });

    it("que lo mandaron no lo decide un solo servidor", async () => {
      mundo.servidores = [{ diceQueSalio: true }, {}];
      await camino.mirarDeNuevo();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, pedido });
    });

    it("si se anuló y recién ahora se puede saber, no dice que lo mandaron", async () => {
      servicio.estado = "anda";
      mundo.servidores = [{ sinAvisos: true }, { sinAvisos: true }];
      await camino.anularElPedido();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, pedido, aviso: "no-se-anulo" });
      mundo.servidores = [{}, {}];
      await camino.mirarDeNuevo();
      expect(camino.estado).toEqual({ en: "hay", monto: 20n * DOLAR, aviso: "pedido-anulado" });
    });
  });

  it("si mandaron el pedido del dólar de prueba mientras volvía atrás, lo dice con lo que queda, y no ofrece anularlo", async () => {
    servicio.estado = "caido";
    await camino.entrar();
    camino.sacar();
    camino.elegir("cuenta");
    await camino.pegar(NORA);
    await camino.confirmar();
    await camino.pedirAyuda();
    void camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Pedido;
    await camino.volver();
    expect(camino.estado).toMatchObject({ en: "hay", monto: 20n * DOLAR, pedido: { a: NORA, monto: DOLAR } });
    servicio.estado = "anda";
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(texto);
    await otra.mandarElPedido();
    const huellas = celular.pedidos.length;
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "hay", monto: 19n * DOLAR, aviso: "pedido-mandado" });
    // Se dice una vez, y ya no se recuerda.
    await camino.mirarDeNuevo();
    expect(camino.estado).toEqual({ en: "hay", monto: 19n * DOLAR });
    expect(celular.pedidos).toHaveLength(huellas);
  });

  it("un solo servidor que dice que ya salió no alcanza, ni para quien espera ni para quien ayuda", async () => {
    servicio.estado = "caido";
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    await camino.pedirAyuda();
    void camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Pedido;
    mundo.servidores = [{ diceQueSalio: true }, {}];
    await new Promise((r) => setTimeout(r, 60));
    expect(camino.estado.en).toBe("pedido");
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(texto);
    expect(otra.estado).toMatchObject({ en: "ayudar-ver" });
    // Con el otro sin contestar se le cree recién a la tercera, acá y allá.
    const preguntas = (): number => mundo.pedidos.filter((p) => p === `${LUGAR.dolares.servidores[0]}#getLedgerEntries`).length;
    mundo.servidores = [{ diceQueSalio: true }, { caido: true }];
    let antes = preguntas();
    await hasta("listo");
    expect(preguntas() - antes).toBeGreaterThanOrEqual(3);
    antes = preguntas();
    await otra.verPedido(texto);
    expect(otra.estado).toMatchObject({ en: "ayudar" });
    // Una por el bloque, y tres por el pedido.
    expect(preguntas() - antes).toBe(4);
  });

  it("uno vencido, roto o que no se pudo mirar, se dice", async () => {
    servicio.estado = "caido";
    await hastaConfirmar("cuenta", NORA);
    await camino.confirmar();
    await camino.pedirAyuda();
    void camino.firmarParaOtro();
    const { texto } = (await hasta("pedido")) as Pedido;
    const otra = ayudante();
    otra.ayudar();
    await otra.verPedido(texto.slice(0, 300));
    expect(otra.estado).toEqual({ en: "ayudar", falla: "no-es" });
    mundo.servidores = [{ caido: true }, { caido: true }];
    await otra.verPedido(texto);
    expect(otra.estado).toEqual({ en: "ayudar", falla: "no-se-sabe" });
    mundo.servidores = [{}, {}];
    mundo.bloque += 20_000;
    await otra.verPedido(texto);
    expect(otra.estado).toEqual({ en: "ayudar", falla: "vencido" });
  });
});

describe("tocar apurado", () => {
  it("lo que llega tarde de una pantalla no pisa la que se está viendo", async () => {
    await camino.entrar();
    camino.sacar();
    camino.elegir("cuenta");
    const lenta = camino.pegar(NORA);
    await camino.volver();
    const viendo = camino.estado;
    await lenta;
    expect(camino.estado).toBe(viendo);
  });

  it("dos toques en mandar piden una sola huella y mandan una sola vez", async () => {
    await hastaConfirmar("cuenta", NORA);
    void camino.confirmar();
    void camino.confirmar();
    await hasta("listo");
    expect(celular.pedidos).toHaveLength(2);
    expect(mundo.movimientos).toHaveLength(1);
  });

  it("volver lleva siempre a una pantalla con algo para tocar", async () => {
    await hastaConfirmar("cuenta", NORA);
    await camino.volver();
    expect(camino.estado).toEqual({ en: "pegar", por: "cuenta", texto: NORA, falla: null });
    await camino.volver();
    expect(camino.estado.en).toBe("a-donde");
    await camino.volver();
    expect(camino.estado.en).toBe("hay");
    camino.ayudar();
    await camino.volver();
    expect(camino.estado.en).toBe("hay");
  });
});

it.each([["casa", CASA], ["cuenta", NORA]] as const)("en un celular de antes de 2022, con lo que la página le completa, sale igual (%s)", async (por, a) => {
  mundo.saldos.set(celular.cuenta, 4n * DOLAR);
  // Lo que sumaron Safari 15.4 y Chrome 92 y 93. Se saca mientras corre el camino, y queda solo lo que pone la página.
  const faltan: [object, string][] = [[Array.prototype, "at"], [String.prototype, "at"], [Object.getPrototypeOf(Uint8Array.prototype) as object, "at"], [Object, "hasOwn"]];
  const estaban = faltan.map(([o, n]) => Object.getOwnPropertyDescriptor(o, n) as PropertyDescriptor);
  const pasos: unknown[] = [];
  for (const [o, n] of faltan) Reflect.deleteProperty(o, n);
  try {
    completar();
    pasos.push((await hastaConfirmar(por, a)).en);
    await camino.confirmar();
    if (por === "casa") {
      pasos.push(camino.estado.en);
      void camino.confirmarLaSegunda();
    }
    await hasta("listo");
  } finally {
    faltan.forEach(([o, n], i) => Object.defineProperty(o, n, estaban[i] as PropertyDescriptor));
  }
  expect(pasos).toEqual(por === "casa" ? ["confirmar", "falta-una"] : ["confirmar"]);
  expect(vistos).toContain("hay");
  expect(vistos).not.toContain("no-se-sabe");
  expect(queda()).toBe(0n);
});

it("desde una cuenta dormida sale igual", async () => {
  (mundo.cuentas.get(celular.cuenta) as { dormida?: boolean; reglas: Map<number, xdr.ScVal[]> }).dormida = true;
  mundo.servidores = [{ escondeLoDormido: true }, { escondeLoDormido: true }];
  await hastaConfirmar("cuenta", NORA);
  await camino.confirmar();
  expect(camino.estado.en).toBe("listo");
  expect(enNora()).toBe(20n * DOLAR);
});
