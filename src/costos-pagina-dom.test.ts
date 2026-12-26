// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_COSTOS } from "./costos-textos";
import { dolares, fechaLarga, xlm } from "./costos-vista";

/**
 * La página de costos armada de verdad en un documento: el HTML de `costos.html` con su script, contra archivos de datos
 * que cada prueba cambia. Lo que se mira es lo que ve una persona: que con el archivo vacío, incompleto o con una fecha
 * inválida no lance, que sin nada medido lo diga, que con uno o con diez sorteos muestre su mediana y la diferencia, y que con
 * las comprobaciones en mal no muestre cifras, en los dos idiomas.
 */
const donde = vi.hoisted(() => ({ datos: {} as unknown, medicion: {} as unknown }));
vi.mock("./pagina", () => ({}));
vi.mock("../docs/metricas/costos-mainnet.json", () => ({
  get default() {
    return donde.datos;
  },
}));
vi.mock("../docs/metricas/medicion.json", () => ({
  get default() {
    return donde.medicion;
  },
}));

const leerJson = (ruta: string): unknown => JSON.parse(readFileSync(ruta, "utf8"));
const html = readFileSync("costos.html", "utf8").replace(/\r\n/g, "\n");
const principal = html.slice(html.indexOf("<main>"), html.indexOf("</main>") + "</main>".length);
const D = TEXTOS_COSTOS;

interface Sorteo {
  id: number;
  camino: string;
  selloTx: string;
  sorteoTx: string | null;
  comisionSelloStroops: number;
  comisionSorteoStroops: number | null;
  comisionTotalStroops: number | null;
  creditos: { sello: number | null; sorteo: number | null; total: number | null };
  estadoDelSorteo: string;
  quienSortea: string | null;
  selladoEn: string;
  sorteadoEn: string | null;
}
/** Los archivos reales. Ninguna prueba supone cuántos sorteos hay por cada camino: al generarlos otra vez, eso cambia. */
const real = leerJson("docs/metricas/costos-mainnet.json") as { sorteos: Sorteo[]; corte: { ledger: number; cerroEn: string }; cuentasCreadas: Array<{ tx: string; comisionStroops: number; creadaEn: string }> };
const linea = leerJson("docs/metricas/linea-de-base-mainnet.json") as { ventana: { hasta: string }; medianas: { sorteos: number; comisionSelloStroops: number; comisionTotalStroops: number; creditos: number; dolaresDeCreditos: number } };
const medicionReal = leerJson("docs/metricas/medicion.json") as { precioDelXlm: { dolares: number; cuando: string } };

/** Lo de antes, sin nada posterior a la línea de base: el punto de partida de los casos armados. */
const deAntes = real.sorteos.filter((s) => Date.parse(s.selladoEn) <= Date.parse(linea.ventana.hasta));
const ABIERTA = { desde: "2027-01-11T00:00:00-04:00", hasta: null as string | null, precioDelXlm: { dolares: 0.1, cuando: "2026-12-25T17:00:00Z", provisorio: true }, cuotaMensual: { creditosPorCuenta: 10 } };
const uno = (camino: "passkey" | "firma-de-hoy", id: number, selladoEn: string, extra: Partial<Sorteo> = {}): Sorteo => ({
  ...(deAntes.at(-1) as Sorteo),
  id,
  camino,
  selloTx: String(id).padStart(64, "a"),
  sorteoTx: String(id).padStart(64, "b"),
  comisionSelloStroops: 800_000,
  comisionSorteoStroops: 700_000,
  comisionTotalStroops: 1_500_000,
  creditos: camino === "passkey" ? { sello: 0, sorteo: 0, total: 0 } : { sello: 20, sorteo: 0, total: 20 },
  estadoDelSorteo: "sorteado",
  quienSortea: "servicio",
  selladoEn,
  sorteadoEn: selladoEn,
  ...extra,
});
const con = (...nuevos: Sorteo[]): Record<string, unknown> => ({ ...real, sorteos: [...deAntes, ...nuevos] });
/** El mismo archivo, cerrado cuando los días que se comparan ya empezaron. */
const yaEmpezo = (datos: Record<string, unknown>): Record<string, unknown> => ({ ...datos, corte: { ledger: 1, cerroEn: "2027-01-25T12:00:00Z" } });

