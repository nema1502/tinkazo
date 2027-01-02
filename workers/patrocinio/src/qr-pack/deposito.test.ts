import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { aHex } from "../../../../src/cuenta-para-pagar/abi";
import { cuentaDe } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { COBROS } from "./redes-cobro";
import { leerSobre } from "../../../puente/src/lector";
import { type Cobro, llamadasDe } from "./firma-cobro";
import { JUNTAS_O_NADA } from "./fondo";
import { exportarPacksConQr } from "./libro";
import { juntas } from "./varias";
import { CUENTA_COBRO, ENV_DEPOSITO, FONDO, MIN, type Montaje, SEG, cuerpoDe, montarPacks, personaDe, sesionDe } from "./montaje-prueba";

/**
 * Pagar un pack mandando dólares digitales: nadie manda y no recibe, nadie recibe sin mandar, y siempre se sabe de quién es cada depósito. Los
 * precios y la tolerancia son inventados: 4,49 el de diez, 1,90 el de cuatro y 30 centavos.
 */

const DIEZ = 4_490_000;
const CUATRO = 1_900_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
type Red = "base" | "polygon";
const de = (m: Montaje, red: Red) => (red === "base" ? m.base : m.red);
const caja = (m: Montaje, red: Red = "base") => Number(de(m, red).saldo(CAJA));
const fondo = (m: Montaje, red: Red = "base") => Number(de(m, red).saldo(FONDO));
const suya = (m: Montaje, red: Red = "base", quien = "ana") => Number(de(m, red).saldo(m.suDeposito(quien)));
const mandadas = (m: Montaje, red: Red = "base") => de(m, red).cadena.filter((t) => t.de === CUENTA_COBRO.toLowerCase());

/** Con las dos redes andando y algo en nuestra cuenta para completar. */
function montar(env: Parameters<typeof montarPacks>[0] = {}, o: Parameters<typeof montarPacks>[1] & { sinFondo?: boolean } = {}): Montaje {
  const m = montarPacks({ ...ENV_DEPOSITO, ...env }, o);
  if (!o.sinFondo) for (const r of [m.base, m.red]) r.entrar(FONDO, 5_000_000);
  m.persona("ana");
  return m;
}
const pedir = async (m: Montaje, producto = "eventos10", red: Red = "base", quien = "ana") => cuerpoDe(await m.preparar(quien, producto, { con: "deposito", red }));
/** Pone su huella y ya ve a dónde mandar. */
const abrir = async (m: Montaje, producto = "eventos10", red: Red = "base", quien = "ana") => {
  const p = await pedir(m, producto, red, quien);
  return cuerpoDe(await m.firmar(quien, m.huella(quien, p as unknown as PorFirmar)));
};
const otraRed = async (m: Montaje, red: Red, quien = "ana") => {
  const v = cuerpoDe(await m.ver(quien));
  return m.firmar(quien, m.huella(quien, { ...(v.firma as unknown as PorFirmar), red }));
};
const confirmar = async (m: Montaje, quien = "ana") => m.firmar(quien, m.huella(quien, cuerpoDe(await m.ver(quien)) as unknown as PorFirmar));
const estado = async (m: Montaje, quien = "ana") => cuerpoDe(await m.ver(quien));

describe("firma, cierra la página y manda", () => {
  it.each(["base", "polygon"] as const)("justo, por %s: el pack llega solo, su cuenta queda en cero y la caja con ese monto", async (red) => {
    const m = montar();
    const v = await abrir(m, "eventos10", red);
    expect(v).toMatchObject({ estado: "deposito", red, enRed: red, usdc: "4.49", llego: "0", redes: ["base", "polygon"], precio: { forma: "dolares", monto: "4.49" } });
    expect(String(v.cuenta).toLowerCase()).toBe(m.suDeposito("ana"));
    await m.pasan(10 * MIN);
    de(m, red).entrar(v.cuenta, DIEZ);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), suya(m, red), caja(m, red), fondo(m, red)]).toEqual([10, 0, DIEZ, 5_000_000]);
    expect(await estado(m)).toMatchObject({ estado: "listo", eventos: 10, queda: "0", pusimos: "0" });
    expect(mandadas(m, red)).toHaveLength(1);
  });

  it("de más: un pack, y lo demás queda suyo y se ve", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ + 2_510_000);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), suya(m), caja(m)]).toEqual([10, 2_510_000, DIEZ]);
    expect(await estado(m)).toMatchObject({ estado: "listo", queda: "2.51" });
    expect(cuerpoDe(await m.cuenta("ana"))).toMatchObject({ hay: true, usd: "2.51", alcanza: ["eventos4"], lugares: [{ cual: 1, red: "base", usd: "2.51", alcanza: ["eventos4"] }] });
  });

  it("apenas se cobra, lo que salió ya no figura como suyo, aunque la red no conteste", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    for (let i = 0; i < 30 && m.tiene("ana") === 0; i++) await m.pasan(5 * SEG);
    for (const r of [m.base, m.red]) r.romper(9, "mudo");
    expect(await estado(m)).toMatchObject({ estado: "listo", queda: "0" });
    expect(cuerpoDe(await m.cuenta("ana"))).toMatchObject({ hay: false, lugares: [] });
  });

  it("dos veces: un pack, y lo otro queda suyo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m), caja(m)]).toEqual([10, DIEZ, DIEZ]);
  });

  it("a los siete días llega solo, y a los nueve queda en su cuenta y lo puede usar", async () => {
    const m = montar();
    m.persona("beto");
    const [a, b] = [await abrir(m), await abrir(m, "eventos10", "base", "beto")];
    await m.pasan(7 * DIA);
    m.base.entrar(a.cuenta, DIEZ);
    await m.pasan(2 * DIA);
    expect(m.tiene("ana")).toBe(10);
    m.base.entrar(b.cuenta, DIEZ);
    await m.pasan(3 * HORA);
    expect([m.tiene("beto"), cuerpoDe(await m.ver("beto")).estado]).toEqual([0, "ninguna"]);
    expect(cuerpoDe(await m.cuenta("beto"))).toMatchObject({ hay: true, usd: "4.49" });
    const p = await pedir(m, "eventos10", "polygon", "beto");
    expect(p).toMatchObject({ estado: "firmar", conSaldo: true, red: "base", monto: DIEZ, tiene: DIEZ });
    await m.firmar("beto", m.huella("beto", p as unknown as PorFirmar));
    await m.pasan(MIN);
    expect(m.tiene("beto")).toBe(10);
  });
});

