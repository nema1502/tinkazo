import { describe, expect, it } from "vitest";
import type { RenglonLeido } from "../../../../src/contrato-contacto";
import { Cupos } from "../cupos";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { type QuienEntro, RECIEN_LLEGA_MS, borrarContacto, cifrar, contactosListos, descifrar, guardarContacto, juntarNovedades, listarContactos, llaveDeContactos, nombreDelToken, novedadesDe } from "./contactos";
import { Personas, huellaDeCorreo } from "./personas";
import { crearTablasDeLlave, exportarTablasDeLlave } from "./tablas-llave";

/** El nombre y el correo de quien organiza: qué se guarda, cómo queda en la base, quién lo lee y qué pasa al borrarlo. */

const SECRETO = "c".repeat(32);
const T = Date.UTC(2026, 11, 25, 12, 0, 0);
const ANA = `v1:${"a".repeat(64)}`, BETO = `v1:${"b".repeat(64)}`;
const DE_ANA = "Ana.Flores@example.org", DE_BETO = "beto@example.org";
const LEIDO: RenglonLeido = { version: "1", idioma: "es", aparato: "celular", novedades: false };

function montar() {
  const sql = sqlDePrueba(), cupos = new Cupos(sql), eventos: unknown[] = [];
  crearTablasDeLlave(sql);
  const d = { sql, secreto: SECRETO, registrar: (e: string, x?: unknown) => void eventos.push([e, x]) };
  const entra = async (q: Partial<QuienEntro> = {}, ahora = T) => {
    const quien = { persona: ANA, correo: DE_ANA, nombre: "Ana Flores", leido: LEIDO, ...q };
    new Personas(sql, cupos).entrar({ persona: quien.persona, huella: await huellaDeCorreo(quien.correo, SECRETO) }, ahora);
    return guardarContacto(d, quien, ahora);
  };
  const lista = async (datos: unknown = {}) => (await listarContactos(d, datos)).cuerpo as { contactos: Array<Record<string, unknown>>; siguiente: number | null; personas: number };
  const filas = () => sql.exec("SELECT * FROM contactos ORDER BY id").toArray();
  return { sql, d, eventos, entra, lista, filas };
}

describe("el cifrado", () => {
  it("vuelve lo mismo, nunca sale igual dos veces, y no se lee con otra llave, como otro campo ni cambiado", async () => {
    const llave = await llaveDeContactos(SECRETO), uno = await cifrar(llave, "nombre", "Ana Ñuflo 🦙"), dos = await cifrar(llave, "nombre", "Ana Ñuflo 🦙");
    expect(uno).not.toBe(dos);
    expect(uno).toMatch(/^k1\./);
    expect(await descifrar(llave, "nombre", uno)).toBe("Ana Ñuflo 🦙");
    expect(await descifrar(llave, "correo", uno)).toBeNull();
    expect(await descifrar(await llaveDeContactos("d".repeat(32)), "nombre", uno)).toBeNull();
    for (const roto of [null, "", "k1", "k1.a.b", uno.replace("k1.", "k2."), `${uno}.x`, `${uno.slice(0, -6)}AAAAA=`]) expect(await descifrar(llave, "nombre", roto), String(roto)).toBeNull();
    await expect(llaveDeContactos("corto")).rejects.toThrow("contactos-secreto");
  });

  it("el nombre sale del token de Google en una sola línea, y sin nombre es null", () => {
    const token = (o: unknown) => `x.${Buffer.from(JSON.stringify(o)).toString("base64url")}.y`;
    expect(nombreDelToken(token({ name: "  Ana\n Ñuflo  " }))).toBe("Ana Ñuflo");
    for (const sin of [token({}), token({ name: 3 }), token({ name: " " }), token(null), "x", "x.%%%.y"]) expect(nombreDelToken(sin), sin).toBeNull();
  });
});

