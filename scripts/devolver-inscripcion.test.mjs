import { describe, expect, it, vi } from "vitest";
import * as comision from "../src/campana/comision.ts";
import * as red from "../src/campana/comision-red.ts";
import { cuentaDePrueba } from "../src/campana/cuentas-de-prueba.ts";
import * as pagos from "../src/stellar/pagos.ts";
import { AVISO_DE_USADOS, SALIDA, aDevolver, informe, leerCampana, leerOpciones, textoDelInforme } from "./devolver-inscripcion.mjs";

const aTextoJson = (x) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);

/**
 * La herramienta para devolver una inscripción sin perder: primero el portero quita los sorteos sin usar, después dice cuánto
 * devolver de cada pago. Casi todos los casos van con un pago de antes, que dio 3 sorteos (`varios`). Con la red y el portero de mentira.
 */

const modulos = { comision, red };
const RECIBE = cuentaDePrueba(2);
const COBROS = cuentaDePrueba(1);
const ORGANIZADORA = cuentaDePrueba(5);
const OTRA = cuentaDePrueba(6);
const EVENTO = "mi-campana-ab12-2026-12-05-1800";
const NOTA = comision.notaDeLaComision(EVENTO);
const AHORA = Date.parse("2026-12-01T12:00:00Z");
const O = { archivo: "x.json", mirar: false, json: false, ref: "devolucion-0001", lista: "sellada", varios: true, cuenta: RECIBE, cobros: COBROS, base: "https://pm.tinkazo.app" };

const pago = (monto, de = ORGANIZADORA, ficha = "10", cuando = "2026-11-30T15:00:00Z") => ({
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
  transaction_hash: ficha.padStart(64, "a"),
  transaction: { successful: true, memo_type: "id", memo: NOTA },
});

/** Un pago que salió de la cuenta que cobra hacia quien había pagado, con la misma nota: una devolución ya hecha a mano. */
const devolucion = (monto, a = ORGANIZADORA, ficha = "20", nota = NOTA, cuando = "2026-12-01T10:00:00Z") => ({
  ...pago(monto, RECIBE, ficha, cuando),
  to: a,
  from: RECIBE,
  transaction: { successful: true, memo_type: "id", memo: nota },
});

/** El costo que sale en la misma transacción que un pago, de quien pagó a la cuenta de cobros. */
const costoDe = (p, monto = "0.5000000") => ({ ...p, to: COBROS, amount: monto });

function mundo(registros, portero = { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } }, { redCaida = false, costos = [], sinTransacciones = false } = {}) {
  const llamadas = [];
  const fetch = vi.fn(async (url) => {
    const u = String(url);
    if (redCaida) return new Response("{}", { status: 503 });
    if (u.includes(`/accounts/${RECIBE}/payments`)) return new Response(JSON.stringify({ _embedded: { records: registros } }));
    // Una transacción leída por su hash trae todos sus pagos: el que llegó y su costo.
    const hash = /\/transactions\/([0-9a-f]{64})\/payments/.exec(u)?.[1];
    if (hash && !sinTransacciones) return new Response(JSON.stringify({ _embedded: { records: [...registros, ...costos].filter((r) => r.transaction_hash === hash) } }));
    return new Response("{}", { status: sinTransacciones ? 503 : 404 });
  });
  const pedirPortero = vi.fn(async (ruta, cuerpo) => {
    llamadas.push({ ruta, cuerpo });
    if (portero === "caido") throw new Error("corte");
    return portero;
  });
  return { fetch, pedirPortero, llamadas };
}

const correr = (m, o = O) => informe(o, { evento: EVENTO, organizadora: ORGANIZADORA }, { modulos, fetch: m.fetch, pedirPortero: m.pedirPortero, ahora: AHORA });

