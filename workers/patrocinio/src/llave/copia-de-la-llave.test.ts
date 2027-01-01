import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { VIDA_DEL_PERMISO_LEDGERS } from "../../../../src/llave/permiso";
import { sqlDePrueba } from "../sqlite-prueba";
import { Cupos } from "../cupos";
import { COPIA, anotarCopia, copiaDe, cuantasVolvieron, guardadaEn, resumenDeCopias } from "./copia-de-la-llave";
import { registroDePrueba } from "./crear-prueba";
import { estadoDeLaLlave } from "./estado-llave";
import { reiniciarFrenoDelPermiso } from "./permiso";
import { ANA, BETO, DIA, T, montarSello } from "./sellar-montaje-prueba";
import { navegadorDePrueba, passkeyDePrueba, pedidoDePermiso } from "./sellar-prueba";
import { emitirSesion } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  reiniciarFrenoDelPermiso();
});
afterEach(() => void vi.useRealTimers());

const HORA = 3_600_000;
/** El número público de un administrador de contraseñas inventado. */
const MODELO = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
const COMO_SE_LEE = "01020304-0506-0708-090a-0b0c0d0e0f10";

describe("si la llave de un aparato se copia, y quién la guarda", () => {
  it("lo dicen los datos del registro: las banderas y el número del administrador", async () => {
    const con = async (banderas: number, modelo?: Uint8Array) => (await registroDePrueba({ banderas, ...(modelo ? { modelo } : {}) })).authenticatorData;
    expect(copiaDe(await con(0x45))).toBe(COPIA.no);
    expect(copiaDe(await con(0x4d))).toBe(COPIA.puede);
    expect(copiaDe(await con(0x5d))).toBe(COPIA.si);
    expect(guardadaEn(await con(0x5d, MODELO))).toBe(COMO_SE_LEE);
    // Todo en cero es que el aparato no lo dijo. Y los datos de una huella no lo traen.
    expect(guardadaEn(await con(0x5d))).toBeNull();
    expect(guardadaEn((await con(0x5d, MODELO)).subarray(0, 37))).toBeNull();
  });

  it("al estado salen los números, sin contar las que no llegaron a nacer", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    const fila = (n: number, estado: string, copiada: number | null, donde: string | null): void =>
      void sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada, copiada, guardada_en) VALUES (?, ?, ?, 'pub', 'localhost', ?, 1, 1, ?, ?)", `cr${n}`, `C${n}`, ANA, estado, copiada, donde);
    fila(1, "activa", 0, null);
    fila(2, "activa", 2, COMO_SE_LEE);
    fila(3, "perdida", 2, COMO_SE_LEE);
    fila(4, "activa", 1, "otro");
    fila(5, "activa", null, null);
    fila(6, "creando", 0, null);
    fila(7, "rechazada", 0, null);
    expect(resumenDeCopias(sql)).toEqual({ no: 1, puede: 1, si: 2, sinSaber: 1, guardadas: { [COMO_SE_LEE]: 2, otro: 1 } });
    anotarCopia(sql, "C5", new Uint8Array(37).fill(0x18, 32, 33));
    expect(resumenDeCopias(sql)).toMatchObject({ si: 3, sinSaber: 0 });
  });

  it("cada huella que abre o renueva el permiso lo pone al día, y una que no se acepta no cambia nada", async () => {
    const m = await montarSello({ permiso: true });
    const passkey = passkeyDePrueba("ana");
    const cuenta = m.cuentaDe(passkey, ANA);
    m.darSorteos(ANA, 5);
    const { sesion } = await emitirSesion(ANA, m.ahora(), m.contexto.claves.sesion);
    const copiada = () => m.sql.exec("SELECT copiada FROM cuentas_llave WHERE cuenta = ?", cuenta).toArray()[0]?.copiada;
    const pedir = (banderas: number, nonce: bigint, rpId = "localhost") => pedidoDePermiso(passkey, cuenta, { que: "abrir", llave: Uint8Array.from(navegadorDePrueba("ana").rawPublicKey()), hasta: m.red.ledger + VIDA_DEL_PERMISO_LEDGERS }, nonce, m.red.ledger + 60, { banderas, rpId });
    expect(copiada()).toBeNull();
    expect(await m.permiso(pedir(0x1d, 1n, "otro.example"), sesion)).toMatchObject({ estado: 400 });
    expect(copiada()).toBeNull();
    expect(await m.permiso(pedir(0x05, 2n), sesion)).toMatchObject({ estado: 200 });
    expect(copiada()).toBe(COPIA.no);
    expect(await m.permiso(pedir(0x1d, 3n), sesion)).toMatchObject({ estado: 200 });
    expect(copiada()).toBe(COPIA.si);
  });
});

describe("cuántas personas volvieron", () => {
  it("cuenta a quien selló dos veces con 12 horas o más en el medio, también con dos aparatos, y a nadie dos veces", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    const cupos = new Cupos(sql);
    const cuenta = (c: string, persona: string): void => void sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES (?, ?, ?, 'pub', 'localhost', 'activa', 1, 1)", c, c, persona);
    let n = 0;
    const sello = (c: string, ms: number): void => void sql.exec("INSERT INTO sellos_portero (hash, organizador, huella_lista, ronda, ms) VALUES (?, ?, 'h', 1, ?)", `s${n++}`, c, ms);
    cuenta("CEL", ANA);
    cuenta("COMPU", ANA);
    cuenta("DEBETO", BETO);
    // Un evento entero no es volver, y el sello de una cuenta que no es de la llave no cuenta.
    sello("CEL", T);
    sello("CEL", T + 12 * HORA - 1);
    sello("DEBETO", T);
    sello("GOTRA", T);
    sello("GOTRA", T + DIA);
    expect(cuantasVolvieron(sql)).toBe(0);
    sello("COMPU", T + 12 * HORA);
    sello("CEL", T + 3 * DIA);
    expect(cuantasVolvieron(sql)).toBe(1);
    const cfg = { gratisMes: false, gratisMesTope: null, llave: { permiso: false } } as never;
    const e = estadoDeLaLlave({ sql, cupos, cfg, ahora: T, rentaLista: false, rentaApagada: null, selladorasConfiguradas: 2 });
    expect(e).toMatchObject({ volvieron: 1, copias: { sinSaber: 3 } });
    expect(JSON.stringify(e)).not.toMatch(/v1:|CEL|COMPU|DEBETO/);
  });
});
