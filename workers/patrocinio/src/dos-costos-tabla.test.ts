import { Keypair, Networks } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { armarPago } from "./armar-pago";
import { type Env, leerConfig } from "./config";
import { Cupos } from "./cupos";
import { type ReglasDePago, leerPago } from "./pagos-lista";
import { type DependenciasDePagos, PorteroDePagos } from "./pagos-servicio";
import { UsoDePagos } from "./pagos-uso";
import { sqlDePrueba } from "./sqlite-prueba";
import { configDeActivar } from "../../sala/src/activar";
import { cuentaDePrueba } from "../../../src/campana/cuentas-de-prueba";
import { costoQueSeDescuenta, umbralPagado } from "../../../src/campana/comision-cuenta";
import { comisionDelBuild } from "../../../src/stellar/comision-config";
import { aceptaElCosto, costoParaElEnvio, costoQueAtiende } from "../../../src/stellar/costo-vigente";
import { network } from "../../../src/stellar/config";
import { type FormaDelPago, leerPagosDelCupo } from "../../../src/stellar/pago-portero";

/**
 * El cambio de los costos, casilla por casilla: el sitio de antes y el nuevo, contra el portero de antes, el del cambio y el que
 * queda. El portero es el de verdad (lo que dice en `/cupo` y su lector de pagos) y el sitio nuevo elige con su propia función. El
 * sitio de antes ya está abierto en los navegadores y no se puede cambiar: acá está escrito lo que hace, comparar el suyo con el campo
 * de su forma. Los números son un ejemplo.
 */
const COBROS = cuentaDePrueba(1);
const DE_ANTES = 5_000_000n;
const PORTEROS = {
  "de antes": { COSTO_RETIRO: "0.50" },
  "del cambio": { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "0.50" },
  "que queda": { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "" },
} as const;
const SITIO_NUEVO = {
  VITE_RETIRO_COSTO: "0.30",
  VITE_PREMIO_COSTO: "1.20",
  VITE_RETIRO_COSTO_ANTES: "0.50",
  VITE_RETIRO_CUENTA: COBROS,
  VITE_EVENTO_EMPRESA_PRECIO: "6.99",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};
type Portero = keyof typeof PORTEROS;
const persona = Keypair.random();

function porteroDe(cual: Portero, cambios: Partial<Env> = {}) {
  const patrocinadora = Keypair.random().publicKey();
  const variables: Partial<Env> = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_x", PAGOS_PREMIO: "1", RETIROS: "1", CUENTA_COBROS: COBROS, CUENTA_PATROCINADORA: patrocinadora };
  const cfg = leerConfig({ ...variables, ...PORTEROS[cual], ...cambios } as Env);
  const sql = sqlDePrueba();
  const deps = { cfg, uso: new UsoDePagos(sql, () => undefined), cupos: new Cupos(sql), firmante: {}, cuentaPatrocinadora: patrocinadora, modo: () => "portero" };
  const servicio = new PorteroDePagos(deps as unknown as DependenciasDePagos);
  /** Si el portero toma un pago de esa forma con ese costo. */
  const toma = (forma: FormaDelPago, costo: bigint): boolean => {
    const texto = `${costo / 10_000_000n}.${String(costo % 10_000_000n).padStart(7, "0")}`;
    // Las reglas son las que arma el portero de su configuración, no una copia.
    const reglas = (servicio as unknown as { reglas(f: FormaDelPago): ReglasDePago }).reglas(forma);
    return leerPago(armarPago({ firmante: persona, forma, cobros: COBROS, costo: texto }).xdr, { ...reglas, passphrase: Networks.PUBLIC }).ok;
  };
  return { cupo: { red: "mainnet", pagos: JSON.parse(JSON.stringify(servicio.cupoDe(persona.publicKey()))) as unknown }, toma };
}

/** El sitio de antes: tiene un solo costo y no pide la firma si el campo de esa forma no dice ese mismo. */
function sitioDeAntes(cupo: unknown, forma: FormaDelPago): bigint | null {
  const l = leerPagosDelCupo(200, cupo);
  if (l.tipo !== "pagos" || !l.pagos[forma]) return null;
  return (forma === "premio" ? l.pagos.costoPremio : l.pagos.costoRetiro) === DE_ANTES ? DE_ANTES : null;
}

/** El sitio nuevo: elige el costo que muestra, y la billetera vuelve a mirar que ese se acepte antes de pedir la firma. */
async function sitioNuevo(cupo: unknown, forma: FormaDelPago): Promise<bigint | null> {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(cupo), { status: 200 }));
  const costo = await costoQueAtiende(SITIO_NUEVO, forma, persona.publicKey());
  const l = leerPagosDelCupo(200, cupo);
  return l.tipo === "pagos" && l.pagos[forma] && aceptaElCosto(l.pagos, forma, costo) ? costo : null;
}

