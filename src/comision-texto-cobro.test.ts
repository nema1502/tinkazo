// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CENTAVO, DOLAR, comisionDe } from "./campana/comision";
import { type EntradaDeComision, estadoDeComision } from "./campana/comision-panel";
import { comisionDelArmado, costoDeLaCampana } from "./campana/crear/costo";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { enviosDe } from "./campana/personas-dolares";
import { comisionTexto, premiosDelEjemplo } from "./comision-texto";
import { pintarLaComision } from "./plata-de-la-pagina";
import { costoDelRetiroTexto, pintarElCostoDelRetiro } from "./costo-del-retiro";
import { T, onLangChange, setLang } from "./i18n";
import { comisionDelBuild } from "./stellar/comision-config";

/**
 * El ejemplo de la comisión que dicen Precios y Términos (para repartir 120 en 3 premios de 40, carga 123,90) tiene que ser
 * lo que de verdad pide el cobro. Acá se compara, para varias configuraciones, el número del texto contra las dos cuentas que
 * hacen el cobro: la del armador (`costoDeLaCampana`, con `comisionDelArmado`) y la del panel que pide cargar
 * (`estadoDeComision`, que es lo que exige la sala al activar). Si el cobro cambia (el porcentaje, el mínimo o lo que cuesta
 * mandar cada premio) y el texto no, estas pruebas fallan. Sin red.
 */

const base = (costo: string, pb: string, minimo: string): Record<string, string> => ({
  VITE_COMISION_PB: pb,
  VITE_COMISION_MINIMO: minimo,
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: costo,
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
});

const CONFIGURACIONES = [
  { nombre: "la de hoy (2 %, mínimo 1,50, envío 0,50)", env: base("0.50", "200", "1.50") },
  { nombre: "con otro porcentaje y otro mínimo", env: base("0.50", "250", "2") },
  { nombre: "con otro costo por envío", env: base("0.75", "200", "2") },
  { nombre: "con el 1 % y el mínimo", env: base("0.50", "100", "1.50") },
];

