import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { ACTIVACIONES_POR_DIA, ACTIVAR_POR_CONEXION } from "../../workers/sala/src/activar";
import {
  DIAS_DE_LA_NOTA,
  anotarActivacion,
  antesDeActivar,
  contarRechazoDeActivar,
  crearTablasDeActivar,
  cupoDeCuenta,
  formaDeLaNota,
  leerCorteDeCuentas,
  motivoDeCorteDescartado,
  tomarNota,
} from "../../workers/sala/src/activar-cupos";
import { RECHAZOS_POR_CONEXION, RECHAZOS_POR_FICHA, VENTANA_CAMPANA_MS } from "../../workers/sala/src/campana";
import type { Ejecutar } from "../../workers/sala/src/registro";

/** Los topes de la activación en un SQLite de verdad, en memoria y sin reloj: la hora la pone cada prueba. */
const AHORA = Date.UTC(2026, 10, 21, 15, 0, 0);
const DIA = "2026-11-21";

let sql: Ejecutar;

beforeEach(() => {
  const db = new DatabaseSync(":memory:");
  sql = (consulta, ...parametros) => db.prepare(consulta).all(...parametros) as never;
  crearTablasDeActivar(sql);
});

describe("los pedidos de una conexión", () => {
  it("cada pedido que entra cuenta y al llegar al tope contesta cupo-conexion con el resto de la ventana", () => {
    for (let i = 0; i < ACTIVAR_POR_CONEXION; i++) expect(antesDeActivar(sql, { grupo: "g", ficha: `f${i}`, ahora: AHORA })).toEqual({ ok: true });
    const r = antesDeActivar(sql, { grupo: "g", ficha: "otra", ahora: AHORA });
    expect(r).toMatchObject({ ok: false, motivo: "cupo-conexion" });
    expect(r.ok === false && r.esperaS).toBeGreaterThan(0);
    expect(r.ok === false && r.esperaS).toBeLessThanOrEqual(VENTANA_CAMPANA_MS / 1000);
  });

  it("otra conexión no se ve afectada", () => {
    for (let i = 0; i < ACTIVAR_POR_CONEXION; i++) antesDeActivar(sql, { grupo: "g", ficha: `f${i}`, ahora: AHORA });
    expect(antesDeActivar(sql, { grupo: "h", ficha: "f", ahora: AHORA })).toEqual({ ok: true });
  });

  it("en la ventana siguiente el contador vuelve a cero", () => {
    for (let i = 0; i < ACTIVAR_POR_CONEXION; i++) antesDeActivar(sql, { grupo: "g", ficha: `f${i}`, ahora: AHORA });
    expect(antesDeActivar(sql, { grupo: "g", ficha: "f", ahora: AHORA + VENTANA_CAMPANA_MS })).toEqual({ ok: true });
  });
});

describe("los rechazos de sesión", () => {
  it("una misma ficha rechazada llega al tope y deja de preguntar", () => {
    for (let i = 0; i < RECHAZOS_POR_FICHA; i++) contarRechazoDeActivar(sql, { grupo: "g", ficha: "mala", ahora: AHORA });
    expect(antesDeActivar(sql, { grupo: "g", ficha: "mala", ahora: AHORA })).toMatchObject({ ok: false, motivo: "rechazos" });
    expect(antesDeActivar(sql, { grupo: "g", ficha: "buena", ahora: AHORA })).toEqual({ ok: true });
  });

  it("la conexión suma solo la primera vez que ve una ficha mala: repetirla no la deja sin tope", () => {
    for (let i = 0; i < RECHAZOS_POR_FICHA; i++) contarRechazoDeActivar(sql, { grupo: "g", ficha: "mala", ahora: AHORA });
    const filas = sql<{ n: number }>("SELECT n FROM activar_rechazos WHERE grupo = 'g'");
    expect(filas).toEqual([{ n: 1 }]);
  });

  it("con muchas fichas distintas rechazadas la conexión llega a su tope", () => {
    for (let i = 0; i < RECHAZOS_POR_CONEXION; i++) contarRechazoDeActivar(sql, { grupo: "g", ficha: `m${i}`, ahora: AHORA });
    expect(antesDeActivar(sql, { grupo: "g", ficha: "buena", ahora: AHORA })).toMatchObject({ ok: false, motivo: "rechazos" });
    expect(antesDeActivar(sql, { grupo: "h", ficha: "buena", ahora: AHORA })).toEqual({ ok: true });
  });

  it("al pasar la ventana se olvidan los rechazos", () => {
    for (let i = 0; i < RECHAZOS_POR_FICHA; i++) contarRechazoDeActivar(sql, { grupo: "g", ficha: "mala", ahora: AHORA });
    expect(antesDeActivar(sql, { grupo: "g", ficha: "mala", ahora: AHORA + VENTANA_CAMPANA_MS })).toEqual({ ok: true });
    expect(sql("SELECT 1 FROM activar_ficha")).toEqual([]);
  });
});