/** Arma el documento, carga la página con estos datos y devuelve el módulo de idioma que usa. */
async function abrir(datos: unknown, lang: "es" | "en" = "es", medicion: unknown = ABIERTA) {
  donde.datos = datos;
  donde.medicion = medicion;
  vi.resetModules();
  document.body.innerHTML = principal;
  const idioma = await import("./idioma");
  idioma.usarTextos({ es: { ...D.es }, en: { ...D.en } });
  idioma.setLang(lang);
  await import("./costos");
  return idioma;
}
const PROVISORIO = "En dólares, con el precio provisorio del 25 de diciembre de 2026.";
const tarjetas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#cos-caminos article")];
const aparte = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#cos-aparte article")];
const titulo = (t: HTMLElement | undefined): string => t?.querySelector("h3")?.textContent ?? "";
const oculto = (id: string): boolean => (document.getElementById(id) as HTMLElement).hidden === true;
const dice = (id: string): string => (oculto(id) ? "" : (document.getElementById(id)?.textContent ?? ""));
/** Las filas de una tarjeta, por su rótulo. */
const filas = (t: HTMLElement | undefined): Record<string, string> => Object.fromEntries([...(t?.querySelectorAll("dt") ?? [])].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent ?? ""]));

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("con un archivo que no sirve, la página no lanza y no queda en blanco", () => {
  it.each([
    ["vacío", {}],
    ["null", null],
    ["con tipos que no son", { porCamino: 7, sorteos: "x", corte: 3, regla: [] }],
    ["con las comprobaciones en mal", { ...real, comprobaciones: { ok: false, detalle: [] } }],
  ])("%s: un aviso, ninguna cifra de ese archivo ni lista, y queda la línea de base", async (_que, datos) => {
    await abrir(datos);
    expect(dice("cos-no-valido")).toBe(D.es.cosNoValido);
    expect(tarjetas().map(titulo)).toEqual([D.es.cosBaseT]);
    expect(aparte()).toHaveLength(0);
    for (const id of ["cos-diferencia", "cos-fuera", "cos-fuera-otras", "cos-antes"]) expect(oculto(id), id).toBe(true);
    expect(document.querySelectorAll("#cos-lista li")).toHaveLength(0);
  });

  it("con la fecha pero sin el ledger del corte, no promete que se pueda recalcular", async () => {
    await abrir({ ...real, corte: { cerroEn: real.corte.cerroEn } });
    expect(dice("cos-como1")).toBe(D.es.cosComo1SinFecha);
  });

  it("sin fecha de corte, no dice una fecha: la oración de cómo se midió sale sin ella", async () => {
    await abrir({});
    expect(oculto("cos-fecha")).toBe(true);
    expect(dice("cos-como1")).toBe(D.es.cosComo1SinFecha);
    expect(oculto("cos-como2")).toBe(true);
  });

  it("con una fecha de corte inválida pero lo demás bien, muestra las cifras y no inventa la fecha", async () => {
    await abrir({ ...real, corte: { ledger: 1, cerroEn: "ayer" } });
    expect(tarjetas()).toHaveLength(3);
    expect(oculto("cos-fecha")).toBe(true);
    expect(dice("cos-como1")).toBe(D.es.cosComo1SinFecha);
  });

  it("con la medición vacía no lanza: sin dólares, sin fechas y sin cuota", async () => {
    await abrir(con(uno("passkey", 90, "2027-01-12T12:00:00Z")), "es", {});
    for (const id of ["cos-desde", "cos-precio", "cos-cuota", "cos-diferencia"]) expect(oculto(id), id).toBe(true);
    expect(Object.keys(filas(tarjetas()[0]))).not.toContain(D.es.cosTotal);
  });
});

