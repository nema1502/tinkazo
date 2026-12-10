/**
 * El portero que devuelve el sorteo de un sello que entró tarde lo dice en `/cupo` con dos campos que dicen cosas
 * distintas. `devuelve` es solo la promesa para el próximo sello tardío de la cuenta: `true` si uno nuevo volvería solo,
 * y `false` con el tope de la cuenta o el general lleno, o con una fila de la cuenta en `sorteos_devueltos` dentro de la
 * ventana de tres días. `devuelto` solo aparece si el sitio manda el hash de un sello que falló (`&hash=`) y dice si el
 * sorteo de ESE sello volvió de verdad (una fila suya en `devoluciones`). El sitio no sabe qué portero tiene delante:
 * un portero de antes no manda ninguno de los dos.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { DIA_MS } from "./config";
import { VENTANA_MISMO_SORTEO_MS } from "./cupos";
import { escena } from "./devolucion-prueba";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL, type Portero } from "./servicio";

describe("/cupo anuncia que el portero devuelve los sellos que entraron tarde", () => {
  it("en la red principal con las altas, y lo que ya mandaba sigue igual: solo se suma el campo", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    const r = await m.cupoDe(org.publicKey());
    expect(r.estado).toBe(200);
    expect(r.cuerpo.devuelve).toBe(true);
    expect(r.cuerpo).not.toHaveProperty("devuelto");
    expect(Object.keys(r.cuerpo).sort()).toEqual(["devuelve", "liberaEn", "mes", "oficial", "prendido", "red", "rige", "sellos", "sorteos"]);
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

describe("/cupo separa lo que promete de lo que ya hizo con un intento", () => {
  /** Un sello de cada cuenta que entra tarde y la alarma devuelve: cada una queda como estaba y suma una devolución. */
  async function devueltos(s: ReturnType<typeof escena>, m: Portero, cuentas: Keypair[]): Promise<string[]> {
    const hashes: string[] = [];
    for (const org of cuentas) {
      const t = s.sello(org);
      expect((await m.procesar(t.xdr)).estado).toBe(200);
      s.entroTarde(t);
      hashes.push(t.hash);
    }
    s.pasaLaEspera();
    await m.reconciliar();
    return hashes;
  }
  const unoDevuelto = async (s: ReturnType<typeof escena>, m: Portero, org: Keypair) => (await devueltos(s, m, [org]))[0] as string;
  const dice = async (m: Portero, org: Keypair, hash?: string) => {
    const { devuelve, devuelto } = (await m.cupoDe(org.publicKey(), hash)).cuerpo;
    return { devuelve, devuelto };
  };
  /** Un sello tardío más de la cuenta, que falla en la cadena sin que la alarma lo haya cerrado todavía. */
  async function tardioNuevo(s: ReturnType<typeof escena>, m: Portero, org: Keypair): Promise<string> {
    const t = s.sello(org);
    expect((await m.procesar(t.xdr)).estado).toBe(200);
    s.entroTarde(t);
    return t.hash;
  }

  it("con el tope de la cuenta lleno por la devolución recién hecha: no promete otra, y ese intento sí volvió", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    expect(await dice(m, org)).toEqual({ devuelve: true, devuelto: undefined });
    const hash = await unoDevuelto(s, m, org);
    expect(s.quedan(org)).toBe(1);
    expect(s.e.cupos.resumen(s.e.ahora).devueltos24h).toBe(DEVOLUCIONES_POR_DIA);
    expect(await dice(m, org, hash)).toEqual({ devuelve: false, devuelto: true });
    // Sin el hash no se afirma nada de ningún intento.
    expect(await dice(m, org)).toEqual({ devuelve: false, devuelto: undefined });
  });

  it("dos sorteos de la misma cuenta: el devuelto hace 10 minutos no hace volver al tardío nuevo, que no vuelve", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(2);
    const viejo = await unoDevuelto(s, m, org);
    const nuevo = await tardioNuevo(s, m, org);
    // Pasan diez minutos: el viejo volvió hace rato y el nuevo, tardío, todavía no se cerró.
    s.e.ahora += 10 * 60_000;
    // /cupo cierra con la red el nuevo: el tope de la cuenta lo deja para devolver a mano y no lo devuelve.
    const r = await dice(m, org, nuevo);
    expect(s.e.anotado).toContainEqual({ evento: "devolucion-negada", datos: { hash: nuevo.slice(0, 8), motivo: "tope" } });
    expect(r).toEqual({ devuelve: false, devuelto: false });
    expect(s.quedan(org)).toBe(1);
    // El viejo sí volvió, y cada uno responde por el suyo.
    expect(await dice(m, org, viejo)).toEqual({ devuelve: false, devuelto: true });
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: nuevo, cuenta: org.publicKey(), motivo: "tope" }]);
  });

  it("un sello apartado a mano no cuenta como devuelto, ni el de otra cuenta, ni un hash que no se entiende", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    const otra = s.admitida(1);
    const hash = await unoDevuelto(s, m, org);
    expect((await dice(m, otra, hash)).devuelto).toBe(false);
    expect((await dice(m, org, hash.toUpperCase())).devuelto).toBe(true);
    for (const malo of ["", "abc", "z".repeat(64), `${hash}00`]) expect(await dice(m, org, malo), malo).toEqual({ devuelve: false, devuelto: undefined });
    // Una fila apartada por el tope general no es una devolución.
    const apartado = "a".repeat(64);
    s.e.cupos.anotarPorDevolver(apartado, otra.publicKey(), s.e.ahora, "tope-general", "ab".repeat(32));
    expect((await dice(m, otra, apartado)).devuelto).toBe(false);
  });

  it("el sello tardío que sigue, de la misma lista, no vuelve solo: lo que devuelve dijo", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    expect((await dice(m, org)).devuelve).toBe(false);
    const t = s.sello(org);
    expect((await m.procesar(t.xdr)).estado).toBe(200);
    s.entroTarde(t);
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.quedan(org)).toBe(0);
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: t.hash, cuenta: org.publicKey() }]);
    expect(await dice(m, org, t.hash)).toEqual({ devuelve: false, devuelto: false });
  });

  it("/cupo cierra con la red un sello tardío con el tope lleno: anota el rechazo y contesta cero sorteos sin prometer", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    const nuevo = await tardioNuevo(s, m, org);
    const r = await m.cupoDe(org.publicKey(), nuevo);
    expect(s.e.anotado).toContainEqual({ evento: "devolucion-negada", datos: { hash: nuevo.slice(0, 8), motivo: "tope" } });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ prendido: true, rige: "portero", oficial: { acceso: true, sorteos: { quedan: 0 } }, devuelve: false, devuelto: false });
  });

  it("una fila de la ventana de tres días sin tope lleno: devuelve es false, y vuelve a true al salir de ella", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    await unoDevuelto(s, m, org);
    s.e.ahora += DIA_MS;
    // El tope del día ya se liberó, pero el sorteo devuelto sigue dentro de la ventana.
    expect(s.e.cupos.topeDeDevoluciones(org.publicKey(), s.e.ahora, { tope: DEVOLUCIONES_POR_DIA })).toBeNull();
    expect((await dice(m, org)).devuelve).toBe(false);
    s.e.ahora += VENTANA_MISMO_SORTEO_MS - DIA_MS;
    expect((await dice(m, org)).devuelve).toBe(true);
  });

  it("una fila apartada por el tope general corta la promesa durante la ventana", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(1);
    s.e.cupos.anotarPorDevolver("a".repeat(64), org.publicKey(), s.e.ahora, "tope-general", "ab".repeat(32));
    expect((await dice(m, org)).devuelve).toBe(false);
    s.e.ahora += DIA_MS;
    expect((await dice(m, org)).devuelve).toBe(false);
    s.e.ahora += VENTANA_MISMO_SORTEO_MS - DIA_MS;
    expect((await dice(m, org)).devuelve).toBe(true);
  });

  it("lo devuelto es de cada cuenta: las demás siguen con la promesa", async () => {
    const s = escena();
    const m = await s.portero();
    await unoDevuelto(s, m, s.admitida(1));
    expect((await dice(m, s.admitida(1))).devuelve).toBe(true);
  });

  it("con el tope de todo el portero lleno, no se promete a ninguna cuenta, y el sello tardío de una cuenta sin devoluciones no vuelve", async () => {
    const s = escena();
    const m = await s.portero();
    // Todos los sellos juntos y una sola vuelta de la alarma: un sello vence 4 minutos después de armado.
    await devueltos(s, m, Array.from({ length: DEVOLUCIONES_POR_DIA_EN_TOTAL - 1 }, () => s.admitida(1)));
    const nueva = s.admitida(1);
    expect((await dice(m, nueva)).devuelve).toBe(true);
    const ultima = s.admitida(1);
    const hashUltima = await unoDevuelto(s, m, ultima);
    expect(s.e.cupos.resumen(s.e.ahora).devueltos24h).toBe(DEVOLUCIONES_POR_DIA_EN_TOTAL);
    // El tope general lo corta siempre, también a la cuenta que acaba de recibir su devolución, que sí volvió.
    expect(await dice(m, ultima, hashUltima)).toEqual({ devuelve: false, devuelto: true });
    expect((await dice(m, nueva)).devuelve).toBe(false);
    expect((await m.cupoDe(nueva.publicKey())).cuerpo).toMatchObject({ oficial: { acceso: true, sorteos: { quedan: 1 } } });
    const t = s.sello(nueva);
    await m.procesar(t.xdr);
    s.entroTarde(t);
    s.pasaLaEspera();
    await m.reconciliar();
    expect(s.quedan(nueva)).toBe(0);
    expect(await dice(m, nueva, t.hash)).toEqual({ devuelve: false, devuelto: false });
    expect(s.e.cupos.exportar(true).devoluciones_pendientes).toMatchObject([{ hash: t.hash, motivo: "tope-general" }]);
  });

  it("devuelve y devuelto son siempre un sí o un no, nunca otra cosa", async () => {
    const s = escena();
    const m = await s.portero();
    const org = s.admitida(2);
    for (let i = 0; i < 2; i++) {
      const d = await dice(m, org, "b".repeat(64));
      expect(typeof d.devuelve).toBe("boolean");
      expect(typeof d.devuelto).toBe("boolean");
      await unoDevuelto(s, m, org);
    }
  });
});