describe("la nota de la comisión", () => {
  const tomar = (nota: string, evento: string, ahora = AHORA) => tomarNota(sql, { nota, evento, ahora });

  it("la primera activación se queda con la nota y otro evento con la misma nota no la toma", () => {
    expect(tomar("1234567890123", "evento-a")).toBe(true);
    expect(tomar("1234567890123", "evento-b")).toBe(false);
    expect(tomar("1234567890123", "evento-a")).toBe(true);
    expect(tomar("9999999999999", "evento-b")).toBe(true);
  });

  it("pasados los 31 días la nota se libera y se borra", () => {
    tomar("1234567890123", "evento-a");
    const despues = AHORA + DIAS_DE_LA_NOTA * 86_400_000 + 1;
    expect(tomar("1234567890123", "evento-b", despues)).toBe(true);
    expect(sql<{ evento: string }>("SELECT evento FROM activar_nota")).toEqual([{ evento: "evento-b" }]);
  });
});

describe("con qué forma ya se activó un evento, sin tomar la nota", () => {
  const tomar = (nota: string, evento: string, cuentas: boolean, ahora = AHORA) => tomarNota(sql, { nota, evento, ahora, cuentas });
  const forma = (nota: string, evento: string, ahora = AHORA) => formaDeLaNota(sql, { nota, evento, ahora });
  /** Lo que Tus campañas guardó de una activación: solo importa el texto. */
  const guardada = (evento: string, texto: Record<string, unknown>) =>
    sql(
      "INSERT INTO campanas_de_cuenta (cuenta, evento, texto, firma, empresa, zona, abre_ms, cierra_ms, sorteo_ms, en_ms, hasta_ms) " +
        "VALUES ('G', ?, ?, 'f', 'e', 'UTC', 0, 0, 0, 0, ?)",
      evento,
      JSON.stringify(texto),
      AHORA + 86_400_000,
    );
  /** Una nota tomada por la sala de antes del cambio: sin decir su forma. */
  const deAntes = (nota: string, evento: string) =>
    sql("INSERT INTO activar_nota (nota, evento, hasta) VALUES (?, ?, ?)", nota, evento, AHORA + DIAS_DE_LA_NOTA * 86_400_000);

  it("sin activación no es de nadie, y mirarla no la toma ni escribe nada", () => {
    expect(forma("1234567890123", "evento-a")).toBeNull();
    expect(sql("SELECT 1 FROM activar_nota")).toEqual([]);
    expect(tomar("1234567890123", "evento-b", false)).toBe(true);
  });

  it("tomada por una de cuentas es cuentas, y por una de personas es otra", () => {
    tomar("1234567890123", "evento-a", true);
    tomar("9999999999999", "evento-b", false);
    expect(forma("1234567890123", "evento-a")).toBe("cuentas");
    expect(forma("9999999999999", "evento-b")).toBe("otra");
    // Otro evento con la misma nota no ve ninguna forma: la nota no es suya.
    expect(forma("1234567890123", "evento-c")).toBeNull();
  });

  it("la forma no cambia con la misma nota: personas primero y cuentas después sigue siendo otra", () => {
    tomar("1234567890123", "evento-a", false);
    expect(tomar("1234567890123", "evento-a", true)).toBe(true);
    expect(forma("1234567890123", "evento-a")).toBe("otra");
    tomar("9999999999999", "evento-b", true);
    expect(tomar("9999999999999", "evento-b", false)).toBe(true);
    expect(forma("9999999999999", "evento-b")).toBe("cuentas");
  });

  it("pasados los 31 días ya no es de nadie, aunque la fila siga escrita", () => {
    tomar("1234567890123", "evento-a", true);
    const despues = AHORA + DIAS_DE_LA_NOTA * 86_400_000 + 1;
    expect(forma("1234567890123", "evento-a", despues)).toBeNull();
    expect(forma("1234567890123", "evento-a", AHORA + DIAS_DE_LA_NOTA * 86_400_000)).toBe("cuentas");
  });

  it("una nota de antes del cambio la dice el texto guardado: de personas es otra, de cuentas es cuentas, sin texto null", () => {
    deAntes("1111111111111", "evento-p");
    guardada("evento-p", { evento: "evento-p", identidad: "persona" });
    deAntes("2222222222222", "evento-c");
    guardada("evento-c", { evento: "evento-c" });
    deAntes("3333333333333", "evento-s");
    expect(forma("1111111111111", "evento-p")).toBe("otra");
    expect(forma("2222222222222", "evento-c")).toBe("cuentas");
    expect(forma("3333333333333", "evento-s")).toBeNull();
  });

  it("una de cuentas que vuelve a tomar una nota de antes del cambio la deja dicha", () => {
    deAntes("3333333333333", "evento-s");
    expect(tomar("3333333333333", "evento-s", true)).toBe(true);
    expect(forma("3333333333333", "evento-s")).toBe("cuentas");
  });

  it("un Worker de antes, que no dice la forma, deja la nota sin decirla: la dice el texto guardado y no queda de personas", () => {
    expect(tomarNota(sql, { nota: "4444444444444", evento: "evento-v", ahora: AHORA })).toBe(true);
    expect(sql("SELECT cuentas FROM activar_nota WHERE nota = '4444444444444'")).toEqual([{ cuentas: null }]);
    guardada("evento-v", { evento: "evento-v" });
    expect(forma("4444444444444", "evento-v")).toBe("cuentas");
    // La de cuentas que vuelve después la deja dicha.
    expect(tomar("4444444444444", "evento-v", true)).toBe(true);
    expect(sql("SELECT cuentas FROM activar_nota WHERE nota = '4444444444444'")).toEqual([{ cuentas: 1 }]);
  });

  it("la tabla de antes, sin la columna, la recibe sin perder sus filas", () => {
    const db = new DatabaseSync(":memory:");
    const viejo: Ejecutar = (consulta, ...parametros) => db.prepare(consulta).all(...parametros) as never;
    viejo("CREATE TABLE activar_nota (nota TEXT PRIMARY KEY, evento TEXT NOT NULL, hasta INTEGER NOT NULL)");
    viejo("INSERT INTO activar_nota (nota, evento, hasta) VALUES ('1234567890123', 'evento-a', ?)", AHORA + 86_400_000);
    crearTablasDeActivar(viejo, AHORA);
    crearTablasDeActivar(viejo, AHORA + 1);
    expect(viejo("SELECT nota, evento, cuentas FROM activar_nota")).toEqual([{ nota: "1234567890123", evento: "evento-a", cuentas: null }]);
  });
});

