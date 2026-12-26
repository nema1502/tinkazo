/**
 * Mirar y deshacer a mano con qué se entra a la cuenta de un correo (`POST /v1/admin/llave/formas` y `/soltar`): el buzón que pasa de
 * una persona a otra deja de abrir la cuenta de antes, sin borrarla, y nada queda anotado con el correo.
 */
import { describe, expect, it } from "vitest";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import { anotarCuentaDeCorreo, buzonDeLaCuenta, buzonDeUnaDireccion, crearTablasDeCuentasDeCorreo, delMismoBuzon } from "./cuentas-de-correo";
import { borrarContacto, guardarContacto, listarContactos } from "./contactos";
import { type AccionDeFormas, formasAMano } from "./formas-a-mano";
import { Formas, type Forma, crearTablaDeFormas, personaDelCorreo, sujetoDelCorreo } from "./formas-de-entrar";
import { Personas, huellaDeCorreo, personaDe } from "./personas";
import { crearTablasDeLlave } from "./tablas-llave";

const T = Date.UTC(2026, 11, 24, 12, 0, 0);
const CLAVES = { persona: "p".repeat(32), correo: "c".repeat(32) };
const CORREO = "ventas@example.org";

async function montar(conTabla = true) {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  crearTablasDeLlave(sql);
  if (conTabla) crearTablaDeFormas(sql);
  const personas = new Personas(sql, cupos);
  const formas = new Formas(sql);
  const eventos: unknown[] = [];
  let ahora = T;
  const d = { sql, cupos, claves: CLAVES, reloj: () => ahora, registrar: (...x: unknown[]) => void eventos.push(x) };
  const huella = (await huellaDeCorreo(CORREO, CLAVES.correo)) as string;
  const persona = await personaDelCorreo(CORREO, CLAVES.persona);
  const correo: Forma = { persona, huella, sujeto: await sujetoDelCorreo(persona) };
  const google = async (sub: string): Promise<Forma> => ({ persona: await personaDe(`google:${sub}`, CLAVES.persona), huella, sujeto: sub.repeat(64).slice(0, 64) });
  const pedir = (accion: AccionDeFormas, datos: unknown) => formasAMano(accion, d, datos);
  const lista = async () => ((await pedir("llave-formas", { correo: CORREO })).cuerpo.formas ?? []) as Array<{ forma: string; entraCon: string; desde: string; deAntes?: true }>;
  return { sql, personas, formas, eventos, correo, google, pedir, lista, correr: (ms: number) => void (ahora += ms), corte: (p: string) => personas.leer(p)?.sesion_desde };
}

