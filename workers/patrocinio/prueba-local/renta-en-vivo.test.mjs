// Lo puro de la tanda en vivo de la renta (renta-en-vivo.mjs) y su siembra (almacen.mjs), sin red: las cuentas de la tanda, lo que
// se espera de cada una, el juicio de la red después, y que la siembra deje filas que el portero lee.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { CREACION_REAL } from "../../../src/prueba-llave/datos-reales.ts";
import { TTL_MINIMO_PERSISTENTE } from "../../../src/prueba-llave/red.ts";
import { TOPE_RESTAURAR_CUENTA, UMBRALES_DE_RENTA, clavesDeLaCuenta } from "../src/llave/renta";
import { CODIGO_CUENTA, VERIFICADOR_DE_PRUEBA } from "./testnet-llave.mjs";
import { TABLAS_DE_LLAVE } from "../src/llave/tablas-llave";
import { leerTablas, sembrarParaLaRenta } from "./almacen.mjs";
import {
  EXTENDER_A_DE_PRUEBA,
  TOPE_RESTAURAR,
  UMBRAL_DE_PRUEBA,
  VIDA_MINIMA_DE_PRUEBA,
  clavesDeLaCreacion,
  cuentaDeUnaCreacion,
  cuentasDeLaTanda,
  filaDeLaTanda,
  juzgarLaTanda,
  ledgerDelDia,
  nombreDeClave,
  personaDeLaTanda,
  planDeLaTanda,
  sinTrabajo,
} from "./renta-en-vivo.mjs";

const REAL = "CD4I4P74ZZAFEYD4XIJTSX3EFFDBVQ2E2NQON6PT5E2GECCFEIVDSRQI";

describe("las constantes son las del portero y las de la red de prueba", () => {
  it("umbral, extensión, vida mínima y tope de restaurar", () => {
    expect(UMBRAL_DE_PRUEBA).toBe(UMBRALES_DE_RENTA.testnet.umbral);
    expect(EXTENDER_A_DE_PRUEBA).toBe(UMBRALES_DE_RENTA.testnet.extenderA);
    expect(VIDA_MINIMA_DE_PRUEBA).toBe(TTL_MINIMO_PERSISTENTE);
    expect(TOPE_RESTAURAR).toBe(TOPE_RESTAURAR_CUENTA);
  });
});

describe("las cuentas de la tanda", () => {
  it("la creación real: su cuenta, su firmante (la llave de 65 bytes y la credencial) y sus cuatro claves, como las ve el portero", () => {
    const c = cuentaDeUnaCreacion(CREACION_REAL);
    expect(c.cuenta).toBe(REAL);
    expect(c.verificador).toBe(VERIFICADOR_DE_PRUEBA);
    const llave = Buffer.from(c.publicKey, "base64url");
    expect(llave).toHaveLength(65);
    expect(llave[0]).toBe(0x04);
    expect(Buffer.from(c.credentialId, "base64url").length).toBeGreaterThan(0);
    expect(c.claves.map(nombreDeClave).sort()).toEqual(["ContextRuleData", "SignerData", "SignerLookup", "instancia"]);
    // Las mismas que saca el portero de un sobre sin claves guardadas (sin la del nonce del desplegador del kit, que es temporal).
    expect(clavesDeLaCuenta({ cuenta: REAL, claves: null, sobre: CREACION_REAL.envelopeXdr }).sort()).toEqual([...c.claves].sort());
  });

  it("referencia y archivar salen de .prueba.json con solo lo público, y si falta una lanza sin mostrar nada", () => {
    const cuenta = { estado: "creada", cuenta: REAL, publicKey: "BA", credentialId: "Y3", rpId: "localhost", nacimiento: { sobre: CREACION_REAL.envelopeXdr, ledger: 5_924_414, hash: "aa", hashInterno: "bb" }, autenticador: { secreto: "nunca" } };
    const tanda = cuentasDeLaTanda({ llave: { referencia: cuenta, archivar: cuenta } });
    expect(tanda.map((c) => c.etiqueta)).toEqual(["referencia", "archivar", "real"]);
    expect(tanda[0]).not.toHaveProperty("autenticador");
    expect(tanda[0].claves).toEqual(clavesDeLaCreacion(CREACION_REAL.envelopeXdr, REAL));
    expect(() => cuentasDeLaTanda({ llave: { referencia: cuenta } })).toThrow(/le falta la cuenta de sellar "archivar"/);
    // Con una cuenta fresca creada, va cuarta, también con solo lo público. A medio crear, no va.
    const conFresca = cuentasDeLaTanda({ llave: { referencia: cuenta, archivar: cuenta, fresca: cuenta } });
    expect(conFresca.map((c) => c.etiqueta)).toEqual(["referencia", "archivar", "real", "fresca"]);
    expect(conFresca[3]).not.toHaveProperty("autenticador");
    expect(cuentasDeLaTanda({ llave: { referencia: cuenta, archivar: cuenta, fresca: { ...cuenta, estado: "creando" } } })).toHaveLength(3);
  });

  it("una persona de la tanda tiene la forma de las del portero y no es la de nadie", () => {
    expect(personaDeLaTanda("123", "real")).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(personaDeLaTanda("123", "real")).not.toBe(personaDeLaTanda("124", "real"));
  });
});

