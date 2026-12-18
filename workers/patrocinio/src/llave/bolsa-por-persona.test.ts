/**
 * Una bolsa de sorteos por persona (#570): lo de la cuenta de antes (la del proveedor, unida a la persona de la llave) y lo de la
 * llave se leen desde los dos lados, sin mover ninguna fila. El sello con la llave gasta también lo de la cuenta de antes, el sello
 * por el proveedor gasta también lo de la llave, y los dos caminos dicen el mismo número. Las devoluciones vuelven a su fila, o a
 * una nueva del mismo dueño, la misma cuenta y el mismo pagador: nunca se cruzan los dos mundos. El gratis es uno por persona y por
 * mes entre los dos caminos. Quien no está unido ve exactamente lo de antes. Sin red: el proveedor de mentira de las altas.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Administracion } from "../admin";
import { SECRETO_CUPON, montarAltas } from "../altas-prueba";
import { AJUSTE_PAUSA, DIA_MS } from "../config";
import type { Limites } from "../cupos";
import { TECHO_ALTAS_BOLSA_DIA } from "../rutas-altas";
import { Personas } from "./personas";
import { crearTablasDeLlave } from "./tablas-llave";

const persona = (n: number) => `v1:${n.toString(16).padStart(64, "0")}`;
const cuentaC = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const HORA_MS = 3_600_000;
const XLM = 10_000_000;
const LIM_PERSONA: Limites = { maxSellos: 50, maxSorteos: 50, topeGeneral: 8 * XLM, reservaSorteo: 82_000, porSorteos: false };
const LIM_G: Limites = { maxSellos: 50, maxSorteos: 50, topeGeneral: 15 * XLM, reservaSorteo: 82_000, porSorteos: true };
const DICIEMBRE = Date.parse("2026-12-01T04:00:00.000Z");
/** La huella del correo de Ana, la misma en los dos caminos. */
const CORREO_ANA = `c1:${"a".repeat(64)}`;

function montar(env: Record<string, string> = {}) {
  const m = montarAltas({ GRATIS_MES: "1", BIENVENIDA_SORTEOS: "5", ...env });
  crearTablasDeLlave(m.sql);
  let n = 0;
  const hash = () => (++n).toString(16).padStart(64, "0");
  /** Una cuenta de antes: su alta con la cuenta G en el libro y unos sorteos del proveedor. */
  const deAntes = (usuario: string, cuenta: string, sorteos: number, vence?: number) => {
    const t = m.hora();
    m.sql.exec("INSERT OR IGNORE INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES (?, 'cupon', ?, ?, NULL, 'abierta', ?, ?)", usuario, `cupon:x:${usuario}`, cuenta, t, t);
    m.cupos.admitir(cuenta, "cupon", t);
    m.cupos.otorgar({ usuario, cuenta, origen: "cupon", ref: `cupon:h${++n}:${usuario}`, sorteos, dias: 60, ...(vence ? { vence } : {}) }, t);
  };
  /** Sorteos de la llave: de la persona, del portero y sin cuenta. */
  const deLaLlave = (p: string, sorteos: number, vence?: number) =>
    m.cupos.otorgar({ usuario: p, cuenta: null, origen: "cupon", ref: `cupon:l${++n}:${p}`, sorteos, dias: 60, pagador: "portero", ...(vence ? { vence } : {}) }, m.hora());
  const unir = (usuario: string, p: string, cuenta: string | null = null) =>
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'correo', ?)", usuario, p, cuenta, m.hora());
  const conLlave = (p: string, ahora = m.hora()) => {
    const h = hash();
    return { h, r: m.cupos.reservar({ hash: h, cuenta: cuentaC(7), metodo: "seal", estimado: 1_000_000, vence: Math.floor(ahora / 1000) + 240, ganadores: 1, titular: p }, ahora, LIM_PERSONA) };
  };
  const porProveedor = (cuenta: string, ahora = m.hora()) => {
    const h = hash();
    return { h, r: m.cupos.reservar({ hash: h, cuenta, metodo: "seal", estimado: 1_000_000, vence: Math.floor(ahora / 1000) + 240, ganadores: 1 }, ahora, LIM_G) };
  };
  const filas = () =>
    m.sql
      .exec("SELECT usuario, cuenta, origen, pagador, sorteos, usados FROM derechos ORDER BY id")
      .toArray()
      .map((f) => ({ usuario: f.usuario, cuenta: f.cuenta, origen: f.origen, pagador: f.pagador, sorteos: Number(f.sorteos), usados: Number(f.usados) }));
  /** Un sello que entró tarde y falló: se devuelve como lo hace el servicio. */
  const devolverTarde = (h: string, ahora: number) => {
    m.cupos.cerrar(h, "fallo", 100_000);
    return m.cupos.devolverSelloTardio(h, ahora, { ronda: 1, huellaLista: "ab".repeat(32), faltaban: 0, tope: 5 });
  };
  return { m, deAntes, deLaLlave, unir, conLlave, porProveedor, filas, devolverTarde };
}

