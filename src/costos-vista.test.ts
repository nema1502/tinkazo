import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  claveDelCamino,
  claveDelEstado,
  comparar,
  diferencia,
  dolares,
  enlaceDeLaTransaccion,
  fechaLarga,
  filasDe,
  leerArchivo,
  leerLineaDeBase,
  leerMedicion,
  listaOrdenada,
  llenar,
  porcentaje,
  resumenDeLasCuentas,
  sePuedenMostrar,
  todaviaNoLlega,
  xlm,
  type Medida,
} from "./costos-vista";

const hash = (c: string): string => c.repeat(64);

const sorteoBruto = (id: number | null, selladoEn: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  contrato: "C",
  id,
  camino: "firma-de-hoy",
  selloTx: hash("a"),
  sorteoTx: hash("b"),
  comisionSelloStroops: 814_082,
  comisionSorteoStroops: 669_474,
  comisionTotalStroops: 1_483_556,
  creditos: { sello: 20, sorteo: 0, total: 20 },
  estadoDelSorteo: "sorteado",
  quienSortea: "servicio",
  selladoEn,
  sorteadoEn: selladoEn,
  ...extra,
});
const crudo = {
  red: "mainnet",
  corte: { ledger: 1, cerroEn: "2026-12-08T23:30:00Z" },
  regla: { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 },
  comprobaciones: { ok: true },
  sorteos: [sorteoBruto(1, "2026-11-11T17:52:32Z"), sorteoBruto(3, "2026-12-01T10:00:00Z"), sorteoBruto(2, "2026-11-20T10:00:00Z"), sorteoBruto(null, "2026-12-05T10:00:00Z", { camino: "sin-clasificar", sorteoTx: null, estadoDelSorteo: "sin-sortear" })],
};
const archivo = leerArchivo(crudo);

/** Una línea de base chica, con números redondos para rehacer la cuenta a mano: 0,15 XLM y 20 créditos. */
const base = {
  regla: { creditosPorDolar: 100 },
  ventana: { hasta: "2026-12-23T03:22:37Z" },
  medianas: { sorteos: 2, comisionSelloStroops: 800_000, comisionSorteoStroops: 700_000, comisionTotalStroops: 1_500_000, creditos: 20 },
  sorteos: [
    { selladoEn: "2026-12-02T09:58:50Z", sorteadoEn: "2026-12-02T10:00:00Z", entraEnLasMedianas: true },
    { selladoEn: "2026-11-30T12:40:32Z", sorteadoEn: "2026-11-30T12:41:42Z", entraEnLasMedianas: true },
    { selladoEn: "2026-12-05T20:25:54Z", sorteadoEn: null, entraEnLasMedianas: false },
  ],
};
const crudaMedicion = {
  desde: "2027-01-11T00:00:00-04:00",
  hasta: null as string | null,
  precioDelXlm: { dolares: 0.1, cuando: "2026-12-25T17:00:00Z", provisorio: true } as Record<string, unknown>,
  cuotaMensual: { creditosPorCuenta: 10 },
};
const medicion = leerMedicion(crudaMedicion);
/** Un sorteo con la llave: lo mismo de red y ningún crédito. */
const conLlave = (id: number, selladoEn: string, extra: Record<string, unknown> = {}): Record<string, unknown> => sorteoBruto(id, selladoEn, { camino: "passkey", creditos: { sello: 0, sorteo: 0, total: 0 }, ...extra });
/** Lo que sale con estos sorteos sumados a los de antes. */
const conSorteos = (nuevos: Array<Record<string, unknown>>, m = medicion) => comparar(leerArchivo({ ...crudo, sorteos: [...crudo.sorteos, ...nuevos] }), m, base);

