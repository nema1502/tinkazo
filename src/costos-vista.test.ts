import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  claveDelCamino,
  claveDelEstado,
  dolares,
  enlaceDeLaTransaccion,
  fechaLarga,
  leerArchivo,
  listaOrdenada,
  llenar,
  sePuedenMostrar,
  tarjetaDe,
  xlm,
} from "./costos-vista";

const hash = (c: string): string => c.repeat(64);

/** Un grupo con sus medianas en bruto, como lo escribe el guion. */
const grupo = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  sorteos: 0,
  conSorteo: 0,
  desde: null,
  hasta: null,
  medianaComisionSelloStroops: null,
  medianaComisionSorteoStroops: null,
  medianaComisionTotalStroops: null,
  creditosSobre: 0,
  medianaCreditosSello: null,
  medianaCreditosSorteo: null,
  medianaCreditos: null,
  medianaDolaresDeCreditos: null,
  sorteosSinCreditosEnElSorteo: 0,
  ...extra,
});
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
  porCamino: {
    "firma-de-hoy": grupo({
      sorteos: 18,
      conSorteo: 16,
      medianaComisionSelloStroops: 814_082,
      medianaComisionSorteoStroops: 669_474,
      medianaComisionTotalStroops: 1_483_556,
      medianaCreditosSello: 20,
      medianaCreditosSorteo: 0,
      medianaCreditos: 20,
      sorteosSinCreditosEnElSorteo: 6,
      regimenes: {
        servicio: grupo({ sorteos: 6, conSorteo: 6, desde: "2026-11-30T12:41:42Z", hasta: "2026-12-05T20:38:00Z", medianaComisionSelloStroops: 814_082, medianaComisionSorteoStroops: 669_474, medianaComisionTotalStroops: 1_483_556, medianaCreditosSello: 20, medianaCreditosSorteo: 0, medianaCreditos: 20, sorteosSinCreditosEnElSorteo: 6 }),
        organizadora: grupo({ sorteos: 10, conSorteo: 10, desde: "2026-11-11T17:53:47Z", hasta: "2026-11-28T21:41:00Z", medianaComisionSelloStroops: 814_082, medianaCreditos: 40 }),
      },
    }),
    passkey: grupo({ regimenes: { servicio: grupo(), organizadora: grupo() } }),
    "sin-clasificar": grupo({ sorteos: 2, regimenes: { servicio: grupo(), organizadora: grupo() } }),
  },
  sorteos: [sorteoBruto(1, "2026-11-11T17:52:32Z"), sorteoBruto(3, "2026-12-01T10:00:00Z"), sorteoBruto(2, "2026-11-20T10:00:00Z"), sorteoBruto(null, "2026-12-05T10:00:00Z", { camino: "sin-clasificar", sorteoTx: null, estadoDelSorteo: "sin-sortear" })],
};
const archivo = leerArchivo(crudo);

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

  it("la fecha sale en UTC y en letras, sin cambiar de día por la zona horaria", () => {
    expect(fechaLarga("2026-12-08T23:30:00Z", "es")).toBe("8 de diciembre de 2026");
    expect(fechaLarga("2026-12-08T23:30:00Z", "en")).toBe("December 8, 2026");
    expect(fechaLarga("2026-12-09T00:30:00Z", "es")).toBe("9 de diciembre de 2026");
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
    ["porCamino con tipos que no son", { porCamino: { passkey: 5, "firma-de-hoy": { regimenes: "x" } }, sorteos: [1, null, "x", {}] }],
  ])("%s: no lanza y no muestra ninguna cifra", (_que, entrada) => {
    const a = leerArchivo(entrada);
    expect(a.sorteos).toEqual([]);
    expect(sePuedenMostrar(a)).toBe(false);
    for (const camino of ["firma-de-hoy", "passkey"] as const) expect(tarjetaDe(camino, a, "es")).toEqual({ camino, medidos: 0, filas: [], periodo: null, sinCreditos: null, antes: null });
    expect(listaOrdenada(a)).toEqual([]);
  });

  it("con sorteos: [] pero comprobaciones buenas, cada tarjeta dice que todavía no hay nada medido", () => {
    const a = leerArchivo({ ...crudo, sorteos: [], porCamino: {} });
    expect(a.comprobacionesOk).toBe(true);
    expect(tarjetaDe("firma-de-hoy", a, "es")).toEqual({ camino: "firma-de-hoy", medidos: 0, filas: [], periodo: null, sinCreditos: null, antes: null });
    expect(tarjetaDe("passkey", a, "en").filas).toEqual([]);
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
    expect(tarjetaDe("firma-de-hoy", mal, "es").filas).toEqual([]);
    expect(sePuedenMostrar(leerArchivo({ ...crudo, comprobaciones: {} }))).toBe(false);
    expect(sePuedenMostrar(archivo)).toBe(true);
  });
});