describe("una bolsa por persona, leída desde los dos lados", () => {
  it("el sello por el proveedor gasta también lo de la llave, los que vencen primero", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 1, e.m.hora() + 10 * DIA_MS);
    e.deAntes("usr_ana", g, 1);
    e.unir("usr_ana", ana, g);
    // Por el proveedor, primero lo que vence primero, el de la llave, y después el de la cuenta de antes.
    expect(e.porProveedor(g).r).toMatchObject({ ok: true });
    expect(e.porProveedor(g).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(e.porProveedor(g).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    // Nada se movió de fila: cada sorteo se gastó donde estaba.
    expect(e.filas().map((f) => [f.usuario, f.cuenta, f.pagador, f.usados])).toEqual([
      [ana, null, "portero", 1],
      ["usr_ana", g, null, 1],
    ]);
  });

  it("el sello con la llave gasta también lo de la cuenta de antes", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deAntes("usr_ana", g, 2);
    e.unir("usr_ana", ana, g);
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    expect(e.filas().map((f) => [f.usuario, f.cuenta, f.pagador, f.usados])).toEqual([["usr_ana", g, null, 2]]);
  });

  it("los dos caminos dicen el mismo número: el estado de la cuenta de antes y el de la llave", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 2);
    e.deAntes("usr_ana", g, 3);
    e.unir("usr_ana", ana, g);
    const google = e.m.persona("usr_ana", g);
    const r = await e.m.estado(google.token);
    expect(r.estado).toBe(200);
    expect((r.cuerpo.sorteos as { quedan: number }).quedan).toBe(5);
    expect(e.m.cupos.quedanDeLaBolsa(ana, e.m.hora()).quedan).toBe(5);
  });

  it("quien no está unido ve exactamente lo de antes: cada camino con lo suyo", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 2);
    e.deAntes("usr_ana", g, 3);
    const google = e.m.persona("usr_ana", g);
    expect(((await e.m.estado(google.token)).cuerpo.sorteos as { quedan: number }).quedan).toBe(3);
    expect(e.m.cupos.quedanDeLaBolsa(ana, e.m.hora()).quedan).toBe(2);
    for (let i = 0; i < 2; i++) expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
    for (let i = 0; i < 3; i++) expect(e.porProveedor(g).r).toMatchObject({ ok: true });
    expect(e.porProveedor(g).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("deshacer la unión deja a cada camino con lo suyo, sin mover nada", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 2);
    e.deAntes("usr_ana", g, 3);
    e.unir("usr_ana", ana, g);
    // Los dos vencen juntos: va primero el más viejo, el de la llave. Y después uno de la cuenta de antes.
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    const antes = e.filas();
    expect(antes.map((f) => f.usados)).toEqual([2, 1]);
    e.m.sql.exec("DELETE FROM uniones");
    expect(e.filas()).toEqual(antes);
    expect(e.m.cupos.quedanDeLaBolsa(ana, e.m.hora()).quedan).toBe(0);
    expect(e.m.cupos.quedanDeLaCuenta(g, e.m.hora()).quedan).toBe(2);
    expect(e.conLlave(ana).r).toMatchObject({ ok: false, motivo: "sin-sorteos" });
  });

  it("una persona con muchas cuentas de antes: la bolsa las cuenta todas sin pasar de 100 valores por consulta", () => {
    const e = montar();
    const ana = persona(1);
    const gs: string[] = [];
    for (let i = 0; i < 60; i++) {
      const g = Keypair.random().publicKey();
      gs.push(g);
      e.deAntes(`usr_${i}`, g, 1);
      e.unir(`usr_${i}`, ana, g);
    }
    // El SQLite de los objetos durables no acepta más de 100 valores en una consulta.
    let mayor = 0;
    const exec = e.m.sql.exec.bind(e.m.sql);
    e.m.sql.exec = (consulta: string, ...enlaces: unknown[]) => {
      mayor = Math.max(mayor, enlaces.length);
      return exec(consulta, ...enlaces);
    };
    expect(e.m.cupos.quedanDeLaBolsa(ana, e.m.hora()).quedan).toBe(60);
    expect(e.m.cupos.quedanDeLaCuenta(gs[59] as string, e.m.hora()).quedan).toBe(60);
    expect(e.conLlave(ana).r).toMatchObject({ ok: true });
    expect(e.porProveedor(gs[0] as string).r).toMatchObject({ ok: true });
    expect(e.m.cupos.quedanDeLaBolsa(ana, e.m.hora()).quedan).toBe(58);
    expect(mayor).toBeLessThanOrEqual(100);
  });

  it("un sello con la llave y uno por el proveedor de la misma persona a la vez: la bolsa nunca da de más", () => {
    for (const primero of ["llave", "proveedor"] as const) {
      const e = montar();
      const ana = persona(1);
      const g = Keypair.random().publicKey();
      e.deAntes("usr_ana", g, 1);
      e.unir("usr_ana", ana, g);
      const a = primero === "llave" ? e.conLlave(ana) : e.porProveedor(g);
      const b = primero === "llave" ? e.porProveedor(g) : e.conLlave(ana);
      expect(a.r, primero).toMatchObject({ ok: true });
      expect(b.r, primero).toMatchObject({ ok: false, motivo: "sin-sorteos" });
      expect(e.filas().map((f) => f.usados)).toEqual([1]);
    }
  });
});

