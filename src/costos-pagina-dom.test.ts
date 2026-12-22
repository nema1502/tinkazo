// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_COSTOS } from "./costos-textos";
import { dolares, fechaLarga, xlm } from "./costos-vista";

/**
 * La página de costos armada de verdad en un documento: el HTML de `costos.html` con su script, contra un archivo de datos
 * que cada prueba cambia. Lo que se mira es lo que ve una persona: que con el archivo vacío, incompleto o con una fecha
 * inválida no lance y diga que todavía no hay sorteos medidos, que con las comprobaciones en mal no muestre cifras y que con el
 * archivo real las muestre con su fecha, en los dos idiomas.
 */
const donde = vi.hoisted(() => ({ datos: {} as unknown }));
vi.mock("./pagina", () => ({}));
vi.mock("../docs/metricas/costos-mainnet.json", () => ({
  get default() {
    return donde.datos;
  },
}));

const html = readFileSync("costos.html", "utf8").replace(/\r\n/g, "\n");
const principal = html.slice(html.indexOf("<main>"), html.indexOf("</main>") + "</main>".length);
const real = JSON.parse(readFileSync("docs/metricas/costos-mainnet.json", "utf8")) as Record<string, unknown>;
const D = TEXTOS_COSTOS;
/** Lo que trae el archivo real, para que la prueba no quede atada a una corrida: al generarlo otra vez, estas cifras cambian. */
type Regimen = { sorteos: number; desde: string; hasta: string; medianaComisionSelloStroops: number; medianaCreditos: number };
const delArchivo = real as {
  porCamino: Record<string, { conSorteo: number; sorteosSinCreditosEnElSorteo: number; regimenes: { servicio: Regimen; organizadora: Regimen } }>;
  regla: { creditosPorDolar: number };
  corte: { cerroEn: string };
  sorteos: { id: string; estadoDelSorteo: string; selladoEn: string }[];
};
const masNuevo = Math.max(...delArchivo.sorteos.map((s) => Number(s.id)));
const selladoElMasNuevo = (delArchivo.sorteos.find((s) => Number(s.id) === masNuevo) as { selladoEn: string }).selladoEn;

/** Arma el documento, carga la página con estos datos y devuelve el módulo de idioma que usa. */
async function abrir(datos: unknown, lang: "es" | "en" = "es") {
  donde.datos = datos;
  vi.resetModules();
  document.body.innerHTML = principal;
  const idioma = await import("./idioma");
  idioma.usarTextos({ es: { ...D.es }, en: { ...D.en } });
  idioma.setLang(lang);
  await import("./costos");
  return idioma;
}
const tarjetas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#cos-caminos article")];
const oculto = (id: string): boolean => (document.getElementById(id) as HTMLElement).hidden === true;

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("con un archivo que no sirve, la página no lanza y no queda en blanco", () => {
  it.each([
    ["vacío", {}],
    ["sin sorteos", { ...real, sorteos: [], porCamino: {} }],
    ["null", null],
    ["con tipos que no son", { porCamino: 7, sorteos: "x", corte: 3, regla: [] }],
  ])("%s: cada tarjeta dice que todavía no hay sorteos medidos", async (_que, datos) => {
    await abrir(datos);
    expect(tarjetas()).toHaveLength(2);
    for (const t of tarjetas()) {
      expect(t.querySelector(".cos-vacio")?.textContent).toBe(D.es.cosVacio);
      expect(t.querySelector("dl")).toBeNull();
    }
    expect(document.querySelectorAll("#cos-lista li")).toHaveLength(0);
    expect(oculto("cos-sin-clasificar")).toBe(true);
  });

  it("sin fecha de corte, no dice una fecha: la oración de cómo se midió sale sin ella", async () => {
    await abrir({});
    expect(oculto("cos-fecha")).toBe(true);
    expect(document.getElementById("cos-como1")?.textContent).toBe(D.es.cosComo1SinFecha);
    expect(oculto("cos-como2")).toBe(true);
  });

  it("con una fecha de corte inválida pero lo demás bien, muestra las cifras y no inventa la fecha", async () => {
    await abrir({ ...real, corte: { ledger: 1, cerroEn: "ayer" } });
    expect(tarjetas()[0]?.querySelector("dl")).not.toBeNull();
    expect(oculto("cos-fecha")).toBe(true);
    expect(document.getElementById("cos-como1")?.textContent).toBe(D.es.cosComo1SinFecha);
  });
});

describe("con las comprobaciones en mal no se muestran cifras como válidas", () => {
  it("un aviso corto, sin cifras ni lista", async () => {
    await abrir({ ...real, comprobaciones: { ok: false, detalle: [] } });
    expect(oculto("cos-no-valido")).toBe(false);
    expect(document.getElementById("cos-no-valido")?.textContent).toBe(D.es.cosNoValido);
    for (const t of tarjetas()) {
      expect(t.querySelector("dl")).toBeNull();
      expect(t.querySelector(".cos-vacio")).not.toBeNull();
    }
    expect(document.querySelectorAll("#cos-lista li")).toHaveLength(0);
    expect(oculto("cos-sin-clasificar")).toBe(true);
  });

  it("y con las comprobaciones en bien, el aviso no está", async () => {
    await abrir(real);
    expect(oculto("cos-no-valido")).toBe(true);
  });
});

