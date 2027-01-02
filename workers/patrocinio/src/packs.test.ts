import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { tokenDe } from "./altas-prueba";
import { IDS, montarPagos } from "./cobros-prueba";
import { leerConfig, leerPacks } from "./config";
import { Cupos, type Limites } from "./cupos";
import { SELLOS_POR_DIA } from "./eventos";
import { mesa as mesaV3 } from "./eventos-v3-prueba";
import { TABLAS_DE_UNIONES } from "./llave/uniones";
import { DEVOLVER_HASTA_MS } from "./packs";
import { preciosPublicos } from "./rutas-altas";
import { sqlDePrueba } from "./sqlite-prueba";

/** Los packs de eventos: cómo se escriben, cómo se compran en dólares digitales y el tope de sorteos entre todos sus eventos. */

const H = 3_600_000;
const DIA = 24 * H;
const T0 = Date.UTC(2027, 0, 2, 23, 0, 0);
const LIM: Limites = { maxSellos: 1_000, maxSorteos: 1_000, topeGeneral: 1e12, reservaSorteo: 1_000, porSorteos: true, evento: { porDia: SELLOS_POR_DIA } };
const ANA = `v1:${"a".repeat(64)}`;

let n = 0;
const hash = () => (++n).toString(16).padStart(64, "0");

function mesa(pack = { eventos: 10, sorteos: 40, dias: 365 }) {
  const sql = sqlDePrueba();
  const c = new Cupos(sql);
  for (const [, q] of TABLAS_DE_UNIONES) sql.exec(q);
  const darPack = (orden = "PACK0001", dias = pack.dias, ahora = T0 - H) => {
    c.packs.crear();
    c.otorgar({ usuario: ANA, cuenta: null, origen: "paquete", ref: `orden:${orden}`, sorteos: pack.eventos, dias, pagador: "portero" }, ahora);
    c.packs.nacer(`orden:${orden}`, orden, pack.sorteos);
  };
  const dar = (sorteos: number, dias: number, ahora = T0 - H) => c.otorgar({ usuario: ANA, cuenta: null, origen: "gratis", ref: `r:${hash()}`, sorteos, dias, pagador: "portero" }, ahora);
  const sellar = (ahora: number, x: { hash?: string; ganadores?: number } = {}) =>
    c.reservar({ hash: x.hash ?? hash(), cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado: 1_000, vence: Math.floor(ahora / 1000) + 60, ganadores: x.ganadores ?? 1, titular: ANA }, ahora, LIM);
  const quedan = (ahora: number) => c.quedanDeLaBolsa(ANA, ahora).quedan;
  const pack_ = (ahora: number) => c.packsDe({ persona: ANA }, ahora);
  const evento = (ahora: number) => c.eventoDe({ cuenta: "", titular: ANA }, ahora, LIM);
  /** Hace `cuantos` sorteos, de a ocho por noche. Devuelve cuándo terminó. */
  const gastar = (cuantos: number) => {
    for (let i = 0; i < cuantos; i++) {
      const ahora = T0 + Math.floor(i / 8) * DIA + (i % 8) * 60_000;
      if (!sellar(ahora).ok) throw new Error(`el sorteo ${i + 1} no entró`);
    }
    return T0 + Math.floor((cuantos - 1) / 8) * DIA + 10 * 60_000;
  };
  return { sql, c, darPack, dar, sellar, quedan, packs: pack_, evento, gastar };
}

