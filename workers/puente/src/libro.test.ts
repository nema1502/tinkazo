import { describe, expect, it } from "vitest";
import { sqlDePrueba, sqlQueFallaEn } from "../../patrocinio/src/sqlite-prueba";
import { type Envio, Libro, type Movimiento } from "./libro";
import { DOLARES } from "./mundo-falso";

const DIA = 86_400_000;
const CUENTA = "0xpaso";
const envio = (n: number): Envio => ({ numero: `0x${n}`, cruda: "0x02", propina: 2n ** 70n, tope: 3n, gas: 4n, cuando: 5 });
const abrir = (l: Libro, ahora = 1_000, monto = DOLARES(10), que: "pase" | "permiso" = "pase") => l.abrir({ que, monto, nonce: 3, envio: envio(1), ahora, habia: DOLARES(5_000) });

describe("el libro del puente", () => {
  it("guarda un movimiento entero y lo devuelve igual, con sus enteros grandes", () => {
    const sql = sqlDePrueba();
    const m = abrir(new Libro(sql, CUENTA));
    expect(m).toMatchObject({ que: "pase", estado: "armado", vivo: true, monto: DOLARES(10), nonce: 3, creado: 1_000, desde: 1_000, envios: [envio(1)] });
    // Otra máquina, el mismo archivo.
    expect(new Libro(sql, CUENTA).vivo()).toEqual(m);
  });

  it("no deja que haya dos vivos, tampoco escribiendo a mano en la base", () => {
    const sql = sqlDePrueba();
    const l = new Libro(sql, CUENTA);
    abrir(l);
    expect(() => abrir(l)).toThrow();
    expect(() => sql.exec("INSERT INTO movimientos (cuenta, que, estado, vivo, monto, nonce, creado, lo_demas) VALUES ('0xpaso', 'pase', 'armado', 1, '1', 4, 1, '{}')")).toThrow();
    expect(l.ultimos(9).length).toBe(1);
    expect(l.sucesos(9).length).toBe(1);
  });

  it("lo que espera a una persona sigue ocupando el lugar, y al cerrarlo se libera", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    const m = l.cambiar(abrir(l), { estado: "a-mano", motivo: "usada-por-afuera", antes: "armado" }, 2_000);
    expect(() => abrir(l)).toThrow();
    l.cerrarAMano(m, 3_000);
    expect(l.vivo()).toBeNull();
    expect(l.ultimos(1)[0]).toMatchObject({ estado: "a-mano", vivo: false });
    expect(() => l.cerrarAMano(abrir(l, 4_000), 4_000)).toThrow("libro-no-esta-a-mano");
  });

  it("no pisa un movimiento que cambió en el medio", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    const viejo = abrir(l);
    l.cambiar(viejo, { estado: "mandado" }, 2_000);
    expect(() => l.cambiar(viejo, { estado: "quemado", quema: "0x1" }, 3_000)).toThrow("libro-cambio-en-el-medio");
    const m = l.vivo() as Movimiento;
    l.reemplazar(m, envio(2), 3_000);
    expect(() => l.reemplazar(m, envio(3), 3_000)).toThrow("libro-cambio-en-el-medio");
    expect(l.vivo()?.envios.map((e) => e.numero)).toEqual(["0x1", "0x2"]);
  });

  it("si la base falla a la mitad, no queda nada escrito", () => {
    const sql = sqlDePrueba();
    const l = new Libro(sql, CUENTA);
    const m = abrir(l);
    sqlQueFallaEn(/INSERT INTO sucesos/, sql);
    expect(() => l.cambiar(m, { estado: "mandado" }, 2_000)).toThrow("SQLITE_FULL");
    expect(l.vivo()).toEqual(m);
  });

  const TABLAS = ["movimientos", "firmados", "ajenas", "sucesos", "notas"];
  const todo = (sql: ReturnType<typeof sqlDePrueba>) => TABLAS.map((t) => sql.exec(`SELECT * FROM ${t}`).toArray());
  /** La base falla justo cuando `hacer` llega a esa escritura, y después vuelve a andar. */
  function conLaBaseRota(falla: RegExp, preparar: (l: Libro) => (() => unknown)): void {
    const sql = sqlDePrueba();
    const hacer = preparar(new Libro(sql, CUENTA));
    const antes = todo(sql);
    const { exec } = sql;
    sqlQueFallaEn(falla, sql);
    expect(hacer).toThrow("SQLITE_FULL");
    sql.exec = exec;
    expect(todo(sql)).toEqual(antes);
  }

  it.each([/INTO firmados/, /INTO sucesos/, /FROM notas WHERE/])("abrir es todo o nada: si la base falla en %s no queda un pase sin su número, que parecería una salida ajena", (falla) => {
    conLaBaseRota(falla, (l) => {
      l.frenar("comision-alta", 500);
      // Lo que se lee antes de empezar a escribir no cuenta.
      return () => abrir(l);
    });
  });

  it.each([/UPDATE movimientos/, /INTO sucesos \(cuando, palabra, movimiento\)/, /INTO notas/])("dar por perdido es todo o nada: si falla en %s no queda la salida anotada con el pase andando", (falla) => {
    conLaBaseRota(falla, (l) => {
      const m = l.cambiar(abrir(l), { estado: "mandado" }, 2_000);
      return () => l.perdido(m, 3_000);
    });
  });

  it.each([/UPDATE movimientos/, /INTO sucesos/, /DELETE FROM notas/])("cerrar a mano es todo o nada: si falla en %s sigue esperando a la persona", (falla) => {
    conLaBaseRota(falla, (l) => {
      const m = l.cambiar(abrir(l), { estado: "a-mano", motivo: "usada-por-afuera", antes: "armado" }, 2_000);
      return () => l.cerrarAMano(m, 3_000);
    });
  });

  it("lo que se cerró a mano sigue contando en lo que salió en el día", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    const m = l.cambiar(abrir(l, 1_000, DOLARES(10)), { estado: "a-mano", motivo: "llegada-sin-leer", antes: "llegando" }, 2_000);
    expect(l.salidoEnElDia(3_000)).toBe(DOLARES(10));
    l.cerrarAMano(m, 3_000);
    expect(l.salidoEnElDia(4_000)).toBe(DOLARES(10));
  });

  it("cuenta lo que salió en 24 horas, menos lo que la red deshizo y los permisos", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    const terminar = (m: Movimiento, estado: "llegado" | "fallado" | "permitido") => l.cambiar(m, { estado }, m.creado + 1);
    terminar(abrir(l, 1_000, DOLARES(10)), "llegado");
    terminar(abrir(l, 2_000, DOLARES(20)), "fallado");
    terminar(abrir(l, 3_000, DOLARES(1_000), "permiso"), "permitido");
    abrir(l, 4_000, DOLARES(40));
    expect(l.salidoEnElDia(5_000)).toBe(DOLARES(50));
    expect(l.salidoEnElDia(1_000 + DIA)).toBe(DOLARES(40));
  });

  it("el dinero deshecho vuelve a esperar desde cuando se vio", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    l.ver(true, 100);
    l.ver(true, 200);
    expect(l.vistoDesde()).toBe(100);
    const m = abrir(l);
    expect(l.vistoDesde()).toBeNull();
    expect(l.nonceSiguiente()).toBeNull();
    l.cambiar(m, { estado: "fallado" }, 2_000);
    expect(l.vistoDesde()).toBe(100);
    expect(l.nonceSiguiente()).toBe(4);
    expect([l.falladosSeguidos(), l.ultimoFallo()]).toEqual([1, 2_000]);
    l.ver(false, 3_000);
    expect(l.vistoDesde()).toBeNull();
  });

  it("los deshechos se cuentan seguidos: ni un permiso en el medio ni el que está andando los corta, y uno que entra sí", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    const cerrar = (ahora: number, estado: "llegado" | "fallado" | "permitido") => l.cambiar(abrir(l, ahora, DOLARES(1), estado === "permitido" ? "permiso" : "pase"), { estado }, ahora + 1);
    cerrar(1_000, "fallado");
    cerrar(2_000, "permitido");
    expect(l.permisoSinUsar()).toEqual({ monto: DOLARES(1), desde: 2_001 });
    cerrar(3_000, "fallado");
    expect(l.permisoSinUsar()).toBeNull();
    const m = abrir(l, 4_000);
    expect([l.falladosSeguidos(), l.ultimoFallo()]).toEqual([2, 3_001]);
    l.cambiar(m, { estado: "llegado" }, 5_000);
    expect([l.falladosSeguidos(), l.ultimoFallo()]).toEqual([0, null]);
  });

  it("el bloque hasta donde se miró lleva la hora en que avanzó, no la de la última respuesta", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    l.anotarMirado(10, 1);
    l.anotarMirado(12, 2);
    l.anotarMirado(12, 3);
    l.anotarMirado(11, 4);
    expect(l.mirado()).toEqual({ inicio: 10, bloque: 12, cuando: 4, avance: 2 });
  });

  it("el mismo freno conserva su hora y se anota una vez", () => {
    const l = new Libro(sqlDePrueba(), CUENTA);
    l.frenar("sin-pagadora", 10);
    l.frenar("sin-pagadora", 20);
    expect(l.freno()).toEqual({ motivo: "sin-pagadora", desde: 10 });
    l.frenar("comision-alta", 30);
    l.frenar(null, 40);
    expect(l.freno()).toBeNull();
    expect(l.sucesos(9).map((s) => s.palabra)).toEqual(["comision-alta", "sin-pagadora"]);
  });
});
