/**
 * El portero que devuelve el sorteo de un sello que entró tarde lo dice en `/cupo` con dos campos que dicen cosas
 * distintas. `devuelve` es solo la promesa para el próximo sello tardío de la cuenta: `true` si uno nuevo volvería solo,
 * y `false` con el tope de la cuenta o el general lleno, o con una fila de la cuenta en `sorteos_devueltos` dentro de la
 * ventana de tres días. `devueltoReciente` no promete nada: `true` si la última devolución automática de la cuenta fue
 * hace 15 minutos o menos. El sitio no sabe qué portero tiene delante: un portero de antes no manda ninguno.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { DIA_MS } from "./config";
import { DEVOLUCION_RECIENTE_MS, VENTANA_MISMO_SORTEO_MS } from "./cupos";
import { escena } from "./devolucion-prueba";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL, type Portero } from "./servicio";

describe("/cupo anuncia que el portero devuelve los sellos que entraron tarde", () => {
  it("en la red principal con las altas, y lo que ya mandaba sigue igual: solo se suman los campos", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    const r = await m.cupoDe(org.publicKey());
    expect(r.estado).toBe(200);
    expect(r.cuerpo.devuelve).toBe(true);
    expect(r.cuerpo.devueltoReciente).toBe(false);
    expect(Object.keys(r.cuerpo).sort()).toEqual(["devueltoReciente", "devuelve", "liberaEn", "mes", "oficial", "prendido", "red", "rige", "sellos", "sorteos"]);
    expect(r.cuerpo).toMatchObject({ prendido: true, rige: "portero", red: "mainnet", oficial: { acceso: true, sorteos: { quedan: 1 } } });
  });

  it("en la red de prueba también: ahí vuelve el sello del mes", async () => {
    const s = escena();
    const m = await s.portero({ RED: "testnet", ALTAS: "0" });
    const r = await m.cupoDe(Keypair.random().publicKey());
    expect(r.estado).toBe(200);
    expect(r.cuerpo.devuelve).toBe(true);
  });

  it("una cuenta mal escrita sigue dando 400, sin nada más", async () => {
    const s = escena();
    const m = await s.portero();
    expect(await m.cupoDe("no-es-una-cuenta")).toEqual({ estado: 400, cuerpo: { motivo: "cuenta" } });
  });
});

describe("/cupo separa lo que promete de lo que ya hizo", () => {
  /** Un sello de cada cuenta que entra tarde y la alarma devuelve: cada una queda como estaba y suma una devolución. */
  async function devueltos(s: ReturnType<typeof escena>, m: Portero, cuentas: Keypair[]): Promise<void> {
    for (const org of cuentas) {
      const t = s.sello(org);
      expect((await m.procesar(t.xdr)).estado).toBe(200);
      s.entroTarde(t);
    }
    s.pasaLaEspera();
    await m.reconciliar();
  }
  const unoDevuelto = (s: ReturnType<typeof escena>, m: Portero, org: Keypair) => devueltos(s, m, [org]);
  const dice = async (m: Portero, org: Keypair) => {
    const { devuelve, devueltoReciente } = (await m.cupoDe(org.publicKey())).cuerpo;
    return { devuelve, devueltoReciente };
  };

  it("con el tope de la cuenta lleno por la devolución recién hecha: no promete otra y dice que ya volvió", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    expect(await dice(m, org)).toEqual({ devuelve: true, devueltoReciente: false });
    await unoDevuelto(s, m, org);
    expect(s.quedan(org)).toBe(1);
    expect(s.e.cupos.resumen(s.e.ahora).devueltos24h).toBe(DEVOLUCIONES_POR_DIA);
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: true });
  });

  it("y es verdad: el sello tardío que sigue, de la misma lista o de otra, no vuelve solo", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    expect((await dice(m, org)).devuelve).toBe(false);
    // Otro sello tardío de la misma cuenta (el sello de la escena usa siempre la misma lista, la misma huella).
    const t = s.sello(org);
    expect((await m.procesar(t.xdr)).estado).toBe(200);
    s.entroTarde(t);
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.quedan(org)).toBe(0);
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: t.hash, cuenta: org.publicKey() }]);
    // Y sigue sin prometerse, ahora con dos sorteos usados sin devolver.
    expect((await dice(m, org)).devuelve).toBe(false);
  });

  it("a los 15 minutos devueltoReciente pasa a false, y devuelve sigue en false dentro de la ventana", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    s.e.ahora += DEVOLUCION_RECIENTE_MS - 1;
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: true });
    s.e.ahora += 1;
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: false });
  });

  it("una fila de la ventana de tres días sin tope lleno: devuelve es false, y vuelve a true al salir de ella", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    s.e.ahora += DIA_MS;
    // El tope del día ya se liberó, pero el sorteo devuelto sigue dentro de la ventana.
    expect(s.e.cupos.topeDeDevoluciones(org.publicKey(), s.e.ahora, { tope: DEVOLUCIONES_POR_DIA })).toBeNull();
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: false });
    s.e.ahora += VENTANA_MISMO_SORTEO_MS - DIA_MS;
    expect(await dice(m, org)).toEqual({ devuelve: true, devueltoReciente: false });
  });

  it("una fila apartada por el tope general corta la promesa durante la ventana, y no cuenta como devuelta", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    s.e.cupos.anotarPorDevolver("a".repeat(64), org.publicKey(), s.e.ahora, "tope-general", "ab".repeat(32));
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: false });
    s.e.ahora += DIA_MS;
    expect(await dice(m, org)).toEqual({ devuelve: false, devueltoReciente: false });
    s.e.ahora += VENTANA_MISMO_SORTEO_MS - DIA_MS;
    expect(await dice(m, org)).toEqual({ devuelve: true, devueltoReciente: false });
  });

  it("lo reciente es de cada cuenta: las demás siguen con la promesa y sin el aviso", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    expect(await dice(m, s.admitida(1))).toEqual({ devuelve: true, devueltoReciente: false });
  });

  it("con el tope de todo el portero lleno, no se promete a ninguna cuenta, y lo reciente sigue siendo solo de quien lo tuvo", async () => {
    const s = escena();
    const m = await s.portero();
    // Todos los sellos juntos y una sola vuelta de la alarma: un sello vence 4 minutos después de armado.
    await devueltos(s, m, Array.from({ length: DEVOLUCIONES_POR_DIA_EN_TOTAL - 1 }, () => s.admitida(1)));
    const nueva = s.admitida(1);
    expect(await dice(m, nueva)).toEqual({ devuelve: true, devueltoReciente: false });
    const ultima = s.admitida(1);
    await unoDevuelto(s, m, ultima);
    expect(s.e.cupos.resumen(s.e.ahora).devueltos24h).toBe(DEVOLUCIONES_POR_DIA_EN_TOTAL);
    // El tope general lo corta siempre, también a la cuenta que acaba de recibir su devolución.
    expect(await dice(m, ultima)).toEqual({ devuelve: false, devueltoReciente: true });
    expect(await dice(m, nueva)).toEqual({ devuelve: false, devueltoReciente: false });
    expect((await m.cupoDe(nueva.publicKey())).cuerpo).toMatchObject({ oficial: { acceso: true, sorteos: { quedan: 1 } } });
    // Y es verdad: el sello tardío de esa cuenta no vuelve solo, queda para devolverlo a mano.
    const t = s.sello(nueva);
    await m.procesar(t.xdr);
    s.entroTarde(t);
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.quedan(nueva)).toBe(0);
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: t.hash, motivo: "tope-general" }]);
  });

  it("los dos campos son siempre un sí o un no, nunca otra cosa", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    for (let i = 0; i < 2; i++) {
      const d = await dice(m, org);
      expect(typeof d.devuelve).toBe("boolean");
      expect(typeof d.devueltoReciente).toBe("boolean");
      await unoDevuelto(s, m, org);
    }
  });
});
