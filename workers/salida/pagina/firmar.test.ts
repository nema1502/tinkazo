import { beforeEach, describe, expect, it } from "vitest";
import { funcionDe, type Llamada } from "../../../src/dolares/armar";
import { comunDe, Mundo } from "../../../src/dolares/ayuda-de-pruebas";
import { leerAutorizacion } from "../../../src/dolares/revisar";
import { Aparato, comoLaCuenta, LUGAR, nacer, ORIGEN } from "./ayuda-de-pruebas";
import type { Abierta } from "./encontrar";
import { bloqueDeAhora, type Firmada, NoSeFirma, ponerFirma, prepararFirma, VALE, venceEn } from "./firmar";
import { escribirPedido, leerPedido } from "./pedido";

const NORA = comunDe("nora"), CASA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
let mundo: Mundo, celular: Aparato, quien: Abierta;
beforeEach(() => {
  mundo = new Mundo(LUGAR.dolares, LUGAR.circle);
  mundo.valeLaFirma = comoLaCuenta(mundo);
  mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n } });
  celular = new Aparato("celular");
  quien = { cuenta: nacer(mundo, celular, 200_000_000n), llave: celular.llave, credencial: celular.credencial, regla: 0 };
});
const mandar = (monto = 200_000_000n): Llamada => ({ que: "mandar", cuenta: quien.cuenta, a: NORA, monto });
const firmar = async (l: Llamada, o: { toca?: Aparato; vence?: number; regla?: number } = {}): Promise<Firmada> => {
  const de = { ...quien, regla: o.regla ?? quien.regla }, p = prepararFirma(LUGAR, de, l, { desde: mundo.bloque, vence: o.vence ?? mundo.bloque + 60 });
  return ponerFirma(LUGAR, de, p, (o.toca ?? celular).firmar(p.desafio), ORIGEN);
};
const correr = (f: Firmada) => mundo.correr(funcionDe(LUGAR.dolares, f.llamada), [f.entrada], true);

describe("firmar con la huella", () => {
  it("la cuenta acepta lo firmado, los dólares salen, y una segunda vez no", async () => {
    const f = await firmar(mandar());
    await correr(f);
    expect(mundo.saldos.get(quien.cuenta)).toBe(0n);
    expect(mundo.comunes.get(NORA)?.linea?.saldo).toBe(200_000_000n);
    mundo.saldos.set(quien.cuenta, 200_000_000n);
    await expect(correr(f)).rejects.toThrow("Auth");
  });

  it("lo firmado es para una llamada: con otra no sale", async () => {
    const f = await firmar(mandar());
    for (const l of [mandar(1n), { ...mandar(), a: comunDe("ladron") } as Llamada]) await expect(mundo.correr(funcionDe(LUGAR.dolares, l), [f.entrada], true)).rejects.toThrow("Auth");
    expect(mundo.saldos.get(quien.cuenta)).toBe(200_000_000n);
  });

  it("vence", async () => {
    const f = await firmar(mandar());
    mundo.bloque = f.vence + 1;
    await expect(correr(f)).rejects.toThrow("Auth");
  });

  it("un aparato sumado firma con su regla, y con la de otro no sale", async () => {
    const compu = new Aparato("compu", quien.cuenta);
    mundo.cuentas.get(quien.cuenta)?.reglas.set(3, [compu.firmante]);
    quien = { ...quien, llave: compu.llave, credencial: compu.credencial };
    await expect(correr(await firmar(mandar(), { toca: compu, regla: 0 }))).rejects.toThrow("Auth");
    await correr(await firmar(mandar(), { toca: compu, regla: 3 }));
    expect(mundo.saldos.get(quien.cuenta)).toBe(0n);
  });

  it("no sale de la página lo que firmó otra llave, otro lugar u otra dirección", async () => {
    await expect(firmar(mandar(), { toca: new Aparato("ajena") })).rejects.toThrow(NoSeFirma);
    celular.origen = "https://example.org";
    await expect(firmar(mandar())).rejects.toThrow("cliente-origen");
    celular.origen = ORIGEN;
    celular.rpId = "example.org";
    await expect(firmar(mandar())).rejects.toThrow("autenticador-rp");
  });

  it("no sale lo que firmó otra cosa, ni se arma para otra cuenta", async () => {
    const p = prepararFirma(LUGAR, quien, mandar(), { desde: 1, vence: 9 }), otra = prepararFirma(LUGAR, quien, mandar(1n), { desde: 1, vence: 9 });
    await expect(ponerFirma(LUGAR, quien, p, celular.firmar(otra.desafio), ORIGEN)).rejects.toThrow("cliente-desafio");
    expect(() => prepararFirma(LUGAR, { ...quien, cuenta: new Aparato("ajena").cuenta }, mandar(), { desde: 1, vence: 9 })).toThrow("otra-cuenta");
  });

  it("el bloque de ahora sale del que se leyó y del reloj, sin preguntar", () => {
    const leido = { bloque: 100, leidoEn: 1_000, cadaS: 5 };
    expect(bloqueDeAhora(leido, 1_000)).toBe(100);
    expect(bloqueDeAhora(leido, 61_999)).toBe(112);
    // Un reloj que va para atrás no lo baja.
    expect(bloqueDeAhora(leido, 0)).toBe(100);
  });

  it("lo firmado vale los mismos minutos si la red cierra los bloques más rápido", () => {
    const normal = { bloque: 100, leidoEn: 0, cadaS: 5 }, aprisa = { ...normal, cadaS: 2.5 };
    expect([venceEn(normal, 0, VALE.ahora), venceEn(aprisa, 0, VALE.ahora)]).toEqual([160, 220]);
    expect([venceEn(normal, 60_000, VALE.otro), venceEn(aprisa, 60_000, VALE.otro)]).toEqual([100 + 12 + 1_440, 100 + 24 + 2_880]);
  });

  it("el permiso del puente nunca queda abierto más de quince minutos, ni con los bloques una quinta parte más lentos", () => expect(VALE.permiso * 1.2).toBeLessThanOrEqual(15 * 60));
});