const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
const cuerpo = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(leer(f))?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
const dicho = (el: Element | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Un número en dólares como lo escribe el texto: dos decimales, coma en español y punto en inglés. */
const enTexto = (stroops: bigint, idioma: "es" | "en"): string => {
  const enteros = stroops / DOLAR;
  const centavos = ((stroops % DOLAR) / CENTAVO).toString().padStart(2, "0");
  return `${enteros}${idioma === "es" ? "," : "."}${centavos}`;
};

/** Lo que pide cargar el panel de la sala para esos premios: lo que hace `estadoDeComision` con el saldo en cero. */
const deLaCampana = (premios: bigint[]): { identidad: "persona"; premios: bigint[] } => ({ identidad: "persona", premios });

function loQuePideElPanel(premios: bigint[], comision: bigint, costo: bigint): bigint {
  const entrada: EntradaDeComision = {
    red: { tipo: "no-pagada", suma: 0n },
    pagadaAca: false,
    pagando: false,
    marcaViva: false,
    billetera: "google",
    cuentaEquivocada: false,
    puedeEntrar: true,
    saldo: 0n,
    premios: premios.reduce((a, b) => a + b, 0n),
    comision,
    umbral: comision - costo,
    costo,
    // Los envíos los saca el código que cobra (`enviosDe`), con una campaña de personas con dólares armada con los premios del ejemplo.
    envios: enviosDe(deLaCampana(premios), costo),
    portero: "atiende",
    rechazos: 0,
  };
  const estado = estadoDeComision(entrada);
  if (estado.tipo !== "falta-cargar") throw new Error(`el panel no pidió cargar: ${estado.tipo}`);
  return estado.cargar;
}

describe.each(CONFIGURACIONES)("el ejemplo, $nombre", ({ env }) => {
  const cfg = comisionDelBuild(env);
  if (cfg === null) throw new Error("la configuración de la prueba no es válida");
  const premios = premiosDelEjemplo();
  const comision = comisionDe(premios, cfg.pb, cfg.minimo);

  it("es lo que pide cargar el panel, que es lo que exige la sala", () => {
    const cargar = loQuePideElPanel(premios, comision, cfg.costo);
    expect(comisionTexto("es", env)?.e).toBe(enTexto(cargar, "es"));
    expect(comisionTexto("en", env)?.e).toBe(enTexto(cargar, "en"));
  });

  it("es el total del armador de campañas: los premios, el servicio y el envío de cada premio", () => {
    const monto = Number(premios[0]) / Number(DOLAR);
    const servicio = comisionDelArmado({ pb: cfg.pb, minimo: cfg.minimo })?.({ monto, ganan: premios.length });
    expect(servicio).not.toBeNull();
    const envios = Number(enviosDe(deLaCampana(premios), cfg.costo)) / Number(DOLAR);
    const costo = costoDeLaCampana({ premios: { monto, ganan: premios.length }, comision: servicio ?? null, envios });
    const enCentavos = BigInt(Math.round(costo.total * 100)) * CENTAVO;
    expect(comisionTexto("es", env)?.e).toBe(enTexto(enCentavos, "es"));
  });

  it("el envío solo se cobra en una campaña de personas con dólares: el texto lo dice acotado a ese caso", () => {
    expect(enviosDe(deLaCampana(premios), cfg.costo)).toBe(cfg.costo * BigInt(premios.length));
    expect(enviosDe({ identidad: undefined, premios }, cfg.costo)).toBe(0n);
    expect(enviosDe({ identidad: "persona", premioEnMano: { es: "Auriculares", en: "Headphones" }, premios }, cfg.costo)).toBe(0n);
    for (const idioma of ["es", "en"] as const) {
      expect(String(T[idioma].prComision)).toMatch(idioma === "es" ? /Si los premios se mandan desde Tinkazo a quienes ganan/ : /When the prizes are sent to the winners from Tinkazo/);
    }
  });

  it("dice cuántos premios supone y cuánto cuesta mandar cada uno", () => {
    const c = comisionTexto("es", env);
    expect(c?.n).toBe(String(premios.length));
    expect(c?.u).toBe(String((premios[0] ?? 0n) / DOLAR));
    expect(c?.r).toBe(String(premios.reduce((a, b) => a + b, 0n) / DOLAR));
    expect(c?.c).toBe(enTexto(cfg.costo, "es"));
  });
});

describe("lo que se lee en las páginas", () => {
  let entorno: Record<string, string> | null = null;
  beforeAll(() => {
    onLangChange((l) => {
      pintarLaComision(document, entorno === null ? null : comisionTexto(l, entorno));
      pintarElCostoDelRetiro(document, entorno === null ? null : costoDelRetiroTexto(l, entorno));
    });
  });
  beforeEach(() => {
    entorno = null;
    setLang("es");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    document.body.innerHTML = "";
  });

  it.each(CONFIGURACIONES)("Precios y Términos dicen el número que sale del cobro, en los dos idiomas, $nombre", ({ env }) => {
    const cfg = comisionDelBuild(env);
    if (cfg === null) throw new Error("la configuración de la prueba no es válida");
    const premios = premiosDelEjemplo();
    const cargar = loQuePideElPanel(premios, comisionDe(premios, cfg.pb, cfg.minimo), cfg.costo);
    for (const [pagina, clave] of [["precios.html", "prComision"], ["terminos.html", "tmComisionB"]] as const) {
      document.body.innerHTML = cuerpo(pagina);
      entorno = env;
      for (const idioma of ["en", "es"] as const) {
        setLang(idioma);
        const texto = dicho(document.querySelector(`[data-i="${clave}"]`));
        expect(texto, `${pagina} ${idioma}`).not.toMatch(/\{[a-z]\}/);
        // El costo de mandar cada premio, con sus dos decimales, está en las dos páginas.
        expect(texto, `${pagina} ${idioma}`).toContain(`${enTexto(cfg.costo, idioma)} ${idioma === "es" ? "dólares digitales" : "digital dollars"}`);
      }
      setLang("es");
      if (pagina === "precios.html") {
        expect(dicho(document.querySelector('[data-i="prComision"]'))).toContain(`para repartir 120 en 3 premios de 40, carga ${enTexto(cargar, "es")}.`);
        setLang("en");
        expect(dicho(document.querySelector('[data-i="prComision"]'))).toContain(`to give away 120 in 3 prizes of 40, it loads ${enTexto(cargar, "en")}.`);
      }
      document.body.innerHTML = "";
    }
  });

  it("el texto del diccionario no lleva ninguna cifra del ejemplo escrita a mano", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const clave of ["prComision", "tmComisionB"]) {
        expect(String(T[idioma][clave]), `${idioma}.${clave}`).not.toMatch(/\d/);
      }
    }
  });
});
