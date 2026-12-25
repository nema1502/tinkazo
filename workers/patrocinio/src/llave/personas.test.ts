import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Altas } from "../altas";
import { DIA_MS } from "../config";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import { ES_PERSONA, type FilaParaTopes, Personas, esLlave, huellaDeCorreo, normalizarCorreo, personaDe, topesDeCrear } from "./personas";
import { quitarPendiente } from "./conciliacion";
import { anotarCuentaDeCorreo, crearTablasDeCuentasDeCorreo } from "./cuentas-de-correo";
import { crearTablasDeLlave } from "./tablas-llave";

/** Las personas de la llave: su HMAC, la huella del correo, los desafíos, el regalo único y los topes de crear. */

const SECRETO_PERSONA = "p".repeat(40);
const SECRETO_CORREO = "c".repeat(40);
const T = Date.UTC(2026, 11, 8, 12, 0, 0);
const HORA = 3_600_000;
const FRENOS = { dia: 30, hora: 10 };
const cuentaC = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));

function nuevo() {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  crearTablasDeLlave(sql);
  return { sql, cupos, personas: new Personas(sql, cupos), altas: new Altas(sql, cupos) };
}

describe("la persona y la huella del correo", () => {
  it("la persona es v1: y el HMAC del usuario de Google; otro secreto u otro usuario, otra persona", async () => {
    const a = await personaDe("google:1001", SECRETO_PERSONA);
    expect(a).toMatch(ES_PERSONA);
    expect(await personaDe("google:1001", SECRETO_PERSONA)).toBe(a);
    expect(await personaDe("google:1002", SECRETO_PERSONA)).not.toBe(a);
    expect(await personaDe("google:1001", "otro".repeat(10))).not.toBe(a);
    // Nada del identificador en claro.
    expect(a).not.toContain("1001");
    await expect(personaDe("1001", SECRETO_PERSONA)).rejects.toThrow("persona-forma");
  });

  it("dos correos de gmail con puntos o con signo más dan una sola huella; en otro dominio, los puntos cuentan", async () => {
    const base = await huellaDeCorreo("anaperez@gmail.com", SECRETO_CORREO);
    expect(base).toMatch(/^c1:[0-9a-f]{64}$/);
    for (const variante of ["ana.perez@gmail.com", "Ana.Perez+sorteos@Gmail.com", "  a.n.a.p.e.r.e.z+x+y@GMAIL.COM ", "anaperez+@gmail.com"]) {
      expect(await huellaDeCorreo(variante, SECRETO_CORREO), variante).toBe(base);
    }
    // googlemail.com es el mismo buzón que gmail.com: la misma huella.
    for (const variante of ["anaperez@googlemail.com", "Ana.Perez+a@GoogleMail.com"]) expect(await huellaDeCorreo(variante, SECRETO_CORREO), variante).toBe(base);
    expect(normalizarCorreo(" A.na+x@GOOGLEMAIL.com")).toBe("ana@gmail.com");
    // Otro dominio que solo se le parece, no.
    expect(normalizarCorreo("ana.perez@googlemail.co")).toBe("ana.perez@googlemail.co");
    expect(await huellaDeCorreo("ana.perez@example.org", SECRETO_CORREO)).not.toBe(await huellaDeCorreo("anaperez@example.org", SECRETO_CORREO));
    expect(await huellaDeCorreo("ana+x@example.org", SECRETO_CORREO)).not.toBe(await huellaDeCorreo("ana@example.org", SECRETO_CORREO));
    // Con otro secreto, otra huella: el de persona no sirve para el correo.
    expect(await huellaDeCorreo("anaperez@gmail.com", SECRETO_PERSONA)).not.toBe(base);
  });

  it("lo que no tiene forma de correo no tiene huella", async () => {
    for (const malo of ["", "sin-arroba", "@gmail.com", "ana@", "+x@gmail.com", "..@gmail.com"]) {
      expect(normalizarCorreo(malo), malo).toBeNull();
      expect(await huellaDeCorreo(malo, SECRETO_CORREO), malo).toBeNull();
    }
    expect(normalizarCorreo("Ana.B+1@Example.ORG")).toBe("ana.b+1@example.org");
  });

  it("esLlave: solo una cuenta de contrato con su suma de control", () => {
    expect(esLlave(cuentaC(1))).toBe(true);
    expect(esLlave(StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1)))).toBe(false);
    expect(esLlave("C")).toBe(false);
  });
});

