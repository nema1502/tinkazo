/**
 * Quien ganó en un evento pagado abre su cuenta siempre (`ganadoras.ts`). Los eventos pagados, las altas y la puerta general son los de verdad,
 * sin red ni reloj real. Los números son un ejemplo.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { leerAvisoDeGanadora } from "./acceso-ganadora";
import { IP, montarAltas } from "./altas-prueba";
import { DIA_MS, type Env } from "./config";
import { type AvisoDeGanadora, Ganadoras } from "./ganadoras";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

const nueva = (): string => Keypair.random().publicKey();
const LLENA = { estado: 503, cuerpo: { motivo: "bienvenida-llena", detalle: "tope-dia" } };

/** Una puerta general con lugar para una sola cuenta nueva por día, ya usado, y una empresa con `evt-1` pagado. */
async function montar(env: Partial<Env> = { ALTAS_GENERAL_DIA: "1" }) {
  const sql = sqlDePrueba();
  const ganadoras = new Ganadoras(sql);
  const m = montarAltas(env, { sql, ganadoras });
  const empresa = nueva();
  m.altas.admitirOrganizadora({ cuenta: empresa, evento: "evt-1", sorteos: 3, dias: 10, topeDia: 30, abierta: true }, m.hora());
  expect((await m.gratis(m.persona("usr_primera").token)).estado).toBe(200);
  const avisar = (puesto: number, cuenta: string, extra: Partial<AvisoDeGanadora> = {}) =>
    ganadoras.anotar({ evento: "evt-1", puesto, organizadora: empresa, cuenta, monto: 200_000_000n, hasta: m.hora() + 7 * DIA_MS, mandado: false, ...extra }, m.hora());
  let personas = 0;
  /** Alguien que entra por primera vez, con su sesión y su cuenta todavía sin abrir. */
  const alguien = () => m.persona(`usr_${personas++}`) as { token: string; cuenta: string };
  const filas = () => Number(sql.exec("SELECT COUNT(*) AS n FROM ganadoras").toArray()[0]?.n);
  return { m, sql, ganadoras, empresa, avisar, alguien, filas };
}

