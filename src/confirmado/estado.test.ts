// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ENLACE, ESPERANDO, LISTA, LUGARES, NADA, TEXTO } from "./ayuda-de-pruebas";
import { esFinal, leer, tarjetaDe, type Tarjeta, type Visto } from "./estado";
import { pantallaDe, type Pantalla } from "./pantalla";

const visto = (cuerpo: unknown): Visto => {
  const r = leer(200, cuerpo);
  if (r.tipo !== "visto") throw new Error(`no se leyó: ${r.tipo}`);
  return r.visto;
};
const no = (motivo: string): unknown => ({ estado: "no", motivo, lugares: LUGARES });
const VENCIDA = { ...ESPERANDO, enlace: null }, FRENADO = { frenado: { que: "dia", reintentarEn: 1, texto: TEXTO } };
const CELULAR = { volvio: false, fiesta: false, compu: false };

describe("cada respuesta del servicio lleva a su pantalla", () => {
  const casos: [unknown, Partial<typeof CELULAR>, Pantalla][] = [
    [NADA, {}, "que"],
    [{ ...NADA, lugares: { hay: false, abreEl: "2027-01-01" } }, {}, "lleno"],
    [ESPERANDO, {}, "mitad"],
    [ESPERANDO, { compu: true }, "compuespera"],
    [ESPERANDO, { volvio: true }, "espera"],
    [ESPERANDO, { volvio: true, compu: true }, "espera"],
    [{ estado: "volver", vence: 1, lugares: LUGARES }, {}, "volver"],
    [LISTA, {}, "momento"],
    [LISTA, { fiesta: true }, "mostrar"],
    [no("no-se-leyo"), {}, "noseleyo"],
    [no("movida"), {}, "movida"],
    [no("otro-documento"), {}, "otrodoc"],
    [no("cara"), {}, "cara"],
    [no("otro-nombre"), {}, "otronombre"],
    [no("vencido"), {}, "vencido"],
    [no("menor"), {}, "menor"],
    [no("abandono"), {}, "mitad"],
    // Hizo todo bien: nunca se le habla de la luz ni de la selfie.
    [no("no-volviste"), {}, "nofue"],
    [no("otra-conexion"), {}, "nofue"],
    [no("sin-comparar"), {}, "nofue"],
    // Uno que todavía no se conoce no rompe nada, y no se dice que fue la foto.
    [no("algo-nuevo"), {}, "nofue"],
    // Ya eligió cómo se ve su nombre, quizá en otro aparato: la fiesta no se lo cambia.
    [{ ...LISTA, mostrar: "nada" }, {}, "mostrar"],
    [{ ...LISTA, mostrar: "corto" }, { volvio: true }, "mostrar"],
    // El enlace venció: se puede empezar otra, y ya no se la espera en el celular.
    [VENCIDA, {}, "mitad"],
    [VENCIDA, { compu: true }, "mitad"],
    [VENCIDA, { volvio: true }, "espera"],
    // Hoy no puede abrir otra: se dice antes de pedirle nada.
    [{ ...NADA, ...FRENADO }, {}, "hoy"],
    [{ ...VENCIDA, ...FRENADO }, {}, "hoy"],
    [{ ...LISTA, nombre: null, corto: null, ...FRENADO }, { fiesta: true }, "hoy"],
    // Borró su nombre: puede empezar otra vez, y lo nuevo tiene sus pantallas.
    [{ ...LISTA, nombre: null, corto: null }, { fiesta: true }, "que"],
    [{ ...LISTA, nombre: null, corto: null, otra: no("cara") }, { fiesta: true }, "cara"],
    [{ ...LISTA, nombre: null, corto: null, otra: ESPERANDO }, { volvio: true }, "espera"],
  ];
  it.each(casos)("%o con %o", (cuerpo, aparato, pantalla) => expect(pantallaDe(visto(cuerpo), { ...CELULAR, ...aparato })).toBe(pantalla));

  it("lo que falta, el aviso de antes y el freno llegan con las palabras del servicio", () => {
    expect(visto({ estado: "volver", vence: 1, falta: "comparar", texto: TEXTO, lugares: LUGARES })).toMatchObject({ estado: "volver", falta: "comparar", texto: TEXTO });
    // Sin decir qué falta, o con algo nuevo, se pide lo que casi siempre alcanza.
    expect(visto({ estado: "volver", falta: "otra-cosa" })).toMatchObject({ falta: "conexion", texto: null });
    expect(visto({ ...no("sin-comparar") as object, texto: TEXTO })).toMatchObject({ motivo: "sin-comparar", texto: TEXTO });
    expect(visto({ ...NADA, antes: TEXTO, ...FRENADO })).toMatchObject({ antes: TEXTO, frenado: { que: "dia", texto: TEXTO } });
    expect(visto(NADA)).toMatchObject({ antes: null, frenado: null });
    expect(leer(429, { motivo: "freno", que: "dia", texto: TEXTO })).toMatchObject({ tipo: "freno", que: "dia" });
  });

  it("lo que no es un estado también se entiende", () => {
    const t = (n: number, c: unknown): unknown => leer(n, c);
    expect(t(400, { motivo: "nombre", campo: "apellido", que: "largo" })).toEqual({ tipo: "nombre", campo: "apellido", que: "largo" });
    expect(t(409, { motivo: "otra-cuenta" })).toEqual({ tipo: "otra-cuenta" });
    expect(t(409, { motivo: "ya-esta" })).toEqual({ tipo: "ya-esta" });
    expect(t(429, { motivo: "freno", que: "mes", texto: { es: "a", en: "b" }, abierta: { enlace: ENLACE, vence: 1 } })).toEqual({ tipo: "freno", que: "mes", texto: { es: "a", en: "b" }, enlace: ENLACE });
    expect(t(503, { motivo: "pausado", texto: { es: "a", en: "b" } })).toEqual({ tipo: "freno", que: "pausado", texto: { es: "a", en: "b" }, enlace: null });
    expect(t(503, { motivo: "sin-lugares", abre: 1, abreEl: "2027-02-01" })).toEqual({ tipo: "lleno", abreEl: "2027-02-01", enlace: null });
    expect(t(401, { motivo: "sesion" })).toEqual({ tipo: "sesion" });
    expect(t(404, null)).toEqual({ tipo: "apagado" });
    // Desde esta dirección no atiende a nadie: no hay nada que ofrecer ni que probar de nuevo.
    expect(t(403, { motivo: "origen" })).toEqual({ tipo: "apagado" });
    expect(t(403, { motivo: "otra-app" })).toEqual({ tipo: "fallo" });
    expect(t(502, { motivo: "sin-respuesta", puedeDeNuevo: true })).toEqual({ tipo: "fallo", puedeDeNuevo: true });
    expect(t(200, { anulada: false })).toEqual({ tipo: "anulada" });
    for (const [n, c] of [[500, {}], [502, { motivo: "sin-respuesta" }], [429, { motivo: "cupo-ip" }], [200, null], [200, { estado: "raro" }], [200, { ...LISTA, dia: "ayer" }], [400, { motivo: "forma", campo: "texto" }]] as const) expect(t(n, c)).toEqual({ tipo: "fallo" });
  });

  it("solo se va a la página de Didit: un enlace a otro lado no es un enlace", () => {
    for (const enlace of ["https://example.org/session/1", "http://verify.didit.me/x", "https://verify.didit.me.example.org/x", "javascript:alert(1)", null]) expect(visto({ ...ESPERANDO, enlace })).toMatchObject({ estado: "esperando", enlace: null });
  });
});