describe("cuánto se devuelve", () => {
  it("sin sellar la lista se devuelve entero, diga lo que diga el portero. Sellada, nada si el pago dio un solo evento o ninguno", () => {
    const pagado = 49_900_000n;
    for (const [dados, usados] of [[0, 0], [1, 0], [1, 1], [3, 0], [3, 1], [3, 3]]) expect(aDevolver(pagado, dados, usados, "sin-sellar"), `${dados} ${usados}`).toBe(pagado);
    // Con 0 usados se pudo sellar con otro sorteo de la cuenta, y con 0 dados, con los que se le dieron a mano.
    for (const [dados, usados] of [[0, 0], [1, 0], [1, 1]]) expect(aDevolver(pagado, dados, usados, "sellada"), `${dados} ${usados}`).toBe(0n);
  });

  it("un pago de antes, que dio 3: sin sorteos usados, todo; con 1 de 3, dos tercios al centavo hacia abajo; con todos, nada", () => {
    const tres = 30_000_000n;
    expect(aDevolver(tres, 3, 0, "sellada")).toBe(tres);
    expect(aDevolver(tres, 3, 1, "sellada")).toBe(20_000_000n);
    expect(aDevolver(tres, 3, 3, "sellada")).toBe(0n);
    // 5,40 con 1 de 3 usado: 3,60.
    expect(aDevolver(54_000_000n, 3, 1, "sellada")).toBe(36_000_000n);
    // 5 con 2 de 3 usados: 1,666... baja a 1,66.
    expect(aDevolver(50_000_000n, 3, 2, "sellada")).toBe(16_600_000n);
  });
});

