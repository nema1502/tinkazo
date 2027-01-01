// @vitest-environment jsdom
/**
 * El total de una empresa, de punta a punta y con el creador de verdad: desde que elige el premio, el pie de esa parada, el mapa, la última, el
 * resumen y el panel donde paga dicen el mismo número, y la sala comprueba ese. Con 1, 3 y 8 premios, en mano y en dólares, en los dos idiomas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));
vi.mock("../idioma", async (original) => ({ ...(await original<typeof import("../idioma")>()), getLang: () => h.lang }));

import { configDeActivar, leerParaActivar, umbralDeLaCampana } from "../../workers/sala/src/activar";
import { conAforo } from "../campana/cobro-evento";
import { CENTAVO } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { comisionDelArmado } from "../campana/crear/costo";
import { type Creador, type DepsDelCreador, montarCreador } from "../campana/crear/panel";
import { leerCampana } from "../campana/modelo";
import { TEXTOS_CAMPANA } from "../campana/textos";
import { TEXTOS_CREAR_CAMPANA } from "../campana/textos-crear";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { comisionDelBuild, eventoDelBuild } from "../stellar/comision-config";
import { network } from "../stellar/config";
import { crearControlDeComision } from "../ui/campana-comision";
import { recorrido } from "./recorrido";

const AHORA = Date.UTC(2027, 1, 18, 15, 0);
const ORGANIZA = cuentaDePrueba(5);
const NUMEROS = { precio: "6.99", personas: "250", premio: "1.99", retiro: "0.50" };
const SITIO = {
  VITE_EVENTO_EMPRESA_PRECIO: NUMEROS.precio, VITE_EVENTO_EMPRESA_PERSONAS: NUMEROS.personas, VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: NUMEROS.retiro, VITE_PREMIO_COSTO: NUMEROS.premio, VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const SALA = configDeActivar({
  ACTIVAR_AL_PAGAR: "1", EVENTO_EMPRESA_PRECIO: NUMEROS.precio, EVENTO_EMPRESA_PERSONAS: NUMEROS.personas, COSTO_RETIRO: NUMEROS.retiro,
  COSTO_PREMIO: NUMEROS.premio, COMISION_CUENTA: cuentaDePrueba(2), PORTERO_URL: "https://pm.example.org",
});
const cobro = comisionDelBuild(SITIO), evento = eventoDelBuild(SITIO);
if (SALA === null || cobro === null || evento === null) throw new Error("los números de la prueba no prenden el cobro");

const q = <E extends HTMLElement = HTMLElement>(s: string): E => {
  const e = document.querySelector<E>(s);
  if (!e) throw new Error(`no está ${s}`);
  return e;
};
const texto = (s: string): string => q(s).textContent ?? "";
const clic = (s: string): void => q(s).click();
const escribir = (s: string, v: string): void => {
  q<HTMLInputElement>(s).value = v;
  q(s).dispatchEvent(new Event("input", { bubbles: true }));
};

let montados: Creador[] = [], activadas: string[] = [];

function entrar(enMano: boolean): void {
  history.replaceState(null, "");
  document.body.innerHTML = '<main><div id="ccp"></div></main>';
  const palabra = (l: "es" | "en", k: string): string => TEXTOS_CREAR_CAMPANA[l][k] ?? TEXTOS_CAMPANA[l][k] ?? k;
  const deps: DepsDelCreador = {
    tx: (k) => palabra(h.lang, k), dic: palabra, idioma: () => h.lang, ahora: () => AHORA, zona: "America/La_Paz", almacen: localStorage, demo: false, sufijo: () => "k3f9",
    achicar: async () => null, leerArchivo: async () => "", validar: async () => ({ ok: true }) as never, descargar: () => undefined, compartir: null, costo: () => null,
    activar: (t) => { activadas.push(t); return true; },
    comision: comisionDelArmado(cobro), evento, envio: Number(NUMEROS.premio), modo: { nueva: enMano ? "personas-en-mano" : "personas-dolares", archivoConDolares: true },
    origen: location.origin, tema: null, cuadro: (f) => f(), esperar: (f) => { f(); return () => undefined; }, escala: () => () => undefined,
  };
  recorrido({ raiz: q("#ccp"), deps, montar: (raiz, d) => { const c = montarCreador(raiz, d); montados.push(c); return c; } });
}

/** Lo que pide el panel con la cuenta en cero, antes de entrar y ya adentro, y cuánto sale al pagar. */
async function delPanel(archivo: Record<string, unknown>): Promise<{ antesDeEntrar: string; alCargar: string; cargar: bigint; sale: bigint }> {
  const leida = leerCampana({ ...archivo, red: network.name });
  if (!leida.ok) throw new Error(`el panel no lee el archivo: ${leida.campo}`);
  const campana = conAforo(leida.campana, archivo);
  let saldo = 0n, cuenta: string | null = null;
  const control = crearControlDeComision(
    {
      comision: () => cobro, evento: () => evento, billetera: async () => "google", mirarRed: async () => ({ tipo: "no-pagada", suma: 0n }), saldo: async () => saldo, portero: async () => "atiende",
      pagar: async () => ({ tipo: "listo", hash: null }), confirmar: async () => null, puedeVolverALista: async () => true, cargar: () => undefined, candado: (_n, f) => f(),
    },
    {
      campana: () => campana, pide: () => null, cuenta: () => cuenta, enPrevia: () => true, crearSala: async () => null, alCambiar: () => undefined, aviso: () => undefined,
      tx: (k) => TEXTOS_SALA_CAMPANA[h.lang][k] ?? k, idioma: () => h.lang, ahora: () => AHORA, esperar: () => () => undefined, almacen: null, puedeEntrar: () => true, conBorrador: () => true, porActivar: () => true,
    },
  );
  await control.mirar();
  const antesDeEntrar = control.descripcion().linea ?? "";
  cuenta = ORGANIZA;
  await control.mirar();
  const falta = control.estado(), alCargar = control.descripcion().titulo ?? "";
  if (falta.tipo !== "falta-cargar") throw new Error(`el panel no pide cargar: ${falta.tipo}`);
  saldo = falta.cargar;
  await control.mirar();
  const lista = control.estado();
  if (lista.tipo !== "lista") throw new Error(`el panel no ofrece pagar: ${lista.tipo}`);
  return { antesDeEntrar, alCargar, cargar: falta.cargar, sale: lista.sale };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  activadas = [];
});
afterEach(() => {
  for (const c of montados.splice(0)) c.desmontar();
  montados = [];
  document.body.innerHTML = "";
});

