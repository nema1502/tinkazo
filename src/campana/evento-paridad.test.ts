import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { leerParaActivar } from "../../workers/sala/src/activar";
import { validarCampanaParaElFirmador } from "../sala/validar-campana";
import { network } from "../stellar/config";
import type { ConfigDeComision } from "../stellar/comision-config";
import { crearControlDeComision, type DepsDeComision } from "../ui/campana-comision";
import { conAforo, servicioDeLaCampana, type CobroDelEvento } from "./cobro-evento";
import { CENTAVO, dolaresEnTexto, umbralPagado } from "./comision";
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
 * La misma cuenta de plata en los tres lugares: el servicio que dice el armador, lo que el panel pide cargar y pagar, y lo que la
 * sala exige para activar salen del mismo número para el premio en mano de 150 y de 300 y para tres premios de 40 con el segundo
 * cobro. El archivo que arma el armador lo acepta el validador y, con la cuenta de quien organiza, la sala. La página del celular
 * no carga nada del cobro del evento. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración.
 */
const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const CONFIG: ConfigDeComision = { pb: 200n, minimo: d(1.5), cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const COBRO: CobroDelEvento = { enMano: true, conDolares: true, precios: { 150: 70_000_000n, 300: 120_000_000n } };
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
    evento: () => COBRO,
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

/** Lo que exige la sala para activar ese archivo con la cuenta de quien organiza: el servicio y lo que tiene que ver llegar. */
function deLaSala(archivo: Record<string, unknown>): { servicio: bigint; umbral: bigint } {
  const texto = JSON.stringify({ ...archivo, organizadora: ORGANIZADORA });
  const leida = leerParaActivar(texto, AHORA, COBRO);
  if (!leida.ok) throw new Error(`la sala no lo activa: ${leida.campo}`);
  const servicio = servicioDeLaCampana({ premios: leida.premios, enMano: leida.enMano === true }, CONFIG.pb, CONFIG.minimo, leida.precioDelEvento ?? 0n);
  return { servicio, umbral: umbralPagado(servicio, CONFIG.costo) };
}

const CASOS: [string, FormularioDeCampana, { servicio: number; premios: number; envios: number }][] = [
  ["premio en mano de 150", formulario({ monto: null, premioEnMano: "Auriculares", aforo: 150 }), { servicio: 7, premios: 0, envios: 0 }],
  ["premio en mano de 300", formulario({ monto: null, premioEnMano: "Auriculares", aforo: 300 }), { servicio: 12, premios: 0, envios: 0 }],
  ["tres premios de 40 con el segundo cobro", formulario({ monto: 40, aforo: 150 }), { servicio: 9.4, premios: 120, envios: 1.5 }],
];

describe("la misma cuenta en el armador, el panel y la sala", () => {
  for (const [nombre, f, esperado] of CASOS) {
    it(nombre, async () => {
      const archivo = archivoDelArmador(f);
      // El armador: el servicio del último paso.
      const enMano = f.premioEnMano !== undefined;
      const comision = enMano ? null : comisionDelArmado(CONFIG)?.({ monto: f.monto ?? 0, ganan: f.ganan }) ?? null;
      const precio = Number(COBRO.precios[f.aforo as 150 | 300]) / 1e7;
      const armador = costoDeLaCampana({
        premios: { monto: f.monto ?? 0, ganan: f.ganan },
        comision,
        envios: esperado.envios,
        evento: precio,
      });
      expect(armador.comision?.toFixed(2)).toBe(esperado.servicio.toFixed(2));
      // El panel: lo que pide cargar y lo que sale al pagar.
      const panel = await delPanel(archivo);
      expect(dolaresEnTexto(panel.sale, "en")).toBe(esperado.servicio.toFixed(2));
      expect(dolaresEnTexto(panel.cargar, "en")).toBe(armador.total.toFixed(2));
      // La sala: el mismo servicio, y lo que exige ver llegar es ese servicio menos el costo del retiro.
      const sala = deLaSala(archivo);
      expect(sala.servicio).toBe(panel.sale);
      expect(sala.umbral).toBe(panel.sale - CONFIG.costo);
    });
  }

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
    expect(archivos.filter((a) => /\/(cobro-evento|evento-config)\.ts$/u.test(a))).toEqual([]);
    // Ni los números de precios y términos, que bajan solo en las páginas que los dicen (`plata-en-la-pagina.ts`).
    expect(archivos.filter((a) => /\/(comision-texto|costo-del-retiro|costo-del-envio|plata-de-la-pagina)\.ts$/u.test(a))).toEqual([]);
  });
});