describe("cifras de la página de costos", () => {
  it("el costo de red se dice en XLM con cuatro decimales, con la coma o el punto de cada idioma", () => {
    expect(xlm(814_082, "es")).toBe("0,0814 XLM");
    expect(xlm(814_082, "en")).toBe("0.0814 XLM");
    expect(xlm(669_474, "es")).toBe("0,0669 XLM");
  });

  it("los dólares de los créditos llevan dos decimales", () => {
    expect(dolares(0.2, "es")).toBe("0,20");
    expect(dolares(0.2, "en")).toBe("0.20");
  });

  it("la fecha sale en letras y con el día de Bolivia, sin importar dónde está quien mira", () => {
    expect(fechaLarga("2026-12-08T23:30:00Z", "es")).toBe("8 de diciembre de 2026");
    expect(fechaLarga("2026-12-08T23:30:00Z", "en")).toBe("December 8, 2026");
    // En hora universal ya es el 9, pero en Bolivia son las 20:30 del 8. El cambio de día es a las 04:00 de la hora universal.
    expect(fechaLarga("2026-12-09T00:30:00Z", "es")).toBe("8 de diciembre de 2026");
    expect(fechaLarga("2026-12-09T03:59:59Z", "es")).toBe("8 de diciembre de 2026");
    expect(fechaLarga("2026-12-09T04:00:00Z", "es")).toBe("9 de diciembre de 2026");
  });

  it("el porcentaje lleva un decimal solo si hace falta", () => {
    expect(porcentaje(91.9, "es")).toBe("91,9");
    expect(porcentaje(91.9, "en")).toBe("91.9");
    expect(porcentaje(50, "es")).toBe("50");
  });

  it("una fecha que no existe da null y no una excepción", () => {
    expect(fechaLarga("no es una fecha", "es")).toBeNull();
    expect(fechaLarga("", "en")).toBeNull();
    expect(fechaLarga(null, "es")).toBeNull();
  });

  it("llenar reemplaza los nombres y deja a la vista el que falta", () => {
    expect(llenar("En {n} de {m}", { n: 6, m: 18 })).toBe("En 6 de 18");
    expect(llenar("{n} y {x}", { n: 1 })).toBe("1 y {x}");
  });

  it("el enlace al explorador solo lleva un código de transacción bien formado", () => {
    expect(enlaceDeLaTransaccion("a".repeat(64), "mainnet")).toBe(`https://stellar.expert/explorer/public/tx/${"a".repeat(64)}`);
    expect(enlaceDeLaTransaccion("a".repeat(64), "testnet")).toContain("/explorer/testnet/tx/");
    expect(enlaceDeLaTransaccion("../x?y", "mainnet")).toBe("https://stellar.expert/explorer/public/tx/");
  });
});

describe("leer el archivo sin confiar en él", () => {
  it.each([
    ["un objeto vacío", {}],
    ["null", null],
    ["un texto", "hola"],
    ["una lista", []],
    ["sorteos que no es una lista", { sorteos: "no" }],
    ["sus partes con tipos que no son", { cuentasCreadas: "x", desde: 7, precioDelXlm: "caro", ventana: 3, medianas: [], sorteos: [1, null, "x", {}] }],
  ])("%s: no lanza y no muestra ninguna cifra", (_que, entrada) => {
    const a = leerArchivo(entrada);
    expect(a.sorteos).toEqual([]);
    expect(sePuedenMostrar(a)).toBe(false);
    expect(comparar(a, medicion, entrada)).toEqual({ base: null, medido: { "firma-de-hoy": null, passkey: null }, aparte: { "firma-de-hoy": null, passkey: null }, fuera: 0, fueraDeOtrasFechas: 0, deAntes: null, fallidos: null, baseConOtraLista: false });
    expect(leerMedicion(entrada)).toEqual({ desde: null, hasta: null, precio: null, creditosPorCuentaAlMes: 0 });
    expect(listaOrdenada(a)).toEqual([]);
  });

  it("con sorteos: [] pero comprobaciones buenas, cada tarjeta dice que todavía no hay nada medido", () => {
    const a = leerArchivo({ ...crudo, sorteos: [] });
    expect(a.comprobacionesOk).toBe(true);
    expect(comparar(a, medicion, base)).toMatchObject({ medido: { "firma-de-hoy": null, passkey: null }, fuera: 0 });
  });

  it("una fecha de corte inválida queda como sin fecha, y no rompe", () => {
    expect(leerArchivo({ ...crudo, corte: { cerroEn: "ayer" } }).corte.cerroEn).toBeNull();
    expect(leerArchivo({ ...crudo, corte: { cerroEn: 5 } }).corte.cerroEn).toBeNull();
    expect(leerArchivo({ ...crudo, corte: null }).corte.cerroEn).toBeNull();
    expect(leerArchivo(crudo).corte.cerroEn).toBe("2026-12-08T23:30:00Z");
  });

  it("un sorteo con el código mal escrito, sin camino conocido o sin fecha no entra a la lista", () => {
    const malos = [
      sorteoBruto(1, "2026-11-11T17:52:32Z", { selloTx: "xyz" }),
      sorteoBruto(2, "2026-11-11T17:52:32Z", { camino: "otro" }),
      sorteoBruto(3, "fecha rota"),
      sorteoBruto(4, "2026-11-11T17:52:32Z", { comisionSelloStroops: "mucho" }),
    ];
    const a = leerArchivo({ ...crudo, sorteos: [...malos, sorteoBruto(5, "2026-11-12T10:00:00Z", { sorteoTx: "no", estadoDelSorteo: "inventado" })] });
    expect(a.sorteos.map((s) => s.id)).toEqual([5]);
    expect(a.sorteos[0]).toMatchObject({ sorteoTx: null, estadoDelSorteo: "sin-dato" });
  });

  it("con las comprobaciones en mal las cifras no se muestran como válidas", () => {
    const mal = leerArchivo({ ...crudo, comprobaciones: { ok: false } });
    expect(mal.comprobacionesOk).toBe(false);
    expect(sePuedenMostrar(mal)).toBe(false);
    // Queda solo la línea de base, que es otro archivo y se comprueba por su cuenta.
    const c = comparar(mal, medicion, base);
    expect(c.base?.sorteos).toBe(2);
    expect(c).toMatchObject({ medido: { "firma-de-hoy": null, passkey: null }, aparte: { "firma-de-hoy": null, passkey: null }, fuera: 0, deAntes: null });
    expect(sePuedenMostrar(leerArchivo({ ...crudo, comprobaciones: {} }))).toBe(false);
    expect(sePuedenMostrar(archivo)).toBe(true);
  });
});