describe("la app descontó su comisión", () => {
  it("unos centavos menos: lo ponemos nosotros en la misma transacción y el pack llega solo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), suya(m), caja(m), fondo(m)]).toEqual([10, 0, DIEZ, 4_800_000]);
    expect(m.compra(v.orden)?.perdonado).toBe(200_000);
    expect(await estado(m)).toMatchObject({ estado: "listo", pusimos: "0.2" });
    // La primera vez se abre el fondo, y después sale esa.
    expect(mandadas(m)).toHaveLength(2);
    // La que lleva dinero nuestro la hace el fondo, todo o nada.
    const cruda = String(m.sql.exec("SELECT cruda FROM qr_envios WHERE puso > 0").toArray()[0]?.cruda);
    const { a, datos } = leerSobre(cruda);
    expect([a, aHex(datos.slice(0, 4))]).toEqual([FONDO.toLowerCase(), `0x${JUNTAS_O_NADA}`]);
    const palabra = (i: number) => Number(BigInt(`0x${[...datos.slice(4 + i, 36 + i)].map((b) => b.toString(16).padStart(2, "0")).join("")}`));
    const cuantas = palabra(32);
    expect([cuantas, ...Array.from({ length: cuantas }, (_, i) => palabra(64 + palabra(64 + 32 * i) + 32))]).toEqual([3, 0, 0, 0]);
  });

  it("y si después manda lo que faltaba, eso es suyo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(2 * MIN);
    m.base.entrar(v.cuenta, 200_000);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m), caja(m)]).toEqual([10, 200_000, DIEZ]);
  });

  it("si el pago de la persona falla en esa transacción, no sale nada nuestro", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    // Su plata se va justo cuando la transacción ya está firmada.
    let vaciada = false;
    const pide = m.base.fetch.bind(m.base);
    Object.assign(m.base, {
      fetch: async (u: string, i?: RequestInit) => {
        if (!vaciada && String(i?.body).includes("eth_sendRawTransaction")) {
          vaciada = true;
          m.base.vaciar(v.cuenta);
        }
        return pide(u, i);
      },
    });
    await m.pasan(10 * MIN);
    expect(vaciada).toBe(true);
    expect([m.tiene("ana"), caja(m), fondo(m)]).toEqual([0, 0, 5_000_000]);
    expect(await estado(m)).toMatchObject({ estado: "deposito", llego: "0" });
  });

  it("sin fondo: falta un toque. Si antes llega el resto, sale solo y no se le pide nada", async () => {
    const m = montar({}, { sinFondo: true });
    m.persona("beto");
    for (const q of ["ana", "beto"]) m.base.entrar((await abrir(m, "eventos10", "base", q)).cuenta, DIEZ - 200_000);
    await m.pasan(MIN);
    expect(await estado(m)).toMatchObject({ estado: "toque", porQue: "comision", descuento: 200_000, monto: DIEZ - 200_000, red: "base" });
    await confirmar(m);
    m.base.entrar(m.suDeposito("beto"), 200_000);
    await m.pasan(10 * MIN);
    expect([m.tiene("ana"), m.tiene("beto"), caja(m)]).toEqual([10, 10, 2 * DIEZ - 200_000]);
    expect([m.compra(cuerpoDe(await m.ver("ana")).orden)?.perdonado, m.compra(cuerpoDe(await m.ver("beto")).orden)?.perdonado]).toEqual([200_000, 0]);
  });

  it("sin fondo, y se repone: sale solo con la primera firma", async () => {
    const m = montar({}, { sinFondo: true });
    m.base.entrar((await abrir(m)).cuenta, DIEZ - 200_000);
    await m.pasan(MIN);
    expect((await estado(m)).estado).toBe("toque");
    m.base.entrar(FONDO, 5_000_000);
    await m.pasan(10 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });

  it("más que eso, o la mitad: dice cuánto falta y dónde. Con el resto, sale solo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 310_000);
    await m.pasan(2 * MIN);
    expect(await estado(m)).toMatchObject({ estado: "deposito", llego: "4.18", falta: "0.31", enRed: "base", alcanza: "eventos4" });
    m.base.entrar(v.cuenta, 310_000);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });

  it("con lo que llegó puede llevarse el pack para el que alcanza, y nada más", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, 2_200_000);
    await m.pasan(MIN);
    const p = await pedir(m, "eventos4");
    expect(p).toMatchObject({ estado: "firmar", conSaldo: true, monto: CUATRO });
    await m.firmar("ana", m.huella("ana", p as unknown as PorFirmar));
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), suya(m), caja(m)]).toEqual([4, 300_000, CUATRO]);
    // La de diez quedó dejada: lo que sobra no la paga.
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m)]).toEqual([4, DIEZ + 300_000]);
  });

  it("ningún camino da un pack por menos de lo que ponemos nosotros, aunque el QR acepte menos", async () => {
    const m = montar({ PACKS_QR_PRECIOS: "eventos10:50:3.00" });
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 300_001);
    await m.pasan(MIN);
    expect([m.tiene("ana"), (await estado(m)).estado]).toEqual([0, "deposito"]);
    expect(cuerpoDe(await m.cuenta("ana")).alcanza).not.toContain("eventos10");
    expect(await pedir(m)).toMatchObject({ estado: "deposito" });
    m.base.entrar(v.cuenta, 1);
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });
});