describe("guardar a quien entra", () => {
  it("la primera vez es un alta. Después cambian el idioma, el aparato y la última vez, y no la primera", async () => {
    const m = montar();
    expect(await m.entra()).toEqual({ nombre: "Ana Flores", correo: DE_ANA, aparato: "celular", van: 1 });
    expect(await m.entra({ leido: { ...LEIDO, idioma: "en", aparato: "compu" } }, T + 5_000)).toBeNull();
    const { contactos } = await m.lista(), iso = (ms: number) => new Date(ms).toISOString();
    expect(contactos).toEqual([{ nombre: "Ana Flores", correo: DE_ANA, idioma: "en", aparato: "compu", entro: iso(T), guardado: iso(T), ultimo: iso(T + 5_000), preparaSuAparato: false, novedades: null }]);
  });

  it("la base sola no dice ni el nombre ni el correo, y al exporte van igual de cifrados", async () => {
    const m = montar();
    await m.entra();
    const exporte = exportarTablasDeLlave(m.sql, true).tablas.contactos;
    expect(exporte).toHaveLength(1);
    // Lo cifrado son letras al azar: tres seguidas salen solas de vez en cuando, y por eso se buscan los datos enteros.
    for (const guardado of [m.filas(), exporte]) expect(JSON.stringify(guardado)).not.toMatch(/ana@|ana[. ]flores|flores|example/iu);
  });

  it("un código no trae nombre: queda el que ya estaba", async () => {
    const m = montar();
    await m.entra();
    await m.entra({ nombre: null }, T + 1);
    expect((await m.lista()).contactos[0]?.nombre).toBe("Ana Flores");
  });

  it("con otro correo es la misma persona, no otra: una sola fila y sin otra alta, aunque vaya y vuelva", async () => {
    const m = montar();
    await m.entra({ leido: { ...LEIDO, novedades: true } });
    for (const correo of ["ana.nueva@example.org", DE_ANA]) expect(await m.entra({ correo }, T + 1), correo).toBeNull();
    expect((await m.lista()).contactos).toMatchObject([{ correo: DE_ANA, novedades: { desde: new Date(T).toISOString(), frase: "1" } }]);
    // Y el mismo correo en otra cuenta tampoco es otra persona a quien escribirle.
    await m.entra({ persona: BETO, correo: DE_BETO }, T + 2);
    expect(await m.entra({ persona: BETO, correo: DE_ANA }, T + 3)).toBeNull();
    expect(m.filas()).toHaveLength(1);
  });

  it("un correo que pasó a otra persona empieza de cero: no hereda el nombre, el sí a las novedades ni desde cuándo", async () => {
    const m = montar();
    await m.entra({ leido: { ...LEIDO, novedades: true } });
    expect(await m.entra({ persona: BETO, nombre: null }, T + 1)).toMatchObject({ correo: DE_ANA, van: 1 });
    expect((await m.lista()).contactos).toMatchObject([{ nombre: null, guardado: new Date(T + 1).toISOString(), novedades: null }]);
    expect(novedadesDe(m.sql, ANA, T)).toEqual({ guardado: false, novedades: false });
  });

  it("quien ya usaba Tinkazo queda guardada y no se avisa como alguien nuevo", async () => {
    const m = montar();
    new Personas(m.sql, new Cupos(m.sql)).entrar({ persona: ANA, huella: null }, T - RECIEN_LLEGA_MS);
    expect(await m.entra()).toBeNull();
    expect((await m.lista()).contactos).toHaveLength(1);
  });

  it("un correo de una empresa que hoy usa otra persona empieza de cero también si entra por la otra puerta, en los dos sentidos", async () => {
    const m = montar(), si = { ...LEIDO, novedades: true };
    await m.entra({ leido: si });
    await guardarContacto(m.d, { persona: null, usuario: "usuario-2", correo: DE_ANA, nombre: null, leido: LEIDO }, T + 1);
    expect((await m.lista()).contactos).toMatchObject([{ nombre: null, novedades: null }]);
    expect(novedadesDe(m.sql, ANA, T + 1)).toEqual({ guardado: false, novedades: false });
    novedadesDe(m.sql, "usuario-2", T + 2, { novedades: true, frase: "1" }, "usuario");
    await m.entra({ persona: BETO, nombre: "Beto" }, T + 3);
    expect((await m.lista()).contactos).toMatchObject([{ nombre: "Beto", novedades: null }]);
    expect(m.filas()).toHaveLength(1);
  });

  it("por la otra puerta es la misma si el correo es de Gmail, que no cambia de manos, o si sus dos cuentas están unidas", async () => {
    for (const correo of ["ana.flores.prueba@gmail.com", DE_ANA]) {
      const m = montar();
      await m.entra({ correo, leido: { ...LEIDO, novedades: true } });
      if (correo === DE_ANA) m.sql.exec("INSERT INTO uniones (usuario, persona, via, creado) VALUES ('usuario-1', ?, 'a-mano', ?)", ANA, T);
      await guardarContacto(m.d, { persona: null, usuario: "usuario-1", correo, nombre: null, leido: LEIDO }, T + 1);
      expect((await m.lista()).contactos, correo).toMatchObject([{ nombre: "Ana Flores", novedades: { frase: "1" } }]);
      expect(m.filas(), correo).toHaveLength(1);
    }
  });

  it("quien usaba Tinkazo con su cuenta del proveedor y hoy entra con Google por primera vez tampoco es alguien nuevo", async () => {
    const m = montar();
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, estado, creada, actualizada) VALUES ('usuario-1', 'gratis', 'r', 'dada', ?, ?)", T - RECIEN_LLEGA_MS, T);
    m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, creado) VALUES (?, 'usuario-1', ?)", await huellaDeCorreo(DE_ANA, SECRETO), T);
    expect(await m.entra()).toBeNull();
    expect((await m.lista()).contactos).toHaveLength(1);
    expect(await m.entra({ persona: BETO, correo: DE_BETO })).toMatchObject({ correo: DE_BETO });
  });

  it("un correo sin forma, o larguísimo, no se guarda", async () => {
    const m = montar();
    for (const correo of ["ana", `${"a".repeat(250)}@example.org`]) expect(await guardarContacto(m.d, { persona: ANA, correo, nombre: null, leido: LEIDO }, T), correo).toBeNull();
    expect(m.filas()).toEqual([]);
  });

  it("la tabla nace sola en un almacén de antes, sin tocar lo que ya había", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sql.exec("DROP TABLE contactos");
    sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, 1, 1)", ANA);
    expect(contactosListos(crearTablasDeLlave(sql))).toBe(true);
    expect(sql.exec("SELECT COUNT(*) AS n FROM contactos").toArray()).toEqual([{ n: 0 }]);
    expect(sql.exec("SELECT persona FROM personas").toArray()).toEqual([{ persona: ANA }]);
  });

  it("sin su tabla lo demás de la llave sigue", () => {
    const t = crearTablasDeLlave(sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS contactos/));
    expect(t).toMatchObject({ sinLlaves: false, sinCierre: false, faltan: ["contactos", "contactos_persona", "contactos_usuario", "contactos_pendientes"] });
    expect(contactosListos(t)).toBe(false);
  });
});