describe("gastar un desafío", () => {
  const usados = (sql: ReturnType<typeof sqlDePrueba>) => sql.exec("SELECT desafio, proposito, vence, usado FROM desafios ORDER BY desafio").toArray();
  const d = (n: number, vence = T + 300_000) => ({ desafio: `d${n}`, proposito: "entrar" as const, vence });

  it("sirve una vez: la primera lo anota como usado y la segunda no pasa", () => {
    const { personas, sql } = nuevo();
    expect(usados(sql)).toEqual([]);
    expect(personas.gastarDesafio(d(1), T)).toBe(true);
    expect(usados(sql)).toEqual([{ desafio: "d1", proposito: "entrar", vence: T + 300_000, usado: 1 }]);
    expect(personas.gastarDesafio(d(1), T + 1)).toBe(false);
    // Otro desafío no choca con el gastado.
    expect(personas.gastarDesafio(d(2), T + 2)).toBe(true);
  });

  it("vencido no pasa ni se anota, aunque nunca se haya usado; justo en su vencimiento ya venció", () => {
    const { personas, sql } = nuevo();
    expect(personas.gastarDesafio(d(1, T), T)).toBe(false);
    expect(personas.gastarDesafio(d(2, T - 1), T)).toBe(false);
    expect(usados(sql)).toEqual([]);
    expect(personas.gastarDesafio(d(3, T + 1), T)).toBe(true);
  });

  it("al gastar se borran los usados que ya vencieron, y los vivos quedan: uno gastado no vuelve a pasar mientras viva", () => {
    const { personas, sql } = nuevo();
    personas.gastarDesafio(d(1, T + 100), T);
    personas.gastarDesafio(d(2, T + 300_000), T);
    expect(personas.gastarDesafio(d(3), T + 100)).toBe(true);
    expect(usados(sql).map((f) => f.desafio)).toEqual(["d2", "d3"]);
    expect(personas.gastarDesafio(d(2, T + 300_000), T + 200)).toBe(false);
  });
});

describe("entrar y las sesiones de la persona", () => {
  it("crea la persona con la huella; otra entrada cambia la última vez y la huella, sin perder la de antes si no viene", () => {
    const { personas } = nuevo();
    const p = `v1:${"a".repeat(64)}`;
    const h1 = `c1:${"1".repeat(64)}`;
    expect(personas.entrar({ persona: p, huella: h1 }, T)).toBe("ok");
    expect(personas.leer(p)).toEqual({ persona: p, huella_correo: h1, creada: T, ultimo: T, sesion_desde: 0, bloqueada: 0 });
    expect(personas.entrar({ persona: p, huella: null }, T + 5)).toBe("ok");
    expect(personas.leer(p)).toMatchObject({ huella_correo: h1, ultimo: T + 5, creada: T });
  });

  it("una persona bloqueada no entra ni se toca", () => {
    const { personas, sql } = nuevo();
    const p = `v1:${"b".repeat(64)}`;
    personas.entrar({ persona: p, huella: null }, T);
    sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", p);
    expect(personas.entrar({ persona: p, huella: null }, T + 9)).toBe("bloqueada");
    expect(personas.leer(p)?.ultimo).toBe(T);
  });

  it("cortar las sesiones sube la hora y nunca la baja", () => {
    const { personas } = nuevo();
    const p = `v1:${"c".repeat(64)}`;
    personas.entrar({ persona: p, huella: null }, T);
    personas.cortarSesiones(p, T + 10);
    personas.cortarSesiones(p, T + 5);
    expect(personas.leer(p)?.sesion_desde).toBe(T + 10);
  });
});