describe("la línea de base", () => {
  it("son las medianas de su archivo, con el primer y el último sorteo que entran en ellas", () => {
    expect(leerLineaDeBase(base, medicion.precio)).toMatchObject({ sorteos: 2, sello: 800_000, sorteo: 700_000, total: 1_500_000, creditos: 20, desde: "2026-11-30T12:40:32Z", hasta: "2026-12-02T09:58:50Z" });
    // 0,15 XLM a 0,10 dólares son 0,015, y 20 créditos son 0,20.
    expect(leerLineaDeBase(base, medicion.precio)?.dolares).toBeCloseTo(0.215, 10);
  });

  it("sin precio no hay dólares, y con una mediana de menos no hay línea de base", () => {
    expect(leerLineaDeBase(base, null)?.dolares).toBeNull();
    expect(leerLineaDeBase({ ...base, medianas: { ...base.medianas, comisionTotalStroops: null } }, medicion.precio)).toBeNull();
    expect(leerLineaDeBase({ ...base, sorteos: [] }, medicion.precio)).toBeNull();
  });
});

describe("lo medido desde la fecha, al lado de la línea de base", () => {
  const dia = (d: number, h = "12"): string => `2027-01-${String(d).padStart(2, "0")}T${h}:00:00-04:00`;

  it("sin sorteos desde esa fecha, no hay nada medido: ni un cero ni una diferencia", () => {
    const c = conSorteos([]);
    expect(c.medido).toEqual({ "firma-de-hoy": null, passkey: null });
    expect(c.fuera).toBe(0);
    expect(diferencia(c.base, c.medido.passkey)).toBeNull();
  });

  it("con uno solo, la medida es la de ese sorteo y dice que es uno", () => {
    const c = conSorteos([conLlave(4, dia(12))]);
    expect(c.medido.passkey).toMatchObject({ sorteos: 1, sello: 814_082, sorteo: 669_474, total: 1_483_556, creditos: 0, dolaresDeCreditos: 0 });
    expect(c.medido["firma-de-hoy"]).toBeNull();
  });

  it("con diez de cada camino, cada mediana sale de sus diez y no se mezclan", () => {
    const diez = (hacer: (i: number) => Record<string, unknown>): Array<Record<string, unknown>> => Array.from({ length: 10 }, (_, i) => hacer(i));
    const c = conSorteos([
      ...diez((i) => conLlave(10 + i, dia(12, String(10 + i)), { comisionSelloStroops: 800_000 + i * 1_000, comisionSorteoStroops: 600_000 })),
      ...diez((i) => sorteoBruto(20 + i, dia(13, String(10 + i)), { comisionSelloStroops: 900_000, comisionSorteoStroops: 700_000 - i * 1_000 })),
    ]);
    // Del medio: 804.000 y 805.000 en uno, 696.000 y 695.000 en el otro.
    expect(c.medido.passkey).toMatchObject({ sorteos: 10, sello: 804_500, sorteo: 600_000, total: 1_404_500, creditos: 0 });
    expect(c.medido["firma-de-hoy"]).toMatchObject({ sorteos: 10, sello: 900_000, sorteo: 695_500, total: 1_595_500, creditos: 20 });
    expect(c.medido.passkey?.desde).toBe(dia(12, "10"));
    expect(c.medido.passkey?.hasta).toBe(dia(12, "19"));
    expect(c.fuera).toBe(0);
  });

  it("el primer instante de Bolivia entra y el anterior va aparte, sin tocar la mediana", () => {
    const c = conSorteos([conLlave(4, "2027-01-11T03:59:59Z", { comisionSelloStroops: 5_000_000 }), conLlave(5, "2027-01-11T04:00:00Z")]);
    expect(c.medido.passkey).toMatchObject({ sorteos: 1, sello: 814_082 });
    expect(c.aparte.passkey).toMatchObject({ sorteos: 1, sello: 5_000_000 });
  });

  it("con la fecha de cierre puesta, su último segundo entra y lo que sigue va aparte", () => {
    const cerrada = leerMedicion({ ...crudaMedicion, hasta: "2027-01-20T23:59:59-04:00" });
    const c = conSorteos([conLlave(4, "2027-01-21T03:59:59Z"), conLlave(5, "2027-01-21T04:00:00Z")], cerrada);
    expect(c.medido.passkey?.sorteos).toBe(1);
    expect(c.aparte.passkey?.sorteos).toBe(1);
    expect(conSorteos([conLlave(4, "2027-01-21T03:59:59Z"), conLlave(5, "2027-01-21T04:00:00Z")]).medido.passkey?.sorteos).toBe(2);
  });

  it("lo que ya está en la línea de base no vuelve a aparecer aparte", () => {
    const c = conSorteos([sorteoBruto(4, "2026-12-23T03:22:37Z"), sorteoBruto(5, "2026-12-24T03:02:34Z")]);
    expect(c.aparte["firma-de-hoy"]?.sorteos).toBe(1);
  });

  it("uno sin clasificar, uno sin terminar y los que no mandó el servicio no entran en ninguna mediana, y se cuentan", () => {
    const c = conSorteos([
      conLlave(4, dia(12)),
      sorteoBruto(5, dia(12), { camino: "sin-clasificar", creditos: { sello: null, sorteo: null, total: null } }),
      conLlave(6, dia(13), { sorteoTx: null, comisionSorteoStroops: null, comisionTotalStroops: null, creditos: { sello: 0, sorteo: null, total: null }, estadoDelSorteo: "sin-sortear", quienSortea: null, sorteadoEn: null }),
      sorteoBruto(7, dia(13), { quienSortea: "otra", creditos: { sello: 20, sorteo: null, total: null } }),
      sorteoBruto(8, dia(13), { quienSortea: "organizadora", creditos: { sello: 20, sorteo: 20, total: 40 } }),
    ]);
    expect(c.medido.passkey?.sorteos).toBe(1);
    expect(c.medido["firma-de-hoy"]).toBeNull();
    expect(c.fuera).toBe(4);
    expect(c.deAntes).toBeNull();
  });

  it("los que no entran y son de otras fechas también se cuentan, aparte de los de esos días", () => {
    const sinTerminar = { sorteoTx: null, comisionSorteoStroops: null, comisionTotalStroops: null, creditos: { sello: 0, sorteo: null, total: null }, estadoDelSorteo: "sin-sortear", quienSortea: null, sorteadoEn: null };
    const c = conSorteos([
      conLlave(4, "2026-12-24T12:00:00Z"),
      conLlave(5, "2026-12-24T13:00:00Z", sinTerminar),
      sorteoBruto(6, "2026-12-24T14:00:00Z", { camino: "sin-clasificar", creditos: { sello: null, sorteo: null, total: null } }),
      conLlave(7, dia(12), sinTerminar),
    ]);
    expect(c.aparte.passkey?.sorteos).toBe(1);
    expect(c).toMatchObject({ fuera: 1, fueraDeOtrasFechas: 2 });
  });

  it("los días de una medida son los del sello, como en la lista: uno que se selló antes de la medianoche y se sorteó después no cambia de día", () => {
    const cerrada = leerMedicion({ ...crudaMedicion, hasta: "2027-01-20T23:59:59-04:00" });
    const c = conSorteos([conLlave(4, "2027-01-21T03:59:00Z", { sorteadoEn: "2027-01-21T04:00:10Z" })], cerrada);
    expect(fechaLarga(c.medido.passkey?.desde ?? null, "es")).toBe("20 de enero de 2027");
    expect(fechaLarga(c.medido.passkey?.hasta ?? null, "es")).toBe("20 de enero de 2027");
  });

  it("dice si el archivo se cerró antes de los días que se comparan, y sin una de las dos fechas no lo dice", () => {
    const con = (cerroEn: unknown) => leerArchivo({ ...crudo, corte: { cerroEn } });
    expect(todaviaNoLlega(con("2027-01-11T03:59:59Z"), medicion)).toBe(true);
    expect(todaviaNoLlega(con("2027-01-11T04:00:00Z"), medicion)).toBe(false);
    expect(todaviaNoLlega(con(null), medicion)).toBe(false);
    expect(todaviaNoLlega(con("2026-12-25T00:00:00Z"), leerMedicion({}))).toBe(false);
  });

  it("sin la fecha de arranque no hay nada medido: todo va aparte", () => {
    const c = conSorteos([conLlave(4, dia(12))], leerMedicion({ ...crudaMedicion, desde: "pronto" }));
    expect(c.medido.passkey).toBeNull();
    expect(c.aparte.passkey?.sorteos).toBe(1);
  });

  it("cuando quien organizaba confirmaba también el sorteo va contado aparte, con sus fechas", () => {
    const vieja = { quienSortea: "organizadora", creditos: { sello: 20, sorteo: 20, total: 40 } };
    const c = comparar(leerArchivo({ ...crudo, sorteos: [sorteoBruto(1, "2026-11-28T21:40:15Z", { ...vieja, sorteadoEn: "2026-11-29T21:41:30Z" }), sorteoBruto(2, "2026-11-11T17:52:32Z", vieja), sorteoBruto(3, "2026-12-01T10:00:00Z")] }), medicion, base);
    expect(c.deAntes).toEqual({ sorteos: 2, creditos: 40, desde: "2026-11-11T17:52:32Z", hasta: "2026-11-28T21:40:15Z" });
  });
});