describe("el informe", () => {
  it("primero el portero, con la cuenta, el evento y el ref, y después cada pago con su parte", async () => {
    const m = mundo([pago("3.0000000")], { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 1, quitados: 2 } });
    const i = await correr(m);
    expect(m.llamadas).toEqual([{ ruta: "/v1/admin/campanas/devolver", cuerpo: { cuenta: ORGANIZADORA, evento: EVENTO, ref: "devolucion-0001" } }]);
    expect(i.salida).toBe(SALIDA.listo);
    expect(i.suma).toBe(30_000_000n);
    expect(i.devolver).toBe(20_000_000n);
    expect(textoDelInforme(i)).toContain("A devolver, a la cuenta de cada pago y con la misma nota: 2,00");
  });

  it("con la lista sellada y un solo evento no se toca el portero: marcarlo no se deshace, y no hay nada que devolver", async () => {
    const m = mundo([pago("4.9900000")]);
    const hecha = await correr(m, { ...O, varios: false });
    expect(m.pedirPortero).not.toHaveBeenCalled();
    expect(hecha).toMatchObject({ salida: SALIDA.listo, portero: null, devolver: 0n, falta: 0n });
    expect(textoDelInforme(hecha)).toContain("No se tocó el portero");
    expect(textoDelInforme(hecha)).toContain("Falta devolver: 0,00");
  });

  it("sin sellar se devuelve entero, también si el portero dice usado: fue una prueba", async () => {
    for (const cuerpo of [{ dados: 1, usados: 1, quitados: 0 }, { dados: 1, usados: 0, quitados: 1 }, { dados: 0, usados: 0, quitados: 0 }, { dados: 3, usados: 1, quitados: 2 }]) {
      const m = mundo([pago("4.9900000")], { estado: 200, cuerpo: { ok: true, repetido: false, ...cuerpo } });
      const i = await correr(m, { ...O, lista: "sin-sellar", varios: false });
      expect(m.pedirPortero).toHaveBeenCalledTimes(1);
      expect(i, JSON.stringify(cuerpo)).toMatchObject({ salida: SALIDA.listo, devolver: 49_900_000n, falta: 49_900_000n });
    }
  });

  describe("un pago de 6,99 son 6,49 a la cuenta que cobra y 0,50 de costo, en la misma transacción", () => {
    const partido = (ficha = "10") => pago("6.4900000", ORGANIZADORA, ficha);
    const UNO = { estado: 200, cuerpo: { ok: true, repetido: false, dados: 1, usados: 0, quitados: 1 } };
    const SIN_SELLAR = { ...O, lista: "sin-sellar", varios: false };

    it("sin sellar se devuelven los 6,99", async () => {
      const i = await correr(mundo([partido()], UNO, { costos: [costoDe(partido())] }), SIN_SELLAR);
      expect(i).toMatchObject({ salida: SALIDA.listo, suma: 69_900_000n, devolver: 69_900_000n, falta: 69_900_000n, deMas: 0n });
      expect(textoDelInforme(i)).toContain("6,99 de " + ORGANIZADORA);
      expect(textoDelInforme(i)).toContain("6,49 a la cuenta que cobra y 0,50 de costo, devolver 6,99");
      expect(textoDelInforme(i)).toContain("Falta devolver: 6,99");
      // A la cuenta que cobra le llegaron 6,49: los 0,50 se le pasan antes, y sin la nota.
      expect(textoDelInforme(i)).toContain("pasá 0,50 de la cuenta de cobros a la cuenta que cobra, sin la nota de este evento");
    });

    it("devolver los 6,99 no es de más, devolver 6,49 deja 0,50 por devolver, y devolver 7,99 sí es de más", async () => {
      for (const [monto, falta, deMas] of [["6.9900000", 0n, 0n], ["6.4900000", 5_000_000n, 0n], ["7.9900000", 0n, 10_000_000n]]) {
        const i = await correr(mundo([devolucion(monto), partido()], UNO, { costos: [costoDe(partido())] }), SIN_SELLAR);
        expect(i, monto).toMatchObject({ devolver: 69_900_000n, falta, deMas });
        expect(textoDelInforme(i).includes("se devolvió de más"), monto).toBe(deMas > 0n);
      }
    });

    it("con --mirar también se ven los 6,99", async () => {
      const i = await correr(mundo([partido()], UNO, { costos: [costoDe(partido())] }), { ...O, mirar: true, ref: null, lista: null, varios: false });
      expect(textoDelInforme(i)).toContain("Pagado: 6,99");
    });

    it("lo que no es ese costo no se suma: otra nota, otra cuenta que lo manda, otra que lo recibe u otra moneda", async () => {
      const c = costoDe(partido());
      for (const ajeno of [{ ...c, transaction: { ...c.transaction, memo: "123" } }, { ...c, from: OTRA }, { ...c, to: OTRA }, { ...c, asset_issuer: OTRA }]) {
        expect((await correr(mundo([partido()], UNO, { costos: [ajeno] }), SIN_SELLAR)).devolver).toBe(64_900_000n);
      }
    });

    it("dos pagos en la misma transacción llevan un solo costo", async () => {
      const i = await correr(mundo([partido(), partido()], UNO, { costos: [costoDe(partido())] }), SIN_SELLAR);
      expect(i.suma).toBe(134_800_000n);
    });

    it("si esa transacción no se puede leer, no dice ningún monto ni toca el portero", async () => {
      const m = mundo([partido()], UNO, { sinTransacciones: true });
      const i = await correr(m, SIN_SELLAR);
      expect(i).toMatchObject({ salida: SALIDA.noSePudo, devolver: null, falta: null });
      expect(m.pedirPortero).not.toHaveBeenCalled();
    });

    it("sin la cuenta de cobros no corre: devolvería de menos", () => {
      const con = (env, ...mas) => leerOpciones(["c.json", "--mirar", "--cuenta", RECIBE, ...mas], env);
      expect(con({}).error).toMatch(/--cobros/);
      expect(con({}, "--cobros", RECIBE).error).toMatch(/la misma/);
      expect(con({}, "--cobros", COBROS)).toMatchObject({ cobros: COBROS });
      expect(con({ VITE_RETIRO_CUENTA: COBROS })).toMatchObject({ cobros: COBROS });
    });
  });

  it("si se pidió como de varios y el portero dice que dio uno solo, con la lista sellada no se devuelve nada", async () => {
    const i = await correr(mundo([pago("4.9900000")], { estado: 200, cuerpo: { ok: true, repetido: false, dados: 1, usados: 0, quitados: 1 } }));
    expect(i).toMatchObject({ salida: SALIDA.listo, devolver: 0n });
  });

  it("con --ref hay que decir siempre si la lista se selló, y --varios va solo con la sellada", () => {
    const con = (...mas) => leerOpciones(["c.json", "--ref", "d-1", "--cuenta", RECIBE, "--cobros", COBROS, ...mas]);
    expect(con("--lista", "sin-sellar")).toMatchObject({ lista: "sin-sellar", varios: false });
    expect(con("--lista", "sellada")).toMatchObject({ lista: "sellada", varios: false });
    expect(con("--lista", "sellada", "--varios")).toMatchObject({ lista: "sellada", varios: true });
    expect(con().error).toMatch(/--lista/);
    expect(con("--lista", "no").error).toMatch(/--lista/);
    expect(con("--lista", "sin-sellar", "--varios").error).toMatch(/--varios/);
    expect(leerOpciones(["c.json", "--mirar", "--cuenta", RECIBE, "--cobros", COBROS])).toMatchObject({ mirar: true, lista: null });
  });

  it("dos pagos del mismo evento (el tamaño chico y la diferencia al agrandar): la parte sale de cada uno, a quien lo mandó", async () => {
    const m = mundo([pago("2.0000000", ORGANIZADORA, "11"), pago("2.5000000", OTRA, "10")], { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } });
    const i = await correr(m);
    expect(i.pagos.map((p) => [p.de, p.devolver])).toEqual([
      [ORGANIZADORA, 20_000_000n],
      [OTRA, 25_000_000n],
    ]);
    expect(i.devolver).toBe(45_000_000n);
  });

  it("devuelta dos veces: el portero dice repetido con los mismos números, y el monto es el mismo", async () => {
    const m = mundo([pago("3.0000000")], { estado: 200, cuerpo: { ok: true, repetido: true, dados: 3, usados: 1, quitados: 2 } });
    const i = await correr(m);
    expect(i.devolver).toBe(20_000_000n);
    expect(textoDelInforme(i)).toContain("ya se había devuelto");
  });

  it("con el portero caído no se dice cuánto devolver", async () => {
    const m = mundo([pago("3.0000000")], "caido");
    const i = await correr(m);
    expect(i.salida).toBe(SALIDA.noSePudo);
    expect(i.devolver).toBeUndefined();
    expect(textoDelInforme(i)).not.toContain("A devolver");
  });

  it("mira la red ANTES de llamar al portero: marcarlo no se deshace", async () => {
    const orden = [];
    const m = mundo([pago("3.0000000")]);
    m.fetch.mockImplementationOnce(async () => {
      orden.push("red");
      return new Response(JSON.stringify({ _embedded: { records: [pago("3.0000000")] } }));
    });
    m.pedirPortero.mockImplementationOnce(async () => {
      orden.push("portero");
      return { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } };
    });
    await correr(m);
    expect(orden).toEqual(["red", "portero"]);
  });

  it("sin ningún pago de ese evento no llama al portero: sale con 1 y no marca nada", async () => {
    const otro = { ...pago("3.0000000"), transaction: { successful: true, memo_type: "id", memo: "123" } };
    for (const registros of [[], [otro]]) {
      const m = mundo(registros);
      const i = await correr(m);
      expect(m.pedirPortero).not.toHaveBeenCalled();
      expect(i.salida).toBe(SALIDA.uso);
      expect(i.devolver).toBeNull();
      expect(textoDelInforme(i)).toContain("No se tocó el portero");
    }
  });

  it("con la lectura de la red a medias no llama al portero ni dice ningún monto a devolver", async () => {
    const m = mundo([pago("3.0000000")], undefined, { redCaida: true });
    const i = await correr(m);
    expect(m.pedirPortero).not.toHaveBeenCalled();
    expect(i.completa).toBe(false);
    expect(i.salida).toBe(SALIDA.noSePudo);
    expect(i.devolver).toBeNull();
    expect(i.falta).toBeNull();
    const t = textoDelInforme(i);
    expect(t).toContain("no se pudo mirar toda la red");
    expect(t).toContain("No se tocó el portero");
    expect(t).not.toMatch(/A devolver|devolver \d|Falta devolver/);
    expect(aTextoJson(i)).not.toMatch(/"devolver": "\d/);
  });

  it("con --mirar y la red a medias tampoco dice ningún monto a devolver", async () => {
    const i = await correr(mundo([pago("3.0000000")], undefined, { redCaida: true }), { ...O, mirar: true, ref: null });
    expect(i.salida).toBe(SALIDA.noSePudo);
    expect(textoDelInforme(i)).not.toMatch(/A devolver|Falta devolver/);
  });

  it("con otra cuenta en el portero es 3 y no se devuelve nada", async () => {
    const m = mundo([pago("3.0000000")], { estado: 409, cuerpo: { motivo: "otra-cuenta" } });
    expect((await correr(m)).salida).toBe(SALIDA.rechazada);
  });

  it.each(["dados", "usados", "quitados"])("exige que %s sea un entero, no negativo y seguro", async (campo) => {
    const valores = [1.5, -1, Number.MAX_SAFE_INTEGER + 1, "3", null, undefined, Number.NaN];
    for (const valor of valores) {
      const cuerpo = { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3, [campo]: valor };
      const i = await correr(mundo([pago("3.0000000")], { estado: 200, cuerpo }));
      expect(i.salida, `${campo}: ${String(valor)}`).toBe(SALIDA.noSePudo);
      expect(i.devolver).toBeNull();
      expect(i.pagos.every((p) => p.devolver === null)).toBe(true);
      const texto = textoDelInforme(i);
      expect(texto).toContain(campo);
      expect(texto).toContain("números enteros, no negativos y seguros");
      expect(texto).toContain("El portero ya marcó el evento como devuelto");
      expect(texto).not.toContain("A devolver");
    }
  });

  it("exige que los tres números del portero cierren entre sí", async () => {
    const casos = [
      { dados: 0, usados: 5, quitados: 0 },
      { dados: 3, usados: 4, quitados: 0 },
      { dados: 3, usados: 1, quitados: 3 },
      { dados: 3, usados: 0, quitados: 0 },
    ];
    for (const numeros of casos) {
      const i = await correr(mundo([pago("3.0000000")], { estado: 200, cuerpo: { ok: true, repetido: false, ...numeros } }));
      expect(i.salida, JSON.stringify(numeros)).toBe(SALIDA.noSePudo);
      expect(i.devolver).toBeNull();
      expect(i.pagos.every((p) => p.devolver === null)).toBe(true);
      const texto = textoDelInforme(i);
      expect(texto).toContain("no cierran entre sí");
      expect(texto).toContain(`dados ${numeros.dados}, usados ${numeros.usados}, quitados ${numeros.quitados}`);
      expect(texto).toContain("El portero ya marcó el evento como devuelto");
      expect(texto).not.toContain("A devolver");
    }
  });

  it("lo que ya se devolvió se resta: repetir dice cuánto falta, no el total otra vez", async () => {
    const base = { estado: 200, cuerpo: { ok: true, repetido: true, dados: 3, usados: 0, quitados: 3 } };
    const completa = await correr(mundo([devolucion("3.0000000"), pago("3.0000000")], base));
    expect(completa.devolver).toBe(30_000_000n);
    expect(completa.yaDevuelto).toBe(30_000_000n);
    expect(completa.falta).toBe(0n);
    expect(textoDelInforme(completa)).toContain("Ya devuelto: 3,00. Falta devolver: 0,00");
    expect(textoDelInforme(completa)).toContain("ya devuelto 3,00 a");

    const parcial = await correr(mundo([devolucion("1.0000000"), pago("3.0000000")], base));
    expect(parcial.yaDevuelto).toBe(10_000_000n);
    expect(parcial.falta).toBe(20_000_000n);
    expect(parcial.porCuenta).toEqual([{ de: ORGANIZADORA, devolver: 30_000_000n, yaDevuelto: 10_000_000n, falta: 20_000_000n }]);
  });

  it("lo ya devuelto se resta por cuenta: lo que salió hacia una no cubre a la otra, y de más no deja un número negativo", async () => {
    const base = { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } };
    const registros = [devolucion("9.0000000", ORGANIZADORA, "22"), pago("2.0000000", ORGANIZADORA, "11"), pago("2.5000000", OTRA, "10")];
    const i = await correr(mundo(registros, base));
    expect(i.porCuenta).toEqual([
      { de: ORGANIZADORA, devolver: 20_000_000n, yaDevuelto: 90_000_000n, falta: 0n },
      { de: OTRA, devolver: 25_000_000n, yaDevuelto: 0n, falta: 25_000_000n },
    ]);
    expect(i.falta).toBe(25_000_000n);
  });

  it("un pago que sale con otra nota, o que no sale de la cuenta que cobra, no cuenta como devuelto", async () => {
    const otraNota = devolucion("3.0000000", ORGANIZADORA, "21", "123");
    const deOtra = { ...devolucion("3.0000000", ORGANIZADORA, "22"), from: OTRA };
    const i = await correr(mundo([otraNota, deOtra, pago("3.0000000")]));
    expect(i.devueltos).toEqual([]);
    expect(i.falta).toBe(30_000_000n);
  });

  it("lista aparte las salidas sin la nota hacia quien pagó, sin restarlas", async () => {
    const sinNota = devolucion("1.0000000", ORGANIZADORA, "23");
    sinNota.transaction = { successful: true, memo_type: "none" };
    const otraNota = devolucion("0.5000000", ORGANIZADORA, "24", "123");
    const haciaOtra = devolucion("2.0000000", OTRA, "25");
    haciaOtra.transaction = { successful: true, memo_type: "none" };
    const i = await correr(mundo([sinNota, otraNota, haciaOtra, pago("3.0000000")]));
    expect(i.salidasSinNota.map((d) => [d.a, d.monto])).toEqual([
      [ORGANIZADORA, 10_000_000n],
      [ORGANIZADORA, 5_000_000n],
    ]);
    expect(i.devueltos).toEqual([]);
    expect(i.falta).toBe(30_000_000n);
    const texto = textoDelInforme(i);
    expect(texto).toContain("Salidas sin la nota del evento hacia quien pagó");
    expect(texto).toContain(sinNota.transaction_hash);
    expect(texto).toContain(otraNota.transaction_hash);
    expect(texto).not.toContain(haciaOtra.transaction_hash);
  });

  it("avisa bien a la vista si una cuenta ya recibió de más, aunque el total no supere lo pagado", async () => {
    const registros = [
      devolucion("3.0000000", ORGANIZADORA, "26"),
      pago("2.0000000", ORGANIZADORA, "11"),
      pago("5.0000000", OTRA, "10"),
    ];
    const i = await correr(mundo(registros));
    expect(i.deMas).toBe(10_000_000n);
    expect(i.falta).toBe(50_000_000n);
    expect(textoDelInforme(i)).toContain(`ATENCIÓN: ya se devolvió de más a ${ORGANIZADORA}: 1,00`);
  });

  it("una fracción de centavo devuelta de más no es un exceso: ni aviso ni monto de más", async () => {
    const i = await correr(mundo([devolucion("3.0000001"), pago("3.0000001")]));
    expect(i.devolver).toBe(30_000_000n);
    expect(i.deMas).toBe(0n);
    expect(i.falta).toBe(0n);
    expect(textoDelInforme(i)).not.toContain("ATENCIÓN");
  });

  it("lo que salió con la nota hacia una cuenta que no pagó se avisa y no baja lo que falta", async () => {
    const equivocada = devolucion("1.0000000", OTRA, "27");
    const i = await correr(mundo([equivocada, pago("3.0000000")]));
    expect(i.devueltosAOtraCuenta.map((d) => [d.a, d.monto])).toEqual([[OTRA, 10_000_000n]]);
    expect(i.deMas).toBe(10_000_000n);
    expect(i.yaDevuelto).toBe(0n);
    expect(i.falta).toBe(30_000_000n);
    const texto = textoDelInforme(i);
    expect(texto).toContain(`ATENCIÓN: salieron 1,00 con la nota de este evento hacia ${OTRA}, que no figura entre quienes pagaron`);
    expect(texto).toContain(equivocada.transaction_hash);
    expect(texto).not.toContain(`ya devuelto 1,00 a ${OTRA}`);
    // Con --mirar también se avisa: no depende de los números del portero.
    const mirar = await correr(mundo([equivocada, pago("3.0000000")]), { ...O, mirar: true, ref: null });
    expect(mirar.deMas).toBeNull();
    expect(textoDelInforme(mirar)).toContain("que no figura entre quienes pagaron");
  });

  it("con la lectura a medias o sin pagos a la vista, una devolución no sale como mandada a otra cuenta", async () => {
    // La red se lee de lo más nuevo a lo más viejo: cortada, trae la devolución y todavía no el pago que la originó.
    const devuelta = { hash: "b".repeat(64), monto: 30_000_000n, cuando: 1_764_583_200, a: ORGANIZADORA };
    const aMedias = { comision, red: { listarLosMovimientosDeLaComision: async () => ({ pagos: [], devueltos: [devuelta], salidasSinNota: [], completa: false }) } };
    const pedirPortero = vi.fn();
    const cortada = await informe(O, { evento: EVENTO, organizadora: ORGANIZADORA }, { modulos: aMedias, fetch: vi.fn(), pedirPortero, ahora: AHORA });
    expect(cortada.salida).toBe(SALIDA.noSePudo);
    expect(cortada.devueltosAOtraCuenta).toEqual([]);
    expect(textoDelInforme(cortada)).not.toContain("ATENCIÓN");
    expect(pedirPortero).not.toHaveBeenCalled();
    // Con --mirar y sin ningún pago a la vista tampoco: no se sabe quién pagó.
    const sinPagos = await correr(mundo([devolucion("3.0000000")]), { ...O, mirar: true, ref: null });
    expect(sinPagos.devueltosAOtraCuenta).toEqual([]);
    const texto = textoDelInforme(sinPagos);
    expect(texto).not.toContain("ATENCIÓN");
    expect(texto).toContain(`ya devuelto 3,00 a ${ORGANIZADORA}`);
  });

  it("una transacción que paga a quien pagó y a otra cuenta deja a la vista las dos líneas", async () => {
    const aQuienPago = devolucion("1.0000000", ORGANIZADORA, "28");
    const aOtra = { ...devolucion("0.5000000", OTRA, "29"), transaction_hash: aQuienPago.transaction_hash };
    const i = await correr(mundo([aQuienPago, aOtra, pago("3.0000000")]));
    const texto = textoDelInforme(i);
    expect(texto).toContain(`ya devuelto 1,00 a ${ORGANIZADORA}`);
    expect(texto).toContain(`ATENCIÓN: salieron 0,50 con la nota de este evento hacia ${OTRA}`);
    expect(texto).not.toContain(`ya devuelto 0,50 a ${OTRA}`);
    expect(i.yaDevuelto).toBe(10_000_000n);
    expect(i.deMas).toBe(5_000_000n);
  });

  it("avisa que el portero cuenta solo los usados de este acceso, con --mirar y con --ref", async () => {
    const mirar = await correr(mundo([pago("3.0000000")]), { ...O, mirar: true, ref: null });
    expect(textoDelInforme(mirar)).toContain("mirá que la lista de esta campaña no se haya sellado");
    const ref = await correr(mundo([pago("3.0000000")]));
    expect(textoDelInforme(ref)).toContain("mirá que la lista de esta campaña no se haya sellado");
    expect(ref.aviso).toBe(AVISO_DE_USADOS);
  });

  it("--mirar no llama al portero: lista quién pagó y cuánto", async () => {
    const m = mundo([pago("3.0000000"), pago("1.0000000", OTRA, "9")]);
    const i = await correr(m, { ...O, mirar: true, ref: null });
    expect(m.pedirPortero).not.toHaveBeenCalled();
    expect(i.suma).toBe(40_000_000n);
    expect(i.devolver).toBeNull();
    expect(textoDelInforme(i)).toContain(OTRA);
  });

  it("un pago con otra nota no cuenta", async () => {
    const otro = { ...pago("3.0000000"), transaction: { successful: true, memo_type: "id", memo: "123" } };
    const i = await correr(mundo([otro]), { ...O, mirar: true, ref: null });
    expect(i.pagos).toEqual([]);
    expect(textoDelInforme(i)).toContain("No llegó ningún pago");
  });
});

