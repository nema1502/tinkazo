import { describe, expect, it } from "vitest";
import { leerTextoDeCampana } from "../../../workers/sala/src/campana";
import { validarCampanaParaElFirmador } from "../../sala/validar-campana";
import { network } from "../../stellar/config";
import { leerCampana } from "../modelo";
import type { Bilingue } from "../modelo";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { armarCampana, faltasDelPaso, formularioDesdeTexto, pasoDelFallo } from "./armar";
import { basesAutomaticas, basesFinales, type DatosDeLasBases } from "./bases";
import { formularioInicial, leerGuardado, reducir, type FormularioDeCampana } from "./estado";
import { instanteDe } from "./horas";

/**
 * El tamaño en el archivo de la campaña: va como `aforo` solo en una campaña de personas, lo aceptan los dos lectores, vuelve al
 * formulario al abrirlo y, sin él, el archivo es el de hoy byte por byte.
 */
const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const LA_PAZ = "America/La_Paz";
const dic = (idioma: "es" | "en", clave: string): string => TEXTOS_CREAR_CAMPANA[idioma][clave] ?? "";

function datosDeBases(f: FormularioDeCampana): DatosDeLasBases {
  return {
    marca: f.nombre.trim() || "Tu marca",
    ganan: f.ganan,
    monto: f.monto ?? 40,
    sorteoMs: instanteDe(f.fecha, f.sorteo, f.zona) ?? AHORA,
    zona: f.zona,
    conRedes: f.pasos.length > 0,
    costo: { es: null, en: null },
    ...(f.premioEnMano !== undefined ? { premioEnMano: f.premioEnMano.trim() || "Tu premio" } : {}),
    ...(f.aforo !== undefined ? { aforo: f.aforo } : {}),
  };
}
const automaticas = (f: FormularioDeCampana): Bilingue => basesAutomaticas(datosDeBases(f), dic);

function lleno(cambios: Partial<FormularioDeCampana> = {}): FormularioDeCampana {
  return {
    ...formularioInicial(LA_PAZ, "k3f9"),
    nombre: "Alcancía Andina",
    color: "verde",
    monto: null,
    premioEnMano: "Auriculares",
    ganan: 3,
    fecha: "2026-11-21",
    lugar: "Hackathon",
    ...cambios,
  };
}
const deCuentas = (cambios: Partial<FormularioDeCampana> = {}): FormularioDeCampana => {
  const { premioEnMano: _sin, ...resto } = lleno({ monto: 40, ...cambios });
  return resto;
};

const armar = (f: FormularioDeCampana, identidad?: "persona"): Record<string, unknown> =>
  armarCampana(f, { bases: basesFinales(f.bases, automaticas(f)).bases, ...(identidad ? { identidad } : {}) });
const abrir = (texto: string): ReturnType<typeof formularioDesdeTexto> =>
  formularioDesdeTexto(texto, { zonaDelNavegador: "UTC", red: network.name, sufijo: "zzzz", automaticas });