describe("el regalo de la persona", () => {
  const p = (n: number) => `v1:${n.toString(16).padStart(64, "0")}`;
  const h = (n: number) => `c1:${n.toString(16).padStart(64, "0")}`;

  it("las cuentas nacidas con un código renuevan hasta la mitad del tope del mes, y las de Google siguen", () => {
    const { personas, sql } = nuevo();
    crearTablasDeCuentasDeCorreo(sql);
    for (const n of [1, 2, 3]) anotarCuentaDeCorreo(sql, p(n), { buzon: h(n), dominio: null }, T);
    const dar = (n: number, ahora: number) => personas.darRegalo({ persona: p(n), huella: h(n), sorteos: 5, dias: 60, frenos: { dia: 100, hora: 100 }, cerrado: false, topeDelMes: 4 }, ahora);
    for (const n of [1, 2, 3, 4]) expect(dar(n, T), String(n)).toMatchObject({ dado: true });
    const otroMes = T + 40 * DIA_MS;
    for (const n of [1, 2]) expect(dar(n, otroMes), String(n)).toMatchObject({ dado: true, renovado: true });
    expect(dar(3, otroMes)).toEqual({ freno: "mes" });
    expect(dar(4, otroMes)).toMatchObject({ dado: true, renovado: true });
  });

  it("una vez por persona: sus sorteos del portero, sin cuenta, con su ref propio y la huella guardada", () => {
    const { personas, sql, cupos } = nuevo();
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: true, sorteos: 3, vence: T + 60 * DIA_MS });
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "ya" });
    expect(sql.exec("SELECT usuario, cuenta, origen, ref, sorteos, pagador FROM derechos").toArray()).toEqual([
      { usuario: p(1), cuenta: null, origen: "gratis", ref: `llave-gratis:${p(1)}`, sorteos: 3, pagador: "portero" },
    ]);
    expect(sql.exec("SELECT huella, camino, quien, ref FROM regalos_unicos").toArray()).toEqual([{ huella: h(1), camino: "llave", quien: p(1), ref: `llave-gratis:${p(1)}` }]);
    expect(cupos.quedan({ usuario: p(1) }, T, "portero").quedan).toBe(3);
    expect(cupos.prometido(T).sorteos).toBe(0);
  });

  it("un correo que ya tuvo su regalo con otra persona, o por el proveedor: otro-camino; sin huella, tampoco se da", () => {
    const { personas, sql } = nuevo();
    personas.darRegalo({ persona: p(1), huella: h(7), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T);
    expect(personas.darRegalo({ persona: p(2), huella: h(7), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "otro-camino" });
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_x', 'gratis:usr_x', ?)", h(8), T);
    expect(personas.darRegalo({ persona: p(3), huella: h(8), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "otro-camino" });
    expect(personas.darRegalo({ persona: p(4), huella: null, sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "otro-camino" });
    expect(personas.estadoDelRegalo({ persona: p(1), huella: h(7), frenos: FRENOS, cerrado: false }, T)).toBe("dado");
    expect(personas.estadoDelRegalo({ persona: p(2), huella: h(7), frenos: FRENOS, cerrado: false }, T)).toBe("otro-camino");
    expect(personas.estadoDelRegalo({ persona: p(5), huella: h(9), frenos: FRENOS, cerrado: false }, T)).toBe("disponible");
  });

  it("cerrado: no se da ni se escribe nada; ya y otro-camino van antes, como en el del proveedor; el estado dice lo mismo", () => {
    const { personas, sql } = nuevo();
    const base = { sorteos: 3, dias: 60, frenos: FRENOS };
    personas.darRegalo({ persona: p(1), huella: h(1), ...base, cerrado: false }, T);
    expect(personas.darRegalo({ persona: p(2), huella: h(2), ...base, cerrado: true }, T)).toEqual({ dado: false, motivo: "cerrado" });
    expect(personas.darRegalo({ persona: p(1), huella: h(1), ...base, cerrado: true }, T)).toEqual({ dado: false, motivo: "ya" });
    expect(personas.darRegalo({ persona: p(3), huella: h(1), ...base, cerrado: true }, T)).toEqual({ dado: false, motivo: "otro-camino" });
    expect(sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()).toEqual([{ n: 1 }]);
    expect(personas.estadoDelRegalo({ persona: p(2), huella: h(2), frenos: FRENOS, cerrado: true }, T)).toBe("cerrado");
    expect(personas.estadoDelRegalo({ persona: p(1), huella: h(1), frenos: FRENOS, cerrado: true }, T)).toBe("dado");
    expect(personas.estadoDelRegalo({ persona: p(3), huella: h(1), frenos: FRENOS, cerrado: true }, T)).toBe("otro-camino");
    // Cerrado gana al freno lleno: no es un 429.
    expect(personas.darRegalo({ persona: p(2), huella: h(2), sorteos: 3, dias: 60, frenos: { dia: 1, hora: 1 }, cerrado: true }, T)).toEqual({ dado: false, motivo: "cerrado" });
  });

  it("con los sorteos o los días del regalo por debajo de 1, cerrado: nunca un error", () => {
    const { personas, sql } = nuevo();
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 0, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "cerrado" });
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 3, dias: 0, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "cerrado" });
    expect(sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()).toEqual([{ n: 0 }]);
  });

  it("mientras quede un regalo del proveedor sin conciliar, cerrado para todos; con su fila (huella, repetida o marca), se abre", () => {
    const { personas, cupos, sql } = nuevo();
    const darle = (n: number) => personas.darRegalo({ persona: p(n), huella: h(n), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T);
    expect(personas.hayRegalosSinConciliar()).toBe(false);
    cupos.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, T);
    cupos.otorgar({ usuario: "usr_2", cuenta: null, origen: "gratis", ref: "gratis:usr_2", sorteos: 3, dias: 60 }, T);
    // Lo que no es un regalo del proveedor no cuenta: un cupón, un alta a mano o el gratis de un mes siguiente.
    cupos.otorgar({ usuario: "usr_3", cuenta: null, origen: "cupon", ref: "cupon:x:usr_3", sorteos: 3, dias: 60 }, T);
    cupos.otorgar({ usuario: "usr_3", cuenta: null, origen: "gratis", ref: "mes:2026-12:usr_3", sorteos: 3, dias: 60 }, T);
    expect(personas.regalosSinHuella()).toBe(2);
    expect(personas.hayRegalosSinConciliar()).toBe(true);
    expect(darle(1)).toEqual({ dado: false, motivo: "cerrado" });
    expect(personas.estadoDelRegalo({ persona: p(1), huella: h(1), frenos: FRENOS, cerrado: false }, T)).toBe("cerrado");
    // Con su fila, como la deja el relleno o el conciliador: la escribe y lo saca de los pendientes.
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_1', 'gratis:usr_1', ?)", h(9), T);
    quitarPendiente(sql, "gratis:usr_1");
    expect(personas.regalosSinHuella()).toBe(1);
    expect(darle(1)).toEqual({ dado: false, motivo: "cerrado" });
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:usr_2', 'proveedor-sin-correo', 'usr_2', 'gratis:usr_2', ?)", T);
    quitarPendiente(sql, "gratis:usr_2");
    expect(personas.hayRegalosSinConciliar()).toBe(false);
    expect(personas.estadoDelRegalo({ persona: p(1), huella: h(1), frenos: FRENOS, cerrado: false }, T)).toBe("disponible");
    expect(darle(1)).toMatchObject({ dado: true });
    // El regalo de la llave tampoco cuenta como uno sin conciliar.
    expect(personas.hayRegalosSinConciliar()).toBe(false);
  });

  it("si la cuenta de pendientes no se puede leer, el regalo de la llave queda cerrado: nunca uno de más", () => {
    const { personas, sql } = nuevo();
    sql.exec("DROP TABLE conciliacion");
    expect(personas.hayRegalosSinConciliar()).toBe(true);
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T)).toEqual({ dado: false, motivo: "cerrado" });
    expect(personas.estadoDelRegalo({ persona: p(1), huella: h(1), frenos: FRENOS, cerrado: false }, T)).toBe("cerrado");
  });

  it("los frenos: por hora y por día, contando solo los regalos de la llave", () => {
    const { personas, cupos, sql } = nuevo();
    const frenos = { dia: 3, hora: 2 };
    // Los regalos del proveedor no cuentan (este, conciliado).
    cupos.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, T);
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:usr1', 'proveedor', 'usr_1', 'gratis:usr_1', ?)", T);
    expect(personas.darRegalo({ persona: p(1), huella: h(1), sorteos: 3, dias: 60, frenos, cerrado: false }, T)).toMatchObject({ dado: true });
    expect(personas.darRegalo({ persona: p(2), huella: h(2), sorteos: 3, dias: 60, frenos, cerrado: false }, T)).toMatchObject({ dado: true });
    expect(personas.darRegalo({ persona: p(3), huella: h(3), sorteos: 3, dias: 60, frenos, cerrado: false }, T)).toEqual({ freno: "hora" });
    expect(personas.estadoDelRegalo({ persona: p(3), huella: h(3), frenos, cerrado: false }, T)).toBe("freno");
    expect(personas.darRegalo({ persona: p(3), huella: h(3), sorteos: 3, dias: 60, frenos, cerrado: false }, T + HORA)).toMatchObject({ dado: true });
    expect(personas.darRegalo({ persona: p(4), huella: h(4), sorteos: 3, dias: 60, frenos, cerrado: false }, T + HORA)).toEqual({ freno: "dia" });
    expect(personas.darRegalo({ persona: p(4), huella: h(4), sorteos: 3, dias: 60, frenos, cerrado: false }, T + DIA_MS + 1)).toMatchObject({ dado: true });
  });

  it("las consultas del regalo del proveedor no ven el regalo de la persona", () => {
    const { personas, altas, cupos } = nuevo();
    for (let i = 1; i <= 5; i++) personas.darRegalo({ persona: p(i), huella: h(i), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T);
    expect(altas.regalosDesde(T - DIA_MS)).toBe(0);
    expect(altas.ultimoRegalo()).toBe(0);
    expect(altas.regalosParaCorreo(0, 50)).toEqual([]);
    expect(altas.gratisDelMes(T)).toMatchObject({ dados: 0, usados: 0 });
    // Con uno del proveedor, ven solo ese.
    cupos.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, T);
    expect(altas.regalosDesde(T - DIA_MS)).toBe(1);
    expect(altas.regalosParaCorreo(0, 50).map((r) => r.usuario)).toEqual(["usr_1"]);
    expect(personas.regalosSinHuella()).toBe(1);
  });
});

