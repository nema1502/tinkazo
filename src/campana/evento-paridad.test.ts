import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { configDeActivar, leerParaActivar, umbralDeLaCampana } from "../../workers/sala/src/activar";
import { validarCampanaParaElFirmador } from "../sala/validar-campana";
import { network } from "../stellar/config";
import type { ConfigDeComision } from "../stellar/comision-config";
import { crearControlDeComision, type DepsDeComision } from "../ui/campana-comision";
import { conAforo } from "./cobro-evento";
import { CENTAVO, dolaresEnTexto } from "./comision";
import { cuentaDePrueba } from "./cuentas-de-prueba";
import { armarCampana } from "./crear/armar";
import { basesAutomaticas, basesFinales } from "./crear/bases";
import { comisionDelArmado, costoDeLaCampana } from "./crear/costo";
import { formularioInicial, type FormularioDeCampana } from "./crear/estado";
import { instanteDe } from "./crear/horas";
import { leerCampana } from "./modelo";
import { TEXTOS_CREAR_CAMPANA } from "./textos-crear";
import { TEXTOS_SALA_CAMPANA } from "./textos-sala";

/**
 * La misma cuenta de plata en los tres lugares, con 1, 3 y el máximo de premios, en mano y en dólares: lo que dice el armador, lo que el panel
 * pide cargar y pagar, y lo que la sala exige para activar salen del mismo número. El archivo que arma el armador lo acepta el validador y, con
 * la cuenta de quien organiza, la sala. La página del celular no carga nada del cobro.
 */
const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const CONFIG: ConfigDeComision = { precio: d(6.99), personas: 250, cuenta: cuentaDePrueba(2), costo: d(0.5), costoPremio: d(1.99), cobros: cuentaDePrueba(1) };
/** La sala, con los mismos números. */
const SALA = configDeActivar({
  ACTIVAR_AL_PAGAR: "1", EVENTO_EMPRESA_PRECIO: "6.99", EVENTO_EMPRESA_PERSONAS: "250", COSTO_RETIRO: "0.50", COSTO_PREMIO: "1.99",
  COMISION_CUENTA: cuentaDePrueba(2), PORTERO_URL: "https://pm.example.org",
});
const ORGANIZADORA = cuentaDePrueba(5);
const dic = (idioma: "es" | "en", clave: string): string => TEXTOS_CREAR_CAMPANA[idioma][clave] ?? "";

function formulario(cambios: Partial<FormularioDeCampana>): FormularioDeCampana {
  return {
    ...formularioInicial("America/La_Paz", "k3f9"),
    nombre: "Alcancía Andina",
    color: "verde",
    ganan: 3,
    fecha: "2026-11-21",
    lugar: "Hackathon",
    ...cambios,
  };
}

/** El archivo que arma el armador con ese formulario, con sus bases automáticas. */
function archivoDelArmador(f: FormularioDeCampana): Record<string, unknown> {
  const automaticas = basesAutomaticas(
    {
      marca: f.nombre,
      ganan: f.ganan,
      monto: f.monto ?? 40,
      sorteoMs: instanteDe(f.fecha, f.sorteo, f.zona) ?? AHORA,
      zona: f.zona,
      conRedes: false,
      costo: { es: null, en: null },
      ...(f.premioEnMano !== undefined ? { premioEnMano: f.premioEnMano } : { personas: true as const }),
      ...(f.aforo !== undefined ? { aforo: f.aforo } : {}),
    },
    dic,
  );
  return armarCampana(f, { bases: basesFinales(f.bases, automaticas).bases, identidad: "persona" });
}

/** Lo que dice el panel de un borrador por activar: lo que pide cargar con la cuenta en cero y lo que sale al pagar. */
async function delPanel(archivo: Record<string, unknown>): Promise<{ cargar: bigint; sale: bigint }> {
  const lectura = leerCampana({ ...archivo, red: network.name });
  if (!lectura.ok) throw new Error(`el panel no lee el archivo: ${lectura.campo}`);
  const campana = conAforo(lectura.campana, archivo);
  let saldo = 0n;
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => ({ tipo: "no-pagada", suma: 0n }),
    saldo: async () => saldo,
    portero: async () => "atiende",
    pagar: async () => ({ tipo: "listo", hash: null }),
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_n, f) => f(),
    evento: () => CONFIG,
  };
  const control = crearControlDeComision(deps, {
    campana: () => campana,
    pide: () => null,
    cuenta: () => ORGANIZADORA,
    enPrevia: () => true,
    crearSala: async () => null,
    alCambiar: () => undefined,
    aviso: () => undefined,
    tx: (clave) => TEXTOS_SALA_CAMPANA.es[clave] ?? clave,
    idioma: () => "es",
    ahora: () => AHORA,
    esperar: () => () => undefined,
    almacen: null,
    puedeEntrar: () => true,
    conBorrador: () => true,
    porActivar: () => true,
  });
  await control.mirar();
  const faltando = control.estado();
  if (faltando.tipo !== "falta-cargar") throw new Error(`el panel no pide cargar: ${faltando.tipo}`);
  saldo = faltando.cargar;
  await control.mirar();
  const lista = control.estado();
  if (lista.tipo !== "lista") throw new Error(`el panel no ofrece pagar: ${lista.tipo}`);
  return { cargar: faltando.cargar, sale: lista.sale };
}