describe("lo que falló y con qué lista se cuentan los créditos", () => {
  const fallo = (cuando: unknown, comisionStroops: unknown = 500_000) => ({ funcion: "seal", tx: hash("d"), comisionStroops, cuando });
  const conFallas = (...lista: unknown[]) => comparar(leerArchivo({ ...crudo, intentosFallidos: { cuantos: lista.length, lista } }), medicion, base).fallidos;

  it("los intentos que fallaron después de la línea de base se suman, y los de antes no: ella ya cuenta los suyos", () => {
    expect(conFallas()).toBeNull();
    expect(conFallas(fallo("2026-12-23T03:22:37Z"))).toBeNull();
    expect(conFallas(fallo("2026-12-01T10:00:00Z"), fallo("2026-12-24T10:00:00Z"), fallo("2027-01-12T10:00:00Z", 300_000))).toEqual({ cuantos: 2, comisionStroops: 800_000, desde: "2026-12-23T03:22:37Z" });
  });

  it("uno mal escrito no entra, y con las comprobaciones en mal no se dice nada", () => {
    expect(conFallas(fallo("ayer"), fallo("2026-12-24T10:00:00Z", "mucho"), null, 7)).toBeNull();
    expect(comparar(leerArchivo({ ...crudo, comprobaciones: { ok: false }, intentosFallidos: { lista: [fallo("2026-12-24T10:00:00Z")] } }), medicion, base).fallidos).toBeNull();
  });

  it("dice si los créditos de la línea de base salen de otra lista que la de hoy", () => {
    const con = (regla: Record<string, unknown>) => comparar(leerArchivo({ ...crudo, regla }), medicion, { ...base, regla: { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 } }).baseConOtraLista;
    expect(con({ creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 })).toBe(false);
    expect(con({ creditosPorConfirmacionConCofirma: 10, creditosPorDolar: 100 })).toBe(true);
    expect(con({ creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 200 })).toBe(true);
  });
});