describe("con qué se entra a la cuenta de un correo", () => {
  it("un buzón que pasó a otra persona, que ya sumó su Google: se sueltan los dos y nace su propia cuenta", async () => {
    const m = await montar();
    const nuevo = await m.google("2002");
    m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
    m.formas.unir(nuevo.persona, m.correo, T + 1_000);
    expect(await m.lista()).toEqual([
      { forma: m.correo.persona, entraCon: "codigo", desde: new Date(T).toISOString() },
      { forma: nuevo.persona, entraCon: "google", desde: new Date(T + 1_000).toISOString() },
    ]);
    // Primero el código: la lista sigue mostrando el Google que abre la cuenta de antes.
    expect(await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).toEqual({ estado: 200, cuerpo: { ok: true } });
    expect((await m.lista()).map((f) => [f.entraCon, f.deAntes])).toEqual([["codigo", undefined], ["google", true]]);
    expect(await m.pedir("llave-soltar", { correo: CORREO, forma: nuevo.persona })).toEqual({ estado: 200, cuerpo: { ok: true } });
    expect(m.corte(m.correo.persona)).toBe(T + 1);
    // El código abre una cuenta nueva, con su correo, y el Google de esa persona se suma a esa.
    const abre = m.formas.conCorreo(m.correo);
    if (!("abre" in abre)) throw new Error("no abre");
    expect(abre.abre.persona).not.toBe(m.correo.persona);
    expect(abre.abre.sujeto).toBe(await sujetoDelCorreo(abre.abre.persona));
    expect(m.personas.leer(abre.abre.persona)).toMatchObject({ huella_correo: m.correo.huella });
    expect(m.formas.conGoogle(nuevo, m.correo)).toEqual({ falta: "falta-codigo" });
    expect(m.formas.conLosDos(m.correo, nuevo)).toEqual({ abre: abre.abre, unir: nuevo.persona });
    // La de antes sigue entera.
    expect(m.personas.leer(m.correo.persona)).toMatchObject({ bloqueada: 0 });
    expect(m.personas.conLaHuella(String(m.correo.huella))).toEqual([abre.abre.persona]);
  });

  it("la cuenta de antes era de un Google, con el código sumado: el Google nuevo se ve y se suelta, en cualquier orden y después de otro cambio de manos", async () => {
    for (const primero of ["codigo", "google"]) {
      const m = await montar();
      const [antes, nuevo, otroMas] = [await m.google("1001"), await m.google("2002"), await m.google("3003")];
      m.personas.entrar({ persona: antes.persona, huella: antes.huella }, T);
      m.formas.unir(m.correo.persona, antes, T + 1);
      m.formas.unir(nuevo.persona, antes, T + 2);
      const soltar = async (forma: string) => expect((await m.pedir("llave-soltar", { correo: CORREO, forma })).estado, primero).toBe(200);
      const [una, otra] = primero === "codigo" ? [m.correo.persona, nuevo.persona] : [nuevo.persona, m.correo.persona];
      await soltar(una);
      expect((await m.lista()).map((f) => f.forma), primero).toContain(otra);
      await soltar(otra);
      expect((await m.lista()).map((f) => f.entraCon)).toEqual(["codigo"]);
      expect(m.formas.unidaA(nuevo.persona)).toBeNull();
      // El dueño de antes entra a la suya con su Google, y el de ahora suma el suyo a la nueva.
      expect(m.formas.conGoogle(antes, m.correo)).toMatchObject({ abre: { persona: antes.persona } });
      const segunda = m.formas.unidaA(m.correo.persona);
      expect(m.formas.conLosDos(m.correo, nuevo)).toEqual({ abre: segunda, unir: nuevo.persona });
      // Cambia de manos otra vez, con un Google sumado a la segunda cuenta.
      if (!segunda) throw new Error("sin cuenta");
      m.formas.unir(otroMas.persona, segunda, T + 3);
      m.correr(1_000);
      await soltar(m.correo.persona);
      expect(await m.lista()).toMatchObject([{ entraCon: "codigo" }, { forma: otroMas.persona, deAntes: true }]);
      await soltar(otroMas.persona);
      expect((await m.lista()).map((f) => f.entraCon)).toEqual(["codigo"]);
    }
  });

  it("al separar se saca el nombre y el correo guardados, que podían ser de las dos personas: nadie hereda el sí de la otra", async () => {
    for (const que of ["codigo", "google"] as const) {
      const m = await montar(), d = { sql: m.sql, secreto: CLAVES.correo }, nuevo = await m.google("2002");
      const leido = { version: "1", idioma: "es", aparato: "celular", novedades: true } as const;
      m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
      m.formas.unir(nuevo.persona, m.correo, T + 1);
      // Ana pidió novedades con el código. Beto entró después, con su Google, a la misma cuenta.
      await guardarContacto(d, { persona: m.correo.persona, correo: CORREO, nombre: null, leido }, T + 2);
      await guardarContacto(d, { persona: m.correo.persona, correo: CORREO, nombre: "Beto", leido: { ...leido, novedades: false } }, T + 3);
      // Lo de otra cuenta no se toca, ni el pedido de borrar de nadie.
      await guardarContacto(d, { persona: "v1:otra", correo: "nora@example.org", nombre: "Nora", leido }, T + 4);
      await borrarContacto(d, { correo: "pidio@example.org" }, T + 5);
      expect((await m.pedir("llave-soltar", { correo: CORREO, forma: que === "codigo" ? m.correo.persona : nuevo.persona })).estado, que).toBe(200);
      expect((await listarContactos(d, {})).cuerpo.contactos, que).toMatchObject([{ nombre: "Nora" }]);
      expect(m.sql.exec("SELECT COUNT(*) AS n FROM contactos WHERE borrado IS NOT NULL").toArray(), que).toEqual([{ n: 1 }]);
    }
  });

  it("sin la tabla de los contactos separar anda igual", async () => {
    const m = await montar();
    m.sql.exec("DROP TABLE contactos");
    m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(200);
  });

  it("la cuenta que se deja atrás conserva sus gratis de cada mes: le queda una huella propia, que no es la de ningún correo", async () => {
    const m = await montar();
    m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
    const regalo = (ahora: number) => m.personas.darRegalo({ persona: m.correo.persona, huella: m.personas.leer(m.correo.persona)?.huella_correo ?? null, sorteos: 5, dias: 30, cerrado: false, topeDelMes: 100, frenos: { dia: 30, hora: 10 } }, ahora);
    expect(regalo(T)).toMatchObject({ dado: true });
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(200);
    const suya = m.personas.leer(m.correo.persona)?.huella_correo;
    expect(suya).toMatch(/^c1:[0-9a-f]{64}$/);
    expect(suya).not.toBe(m.correo.huella);
    expect(regalo(Date.UTC(2027, 0, 15, 12))).toMatchObject({ dado: true, renovado: true });
  });

  it("después de soltar, la persona nueva y la de antes no comparten los cupones ni el regalo, y la nueva queda anotada en su buzón", async () => {
    const m = await montar();
    crearTablasDeCuentasDeCorreo(m.sql);
    const suyo = await buzonDeUnaDireccion(CORREO, CLAVES.correo);
    m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
    anotarCuentaDeCorreo(m.sql, m.correo.persona, suyo, T);
    // Otra cuenta del mismo buzón, con una etiqueta: la abre quien lo tiene hoy.
    const etiqueta = await personaDelCorreo("ventas+x@example.org", CLAVES.persona);
    m.personas.entrar({ persona: etiqueta, huella: await huellaDeCorreo("ventas+x@example.org", CLAVES.correo) }, T);
    anotarCuentaDeCorreo(m.sql, etiqueta, await buzonDeUnaDireccion("ventas+x@example.org", CLAVES.correo), T);
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(200);
    const nueva = String(m.formas.unidaA(m.correo.persona)?.persona);
    expect(buzonDeLaCuenta(m.sql, nueva)).toEqual(suyo);
    expect(suyo.dominio).not.toBeNull();
    expect(buzonDeLaCuenta(m.sql, m.correo.persona)?.buzon).not.toBe(suyo.buzon);
    expect(delMismoBuzon(m.sql, m.correo.persona)).toEqual([]);
    expect(delMismoBuzon(m.sql, nueva)).toEqual([etiqueta]);
  });

  it("el dueño de antes había entrado con Google: quien tiene hoy el buzón ya no queda esperando ese Google", async () => {
    const m = await montar();
    const antes = await m.google("1001");
    m.personas.entrar({ persona: antes.persona, huella: antes.huella }, T);
    expect(m.formas.conCorreo(m.correo)).toEqual({ falta: "falta-google" });
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(200);
    expect(m.formas.conCorreo(m.correo)).toMatchObject({ abre: {} });
    expect(m.formas.conGoogle(antes, m.correo)).toMatchObject({ abre: { persona: antes.persona } });
    // Y si el buzón vuelve a cambiar de manos, otra vez una cuenta nueva.
    const una = m.formas.unidaA(m.correo.persona)?.persona;
    m.correr(1_000);
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(200);
    expect(m.formas.unidaA(m.correo.persona)?.persona).not.toBe(una);
    expect(m.corte(String(una))).toBe(T + 1_001);
  });

  it("no toca nada de otro correo, ni de una cuenta bloqueada, ni con un pedido mal armado", async () => {
    const m = await montar();
    const ajeno = await m.google("3003");
    m.personas.entrar({ persona: ajeno.persona, huella: await huellaDeCorreo("beto@example.org", CLAVES.correo) }, T);
    expect(await m.lista()).toEqual([]);
    for (const forma of [ajeno.persona, m.correo.persona]) expect(await m.pedir("llave-soltar", { correo: CORREO, forma })).toEqual({ estado: 404, cuerpo: { motivo: "forma" } });
    m.personas.entrar({ persona: m.correo.persona, huella: m.correo.huella }, T);
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", m.correo.persona);
    expect(await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).toEqual({ estado: 409, cuerpo: { motivo: "bloqueada" } });
    for (const datos of [null, {}, { correo: "ana" }, { correo: CORREO }, { correo: CORREO, forma: "x" }, { correo: CORREO, forma: m.correo.persona, otra: 1 }]) expect(await m.pedir("llave-soltar", datos)).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(m.sql.exec("SELECT * FROM formas_de_entrar").toArray()).toEqual([]);
    expect(JSON.stringify(m.eventos)).not.toMatch(/example|v1:/);
  });

  it("si el correo con código nunca se prendió, no hay nada que mirar ni que soltar, y no crea tablas", async () => {
    const m = await montar(false);
    m.personas.entrar({ persona: (await m.google("1001")).persona, huella: m.correo.huella }, T);
    expect(await m.lista()).toEqual([]);
    expect((await m.pedir("llave-soltar", { correo: CORREO, forma: m.correo.persona })).estado).toBe(404);
    expect(m.sql.exec("SELECT name FROM sqlite_master WHERE name LIKE 'formas%'").toArray()).toEqual([]);
  });
});