describe("las novedades", () => {
  it("piden su sí: queda cuándo lo dijo y con qué frase. Entrar otra vez sin marcar no lo apaga, ni marcar de nuevo cambia la fecha", async () => {
    const m = montar();
    await m.entra();
    expect(novedadesDe(m.sql, ANA, T)).toEqual({ guardado: true, novedades: false });
    await m.entra({ leido: { ...LEIDO, novedades: true } }, T + 1);
    await m.entra({}, T + 2);
    await m.entra({ leido: { ...LEIDO, novedades: true } }, T + 3);
    expect((await m.lista()).contactos[0]?.novedades).toEqual({ desde: new Date(T + 1).toISOString(), frase: "1" });
  });

  it("desde Tu cuenta se apagan y se prenden. Quien no está guardada no tiene nada que cambiar", async () => {
    const m = montar();
    await m.entra({ leido: { ...LEIDO, novedades: true } });
    expect(novedadesDe(m.sql, ANA, T + 1, { novedades: false, frase: "1" })).toEqual({ guardado: true, novedades: false });
    expect(m.filas()[0]).toMatchObject({ novedades: null, frase: null, apagado: T + 1 });
    expect(novedadesDe(m.sql, ANA, T + 2, { novedades: true, frase: "1" })).toEqual({ guardado: true, novedades: true });
    expect(m.filas()[0]).toMatchObject({ novedades: T + 2, frase: "1", apagado: null });
    expect(novedadesDe(m.sql, BETO, T, { novedades: true, frase: "1" })).toEqual({ guardado: false, novedades: false });
  });

  it("desde su cuenta del proveedor ve y cambia lo que marcó con Google, si sus dos cuentas están unidas", async () => {
    const m = montar(), no = { novedades: false, frase: "1" } as const;
    await m.entra({ leido: { ...LEIDO, novedades: true } });
    expect(novedadesDe(m.sql, "usuario-1", T + 1, no, "usuario")).toEqual({ guardado: false, novedades: false });
    m.sql.exec("INSERT INTO uniones (usuario, persona, via, creado) VALUES ('usuario-1', ?, 'correo', ?)", ANA, T);
    expect(novedadesDe(m.sql, "usuario-1", T + 1, undefined, "usuario")).toEqual({ guardado: true, novedades: true });
    expect(novedadesDe(m.sql, "usuario-1", T + 2, no, "usuario")).toEqual({ guardado: true, novedades: false });
    expect(novedadesDe(m.sql, ANA, T + 3)).toEqual({ guardado: true, novedades: false });
    // Ninguna otra cuenta la ve.
    expect(novedadesDe(m.sql, "usuario-2", T + 3, undefined, "usuario")).toEqual({ guardado: false, novedades: false });
  });

  it("de dos momentos queda el primer sí que siga valiendo: el de antes de apagarlas no vuelve, venga de donde venga", () => {
    const NADA = { novedades: null, frase: null, apagado: null }, si = (novedades: number) => ({ novedades, frase: "1", apagado: null }), no = (apagado: number) => ({ ...NADA, apagado });
    expect(juntarNovedades(NADA, NADA)).toEqual(NADA);
    expect(juntarNovedades(si(5), si(9))).toEqual(si(5));
    expect(juntarNovedades(no(5), si(9))).toEqual({ ...si(9), apagado: 5 });
    for (const hora of [4, 5]) expect(juntarNovedades(no(5), si(hora)), String(hora)).toEqual(no(5));
    expect(juntarNovedades(si(4), no(5))).toEqual(no(5));
    expect(juntarNovedades(no(3), no(5))).toEqual(no(5));
    expect(juntarNovedades({ ...si(9), apagado: 5 }, no(7))).toEqual({ ...si(9), apagado: 7 });
  });

  it("si las había apagado en su otra cuenta, al quedar una sola fila sigue contando", async () => {
    const m = montar();
    await m.entra({ correo: "ana.flores.prueba@gmail.com", leido: { ...LEIDO, novedades: true } });
    const otra = { persona: null, usuario: "usuario-1", nombre: null, leido: LEIDO };
    await guardarContacto(m.d, { ...otra, correo: DE_BETO }, T + 1);
    novedadesDe(m.sql, "usuario-1", T + 2, { novedades: false, frase: "1" }, "usuario");
    // Cambió su correo en el proveedor por el de Google: es la misma persona.
    await guardarContacto(m.d, { ...otra, correo: "ana.flores.prueba@gmail.com" }, T + 3);
    expect(m.filas()).toMatchObject([{ persona: ANA, usuario: "usuario-1", novedades: null, apagado: T + 2 }]);
  });
});