describe("las devoluciones vuelven a su fila, sin cruzar los dos mundos", () => {
  it("la llave sobre una fila de la cuenta de antes, sin vencer: vuelve a esa fila", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deAntes("usr_ana", g, 1);
    e.unir("usr_ana", ana, g);
    const { h, r } = e.conLlave(ana);
    expect(r).toMatchObject({ ok: true });
    expect(e.filas()[0]?.usados).toBe(1);
    e.m.cupos.devolver(h, e.m.hora());
    expect(e.filas()).toEqual([{ usuario: "usr_ana", cuenta: g, origen: "cupon", pagador: null, sorteos: 1, usados: 0 }]);
  });

  it("la llave sobre una fila de la cuenta de antes, vencida: vuelve en una nueva del mismo usuario, la misma cuenta y del proveedor", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const t = e.m.hora();
    e.deAntes("usr_ana", g, 1, t + 2 * HORA_MS);
    e.unir("usr_ana", ana, g);
    const { h } = e.conLlave(ana);
    expect(e.devolverTarde(h, t + 3 * HORA_MS)).toMatchObject({ que: "devuelto", sorteos: 1, aNuevo: 1 });
    expect(e.filas()).toEqual([
      { usuario: "usr_ana", cuenta: g, origen: "cupon", pagador: null, sorteos: 1, usados: 1 },
      { usuario: "usr_ana", cuenta: g, origen: "cupon", pagador: null, sorteos: 1, usados: 0 },
    ]);
  });

  it("el proveedor sobre una fila de la persona, sin vencer: vuelve a esa fila", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 1);
    e.deAntes("usr_ana", g, 1, e.m.hora() + 90 * DIA_MS);
    e.unir("usr_ana", ana, g);
    const { h } = e.porProveedor(g);
    expect(e.filas()[0]).toMatchObject({ usuario: ana, usados: 1 });
    e.m.cupos.devolver(h, e.m.hora());
    expect(e.filas()[0]).toEqual({ usuario: ana, cuenta: null, origen: "cupon", pagador: "portero", sorteos: 1, usados: 0 });
    expect(e.filas()).toHaveLength(2);
  });

  it("el proveedor sobre una fila de la persona, vencida: vuelve en una nueva de la persona, sin cuenta y del portero", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const t = e.m.hora();
    e.deLaLlave(ana, 1, t + 2 * HORA_MS);
    e.deAntes("usr_ana", g, 1, t + 90 * DIA_MS);
    e.unir("usr_ana", ana, g);
    const { h } = e.porProveedor(g);
    expect(e.devolverTarde(h, t + 3 * HORA_MS)).toMatchObject({ que: "devuelto", sorteos: 1, aNuevo: 1 });
    const nuevas = e.filas().slice(2);
    expect(nuevas).toEqual([{ usuario: ana, cuenta: null, origen: "cupon", pagador: "portero", sorteos: 1, usados: 0 }]);
    // Ninguna fila del portero con cuenta, ninguna del proveedor de una persona de la llave.
    for (const f of e.filas()) {
      if (f.pagador === "portero") expect(f.cuenta).toBeNull();
      else expect(String(f.usuario).startsWith("v1:")).toBe(false);
    }
  });

  it("sin la fila de origen, como siempre: lo de la llave a la persona, lo del proveedor a la cuenta", () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const t = e.m.hora();
    e.deLaLlave(ana, 1, t + 2 * HORA_MS);
    e.deAntes("usr_beto", g, 1, t + 2 * HORA_MS);
    const llave = e.conLlave(ana);
    const prov = e.porProveedor(g);
    e.m.sql.exec("DELETE FROM derechos");
    expect(e.devolverTarde(llave.h, t + 3 * HORA_MS)).toMatchObject({ que: "devuelto" });
    expect(e.devolverTarde(prov.h, t + 3 * HORA_MS)).toMatchObject({ que: "devuelto" });
    expect(e.filas().map((f) => [f.usuario, f.cuenta, f.pagador])).toEqual([
      [ana, null, "portero"],
      [`cuenta:${g}`, g, null],
    ]);
  });
});