const CASOS: [premios: number, enMano: boolean, total: number][] = [[1, true, 699], [3, true, 699], [8, true, 699], [1, false, 2898], [3, false, 7296], [8, false, 18291]];
const DONDE = (["es", "en"] as const).flatMap((lang) => CASOS.map((c) => [lang, ...c] as const));

describe("el mismo total en todas las pantallas", () => {
  it.each(DONDE)("%s, %i premios, en mano %s", async (lang, premios, enMano, centavos) => {
    h.lang = lang;
    const total = (centavos / 100).toFixed(2).replace(".", lang === "es" ? "," : ".");
    const solo = lang === "es" ? "6,99" : "6.99";
    entrar(enMano);
    // Antes de elegir el premio: lo que cuesta organizarlo.
    expect(texto("#mapa-cuesta")).toContain(solo);
    clic("#mapa-tecla");
    escribir("#ccp-nombre", "Café Ana");
    clic("#ccp-seguir");
    if (enMano) escribir("#ccp-premio-mano", "Una canasta");
    else clic("#ccp-monto-20");
    for (let i = 1; i < premios; i++) clic("#ccp-ganan-mas");
    const vistos: Record<string, string> = { premio: texto(".ccp-lineas") };
    clic("#ccp-seguir");
    // Cuándo y dónde no lo repite: en un celular chico el pie taparía la hora del sorteo.
    expect(texto(".ccp-lineas")).not.toMatch(/\d/);
    clic("#tira-volver");
    await vi.waitFor(() => expect(q("#mapa").hidden).toBe(false));
    vistos.mapaAMedias = texto("#mapa-cuesta");
    clic("#mapa-tecla");
    clic("#ccp-manana");
    escribir("#ccp-lugar", "Feria del barrio");
    clic("#ccp-seguir");
    vistos.codigo = texto(".ccp-lineas");
    vistos.resumen = texto(".ccp-cuerpo");
    clic("#ccp-activar");
    await vi.waitFor(() => expect(activadas).toHaveLength(1));
    const archivo = JSON.parse(activadas[0] ?? "{}") as Record<string, unknown>;
    const panel = await delPanel(archivo);
    Object.assign(vistos, { antesDeEntrar: panel.antesDeEntrar, alCargar: panel.alCargar });
    for (const [donde, dice] of Object.entries(vistos)) expect(dice, donde).toContain(total);
    // Y en ninguna se lee otro total: con premio en mano no hay nada más que poner.
    if (enMano) for (const [donde, dice] of Object.entries(vistos)) expect(dice.match(/\d+[.,]\d\d\b/g)?.filter((x) => x !== total) ?? [], donde).toEqual([]);

    const leida = leerParaActivar(JSON.stringify({ ...archivo, organizadora: ORGANIZA }), AHORA, SALA);
    if (!leida.ok) throw new Error(`la sala no la activa: ${leida.campo}`);
    const fondos = leida.enMano ? 0n : leida.premios.reduce((a, p) => a + p + SALA.envio, 0n);
    // Lo que la sala ve llegar, más el costo del retiro que sale en el mismo pago, más lo que exige que quede en la cuenta.
    expect(umbralDeLaCampana(SALA) + cobro.costo + fondos).toBe(BigInt(centavos) * CENTAVO);
    expect(panel.cargar).toBe(BigInt(centavos) * CENTAVO);
    expect(panel.sale).toBe(cobro.precio);
  });
});