describe("el antes al lado del después", () => {
  it("sin sorteos desde esa fecha: la línea de base con sus cifras, y los dos caminos dicen que todavía no hay sorteos de esas fechas", async () => {
    await abrir(con());
    expect(tarjetas().map(titulo)).toEqual([D.es.cosBaseT, D.es.cosHoyT, D.es.cosLlaveT]);
    const [antes, hoy, llave] = tarjetas();
    // 0,1484 XLM a 0,10 dólares, más 20 créditos a un centavo cada uno.
    expect(filas(antes)).toEqual({ [D.es.cosMedidos as string]: "11", [D.es.cosRedSello as string]: "0,0814 XLM", [D.es.cosRedSorteo as string]: "0,0669 XLM", [D.es.cosRedJuntos as string]: "0,1484 XLM", [D.es.cosCreditos as string]: "20 (0,20 USD)", [D.es.cosTotal as string]: "0,215 USD" });
    for (const t of [hoy, llave]) {
      expect(t?.querySelector(".cos-vacio")?.textContent).toBe(D.es.cosVacio);
      expect(t?.querySelector("dl")).toBeNull();
    }
    expect(oculto("cos-diferencia")).toBe(true);
    expect(dice("cos-desde")).toContain("11 de enero de 2027");
    expect(dice("cos-precio")).toContain("0,1000 USD, el del 25 de diciembre de 2026");
    expect(dice("cos-precio")).toContain(D.es.cosProvisorio);
    // Sin ningún porcentaje en la página, nada lo nombra.
    expect(dice("cos-precio")).not.toContain("porcentaje");
  });

  it("con uno solo, dice la diferencia y que es un solo sorteo, en la tarjeta y al lado de la diferencia", async () => {
    await abrir(con(uno("passkey", 90, "2027-01-12T12:00:00Z")));
    const llave = tarjetas()[2];
    expect(filas(llave)[D.es.cosMedidos as string]).toBe("1");
    expect(filas(llave)[D.es.cosTotal as string]).toBe("0,015 USD");
    expect(llave?.textContent).toContain("El 12 de enero de 2027.");
    expect(llave?.textContent).toContain(D.es.cosUnoSolo);
    // De 0,2148356 a 0,015: 93,01 % menos.
    expect(dice("cos-diferencia")).toBe(`Con la llave, un sorteo costó un 93 % menos que antes. ${D.es.cosMitad} ${D.es.cosUnoSolo} ${PROVISORIO}`);
  });

  it("la frase del porcentaje dice ahí mismo que el precio es provisorio, y con el definitivo no", async () => {
    const datos = con(uno("passkey", 90, "2027-01-12T12:00:00Z"), uno("passkey", 91, "2027-01-13T12:00:00Z"));
    await abrir(datos, "en");
    expect(dice("cos-diferencia")).toBe(`With the key, a draw cost 93% less than before. ${D.en.cosMitad} In dollars, at the provisional price from December 25, 2026.`);
    await abrir(datos, "es", { ...ABIERTA, precioDelXlm: { ...ABIERTA.precioDelXlm, provisorio: false } });
    expect(dice("cos-diferencia")).toBe(`Con la llave, un sorteo costó un 93 % menos que antes. ${D.es.cosMitad}`);
  });

  it("si el archivo se cerró antes de esos días, lo dice y no pone al lado una fecha anterior", async () => {
    for (const hasta of [null, "2027-01-20T23:59:59-04:00"]) {
      await abrir({ ...con(), corte: { ledger: 1, cerroEn: "2026-12-25T19:28:54Z" } }, "es", { ...ABIERTA, hasta });
      expect(dice("cos-desde")).toContain("Estas cifras todavía no llegan a esos días.");
      expect(dice("cos-desde")).toContain("11 de enero de 2027");
      expect(dice("cos-desde").includes("20 de enero de 2027")).toBe(hasta !== null);
      expect(oculto("cos-fecha")).toBe(true);
      // Hasta dónde se contó se sigue diciendo donde se explica cómo se midió.
      expect(dice("cos-como1")).toContain("25 de diciembre de 2026");
    }
    await abrir(yaEmpezo(con()));
    expect(dice("cos-desde")).not.toContain("todavía no llegan");
    expect(dice("cos-fecha")).toBe("Medido hasta el 25 de enero de 2027");
  });

  it("con diez de cada camino, los tres van uno al lado del otro y ninguno dice que es uno solo", async () => {
    const diez = (camino: "passkey" | "firma-de-hoy", desde: number): Sorteo[] => Array.from({ length: 10 }, (_, i) => uno(camino, desde + i, `2027-01-${12 + i}T12:00:00Z`));
    await abrir(con(...diez("passkey", 100), ...diez("firma-de-hoy", 200)));
    const [, hoy, llave] = tarjetas();
    for (const t of [hoy, llave]) {
      expect(filas(t)[D.es.cosMedidos as string]).toBe("10");
      expect(t?.textContent).toContain("Del 12 de enero de 2027 al 21 de enero de 2027.");
      expect(t?.textContent).not.toContain(D.es.cosUnoSolo);
    }
    expect(filas(hoy)[D.es.cosTotal as string]).toBe("0,215 USD");
    expect(dice("cos-diferencia")).toBe(`Con la llave, un sorteo costó un 93 % menos que antes. ${D.es.cosMitad} ${PROVISORIO}`);
  });

  it("si la llave saliera más cara, la página lo dice igual, y si no llega a la mitad también", async () => {
    await abrir(con(uno("passkey", 90, "2027-01-12T12:00:00Z", { comisionSelloStroops: 30_000_000 }), uno("passkey", 91, "2027-01-13T12:00:00Z", { comisionSelloStroops: 30_000_000 })));
    expect(dice("cos-diferencia")).toMatch(/^Con la llave, un sorteo costó un [\d,]+ % más que antes\. En dólares, /);
    await abrir(con(uno("passkey", 90, "2027-01-12T12:00:00Z", { comisionSelloStroops: 14_300_000 }), uno("passkey", 91, "2027-01-13T12:00:00Z", { comisionSelloStroops: 14_300_000 })), "en");
    // De 0,2148356 a 0,15: 30,1 % menos.
    expect(dice("cos-diferencia")).toBe(`With the key, a draw cost 30.1% less than before. ${D.en.cosNoMitad} In dollars, at the provisional price from December 25, 2026.`);
  });

  it("uno sin clasificar no entra en ninguna tarjeta y se dice", async () => {
    const raro = (id: number): Sorteo => uno("passkey", id, "2027-01-12T12:00:00Z", { camino: "sin-clasificar", creditos: { sello: null, sorteo: null, total: null } });
    await abrir(con(raro(90)));
    expect(dice("cos-fuera")).toBe((D.es.cosFuera1 as string).replace("{n}", "1"));
    expect(tarjetas()[2]?.querySelector(".cos-vacio")).not.toBeNull();
    await abrir(con(raro(90), raro(91)));
    expect(dice("cos-fuera")).toBe((D.es.cosFuera as string).replace("{n}", "2"));
  });

  it("con la fecha de cierre puesta, dice entre qué días se midió", async () => {
    await abrir(yaEmpezo(con()), "en", { ...ABIERTA, hasta: "2027-01-20T23:59:59-04:00" });
    expect(dice("cos-desde")).toContain("from January 11, 2027 to January 20, 2027");
  });
});