describe("las dos redes", () => {
  it("firmó para una y mandó por la otra: también sirve, con un toque", async () => {
    const m = montar();
    const v = await abrir(m);
    m.red.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect(await estado(m)).toMatchObject({ estado: "toque", porQue: "red", red: "polygon", monto: DIEZ });
    await confirmar(m);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m, "polygon"), caja(m, "base")]).toEqual([10, DIEZ, 0]);
  });

  it("tocar la otra y no poner la huella deja marcada la de antes, con su firma", async () => {
    const m = montar();
    const v = await abrir(m);
    const mala = { ...m.huella("ana", { ...(v.firma as unknown as PorFirmar), red: "base" }), red: "polygon" };
    expect((await m.firmar("ana", mala)).estado).toBe(422);
    expect(await estado(m)).toMatchObject({ estado: "deposito", red: "base" });
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("con el cobro en vuelo no se acepta otra firma: su pago está en camino", async () => {
    const m = montar();
    const v = await abrir(m);
    const firma = m.huella("ana", { ...(v.firma as unknown as PorFirmar), red: "polygon" });
    m.base.entrar(v.cuenta, DIEZ);
    m.base.noEntran = 50;
    await m.pasan(10 * SEG);
    expect(cuerpoDe(await m.firmar("ana", firma))).toMatchObject({ estado: "visto" });
    expect(m.compra(v.orden)?.red).toBe("base");
    expect(await pedir(m, "eventos4")).toMatchObject({ estado: "visto", orden: v.orden });
  });

  it("la mitad por cada una: ninguna alcanza, y se le dice cuánto falta en la que más tiene", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, 2_000_000);
    m.red.entrar(v.cuenta, 2_490_000);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), await estado(m)]).toMatchObject([0, { estado: "deposito", llego: "2.49", falta: "2", enRed: "polygon" }]);
    expect([suya(m, "base"), suya(m, "polygon")]).toEqual([2_000_000, 2_490_000]);
  });

  it("eligió otra, pagó, y después llega lo mismo por la primera: un pack, y eso queda suyo", async () => {
    const m = montar();
    const v = await abrir(m);
    expect(cuerpoDe(await otraRed(m, "polygon"))).toMatchObject({ estado: "deposito", red: "polygon" });
    m.red.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m, "base"), caja(m, "base"), caja(m, "polygon")]).toEqual([10, DIEZ, 0, DIEZ]);
  });

  it("si alguien manda la firma vieja, queda anotado como cobro de más, sale un correo y se dice cuánto devolver", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    m.base.noEntran = 50;
    await m.pasan(10 * SEG);
    const cruda = m.base.espera[0]?.cruda as string;
    // Esa no entró nunca, y la compra volvió a esperar. Elige la otra red, y paga por ahí.
    m.sql.exec("UPDATE qr_envios SET estado = 'no-entro'");
    m.sql.exec("UPDATE qr_compras SET estado = 'esperando', visto = NULL, llego = NULL, cobro = NULL");
    m.base.espera.length = 0;
    m.base.vaciar(v.cuenta);
    await otraRed(m, "polygon");
    m.red.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m, "polygon")]).toEqual([10, DIEZ]);
    m.base.entrar(v.cuenta, DIEZ);
    await m.base.mandaOtro(cruda);
    await m.pasan(3 * HORA);
    expect(m.tiene("ana")).toBe(10);
    expect(cuerpoDe(await m.lista()).cobrosDeMas).toMatchObject([{ orden: v.orden, red: "base", devolver: "4.49", moneda: "USDC" }]);
    expect(m.correos).toContainEqual({ que: "cobro-de-mas", cuantos: 1 });
  });

  it("el mismo turno en las dos a la vez son dos transacciones, cada una en la suya", async () => {
    const m = montar();
    m.persona("beto");
    m.base.entrar((await abrir(m, "eventos10", "base")).cuenta, DIEZ);
    m.red.entrar((await abrir(m, "eventos10", "polygon", "beto")).cuenta, DIEZ);
    await m.pasan(MIN);
    expect([m.tiene("ana"), m.tiene("beto")]).toEqual([10, 10]);
    expect([mandadas(m, "base").map((t) => t.turno), mandadas(m, "polygon").map((t) => t.turno)]).toEqual([[7], [7]]);
  });
});

describe("una sola compra espera por persona", () => {
  it("pide el de diez, no manda, y pide el de cuatro: la primera queda dejada y lo que llega vale para la segunda", async () => {
    const m = montar();
    const a = await abrir(m);
    const b = await abrir(m, "eventos4");
    expect([b.cuenta, m.compra(a.orden)?.dejada, m.compra(a.orden)?.firma]).toEqual([a.cuenta, true, null]);
    m.base.entrar(b.cuenta, CUATRO);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([4, CUATRO]);
  });

  it("volver a pedir el mismo muestra la misma dirección sin otra huella", async () => {
    const m = montar();
    const a = await abrir(m);
    expect(await pedir(m)).toMatchObject({ estado: "deposito", orden: a.orden, cuenta: a.cuenta });
  });

  it("tiene un QR sin pagar y elige depositar. Si paga el QR igual, recibe su pack, y el depósito sigue esperando", async () => {
    const m = montar();
    await m.comprar("ana", "eventos4");
    const qr = m.proveedor.ultima();
    const v = await abrir(m);
    expect(v.cuenta.toLowerCase()).not.toBe(m.suCuenta("ana"));
    m.pagar(qr);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.compra(v.orden)?.estado]).toEqual([4, "esperando"]);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(5 * MIN);
    expect(m.tiene("ana")).toBe(14);
  });
});

