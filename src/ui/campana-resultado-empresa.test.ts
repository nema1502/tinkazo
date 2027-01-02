// @vitest-environment jsdom
/**
 * La campaña de una empresa con su cuenta de Tinkazo (#557): el portero le lleva el sello a la sala él mismo, así que la sala puede estar
 * sellada antes de que esta página sepa con qué sorteo. El aviso se manda igual, el número queda anotado y el resultado sale. Sin red.
 */
import { afterEach, describe, expect, it } from "vitest";
import { alRevelar, publicarSellada, retomarAlArrancar } from "./campana-resultado";
import { pasoDelPuente } from "../campana/puente";
import { type Mundo, SALE_LA_RONDA, mundo, suelta } from "./campana-resultado-mundo";

const ANA = `tk:${"a".repeat(64)}`;
const ENLACE = "https://tinkazo.app/verificar.html?c=777#r=abc";

let m: Mundo;
const armar = (organizadora: string): void => {
  m = mundo();
  // La página se recargó sin recibir la respuesta del sello, y el panel leyó la sala: ya está sellada y nadie anotó el número.
  m.fase = "sellada";
  if (m.entrada) m.entrada = { ...m.entrada, organizadora };
};
afterEach(() => m.detener());

describe("la sala ya quedó sellada por el portero", () => {
  it("la página recargada anota el sorteo, avisa, y el resultado llega a la sala", async () => {
    armar(ANA);
    m.respuestasAlSello = ["ok"];
    retomarAlArrancar(m.d);
    publicarSellada(m.d);
    await suelta();
    expect(m.pedidos.map((p) => p.sorteo)).toEqual(["777"]);
    expect(m.entrada).toMatchObject({ sorteo: "777", aviso: "hecho", duda: false });
    m.sorteado = { guardado: true, ganadoras: ["GB", "GA"] };
    await alRevelar(Promise.resolve(ENLACE), m.d);
    await suelta();
    expect(m.resultados.map((r) => r.sorteo)).toEqual(["777"]);
    expect(m.entrada?.resultado).toBe("hecho");
  });

  it("con la ronda ya salida no manda el aviso, le pregunta a la sala y el resultado sale igual", async () => {
    armar(ANA);
    m.ahora = SALE_LA_RONDA + 30_000;
    m.estadoPorDefecto = { fase: "sellada", total: 2, cierraMs: 0 };
    m.sorteado = { guardado: true, ganadoras: ["GB", "GA"] };
    await alRevelar(Promise.resolve(ENLACE), m.d);
    await suelta();
    expect(m.pedidos).toHaveLength(0);
    expect(m.resultados.map((r) => r.sorteo)).toEqual(["777"]);
    expect(m.entrada).toMatchObject({ sorteo: "777", aviso: "hecho", resultado: "hecho" });
  });

  it("si la sala dice que la ronda ya salió no se pierde: el portero lo trae igual, y el resultado sale", async () => {
    armar(ANA);
    m.fase = "cerrada";
    m.respuestasAlSello = ["ronda-pasada"];
    m.estadoPorDefecto = { fase: "cerrada", total: 2, cierraMs: 0 };
    publicarSellada(m.d);
    await suelta();
    expect([m.soltadas, m.entrada?.sorteo, m.entrada?.aviso]).toEqual([0, "777", "pendiente"]);
    m.sorteado = { guardado: true, ganadoras: ["GB", "GA"] };
    await alRevelar(Promise.resolve(ENLACE), m.d);
    // Pasado el plazo la sala sigue sin saberlo: se le vuelve a preguntar, sin soltar el sello ni decir que llegó tarde.
    await m.avanzar(90_000);
    expect([m.soltadas, m.entrada?.sorteo]).toEqual([0, "777"]);
    m.estadoPorDefecto = { fase: "sellada", total: 2, cierraMs: 0 };
    await m.avanzar(30_000);
    expect(m.entrada).toMatchObject({ sorteo: "777", aviso: "hecho", resultado: "hecho" });
    expect(m.resultados.map((r) => r.sorteo)).toEqual(["777"]);
  });

  it("con el sello en la mesa no manda a buscarlo a Mis sorteos", async () => {
    armar(ANA);
    if (m.entrada) m.entrada = { ...m.entrada, sorteo: "777", ronda: 1, aviso: "hecho" };
    retomarAlArrancar(m.d);
    expect(pasoDelPuente().paso).toBe("avisada");
  });

  it("la de una cuenta del proveedor sigue como siempre: una sala sellada no se vuelve a avisar", async () => {
    armar("GDUENA");
    publicarSellada(m.d);
    await alRevelar(Promise.resolve(ENLACE), m.d);
    await suelta();
    expect([m.pedidos.length, m.resultados.length, m.entrada?.sorteo]).toEqual([0, 0, undefined]);
  });

  it("con el número ya anotado no se vuelve a empezar", async () => {
    armar(ANA);
    if (m.entrada) m.entrada = { ...m.entrada, sorteo: "777", aviso: "hecho" };
    publicarSellada(m.d);
    await suelta();
    expect(m.pedidos).toHaveLength(0);
  });
});