/** Lo que exige la sala para activar ese archivo con la cuenta de quien organiza: lo que tiene que ver llegar y lo que tiene que haber en la cuenta. */
function deLaSala(archivo: Record<string, unknown>): { llega: bigint; fondos: bigint } {
  if (SALA === null) throw new Error("la sala no cobra con esta configuración");
  const leida = leerParaActivar(JSON.stringify({ ...archivo, organizadora: ORGANIZADORA }), AHORA, SALA);
  if (!leida.ok) throw new Error(`la sala no lo activa: ${leida.campo}`);
  expect(leida).not.toHaveProperty("soloDeAntes");
  const fondos = leida.enMano === true ? 0n : leida.premios.reduce((a, p) => a + p + SALA.envio, 0n);
  return { llega: umbralDeLaCampana(SALA), fondos };
}

const enMano = (ganan: number): FormularioDeCampana => formulario({ monto: null, premioEnMano: "Auriculares", aforo: 250, ganan });
const enDolares = (ganan: number): FormularioDeCampana => formulario({ monto: 20, aforo: 250, ganan });
const CASOS: [string, FormularioDeCampana, string][] = [
  ["1 premio en mano", enMano(1), "6.99"],
  ["3 premios en mano", enMano(3), "6.99"],
  ["8 premios en mano", enMano(8), "6.99"],
  ["10 premios en mano", enMano(10), "6.99"],
  ["1 premio de 20 dólares", enDolares(1), "28.98"],
  ["3 premios de 20 dólares", enDolares(3), "72.96"],
  ["8 premios de 20 dólares", enDolares(8), "182.91"],
];

describe("la misma cuenta en el armador, el panel y la sala", () => {
  it.each(CASOS)("%s", async (_como, f, total) => {
    const archivo = archivoDelArmador(f);
    const armador = costoDeLaCampana({
      premios: f.monto === null ? null : { monto: f.monto, ganan: f.ganan },
      comision: comisionDelArmado(CONFIG),
      porEnvio: Number(CONFIG.costoPremio) / 1e7,
    });
    expect(armador.total.toFixed(2)).toBe(total);
    expect(armador.comision).toBe(6.99);
    const panel = await delPanel(archivo);
    expect(dolaresEnTexto(panel.cargar, "en")).toBe(total);
    expect(dolaresEnTexto(panel.sale, "en")).toBe("6.99");
    // La sala ve llegar lo que sale del panel menos el costo del retiro, y exige que quede lo demás: entre los dos, el mismo total.
    const sala = deLaSala(archivo);
    expect(sala.llega).toBe(panel.sale - CONFIG.costo);
    expect(sala.fondos + panel.sale).toBe(panel.cargar);
  });

  it("el archivo del armador pasa el validador del firmador", () => {
    for (const [, f] of CASOS) {
      expect(validarCampanaParaElFirmador(JSON.stringify(archivoDelArmador(f)), AHORA)).toMatchObject({ ok: true });
    }
  });
});

/** La página del celular y todo lo que importa sin import(). */
function archivosDeLaPagina(entrada: string): string[] {
  const vistos = new Set<string>();
  const pendientes = [resolve(entrada)];
  while (pendientes.length > 0) {
    const archivo = pendientes.pop() as string;
    if (vistos.has(archivo) || !archivo.endsWith(".ts")) continue;
    vistos.add(archivo);
    const importaciones = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
    for (const m of readFileSync(archivo, "utf8").matchAll(importaciones)) {
      const base = resolve(dirname(archivo), m[1] ?? "");
      const candidato = [base, `${base}.ts`, resolve(base, "index.ts")].find((c) => existsSync(c) && statSync(c).isFile());
      if (candidato) pendientes.push(candidato);
    }
  }
  return [...vistos];
}

describe("la página del celular", () => {
  it("no carga el cobro del evento ni su configuración", () => {
    const archivos = archivosDeLaPagina("src/participar.ts").map((a) => a.replace(/\\/gu, "/"));
    expect(archivos.length).toBeGreaterThan(10);
    expect(archivos.filter((a) => /\/(cobro-evento|evento-config|precio-de-antes)\.ts$/u.test(a))).toEqual([]);
    // Ni los números de precios y términos, que bajan solo en las páginas que los dicen (`plata-en-la-pagina.ts`).
    expect(archivos.filter((a) => /\/(comision-texto|costo-del-retiro|costo-del-envio|plata-de-la-pagina)\.ts$/u.test(a))).toEqual([]);
  });
});
