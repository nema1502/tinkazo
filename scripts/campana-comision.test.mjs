import { describe, expect, it, vi } from "vitest";
import * as comision from "../src/campana/comision.ts";
import * as red from "../src/campana/comision-red.ts";
import { cuentaDePrueba } from "../src/campana/cuentas-de-prueba.ts";
import * as dolares from "../src/campana/personas-dolares.ts";
import * as antes from "../src/campana/precio-de-antes.ts";
import * as evento from "../src/stellar/evento-config.ts";
import * as portero from "../src/stellar/pago-portero.ts";
import * as pagos from "../src/stellar/pagos.ts";
import * as retiro from "../src/stellar/retiro-config.ts";
import {
  SALIDA,
  codigoDeSalida,
  compararConElSitio,
  informeDeComision,
  leerArchivo,
  leerOpciones,
  textoDelInforme,
} from "./campana-comision.mjs";

/**
 * El guion de quien activa campañas, con la red de mentira: lo que calcula es lo que calcula el sitio (comparten los archivos de
 * \`src\`), los códigos de salida no se confunden y cada comprobación dice lo suyo. Sin red y sin leer archivos de entorno.
 */

const modulos = { comision, dolares, red, evento, antes, retiro, pagos, portero };
const RECIBE = cuentaDePrueba(2);
const COBROS = cuentaDePrueba(1);
const ORGANIZADORA = cuentaDePrueba(5);
const OTRA = cuentaDePrueba(6);
const ABRE = Date.parse("2026-11-21T14:00:00Z");
const DE_120 = { evento: "evento-uno", premios: ["1200000000"], abreMs: ABRE, organizadora: ORGANIZADORA };
const NOTA = comision.notaDeLaComision("evento-uno");
const OPCIONES = { precio: "2.40", personas: "250", costo: "0.50", cuenta: RECIBE, cobros: COBROS, portero: "https://portero.ejemplo", sitio: null };

const pago = (monto, cuando = "2026-11-21T15:00:00Z", de = ORGANIZADORA, ficha = "10") => ({
  type: "payment",
  transaction_successful: true,
  to: RECIBE,
  from: de,
  asset_type: "credit_alphanum4",
  asset_code: pagos.USDC_MAINNET.code,
  asset_issuer: pagos.USDC_MAINNET.issuer,
  amount: monto,
  created_at: cuando,
  paging_token: ficha,
  transaction_hash: "a".repeat(64),
  transaction: { successful: true, memo_type: "id", memo: NOTA },
});

const cuentaConSaldo = (saldo, extra = {}) => ({
  balances: [
    { asset_type: "native", balance: "5.0000000" },
    { asset_type: "credit_alphanum4", asset_code: pagos.USDC_MAINNET.code, asset_issuer: pagos.USDC_MAINNET.issuer, balance: saldo, is_authorized: true, ...extra },
  ],
});

/** La red de mentira: lo que Horizon y el servicio contestan, y lo que se les pidió. */
function mundo(cambios = {}) {
  const m = {
    pagos: [],
    recibe: cuentaConSaldo("0.0000000"),
    organizadora: cuentaConSaldo("130.0000000"),
    cupo: { red: "mainnet", pagos: { premio: true, retiro: true, costoRetiro: { monto: 5_000_000 }, enCurso: null } },
    caida: false,
    pedidos: [],
    ...cambios,
  };
  m.fetch = vi.fn(async (url) => {
    const u = String(url);
    m.pedidos.push(u);
    if (m.caida) throw new Error("corte");
    const json = (x, estado = 200) => new Response(JSON.stringify(x), { status: estado });
    if (u.includes("/v1/patrocinio/cupo")) return json(m.cupo);
    if (u.includes(`/accounts/${RECIBE}/payments`)) return json({ _embedded: { records: m.pagos } });
    if (u.endsWith(`/accounts/${RECIBE}`)) return m.recibe === null ? json({}, 404) : json(m.recibe);
    if (u.endsWith(`/accounts/${ORGANIZADORA}`)) return json(m.organizadora);
    return json({}, 404);
  });
  return m;
}