describe("lo que no se puede cobrar", () => {
  it.each([
    ["Base", "USDT", 6],
    ["Base", "USDbC", 6],
    ["Polygon", "USDT", 6],
    ["Polygon", "USDC.e", 6],
  ] as const)("por %s llega %s: se le dice, y no da ni cobra nada", async (red, que, decimales) => {
    const m = montar();
    const v = await abrir(m);
    const clave = red === "Base" ? "base" : "polygon";
    de(m, clave).entrarOtra(COBROS[clave].otras.find((x) => x.que === que)?.contrato as string, v.cuenta, 449n * 10n ** BigInt(decimales - 2));
    await m.pasan(3 * MIN);
    expect(await estado(m)).toMatchObject({ estado: "ajena", que, enRed: red, deposito: { cuenta: v.cuenta } });
    expect(cuerpoDe(await m.lista()).ajenas).toMatchObject([{ orden: v.orden, red, que, monto: "4.49" }]);
    expect([m.tiene("ana"), mandadas(m, "base").length, mandadas(m, "polygon").length]).toEqual([0, 0, 0]);
  });

  it.each([
    ["BNB Smart Chain", 18],
    ["Ethereum", 6],
    ["Arbitrum", 6],
    ["Optimism", 6],
    ["Avalanche", 6],
  ] as const)("el mismo dólar por %s: se dice por dónde llegó, con el monto bien leído", async (red, decimales) => {
    const m = montar();
    const v = await abrir(m);
    const { OTRAS_REDES } = await import("./ajenas");
    m.otrasRedes.get(red)?.entrarOtra(OTRAS_REDES.find((x) => x.nombre === red)?.monedas[0]?.contrato as string, v.cuenta, 449n * 10n ** BigInt(decimales - 2));
    await m.pasan(3 * MIN);
    expect(await estado(m)).toMatchObject({ estado: "ajena", que: "USDC", enRed: red });
    expect(cuerpoDe(await m.lista()).ajenas).toMatchObject([{ red, que: "USDC", monto: "4.49" }]);
    expect(m.correos).toContainEqual({ que: "ajenas", cuantas: 1 });
    expect(cuerpoDe(await m.admin("ajena-resuelta", { orden: v.orden }))).toMatchObject({ ok: true, repetido: false });
    expect((await estado(m)).estado).toBe("deposito");
  });

  it("si vuelve a mirar, se busca en el momento, aunque haya pasado más de una hora", async () => {
    const m = montar();
    const v = await abrir(m);
    await m.pasan(5 * HORA);
    m.base.entrarOtra(COBROS.base.otras[0]?.contrato as string, v.cuenta, 4_490_000n);
    await m.pasan(HORA);
    expect((await estado(m)).estado).toBe("deposito");
    expect(cuerpoDe(await m.ver("ana", v.orden, true)).estado).toBe("ajena");
  });

  it("si además manda el bueno, el pack llega igual", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrarOtra(COBROS.base.otras[0]?.contrato as string, v.cuenta, 4_490_000n);
    await m.pasan(3 * MIN);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), (await estado(m)).estado]).toEqual([10, "listo"]);
  });

  it("una moneda que dice ser USDC no es nada: se compara el contrato", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrarOtra(`0x${"6".repeat(40)}`, v.cuenta, 4_490_000n);
    await m.pasan(10 * MIN);
    expect([m.tiene("ana"), (await estado(m)).estado, cuerpoDe(await m.lista()).ajenas]).toEqual([0, "deposito", []]);
  });
});

describe("la red no se porta bien", () => {
  it("un servidor dice que llegó y los otros no: no pasa nada", async () => {
    const m = montar();
    const v = await abrir(m);
    const uno = m.base.red.rpc[0] as string;
    // Ese solo suma un millón de dólares en cada saldo que le preguntan.
    m.base.servidores.set(uno, { cambia: (metodo, _p, r) => (metodo === "eth_call" ? String(r).replace(/0{64}$/, `${"0".repeat(56)}00448300`) : r) });
    await m.pasan(10 * MIN);
    expect([m.tiene("ana"), (await estado(m)).estado, mandadas(m).length]).toEqual([0, "deposito", 0]);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("Base deshace el bloque después de entregar: se cobra de nuevo con la misma firma, y sigue siendo un pack", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
    m.base.seDeshace(mandadas(m)[0]?.hash as string);
    expect(caja(m)).toBe(0);
    await m.pasan(2 * HORA);
    expect([m.tiene("ana"), caja(m), suya(m)]).toEqual([10, DIEZ, 0]);
    expect((await estado(m)).estado).toBe("listo");
  });

  it("y si era una que completamos, se repite la misma sin poner dos veces", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 100_000);
    await m.pasan(MIN);
    m.base.seDeshace(mandadas(m).at(-1)?.hash as string);
    await m.pasan(3 * HORA);
    expect([m.tiene("ana"), caja(m), fondo(m), suya(m)]).toEqual([10, DIEZ, 4_900_000, 0]);
  });

  it("si se deshizo y su plata ya no está, nadie le saca el pack: lo mira una persona", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    m.base.seDeshace(mandadas(m)[0]?.hash as string);
    m.base.vaciar(v.cuenta);
    await m.pasan(3 * HORA);
    expect([m.tiene("ana"), (await estado(m)).estado]).toEqual([10, "listo"]);
    expect(cuerpoDe(await m.lista()).compras).toMatchObject([{ orden: v.orden, motivo: "cobro-perdido", forma: "dolares", red: "base" }]);
  });

  it("la comisión de Base se dispara: no sale ningún cobro, su pago figura llegado, y sale solo cuando baja", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.gas = 10n ** 9n;
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(HORA);
    expect([m.tiene("ana"), mandadas(m).length, (await estado(m)).estado]).toEqual([0, 0, "visto"]);
    m.base.gas = 5_000_000n;
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("uno caro espera al bloque seguro, sin mirar de qué familia es", async () => {
    const m = montar();
    const v = await abrir(m, "eventos60");
    m.base.entrar(v.cuenta, 26_000_000);
    await m.pasan(40 * SEG);
    expect([caja(m), m.tiene("ana")]).toEqual([26_000_000, 0]);
    await m.pasan(3 * MIN);
    expect(m.tiene("ana")).toBe(60);
  });
});

