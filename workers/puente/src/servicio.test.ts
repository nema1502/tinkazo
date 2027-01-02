// El servicio entero sobre un mundo de mentira: lo que se ve, lo que se puede pedir y lo que nunca se muestra.
import { describe, expect, it } from "vitest";
import type { EntornoDelPuente } from "./config";
import { FirmanteDeOrigen } from "./firma";
import { COBROS, CUENTA_DE_PASO, DOLARES, LLAVE_DE_PRUEBA, MundoFalso, PAGADORA, entornoDePrueba, sinRed } from "./mundo-falso";
import { ACCIONES, Servicio } from "./servicio";

function servicio(cambios: Partial<EntornoDelPuente> = {}, w = new MundoFalso()) {
  const s = () => new Servicio(entornoDePrueba(cambios), w.sql, { puertos: w.puertos(), ahora: () => w.ahora });
  return { w, s: s(), otro: s };
}
/** Da vueltas como la alarma, hasta que no quede nada andando. */
async function andar(w: MundoFalso, s: Servicio): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const { enMs } = await s.vuelta();
    w.avanzar(Math.max(enMs, 1));
    if (!s.libro.vivo() && enMs >= 60_000) return;
  }
}
const conSaldo = (dolares: number) => {
  const w = new MundoFalso();
  w.saldo = DOLARES(dolares) + w.red.resto;
  return w;
};
const motivos = (s: Servicio) => (s.estado().atencion as Array<{ motivo: string }>).map((a) => a.motivo);

