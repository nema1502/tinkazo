/**
 * Mirar y deshacer a mano con qué se entra a la cuenta de un correo (`POST /v1/admin/llave/formas` y `/soltar`): el buzón que pasa de
 * una persona a otra deja de abrir la cuenta de antes, sin borrarla, y nada queda anotado con el correo.
 */
import { describe, expect, it } from "vitest";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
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
  const lista = async () => ((await pedir("llave-formas", { correo: CORREO })).cuerpo.formas ?? []) as Array<{ forma: string; entraCon: string; desde: string }>;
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
    expect((await m.lista()).map((f) => f.entraCon)).toEqual(["codigo", "google"]);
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
    expect(m.personas.leer(m.correo.persona)).toMatchObject({ bloqueada: 0, huella_correo: null });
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