describe("las cifras para el estado del portero", () => {
  it("solo cifras: personas, cuentas por estado, prometidos del portero y regalos por camino y sin huella", () => {
    const { personas, cupos, sql } = nuevo();
    const p = `v1:${"e".repeat(64)}`;
    personas.entrar({ persona: p, huella: `c1:${"1".repeat(64)}` }, T);
    personas.darRegalo({ persona: p, huella: `c1:${"1".repeat(64)}`, sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, T);
    cupos.otorgar({ usuario: "usr_1", cuenta: null, origen: "gratis", ref: "gratis:usr_1", sorteos: 3, dias: 60 }, T);
    sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES ('a', ?, ?, 'b', 'localhost', 'alterada', 1, 1)", cuentaC(5), p);
    const r = personas.resumen(T);
    expect(r).toEqual({ personas: 1, llaves: { alterada: 1 }, prometidosPortero: 3, regalosUnicos: { llave: 1 }, regalosSinHuella: 1 });
    expect(JSON.stringify(r)).not.toContain("v1:");
  });
});

describe("marcar una cuenta perdida", () => {
  function conCuenta(e: ReturnType<typeof nuevo>, persona: string, c: string, estado = "activa") {
    e.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, ?, ?)",
      `cred-${c}`,
      c,
      persona,
      `pub-${c}`,
      estado,
      T,
      T,
    );
  }

  it("sin fila, sin-llave; de otra persona, ajena; propia, perdida, y otra vez igual sin mover su hora", () => {
    const e = nuevo();
    const ana = `v1:${"a".repeat(64)}`;
    const beto = `v1:${"b".repeat(64)}`;
    conCuenta(e, ana, cuentaC(1));
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(2) }, T + 1)).toBe("sin-llave");
    expect(e.personas.marcarPerdida({ persona: beto, huella: null, cuenta: cuentaC(1) }, T + 1)).toBe("ajena");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(1) }, T + 1)).toBe("ok");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(1) }, T + 9)).toBe("ok");
    expect(e.sql.exec("SELECT estado, actualizada FROM cuentas_llave").toArray()).toEqual([{ estado: "perdida", actualizada: T + 1 }]);
    expect(e.personas.leer(ana)).toMatchObject({ persona: ana });
  });

  it("solo desde activa o alterada: una que se está creando da creando y su fila queda como está; una rechazada, sin-llave", () => {
    const e = nuevo();
    const ana = `v1:${"a".repeat(64)}`;
    conCuenta(e, ana, cuentaC(1), "creando");
    conCuenta(e, ana, cuentaC(2), "rechazada");
    conCuenta(e, ana, cuentaC(3), "alterada");
    conCuenta(e, ana, cuentaC(4), "activa");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(1) }, T + 1)).toBe("creando");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(2) }, T + 1)).toBe("sin-llave");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(3) }, T + 1)).toBe("ok");
    expect(e.personas.marcarPerdida({ persona: ana, huella: null, cuenta: cuentaC(4) }, T + 1)).toBe("ok");
    expect(e.sql.exec("SELECT cuenta, estado, actualizada FROM cuentas_llave ORDER BY cuenta").toArray()).toEqual([
      { cuenta: cuentaC(1), estado: "creando", actualizada: T },
      { cuenta: cuentaC(2), estado: "rechazada", actualizada: T },
      { cuenta: cuentaC(3), estado: "perdida", actualizada: T + 1 },
      { cuenta: cuentaC(4), estado: "perdida", actualizada: T + 1 },
    ]);
  });

  it("bloqueada: no marca nada ni toca su fila, antes de mirar la cuenta", () => {
    const e = nuevo();
    const ana = `v1:${"a".repeat(64)}`;
    conCuenta(e, ana, cuentaC(1));
    e.personas.entrar({ persona: ana, huella: `c1:${"1".repeat(64)}` }, T);
    e.sql.exec("UPDATE personas SET bloqueada = 1");
    const antes = e.personas.leer(ana);
    for (const cuenta of [cuentaC(1), cuentaC(2)]) expect(e.personas.marcarPerdida({ persona: ana, huella: `c1:${"2".repeat(64)}`, cuenta }, T + 5), cuenta).toBe("bloqueada");
    expect(e.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
    expect(e.personas.leer(ana)).toEqual(antes);
  });
});