describe("lo que va aparte", () => {
  it("los intentos que fallaron se dicen con lo que cobró la red, y sin ninguno no hay nada que decir", async () => {
    const falla = { funcion: "seal", tx: "d".repeat(64), comisionStroops: 500_000, cuando: "2027-01-12T12:00:00Z" };
    const fallando = (...lista: unknown[]): Record<string, unknown> => ({ ...con(), intentosFallidos: { cuantos: lista.length, lista } });
    await abrir(fallando(falla));
    expect(dice("cos-fallidos")).toBe("Aparte falló un intento de sellar o de sortear desde el 22 de diciembre de 2026: la red cobró 0,0500 XLM.");
    await abrir(fallando(falla, falla), "en");
    expect(dice("cos-fallidos")).toBe("Also, 2 attempts to seal or draw failed since December 22, 2026: the network charged 0.1000 XLM in total.");
    await abrir(fallando());
    expect(oculto("cos-fallidos")).toBe(true);
  });

  it("los sorteos de antes de esa fecha van con su día y no tocan las cifras de arriba", async () => {
    await abrir(con(uno("passkey", 90, "2026-12-24T03:02:34Z"), uno("passkey", 91, "2026-12-24T02:54:34Z")));
    expect(tarjetas()[2]?.querySelector(".cos-vacio")).not.toBeNull();
    // La tarjeta vacía manda a donde están: no dice que por ese camino no hay nada medido.
    expect(tarjetas()[2]?.querySelector(".cos-vacio")?.textContent).toBe(`${D.es.cosVacio} ${D.es.cosVacioOtras}`);
    expect(tarjetas()[1]?.querySelector(".cos-vacio")?.textContent).toBe(D.es.cosVacio);
    expect(titulo(aparte()[0])).toBe(D.es.cosAparteLlaveT);
    expect(filas(aparte()[0])[D.es.cosMedidos as string]).toBe("2");
    // En hora universal ya era el 24.
    expect(aparte()[0]?.textContent).toContain("El 23 de diciembre de 2026.");
  });

  it("los de otras fechas que no entran se cuentan y se dicen, y sin ninguno no hay nada que decir", async () => {
    const raro = (id: number): Sorteo => uno("passkey", id, "2026-12-24T12:00:00Z", { camino: "sin-clasificar", creditos: { sello: null, sorteo: null, total: null } });
    await abrir(con(raro(90)));
    expect(dice("cos-fuera-otras")).toBe((D.es.cosFueraOtras1 as string).replace("{n}", "1"));
    expect(oculto("cos-fuera")).toBe(true);
    await abrir(con(raro(90), raro(91)));
    expect(dice("cos-fuera-otras")).toBe((D.es.cosFueraOtras as string).replace("{n}", "2"));
    await abrir(con());
    expect(oculto("cos-fuera-otras")).toBe(true);
  });

  it("con muchas cuentas creadas hay una sola tarjeta, con la mediana y los comprobantes plegados", async () => {
    const cuentasCreadas = Array.from({ length: 30 }, (_, i) => ({ tx: String(i).padStart(64, "c"), comisionStroops: 1_000_000 + i * 10_000, creadaEn: `2027-01-${String(1 + i).padStart(2, "0")}T12:00:00Z` }));
    await abrir({ ...con(), cuentasCreadas });
    const creadas = aparte().filter((t) => titulo(t) === D.es.cosCrearT);
    expect(creadas).toHaveLength(1);
    expect(filas(creadas[0])).toMatchObject({ [D.es.cosCuentas as string]: "30", [D.es.cosRedCrear as string]: xlm(1_145_000, "es") });
    expect(creadas[0]?.textContent).toContain("Del 1 de enero de 2027 al 30 de enero de 2027.");
    expect(creadas[0]?.textContent).toContain(D.es.cosCrearMediana);
    const plegado = creadas[0]?.querySelector("details") as HTMLDetailsElement;
    expect(plegado.open).toBe(false);
    // La forma de los plegados del sitio, que se toca con el dedo: sin ella queda un renglón suelto.
    expect(plegado.classList).toContain("s-panel");
    const enlaces = [...plegado.querySelectorAll("a")];
    expect(enlaces).toHaveLength(30);
    expect(creadas[0]?.querySelectorAll("a")).toHaveLength(30);
    // Cada uno se nombra distinto: con el lector de pantalla no son treinta iguales.
    expect(new Set(enlaces.map((a) => a.textContent)).size).toBe(30);
    expect(enlaces[1]?.textContent).toBe("Cuenta 2, 2 de enero de 2027");
    expect(enlaces[1]?.pathname).toBe(`/explorer/public/tx/${cuentasCreadas[1]?.tx}`);
  });

  it("crear la cuenta va con su costo, su fecha y su comprobante, sin ninguna dirección", async () => {
    const [primera] = real.cuentasCreadas as [(typeof real.cuentasCreadas)[number]];
    await abrir({ ...real, cuentasCreadas: [primera] });
    const creadas = aparte().filter((t) => titulo(t) === D.es.cosCrearT);
    expect(creadas).toHaveLength(1);
    expect(filas(creadas[0])[D.es.cosCuentas as string]).toBe("1");
    expect(creadas[0]?.querySelector("details")).toBeNull();
    expect(creadas[0]?.textContent).not.toContain(D.es.cosCrearMediana);
    expect(creadas[0]?.textContent).toContain(xlm(primera.comisionStroops, "es"));
    expect(creadas[0]?.textContent).toContain(`El ${fechaLarga(primera.creadaEn, "es")}.`);
    const ver = creadas[0]?.querySelector("a") as HTMLAnchorElement;
    expect(ver.pathname).toBe(`/explorer/public/tx/${primera.tx}`);
    expect(ver.rel).toBe("noopener");
    expect(document.body.textContent).not.toMatch(/\b[GC][A-Z2-7]{55}\b/);
  });

  it("la cuota del mes y los sorteos de más atrás se dicen en una línea", async () => {
    await abrir(real);
    expect(dice("cos-cuota")).toBe((D.es.cosCuota as string).replace("{c}", "10"));
    const viejos = real.sorteos.filter((s) => s.quienSortea === "organizadora");
    expect(dice("cos-antes")).toContain(`${viejos.length} sorteos, con una mediana de 40 créditos`);
  });
});