describe("el corte histórico de las campañas de cuentas", () => {
  /** Lo lee la prueba directamente de la tabla: la activación no lo consulta. */
  const guardado = (base: Ejecutar): number | undefined => base<{ ms: number }>("SELECT ms FROM activar_corte WHERE clave = 'cuentas'")[0]?.ms;

  it("es la primera vez que corrió la sala y no se mueve después", () => {
    const db = new DatabaseSync(":memory:");
    const otro: Ejecutar = (consulta, ...parametros) => db.prepare(consulta).all(...parametros) as never;
    crearTablasDeActivar(otro, AHORA);
    crearTablasDeActivar(otro, AHORA + 86_400_000);
    expect(guardado(otro)).toBe(AHORA);
  });

  /** Después del día del cambio, que es lo menos que acepta el corte que se pasa al desplegar. */
  const DESPLIEGUE = Date.UTC(2026, 11, 1, 12, 0, 0);
  const nueva = (): Ejecutar => {
    const db = new DatabaseSync(":memory:");
    return (consulta, ...parametros) => db.prepare(consulta).all(...parametros) as never;
  };

  it("con la hora del despliegue, es esa y no la del primer despertar del objeto", () => {
    const otro = nueva();
    crearTablasDeActivar(otro, DESPLIEGUE + 3 * 3_600_000, DESPLIEGUE);
    expect(guardado(otro)).toBe(DESPLIEGUE);
  });

  it("la hora del despliegue adelanta un corte guardado posterior, y nunca lo atrasa", () => {
    const otro = nueva();
    crearTablasDeActivar(otro, DESPLIEGUE + 3 * 3_600_000);
    crearTablasDeActivar(otro, DESPLIEGUE + 4 * 3_600_000, DESPLIEGUE);
    expect(guardado(otro)).toBe(DESPLIEGUE);
    // Otro despliegue con una hora posterior, o sin ninguna, no lo mueve.
    crearTablasDeActivar(otro, DESPLIEGUE + 6 * 3_600_000, DESPLIEGUE + 5 * 3_600_000);
    crearTablasDeActivar(otro, DESPLIEGUE + 7 * 3_600_000);
    expect(guardado(otro)).toBe(DESPLIEGUE);
  });

  it("la variable vale solo en milisegundos de 13 cifras, desde el día del cambio y no en el futuro", () => {
    const ahora = DESPLIEGUE + 60_000;
    expect(leerCorteDeCuentas(String(DESPLIEGUE), ahora)).toBe(DESPLIEGUE);
    expect(leerCorteDeCuentas(undefined, ahora)).toBeUndefined();
    expect(leerCorteDeCuentas("", ahora)).toBeUndefined();
    // En segundos, por error: no vale.
    expect(leerCorteDeCuentas(String(Math.floor(DESPLIEGUE / 1000)), ahora)).toBeUndefined();
    expect(leerCorteDeCuentas(`${DESPLIEGUE}.5`, ahora)).toBeUndefined();
    expect(leerCorteDeCuentas(` ${DESPLIEGUE}`, ahora)).toBeUndefined();
    expect(leerCorteDeCuentas(String(Date.UTC(2026, 10, 29)), ahora)).toBeUndefined();
    expect(leerCorteDeCuentas(String(ahora + 1), ahora)).toBeUndefined();
  });

  const ahora = DESPLIEGUE + 60_000;

  it("sin variable no hay motivo", () => {
    expect(motivoDeCorteDescartado(undefined, ahora)).toBeNull();
  });

  it("una hora buena no tiene motivo", () => {
    expect(motivoDeCorteDescartado(String(DESPLIEGUE), ahora)).toBeNull();
  });

  it("la cadena vacía, los segundos, un decimal y un espacio son mal-formado", () => {
    expect(motivoDeCorteDescartado("", ahora)).toBe("mal-formado");
    expect(motivoDeCorteDescartado(String(Math.floor(DESPLIEGUE / 1000)), ahora)).toBe("mal-formado");
    expect(motivoDeCorteDescartado(`${DESPLIEGUE}.5`, ahora)).toBe("mal-formado");
    expect(motivoDeCorteDescartado(` ${DESPLIEGUE}`, ahora)).toBe("mal-formado");
  });

  it("un corte anterior al 30 de noviembre es anterior", () => {
    expect(motivoDeCorteDescartado(String(Date.UTC(2026, 10, 29)), ahora)).toBe("anterior");
  });

  it("un corte en el futuro es futuro", () => {
    expect(motivoDeCorteDescartado(String(ahora + 1), ahora)).toBe("futuro");
  });

  it("coincide con leerCorteDeCuentas", () => {
    const valores: (string | undefined)[] = [
      undefined,
      "",
      String(DESPLIEGUE),
      String(Math.floor(DESPLIEGUE / 1000)),
      `${DESPLIEGUE}.5`,
      ` ${DESPLIEGUE}`,
      String(Date.UTC(2026, 10, 29)),
      String(ahora + 1),
    ];
    for (const valor of valores) {
      const motivo = motivoDeCorteDescartado(valor, ahora);
      const corte = leerCorteDeCuentas(valor, ahora);
      expect(motivo === null).toBe(corte !== undefined || valor === undefined);
    }
  });
});