describe("cada forma con lo suyo", () => {
  it("con el proveedor caído, sin créditos y la semana llena, el depósito anda igual", async () => {
    const m = montar({ PACKS_QR_SEMANA: "1" });
    for (const q of ["enlazar", "precio", "crear", "leer", "cancelar"] as const) m.proveedor.falla[q] = "corte";
    m.mundo.creditos = 0;
    const o = await m.esta.venta.oferta(sesionDe("ana"), "1.1.1.1");
    expect([o.qr.abierto, o.dolares]).toEqual([false, true]);
    m.base.entrar((await abrir(m)).cuenta, DIEZ);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
    expect(m.proveedor.pedidos).toEqual([]);
  });

  it("el QR sin configurar y sus precios vacíos: se venden todos, en dólares, y al proveedor no se le pregunta nada", async () => {
    const m = montar({ PACKS_QR: "0", PACKS_QR_PRECIOS: "", PACKS_QR_LLAVE: "", PACKS_QR_AVISO_SECRETO: "", PACKS_QR_PILOTO: "", PACKS_QR_NOMBRE: "" });
    const o = await m.esta.venta.oferta(null, "1.1.1.1");
    expect([o.qr, o.dolares]).toEqual([{ abierto: false, motivo: "apagado" }, true]);
    m.mundo.creditos = null;
    for (const [id, monto, eventos] of [["eventos4", CUATRO, 4], ["eventos10", DIEZ, 14], ["eventos25", 8_200_000, 39]] as const) {
      const v = await abrir(m, id);
      m.base.entrar(v.cuenta, monto);
      await m.pasan(2 * MIN);
      expect(m.tiene("ana")).toBe(eventos);
    }
    expect([m.proveedor.pedidos, m.correos]).toEqual([[], []]);
  });

  it("el depósito cerrado y el QR abierto, y quien ya esperaba recibe lo suyo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.cupos.fijarAjuste("packs_deposito_cerrado", "1", m.hora());
    const o = await m.esta.venta.oferta(sesionDe("ana"), "1.1.1.1");
    expect([o.qr.abierto, o.dolares]).toEqual([true, false]);
    m.persona("beto");
    expect(await pedir(m, "eventos10", "base", "beto")).toMatchObject({ motivo: "apagado" });
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("apagado del todo no se ofrece, y lo que alguien ya empezó se termina", async () => {
    const m = montar();
    const v = await abrir(m);
    m.reiniciar({ PACKS_DEPOSITO: "0" });
    expect((await m.esta.venta.oferta(null, "1.1.1.1")).dolares).toBe(false);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("solo para el piloto: afuera no se ofrece ni se prepara", async () => {
    const m = montar({ PACKS_DEPOSITO_PILOTO: personaDe("ana") });
    m.persona("beto");
    const ve = async (t: string | null) => (await m.esta.venta.oferta(t, "1.1.1.1")).dolares;
    expect([await ve(null), await ve(sesionDe("ana")), await ve(sesionDe("beto"))]).toEqual([false, true, false]);
    expect(await pedir(m, "eventos10", "base", "beto")).toMatchObject({ motivo: "fuera-del-piloto" });
  });
});

describe("lo que la cuida", () => {
  it("sin ninguna huella nadie ve una dirección", async () => {
    const m = montar();
    m.sql.exec("DELETE FROM cuentas_llave");
    const r = await pedir(m);
    expect([r.motivo, JSON.stringify(r)]).toEqual(["sin-huella", expect.not.stringContaining("0x")]);
  });

  it("es otra cuenta que la que se enlaza con el QR, la misma en las dos redes", async () => {
    const m = montar();
    await m.comprar("ana", "eventos4");
    const v = await abrir(m);
    const pub = (v.firma as unknown as PorFirmar).duenos.map((d) => d.pub);
    expect([m.suCuenta("ana"), v.cuenta.toLowerCase()]).toEqual([cuentaDe(pub, 0), cuentaDe(pub, 1)]);
    expect([...m.proveedor.enlazadas.values()]).not.toContain(v.cuenta.toLowerCase());
  });

  it("el número que tocó es el que se cobra", async () => {
    const m = montar();
    expect((await m.preparar("ana", "eventos10", { con: "deposito", visto: { forma: "dolares", monto: "3.99" } })).cuerpo).toEqual({ motivo: "precio" });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM qr_compras").toArray()[0]?.n).toBe(0);
    expect((await m.preparar("ana", "eventos10", { con: "deposito", visto: { forma: "dolares", monto: "4.49" } })).cuerpo.estado).toBe("firmar");
    // 8.2 por un millón no da justo en coma flotante.
    expect((await m.preparar("ana", "eventos25", { con: "deposito", visto: { forma: "dolares", monto: "8.2" } })).cuerpo.estado).toBe("firmar");
  });

  it("la caja de Base llena cierra esa red y avisa. Lo que esperaba se cobra igual, y vaciarla la abre", async () => {
    const m = montar({ PACKS_DEPOSITO_CAJA_TOPE: "4" });
    m.persona("beto");
    const b = await abrir(m, "eventos4", "base", "beto");
    m.base.entrar((await abrir(m)).cuenta, DIEZ);
    await m.pasan(5 * MIN);
    expect(m.tiene("ana")).toBe(10);
    expect(await pedir(m, "eventos10")).toMatchObject({ estado: "firmar", red: "polygon", redes: ["polygon"] });
    m.base.entrar(b.cuenta, CUATRO);
    await m.pasan(10 * MIN);
    expect([m.tiene("beto"), m.correos.filter((x) => x.que === "caja-llena")]).toEqual([4, [{ que: "caja-llena", red: "Base" }]]);
    m.base.vaciar(CAJA);
    expect(cuerpoDe(await m.admin("vaciada", { red: "base", monto: "99", ref: "v-1" })).motivo).toBe("de-mas");
    expect(cuerpoDe(await m.admin("vaciada", { red: "base", monto: "6.39", ref: "v-1" }))).toMatchObject({ ok: true, repetido: false, queda: "0" });
    expect(cuerpoDe(await m.admin("vaciada", { red: "base", monto: "6.39", ref: "v-1" }))).toMatchObject({ repetido: true });
    await m.pasan(5 * MIN);
    expect((await pedir(m, "eventos25", "base")).redes).toEqual(["base", "polygon"]);
    expect(m.correos.some((x) => x.que === "caja-falta")).toBe(false);
  });

  it("si en la caja de Base falta algo y nadie lo anotó, sale un correo", async () => {
    const m = montar();
    m.base.entrar((await abrir(m)).cuenta, DIEZ);
    await m.pasan(5 * MIN);
    m.base.vaciar(CAJA);
    await m.pasan(3 * HORA);
    expect(m.correos).toContainEqual({ que: "caja-falta", red: "Base", falta: "4.49" });
  });

  it("recibió y sacó mucho en la semana sin comprar nada: no ve la dirección por unos días, y lo que tiene lo saca igual", async () => {
    const m = montar();
    const AFUERA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const v = await abrir(m, "eventos60");
    m.base.entrar(v.cuenta, 20_000_000);
    await m.pasan(MIN);
    await abrir(m, "eventos10");
    m.sql.exec("UPDATE qr_compras SET dejada = 1, estado = 'vencida', firma = NULL");
    m.base.entrar(v.cuenta, 81_000_000);
    const s = cuerpoDe(await m.sacar("ana", AFUERA));
    expect(s).toMatchObject({ estado: "firmar", que: "salida", red: "base", cual: 1, monto: 101_000_000 });
    await m.sacarFirmar("ana", { ...m.huella("ana", s as unknown as PorFirmar), id: s.orden });
    await m.pasan(5 * MIN);
    expect(Number(m.base.saldo(AFUERA))).toBe(101_000_000);
    expect(await pedir(m)).toMatchObject({ motivo: "de-paso" });
    await m.pasan(7 * DIA);
    expect((await pedir(m)).estado).toBe("firmar");
  });

  it("lo que le queda se manda de una red por vez, cada una con su huella", async () => {
    const m = montar();
    const AFUERA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const v = await abrir(m);
    m.base.entrar(v.cuenta, 1_000_000);
    m.red.entrar(v.cuenta, 2_000_000);
    await m.pasan(MIN);
    expect(cuerpoDe(await m.cuenta("ana"))).toMatchObject({ usd: "3", lugares: [{ red: "base", usd: "1" }, { red: "polygon", usd: "2" }] });
    for (const red of ["polygon", "base"]) {
      const s = cuerpoDe(await m.sacar("ana", AFUERA, { cual: 1, red }));
      expect(s.red).toBe(red);
      await m.sacarFirmar("ana", { ...m.huella("ana", s as unknown as PorFirmar), id: s.orden });
      await m.pasan(2 * MIN);
    }
    expect([Number(m.base.saldo(AFUERA)), Number(m.red.saldo(AFUERA)), cuerpoDe(await m.cuenta("ana")).hay]).toEqual([1_000_000, 2_000_000, false]);
    expect((await m.sacar("ana", v.cuenta)).cuerpo).toEqual({ motivo: "destino" });
  });

  it("llegó una parte y cerró la página: un solo correo, a su correo comprobado, sin la dirección", async () => {
    const m = montar();
    const p = cuerpoDe(await m.preparar("ana", "eventos10", { con: "deposito", correo: "ana@example.org" }));
    const v = cuerpoDe(await m.firmar("ana", m.huella("ana", p as unknown as PorFirmar)));
    m.base.entrar(v.cuenta, 2_000_000);
    await m.pasan(3 * HORA);
    expect(m.cartas).toHaveLength(1);
    expect(m.cartas[0]).toMatchObject({ a: "ana@example.org", c: { asunto: expect.stringContaining("Llegaron US$ 2,00. Faltan US$ 2,49.") } });
    expect(JSON.stringify(m.cartas)).not.toContain(v.cuenta.slice(2, 12));
  });

  it("el registro nunca une a una persona con su cuenta", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 100_000);
    await m.pasan(HORA);
    const todo = JSON.stringify(m.anotado).toLowerCase();
    expect(m.anotado.length).toBeGreaterThan(3);
    for (const x of [v.cuenta.toLowerCase(), personaDe("ana"), v.orden.toLowerCase()]) expect(todo).not.toContain(x);
  });

  it("se corta en el medio y vuelve: un cobro y un pack", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 100_000);
    for (let i = 0; i < 12; i++) {
      await m.pasan(3 * SEG);
      m.reiniciar();
    }
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), caja(m), fondo(m), mandadas(m).length]).toEqual([10, DIEZ, 4_900_000, 2]);
  });
});