describe("quien ganó en un evento pagado abre su cuenta siempre", () => {
  it("ocho personas ganan a la vez y las ocho la abren, sin que se mande ningún premio y sin gastar el tope de los demás", async () => {
    const t = await montar();
    const ocho = Array.from({ length: 8 }, () => t.alguien());
    expect(ocho.map((p, puesto) => t.avisar(puesto, p.cuenta))).toEqual(Array(8).fill("ok"));
    // Ni con el proveedor sin créditos: lo que se guarda para quien ganó es para esto.
    t.m.pm.creditos = 0;
    t.m.mover(120_000);
    const abrieron = await Promise.all(ocho.map((p) => t.m.gratis(p.token)));
    expect(abrieron.map((r) => r.estado)).toEqual(Array(8).fill(200));
    expect(ocho.every((p) => t.m.cupos.estaEnElLibro(p.cuenta))).toBe(true);
    expect(t.m.cupos.altasGeneralesDesde(0)).toBe(1);
    // Quien no ganó sigue con las reglas de siempre.
    t.m.pm.creditos = 100_000;
    t.m.mover(120_000);
    expect(await t.m.gratis(t.alguien().token)).toMatchObject(LLENA);
  });

  it("el estado le ofrece activarla, también con el tope lleno", async () => {
    const t = await montar();
    const [gana, otra] = [t.alguien(), t.alguien()];
    t.avisar(0, gana.cuenta);
    expect(await t.m.estado(gana.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista" } } });
    expect(await t.m.estado(otra.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena" } } });
  });

  it("si cambia de cuenta, la nueva también se abre. Con dos ya abiertas, la tercera entra por la puerta general, con sus reglas de siempre", async () => {
    const t = await montar();
    const [una, otra, tercera] = [t.alguien(), t.alguien(), t.alguien()];
    expect([una, otra, una, otra].map((p) => t.avisar(0, p.cuenta))).toEqual(["ok", "ok", "ok", "ok"]);
    expect((await t.m.gratis(una.token)).estado).toBe(200);
    expect((await t.m.gratis(otra.token)).estado).toBe(200);
    expect(t.avisar(0, tercera.cuenta)).toBe("cuentas");
    expect(t.filas()).toBe(2);
    expect(await t.m.gratis(tercera.token)).toMatchObject(LLENA);
  });

  it("una cuenta que dejó por error y nadie abrió no ocupa lugar: la que vale al final se abre, y por puesto nunca se abren más de dos", async () => {
    const t = await montar();
    const [prestada, suya, final, cuarta] = [t.alguien(), t.alguien(), t.alguien(), t.alguien()];
    // Dos de afuera, que no hace falta abrir, y después las de un celular prestado, la suya y la que vale.
    expect([nueva(), nueva(), prestada.cuenta, suya.cuenta].map((c) => t.avisar(0, c))).toEqual(["ok", "ok", "ok", "ok"]);
    expect((await t.m.gratis(suya.token)).estado).toBe(200);
    expect(t.avisar(0, final.cuenta)).toBe("ok");
    expect(t.filas()).toBe(2);
    expect(await t.m.gratis(prestada.token)).toMatchObject(LLENA);
    expect((await t.m.gratis(final.token)).estado).toBe(200);
    expect(t.avisar(0, cuarta.cuenta)).toBe("cuentas");
    // Pasado un día, cuando el alta ya no dice que ganó, tampoco vuelve a haber lugar.
    t.m.mover(DIA_MS);
    t.ganadoras.purgar(t.m.hora());
    expect(t.avisar(0, cuarta.cuenta)).toBe("cuentas");
  });

  it("si Tinkazo devuelve el evento después del aviso, quien no la abrió vuelve a las reglas de siempre y ya no se debe ese premio", async () => {
    const t = await montar();
    const gana = t.alguien();
    t.avisar(0, gana.cuenta);
    const debe = () => t.ganadoras.debe({ evento: "evt-1", puesto: 0 }, t.empresa, gana.cuenta, 200_000_000n);
    expect([t.ganadoras.gano(gana.cuenta, t.m.hora()), debe()]).toEqual([true, true]);
    t.sql.exec("INSERT INTO campanas_devueltas (evento, cuenta, dados, usados, ref, ms) VALUES ('evt-1', ?, 3, 0, 'x', 1)", t.empresa);
    expect([t.ganadoras.gano(gana.cuenta, t.m.hora()), debe()]).toEqual([false, false]);
    expect(await t.m.gratis(gana.token)).toMatchObject(LLENA);
  });

  it("(ataque) un aviso repetido no gasta nada, y uno que no corresponde no anota nada", async () => {
    const t = await montar();
    const cuenta = nueva();
    for (let i = 0; i < 3; i++) expect(t.avisar(0, cuenta)).toBe("ok");
    expect(t.filas()).toBe(1);
    t.sql.exec("DELETE FROM ganadoras");
    expect(t.avisar(0, cuenta, { evento: "evt-2" })).toBe("evento-sin-pagar");
    expect(t.avisar(0, cuenta, { organizadora: nueva() })).toBe("evento-sin-pagar");
    expect(t.avisar(8, cuenta)).toBe("puesto");
    expect(t.avisar(0, cuenta, { hasta: t.m.hora() })).toBe("plazo");
    expect(t.avisar(0, cuenta, { hasta: t.m.hora() + 31 * DIA_MS })).toBe("plazo");
    t.sql.exec("INSERT INTO campanas_devueltas (evento, cuenta, dados, usados, ref, ms) VALUES ('evt-1', ?, 3, 0, 'x', 1)", t.empresa);
    expect(t.avisar(0, cuenta)).toBe("evento-sin-pagar");
    expect(t.filas()).toBe(0);
  });

  it("la pausa a mano, que frena a todos, también la frena, y al sacarla entra", async () => {
    const t = await montar();
    const gana = t.alguien();
    t.avisar(0, gana.cuenta);
    t.m.cupos.fijarAjuste("altas_pausadas", "1", t.m.hora());
    expect(await t.m.gratis(gana.token)).toMatchObject({ estado: 503, cuerpo: { motivo: "altas-pausadas" } });
    t.m.cupos.fijarAjuste("altas_pausadas", "0", t.m.hora());
    expect((await t.m.gratis(gana.token)).estado).toBe(200);
  });

  it("vencido el premio vuelve a las reglas de siempre, y un día después no queda nada de quién ganó", async () => {
    const t = await montar({});
    const [abrio, tarde] = [t.alguien(), t.alguien()];
    t.avisar(0, abrio.cuenta);
    t.avisar(1, tarde.cuenta);
    const hasta = t.m.hora() + 7 * DIA_MS;
    expect((await t.m.gratis(abrio.token)).estado).toBe(200);
    expect(t.ganadoras.purgar(t.m.hora())).toBe(hasta + DIA_MS);
    t.m.mover(7 * DIA_MS);
    expect(t.ganadoras.gano(tarde.cuenta, t.m.hora())).toBe(false);
    t.ganadoras.purgar(t.m.hora());
    expect(t.filas()).toBe(2);
    t.m.mover(DIA_MS);
    expect(t.ganadoras.purgar(t.m.hora())).toBeNull();
    expect(t.filas()).toBe(0);
    // El alta queda, como la de cualquiera.
    expect(t.sql.exec("SELECT ref FROM altas WHERE cuenta = ?", abrio.cuenta).toArray()).toEqual([{ ref: "gratis:usr_0" }]);
  });

  it("el exporte no dice que ganó: su alta sale como la de cualquiera, también recién abierta", async () => {
    const t = await montar();
    const gana = t.alguien();
    t.avisar(0, gana.cuenta);
    expect((await t.m.gratis(gana.token)).estado).toBe(200);
    expect(t.sql.exec("SELECT ref FROM altas WHERE cuenta = ?", gana.cuenta).toArray()).toEqual([{ ref: "gano:usr_0" }]);
    const altas = t.m.cupos.exportar(true).altas ?? [];
    expect(altas.map((f) => f.ref)).toEqual(expect.arrayContaining(["gratis:usr_0", "gratis:usr_primera"]));
    expect(JSON.stringify(altas)).not.toContain("gano:");
  });

  it("con lo apartado prendido, un día después tampoco queda qué pago fue de qué evento, y lo que ya se mandó no se vuelve a apartar", async () => {
    const t = await montar();
    const cupos = t.m.cupos;
    expect(cupos.usarApartado({ evento: 60, premio: 50, gente: 24, firma: 10, cierres: 4, topeRed: 150_000_000 })).toBe(true);
    const quedan = () => (cupos.apartado?.premiosDe(t.empresa, t.m.hora()) ?? 0) / 50;
    t.sql.exec("CREATE TABLE IF NOT EXISTS pagos_portero (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, estado TEXT NOT NULL)");
    cupos.apartado?.anotar("evt-1", 3, true, t.m.hora(), t.m.hora() + 9 * DIA_MS);
    t.avisar(0, nueva());
    // Dos que salieron, uno que no entró y uno de otra cuenta que dice ser de este evento.
    for (const [hash, cuenta, estado] of [["a", t.empresa, "ok"], ["b", t.empresa, "ok"], ["c", t.empresa, "devuelto"], ["d", nueva(), "ok"]] as const) {
      t.sql.exec("INSERT INTO pagos_portero (hash, cuenta, estado) VALUES (?, ?, ?)", hash, cuenta, estado);
      cupos.apartado?.anotarEnvio(hash, "evt-1", t.m.hora());
    }
    const envios = () => t.sql.exec("SELECT hash FROM envios_empresa").toArray().length;
    t.ganadoras.purgar(t.m.hora());
    expect([quedan(), envios()]).toEqual([1, 4]);
    expect(cupos.exportar(true).envios_empresa).toEqual(Array(4).fill({ evento: "evt-1", ms: t.m.hora() }));
    t.m.mover(8 * DIA_MS);
    t.ganadoras.purgar(t.m.hora());
    expect([quedan(), envios()]).toEqual([1, 0]);
  });

  it("si la tabla no se puede crear, no se anota a nadie y la puerta general es la de siempre", async () => {
    const ganadoras = new Ganadoras(sqlQueFallaEn(/ganadoras/));
    expect([ganadoras.disponible(), ganadoras.gano(nueva(), 1), ganadoras.debe({ evento: "evt-1", puesto: 0 }, nueva(), nueva(), 1n), ganadoras.purgar(1)]).toEqual([false, false, false, null]);
    const m = montarAltas({}, { ganadoras });
    expect((await m.puerta.gratis({ token: m.persona("usr_a").token, ip: IP, cuerpo: {} })).estado).toBe(200);
  });
});

it("el aviso se lee solo con su forma exacta", () => {
  const bien = { evento: "evt-1", puesto: 0, organizadora: nueva(), cuenta: nueva(), monto: "200000000", hasta: 1, mandado: false };
  expect(leerAvisoDeGanadora(bien)).toEqual({ ...bien, monto: 200_000_000n });
  const mal = [{ evento: "E" }, { puesto: -1 }, { puesto: "0" }, { organizadora: "G" }, { cuenta: null }, { monto: "0" }, { monto: "1.5" }, { monto: 5 }, { hasta: 1.5 }, { mandado: "si" }];
  for (const x of [null, [], "x", ...mal.map((c) => ({ ...bien, ...c }))]) expect(leerAvisoDeGanadora(x), JSON.stringify(x)).toBeNull();
});