describe("lo que se espera de cada cuenta", () => {
  const L = 6_170_000;
  const claves = (n) => Array.from({ length: 4 }, (_, i) => `${n}-${i}`);
  const cuenta = (etiqueta) => ({ etiqueta, cuenta: `C-${etiqueta}`, claves: claves(etiqueta) });
  const vidas = (pares) => new Map(pares);

  it("la que se deja archivar, mientras no se archivó, queda intacta; archivada, se restaura", () => {
    const v = vidas(claves("archivar").map((k) => [k, L + 100_000]));
    expect(planDeLaTanda({ cuentas: [cuenta("archivar")], vidas: v, ledger: L })[0].espera).toBe("intacta");
    v.set("archivar-0", 0);
    expect(planDeLaTanda({ cuentas: [cuenta("archivar")], vidas: v, ledger: L })[0]).toMatchObject({ espera: "restaurar", archivadas: ["archivar-0"] });
  });

  it("la de referencia con menos del umbral se extiende; con de sobra, viva; una clave que no viene o pasada, a restaurar", () => {
    const corta = vidas(claves("referencia").map((k) => [k, L + UMBRAL_DE_PRUEBA]));
    expect(planDeLaTanda({ cuentas: [cuenta("referencia")], vidas: corta, ledger: L })[0]).toMatchObject({ espera: "extender", cortas: claves("referencia") });
    const larga = vidas(claves("referencia").map((k) => [k, L + 1 + UMBRAL_DE_PRUEBA]));
    expect(planDeLaTanda({ cuentas: [cuenta("referencia")], vidas: larga, ledger: L })[0].espera).toBe("viva");
    larga.set("referencia-3", null);
    expect(planDeLaTanda({ cuentas: [cuenta("referencia")], vidas: larga, ledger: L })[0].espera).toBe("restaurar");
    larga.set("referencia-3", L);
    expect(planDeLaTanda({ cuentas: [cuenta("referencia")], vidas: larga, ledger: L })[0].espera).toBe("restaurar");
  });
});

describe("una tanda sin trabajo no da verde", () => {
  it("sin nada que extender ni restaurar, la tanda no prueba el envío; con algo, sí", () => {
    expect(sinTrabajo([{ espera: "viva" }, { espera: "intacta" }])).toBe(true);
    expect(sinTrabajo([{ espera: "viva" }, { espera: "extender" }])).toBe(false);
    expect(sinTrabajo([{ espera: "restaurar" }])).toBe(false);
    expect(sinTrabajo([])).toBe(true);
  });

  it("una cuenta fresca, que nace con la vida mínima, siempre tiene algo que extender", () => {
    const L = 6_234_171;
    const claves = ["f-0", "f-1", "f-2"];
    const vidas = new Map(claves.map((k) => [k, L + VIDA_MINIMA_DE_PRUEBA - 1]));
    const plan = planDeLaTanda({ cuentas: [{ etiqueta: "fresca", cuenta: "C-fresca", claves }], vidas, ledger: L });
    expect(plan[0]).toMatchObject({ espera: "extender" });
    expect(sinTrabajo(plan)).toBe(false);
  });
});