describe("con qué lista del proveedor se cuentan los créditos", () => {
  it("si la de hoy ya no es la de la línea de base, la tarjeta de antes lo dice, y si es la misma no", async () => {
    await abrir(con());
    expect(document.body.textContent).not.toContain(D.es.cosOtraLista);
    await abrir({ ...con(), regla: { creditosPorConfirmacionConCofirma: 10, creditosPorDolar: 100 } });
    expect(tarjetas().map((t) => t.textContent?.includes(D.es.cosOtraLista as string))).toEqual([true, false, false]);
  });
});

describe("con los archivos reales", () => {
  it("la línea de base es la de su archivo, con el precio de la medición, y la lista trae todos los sorteos", async () => {
    await abrir(real, "es", medicionReal);
    const { medianas } = linea;
    const f = filas(tarjetas()[0]);
    expect(f[D.es.cosMedidos as string]).toBe(String(medianas.sorteos));
    expect(f[D.es.cosRedSello as string]).toBe(xlm(medianas.comisionSelloStroops, "es"));
    expect(f[D.es.cosTotal as string]).toBe(`${dolares((medianas.comisionTotalStroops / 1e7) * medicionReal.precioDelXlm.dolares + medianas.dolaresDeCreditos, "es", 3)} USD`);
    expect(dice("cos-como1")).toContain(`hasta el ${fechaLarga(real.corte.cerroEn, "es")}, en el ledger ${real.corte.ledger}.`);
    expect(oculto("cos-no-valido")).toBe(true);
    expect(document.querySelectorAll("#cos-lista li")).toHaveLength(real.sorteos.length);
  });

  it("la lista muestra primero el más nuevo, rotula el que sigue sin sortear y pliega los comprobantes en letra monoespaciada", async () => {
    await abrir(real);
    const items = [...document.querySelectorAll<HTMLElement>("#cos-lista li")];
    const resumen = (f: HTMLElement | undefined): string => f?.querySelector("summary")?.textContent ?? "";
    const masNuevo = Math.max(...real.sorteos.map((s) => s.id));
    expect(resumen(items[0])).toMatch(new RegExp(`^Sorteo ${masNuevo}, `));
    // El que sigue sin sortear dice que no se sorteó.
    const sinSortear = real.sorteos.find((s) => s.estadoDelSorteo === "sin-sortear");
    expect(sinSortear).toBeDefined();
    expect(items.find((f) => resumen(f).startsWith(`Sorteo ${sinSortear?.id}, `))?.textContent).toContain(D.es.cosSinSortear);
    const sorteado = real.sorteos.find((s) => s.estadoDelSorteo === "sorteado");
    const comprobantes = items.find((f) => resumen(f).startsWith(`Sorteo ${sorteado?.id}, `))?.querySelector("details.cos-comprobantes");
    const enlaces = [...(comprobantes?.querySelectorAll<HTMLAnchorElement>("p.cos-hash a") ?? [])];
    expect(enlaces).toHaveLength(2);
    for (const a of enlaces) {
      expect(a.origin).toBe(new URL("https://stellar.expert").origin);
      expect(a.pathname).toMatch(/^\/explorer\/public\/tx\/[0-9a-f]{64}$/);
      expect(a.rel).toBe("noopener");
    }
    expect((comprobantes as HTMLDetailsElement).open).toBe(false);
  });

  it("al cambiar de idioma se vuelve a pintar entero en inglés, con el punto decimal", async () => {
    const idioma = await abrir(yaEmpezo(real as unknown as Record<string, unknown>));
    idioma.setLang("en");
    expect(titulo(tarjetas()[0])).toBe(D.en.cosBaseT);
    expect(filas(tarjetas()[0])[D.en.cosRedSello as string]).toBe(xlm(linea.medianas.comisionSelloStroops, "en"));
    expect(dice("cos-fecha")).toBe("Measured up to January 25, 2027");
    const ultimo = real.sorteos.reduce((a, b) => (b.id > a.id ? b : a));
    const camino = { passkey: D.en.cosCaminoLlaveCorto, "firma-de-hoy": D.en.cosCaminoHoyCorto, "sin-clasificar": D.en.cosCaminoNingunoCorto }[ultimo.camino];
    expect(document.querySelector("#cos-lista li summary")?.textContent).toBe(`Draw ${ultimo.id}, ${fechaLarga(ultimo.selladoEn, "en")}, ${camino}`);
  });

  it("el cambio de idioma funciona aunque el primer pintado se haga con un archivo vacío", async () => {
    const idioma = await abrir({});
    idioma.setLang("en");
    expect(dice("cos-no-valido")).toBe(D.en.cosNoValido);
    expect(titulo(tarjetas()[0])).toBe(D.en.cosBaseT);
  });
});