describe("el gratis del mes es de la persona: uno por mes entre los dos caminos", () => {
  const reglas = { frenos: { dia: 100, hora: 100 }, cerrado: false, topeDelMes: 100, sorteos: 5, dias: 60 };

  it("el regalo de la cuenta de antes cuenta como el primero de la persona, y renueva con la llave el mes siguiente", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const google = e.m.persona("usr_ana", g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    // Lo conciliado: la huella de su correo con su regalo, como lo deja el conciliador.
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_ana', 'gratis:usr_ana', ?)", CORREO_ANA, e.m.hora());
    e.unir("usr_ana", ana, g);
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
    e.m.mover(DICIEMBRE + DIA_MS - e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toMatchObject({ dado: true, renovado: true });
    // Y ese mes ya no hay otro por el proveedor.
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "ya" });
    expect(e.filas().filter((f) => f.origen === "gratis").map((f) => [f.usuario, f.pagador])).toEqual([
      ["usr_ana", null],
      [ana, "portero"],
    ]);
  });

  it("/v1/alta/gratis de una cuenta de antes unida da el de su persona: a su nombre, del portero y uno por mes", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toMatchObject({ dado: true });
    e.deAntes("usr_ana", g, 1);
    e.unir("usr_ana", ana, g);
    const google = e.m.persona("usr_ana", g);
    // Este mes la persona ya lo recibió con la llave.
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "ya" });
    e.m.mover(DICIEMBRE + DIA_MS - e.m.hora());
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado", sorteosSumados: 5 });
    const delMes = e.m.sql.exec("SELECT usuario, cuenta, pagador, ref FROM derechos WHERE substr(ref, 1, 4) = 'mes:'").toArray();
    expect(delMes).toEqual([{ usuario: ana, cuenta: null, pagador: "portero", ref: `mes:2026-12:${ana}` }]);
    // Y con la llave, ese mes ya no hay otro.
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "ya" });
  });

  it("con muchas cuentas de antes unidas, el gratis del mes las mira todas, sin pasar de 100 valores por consulta", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    // La última de 120 cuentas de antes (en el orden de las uniones) recibió su regalo de bienvenida este mes.
    const ultima = "usr_119";
    const google = e.m.persona(ultima, g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    for (let i = 0; i < 120; i++) e.unir(`usr_${String(i).padStart(3, "0")}`, ana);
    let mayor = 0;
    const exec = e.m.sql.exec.bind(e.m.sql);
    e.m.sql.exec = (consulta: string, ...enlaces: unknown[]) => {
      mayor = Math.max(mayor, enlaces.length);
      return exec(consulta, ...enlaces);
    };
    expect(e.m.cupos.usuariosDeAntes(ana)).toHaveLength(120);
    expect(e.m.altas.laPersonaRecibioAlguna(ana)).toBe(true);
    expect(e.m.altas.laPersonaYaRecibio(ana, true, e.m.hora())).toBe(true);
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
    expect(mayor).toBeLessThanOrEqual(100);
  });

  it("unida solo por su cuenta G: el gratis que ya recibió ese usuario este mes cuenta, por los dos caminos", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toMatchObject({ dado: true });
    e.m.mover(DICIEMBRE + DIA_MS - e.m.hora());
    // En diciembre, antes de unirse, Beto recibe su primer regalo por el proveedor con la cuenta G.
    const google = e.m.persona("usr_beto", g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    // La unión no nombra a usr_beto: es la de su cuenta G (`cuenta:G`), y por esa cuenta su sesión llega a la persona.
    e.unir(`cuenta:${g}`, ana, g);
    expect(e.m.cupos.personaUnida({ cuenta: g })).toBe(ana);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "ya" });
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
    expect(e.filas().filter((f) => f.origen === "gratis").map((f) => f.usuario)).toEqual([ana, "usr_beto"]);
  });

  it("unida solo por su cuenta G: el regalo de ese usuario de un mes anterior hace del de este mes una renovación de la persona", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const google = e.m.persona("usr_beto", g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    e.unir(`cuenta:${g}`, ana, g);
    expect(e.m.altas.laPersonaRecibioAlguna(ana)).toBe(true);
    e.m.mover(DICIEMBRE + DIA_MS - e.m.hora());
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado", sorteosSumados: 5 });
    const delMes = e.m.sql.exec("SELECT usuario, cuenta, pagador, ref FROM derechos WHERE substr(ref, 1, 4) = 'mes:'").toArray();
    expect(delMes).toEqual([{ usuario: ana, cuenta: null, pagador: "portero", ref: `mes:2026-12:${ana}` }]);
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
  });

  it("unida solo por su cuenta G: la huella de su correo en el regalo de ese usuario es suya, y renueva con la llave", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const google = e.m.persona("usr_beto", g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    // Lo conciliado: la huella de su correo con el regalo de ese usuario, que llega a la persona solo por su cuenta G.
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_beto', 'gratis:usr_beto', ?)", CORREO_ANA, e.m.hora());
    e.unir(`cuenta:${g}`, ana, g);
    expect(e.m.cupos.usuariosDeAntes(ana)).not.toContain("usr_beto");
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toEqual({ dado: false, motivo: "ya" });
    e.m.mover(DICIEMBRE + DIA_MS - e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toMatchObject({ dado: true, renovado: true });
  });

  it("quien no está unido recibe el gratis de siempre en cada camino", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    const google = e.m.persona("usr_beto", g);
    expect((await e.m.gratis(google.token)).cuerpo).toMatchObject({ regalo: "dado" });
    const personas = new Personas(e.m.sql, e.m.cupos);
    personas.entrar({ persona: ana, huella: CORREO_ANA }, e.m.hora());
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_beto', 'gratis:usr_beto', ?)", `c1:${"b".repeat(64)}`, e.m.hora());
    expect(personas.darRegalo({ persona: ana, huella: CORREO_ANA, ...reglas }, e.m.hora())).toMatchObject({ dado: true });
  });
});