describe("para quien opera", () => {
  it("los más nuevos primero y de a pocos, siguiendo por donde quedó, con quién prepara su aparato y cuántas personas van", async () => {
    const m = montar();
    for (let i = 0; i < 5; i++) await m.entra({ persona: `v1:${String(i).repeat(64)}`, correo: `persona${i}@example.org` }, T + i);
    m.sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES ('x', 'C', ?, 'p', 'tinkazo.app', 'activa', 1, 1)", `v1:${"4".repeat(64)}`);
    const una = await m.lista({ cuantos: "2" });
    expect(una.contactos.map((c) => [c.correo, c.preparaSuAparato])).toEqual([["persona4@example.org", true], ["persona3@example.org", false]]);
    const dos = await m.lista({ cuantos: "2", desde: String(una.siguiente) }), tres = await m.lista({ cuantos: "2", desde: String(dos.siguiente) });
    expect([...dos.contactos, ...tres.contactos].map((c) => c.correo)).toEqual(["persona2@example.org", "persona1@example.org", "persona0@example.org"]);
    expect(tres.siguiente).toBeNull();
    expect(una.personas).toBe(5);
    for (const malo of [{ cuantos: "201" }, { cuantos: "0" }, { cuantos: "x" }, { desde: "-1" }]) expect((await listarContactos(m.d, malo)).estado, JSON.stringify(malo)).toBe(400);
  });

  it("una fila que no se puede leer lo dice y no esconde a las demás", async () => {
    const m = montar();
    await m.entra();
    await m.entra({ persona: BETO, correo: DE_BETO, nombre: "Beto" });
    m.sql.exec("UPDATE contactos SET correo = 'k1.AA.AA' WHERE persona = ?", ANA);
    expect((await m.lista()).contactos).toMatchObject([{ correo: DE_BETO }, { correo: null, ilegible: true }]);
  });

  it("borrar saca todo y queda anotado: entrar otra vez no lo guarda, y marcar la casilla, que es aceptar de nuevo, sí", async () => {
    const m = montar();
    await m.entra({ leido: { ...LEIDO, novedades: true } });
    expect(await borrarContacto(m.d, { correo: ` ${DE_ANA.toUpperCase()} ` }, T + 1)).toEqual({ estado: 200, cuerpo: { ok: true, habia: true } });
    const queda = Object.entries(m.filas()[0] ?? {}).filter(([, v]) => v !== null).map(([k]) => k).sort();
    expect(queda).toEqual(["borrado", "huella", "id", "persona"]);
    expect(await m.entra({}, T + 2)).toBeNull();
    expect((await m.lista()).contactos).toEqual([]);
    expect(novedadesDe(m.sql, ANA, T + 2, { novedades: true, frase: "1" })).toEqual({ guardado: false, novedades: false });
    expect(await borrarContacto(m.d, { correo: DE_ANA }, T + 3)).toEqual({ estado: 200, cuerpo: { ok: true, habia: false } });
    expect(await m.entra({ leido: { ...LEIDO, novedades: true } }, T + 4)).not.toBeNull();
    expect((await m.lista()).contactos).toMatchObject([{ correo: DE_ANA }]);
  });

  it("si lo pide dos veces vale la última: un sí de entre los dos pedidos que llega después no la vuelve a guardar", async () => {
    const m = montar(), si = { ...LEIDO, novedades: true };
    await m.entra();
    await borrarContacto(m.d, { correo: DE_ANA }, T + 1);
    expect(await borrarContacto(m.d, { correo: DE_ANA }, T + 3)).toEqual({ estado: 200, cuerpo: { ok: true, habia: false } });
    expect(await m.entra({ leido: si }, T + 2)).toBeNull();
    expect((await m.lista()).contactos).toEqual([]);
    await m.entra({ leido: si }, T + 4);
    expect((await m.lista()).contactos).toMatchObject([{ correo: DE_ANA }]);
  });

  it("quien pidió borrar y vuelve con otro correo en la misma cuenta tampoco se guarda, salvo que marque la casilla", async () => {
    const m = montar();
    await m.entra();
    await borrarContacto(m.d, { correo: DE_ANA }, T + 1);
    expect(await m.entra({ correo: "ana.nueva@example.org" }, T + 2)).toBeNull();
    expect((await m.lista()).contactos).toEqual([]);
    await m.entra({ correo: "ana.nueva@example.org", leido: { ...LEIDO, novedades: true } }, T + 3);
    expect((await m.lista()).contactos).toMatchObject([{ correo: "ana.nueva@example.org" }]);
    expect(m.filas()).toHaveLength(1);
  });

  it("borrar un correo que no estaba también lo anota. Uno mal armado, 400", async () => {
    const m = montar();
    expect(await borrarContacto(m.d, { correo: DE_ANA }, T)).toEqual({ estado: 200, cuerpo: { ok: true, habia: false } });
    expect(await m.entra()).toBeNull();
    for (const malo of [null, {}, { correo: "ana" }, { correo: 3 }, { correo: DE_ANA, otro: 1 }]) expect((await borrarContacto(m.d, malo, T)).estado, JSON.stringify(malo)).toBe(400);
  });

  it("lo que se anota no lleva a nadie", async () => {
    const m = montar();
    await m.entra();
    await m.lista();
    await borrarContacto(m.d, { correo: DE_ANA }, T);
    expect(m.eventos).toEqual([["admin-contactos", { cuantos: 1 }], ["admin-contactos-borrar", { habia: 1 }]]);
  });
});