const informe = (m, datos = DE_120, opciones = OPCIONES, extra = {}) => informeDeComision(datos, opciones, { fetch: m.fetch, modulos, ...extra });

describe("las opciones", () => {
  it("lo que no viene por opción sale del entorno", () => {
    const o = leerOpciones(["campana.json", "--precio", "8"], {
      VITE_EVENTO_EMPRESA_PRECIO: "7",
      VITE_EVENTO_EMPRESA_PERSONAS: "250",
      VITE_COMISION_CUENTA: RECIBE,
      VITE_RETIRO_COSTO: "0.50",
      VITE_RETIRO_CUENTA: COBROS,
    });
    expect(o).toMatchObject({ archivo: "campana.json", precio: "8", personas: "250", cuenta: RECIBE, costo: "0.50", cobros: COBROS, sinRed: false });
  });

  it("sin archivo, con una opción que no existe o sin valor, es un error de uso sin escribir valores", () => {
    expect(leerOpciones([], {}).error).toContain("falta el archivo");
    expect(leerOpciones(["a.json", "--nada"], {}).error).toContain("--nada");
    expect(leerOpciones(["a.json", "--precio"], {}).error).toContain("--precio");
    expect(leerOpciones(["a.json", "b.json"], {}).error).toContain("un solo archivo");
  });

  it("--sin-red y --json son banderas", () => {
    expect(leerOpciones(["a.json", "--sin-red", "--json"], {})).toMatchObject({ sinRed: true, json: true });
  });
});

describe("el archivo", () => {
  it("el firmado y la campaña suelta dan lo mismo", () => {
    const suelto = leerArchivo(JSON.stringify(DE_120));
    const firmado = leerArchivo(JSON.stringify({ texto: JSON.stringify(DE_120), firma: "F" }));
    expect(firmado).toEqual(suelto);
  });

  it("algo que no es un JSON da null", () => {
    expect(leerArchivo("esto no es un archivo")).toBeNull();
    expect(leerArchivo(JSON.stringify({ texto: "no", firma: "F" }))).toBeNull();
  });
});

