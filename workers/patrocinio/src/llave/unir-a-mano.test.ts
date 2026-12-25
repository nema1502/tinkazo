// Lo que comprueba el servicio antes de unir a mano una cuenta de antes: que exista, que sea del mismo correo y que no sea ya de otra persona.
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import { huellaDeCorreo } from "./personas";
import { crearTablasDeLlave } from "./tablas-llave";
import { desunirAMano, unirAMano } from "./uniones-a-mano";

const SECRETO = "c".repeat(32);
const T = Date.UTC(2026, 11, 25, 12, 0, 0);
const huella = (correo: string) => huellaDeCorreo(correo, SECRETO) as Promise<string>;
const G = () => Keypair.random().publicKey();
const ANA = `v1:${"a".repeat(64)}`;
const NORA = `v1:${"b".repeat(64)}`;

async function montar() {
  const sql = sqlDePrueba();
  crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  for (const [persona, correo] of [[ANA, "ana@example.org"], [NORA, "nora@example.org"]] as const) {
    sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, ?, ?, ?, 0, 0)", persona, await huella(correo), T, T);
  }
  const eventos: Array<Record<string, string | number> | undefined> = [];
  const d = { sql, secretoDelCorreo: SECRETO, reloj: () => T, registrar: (_: string, datos?: Record<string, string | number>) => void eventos.push(datos) };
  let n = 0;
  /** Un usuario del libro con tres sorteos comprados en su cuenta. */
  const delLibro = (usuario: string, cuenta: string | null = G()) => {
    sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, 'pago', ?, 3, 0, ?, ?)", usuario, cuenta, `pago:${++n}`, T, T + 30 * 86_400_000);
    return cuenta as string;
  };
  const conHuella = async (usuario: string, correo: string) => void sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", await huella(correo), usuario, T);
  const uniones = () => sql.exec("SELECT usuario, persona FROM uniones ORDER BY usuario").toArray();
  return { sql, cupos, d, eventos, delLibro, conHuella, uniones };
}

describe("unir a mano", () => {
  it("un usuario que no está en el libro da 404 y no deja nada", async () => {
    const m = await montar();
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "nadie" })).toEqual({ estado: 404, cuerpo: { motivo: "usuario" } });
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: `cuenta:${G()}`, forzar: true })).toEqual({ estado: 404, cuerpo: { motivo: "usuario" } });
    expect(m.uniones()).toEqual([]);
  });

  it("con otro correo en el índice da 409 otro-correo y no deja fila. Con forzar, une y queda dicho en el registro", async () => {
    const m = await montar();
    m.delLibro("de-ana");
    await m.conHuella("de-ana", "ana.trabajo@example.org");
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-ana" })).toEqual({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-ana", forzar: false })).toEqual({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    expect(m.uniones()).toEqual([]);
    expect(m.cupos.quedanDeLaBolsa(ANA, T).quedan).toBe(0);
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-ana", forzar: true })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false } });
    expect(m.uniones()).toEqual([{ usuario: "de-ana", persona: ANA }]);
    // Pedirlo otra vez no cambia nada, y no hace falta forzarlo.
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-ana" })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: true } });
    expect(m.eventos).toEqual([
      { via: "a-mano", resultado: "otro-correo" },
      { via: "a-mano", resultado: "otro-correo" },
      { via: "a-mano", resultado: "ok", forzada: 1 },
      { via: "a-mano", resultado: "repetida" },
    ]);
  });

  it("con el mismo correo, o sin nada en el índice, une sin forzar", async () => {
    const m = await montar();
    m.delLibro("de-ana");
    await m.conHuella("de-ana", "ana@example.org");
    m.delLibro("sin-leer");
    m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES ('sin-correo', 'sin-leer', NULL, ?)", T);
    for (const usuario of ["de-ana", "sin-leer"]) expect((await unirAMano(m.d, { correo: "ana@example.org", usuario })).estado).toBe(200);
  });

  it("nombrada por su dirección, vale el correo del usuario que tiene esa cuenta", async () => {
    const m = await montar();
    const cuenta = m.delLibro("de-nora");
    await m.conHuella("de-nora", "nora@example.org");
    m.delLibro(`cuenta:${cuenta}`, cuenta);
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: `cuenta:${cuenta}` })).toEqual({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    expect((await unirAMano(m.d, { correo: "nora@example.org", usuario: `cuenta:${cuenta}` })).estado).toBe(200);
  });

  it("una cuenta que ya es de otra persona no se une por otro usuario, ni forzando", async () => {
    const m = await montar();
    const cuenta = m.delLibro("de-nora");
    m.delLibro(`cuenta:${cuenta}`, cuenta);
    expect((await unirAMano(m.d, { correo: "nora@example.org", usuario: "de-nora" })).estado).toBe(200);
    for (const forzar of [false, true]) {
      expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: `cuenta:${cuenta}`, forzar })).toEqual({ estado: 409, cuerpo: { motivo: "union-ocupada" } });
    }
    expect(m.uniones()).toEqual([{ usuario: "de-nora", persona: NORA }]);
    expect(m.cupos.quedanDeLaBolsa(ANA, T).quedan).toBe(0);
    // A su dueña sí, por cualquiera de sus dos nombres.
    expect((await unirAMano(m.d, { correo: "nora@example.org", usuario: `cuenta:${cuenta}` })).estado).toBe(200);
  });

  it("lo mismo al revés: unida por su dirección, no se une a otra por su usuario", async () => {
    const m = await montar();
    const cuenta = G();
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES ('de-nora', 'cupon', 'x', ?, NULL, 'abierta', ?, ?)", cuenta, T, T);
    m.delLibro(`cuenta:${cuenta}`, cuenta);
    expect((await unirAMano(m.d, { correo: "nora@example.org", usuario: `cuenta:${cuenta}` })).estado).toBe(200);
    expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-nora" })).toEqual({ estado: 409, cuerpo: { motivo: "union-ocupada" } });
    // Deshecha la primera, ya se puede.
    await desunirAMano(m.d, { usuario: `cuenta:${cuenta}` });
    expect((await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-nora" })).estado).toBe(200);
  });

  it("forzar es verdadero o falso: con otra cosa, 400", async () => {
    const m = await montar();
    m.delLibro("de-ana");
    for (const forzar of ["true", 1, null]) expect(await unirAMano(m.d, { correo: "ana@example.org", usuario: "de-ana", forzar })).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(m.uniones()).toEqual([]);
  });
});