describe("el juicio de la red después", () => {
  const L = 6_170_000;
  const D = L + 30;
  const plan = [
    { etiqueta: "referencia", cuenta: "C1", espera: "extender", claves: ["r0", "r1"], archivadas: [], cortas: ["r0", "r1"] },
    { etiqueta: "archivar", cuenta: "C2", espera: "intacta", claves: ["a0"], archivadas: [] },
    { etiqueta: "real", cuenta: "C3", espera: "restaurar", claves: ["x0", "x1"], archivadas: ["x0"] },
  ];
  const antes = { ledger: L, vidas: new Map([["r0", L + 100], ["r1", L + 200], ["a0", L + 50_000], ["x0", 0], ["x1", L + 300_000]]) };
  const bien = () => ({ ledger: D, vidas: new Map([["r0", L + 10 + EXTENDER_A_DE_PRUEBA], ["r1", L + 10 + EXTENDER_A_DE_PRUEBA], ["a0", L + 50_000], ["x0", L + 20 + VIDA_MINIMA_DE_PRUEBA - 1], ["x1", L + 300_000]]) });
  // Claves de mentira: `juzgarLaTanda` las nombra `otra` (no son XDR).
  const juicio = (despues) => juzgarLaTanda({ plan, antes, despues });

  it("todo como se esperaba: tres en verde", () => {
    const r = juicio(bien());
    expect(r.checks.map((c) => c.ok)).toEqual([true, true, true]);
  });

  it("una extensión corta, una intacta tocada o una restauración que no volvió con la vida mínima, fallan", () => {
    const corta = bien();
    corta.vidas.set("r1", L + EXTENDER_A_DE_PRUEBA - 1);
    expect(juicio(corta).checks[0].ok).toBe(false);
    const tocada = bien();
    tocada.vidas.set("a0", L + 60_000);
    expect(juicio(tocada).checks[1].ok).toBe(false);
    const sinRestaurar = bien();
    sinRestaurar.vidas.set("x0", 0);
    expect(juicio(sinRestaurar).checks[2].ok).toBe(false);
    const vivaTocada = bien();
    vivaTocada.vidas.set("x1", L + 400_000);
    expect(juicio(vivaTocada).checks[2].ok).toBe(false);
  });

  it("el día 8 de la cuenta de referencia", () => {
    expect(ledgerDelDia(6_151_944, 8)).toBe(6_151_944 + 8 * 17_280);
  });
});

describe("la siembra para la renta", () => {
  const carpetas = [];
  afterEach(() => {
    while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
  });

  it("deja personas, cuentas con sus claves y los sorteos del camino de la llave, como los lee el portero", () => {
    const c = mkdtempSync(join(tmpdir(), "almacen-renta-"));
    carpetas.push(c);
    const d = join(c, "v3", "do", "objeto");
    mkdirSync(d, { recursive: true });
    const bd = new DatabaseSync(join(d, "x.sqlite"));
    for (const [, consulta] of TABLAS_DE_LLAVE) bd.exec(consulta);
    bd.exec("CREATE TABLE derechos (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, cuenta TEXT, origen TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, sorteos INTEGER NOT NULL, usados INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, vence INTEGER NOT NULL, pagador TEXT)");
    bd.close();
    const real = { etiqueta: "real", ...cuentaDeUnaCreacion(CREACION_REAL), rpId: "localhost", nacimiento: null };
    const persona = personaDeLaTanda("1", "real");
    const ahora = 1_800_000_000_000;
    const fila = filaDeLaTanda(real, { persona, ahora, ultimoSello: null });
    expect(sembrarParaLaRenta(c, { personas: [persona], cuentas: [fila], derechos: [{ persona, sorteos: 3, vence: ahora + 1 }], ahora })).toBe(3);
    const t = leerTablas(c, ["personas", "cuentas_llave", "derechos"]);
    expect(t.cuentas_llave[0]).toMatchObject({ cuenta: REAL, estado: "activa", persona, ultimo_sello: null });
    expect(JSON.parse(t.cuentas_llave[0].claves)).toEqual(real.claves);
    expect(t.derechos[0]).toMatchObject({ usuario: persona, pagador: "portero", sorteos: 3, usados: 0, cuenta: null });
    expect(() => sembrarParaLaRenta(c, { personas: ["no-es-persona"] })).toThrow(/forma v1:/);
    expect(CODIGO_CUENTA).toMatch(/^c514d35e/);
  });
});