describe("las opciones y el archivo", () => {
  it("va --mirar o --ref, uno solo, y las cuentas salen del entorno", () => {
    const ENV = { VITE_COMISION_CUENTA: RECIBE, VITE_RETIRO_CUENTA: COBROS };
    expect(leerOpciones(["c.json", "--mirar"], ENV)).toMatchObject({ mirar: true, cuenta: RECIBE, cobros: COBROS });
    expect(leerOpciones(["c.json"], ENV).error).toBeDefined();
    expect(leerOpciones(["c.json", "--mirar", "--ref", "r-1"], ENV).error).toBeDefined();
    expect(leerOpciones(["c.json", "--ref", "r-1"], {}).error).toBeDefined();
    expect(leerOpciones(["c.json", "--ref", "con espacio"], ENV).error).toBeDefined();
  });

  it("lee el firmado y el suelto, y pide evento y organizadora", () => {
    const suelto = { evento: EVENTO, organizadora: ORGANIZADORA, aforo: 150 };
    expect(leerCampana(JSON.stringify(suelto))).toEqual({ evento: EVENTO, organizadora: ORGANIZADORA });
    expect(leerCampana(JSON.stringify({ texto: JSON.stringify(suelto), firma: "x" }))).toEqual({ evento: EVENTO, organizadora: ORGANIZADORA });
    expect(leerCampana(JSON.stringify({ evento: EVENTO }))).toBeNull();
    expect(leerCampana("no es json")).toBeNull();
  });
});