describe("cómo se escriben los packs", () => {
  it("lee los eventos, los sorteos, los días y el precio", () => {
    expect(leerPacks("eventos10:4.49:10:40:365")).toEqual([{ id: "eventos10", usdc: "4.49", monto: 44_900_000, sorteos: 10, tope: 40, dias: 365 }]);
    expect(leerPacks("eventos10:4.49:10:40:365, eventos3:1.5:3:12:90")?.map((p) => p.id)).toEqual(["eventos10", "eventos3"]);
  });

  it.each([
    ["sin un campo", "eventos10:4.49:10:40"],
    ["el id no dice los eventos", "eventos10:4.49:12:40:365"],
    ["otro id", "pack:4.49:10:40:365"],
    ["con coma decimal", "eventos10:4,49:10:40:365"],
    ["gratis", "eventos10:0:10:40:365"],
    ["menos sorteos que eventos", "eventos10:4.49:10:9:365"],
    ["más de ocho por evento", "eventos10:4.49:10:81:365"],
    ["sin los días", "eventos10:4.49:10:40:"],
    ["días con signo", "eventos10:4.49:10:40:-1"],
    ["un cero de más", "eventos10:4.49:10:40:00"],
    ["más días que el máximo", "eventos10:4.49:10:40:9999"],
    ["repetido", "eventos10:4.49:10:40:365,eventos10:5:10:40:365"],
    ["uno bien y uno mal", "eventos10:4.49:10:40:365,eventos3"],
  ])("rechaza todo: %s", (_que, texto) => expect(leerPacks(texto)).toBeNull());

  it("con 0 días, no vence", () => {
    expect(leerPacks("eventos10:4.49:10:40:0")).toMatchObject([{ id: "eventos10", tope: 40, dias: 0 }]);
  });

  const ENV = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app", EVENTO_CUENTA_UNO: "1" };
  it("mal escritos, o sin la regla del evento, no se venden y se anota", () => {
    expect(leerConfig({ ...ENV, PACKS: "eventos10:4.49:10:40:365" }).packs).toHaveLength(1);
    for (const env of [{ ...ENV, PACKS: "eventos10" }, { ...ENV, EVENTO_CUENTA_UNO: "0", PACKS: "eventos10:4.49:10:40:365" }]) {
      const cfg = leerConfig(env);
      expect(cfg.packs).toEqual([]);
      expect(cfg.faltaAltas).toContain("packs");
    }
  });

  it("sin la variable, la lista de precios es la de siempre, sin un campo más", () => {
    const con = preciosPublicos(leerConfig({ ...ENV, PACKS: "eventos10:4.49:10:40:365" }));
    const sin = preciosPublicos(leerConfig(ENV));
    expect(con).toEqual({ ...sin, packs: [{ id: "eventos10", eventos: 10, sorteos: 40, dias: 365, usdc: "4.49" }] });
    expect(Object.keys(sin)).not.toContain("packs");
    expect(leerConfig(ENV).faltaAltas).not.toContain("packs");
  });
});