describe("el pedido para que lo mande otro", () => {
  const permitir = (): Llamada => ({ que: "permitir", cuenta: quien.cuenta, monto: 50_000_000n, hasta: mundo.bloque + 100 });
  const cruzar = (mas: Partial<Extract<Llamada, { que: "cruzar" }>> = {}): Llamada => ({ que: "cruzar", cuenta: quien.cuenta, a: CASA, monto: 50_000_000n, costo: 526_370n, ...mas });
  const RED = LUGAR.dolares;

  it("se lee entero y dice lo mismo, con un mensaje alrededor y partido en renglones", async () => {
    const f = await firmar(mandar()), pedido = escribirPedido(RED, [f]);
    const partido = `¿Me ayudás a sacar mis dólares? Abrí esto.\n\n${pedido.replace(/(.{60})/g, "$1\n")}\nGracias`;
    for (const t of [pedido, partido, `  ${pedido}  `]) {
      const leido = leerPedido(RED, t, 77);
      expect(leido).toHaveLength(1);
      expect(leido?.[0]).toMatchObject({ llamada: mandar(), numero: f.numero, vence: f.vence, desde: 77 });
      expect(leido?.[0]?.entrada.toXdr("base64")).toBe(f.entrada.toXdr("base64"));
    }
  });

  it("con dos adelante y atrás por el puente, o con lo que cruza solo", async () => {
    const [p, c] = [await firmar(permitir()), await firmar(cruzar())];
    expect(leerPedido(RED, escribirPedido(RED, [p, c]))?.map((f) => f.llamada.que)).toEqual(["permitir", "cruzar"]);
    expect(leerPedido(RED, escribirPedido(RED, [c]))?.map((f) => f.llamada.que)).toEqual(["cruzar"]);
  });

  it("no pasa cortado, tocado, sin firmar, de la otra red ni en otro orden", async () => {
    const f = await firmar(mandar()), [p, c, otra] = [await firmar(permitir()), await firmar(cruzar()), await firmar(cruzar({ monto: 60_000_000n }))];
    const bueno = escribirPedido(RED, [f]);
    const sinFirmar = { ...f, entrada: prepararFirma(LUGAR, quien, mandar(), { desde: 1, vence: 9 }).entrada };
    for (const malo of [
      "",
      "hola",
      bueno.slice(0, -4),
      bueno.slice(0, 200),
      bueno.replace("PRUEBA1", "1"),
      `${bueno.slice(0, 40)}AAAA${bueno.slice(44)}`,
      escribirPedido(RED, [sinFirmar]),
      escribirPedido(RED, [f, f]),
      escribirPedido(RED, [c, p]),
      escribirPedido(RED, [p]),
      escribirPedido(RED, [p, otra]),
      escribirPedido(RED, [p, c, f]),
    ])
      expect(leerPedido(RED, malo), malo.slice(0, 50)).toBeNull();
  });

  it("si vienen dos en el mismo texto vale el último", async () => {
    const [vieja, nueva] = [await firmar(mandar(1n)), await firmar(mandar(2n))];
    expect(leerPedido(RED, `${escribirPedido(RED, [vieja])}\n${escribirPedido(RED, [nueva])}`)?.[0]?.numero).toBe(nueva.numero);
  });

  it("lo que lee es lo que sale: la red corre exactamente eso", async () => {
    const leido = leerPedido(RED, escribirPedido(RED, [await firmar(permitir()), await firmar(cruzar())])) as Firmada[];
    for (const f of leido) await correr(f);
    expect(mundo.enBase.get(CASA.toLowerCase())).toBe(50_000_000n - 526_370n);
    expect(leerAutorizacion(RED, (leido[1] as Firmada).entrada)?.llamada).toMatchObject({ que: "cruzar", a: CASA.toLowerCase() });
  });
});