describe("cada estado tiene su tarjeta en Tu cuenta", () => {
  const nadie = { volvio: false, ahoraNo: false, frenado: false };
  const casos: [unknown, Partial<typeof nadie>, Tarjeta][] = [
    [NADA, {}, "sinhacer"],
    [NADA, { ahoraNo: true }, "chico"],
    [NADA, { frenado: true }, "chico"],
    [{ ...NADA, lugares: { hay: false, abreEl: null } }, {}, "chico"],
    [ESPERANDO, {}, "mitad"],
    [ESPERANDO, { ahoraNo: true }, "chico"],
    [ESPERANDO, { volvio: true }, "espera"],
    [no("abandono"), {}, "mitad"],
    [VENCIDA, {}, "mitad"],
    // Con el enlace bueno se sigue aunque haya un tope. Sin él, seguir es abrir otra, y hoy no se puede.
    [ESPERANDO, { frenado: true }, "mitad"],
    [{ ...VENCIDA, ...FRENADO }, {}, "chico"],
    [{ ...no("abandono") as object, ...FRENADO }, {}, "chico"],
    [{ ...NADA, ...FRENADO }, {}, "chico"],
    [no("cara"), {}, "sinhacer"],
    // Ahí invitar en grande sería prometer algo que hoy no sale.
    [no("menor"), {}, "chico"],
    // Con otro documento se puede probar ya.
    [no("vencido"), {}, "sinhacer"],
    [{ estado: "volver", lugares: LUGARES }, { ahoraNo: true }, "volver"],
    // Lo que ya tiene no se le saca, aunque haya dicho Ahora no.
    [LISTA, { ahoraNo: true }, "lista"],
    [{ ...LISTA, nombre: null }, { ahoraNo: true }, "sinnombre"],
  ];
  it.each(casos)("%o con %o", (cuerpo, marcas, tarjeta) => expect(tarjetaDe(visto(cuerpo), { ...nadie, ...marcas })).toBe(tarjeta));
});

it("se deja de preguntar cuando hay un resultado, y no antes", () => {
  expect([NADA, LISTA, no("cara")].map((x) => esFinal(visto(x)))).toEqual([true, true, true]);
  expect([ESPERANDO, { estado: "volver", lugares: LUGARES }, { ...LISTA, nombre: null, otra: ESPERANDO }].map((x) => esFinal(visto(x)))).toEqual([false, false, false]);
});