describe("lo que se ve", () => {
  it("la ruta pública dice que vive, cuándo fue la última vuelta y si conviene cobrar, y nada más", async () => {
    const { w, s } = servicio({}, conSaldo(12));
    expect(s.publico()).toEqual({ servicio: "puente", ultimaVuelta: null, cobrar: true });
    await s.vuelta();
    expect(s.publico()).toEqual({ servicio: "puente", ultimaVuelta: new Date(w.ahora).toISOString(), cobrar: true });
    w.avanzar(60_000);
    w.robar(DOLARES(3));
    w.avanzar(60_000);
    await s.vuelta();
    expect(s.publico().cobrar).toBe(false);
    await s.operar("visto");
    expect(s.publico().cobrar).toBe(true);
  });

  it("con cobrar en falso sigue así aunque después se rompa la configuración o se cambie la cuenta", async () => {
    const { w, s } = servicio({}, conSaldo(12));
    await s.vuelta();
    w.avanzar(60_000);
    w.robar(DOLARES(3));
    w.avanzar(60_000);
    await s.vuelta();
    for (const cambios of [{ PUENTE_LLAVE_ORIGEN: "" }, { PUENTE_CUENTA: `0x${"11".repeat(20)}` }, { PUENTE: "0" }]) {
      const otro = servicio(cambios, w).s;
      await otro.vuelta();
      expect(otro.publico().cobrar, JSON.stringify(cambios)).toBe(false);
    }
  });

  it("el estado de un pase de punta a punta: cuánto hay, cuánta comisión queda y los números", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    await s.vuelta();
    expect(s.estado()).toMatchObject({ como: "prendido", mal: [], falta: [], pase: { que: "pase", monto: "60.000000", estado: "armado", lugar: 0 }, salioHoy: "60.000000" });
    await andar(w, s);
    const e = s.estado();
    expect(e).toMatchObject({
      pase: null,
      atencion: [],
      cuentas: { paso: CUENTA_DE_PASO, destino: COBROS, pagadora: PAGADORA.publicKey() },
      hay: { dolares: "0.500000", comision: { stellar: { libres: "10.0000000", pases: 380 } }, servidores: { origen: { contestan: 3, de: 3 }, stellar: { contestan: 2, de: 2 } } },
      ultimos: [{ estado: "llegado", quema: w.quemas[0]?.t.numero, llegada: w.entregas[0]?.numero, deOtro: false }],
    });
    expect((e.registro as Array<{ palabra: string }>).map((r) => r.palabra)).toContain("va-llegado");
  });

  it("dice cuánto llegó por el puente en total, también lo de una cuenta de paso anterior, y nada de lo que no llegó", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    expect(s.estado().llegaron).toEqual({ pases: 0, dolares: "0.000000" });
    w.permitido = 0n;
    await s.vuelta();
    expect(s.estado().llegaron).toEqual({ pases: 0, dolares: "0.000000" });
    await andar(w, s);
    w.saldo += DOLARES(70.25);
    await andar(w, s);
    expect(s.estado().llegaron).toEqual({ pases: 2, dolares: "130.250000" });
    // Uno que la red deshizo no llegó.
    w.saldo += DOLARES(55);
    w.deshace = 1;
    await andar(w, s);
    expect(s.estado().llegaron).toEqual({ pases: 2, dolares: "130.250000" });
    const LLAVE = "0b".repeat(32);
    const nuevo = servicio({ PUENTE_LLAVE_ORIGEN: LLAVE, PUENTE_CUENTA: new FirmanteDeOrigen(LLAVE, "arc-de-prueba", COBROS, 1n).cuenta }, w).s;
    expect(nuevo.estado()).toMatchObject({ ultimos: [], llegaron: { pases: 2, dolares: "130.250000" } });
    expect(w.entregas.reduce((a, e) => a + e.monto / 10n, 0n)).toBe(DOLARES(130.25));
  });

  it("después de varios que la red deshizo, seguir no prueba de nuevo y pasar sí", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    w.deshace = 4;
    for (let i = 0; i < 400 && w.deshace; i++) w.avanzar(Math.min(60_000, Math.max(1, (await s.vuelta()).enMs)));
    for (let i = 0; i < 20 && s.libro.vivo(); i++) w.avanzar(Math.max(1, (await s.vuelta()).enMs));
    expect(motivos(s)).toContain("pases-deshechos");
    await s.operar("pausar");
    await s.operar("seguir");
    await s.vuelta();
    expect(s.estado().pase).toBeNull();
    expect(await s.operar("pasar")).toMatchObject({ dice: "salio" });
    await andar(w, s);
    expect(w.entregas.length).toBe(1);
  });

  it("dice con qué variables está andando, escritas como en wrangler.toml", async () => {
    const { s } = servicio({ PUENTE_ENSAYO: "1", PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "300", PUENTE_MINIMO: "0.5", PUENTE_TOPE_GWEI: "90" });
    expect(s.estado().variables).toEqual({ PUENTE: "1", PUENTE_ENSAYO: "1", PUENTE_CORTE: "0", PUENTE_JUNTA: "50", PUENTE_HORAS: "24", PUENTE_MINIMO: "0.5", PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "300", PUENTE_TOPE_GWEI: "90" });
    expect(servicio().s.estado().variables).toMatchObject({ PUENTE_TOPE_GWEI: "" });
    expect(servicio({ PUENTE: "0", PUENTE_LLAVE_ORIGEN: "" }).s.estado().variables).toEqual({ PUENTE: "0", PUENTE_ENSAYO: "0", PUENTE_CORTE: "0" });
  });

  it("las variables que muestra son las que hay en wrangler.toml, sin faltar ninguna que cambie lo que hace", async () => {
    const { readFileSync } = await import("node:fs");
    const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    const escritas = [...new Set([...toml.matchAll(/^(PUENTE[A-Z_]*) = "/gm)].map((m) => m[1] as string))].filter((n) => !["PUENTE_DESTINO", "PUENTE_CUENTA", "PUENTE_PAGADORA"].includes(n));
    expect(Object.keys(servicio().s.estado().variables as object).sort()).toEqual(escritas.sort());
  });

  it("nunca muestra una llave, una clave, una transacción firmada ni un comprobante, en ningún momento del pase", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    w.permitido = 0n;
    const prohibido = [LLAVE_DE_PRUEBA, PAGADORA.secret(), entornoDePrueba().PUENTE_CLAVE_LEER, entornoDePrueba().PUENTE_CLAVE_OPERAR, w.comprobanteBueno];
    for (let i = 0; i < 40; i++) {
      const { enMs } = await s.vuelta();
      const t = JSON.stringify([s.estado(), s.publico()]);
      for (const x of prohibido) expect(t).not.toContain(x);
      const v = s.libro.vivo();
      for (const x of [v?.sobre, v?.mensaje, ...(v?.envios.map((y) => y.cruda) ?? [])]) if (x) expect(t).not.toContain(x);
      w.avanzar(Math.max(1, Math.min(enMs, 60_000)));
    }
    expect(w.entregas.length).toBe(1);
  });

  it.each<[string, Partial<EntornoDelPuente>, object]>([
    ["recién desplegado, sin nada", { PUENTE: "0", PUENTE_PAGADORA: "", PUENTE_LLAVE_ORIGEN: "", PUENTE_LLAVE_LLEGADA: "" }, { como: "apagado", mal: [], falta: ["PUENTE_PAGADORA", "PUENTE_LLAVE_ORIGEN", "PUENTE_LLAVE_LLEGADA"] }],
    ["apagado y completo", { PUENTE: "0" }, { como: "apagado", mal: [], falta: [] }],
    ["una llave de otra cuenta", { PUENTE: "0", PUENTE_LLAVE_ORIGEN: "0b".repeat(32) }, { como: "mal-configurado", mal: ["PUENTE_CUENTA"] }],
    ["prendido y sin la llave", { PUENTE_LLAVE_LLEGADA: "" }, { como: "mal-configurado", falta: ["PUENTE_LLAVE_LLEGADA"] }],
    ["la red mal escrita", { RED: "prueba" }, { como: "mal-configurado", mal: ["RED"] }],
    ["en ensayo", { PUENTE_ENSAYO: "1" }, { como: "ensayo" }],
    ["con el corte por variable", { PUENTE_CORTE: "1" }, { como: "cortado" }],
  ])("%s", async (_, cambios, dice) => {
    const { w, s } = servicio(cambios, conSaldo(60));
    await s.vuelta();
    expect(s.estado()).toMatchObject(dice);
    expect(w.mandadas.size).toBe(0);
    expect(s.libro.ultimos(1)).toEqual([]);
    expect(motivos(s)).toEqual([]);
    expect(s.publico().ultimaVuelta).not.toBeNull();
  });
});

describe("con un robo anotado", () => {
  async function robado(saldo = 12, robo = 3) {
    const { w, s } = servicio({ PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "300", PUENTE_JUNTA: "50" }, conSaldo(saldo));
    await s.vuelta();
    w.avanzar(60_000);
    w.robar(DOLARES(robo));
    w.avanzar(60_000);
    await s.vuelta();
    return { w, s };
  }

  it("mal configurado el aviso sigue a la vista, con su número", async () => {
    const { w } = await robado();
    for (const cambios of [{ PUENTE_TOPE: "cien" }, { PUENTE_LLAVE_ORIGEN: "" }]) {
      const roto = servicio(cambios, w).s;
      expect(roto.estado()).toMatchObject({ como: "mal-configurado", atencion: [{ motivo: "salida-de-afuera", cuantas: 1, numero: w.robos[0]?.numero }] });
    }
  });

  it("pasar, pedido una sola vez, saca todo: un pase atrás de otro, sin la junta ni el tope del día", async () => {
    const { w, s } = await robado();
    w.saldo = DOLARES(430) + w.red.resto;
    expect(await s.operar("pasar")).toMatchObject({ ok: true, dice: "salio" });
    await andar(w, s);
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([100, 100, 100, 100, 30].map(DOLARES));
    expect(w.saldo).toBe(w.red.resto);
    // Visto, vuelve a juntar y a respetar el tope.
    await s.operar("visto");
    w.avanzar(3_600_000);
    w.saldo += DOLARES(60);
    await andar(w, s);
    expect(w.entregas).toHaveLength(5);
    expect(await s.operar("pasar")).toMatchObject({ ok: false, dice: "tope-del-dia" });
  });

  it.each<[string, (w: MundoFalso) => void, string, (w: MundoFalso) => void]>([
    ["con un pase en camino", () => undefined, "ya-hay-uno", () => undefined],
    ["con la red sin contestar", (w) => (w.falla = (que) => que === "origen.saldo" && sinRed()), "sin-respuesta", (w) => (w.falla = null)],
    ["con los servidores sin coincidir", (w) => (w.mentira = (que, v) => (que === "origen.saldo" ? { ...(v as object), menor: 0n } : v)), "red-atrasada", (w) => (w.mentira = null)],
  ])("pasar, pedido una sola vez %s, saca igual todo lo que haya y lo que caiga después, hasta darlo por visto", async (cual, romper, dice, arreglar) => {
    const { w, s } = await robado();
    w.saldo = DOLARES(350) + w.red.resto;
    if (dice === "ya-hay-uno") await s.vuelta();
    romper(w);
    expect(await s.operar("pasar"), cual).toMatchObject({ ok: false, dice });
    w.avanzar(60_000);
    arreglar(w);
    await andar(w, s);
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([100, 100, 100, 50].map(DOLARES));
    // Un cobro que ya estaba abierto cae dos horas después: no espera a juntar ni al tope.
    w.avanzar(7_200_000);
    w.saldo += DOLARES(8);
    await andar(w, s);
    expect(w.entregas).toHaveLength(5);
    await s.operar("visto");
    w.avanzar(7_200_000);
    w.saldo += DOLARES(8);
    await andar(w, s);
    expect(w.entregas).toHaveLength(5);
  });

  it("un pedido de antes, sin relación con el robo, no vacía la cuenta", async () => {
    const { w, s } = servicio({ PUENTE_JUNTA: "50" }, conSaldo(12));
    await s.vuelta();
    w.falla = (que) => que === "origen.saldo" && sinRed();
    expect(await s.operar("pasar")).toMatchObject({ dice: "sin-respuesta" });
    w.avanzar(3 * 3_600_000);
    w.robar(DOLARES(3));
    w.avanzar(60_000);
    w.falla = null;
    await andar(w, s);
    expect(motivos(s)).toContain("salida-de-afuera");
    expect(w.entregas).toEqual([]);
  });

  it("la cuenta de salidas sube con cada una y no baja al darlas por vistas", async () => {
    const { w, s } = await robado();
    expect(s.estado().salidas).toEqual({ cuantas: 1, ultima: w.robos[0]?.numero });
    await s.operar("visto");
    expect(s.estado()).toMatchObject({ atencion: [], salidas: { cuantas: 1, ultima: w.robos[0]?.numero } });
  });

  it("con la cuenta cambiada, el pase que se había quemado se ve entero, no se puede cerrar y termina solo", async () => {
    const w = conSaldo(60);
    const { s } = servicio({}, w);
    w.demoraDeCircle = 400;
    for (let i = 0; i < 9 && s.libro.vivo()?.estado !== "quemado"; i++) w.avanzar(Math.max(1, (await s.vuelta()).enMs));
    w.robar(DOLARES(0.2));
    for (let i = 0; i < 9 && !s.libro.salida(); i++) w.avanzar(Math.max(30_000, (await s.vuelta()).enMs));
    const quema = w.quemas[0]?.t.numero;
    const LLAVE = "0b".repeat(32);
    const PUENTE_CUENTA = new FirmanteDeOrigen(LLAVE, "arc-de-prueba", COBROS, 1n).cuenta;
    const nuevo = servicio({ PUENTE_LLAVE_ORIGEN: LLAVE, PUENTE_CUENTA }, w).s;
    w.nonceUsado = 0;
    w.saldo = 0n;
    await nuevo.vuelta();
    expect(nuevo.estado()).toMatchObject({ pase: null, ultimos: [], anteriores: [{ estado: "quemado", quema, monto: "60.000000" }] });
    expect(await nuevo.operar("cerrar")).toMatchObject({ ok: false, dice: "lo-esta-terminando" });
    w.avanzar(3_600_000);
    await nuevo.vuelta();
    expect(nuevo.estado().atencion).toContainEqual(expect.objectContaining({ motivo: "cuenta-anterior", numero: quema }));
    w.demoraDeCircle = 1;
    for (let i = 0; i < 60 && !w.entregas.length; i++) w.avanzar(Math.max(1, Math.min(60_000, (await nuevo.vuelta()).enMs)));
    await nuevo.vuelta();
    expect(nuevo.estado()).toMatchObject({ anteriores: [{ estado: "llegado", quema, llegada: w.entregas[0]?.numero }] });
    expect(motivos(nuevo)).toEqual(["salida-de-afuera"]);
  });

  it("si la red deshace esos pases, no los repite sin parar", async () => {
    const { w, s } = await robado();
    w.deshace = 1_000;
    await s.operar("pasar");
    for (let i = 0; i < 300; i++) w.avanzar(Math.min(60_000, Math.max(1, (await s.vuelta()).enMs)));
    expect(w.cadena.length).toBeGreaterThan(1);
    expect(w.cadena.length).toBeLessThan(7);
  });
});

describe("lo que se puede pedir", () => {
  it("pausar no empieza otro y termina el que está, también después de reiniciarse, y seguir lo levanta", async () => {
    const { w, s, otro } = servicio({}, conSaldo(60));
    await s.vuelta();
    expect(await s.operar("pausar")).toMatchObject({ ok: true, dice: "en-pausa" });
    w.saldo += DOLARES(70);
    const nuevo = otro();
    expect(nuevo.estado()).toMatchObject({ como: "en-pausa" });
    await andar(w, nuevo);
    expect(w.entregas.length).toBe(1);
    expect(await nuevo.operar("pasar")).toMatchObject({ ok: false, dice: "no-empieza" });
    expect(await nuevo.operar("seguir")).toMatchObject({ ok: true, dice: "prendido" });
    await andar(w, nuevo);
    expect(w.entregas.length).toBe(2);
  });

  it("cortar para todo, y seguir no prende lo que las variables tienen apagado", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    await s.vuelta();
    await s.operar("cortar");
    for (let i = 0; i < 4; i++) {
      await s.vuelta();
      w.avanzar(60_000);
    }
    expect(w.mandadas.size).toBe(0);
    expect(s.estado()).toMatchObject({ como: "cortado", pase: { estado: "armado" } });
    const apagado = servicio({ PUENTE: "0" }, w).s;
    const r = await apagado.operar("seguir");
    expect(r.frase).toContain("las variables no lo dejan mandar");
    expect(r.frase).toContain('PUENTE en "1"');
    expect(r.frase).not.toContain("PUENTE_ENSAYO");
    // Apagado igual termina el que estaba a la mitad.
    await andar(w, apagado);
    expect(w.entregas.length).toBe(1);
  });

  it("pasar ahora en ensayo contesta qué haría y no manda nada", async () => {
    const { w, s } = servicio({ PUENTE_ENSAYO: "1" }, conSaldo(1.66));
    await s.vuelta();
    expect(s.estado().ensayo).toBeNull();
    expect(await s.operar("pasar")).toMatchObject({ ok: true, dice: "ensayo" });
    expect(s.estado().ensayo).toMatchObject({ que: "pase", monto: "1.660000", destino: COBROS, comisionDeCircle: "0" });
    expect(s.estado().pase).toBeNull();
    expect(w.mandadas.size).toBe(0);
  });

  it.each([
    ["pendiente-de-afuera", (w: MundoFalso) => void (w.esperanDeAfuera = 1)],
    ["sin-comision-origen", (w: MundoFalso) => void (w.fondos = 1n)],
  ])("pasar ahora con %s dice que no se insista y qué hacer", async (dice, romper) => {
    const { s, w } = servicio({}, conSaldo(60));
    romper(w);
    const r = await s.operar("pasar");
    expect(r).toMatchObject({ ok: false, dice });
    expect(r.frase).toContain("No insistas");
    expect(r.frase).toContain("cambiá la cuenta de paso");
  });

  const APAGADO: Array<[string, Partial<EntornoDelPuente>, string[]]> = [
    ["apagado", { PUENTE: "0" }, ['PUENTE en "1"']],
    ["en ensayo", { PUENTE_ENSAYO: "1" }, ['PUENTE_ENSAYO en "0"']],
    ["cortado por variable", { PUENTE_CORTE: "1" }, ['PUENTE_CORTE en "0"']],
    ["todo junto", { PUENTE: "0", PUENTE_ENSAYO: "1", PUENTE_CORTE: "1" }, ['PUENTE en "1"', 'PUENTE_ENSAYO en "0"', 'PUENTE_CORTE en "0"']],
  ];
  it.each(APAGADO)("con plata que se están llevando y el puente %s: dice qué variable cambiar, seguir no dice que anda, y con eso sale todo", async (_, cambios, poner) => {
    const w = conSaldo(60);
    const { s } = servicio(cambios, w);
    await s.vuelta();
    w.avanzar(60_000);
    w.robar(DOLARES(3));
    w.avanzar(60_000);
    await s.vuelta();
    for (const r of [await s.operar("pasar"), await s.operar("seguir"), await s.operar("pasar")]) {
      for (const p of poner) expect(r.frase).toContain(p);
      expect(r.frase).toContain("wrangler.toml");
      expect(r.frase).not.toContain("Sigue andando");
      expect(r.frase).not.toContain("pedí seguir");
    }
    expect([w.mandadas.size, s.libro.pedido()]).toEqual([0, null]);
    const andando = servicio({}, w).s;
    expect(await andando.operar("pasar")).toMatchObject({ ok: true, dice: "salio" });
    await andar(w, andando);
    expect(w.entregas.map((e) => e.monto / 10n)).toEqual([DOLARES(57)]);
  });

  it("en pausa o cortado a mano, pasar dice que primero se pide seguir, y no manda a tocar las variables", async () => {
    for (const freno of ["pausar", "cortar"] as const) {
      const { s } = servicio({}, conSaldo(60));
      await s.operar(freno);
      const r = await s.operar("pasar");
      expect(r).toMatchObject({ ok: false, dice: "no-empieza" });
      expect(r.frase).toContain("pedí seguir");
      expect(r.frase).not.toContain("wrangler.toml");
      expect(await s.operar("seguir")).toMatchObject({ dice: "prendido", frase: "Sigue andando." });
      expect(await s.operar("pasar")).toMatchObject({ dice: "salio" });
    }
  });

  it("sin terminar de configurar, seguir tampoco dice que anda", async () => {
    expect((await servicio({ PUENTE_LLAVE_ORIGEN: "" }).s.operar("seguir")).frase).toContain("falta configurar algo");
  });

  it("cerrar uno que ya salió y no llegó contesta qué hacer y no lo suelta", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    w.cambiarMensaje = (m) => void (m.vence = 9n);
    for (let i = 0; i < 60 && s.libro.vivo()?.estado !== "a-mano"; i++) w.avanzar(Math.max(1, (await s.vuelta()).enMs));
    const r = await s.operar("cerrar");
    expect(r).toMatchObject({ ok: false, dice: "ya-salio" });
    for (const x of ["scripts/puente.mjs terminar", "--si", "PUENTE_LLAVE_LLEGADA"]) expect(r.frase).toContain(x);
    expect(motivos(s)).toEqual(["comprobante-vence"]);
    w.llegaPorOtro();
    expect(await s.operar("cerrar")).toMatchObject({ ok: true, dice: "cerrado" });
  });

  it("uno de la cuenta anterior que no había salido: reintentar dice que se pida cerrar, y el estado dice qué traba a los de antes", async () => {
    const w = conSaldo(60);
    const { s } = servicio({}, w);
    w.atascada = true;
    for (let i = 0; i < 9 && s.libro.vivo()?.estado !== "mandado"; i++) w.avanzar(Math.max(1, (await s.vuelta()).enMs));
    s.libro.cambiar(s.libro.vivo() as NonNullable<ReturnType<typeof s.libro.vivo>>, { estado: "a-mano", motivo: "usada-por-afuera", antes: "mandado" }, w.ahora);
    const LLAVE = "0b".repeat(32);
    const nuevo = servicio({ PUENTE_LLAVE_ORIGEN: LLAVE, PUENTE_CUENTA: new FirmanteDeOrigen(LLAVE, "arc-de-prueba", COBROS, 1n).cuenta }, w).s;
    w.nonceUsado = 0;
    const r = await nuevo.operar("reintentar");
    expect(r).toMatchObject({ ok: true, dice: "vuelve-a-mirar" });
    expect(r.frase).toContain("pedí cerrar");
    expect(await nuevo.operar("cerrar")).toMatchObject({ ok: false, dice: "puede-entrar" });
    s.libro.frenar("red-atrasada", w.ahora);
    expect(nuevo.estado()).toMatchObject({ anteriores: [{ estado: "mandado", freno: "red-atrasada" }] });
    // Otra cosa usó su lugar: ya no puede entrar.
    w.nonceUsado = 1;
    expect(await nuevo.operar("cerrar")).toMatchObject({ ok: true, dice: "cerrado" });
    expect(nuevo.estado()).toMatchObject({ anteriores: [{ freno: null }] });
  });

  it("lo que quedó a mano se reintenta o se cierra, y cada pedido queda en el registro", async () => {
    const { w, s } = servicio({}, conSaldo(60));
    w.cambiarMensaje = (m) => void (m.vence = 9n);
    for (let i = 0; i < 60 && s.libro.vivo()?.estado !== "a-mano"; i++) w.avanzar(Math.max(1, (await s.vuelta()).enMs));
    expect(motivos(s)).toEqual(["comprobante-vence"]);
    w.cambiarMensaje = null;
    expect(await s.operar("reintentar")).toMatchObject({ ok: true });
    await andar(w, s);
    expect(w.entregas.length).toBe(1);
    expect(await s.operar("reintentar")).toMatchObject({ ok: false, dice: "nada-a-mano" });
    expect(await s.operar("cerrar")).toMatchObject({ ok: false, dice: "nada-a-mano" });
    expect(await s.operar("visto")).toMatchObject({ ok: false });
    const palabras = s.libro.sucesos(100).map((x) => x.palabra);
    expect(palabras.filter((p) => p === "operar-reintentar").length).toBe(2);
    for (const p of ["operar-cerrar", "operar-visto"]) expect(palabras).toContain(p);
  });

  it("sin terminar de configurar, las acciones que mueven algo dicen que falta y las demás andan", async () => {
    const { s } = servicio({ PUENTE_LLAVE_ORIGEN: "" });
    for (const a of ACCIONES) expect((await s.operar(a)).ok, a).toBe(["pausar", "cortar", "seguir"].includes(a));
    expect((await s.operar("pasar")).frase).toContain("Falta configurar");
  });

  it("lo que contesta está escrito para una persona: sin punto y coma ni comillas raras, con su punto final", async () => {
    const { readFileSync } = await import("node:fs");
    const fuente = readFileSync(new URL("./servicio.ts", import.meta.url), "utf8");
    const frases = [...fuente.matchAll(/"([A-ZÁÉÍÓÚ][a-záéíóú ][^"]{12,})"/g)].map((m) => m[1] as string);
    expect(frases.length).toBeGreaterThan(20);
    for (const f of frases) {
      expect(f).toMatch(/\.$/);
      expect(f).not.toMatch(/[;\u00ab\u00bb\u2013\u2014\u00b7\u2192]/);
    }
  });
});