describe("la tarjeta de cada camino", () => {
  it("la cifra principal es la del sorteo de hoy, el servicio, y no se mezcla con la de antes", () => {
    const t = tarjetaDe("firma-de-hoy", archivo, "es");
    expect(t.medidos).toBe(6);
    expect(Object.fromEntries(t.filas)).toEqual({
      cosMedidos: "6",
      cosRedSello: "0,0814 XLM",
      cosRedSorteo: "0,0669 XLM",
      cosRedJuntos: "0,1484 XLM",
      cosCreditos: "20 (0,20 USD)",
    });
    expect(t.periodo).toEqual({ desde: "30 de noviembre de 2026", hasta: "5 de diciembre de 2026" });
  });

  it("el régimen de antes va aparte, con su cantidad, sus fechas y su mediana de créditos", () => {
    expect(tarjetaDe("firma-de-hoy", archivo, "es").antes).toEqual({ n: 10, desde: "11 de noviembre de 2026", hasta: "28 de noviembre de 2026", creditos: 40 });
    expect(tarjetaDe("firma-de-hoy", archivo, "en").antes?.desde).toBe("November 11, 2026");
    expect(tarjetaDe("passkey", archivo, "es").antes).toBeNull();
  });

  it("la fracción de sorteos sin créditos usa los ya sorteados, no todos los medidos", () => {
    expect(tarjetaDe("firma-de-hoy", archivo, "es").sinCreditos).toEqual({ n: 6, m: 16 });
  });

  it("la fracción no sale si no hay ningún sorteo sorteado, o si ninguno dejó de gastar créditos", () => {
    const sin = (extra: Record<string, unknown>) =>
      tarjetaDe("firma-de-hoy", leerArchivo({ ...crudo, porCamino: { ...crudo.porCamino, "firma-de-hoy": { ...(crudo.porCamino["firma-de-hoy"] as Record<string, unknown>), ...extra } } }), "es").sinCreditos;
    expect(sin({ conSorteo: 0 })).toBeNull();
    expect(sin({ sorteosSinCreditosEnElSorteo: 0 })).toBeNull();
    expect(sin({ conSorteo: 20, sorteosSinCreditosEnElSorteo: 20 })).toEqual({ n: 20, m: 20 });
  });

  it("un camino sin sorteos medidos no muestra ninguna cifra: ni ceros ni guiones", () => {
    expect(tarjetaDe("passkey", archivo, "es")).toEqual({ camino: "passkey", medidos: 0, filas: [], periodo: null, sinCreditos: null, antes: null });
  });

  it("un sello por la llave suma cero créditos y lo dice", () => {
    const con = leerArchivo({
      ...crudo,
      porCamino: { ...crudo.porCamino, passkey: grupo({ sorteos: 3, conSorteo: 3, regimenes: { servicio: grupo({ sorteos: 3, conSorteo: 3, desde: "2026-12-10T10:00:00Z", hasta: "2026-12-11T10:00:00Z", medianaComisionSelloStroops: 820_000, medianaComisionSorteoStroops: 660_000, medianaComisionTotalStroops: 1_480_000, medianaCreditos: 0 }), organizadora: grupo() } }) },
    });
    expect(Object.fromEntries(tarjetaDe("passkey", con, "en").filas)).toMatchObject({ cosMedidos: "3", cosCreditos: "0", cosRedSello: "0.0820 XLM" });
  });

  it("un dato que no se tiene no se inventa: sin la mediana del sorteo, la fila no está", () => {
    const sinSorteo = leerArchivo({
      ...crudo,
      porCamino: { ...crudo.porCamino, "firma-de-hoy": { ...(crudo.porCamino["firma-de-hoy"] as Record<string, unknown>), regimenes: { servicio: grupo({ sorteos: 2, medianaComisionSelloStroops: 814_082, medianaCreditos: 20 }), organizadora: grupo() } } },
    });
    expect(tarjetaDe("firma-de-hoy", sinSorteo, "es").filas.map(([k]) => k)).toEqual(["cosMedidos", "cosRedSello", "cosCreditos"]);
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
  const real = JSON.parse(readFileSync(ruta, "utf8")) as { red: string; corte: { cerroEn: string }; fuente: { caminosDePrueba: boolean }; comprobaciones: { ok: boolean }; regla: Record<string, unknown>; porCamino: Record<string, Record<string, unknown>>; sorteos: Fila[] };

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

  it("la tarjeta de hoy sale de la cifra del régimen de hoy, no de la del camino entero", () => {
    const a = leerArchivo(real);
    const t = tarjetaDe("firma-de-hoy", a, "es");
    const servicio = a.porCamino["firma-de-hoy"].regimenes.servicio;
    expect(t.medidos).toBe(servicio.sorteos);
    expect(Object.fromEntries(t.filas).cosRedSello).toBe(xlm(servicio.medianaComisionSelloStroops as number, "es"));
    expect(t.antes?.n).toBe(a.porCamino["firma-de-hoy"].regimenes.organizadora.sorteos);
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