describe("cuánto menos cuesta, contra la mitad", () => {
  const de = (dolares: number | null): Medida => ({ sorteos: 3, sello: 1, sorteo: 1, total: 2, creditos: 0, dolaresDeCreditos: 0, dolares, desde: "2027-01-12T12:00:00Z", hasta: "2027-01-12T12:00:00Z" });

  it.each([
    ["mucho menos", 0.217536, 0.017539, { cual: "menos", porcentaje: 91.9, laMitad: true }],
    ["justo la mitad", 0.2, 0.1, { cual: "menos", porcentaje: 50, laMitad: true }],
    ["casi la mitad: no se redondea a favor", 0.2, 0.10008, { cual: "menos", porcentaje: 49.9, laMitad: false }],
    ["lo mismo", 0.2, 0.2, { cual: "igual", porcentaje: 0, laMitad: false }],
    ["más caro que antes, y se dice igual", 0.2, 0.25, { cual: "mas", porcentaje: 25, laMitad: false }],
    ["apenas más caro: tampoco se redondea a favor", 0.2, 0.20001, { cual: "mas", porcentaje: 0.1, laMitad: false }],
  ])("%s", (_que, antes, llave, sale) => {
    expect(diferencia(de(antes), de(llave))).toEqual(sale);
  });

  it("sin línea de base, sin nada medido o sin precio, no dice nada", () => {
    expect(diferencia(null, de(1))).toBeNull();
    expect(diferencia(de(1), null)).toBeNull();
    expect(diferencia(de(null), de(1))).toBeNull();
    expect(diferencia(de(1), de(null))).toBeNull();
  });
});

describe("las filas de una tarjeta y la lista", () => {
  it("la red, los créditos y todo junto en dólares, con la coma o el punto de cada idioma", () => {
    const m = leerLineaDeBase(base, medicion.precio) as Medida;
    expect(filasDe(m, "es")).toEqual([
      ["cosMedidos", "2"],
      ["cosRedSello", "0,0800 XLM"],
      ["cosRedSorteo", "0,0700 XLM"],
      ["cosRedJuntos", "0,1500 XLM"],
      ["cosCreditos", "20 (0,20 USD)"],
      ["cosTotal", "0,215 USD"],
    ]);
    expect(Object.fromEntries(filasDe(m, "en"))).toMatchObject({ cosCreditos: "20 (0.20 USD)", cosTotal: "0.215 USD" });
  });

  it("los sellos con la llave suman cero créditos y se dice, y sin precio la fila de los dólares no está", () => {
    const m = conSorteos([conLlave(4, "2027-01-12T12:00:00Z")], leerMedicion({ ...crudaMedicion, precioDelXlm: { dolares: 0 } })).medido.passkey as Medida;
    expect(Object.fromEntries(filasDe(m, "es")).cosCreditos).toBe("0");
    expect(filasDe(m, "es").map(([k]) => k)).not.toContain("cosTotal");
  });

  it("las cuentas creadas mal escritas no entran", () => {
    const buena = { tx: hash("e"), comisionStroops: 1_596_087, creadaEn: "2026-12-20T13:45:06Z" };
    expect(leerArchivo({ ...crudo, cuentasCreadas: [buena, { ...buena, tx: "x" }, { ...buena, creadaEn: "ayer" }, { ...buena, comisionStroops: null }, null] }).cuentasCreadas).toEqual([buena]);
  });

  it("las cuentas creadas van juntas: cuántas, la mediana de lo que costó crearlas y entre qué días", () => {
    const una = (comisionStroops: number, creadaEn: string) => ({ tx: hash("e"), comisionStroops, creadaEn });
    expect(resumenDeLasCuentas([], medicion.precio)).toBeNull();
    expect(resumenDeLasCuentas([una(1_600_000, "2026-12-20T13:45:06Z")], null)).toEqual({ cuantas: 1, comisionStroops: 1_600_000, dolares: null, desde: "2026-12-20T13:45:06Z", hasta: "2026-12-20T13:45:06Z" });
    const r = resumenDeLasCuentas([una(3_000_000, "2027-01-14T12:00:00Z"), una(1_000_000, "2027-01-12T12:00:00Z"), una(1_200_000, "2027-01-13T12:00:00Z")], medicion.precio);
    expect(r).toMatchObject({ cuantas: 3, comisionStroops: 1_200_000, desde: "2027-01-12T12:00:00Z", hasta: "2027-01-14T12:00:00Z" });
    expect(r?.dolares).toBeCloseTo(0.012, 10);
  });

  it("la lista va del sorteo más nuevo al más viejo, y los que no tienen número, al final", () => {
    expect(listaOrdenada(archivo).map((s) => s.id)).toEqual([3, 2, 1, null]);
  });

  it("cada camino y cada estado del sorteo sin transacción tienen su nombre en la lista", () => {
    expect(Object.keys(claveDelCamino).sort()).toEqual(["firma-de-hoy", "passkey", "sin-clasificar"]);
    expect(claveDelEstado).toEqual({ "sin-sortear": "cosSinSortear", "sorteo-sin-leer": "cosSorteoSinLeer", "sin-dato": "cosSorteoSinDato" });
  });
});