describe("el acceso de una cuenta de antes unida cuenta la bolsa de su persona", () => {
  it("sin alta propia, con sorteos en la bolsa de su persona: tiene acceso, y la cuenta queda en el libro", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 3);
    e.unir("usr_ana", ana);
    const google = e.m.persona("usr_ana", g);
    const r = await e.m.estado(google.token);
    expect(r.cuerpo).toMatchObject({ acceso: "admin", cuenta: g, sorteos: { quedan: 3 } });
    expect(e.m.cupos.estaEnElLibro(g)).toBe(true);
    expect((await e.m.abrir(google.token)).estado).not.toBe(403);
    // Y con la cuenta del proveedor sella con lo de la persona.
    expect(e.porProveedor(g).r).toMatchObject({ ok: true });
  });

  it("el alta por la bolsa pasa por los frenos de siempre: la pausa a mano, el piso de créditos y un techo por día", async () => {
    const altasPorLaBolsa = (e: ReturnType<typeof montar>) => Number(e.m.sql.exec("SELECT COUNT(*) AS n FROM altas WHERE substr(ref, 1, 6) = 'bolsa:'").toArray()[0]?.n);
    // Pausada a mano: ni el estado ni abrir la crean, y abrir no llama a nadie.
    const pausada = montar();
    pausada.deLaLlave(persona(1), 3);
    pausada.unir("usr_ana", persona(1));
    pausada.m.cupos.fijarAjuste(AJUSTE_PAUSA, "1", pausada.m.hora());
    const ana = pausada.m.persona("usr_ana", Keypair.random().publicKey());
    expect((await pausada.m.estado(ana.token)).cuerpo).toMatchObject({ acceso: "ninguno" });
    expect((await pausada.m.abrir(ana.token)).estado).toBe(403);
    expect(altasPorLaBolsa(pausada)).toBe(0);
    // Sin créditos por encima del piso, tampoco.
    const sinCreditos = montar();
    sinCreditos.deLaLlave(persona(1), 3);
    sinCreditos.unir("usr_ana", persona(1));
    sinCreditos.m.pm.creditos = 0;
    const ana2 = sinCreditos.m.persona("usr_ana", Keypair.random().publicKey());
    expect((await sinCreditos.m.estado(ana2.token)).cuerpo).toMatchObject({ acceso: "ninguno" });
    expect((await sinCreditos.m.abrir(ana2.token)).estado).toBe(403);
    expect(altasPorLaBolsa(sinCreditos)).toBe(0);
    // Con el techo del día lleno, la siguiente espera al día que viene.
    const llena = montar();
    for (let i = 0; i < TECHO_ALTAS_BOLSA_DIA; i++) {
      const t = llena.m.hora();
      llena.m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES (?, 'admin', ?, NULL, NULL, 'autorizada', ?, ?)", `usr_${i}`, `bolsa:usr_${i}`, t, t);
    }
    llena.deLaLlave(persona(1), 3);
    llena.unir("usr_ana", persona(1));
    const ana3 = llena.m.persona("usr_ana", Keypair.random().publicKey());
    expect((await llena.m.estado(ana3.token)).cuerpo).toMatchObject({ acceso: "ninguno" });
    llena.m.mover(DIA_MS + 1);
    expect((await llena.m.estado(ana3.token)).cuerpo).toMatchObject({ acceso: "admin" });
  });

  it("sin sorteos en la bolsa, o sin estar unida, como siempre: sin acceso", async () => {
    const e = montar();
    const ana = persona(1);
    e.unir("usr_ana", ana);
    const google = e.m.persona("usr_ana", Keypair.random().publicKey());
    expect((await e.m.estado(google.token)).cuerpo).toMatchObject({ acceso: "ninguno" });
    expect((await e.m.abrir(google.token)).estado).toBe(403);
    const beto = e.m.persona("usr_beto", Keypair.random().publicKey());
    e.deLaLlave(persona(2), 3);
    expect((await e.m.estado(beto.token)).cuerpo).toMatchObject({ acceso: "ninguno" });
  });
});