describe("las campañas de una cuenta por día", () => {
  const cupo = (cuenta: string, evento: string, dia = DIA, ahora = AHORA) => cupoDeCuenta(sql, { cuenta, evento, dia, ahora });
  const anotar = (cuenta: string, evento: string, dia = DIA) => anotarActivacion(sql, { cuenta, evento, dia });

  it("caben cinco eventos distintos y el sexto no", () => {
    for (let i = 0; i < ACTIVACIONES_POR_DIA; i++) {
      expect(cupo("c", `e${i}`)).toEqual({ ok: true });
      anotar("c", `e${i}`);
    }
    const r = cupo("c", "e-nuevo");
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && r.esperaS).toBe(9 * 3600);
  });

  it("un evento ya activado hoy cabe siempre y anotarlo de nuevo no suma", () => {
    for (let i = 0; i < ACTIVACIONES_POR_DIA; i++) anotar("c", `e${i}`);
    anotar("c", "e0");
    expect(cupo("c", "e0")).toEqual({ ok: true });
    expect(sql<{ n: number }>("SELECT COUNT(*) AS n FROM activar_cuenta")[0]?.n).toBe(ACTIVACIONES_POR_DIA);
  });

  it("otra cuenta tiene su propio tope", () => {
    for (let i = 0; i < ACTIVACIONES_POR_DIA; i++) anotar("c", `e${i}`);
    expect(cupo("d", "e-nuevo")).toEqual({ ok: true });
  });

  it("al día siguiente vuelve a cero y se borra lo del día anterior", () => {
    for (let i = 0; i < ACTIVACIONES_POR_DIA; i++) anotar("c", `e${i}`);
    expect(cupo("c", "e-nuevo", "2026-11-22", AHORA + 86_400_000)).toEqual({ ok: true });
    expect(sql("SELECT 1 FROM activar_cuenta")).toEqual([]);
  });
});