describe("el cálculo", () => {
  it("sin red dice los mismos números que el panel y la misma nota", async () => {
    const m = mundo();
    const i = await informe(m, DE_120, OPCIONES, { sinRed: true });
    expect(i.premios).toBe(1_200_000_000n);
    expect(i.comision).toBe(24_000_000n);
    expect(i.aCargar).toBe(1_224_000_000n);
    expect(i.nota).toBe(comision.notaDeLaComision("evento-uno"));
    expect(i.llegaALaCuenta).toBe(19_000_000n);
    expect(i.costoALosCobros).toBe(5_000_000n);
    expect(i.personas).toBe(250);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("tres eventos: el guion da la nota del panel, la de un cálculo hecho aparte, distintas y fuera de las órdenes", async () => {
    // Los números esperados salen de otra implementación del mismo cálculo (sha256 del evento, ocho bytes, entre 2^40 y 10^15).
    const esperadas = { "evento-dos": "660590431597163", "evento-tres": "808092575541719", "prueba-cuatro": "118947189815483" };
    const m = mundo();
    const vistas = [];
    for (const [evento, nota] of Object.entries(esperadas)) {
      const i = await informe(m, { ...DE_120, evento }, OPCIONES, { sinRed: true });
      expect(i.nota, evento).toBe(nota);
      expect(i.nota, evento).toBe(comision.notaDeLaComision(evento));
      expect(BigInt(i.nota) >= 1n << 40n, evento).toBe(true);
      expect(i.enlace, evento).toContain(`memo=${nota}`);
      vistas.push(i.nota);
    }
    expect(new Set(vistas).size).toBe(3);
  });

  it("el archivo firmado y el suelto dan la misma nota", async () => {
    const m = mundo();
    const a = await informe(m, leerArchivo(JSON.stringify(DE_120)), OPCIONES, { sinRed: true });
    const b = await informe(m, leerArchivo(JSON.stringify({ texto: JSON.stringify(DE_120), firma: "F" })), OPCIONES, { sinRed: true });
    expect(a.nota).toBe(b.nota);
  });

  it("un premio de 1 paga lo mismo que uno grande", async () => {
    const i = await informe(mundo(), { ...DE_120, premios: ["10000000"] }, OPCIONES, { sinRed: true });
    expect(i.comision).toBe(24_000_000n);
    expect(i.aCargar).toBe(34_000_000n);
  });

  it("un archivo que no es una campaña lanza", async () => {
    await expect(informe(mundo(), { evento: "MAL" })).rejects.toThrow("forma de una campaña");
  });

  it("una configuración mala lanza sin escribir su valor", async () => {
    const malo = { ...OPCIONES, precio: "1.49" };
    await expect(informe(mundo(), DE_120, malo)).rejects.toThrow("camino del retiro");
    await expect(informe(mundo(), DE_120, { ...OPCIONES, personas: "5000" })).rejects.toThrow("cuántas personas");
    await expect(informe(mundo(), DE_120, { ...OPCIONES, cuenta: COBROS })).rejects.toThrow("de cobros");
    try {
      await informe(mundo(), DE_120, { ...OPCIONES, personas: "5000" });
    } catch (e) {
      expect(String(e.message)).not.toContain("5000");
    }
  });
});

describe("lo que dice la red", () => {
  it("un pago que llega al umbral es pagada y sale con 0", async () => {
    const m = mundo({ pagos: [pago("1.9000000")] });
    const i = await informe(m);
    expect(i.estado).toBe("pagada");
    expect(codigoDeSalida(i)).toBe(SALIDA.pagada);
  });

  it("sin pagos es sin pagar y sale con 3", async () => {
    const i = await informe(mundo());
    expect(i.estado).toBe("sin-pagar");
    expect(codigoDeSalida(i)).toBe(SALIDA.sinPagar);
  });

  it("con la red caída no se pudo mirar y sale con 2", async () => {
    const i = await informe(mundo({ caida: true }));
    expect(i.estado).toBe("sin-mirar");
    expect(codigoDeSalida(i)).toBe(SALIDA.noSePudo);
  });

  it("--sin-red sale con 4 y nunca con 0", async () => {
    const i = await informe(mundo(), DE_120, OPCIONES, { sinRed: true });
    expect(codigoDeSalida(i)).toBe(SALIDA.soloCalculo);
    expect(SALIDA.soloCalculo).not.toBe(SALIDA.pagada);
  });

  it("lista cada pago que cuenta con su hash, su monto, su fecha y de quién", async () => {
    const m = mundo({ pagos: [pago("1.9000000", "2026-11-21T15:00:00Z", OTRA)] });
    const i = await informe(m);
    expect(i.pagos).toEqual([{ hash: "a".repeat(64), monto: 19_000_000n, cuando: Date.parse("2026-11-21T15:00:00Z") / 1000, de: OTRA }]);
    const texto = textoDelInforme(i);
    expect(texto).toContain("a".repeat(64));
    expect(texto).toContain(OTRA);
    expect(texto).toContain("2026-11-21T15:00:00Z");
  });

  it("dice cuánto se pagó de más, para devolverlo", async () => {
    const m = mundo({ pagos: [pago("1.9000000", undefined, ORGANIZADORA, "2"), pago("2.4000000", undefined, ORGANIZADORA, "1")] });
    const i = await informe(m);
    expect(i.suma).toBe(43_000_000n);
    expect(i.excedente).toBe(24_000_000n);
    expect(textoDelInforme(i)).toContain("Se pagó de más: 2,40");
  });

  it("avisa si el evento ya tenía pagos de antes de abrirse esta campaña", async () => {
    const m = mundo({ pagos: [pago("1.9000000", "2026-11-19T15:00:00Z")] });
    const i = await informe(m);
    expect(i.deAntes).toHaveLength(1);
    expect(textoDelInforme(i)).toContain("AVISO");
  });

  it("lo que se pagó con el precio de antes sale como pagada, y el mismo monto más tarde no", async () => {
    const SIETE = { ...OPCIONES, precio: "7" };
    const cuando = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");
    expect((await informe(mundo({ pagos: [pago("1.9000000", cuando(antes.HASTA_MS))] }), DE_120, SIETE)).estado).toBe("pagada");
    expect((await informe(mundo({ pagos: [pago("1.9000000", cuando(antes.HASTA_MS + 1000))] }), DE_120, SIETE)).estado).toBe("sin-pagar");
  });

  it("con el cobro pagado no lo vuelve a pedir, y con el precio de antes cuenta los envíos con el costo de entonces", async () => {
    const TRES = { ...DE_120, identidad: "persona", premios: ["400000000", "400000000", "400000000"] };
    const AHORA = { ...OPCIONES, precio: "7", premio: "2", antes: "0.50" };
    const cuando = new Date(antes.HASTA_MS).toISOString().replace(".000Z", "Z");
    const con = (llego, saldo) => informe(mundo({ pagos: llego === null ? [] : [pago(llego, cuando)], organizadora: cuentaConSaldo(saldo) }), TRES, AHORA);
    // Con el de antes: 120 de premios y tres envíos de 0,50.
    const deAntes = await con("1.9000000", "121.5000000");
    expect(deAntes).toMatchObject({ estado: "pagada", conElDeAntes: true, envios: 15_000_000n, aCargar: 1_215_000_000n });
    expect(deAntes.comprobaciones.organizadora).toMatchObject({ estado: "alcanza" });
    expect(textoDelInforme(deAntes)).toContain("pagado con el precio de antes");
    expect(textoDelInforme(deAntes)).toContain("tiene que quedar en su cuenta: 121,50");
    // Con el de ahora: los envíos cuestan 2, y los 7 tampoco se piden otra vez.
    const deAhora = await con("6.5000000", "126.0000000");
    expect(deAhora).toMatchObject({ estado: "pagada", conElDeAntes: false, envios: 60_000_000n, aCargar: 1_260_000_000n });
    expect(deAhora.comprobaciones.organizadora).toMatchObject({ estado: "alcanza" });
    // Sin pagar, todo como siempre.
    const sinPagar = await con(null, "126.0000000");
    expect(sinPagar).toMatchObject({ estado: "sin-pagar", aCargar: 1_330_000_000n });
    expect(sinPagar.comprobaciones.organizadora).toMatchObject({ estado: "falta" });
  });

  it("un pago con otra nota no cuenta", async () => {
    const otro = pago("1.9000000");
    otro.transaction.memo = "710126854477770";
    const i = await informe(mundo({ pagos: [otro] }));
    expect(i.estado).toBe("sin-pagar");
  });
});

describe("mientras cambia el costo del retiro", () => {
  /** El costo bajó de 0,50 a 0,30: con el de antes llegan 1,90 y con el nuevo 2,10. */
  const BAJO = { ...OPCIONES, costo: "0.30", antes: "0.50" };
  const cupo = (pagos) => ({ red: "mainnet", pagos: { premio: true, retiro: true, enCurso: null, ...pagos } });

  it("un evento pagado con el costo de antes está pagado, y sin decir cuál era no", async () => {
    const i = await informe(mundo({ pagos: [pago("1.9000000")] }), DE_120, BAJO);
    expect(i.estado).toBe("pagada");
    expect(codigoDeSalida(i)).toBe(SALIDA.pagada);
    expect(i.excedente).toBe(0n);
    expect((await informe(mundo({ pagos: [pago("1.9000000")] }), DE_120, { ...OPCIONES, costo: "0.30" })).estado).toBe("sin-pagar");
  });

  it("dice lo que llega con el costo de ahora, y un pago que no alcanza ni con el de antes sigue sin pagar", async () => {
    const i = await informe(mundo({ pagos: [pago("1.8999999")] }), DE_120, BAJO);
    expect(i.estado).toBe("sin-pagar");
    expect(i.llegaALaCuenta).toBe(21_000_000n);
    expect(i.costoALosCobros).toBe(3_000_000n);
  });

  it("si el costo subió, lo que llegó con el más bajo no se devuelve, y lo de más sí", async () => {
    const SUBIO = { ...OPCIONES, costo: "0.50", antes: "0.30" };
    const justo = await informe(mundo({ pagos: [pago("2.1000000")] }), DE_120, SUBIO);
    expect(justo.estado).toBe("pagada");
    expect(justo.excedente).toBe(0n);
    expect(textoDelInforme(justo)).not.toContain("Se pagó de más");
    expect((await informe(mundo({ pagos: [pago("2.2000000")] }), DE_120, SUBIO)).excedente).toBe(1_000_000n);
  });

  it("el servicio atiende con el costo de ahora o con el de antes, igual que el panel", async () => {
    const estado = async (pagos, opciones = BAJO) => (await informe(mundo({ cupo: cupo(pagos) }), DE_120, opciones)).comprobaciones.servicio.estado;
    const antes = { monto: 5_000_000 };
    expect(await estado({ costoRetiro: antes })).toBe("atiende");
    expect(await estado({ costoRetiro: { monto: 3_000_000 } })).toBe("atiende");
    expect(await estado({ costoRetiro: antes, costoPremio: antes, costos: { premio: [antes], retiro: [{ monto: 3_000_000 }, antes] } })).toBe("atiende");
    expect(await estado({ costoRetiro: { monto: 4_000_000 } })).toBe("no-atiende");
    expect(await estado({ costoRetiro: null })).toBe("no-atiende");
    expect(await estado({ costoRetiro: null }, OPCIONES)).toBe("no-atiende");
  });

  it("sale del entorno o de --antes, y mal escrito lanza", async () => {
    expect(leerOpciones(["a.json"], { VITE_RETIRO_COSTO_ANTES: "0.50" }).antes).toBe("0.50");
    expect(leerOpciones(["a.json", "--antes", "0.40"], { VITE_RETIRO_COSTO_ANTES: "0.50" }).antes).toBe("0.40");
    for (const antes of ["0,50", "x"]) await expect(informe(mundo(), DE_120, { ...BAJO, antes })).rejects.toThrow("costo de antes");
    // Un 0 es como en el sitio: el cambio terminó y vale un solo costo.
    expect((await informe(mundo({ pagos: [pago("1.9000000")] }), DE_120, { ...BAJO, antes: "0" })).estado).toBe("sin-pagar");
  });

  it("el sitio publica el de antes, y si no es el mismo se dice", async () => {
    const sitio = (extra) => vi.fn(async () => new Response(JSON.stringify({ precio: "24000000", personas: "250", cuenta: RECIBE, costo: "3000000", ...extra })));
    expect(await compararConElSitio(BAJO, "https://sitio.ejemplo", modulos, sitio({ costoAntes: "5000000" }))).toEqual([]);
    expect(await compararConElSitio(BAJO, "https://sitio.ejemplo", modulos, sitio({}))).toHaveLength(1);
    expect(await compararConElSitio({ ...BAJO, antes: "" }, "https://sitio.ejemplo", modulos, sitio({ costoAntes: "5000000" }))).toHaveLength(1);
  });
});

describe("lo que cuesta mandar los premios", () => {
  /** Una campaña de personas con dólares: 120 en tres premios de 40, que se mandan desde Tinkazo. */
  const DE_PERSONAS = { ...DE_120, identidad: "persona", premios: ["400000000", "400000000", "400000000"] };
  const DOS = { ...OPCIONES, costo: "0.30", premio: "1.20" };

  it("se suma a lo que carga la empresa, un envío por premio, con el costo de mandar y no el de retirar", async () => {
    const i = await informe(mundo(), DE_PERSONAS, DOS, { sinRed: true });
    expect(i.envios).toBe(36_000_000n);
    expect(i.aCargar).toBe(comision.totalConEnvios([400_000_000n, 400_000_000n, 400_000_000n], 24_000_000n, 12_000_000n));
    expect(textoDelInforme(i)).toContain("Mandar los premios desde Tinkazo: 3,60");
    expect(textoDelInforme(i)).toContain("La empresa carga en total: 126,00");
    // Sin un costo propio, mandar cuesta lo mismo que retirar.
    expect((await informe(mundo(), DE_PERSONAS, OPCIONES, { sinRed: true })).envios).toBe(15_000_000n);
  });

  it("una cuenta con los premios y el cobro pero sin los envíos no alcanza, y dice cuánto le falta", async () => {
    const con = async (saldo, opciones = DOS) => (await informe(mundo({ organizadora: cuentaConSaldo(saldo) }), DE_PERSONAS, opciones)).comprobaciones.organizadora;
    expect(await con("122.4000000")).toMatchObject({ estado: "falta", falta: 36_000_000n });
    expect(await con("126.0000000")).toMatchObject({ estado: "alcanza" });
    // Mientras dura un cambio alcanza con lo que pidió la página de antes, como en la sala.
    expect(await con("123.9000000", { ...DOS, antes: "0.50" })).toMatchObject({ estado: "alcanza" });
    expect(await con("123.8000000", { ...DOS, antes: "0.50" })).toMatchObject({ estado: "falta", falta: 1_000_000n });
  });

  it("una campaña de cuentas o con el premio en mano no manda ninguno: todo como siempre", async () => {
    for (const datos of [DE_120, { ...DE_PERSONAS, premio_en_mano: { es: "Una torta", en: "A cake" }, premios: ["0", "0", "0"] }]) {
      const i = await informe(mundo(), datos, DOS, { sinRed: true });
      expect(i.envios).toBe(0n);
      expect(i.aCargar).toBe(datos === DE_120 ? 1_224_000_000n : 24_000_000n);
      expect(textoDelInforme(i)).not.toContain("Mandar los premios");
    }
  });

  it("sale del entorno o de --premio, se compara con el del sitio, y mal escrito lanza sin decir su valor", async () => {
    expect(leerOpciones(["a.json"], { VITE_PREMIO_COSTO: "1.20" }).premio).toBe("1.20");
    expect(leerOpciones(["a.json", "--premio", "1.30"], { VITE_PREMIO_COSTO: "1.20" }).premio).toBe("1.30");
    for (const premio of ["1,20", "0"]) await expect(informe(mundo(), DE_PERSONAS, { ...DOS, premio })).rejects.toThrow("mandar un premio está mal escrito");
    const sitio = (extra) => vi.fn(async () => new Response(JSON.stringify({ precio: "24000000", personas: "250", cuenta: RECIBE, costo: "3000000", ...extra })));
    expect(await compararConElSitio(DOS, "https://sitio.ejemplo", modulos, sitio({ costoPremio: "12000000" }))).toEqual([]);
    expect(await compararConElSitio(DOS, "https://sitio.ejemplo", modulos, sitio({}))).toHaveLength(1);
    expect(await compararConElSitio({ ...DOS, premio: "" }, "https://sitio.ejemplo", modulos, sitio({ costoPremio: "12000000" }))).toHaveLength(1);
  });
});

describe("lo que rompe el día", () => {
  it("la cuenta que recibe sin la línea del dólar digital se dice", async () => {
    const m = mundo({ recibe: { balances: [{ asset_type: "native", balance: "5.0000000" }] } });
    expect((await informe(m)).comprobaciones.cuentaQueRecibe.estado).toBe("sin-linea");
  });

  it("la cuenta que recibe que no existe se dice, y la que está lista también", async () => {
    expect((await informe(mundo({ recibe: null }))).comprobaciones.cuentaQueRecibe.estado).toBe("no-existe");
    expect((await informe(mundo())).comprobaciones.cuentaQueRecibe.estado).toBe("lista");
  });

  it("una línea sin autorizar se dice", async () => {
    const m = mundo({ recibe: cuentaConSaldo("0.0000000", { is_authorized: false }) });
    expect((await informe(m)).comprobaciones.cuentaQueRecibe.estado).toBe("sin-autorizar");
  });

  it("el servicio que atiende retiros con ese costo, y el que no", async () => {
    expect((await informe(mundo())).comprobaciones.servicio.estado).toBe("atiende");
    const apagado = mundo({ cupo: { red: "mainnet", pagos: { premio: true, retiro: false, costoRetiro: { monto: 5_000_000 }, enCurso: null } } });
    expect((await informe(apagado)).comprobaciones.servicio.estado).toBe("no-atiende");
    const otro = mundo({ cupo: { red: "mainnet", pagos: { premio: true, retiro: true, costoRetiro: { monto: 7_000_000 }, enCurso: null } } });
    expect((await informe(otro)).comprobaciones.servicio.estado).toBe("no-atiende");
  });

  it("sin la dirección del servicio no se comprueba y lo dice", async () => {
    const i = await informe(mundo(), DE_120, { ...OPCIONES, portero: "" });
    expect(i.comprobaciones.servicio.estado).toBe("sin-direccion");
  });

  it("la cuenta de quien organiza con los premios más el cobro alcanza, y sin ellos dice cuánto falta", async () => {
    expect((await informe(mundo())).comprobaciones.organizadora.estado).toBe("alcanza");
    const corta = await informe(mundo({ organizadora: cuentaConSaldo("100.0000000") }));
    expect(corta.comprobaciones.organizadora).toMatchObject({ estado: "falta", falta: 224_000_000n });
    expect(textoDelInforme(corta)).toContain("le faltan 22,40");
  });

  it("un archivo sin la cuenta de quien organiza no la comprueba", async () => {
    const { organizadora: _sin, ...sinCuenta } = DE_120;
    const i = await informe(mundo(), sinCuenta);
    expect(i.comprobaciones.organizadora.estado).toBe("sin-cuenta-organizadora");
  });
});

describe("el plan B", () => {
  it("deja el enlace de pago con la cuenta, el monto y la nota como número", async () => {
    const i = await informe(mundo(), DE_120, OPCIONES, { sinRed: true });
    expect(i.enlace).toContain("web+stellar:pay?");
    expect(i.enlace).toContain(`destination=${RECIBE}`);
    expect(i.enlace).toContain("amount=2.40");
    expect(i.enlace).toContain(`memo=${NOTA}`);
    expect(i.enlace).toContain("memo_type=MEMO_ID");
    expect(textoDelInforme(i, "CODIGO")).toContain("CODIGO");
  });

  it("el enlace del guion es el mismo que arma el panel", async () => {
    const i = await informe(mundo(), DE_120, OPCIONES, { sinRed: true });
    expect(i.enlace).toBe(comision.enlaceDePago(RECIBE, 24_000_000n, NOTA, pagos.USDC_MAINNET));
  });
});

describe("compararlo con el sitio", () => {
  const publicado = { precio: "24000000", personas: "250", cuenta: RECIBE, costo: "5000000" };
  const sitioCon = (cuerpo, estado = 200) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado }));

  it("lo que publica el sitio y lo que se le pasó coinciden: sin diferencias", async () => {
    expect(await compararConElSitio(OPCIONES, "https://sitio.ejemplo", modulos, sitioCon(publicado))).toEqual([]);
  });

  it("si difiere, dice qué campo y no su valor", async () => {
    const d = await compararConElSitio({ ...OPCIONES, precio: "8" }, "https://sitio.ejemplo", modulos, sitioCon(publicado));
    expect(d).toHaveLength(1);
    expect(d[0]).toContain("precio");
    expect(d[0]).not.toContain("24");
  });

  it("si el sitio no publica comision.json, lo dice", async () => {
    expect(await compararConElSitio(OPCIONES, "https://sitio.ejemplo", modulos, sitioCon({}, 404))).toHaveLength(1);
  });
});