const redDeSiempre = network.name;
beforeEach(() => {
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://portero.example.org");
  (network as { name: string }).name = "mainnet";
});
afterEach(() => {
  (network as { name: string }).name = redDeSiempre;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mandar un premio y retirar, con cada sitio y cada portero", () => {
  it.each<["de antes" | "nuevo", Portero, FormaDelPago, bigint]>([
    ["de antes", "de antes", "premio", DE_ANTES],
    ["de antes", "de antes", "retiro", DE_ANTES],
    ["de antes", "del cambio", "premio", DE_ANTES],
    ["de antes", "del cambio", "retiro", DE_ANTES],
    ["nuevo", "de antes", "premio", DE_ANTES],
    ["nuevo", "de antes", "retiro", DE_ANTES],
    ["nuevo", "del cambio", "premio", 12_000_000n],
    ["nuevo", "del cambio", "retiro", 3_000_000n],
    ["nuevo", "que queda", "premio", 12_000_000n],
    ["nuevo", "que queda", "retiro", 3_000_000n],
  ])("el sitio %s con el portero %s: %s sale", async (sitio, cual, forma, cuesta) => {
    const portero = porteroDe(cual);
    const costo = sitio === "nuevo" ? await sitioNuevo(portero.cupo, forma) : sitioDeAntes(portero.cupo, forma);
    expect(costo).toBe(cuesta);
    expect(portero.toma(forma, cuesta)).toBe(true);
  });

  /** El premio de una campaña, desde el sitio nuevo: la ventana elige con el saldo, y la billetera vuelve a mirar que se acepte. */
  async function envioDeCampana(cupo: unknown, saldo: bigint, env: Record<string, unknown> = SITIO_NUEVO): Promise<bigint | null> {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(cupo), { status: 200 }));
    // Quedan dos premios de 50.
    const p = { saldo, llega: 500_000_000n, quedan: { total: 1_000_000_000n, cuantos: 2 } };
    const costo = await costoQueAtiende(env, "envio", persona.publicKey(), (l) => costoParaElEnvio(l, p));
    const l = leerPagosDelCupo(200, cupo);
    return l.tipo === "pagos" && l.pagos.retiro && aceptaElCosto(l.pagos, "envio", costo) ? costo : null;
  }
  const CARGO_LO_DE_ANTES = 1_010_000_000n;
  const CARGO_LO_NUEVO = 1_024_000_000n;

  it.each<[string, Portero, bigint, bigint]>([
    ["lo nuevo", "de antes", CARGO_LO_NUEVO, DE_ANTES],
    ["lo nuevo", "del cambio", CARGO_LO_NUEVO, 12_000_000n],
    ["lo nuevo", "que queda", CARGO_LO_NUEVO, 12_000_000n],
    ["lo de antes", "de antes", CARGO_LO_DE_ANTES, DE_ANTES],
    ["lo de antes", "del cambio", CARGO_LO_DE_ANTES, DE_ANTES],
  ])("el premio de una campaña de quien cargó %s, con el portero %s, sale (saldo %s, costo %s)", async (_cargo, cual, saldo, cuesta) => {
    const portero = porteroDe(cual);
    expect(await envioDeCampana(portero.cupo, saldo)).toBe(cuesta);
    expect(portero.toma("retiro", cuesta)).toBe(true);
  });

  it("el premio de una campaña sale igual con el pago de premios de un sorteo apagado", async () => {
    for (const cual of ["del cambio", "que queda"] as const) {
      const portero = porteroDe(cual, { PAGOS_PREMIO: "0" });
      expect(await envioDeCampana(portero.cupo, CARGO_LO_NUEVO), cual).toBe(12_000_000n);
    }
  });

  it("sin un costo propio del premio, el de una campaña cuesta lo de siempre, también si el servicio solo dice el del retiro", async () => {
    const env = { ...SITIO_NUEVO, VITE_RETIRO_COSTO: "0.50", VITE_PREMIO_COSTO: "", VITE_RETIRO_COSTO_ANTES: "" };
    const cupo = { red: "mainnet", pagos: { premio: false, retiro: true, costoRetiro: { monto: 5_000_000 }, enCurso: null } };
    expect(await envioDeCampana(cupo, CARGO_LO_DE_ANTES, env)).toBe(DE_ANTES);
  });

  it("entre los dos costos, vale el de ahora solo si con él alcanza para todo lo que queda, y si no el menor", () => {
    const dos = [12_000_000n, 5_000_000n];
    const p = { llega: 500_000_000n, quedan: { total: 1_000_000_000n, cuantos: 2 } };
    expect(costoParaElEnvio(dos, { ...p, saldo: 1_024_000_000n })).toBe(12_000_000n);
    expect(costoParaElEnvio(dos, { ...p, saldo: 1_023_999_999n })).toBe(5_000_000n);
    // Ni con el de antes alcanza para los dos: el otro puede haber salido ya y figurar todavía en camino.
    expect(costoParaElEnvio(dos, { ...p, saldo: 600_000_000n })).toBe(5_000_000n);
    expect(costoParaElEnvio(dos, { ...p, saldo: 505_000_000n })).toBe(5_000_000n);
    expect(costoParaElEnvio(dos, { ...p, saldo: 0n })).toBe(5_000_000n);
    expect(costoParaElEnvio([12_000_000n], { ...p, saldo: 505_000_000n })).toBe(12_000_000n);
    expect(costoParaElEnvio(dos, { llega: 500_000_000n, saldo: 505_000_000n })).toBe(5_000_000n);
  });

  it("una página de antes con el portero que queda no pide la firma: por eso el costo de antes se saca cuando ya no queda ninguna", () => {
    const portero = porteroDe("que queda");
    for (const forma of ["premio", "retiro"] as const) {
      expect(sitioDeAntes(portero.cupo, forma), forma).toBeNull();
      expect(portero.toma(forma, DE_ANTES), forma).toBe(false);
    }
  });

  it("si el servicio no contesta, vale el de ahora, y sin un costo de antes no se le pregunta nada", async () => {
    const pedir = vi.fn(async () => new Response("", { status: 500 }));
    vi.stubGlobal("fetch", pedir);
    expect(await costoQueAtiende(SITIO_NUEVO, "premio", persona.publicKey())).toBe(12_000_000n);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(await costoQueAtiende({ ...SITIO_NUEVO, VITE_RETIRO_COSTO_ANTES: "" }, "retiro", persona.publicKey())).toBe(3_000_000n);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("(ataque) un servicio que pide un monto que no está en la configuración del sitio no lo consigue", async () => {
    const cupo = { red: "mainnet", pagos: { premio: true, retiro: true, costoRetiro: { monto: 40_000_000 }, costoPremio: { monto: 40_000_000 }, enCurso: null } };
    expect(await sitioNuevo(cupo, "retiro")).toBeNull();
    expect(await sitioNuevo(cupo, "premio")).toBeNull();
  });
});