it("quitar un pack pagado con un depósito dice cuánto devolver, en dólares", async () => {
  const m = montar();
  const v = await abrir(m);
  m.base.entrar(v.cuenta, DIEZ);
  await m.pasan(MIN);
  expect(m.esta.venta.dolaresDe(v.orden)).toBe("4.49");
  expect(m.esta.venta.bolivianosDe(v.orden)).toBeNull();
});

describe("lo nuestro sale solo con el pago de la persona", () => {
  it("si su plata se va en el medio, con lo que quedó publicado nadie mueve lo del fondo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    m.base.noEntran = 50;
    for (let i = 0; i < 20 && m.base.espera.length === 0; i++) await m.pasan(5 * SEG);
    // La primera abre el fondo. Entra, y la que lleva lo nuestro queda a la vista de todos.
    await m.base.entra(m.base.espera[0]?.cruda as string);
    await m.pasan(40 * SEG);
    const cruda = String(m.sql.exec("SELECT cruda FROM qr_envios WHERE puso > 0").toArray()[0]?.cruda);
    m.base.vaciar(v.cuenta);
    await expect(m.base.mandaOtro(cruda)).rejects.toThrow();
    const suelta = llamadasDe([{ ...elCobro(m, v.orden), pone: 200_000 }]).llamadas;
    for (const x of suelta) await m.base.mandaEsto(x.a, x.datos).catch(() => undefined);
    await m.base.mandaEsto("0xcA11bde05977b3631167028862bE2a173976CA11", juntas(suelta));
    expect([fondo(m), suya(m), caja(m)]).toEqual([5_000_000, 0, 0]);
  });

  it("si llega el resto y alguien manda antes lo que ella autorizó, el pack es suyo y de lo nuestro no sale nada", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    m.base.noEntran = 50;
    for (let i = 0; i < 20 && m.compra(v.orden)?.estado === "esperando"; i++) await m.pasan(5 * SEG);
    m.base.entrar(v.cuenta, 200_000);
    await m.base.mandaEsto("0xcA11bde05977b3631167028862bE2a173976CA11", juntas(llamadasDe([elCobro(m, v.orden)]).llamadas));
    m.base.noEntran = 0;
    await m.pasan(HORA);
    expect([m.tiene("ana"), fondo(m), caja(m), m.compra(v.orden)?.perdonado, m.esta.venta.dolaresDe(v.orden)]).toEqual([10, 5_000_000, DIEZ, 0, "4.49"]);
  });

  it("bajar lo que ponemos con un cobro decidido no lo traba: se le dice cuánto falta", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.gas = 10n ** 9n;
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(5 * MIN);
    expect((await estado(m)).estado).toBe("visto");
    m.reiniciar({ PACKS_DEPOSITO_PERDONA: "0.10" });
    m.base.gas = 5_000_000n;
    await m.pasan(5 * MIN);
    expect([m.compra(v.orden)?.estado, await estado(m)]).toMatchObject(["esperando", { estado: "deposito", llego: "4.29", falta: "0.2" }]);
    m.base.entrar(v.cuenta, 200_000);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), fondo(m)]).toEqual([10, 5_000_000]);
  });

  it("al devolver o quitar el pack, lo que pusimos no se le manda", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.esta.venta.dolaresDe(v.orden)]).toEqual([10, "4.29"]);
  });
});