describe("lo que ve quien opera cuenta la bolsa", () => {
  it("dar o admitir a mano en una cuenta de antes unida dice lo que le queda a la bolsa de su persona", async () => {
    const e = montar();
    const ana = persona(1);
    const g = Keypair.random().publicKey();
    e.deLaLlave(ana, 2);
    e.deAntes("usr_ana", g, 3);
    e.unir("usr_ana", ana, g);
    const admin = new Administracion({ cfg: e.m.cfg, cupos: e.m.cupos, altas: e.m.altas, cuponSecreto: SECRETO_CUPON, red: e.m.red, reloj: e.m.hora, registrar: () => undefined });
    const dado = await admin.atender("derechos-dar", { cuenta: g, sorteos: 1, dias: 30, ref: "evento-de-prueba" });
    expect(dado).toMatchObject({ estado: 200, cuerpo: { ok: true, sorteos: { quedan: 6 } } });
    const admitido = await admin.atender("altas-admitir", { cuenta: g, sorteos: 1, dias: 30, ref: "otra-prueba" });
    expect(admitido).toMatchObject({ estado: 200, cuerpo: { ok: true, sorteos: { quedan: 7 } } });
    expect(e.m.cupos.quedanDeLaCuenta(g, e.m.hora()).quedan).toBe(7);
  });
});