describe("con el archivo real", () => {
  it("muestra las cifras de hoy con su fecha, el régimen de antes aparte y la lista, y la llave sin sorteos medidos", async () => {
    await abrir(real);
    const [hoy, llave] = tarjetas() as [HTMLElement, HTMLElement];
    const filas = [...hoy.querySelectorAll("dt")].map((e) => e.textContent);
    expect(filas).toEqual([D.es.cosMedidos, D.es.cosRedSello, D.es.cosRedSorteo, D.es.cosRedJuntos, D.es.cosCreditos]);
    expect(hoy.querySelector("dd")?.textContent).toBe(String(delArchivo.porCamino["firma-de-hoy"]?.regimenes.servicio.sorteos));
    const camino = delArchivo.porCamino["firma-de-hoy"] as NonNullable<(typeof delArchivo.porCamino)[string]>;
    const { servicio, organizadora } = camino.regimenes;
    expect(hoy.textContent).toContain(xlm(servicio.medianaComisionSelloStroops, "es"));
    expect(hoy.textContent).toContain(`Del ${fechaLarga(servicio.desde, "es")} al ${fechaLarga(servicio.hasta, "es")}.`);
    expect(hoy.textContent).toContain(`Antes, el sorteo lo confirmaba la cuenta de quien organizaba y gastaba créditos: ${organizadora.sorteos} sorteos`);
    // Los créditos que gastan los de hoy, por el sello solo, y no la mezcla de los dos regímenes.
    expect([...hoy.querySelectorAll("dd")].at(-1)?.textContent).toBe(`${servicio.medianaCreditos} (${dolares(servicio.medianaCreditos / delArchivo.regla.creditosPorDolar, "es")} USD)`);
    expect(hoy.textContent).toContain(`En ${camino.sorteosSinCreditosEnElSorteo} de ${camino.conSorteo} sorteos ya sorteados`);
    expect(llave.querySelector(".cos-vacio")?.textContent).toBe(D.es.cosVacio);
    expect(document.getElementById("cos-fecha")?.textContent).toBe(`Medido hasta el ${fechaLarga(delArchivo.corte.cerroEn, "es")}`);
    expect(document.querySelectorAll("#cos-lista li")).toHaveLength(delArchivo.sorteos.length);
  });

  it("la lista muestra primero el más nuevo, rotula el que sigue sin sortear y pliega los comprobantes en letra monoespaciada", async () => {
    await abrir(real);
    const filas = [...document.querySelectorAll<HTMLElement>("#cos-lista li")];
    const resumen = (f: HTMLElement | undefined): string => f?.querySelector("summary")?.textContent ?? "";
    expect(resumen(filas[0])).toMatch(new RegExp(`^Sorteo ${masNuevo}, `));
    // El que sigue sin sortear dice que no se sorteó.
    const sinSortear = delArchivo.sorteos.find((s) => s.estadoDelSorteo === "sin-sortear");
    expect(sinSortear).toBeDefined();
    expect(filas.find((f) => resumen(f).startsWith(`Sorteo ${sinSortear?.id}, `))?.textContent).toContain(D.es.cosSinSortear);
    const comprobantes = filas[1]?.querySelector("details.cos-comprobantes");
    expect(comprobantes).not.toBeNull();
    const enlaces = [...(comprobantes?.querySelectorAll<HTMLAnchorElement>("p.cos-hash a") ?? [])];
    expect(enlaces).toHaveLength(2);
    for (const a of enlaces) {
      expect(a.href).toMatch(/^https:\/\/stellar\.expert\/explorer\/public\/tx\/[0-9a-f]{64}$/);
      expect(a.rel).toBe("noopener");
    }
    expect((comprobantes as HTMLDetailsElement).open).toBe(false);
  });

  it("al cambiar de idioma se vuelve a pintar entero en inglés, con el punto decimal", async () => {
    const idioma = await abrir(real);
    idioma.setLang("en");
    const [hoy] = tarjetas() as [HTMLElement];
    expect(hoy.querySelector("h3")?.textContent).toBe(D.en.cosHoyT);
    const { servicio } = (delArchivo.porCamino["firma-de-hoy"] as NonNullable<(typeof delArchivo.porCamino)[string]>).regimenes;
    expect(hoy.textContent).toContain(xlm(servicio.medianaComisionSelloStroops, "en"));
    expect(hoy.textContent).toContain(`From ${fechaLarga(servicio.desde, "en")} to ${fechaLarga(servicio.hasta, "en")}.`);
    expect(document.getElementById("cos-fecha")?.textContent).toBe(`Measured up to ${fechaLarga(delArchivo.corte.cerroEn, "en")}`);
    expect(document.querySelector("#cos-lista li summary")?.textContent).toBe(`Draw ${masNuevo}, ${fechaLarga(selladoElMasNuevo, "en")}, today's path`);
  });

  it("el cambio de idioma funciona aunque el primer pintado se haga con un archivo vacío", async () => {
    const idioma = await abrir({});
    idioma.setLang("en");
    expect(tarjetas()[0]?.querySelector(".cos-vacio")?.textContent).toBe(D.en.cosVacio);
  });
});