/** Lo que la persona autorizó, para cobrarlo solo. */
const elCobro = (m: Montaje, orden: string): Cobro => {
  const c = m.compra(orden) as NonNullable<ReturnType<Montaje["compra"]>>;
  const s = m.esta.venta.libro.deDondeSale(c) as NonNullable<ReturnType<Montaje["esta"]["venta"]["libro"]["deDondeSale"]>>;
  return { que: "compra", id: orden, cuenta: s.cuenta, cual: 1, destino: CAJA, monto: c.monto, hasta: c.firmaHasta as number, numero: c.numero, firma: c.firma as string, duenos: s.duenos.map((x) => x.pub), abrir: true, red: c.red, precio: c.dolares, pone: null };
};

describe("una autorización vale por lo que dice", () => {
  it("una por menos que el precio no sobrevive a la plata que había: con el precio entero, confirma otra vez y recibe su pack", async () => {
    const m = montar({}, { sinFondo: true });
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(MIN);
    m.base.noEntran = 1;
    await confirmar(m);
    m.base.vaciar(v.cuenta);
    await m.pasan(3 * MIN);
    expect(m.compra(v.orden)).toMatchObject({ estado: "esperando", firma: null });
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m), await estado(m)]).toMatchObject([0, 0, { estado: "toque", monto: DIEZ, descuento: 0 }]);
    await confirmar(m);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });

  it("si la plata ya no está cuando confirma, no se da por llegada", async () => {
    const m = montar({}, { sinFondo: true });
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - 200_000);
    await m.pasan(MIN);
    const firma = m.huella("ana", (await estado(m)) as unknown as PorFirmar);
    m.base.vaciar(v.cuenta);
    m.mover(MIN);
    expect((await m.firmar("ana", firma)).cuerpo).toEqual({ motivo: "otra-vez" });
    expect(m.compra(v.orden)?.estado).toBe("esperando");
  });

  it("dos pestañas con el mismo saldo: se cobra una, y la otra no queda como una orden abierta", async () => {
    const m = montar();
    await abrir(m);
    m.sql.exec("UPDATE qr_compras SET dejada = 1, estado = 'vencida', firma = NULL");
    m.base.entrar(m.suDeposito("ana"), DIEZ);
    m.mover(MIN);
    const [a, b] = [await pedir(m, "eventos10"), await pedir(m, "eventos4")];
    expect([a.conSaldo, b.conSaldo]).toEqual([true, true]);
    m.base.noEntran = 1;
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", a as unknown as PorFirmar)))).toMatchObject({ estado: "visto", orden: a.orden });
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", b as unknown as PorFirmar)))).toMatchObject({ estado: "visto", orden: a.orden });
    await m.pasan(5 * MIN);
    m.base.entrar(m.suDeposito("ana"), 2_000_000);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m), caja(m)]).toEqual([10, 2_000_000, DIEZ]);
  });

  it("cancelar una vieja no es un pago: no se pide devolver nada", async () => {
    const m = montar();
    const v = await abrir(m);
    const { numero } = m.compra(v.orden) as { numero: string };
    await otraRed(m, "polygon");
    m.base.cancelar(v.cuenta, numero);
    await m.pasan(5 * HORA);
    expect([cuerpoDe(await m.lista()).cobrosDeMas, m.correos]).toEqual([[], []]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM qr_firmas_viejas").toArray()[0]?.n).toBe(0);
  });
});

describe("la red, de nuevo", () => {
  it("Base deshace el bloque y la misma vuelve a entrar sin mover la plata: se nota y se cobra de nuevo", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
    m.base.vuelveSinMover(mandadas(m)[0]?.hash as string);
    expect([caja(m), suya(m)]).toEqual([0, DIEZ]);
    await m.pasan(2 * HORA);
    expect([m.tiene("ana"), caja(m), suya(m), (await estado(m)).estado]).toEqual([10, DIEZ, 0, "listo"]);
  });

  it("otra persona manda lo ya firmado: en Base lo firme tarda, y mientras tanto no lo tiene que mirar nadie", async () => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ);
    m.base.noEntran = 1;
    await m.pasan(10 * SEG);
    await m.base.mandaOtro(m.base.espera[0]?.cruda as string);
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), m.compra(v.orden)?.estado]).toEqual([0, "visto"]);
    await m.pasan(HORA);
    expect([m.tiene("ana"), caja(m), cuerpoDe(await m.lista()).compras]).toEqual([10, DIEZ, []]);
  });

  it("con Base cara no se dan direcciones de Base, y a quien ya pagó se le dice por qué espera", async () => {
    const m = montar();
    m.persona("beto");
    const v = await abrir(m);
    m.base.gas = 10n ** 9n;
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(5 * MIN);
    expect(await estado(m)).toMatchObject({ estado: "visto", cara: "Base" });
    expect(await pedir(m, "eventos10", "base", "beto")).toMatchObject({ estado: "firmar", red: "polygon", redes: ["polygon"] });
    m.base.gas = 5_000_000n;
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), (await pedir(m, "eventos4", "base", "beto")).redes]).toEqual([10, ["base", "polygon"]]);
  });
});

describe("pagó de otra forma", () => {
  const porStellar = (m: Montaje, producto = "eventos10") => {
    const pack = m.cfg.packs.find((p) => p.id === producto) as (typeof m.cfg.packs)[number];
    const o = m.cobros.crearOrden({ usuario: personaDe("ana"), producto: pack }, m.hora());
    if (!o.ok) throw new Error("orden");
    m.mover(MIN);
    expect(m.cobros.marcarPagadaAMano({ orden: o.orden.id, metodo: "a-mano", ref: "stellar-1", techoAltas: 99, techoSorteos: 9_999 }, m.hora())).toMatchObject({ ok: true });
  };
  it("por Stellar, con la dirección a la vista y sin haber mandado nada: al volver no se le pide otra vez", async () => {
    const m = montar();
    const v = await abrir(m);
    porStellar(m);
    expect((await estado(m)).estado).toBe("ninguna");
    expect([m.compra(v.orden)?.dejada, m.tiene("ana")]).toEqual([true, 10]);
    // Si igual lo manda, es suyo: no sale otro pack sin que lo pida.
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(HORA);
    expect([m.tiene("ana"), suya(m), cuerpoDe(await m.cuenta("ana")).usd]).toEqual([10, DIEZ, "4.49"]);
  });
  it("con algo ya adentro sigue esperando el resto, y lo que pagó antes de abrirlo no cuenta", async () => {
    const m = montar();
    porStellar(m, "eventos4");
    m.mover(MIN);
    const v = await abrir(m);
    expect((await estado(m)).estado).toBe("deposito");
    m.base.entrar(v.cuenta, 2_000_000);
    await m.pasan(MIN);
    porStellar(m);
    expect(await estado(m)).toMatchObject({ estado: "deposito", llego: "2" });
  });
});