describe("el archivo", () => {
  it("lleva el aforo en una campaña de personas, al final", () => {
    const enMano = armar(lleno({ aforo: 150 }), "persona");
    expect(enMano.aforo).toBe(150);
    expect(Object.keys(enMano).at(-1)).toBe("aforo");
    const conDolares = armar(deCuentas({ aforo: 300 }), "persona");
    expect(conDolares).toMatchObject({ identidad: "persona", aforo: 300 });
  });

  it("sin aforo es el de hoy byte por byte, y con él solo suma la clave", () => {
    for (const [f, identidad] of [[lleno(), "persona"], [deCuentas(), "persona"]] as const) {
      const hoy = JSON.stringify(armar(f, identidad));
      expect(armar({ ...f, aforo: 150 }, identidad).aforo).toBe(150);
      // Las bases cambian con el tamaño: con las mismas bases, el resto del archivo es el mismo.
      const conLasMismasBases = armarCampana({ ...f, aforo: 150 }, { bases: basesFinales(f.bases, automaticas(f)).bases, identidad });
      const { aforo: _otra, ...resto } = conLasMismasBases;
      expect(JSON.stringify(resto)).toBe(hoy);
    }
  });

  it("una campaña de cuentas nunca lo lleva", () => {
    const f = deCuentas();
    expect(JSON.stringify(armarCampana({ ...f, aforo: 150 }, { bases: basesFinales(f.bases, automaticas(f)).bases }))).toBe(JSON.stringify(armar(f)));
  });

  it("lo aceptan el validador, la sala y el sitio", () => {
    for (const archivo of [armar(lleno({ aforo: 150 }), "persona"), armar(deCuentas({ aforo: 300 }), "persona")]) {
      const texto = JSON.stringify(archivo);
      expect(validarCampanaParaElFirmador(texto, AHORA)).toMatchObject({ ok: true });
      expect(leerTextoDeCampana(texto, AHORA)).toMatchObject({ ok: true, identidad: "persona", aforo: archivo.aforo });
      expect(leerCampana({ ...archivo, red: network.name }).ok).toBe(true);
    }
  });

  it("abrirlo, firmado o no, lo devuelve al formulario", () => {
    const archivo = armar(lleno({ aforo: 300 }), "persona");
    for (const texto of [JSON.stringify(archivo), JSON.stringify({ texto: JSON.stringify(archivo), firma: "F" })]) {
      const abierto = abrir(texto);
      expect(abierto.ok).toBe(true);
      if (abierto.ok) expect(abierto.formulario.aforo).toBe(300);
    }
    const sin = abrir(JSON.stringify(armar(lleno(), "persona")));
    expect(sin.ok && "aforo" in sin.formulario).toBe(false);
  });

  it("un aforo que no vale, o en una campaña de cuentas, no vuelve al formulario", () => {
    const deCuentasConAforo = { ...armar(deCuentas()), aforo: 150 };
    const abierto = abrir(JSON.stringify(deCuentasConAforo));
    expect(abierto.ok).toBe(true);
    expect(abierto.ok ? abierto.formulario.aforo : "no abrió").toBeUndefined();
    const raro = abrir(JSON.stringify({ ...armar(lleno(), "persona"), aforo: 999 }));
    expect(raro.ok).toBe(true);
    expect(raro.ok ? raro.formulario.aforo : "no abrió").toBeUndefined();
  });
});

describe("lo que falta", () => {
  it("con el tamaño pedido falta elegir uno con precio en el paso 3", () => {
    for (const aforo of [undefined, 200, 2]) {
      const f = lleno(aforo === undefined ? {} : { aforo });
      expect(faltasDelPaso(f, 3, AHORA, automaticas(f), true), String(aforo)).toEqual([{ paso: 3, clave: "ccFaltaTamano", donde: "ccp-aforo" }]);
    }
    for (const aforo of [150, 300]) {
      const f = lleno({ aforo });
      expect(faltasDelPaso(f, 3, AHORA, automaticas(f), true)).toEqual([]);
    }
  });

  it("sin el pedido, las faltas de siempre", () => {
    const f = lleno();
    expect(faltasDelPaso(f, 3, AHORA, automaticas(f))).toEqual([]);
    expect(faltasDelPaso(f, 3, AHORA, automaticas(f), false)).toEqual([]);
  });

  it("si un lector rechaza el aforo, lleva al paso 3", () => {
    expect(pasoDelFallo("aforo", false)).toBe(3);
  });
});

describe("el estado", () => {
  it("la acción del tamaño lo guarda", () => {
    expect(reducir(lleno(), { t: "aforo", valor: 150 }).aforo).toBe(150);
    expect(reducir(lleno({ aforo: 150 }), { t: "aforo", valor: 300 }).aforo).toBe(300);
  });

  it("lo guardado en el navegador lo trae si vale, y sin él no suma la clave", () => {
    const guardado = JSON.parse(JSON.stringify(lleno({ aforo: 150 }))) as Record<string, unknown>;
    expect(leerGuardado(JSON.stringify(guardado))?.aforo).toBe(150);
    for (const malo of [1, 301, "150", null, 150.5]) {
      const leido = leerGuardado(JSON.stringify({ ...guardado, aforo: malo }));
      expect(leido, JSON.stringify(malo)).not.toBeNull();
      expect(leido && "aforo" in leido, JSON.stringify(malo)).toBe(false);
    }
    const sin = leerGuardado(JSON.stringify(lleno()));
    expect(sin && "aforo" in sin).toBe(false);
  });
});