/** Lo mismo que hace el guion, escrito aparte, para rehacer cada mediana del archivo real desde su lista. */
const medianaDe = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? (o[m] as number) : Math.round(((o[m - 1] as number) + (o[m] as number)) / 2);
};

type Fila = ReturnType<typeof sorteoBruto> & {
  camino: string;
  quienSortea: string | null;
  sorteoTx: string | null;
  estadoDelSorteo: string;
  comisionSelloStroops: number;
  comisionSorteoStroops: number | null;
  sorteadoEn: string | null;
  creditos: { sello: number | null; sorteo: number | null; total: number | null };
};

describe("el archivo generado que lee la página", () => {
  const ruta = new URL("../docs/metricas/costos-mainnet.json", import.meta.url);
  const lineaReal = JSON.parse(readFileSync(new URL("../docs/metricas/linea-de-base-mainnet.json", import.meta.url), "utf8")) as { sorteos: Array<{ id: number }> };
  const deVerdad = leerMedicion(JSON.parse(readFileSync(new URL("../docs/metricas/medicion.json", import.meta.url), "utf8")));
  const real = JSON.parse(readFileSync(ruta, "utf8")) as { red: string; corte: { ledger: number; cerroEn: string }; intentosFallidos: { cuantos: number; comisionStroops: number; lista: Array<{ comisionStroops: number }> }; fuente: { caminosDePrueba: boolean }; comprobaciones: { ok: boolean }; regla: Record<string, unknown>; porCamino: Record<string, Record<string, unknown>>; sorteos: Fila[] };

  /** Todas las medianas de un grupo de sorteos, rehechas de la lista. */
  const rehacer = (del: Fila[]): Record<string, unknown> => {
    const leidos = del.filter((s) => s.sorteoTx !== null);
    const conCreditos = leidos.filter((s) => s.creditos.sello !== null && s.creditos.sorteo !== null);
    const cuando = leidos.map((s) => Date.parse(s.sorteadoEn as string));
    const iso = (ms: number): string => new Date(ms).toISOString().replace(".000Z", "Z");
    const total = medianaDe(conCreditos.map((s) => (s.creditos.sello as number) + (s.creditos.sorteo as number)));
    return {
      sorteos: del.length,
      conSorteo: leidos.length,
      desde: cuando.length ? iso(Math.min(...cuando)) : null,
      hasta: cuando.length ? iso(Math.max(...cuando)) : null,
      medianaComisionSelloStroops: medianaDe(del.map((s) => s.comisionSelloStroops)),
      medianaComisionSorteoStroops: medianaDe(leidos.map((s) => s.comisionSorteoStroops as number)),
      medianaComisionTotalStroops: medianaDe(leidos.map((s) => s.comisionSelloStroops + (s.comisionSorteoStroops as number))),
      creditosSobre: conCreditos.length,
      medianaCreditosSello: medianaDe(conCreditos.map((s) => s.creditos.sello as number)),
      medianaCreditosSorteo: medianaDe(conCreditos.map((s) => s.creditos.sorteo as number)),
      medianaCreditos: total,
      medianaDolaresDeCreditos: total === null ? null : Math.round((total / (real.regla.creditosPorDolar as number)) * 10_000) / 10_000,
      sorteosSinCreditosEnElSorteo: leidos.filter((s) => s.creditos.sorteo === 0).length,
    };
  };

  it("pasó sus comprobaciones y trae lo que la página necesita", () => {
    expect(real.red).toBe("mainnet");
    expect(real.comprobaciones.ok).toBe(true);
    expect(real.sorteos.length).toBe(Object.values(real.porCamino).reduce((n, c) => n + (c.sorteos as number), 0));
    expect(Number.isNaN(Date.parse(real.corte.cerroEn))).toBe(false);
    for (const s of real.sorteos) {
      expect(s.selloTx).toMatch(/^[0-9a-f]{64}$/);
      if (s.sorteoTx) expect(s.sorteoTx).toMatch(/^[0-9a-f]{64}$/);
      expect(s.comisionSelloStroops).toBeGreaterThan(0);
      expect(["sorteado", "sin-sortear", "sorteo-sin-leer", "sin-dato"]).toContain(s.estadoDelSorteo);
      // Un sorteo con transacción está sorteado, y uno sin ella no lo está.
      expect(s.estadoDelSorteo === "sorteado").toBe(s.sorteoTx !== null);
    }
  });

  it("dice que los créditos son un máximo por la regla de hoy", () => {
    expect(real.regla.creditosSonUnMaximo).toBe(true);
    expect(String(real.regla.aclaracion)).toMatch(/Pueden ser menos/);
  });

  it("trae los intentos que fallaron, con su suma, y dice hasta qué ledger se contó", () => {
    const { lista, cuantos, comisionStroops } = real.intentosFallidos;
    expect(cuantos).toBe(lista.length);
    expect(comisionStroops).toBe(lista.reduce((n, f) => n + f.comisionStroops, 0));
    expect(leerArchivo(real).intentosFallidos).toHaveLength(lista.length);
    expect(leerArchivo(real).corte.ledger).toBe(real.corte.ledger);
    expect(real.corte.ledger).toBeGreaterThan(66_140_950);
  });

  it("no lleva ninguna cuenta, solo la dirección del contrato del sorteo", () => {
    const direcciones = new Set(readFileSync(ruta, "utf8").match(/\b[GC][A-Z2-7]{55}\b/g) ?? []);
    expect(direcciones).toEqual(new Set(real.sorteos.map((s) => s.contrato)));
  });

  it("todas las medianas del archivo, de cada camino y de cada régimen, se rehacen de la lista", () => {
    for (const camino of ["firma-de-hoy", "passkey", "sin-clasificar"]) {
      const delCamino = real.sorteos.filter((s) => s.camino === camino);
      const { regimenes, sinSortear, sorteoSinLeer, sorteoSinDato, sorteosDeOtraCuenta, ...grupoDelCamino } = real.porCamino[camino] as Record<string, unknown> & { regimenes: Record<string, unknown> };
      expect(grupoDelCamino, camino).toEqual(rehacer(delCamino));
      expect(sinSortear, camino).toBe(delCamino.filter((s) => s.estadoDelSorteo === "sin-sortear").length);
      expect(sorteoSinLeer, camino).toBe(delCamino.filter((s) => s.estadoDelSorteo === "sorteo-sin-leer").length);
      expect(sorteoSinDato, camino).toBe(delCamino.filter((s) => s.estadoDelSorteo === "sin-dato").length);
      expect(sorteosDeOtraCuenta, camino).toBe(delCamino.filter((s) => s.quienSortea === "otra").length);
      for (const quien of ["servicio", "organizadora"]) expect(regimenes[quien], `${camino} ${quien}`).toEqual(rehacer(delCamino.filter((s) => s.quienSortea === quien)));
    }
  });

  it("el régimen de hoy y el de antes no se mezclan: la mediana de créditos de cada uno es la de sus sorteos", () => {
    const servicio = (real.porCamino["firma-de-hoy"]?.regimenes as Record<string, Record<string, unknown>>).servicio;
    const antes = (real.porCamino["firma-de-hoy"]?.regimenes as Record<string, Record<string, unknown>>).organizadora;
    expect(servicio?.sorteos).toBeGreaterThan(0);
    // Con el sorteo que manda el servicio, el sorteo no gasta créditos: solo el sello. Antes, gastaba el sello y el sorteo.
    expect(servicio?.medianaCreditos).toBe(servicio?.medianaCreditosSello);
    expect(antes?.medianaCreditos).toBe((antes?.medianaCreditosSello as number) + (antes?.medianaCreditosSorteo as number));
    expect(antes?.medianaCreditos).toBeGreaterThan(servicio?.medianaCreditos as number);
    // Todos los de antes van del 11 al 28 de noviembre, y los de hoy desde el 30.
    expect(Date.parse(antes?.hasta as string)).toBeLessThan(Date.parse(servicio?.desde as string));
  });

  it("la página cuenta cada sorteo una sola vez: en la línea de base, en lo medido, aparte, o dice que no entra", () => {
    const a = leerArchivo(real);
    const c = comparar(a, deVerdad, lineaReal);
    const cuantos = (x: Record<string, Medida | null>): number => Object.values(x).reduce((n, m) => n + (m?.sorteos ?? 0), 0);
    const enLaBase = new Set(lineaReal.sorteos.map((s) => s.id));
    const nuevos = real.sorteos.filter((s) => !enLaBase.has(s.id as number) && (s.id as number) > Math.max(...enLaBase));
    const completos = nuevos.filter((s) => s.quienSortea === "servicio" && s.camino !== "sin-clasificar" && s.creditos.total !== null);
    expect(cuantos(c.medido) + cuantos(c.aparte)).toBe(completos.length);
    expect(cuantos(c.medido) + cuantos(c.aparte) + c.fuera + c.fueraDeOtrasFechas).toBe(nuevos.length);
    expect(c.deAntes?.sorteos).toBe(real.sorteos.filter((s) => s.quienSortea === "organizadora").length);
    expect(c.base).toMatchObject({ sorteos: 11, total: 1_483_556, creditos: 20 });
  });

  const caminos = JSON.parse(readFileSync(new URL("../docs/metricas/caminos.json", import.meta.url), "utf8")) as { redes: { mainnet: { selladoras: { prueba?: boolean } } } };

  it("el archivo se generó con la misma configuración de la llave que hay hoy: si ya es real, no dice que se hizo con la de prueba", () => {
    // Sin esto, con la configuración real el archivo viejo (con las selladoras de prueba) pasaba la prueba de abajo comparando cero con cero.
    expect(real.fuente.caminosDePrueba, "volvé a generar docs/metricas/costos-mainnet.json (pnpm metricas:costos)").toBe(caminos.redes.mainnet.selladoras.prueba === true);
    expect(real.comprobaciones.ok).toBe(true);
  });

  it("mientras la configuración de la llave sea de prueba, ningún sorteo figura por la llave", () => {
    const porLaLlave = real.sorteos.filter((s) => s.camino === "passkey");
    if (caminos.redes.mainnet.selladoras.prueba) expect(porLaLlave).toEqual([]);
    // Con la configuración real, cada sello por la llave suma cero créditos.
    else for (const s of porLaLlave) expect(s.creditos.sello).toBe(0);
    expect(real.porCamino.passkey?.sorteos).toBe(porLaLlave.length);
  });
});