describe("apagado, o con el puente frenado", () => {
  it("apagado y sin que nadie haya empezado: no se le pregunta nada a Base ni sale ningún correo", async () => {
    const m = montar({ PACKS_DEPOSITO: "0" }, { sinFondo: true });
    m.base.fondos = 0n;
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(3 * HORA);
    m.ver("ana");
    await m.cuenta("ana");
    const r = (await m.esta.venta.resumenAlDia()).deposito as Record<string, unknown>;
    expect([m.tiene("ana"), m.base.preguntas.length, m.correos, r.redes, r.vende]).toEqual([4, 0, [], [], false]);
    // La comisión del QR, que es la de Polygon, se sigue avisando.
    m.red.fondos = 2n * 10n ** 18n;
    await m.pasan(30 * MIN);
    await m.esta.venta.resumenAlDia();
    await m.esta.venta.vuelta();
    expect(m.correos).toEqual([{ que: "comision" }]);
  });

  it("si el puente dice que no se cobre, no empieza nadie más por ninguna red. Lo que ya se esperaba se cobra", async () => {
    const m = montar();
    m.persona("beto");
    const v = await abrir(m);
    m.mundo.puente = { cobrar: false };
    m.mover(2 * MIN);
    expect((await m.esta.venta.oferta(sesionDe("beto"), "1.1.1.1")).dolares).toBe(false);
    expect(await pedir(m, "eventos10", "base", "beto")).toMatchObject({ motivo: "proveedor" });
    m.base.entrar(v.cuenta, DIEZ);
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
    m.mundo.puente = { cobrar: true };
    m.mover(2 * MIN);
    expect((await pedir(m, "eventos10", "base", "beto")).estado).toBe("firmar");
  });

  it("los depósitos que esperan no le sacan el lugar a las compras con QR", async () => {
    const m = montar();
    const v = await abrir(m);
    const columnas = "persona, familia, producto, centavos, minimo, dolares, trae, creada, firma, firma_hasta, firmada, estado, forma, red, pedida";
    for (let i = 0; i < 201; i++) m.sql.exec(`INSERT INTO qr_compras (orden, numero, ${columnas}) SELECT ?, ?, 'otra-' || ?, ${columnas.split(", ").slice(1).join(", ")} FROM qr_compras WHERE orden = ?`, `X${i}`, `0x${i}`, i, v.orden);
    m.persona("beto");
    const qr = await m.comprar("beto", "eventos4");
    m.mover(30 * MIN);
    await m.esta.venta.vuelta();
    expect(m.compra(qr.orden)?.estado).toBe("vencida");
  });
});

describe("devolver un depósito que quedó para mirar", () => {
  const paraMirar = async (centavos = 0) => {
    const m = montar();
    const v = await abrir(m);
    m.base.entrar(v.cuenta, DIEZ - centavos);
    return { m, v, mirando: () => m.sql.exec("UPDATE qr_compras SET estado = 'mirando', motivo = 'cobro-raro', cobrado = NULL WHERE orden = ?", v.orden) };
  };
  it("sin haberse cobrado, la plata sigue en su cuenta: no hay nada que mandarle", async () => {
    const { m, v, mirando } = await paraMirar();
    m.sql.exec("UPDATE qr_compras SET llego = 1");
    mirando();
    expect(cuerpoDe(await m.lista()).compras).toMatchObject([{ orden: v.orden, pagado: false }]);
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ ok: true, repetido: false, devolver: "0", enSuCuenta: true });
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ repetido: true, devolver: "0" });
  });
  it("si se cobró y no se pudo dar, es lo que salió de su cuenta, sin lo que pusimos", async () => {
    const { m, v, mirando } = await paraMirar(200_000);
    await m.pasan(HORA);
    mirando();
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ ok: true, devolver: "4.29", moneda: "USDC" });
  });
  it("si su número se canceló no hubo pago, y si no se sabe no se adivina", async () => {
    const { m, v, mirando } = await paraMirar();
    const { numero } = m.compra(v.orden) as { numero: string };
    m.base.cancelar(v.cuenta, numero);
    mirando();
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ motivo: "sin-saber" });
    for (const r of [m.base]) r.romper(9, "mudo");
    expect((await m.admin("devolver", { orden: v.orden, ref: "r-1" })).estado).toBe(503);
    m.base.arreglar();
    m.sql.exec("UPDATE qr_compras SET desde_bloque = ?", m.base.bloque() - 100);
    m.mover(HORA);
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ ok: true, devolver: "0", enSuCuenta: true });
  });
  it("quien opera lo miró en la red y no se cobró: lo dice, y se cierra", async () => {
    const { m, v, mirando } = await paraMirar();
    m.base.cancelar(v.cuenta, (m.compra(v.orden) as { numero: string }).numero);
    mirando();
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1", sinCobro: true }))).toMatchObject({ ok: true, devolver: "0" });
  });
  it("uno entregado cuyo cobro se deshizo ya dio su pack", async () => {
    const { m, v } = await paraMirar();
    await m.pasan(MIN);
    m.base.seDeshace(mandadas(m)[0]?.hash as string);
    m.base.vaciar(v.cuenta);
    await m.pasan(3 * HORA);
    expect(cuerpoDe(await m.lista()).compras).toMatchObject([{ motivo: "cobro-perdido" }]);
    expect(cuerpoDe(await m.admin("devolver", { orden: v.orden, ref: "r-1" }))).toMatchObject({ motivo: "ya-dio" });
    // Darlo otra vez la cierra, y no suma nada.
    expect(cuerpoDe(await m.admin("dar", { orden: v.orden, ref: "r-2" }))).toMatchObject({ ok: true });
    expect(m.tiene("ana")).toBe(10);
  });
});

it("el respaldo lleva todas las tablas que hay, aunque alguna todavía no haya nacido", async () => {
  const m = montar();
  const v = await abrir(m);
  m.sql.exec("DROP TABLE qr_ajenas");
  const { tablas, incompleto } = exportarPacksConQr(m.sql);
  expect([tablas.qr_compras?.map((c) => c.orden), "qr_ajenas" in tablas, incompleto]).toEqual([[v.orden], false, []]);
});