describe("los topes de crear", () => {
  const f = (estado: string, gastada: number, creada: number, actualizada = creada): FilaParaTopes => ({ estado, gastada, creada, actualizada });

  it("sin cuentas, se puede", () => {
    expect(topesDeCrear([], T)).toEqual({ activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null, que: null });
  });

  it("dos por cada 24 horas: dos que cobraron o están en curso frenan hasta que la primera cumple un día", () => {
    expect(topesDeCrear([f("activa", 1, T - 1000)], T)).toMatchObject({ puedeCrear: true, que: null });
    expect(topesDeCrear([f("activa", 1, T - 5000), f("activa", 1, T - 1000)], T)).toEqual({ activas: 2, maxActivas: 4, puedeCrear: false, proximaEn: T - 5000 + DIA_MS, que: "dia" });
    expect(topesDeCrear([f("activa", 1, T - 5000), f("creando", 0, T - 1000)], T)).toMatchObject({ puedeCrear: false, que: "dia" });
    // Una rechazada que nunca cobró no cuenta.
    expect(topesDeCrear([f("activa", 1, T - 5000), f("rechazada", 0, T - 1000)], T)).toMatchObject({ puedeCrear: true });
    expect(topesDeCrear([f("activa", 1, T - DIA_MS), f("activa", 1, T - 1000)], T)).toMatchObject({ puedeCrear: true });
  });

  it("tres cada 30 días, y el más viejo libera", () => {
    const tres = [f("activa", 1, T - 20 * DIA_MS), f("activa", 1, T - 10 * DIA_MS), f("activa", 1, T - 2 * DIA_MS)];
    expect(topesDeCrear(tres, T)).toEqual({ activas: 3, maxActivas: 4, puedeCrear: false, proximaEn: T + 10 * DIA_MS, que: "30d" });
    expect(topesDeCrear(tres, T + 10 * DIA_MS)).toMatchObject({ puedeCrear: true });
  });

  it("hasta 4 entre creando y activa; una alterada o perdida no cuenta entre las 4", () => {
    const viejas = [0, 1, 2, 3].map((i) => f("activa", 1, T - (40 + i * 40) * DIA_MS));
    expect(topesDeCrear(viejas, T)).toEqual({ activas: 4, maxActivas: 4, puedeCrear: false, proximaEn: null, que: "activas" });
    const conAlterada = [...viejas.slice(0, 3), f("alterada", 1, T - 300 * DIA_MS)];
    expect(topesDeCrear(conAlterada, T)).toMatchObject({ activas: 3, puedeCrear: true });
  });

  it("una creación dentro de las 72 horas de marcar una perdida no cuenta en los 30 días, hasta dos", () => {
    // Tres creadas en el mes, la primera marcada perdida, y otra creada a las 10 horas de marcarla.
    const marca = T - 5 * DIA_MS;
    const filas = [f("perdida", 1, T - 25 * DIA_MS, marca), f("activa", 1, T - 15 * DIA_MS), f("activa", 1, marca + 10 * HORA)];
    expect(topesDeCrear(filas, T)).toMatchObject({ puedeCrear: true, que: null });
    // Sin la perdida (la misma cuenta activa), las tres cuentan y frenan.
    expect(topesDeCrear([f("activa", 1, T - 25 * DIA_MS), filas[1] as FilaParaTopes, filas[2] as FilaParaTopes], T)).toMatchObject({ puedeCrear: false, que: "30d" });
    // A las 73 horas ya no es un reemplazo.
    const tarde = [f("perdida", 1, T - 25 * DIA_MS, marca), f("activa", 1, T - 15 * DIA_MS), f("activa", 1, marca + 73 * HORA)];
    expect(topesDeCrear(tarde, T)).toMatchObject({ puedeCrear: false, que: "30d" });
  });

  it("una perdida que nunca cobró (gastada en 0) no libera nada", () => {
    const marca = T - 5 * DIA_MS;
    // Tres creaciones cobradas en el mes, una a las 10 horas de marcar perdida una cuenta de hace 40 días.
    const otras = [f("activa", 1, T - 20 * DIA_MS), f("activa", 1, T - 15 * DIA_MS), f("activa", 1, marca + 10 * HORA)];
    // Si esa perdida cobró, libera la de las 10 horas y se puede.
    expect(topesDeCrear([f("perdida", 1, T - 40 * DIA_MS, marca), ...otras], T)).toMatchObject({ puedeCrear: true, que: null });
    // Si nunca cobró, no es una exención: las tres cuentan y frenan.
    expect(topesDeCrear([f("perdida", 0, T - 40 * DIA_MS, marca), ...otras], T)).toMatchObject({ puedeCrear: false, que: "30d" });
  });
});