/** Lo que se cambia a mano: que las fechas existan, que no se crucen y que el precio diga de cuándo es y de dónde salió. */
describe("docs/metricas/medicion.json", () => {
  const crudoReal = JSON.parse(readFileSync(new URL("../docs/metricas/medicion.json", import.meta.url), "utf8")) as { desde: string; hasta: string | null; precioDelXlm: { dolares: number; cuando: string; deDondeSalio: string; provisorio: unknown } };
  const m = leerMedicion(crudoReal);

  it("desde cuándo se mide existe, con su huso, y es el primer instante de un día en Bolivia", () => {
    expect(m.desde).toBe(crudoReal.desde);
    expect(crudoReal.desde).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00-04:00$/);
    expect(new Date(crudoReal.desde).toISOString()).toBe("2027-01-11T04:00:00.000Z");
  });

  it("hasta cuándo está vacío mientras no se sepa, o es el último segundo de un día en Bolivia que no es anterior a desde", () => {
    // El último segundo del día: con T00:00:00 ese día entero queda afuera, y la página diría que llega hasta él.
    const cierraElDia = /^\d{4}-\d{2}-\d{2}T23:59:59-04:00$/;
    expect("2027-01-20T23:59:59-04:00").toMatch(cierraElDia);
    expect("2027-01-20T00:00:00-04:00").not.toMatch(cierraElDia);
    if (crudoReal.hasta === null) return;
    expect(m.hasta).toBe(crudoReal.hasta);
    expect(crudoReal.hasta).toMatch(cierraElDia);
    expect(Date.parse(crudoReal.hasta)).toBeGreaterThanOrEqual(Date.parse(crudoReal.desde));
  });

  it("empieza después de la línea de base: ningún sorteo cuenta en las dos", () => {
    const linea = JSON.parse(readFileSync(new URL("../docs/metricas/linea-de-base-mainnet.json", import.meta.url), "utf8")) as { ventana: { hasta: string } };
    expect(Date.parse(crudoReal.desde)).toBeGreaterThan(Date.parse(linea.ventana.hasta));
  });

  it("el precio trae su fecha con la hora, de dónde salió y si es provisorio", () => {
    expect(m.precio).toEqual({ dolares: crudoReal.precioDelXlm.dolares, cuando: crudoReal.precioDelXlm.cuando, provisorio: crudoReal.precioDelXlm.provisorio });
    // Con la hora puesta: una fecha pelada es la medianoche universal, y en Bolivia saldría el día anterior.
    expect(crudoReal.precioDelXlm.cuando).toMatch(/T\d{2}:\d{2}:\d{2}(?:Z|-04:00)$/);
    expect(crudoReal.precioDelXlm.deDondeSalio.length).toBeGreaterThan(20);
    expect(typeof crudoReal.precioDelXlm.provisorio).toBe("boolean");
    expect(m.creditosPorCuentaAlMes).toBeGreaterThan(0);
  });
});