describe("abrir un evento pagado, con cada sitio y cada sala", () => {
  const COMISION = 20_000_000n;
  const SALAS = PORTEROS;
  const configDe = (cual: Portero) => {
    const c = configDeActivar({ ACTIVAR_AL_PAGAR: "1", EVENTO_EMPRESA_PRECIO: "2", EVENTO_EMPRESA_PERSONAS: "250", COMISION_CUENTA: cuentaDePrueba(2), PORTERO_URL: "https://portero.example.org", ...SALAS[cual] });
    if (c === null) throw new Error("la sala quedó apagada");
    return c;
  };
  /** Lo que la sala mira: que el pago alcance y que en la cuenta esté lo de mandar cada premio. */
  const abre = (cual: Portero, llego: bigint, porEnvio: bigint): boolean => {
    const c = configDe(cual);
    return llego >= umbralPagado(COMISION, costoQueSeDescuenta(COMISION, c.costo, c.antes)) && porEnvio >= c.envio;
  };

  it.each<[string, bigint, bigint, Portero]>([
    ["de antes", DE_ANTES, DE_ANTES, "de antes"],
    ["de antes", DE_ANTES, DE_ANTES, "del cambio"],
    ["nuevo, con el portero nuevo", 3_000_000n, 12_000_000n, "de antes"],
    ["nuevo, con el portero nuevo", 3_000_000n, 12_000_000n, "del cambio"],
    ["nuevo, con el portero nuevo", 3_000_000n, 12_000_000n, "que queda"],
    ["nuevo, con el portero de antes", DE_ANTES, 12_000_000n, "de antes"],
    ["nuevo, con el portero de antes", DE_ANTES, 12_000_000n, "del cambio"],
  ])("lo pagado desde el sitio %s (costo %s) abre: lo que se deja por envío es %s y la sala, la %s", (_sitio, costo, porEnvio, sala) => {
    expect(abre(sala, COMISION - costo, porEnvio)).toBe(true);
  });

  it("el panel nuevo da por pagado lo mismo que la sala del cambio: nadie paga dos veces", () => {
    const c = comisionDelBuild(SITIO_NUEVO);
    const sala = configDe("del cambio");
    expect(costoQueSeDescuenta(COMISION, c?.costo ?? 0n, c?.costoAntes)).toBe(costoQueSeDescuenta(COMISION, sala.costo, sala.antes));
    expect(c?.costoPremio).toBeGreaterThanOrEqual(sala.envio);
  });

  it("lo pagado con el costo de antes deja de alcanzar recién al sacarlo de la sala: por eso ahí se saca 30 días después", () => {
    expect(abre("que queda", COMISION - DE_ANTES, 12_000_000n)).toBe(false);
  });

  it("(ataque) el costo de antes nunca baja lo que tiene que llegar de 1 dólar", () => {
    expect(costoQueSeDescuenta(20_000_000n, 3_000_000n, 40_000_000n)).toBe(3_000_000n);
    expect(costoQueSeDescuenta(15_000_000n, 3_000_000n, 5_000_000n)).toBe(5_000_000n);
    expect(costoQueSeDescuenta(14_999_999n, 3_000_000n, 5_000_000n)).toBe(3_000_000n);
    for (const antes of [null, undefined, 1_000_000n]) expect(costoQueSeDescuenta(20_000_000n, 3_000_000n, antes)).toBe(3_000_000n);
  });
});