describe("el tope de sorteos del pack", () => {
  it("entran 40 justos, el 41 no, y el pack queda usado aunque le sobren eventos", () => {
    const m = mesa();
    m.darPack();
    const fin = m.gastar(40);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM packs_sorteos").toArray()[0]?.n).toBe(40);
    // Cinco noches de ocho: gastó 5 eventos de los 10, y no le queda ninguno.
    expect(m.sql.exec("SELECT SUM(cuantos) AS n FROM consumos").toArray()[0]?.n).toBe(5);
    expect(m.quedan(fin)).toBe(0);
    expect(m.sellar(fin + DIA)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("el 41 tampoco entra en el evento que sigue abierto, ni de cortesía", () => {
    const m = mesa({ eventos: 10, sorteos: 12, dias: 365 });
    m.darPack();
    const fin = m.gastar(12);
    expect(m.evento(fin)?.abierto).toMatchObject({ lleva: 4, quedan: 0 });
    expect(m.evento(fin)?.cortesia).toBe(0);
    expect(m.sellar(fin)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("lleno el pack, el sorteo que sigue sale de otro derecho, y abre otro evento", () => {
    const m = mesa({ eventos: 10, sorteos: 12, dias: 365 });
    m.darPack();
    const fin = m.gastar(12);
    m.dar(1, 30, fin);
    expect(m.sellar(fin).ok).toBe(true);
    expect(m.sellar(fin).ok).toBe(true);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM packs_sorteos").toArray()[0]?.n).toBe(12);
  });

  it("dos sorteos a la vez cuando queda uno: entra uno solo", () => {
    const m = mesa({ eventos: 2, sorteos: 9, dias: 365 });
    m.darPack();
    m.gastar(8);
    const res = [m.sellar(T0 + DIA), m.sellar(T0 + DIA)];
    expect(res.map((r) => r.ok)).toEqual([true, false]);
  });

  it("nunca dice más eventos que los sorteos que quedan, y es el mismo número en todos lados", () => {
    const m = mesa({ eventos: 10, sorteos: 11, dias: 365 });
    m.darPack();
    expect(m.quedan(T0)).toBe(10);
    const fin = m.gastar(8);
    expect(m.quedan(fin)).toBe(3);
    expect(m.packs(fin)).toEqual([{ eventos: 3, sorteos: 3, vence: T0 - H + 365 * DIA }]);
    expect(m.c.quedan({ usuario: ANA }, fin, "portero").quedan).toBe(3);
  });

  it("el evento que trae un pack dice cuántos sorteos más entran", () => {
    const m = mesa({ eventos: 2, sorteos: 5, dias: 365 });
    m.darPack();
    m.sellar(T0);
    expect(m.evento(T0)?.abierto).toMatchObject({ lleva: 1, quedan: 4 });
  });

  it("el que abrió lo gratis y un pack solo agrandó sigue abierto, aunque ese pack se llene", () => {
    const m = mesa({ eventos: 2, sorteos: 1, dias: 365 });
    m.darPack();
    m.dar(1, 20);
    expect(m.sellar(T0).ok).toBe(true);
    expect(m.sellar(T0, { ganadores: 60 }).ok).toBe(true);
    expect(m.packs(T0)).toEqual([]);
    expect(m.evento(T0)?.abierto).toMatchObject({ lleva: 2, quedan: expect.any(Number) });
    expect(m.evento(T0)?.abierto?.quedan).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) expect(m.sellar(T0).ok).toBe(true);
    expect(m.sql.exec("SELECT SUM(cuantos) AS n FROM consumos").toArray()).toEqual([{ n: 2 }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM packs_sorteos").toArray()).toEqual([{ n: 1 }]);
  });

  it("un sello que no salió, o que el contrato rechazó, devuelve su lugar en el pack", () => {
    const m = mesa({ eventos: 2, sorteos: 2, dias: 365 });
    m.darPack();
    const [a, b, c] = [hash(), hash(), hash()];
    m.sellar(T0, { hash: a });
    m.sellar(T0, { hash: b });
    expect(m.sellar(T0).ok).toBe(false);
    m.c.devolver(b, T0);
    expect(m.quedan(T0)).toBe(1);
    expect(m.sellar(T0, { hash: c }).ok).toBe(true);
    m.c.cerrar(c, "fallo", 10);
    expect(m.sellar(T0).ok).toBe(true);
    expect(m.sellar(T0).ok).toBe(false);
    // Devuelto todo, el pack vuelve a estar entero.
    for (const { hash: h } of m.sql.exec("SELECT hash FROM uso WHERE estado = 'reservado'").toArray()) m.c.devolver(String(h), T0);
    m.c.devolverSelloTardio(c, T0, { ronda: 1, huellaLista: "x", faltaban: 1, tope: 9 });
    expect(m.quedan(T0)).toBe(2);
    expect(m.sql.exec("SELECT usados FROM derechos").toArray()).toEqual([{ usados: 0 }]);
  });

  it("gasta primero lo que vence antes: lo gratis del mes y recién después el pack", () => {
    const m = mesa();
    m.darPack();
    m.dar(1, 20);
    m.sellar(T0);
    expect(m.packs(T0)).toEqual([{ eventos: 10, sorteos: 40, vence: T0 - H + 365 * DIA }]);
    m.sellar(T0 + DIA);
    expect(m.packs(T0 + DIA)).toEqual([{ eventos: 9, sorteos: 39, vence: T0 - H + 365 * DIA }]);
  });

  it("dos packs: se gasta el que vence antes, y lleno ese sigue el otro", () => {
    const m = mesa({ eventos: 2, sorteos: 2, dias: 365 });
    m.darPack("PACK0002", 365);
    m.darPack("PACK0001", 30);
    for (let i = 0; i < 4; i++) expect(m.sellar(T0 + i * 60_000).ok).toBe(true);
    expect(m.sellar(T0 + 5 * 60_000).ok).toBe(false);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM packs_sorteos GROUP BY derecho").toArray()).toEqual([{ n: 2 }, { n: 2 }]);
  });

  it("el pack que venció no da nada más", () => {
    const m = mesa();
    m.darPack();
    expect(m.sellar(T0 + 364 * DIA).ok).toBe(true);
    expect(m.sellar(T0 + 365 * DIA)).toMatchObject({ ok: false, motivo: "sin-sorteos", vencieron: 9 });
    expect(m.packs(T0 + 365 * DIA)).toEqual([]);
  });

  it("el que no vence sirve a los años, y nunca muestra la fecha con que se guarda", () => {
    const m = mesa({ eventos: 2, sorteos: 40, dias: 0 });
    m.darPack();
    expect(m.packs(T0)).toEqual([{ eventos: 2, sorteos: 40, vence: null }]);
    expect(m.c.packs.deLaOrden("PACK0001")).toEqual({ eventos: 2, sorteos: 40, vence: null });
    expect(m.c.quedanDeLaBolsa(ANA, T0)).toEqual({ quedan: 2, proximoVence: null, vencieron: 0 });
    expect(m.c.quedan({ usuario: ANA }, T0, "portero")).toEqual({ quedan: 2, proximoVence: null, vencieron: 0 });
    expect(m.sellar(T0 + 20 * 365 * DIA).ok).toBe(true);
    expect(m.quedan(T0 + 20 * 365 * DIA)).toBe(1);
  });

  it("lo gratis del mes se gasta antes que el que no vence, sigue venciendo y es el que dice la fecha", () => {
    const m = mesa({ eventos: 10, sorteos: 40, dias: 0 });
    m.darPack();
    m.dar(2, 20);
    expect(m.c.quedanDeLaBolsa(ANA, T0)).toMatchObject({ quedan: 12, proximoVence: { fecha: T0 - H + 20 * DIA, cuantos: 2 } });
    m.sellar(T0);
    expect(m.packs(T0)).toEqual([{ eventos: 10, sorteos: 40, vence: null }]);
    expect(m.c.quedanDeLaBolsa(ANA, T0 + 21 * DIA)).toEqual({ quedan: 10, proximoVence: null, vencieron: 1 });
  });

  it("sin vencer es solo lo comprado: a lo demás, 0 días se le rechaza como siempre", () => {
    expect(() => mesa().dar(1, 0)).toThrow("derecho-cantidad");
  });

  it("el que no vence también se quita para devolver, y después no da nada", () => {
    const m = mesa({ eventos: 10, sorteos: 40, dias: 0 });
    m.darPack();
    expect(m.c.packs.quitar("PACK0001", "devolucion", T0)).toEqual({ ok: true, repetido: false });
    expect(m.quedan(T0 + DIA)).toBe(0);
    expect(m.c.packs.deLaOrden("PACK0001")).toMatchObject({ eventos: 0, vence: T0 });
  });

  it("por el proveedor un pack no se gasta: ni suyo, ni de la persona a la que está unida su cuenta. Con la huella, sí", () => {
    const m = mesa();
    const g = Keypair.random().publicKey();
    m.c.packs.crear();
    m.c.otorgar({ usuario: "ana", cuenta: g, origen: "paquete", ref: "orden:PACK0009", sorteos: 2, dias: 365 }, T0 - H);
    m.c.packs.nacer("orden:PACK0009", "PACK0009", 3);
    const sellar = (ahora: number) => m.c.reservar({ hash: hash(), cuenta: g, metodo: "seal", estimado: 1_000, vence: Math.floor(ahora / 1000) + 60, ganadores: 1 }, ahora, LIM);
    expect(sellar(T0)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect([m.c.quedanDeLaCuenta(g, T0).quedan, m.c.packsDe({ usuario: "ana", cuenta: g }, T0)[0]?.sorteos]).toEqual([0, 3]);

    // La cuenta de antes de Ana, unida a su huella, con un pack y dos de regalo.
    const u = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('de-antes', ?, ?, 'gmail', ?)", ANA, u, T0 - H);
    m.darPack();
    m.dar(1, 365);
    const porElProveedor = (ahora: number) => m.c.reservar({ hash: hash(), cuenta: u, metodo: "seal", estimado: 1_000, vence: Math.floor(ahora / 1000) + 60, ganadores: 1 }, ahora, LIM);
    expect([m.c.quedanDeLaCuenta(u, T0).quedan, m.quedan(T0)]).toEqual([1, 11]);
    // El evento lo abre el pack, con la huella: por el proveedor no se entra ahí. Abre otro con lo regalado.
    m.sql.exec("UPDATE derechos SET vence = vence + 1 WHERE origen = 'gratis'");
    expect([m.sellar(T0).ok, m.packs(T0)[0]?.sorteos]).toEqual([true, 39]);
    expect(m.c.eventoDe({ cuenta: u, titular: null }, T0, LIM)?.abierto).toBeNull();
    expect([porElProveedor(T0 + 1_000).ok, m.packs(T0)[0]?.sorteos, m.c.quedanDeLaCuenta(u, T0).quedan]).toEqual([true, 39, 0]);
    expect(porElProveedor(T0 + DIA)).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(m.sellar(T0 + DIA).ok).toBe(true);
  });

  it("sin haber vendido ninguno, no hay tablas de packs ni nada suyo en el exporte", () => {
    const sql = sqlDePrueba();
    const c = new Cupos(sql);
    expect(sql.exec("SELECT name FROM sqlite_master WHERE name LIKE 'packs%'").toArray()).toEqual([]);
    expect(Object.keys(c.exportar(true)).filter((t) => t.startsWith("packs"))).toEqual([]);
  });
});

describe("un evento del contrato v3 y los packs", () => {
  const conPack = async (gratis: number, tope: number) => {
    const m = await mesaV3();
    const ana = m.admitida(gratis);
    m.cupos.packs.crear();
    m.cupos.otorgar({ usuario: "ana-v3", cuenta: ana.publicKey(), origen: "paquete", ref: "orden:PACKV300", sorteos: 1, dias: 365 }, m.m.ahora);
    m.cupos.packs.nacer("orden:PACKV300", "PACKV300", tope);
    m.sql.exec("UPDATE derechos SET vence = vence + 1000000000 WHERE ref = 'orden:PACKV300'");
    return { m, n: m.noche(ana) };
  };

  it("el que abrió otro derecho y un pack solo agrandó sigue recibiendo sellos, aunque ese pack se llene", async () => {
    const { m, n } = await conPack(1, 2);
    const van = [];
    for (const hacer of [() => n.abrir(1), () => n.sellar(2, 51), () => n.sellar(3), () => n.sellar(4)]) {
      van.push((await hacer()).estado);
      await m.cerrarTodo();
    }
    expect([van, Number(m.sql.exec("SELECT COUNT(*) AS n FROM packs_sorteos").toArray()[0]?.n)]).toEqual([[200, 200, 200, 200], 2]);
  });

  it("el que abrió un pack termina con su tope", async () => {
    const { m, n } = await conPack(0, 2);
    const van = [];
    for (const hacer of [() => n.abrir(1), () => n.sellar(2), () => n.sellar(3)]) {
      van.push((await hacer()).estado);
      await m.cerrarTodo();
    }
    expect(van).toEqual([200, 200, 402]);
  });
});

describe("el pack en dólares digitales", () => {
  const PACKS = "eventos10:4.49:10:40:365";
  const montar = () => {
    const m = montarPagos({ PRECIOS: "sorteo:1:1:365", EVENTO_CUENTA_UNO: "1", PACKS }, { porUnidad: true });
    m.persona("ana");
    return m;
  };

  it("se paga con la orden de siempre y da sus 10 eventos con su tope, una sola vez", async () => {
    const m = montar();
    const r = await m.orden(tokenDe("ana"), "eventos10");
    expect(r.cuerpo).toMatchObject({ orden: { id: IDS[0], producto: "eventos10", usdc: "4.49", sorteos: 10 } });
    m.h.sumar({ monto: "4.4900000", nota: `tk:o:${IDS[0]}` }, { monto: "4.4900000", nota: `tk:o:${IDS[0]}` });
    expect((await m.pago(tokenDe("ana"), IDS[0])).cuerpo).toMatchObject({ pagada: true });
    // Son suyos, y se gastan con la huella: con la cuenta del proveedor no figuran entre los que puede usar.
    expect(m.cupos.packsDe({ usuario: "ana", cuenta: null }, m.hora())).toMatchObject([{ eventos: 10, sorteos: 40 }]);
    expect(m.sql.exec("SELECT orden, sorteos FROM packs").toArray()).toEqual([{ orden: IDS[0], sorteos: 40 }]);
    // El pago repetido no da otro: queda suelto, para devolverlo.
    expect(m.sueltos()).toMatchObject([{ motivo: "repetido" }]);
  });

  it("la orden guarda el tope con que nació, aunque después cambie la variable", async () => {
    const m = montar();
    await m.orden(tokenDe("ana"), "eventos10");
    expect(m.cupos.packs.topeDe(IDS[0] as string)).toBe(40);
  });

  it("sin la variable, ese producto no existe", async () => {
    const m = montarPagos({ EVENTO_CUENTA_UNO: "1" });
    m.persona("ana");
    expect(await m.orden(tokenDe("ana"), "eventos10")).toEqual({ estado: 400, cuerpo: { motivo: "producto" } });
  });

  it("se quita sin usar y dentro de los 7 días, con cuánto hay que devolver y su línea en el registro", async () => {
    const m = montar();
    await m.orden(tokenDe("ana"), "eventos10");
    m.h.sumar({ monto: "4.4900000", nota: `tk:o:${IDS[0]}` });
    await m.pago(tokenDe("ana"), IDS[0]);
    const quitar = (orden: unknown = IDS[0], ref: unknown = "devolucion-1") => m.admin.atender("packs-quitar", { orden, ref });
    expect((await quitar(IDS[0], "")).estado).toBe(400);
    expect((await quitar("ZZZZZZZZ")).estado).toBe(404);
    expect(await quitar()).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false, devolver: "4.49", moneda: "USDC" } });
    expect(await quitar()).toMatchObject({ cuerpo: { repetido: true } });
    expect(m.adminAnotadoDe("admin-pack")).toEqual([["admin-pack", { accion: "quitado", producto: "eventos10" }]]);
    expect(m.cupos.quedan({ usuario: "ana" }, m.hora()).quedan).toBe(0);
  });

  it("no se quita si ya se hizo un sorteo, ni pasados los 7 días, ni sin pagar", async () => {
    const m = montar();
    const quitar = () => m.admin.atender("packs-quitar", { orden: IDS[0], ref: "x" });
    await m.orden(tokenDe("ana"), "eventos10");
    expect(await quitar()).toEqual({ estado: 409, cuerpo: { motivo: "sin-pack" } });
    m.h.sumar({ monto: "4.4900000", nota: `tk:o:${IDS[0]}` });
    await m.pago(tokenDe("ana"), IDS[0]);
    const derecho = Number(m.sql.exec("SELECT id FROM derechos").toArray()[0]?.id);
    const h = hash();
    m.cupos.packs.ocupar(h, [derecho], m.hora());
    expect(await quitar()).toEqual({ estado: 409, cuerpo: { motivo: "usado" } });
    m.cupos.packs.soltar(h);
    m.mover(DEVOLVER_HASTA_MS + 1);
    expect(await quitar()).toEqual({ estado: 409, cuerpo: { motivo: "fuera-de-plazo" } });
  });
});
