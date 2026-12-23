// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El QR del espectador en la espera en grande (`armarQrDeEspectador`, en `espectador-enlace.ts`): lleva solo el enlace
 * corto, nunca el largo con los nombres. Mientras el servicio contesta dice que se está preparando; si no sale, no hay
 * QR y se puede probar de nuevo; y si se pidió otro mientras tanto (cambió el juego), el anterior no se dibuja.
 *
 * Con el QR ya visto, un cambio de juego se publica en el mismo enlace si el servicio deja reescribirlo (el QR no
 * cambia), o en uno nuevo, y entonces se dice que quienes ya escanearon lo ven con el juego anterior.
 */

type Corto = { corto: string; id: string; borrar: string; clave: string; cambia: boolean; version: string | null; largo: number; n: number };
const h = vi.hoisted(() => ({
  acortar: vi.fn((..._a: unknown[]): Promise<Corto | null> => Promise.resolve(null)),
  actualizar: vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({ ok: false, motivo: "red" })),
  pintar: vi.fn((..._a: unknown[]): Promise<boolean> => Promise.resolve(true)),
}));

vi.mock("../enlace-corto", async (orig) => ({
  ...(await orig<typeof import("../enlace-corto")>()),
  acortarEspectador: (...a: unknown[]) => h.acortar(...a),
  actualizarCorto: (...a: unknown[]) => h.actualizar(...a),
}));
vi.mock("./qr", () => ({ pintarQr: (...a: unknown[]) => h.pintar(...a) }));

import { sha256 } from "@noble/hashes/sha2.js";
import { rutaDe } from "../enlace-corto";
import { armarQrDeEspectador, datosDeLaEspera, datosDelEnlace, enlaceEspectador, figuraDelQrHtml, refDelEnlace, versionDelEnlace, type DatosEspectador } from "./espectador-enlace";
import { anotarQrMostrado, cambioConQr, delSello, olvidarEspectadores, publicado } from "./espectadores-de-la-sala";
import { t } from "../i18n";

const NOMBRES = ["Ana", "Beto", "Cami", "Dani"];
/** El contrato oficial de Prueba (`stellar/deployments.json`). */
const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const datos = (g = "race"): DatosEspectador => ({ r: 10, g: g as DatosEspectador["g"], p: "normal", w: 1, n: [...NOMBRES], net: "testnet", k: CONTRATO_PRUEBA, i: "42" });
const SELLO = { raffleId: 42n };
const corto = (id: string, cambia = false): Corto => ({ corto: `${location.origin}/c/${id}#${"k".repeat(22)}`, id, borrar: `permiso-${id}`, clave: "k".repeat(22), cambia, version: cambia ? '"1"' : null, largo: 512, n: 1 });

/** Una promesa que la prueba resuelve cuando quiere. */
function aMano<T>(): { p: Promise<T>; dar: (v: T) => void } {
  let dar: (v: T) => void = () => undefined;
  const p = new Promise<T>((r) => (dar = r));
  return { p, dar };
}

let capa: HTMLElement;
const figura = (): HTMLElement => capa.querySelector(".espera-qr") as HTMLElement;
const img = (): HTMLImageElement => figura().querySelector("img") as HTMLImageElement;
const anterior = (): HTMLElement => figura().querySelector(".espera-qr-anterior") as HTMLElement;

function capaNueva(): void {
  document.body.innerHTML = "";
  capa = document.createElement("div");
  capa.innerHTML = figuraDelQrHtml();
  document.body.appendChild(capa);
}

beforeEach(() => {
  h.acortar.mockReset();
  h.actualizar.mockReset();
  h.actualizar.mockResolvedValue({ ok: false, motivo: "red" });
  h.pintar.mockReset();
  h.pintar.mockResolvedValue(true);
  olvidarEspectadores();
  capaNueva();
});

describe("el QR del espectador", () => {
  it("dibuja solo el enlace corto: el largo, con los nombres legibles, nunca", async () => {
    h.acortar.mockResolvedValue(corto("AbCd1234"));
    const dibujado = await armarQrDeEspectador(capa, datos(), SELLO);
    expect(dibujado).toBe(corto("AbCd1234").corto);
    expect(h.pintar).toHaveBeenCalledTimes(1);
    expect(h.pintar.mock.calls[0]?.[1]).toBe(dibujado);
    expect(figura().dataset.estado).toBe("listo");
    expect(img().hidden).toBe(false);
    expect(figura().querySelector("figcaption")?.hidden).toBe(false);
    // La sala lo anota: hay celulares que pueden estar mirando, con este juego.
    expect(delSello(SELLO)?.enlaces.map((e) => e.id)).toEqual(["AbCd1234"]);
    expect(publicado(SELLO)).toEqual({ juego: "race", ritmo: "normal" });
    expect(anterior().hidden).toBe(true);
  });

  it("mientras el servicio contesta dice que se está preparando, sin QR", async () => {
    const c = aMano<Corto | null>();
    h.acortar.mockReturnValue(c.p);
    const armado = armarQrDeEspectador(capa, datos(), SELLO);
    expect(figura().dataset.estado).toBe("preparando");
    expect(img().hidden).toBe(true);
    expect(figura().textContent).toContain(t("espQrPreparando"));
    c.dar(corto("AbCd1234"));
    await armado;
    expect(figura().dataset.estado).toBe("listo");
  });

  it("si el corto no sale no hay QR: lo dice, y Probar de nuevo lo vuelve a pedir", async () => {
    h.acortar.mockResolvedValueOnce(null);
    expect(await armarQrDeEspectador(capa, datos(), SELLO)).toBeNull();
    expect(h.pintar).not.toHaveBeenCalled();
    expect(figura().dataset.estado).toBe("fallo");
    expect(img().hidden).toBe(true);
    expect(figura().textContent).toContain(t("espQrFallo"));
    const otra = figura().querySelector<HTMLButtonElement>(".espera-qr-otra");
    expect(otra?.hidden).toBe(false);
    h.acortar.mockResolvedValueOnce(corto("Zz998877"));
    otra?.click();
    await vi.waitFor(() => expect(figura().dataset.estado).toBe("listo"));
    expect(h.acortar).toHaveBeenCalledTimes(2);
    expect(h.pintar.mock.calls.every((c) => String(c[1]).includes("/c/"))).toBe(true);
  });

  it("si cambia el juego mientras llega el corto, queda dibujado el del juego nuevo", async () => {
    const viejo = aMano<Corto | null>();
    const nuevo = aMano<Corto | null>();
    h.acortar.mockReturnValueOnce(viejo.p).mockReturnValueOnce(nuevo.p);
    const a = armarQrDeEspectador(capa, datos("race"), SELLO);
    const b = armarQrDeEspectador(capa, datos("sapo"), SELLO);
    // El nuevo llega primero, el viejo después: el viejo ya no se dibuja ni se anota.
    nuevo.dar(corto("Nuevo123"));
    expect(await b).toContain("Nuevo123");
    viejo.dar(corto("Viejo123"));
    expect(await a).toBeNull();
    expect(figura().dataset.enlace).toContain("Nuevo123");
    expect(h.pintar).toHaveBeenCalledTimes(1);
    expect(delSello(SELLO)?.enlaces.map((e) => e.id)).toEqual(["Nuevo123"]);
  });

  it("la espera no reescribe el QR de quien llega tarde ni lo muestra: perdería los lugares que ya dice (issue #632)", async () => {
    anotarQrMostrado(SELLO, "race", "normal", { id: "Tarde123", clave: "k".repeat(22), permiso: "p", cambia: true, version: '"1"', largo: 512, n: 1, desde: 1, f: 1, v: 2 });
    h.acortar.mockResolvedValue(corto("AbCd1234", true));
    h.actualizar.mockResolvedValue({ ok: true, version: '"2"', n: 2, largo: 512 });
    await armarQrDeEspectador(capa, datos("race"), SELLO);
    expect(anterior().hidden).toBe(true);
    await armarQrDeEspectador(capa, datos("sapo"), SELLO);
    expect(h.actualizar.mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual(["AbCd1234"]);
    expect(anterior().hidden).toBe(true);
  });

  it("si la espera se cerró mientras tanto, no dibuja nada", async () => {
    const c = aMano<Corto | null>();
    h.acortar.mockReturnValue(c.p);
    const armado = armarQrDeEspectador(capa, datos(), SELLO);
    capa.remove();
    c.dar(corto("AbCd1234"));
    expect(await armado).toBeNull();
    expect(h.pintar).not.toHaveBeenCalled();
  });

  it("volver a abrir la espera con lo mismo muestra el mismo QR, sin pedir otro enlace", async () => {
    h.acortar.mockResolvedValue(corto("AbCd1234"));
    await armarQrDeEspectador(capa, datos(), SELLO);
    capaNueva();
    expect(await armarQrDeEspectador(capa, datos(), SELLO)).toBe(corto("AbCd1234").corto);
    expect(h.acortar).toHaveBeenCalledTimes(1);
  });
});

describe("cambiar el juego con el QR a la vista", () => {
  it("si el servicio deja reescribir el enlace, lo reescribe con el juego nuevo y el QR queda igual", async () => {
    h.acortar.mockResolvedValue(corto("AbCd1234", true));
    await armarQrDeEspectador(capa, datos("race"), SELLO);
    h.actualizar.mockResolvedValue({ ok: true, version: '"2"', n: 2, largo: 512 });
    expect(await armarQrDeEspectador(capa, datos("sapo"), SELLO)).toBe(corto("AbCd1234").corto);
    // Se reescribió con el permiso que la sala guardó, y no se pidió otro enlace ni se dibujó otro QR.
    expect(h.actualizar).toHaveBeenCalledTimes(1);
    expect(h.actualizar.mock.calls[0]?.[0]).toMatchObject({ id: "AbCd1234", borrar: "permiso-AbCd1234", version: '"1"', n: 1 });
    expect(datosDelEnlace(new URL(String(h.actualizar.mock.calls[0]?.[1])).hash)?.g).toBe("sapo");
    expect(h.acortar).toHaveBeenCalledTimes(1);
    expect(h.pintar).toHaveBeenCalledTimes(1);
    expect(anterior().hidden).toBe(true);
    expect(delSello(SELLO)?.enlaces[0]).toMatchObject({ version: '"2"', n: 2 });
    expect(publicado(SELLO)).toEqual({ juego: "sapo", ritmo: "normal" });
  });

  it("con el servicio de hoy arma un QR nuevo para quienes escaneen después, y lo dice", async () => {
    h.acortar.mockResolvedValueOnce(corto("AbCd1234", false)).mockResolvedValueOnce(corto("Nuevo123", false));
    await armarQrDeEspectador(capa, datos("race"), SELLO);
    expect(await armarQrDeEspectador(capa, datos("sapo"), SELLO)).toBe(corto("Nuevo123").corto);
    expect(h.actualizar).not.toHaveBeenCalled();
    expect(h.pintar).toHaveBeenCalledTimes(2);
    expect(anterior().hidden).toBe(false);
    expect(anterior().textContent).toBe(t("espQrJuegoAnterior"));
    expect(delSello(SELLO)?.enlaces.map((e) => e.id)).toEqual(["AbCd1234", "Nuevo123"]);
  });

  it("si reescribir no sale, también arma uno nuevo y lo dice", async () => {
    h.acortar.mockResolvedValueOnce(corto("AbCd1234", true)).mockResolvedValueOnce(corto("Nuevo123", true));
    await armarQrDeEspectador(capa, datos("race"), SELLO);
    h.actualizar.mockResolvedValue({ ok: false, motivo: "red" });
    expect(await armarQrDeEspectador(capa, datos("sapo"), SELLO)).toBe(corto("Nuevo123").corto);
    expect(anterior().hidden).toBe(false);
    // Lo que cambió no se borra aunque vuelva: anotarlo es cosa del selector (`espectadores-de-la-sala.ts`).
    expect(cambioConQr(SELLO)).toBe(false);
  });
});

describe("un enlace que nació en la versión 1 sigue en la 1 en la espera (issue #641)", () => {
  const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";
  /** Tres premios distintos de a uno, con lugares por mostrar: la página de hoy los arma en la versión 2. */
  const deTres = (g = "race"): DatosEspectador => ({ ...datos(g), w: 3, z: TRES, l: 1 });
  /** La huella que anotaba la página de antes: la de la ruta del enlace en la versión 1. */
  const huellaV1 = (d: DatosEspectador): string =>
    Array.from(sha256(new TextEncoder().encode(rutaDe(enlaceEspectador(d, location.origin, 1)) ?? "")).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  /** Un enlace que anotó la página de antes: sin la versión, que entonces era siempre la 1. */
  const deAntes = (id: string, huella: string) => ({ id, clave: "k".repeat(22), permiso: `permiso-${id}`, cambia: true, version: '"1"', largo: 512, n: 1, huella });
  const versionEscrita = (id: string): number | null => {
    const llamada = h.actualizar.mock.calls.find((c) => (c[0] as { id: string }).id === id);
    return llamada ? versionDelEnlace(new URL(String(llamada[1])).hash) : null;
  };

  it("al cambiar el juego con el QR de hoy a la vista, el de antes se reescribe en la 1 y el de hoy en la 2", async () => {
    // La sala mostró un QR con la página de antes y se recargó con la de hoy: ese enlace tiene otros datos y sale uno nuevo.
    anotarQrMostrado(SELLO, "race", "normal", deAntes("Viejo123", "0".repeat(24)));
    h.acortar.mockResolvedValue(corto("Hoy12345", true));
    expect(await armarQrDeEspectador(capa, deTres("race"), SELLO)).toBe(corto("Hoy12345").corto);
    expect(versionDelEnlace(new URL(String(h.acortar.mock.calls[0]?.[0])).hash)).toBe(2);
    h.actualizar.mockResolvedValue({ ok: true, version: '"2"', n: 2, largo: 512 });
    expect(await armarQrDeEspectador(capa, deTres("sapo"), SELLO)).toBe(corto("Hoy12345").corto);
    expect(h.actualizar).toHaveBeenCalledTimes(2);
    expect(versionEscrita("Viejo123")).toBe(1);
    expect(versionEscrita("Hoy12345")).toBe(2);
    // Los dos con el juego nuevo, y el de antes queda anotado en la 1 para las próximas escrituras.
    for (const c of h.actualizar.mock.calls) expect(datosDelEnlace(new URL(String(c[1])).hash)?.g).toBe("sapo");
    expect(delSello(SELLO)?.enlaces.find((e) => e.id === "Viejo123")?.v).toBe(1);
    expect(anterior().hidden).toBe(true);
  });

  it("un QR de la página de antes con lo mismo se reconoce al recargar: el mismo QR, sin aviso, y un cambio de juego lo deja en la 1", async () => {
    anotarQrMostrado(SELLO, "race", "normal", deAntes("Viejo123", huellaV1(deTres("race"))));
    expect(await armarQrDeEspectador(capa, deTres("race"), SELLO)).toBe(corto("Viejo123").corto);
    expect(h.acortar).not.toHaveBeenCalled();
    expect(anterior().hidden).toBe(true);
    h.actualizar.mockResolvedValue({ ok: true, version: '"2"', n: 2, largo: 512 });
    expect(await armarQrDeEspectador(capa, deTres("sapo"), SELLO)).toBe(corto("Viejo123").corto);
    expect(versionEscrita("Viejo123")).toBe(1);
    expect(h.acortar).not.toHaveBeenCalled();
  });
});

describe("el tamaño del enlace", () => {
  it("con 200 nombres el enlace largo pasa de lo que entra en un QR legible, y por eso va el corto", () => {
    const n = Array.from({ length: 200 }, (_, i) => `Participante número ${i + 1}`);
    const largo = enlaceEspectador({ r: 10, g: "race", p: "normal", w: 3, n, net: "testnet", k: CONTRATO_PRUEBA, i: "42" }, "https://tinkazo.app");
    expect(largo.length).toBeGreaterThan(2_000);
    // Lo que el servicio guarda, cifrado: muy por debajo de su tope de 256 KB.
    expect(new TextEncoder().encode(largo).length).toBeLessThan(256 * 1024 / 4);
    expect(datosDelEnlace(new URL(largo).hash)?.n).toHaveLength(200);
  });

  it("el fragmento puede traer la referencia del enlace corto que cambia, y los datos se leen igual", () => {
    const largo = enlaceEspectador(datos(), "https://tinkazo.app");
    const hash = `${new URL(largo).hash}.AbCd1234.${"k".repeat(22)}.3`;
    expect(datosDelEnlace(hash)?.g).toBe("race");
    expect(refDelEnlace(hash)).toEqual({ id: "AbCd1234", clave: "k".repeat(22), n: 3 });
    expect(refDelEnlace(new URL(largo).hash)).toBeNull();
    expect(datosDelEnlace(`${new URL(largo).hash}.corto`)).toBeNull();
  });

  it("solo hay enlace con el sorteo sellado en un contrato oficial de su red: si no, no hay QR", () => {
    const f = { names: NOMBRES, listHash: "ab", ts: 1, at: "", prize: "", round: 10, raffleId: 7n };
    const base = { juego: "race" as const, ritmo: "normal" as const, premios: 1, red: "testnet" as const };
    expect(datosDeLaEspera(f, { ...base, contrato: CONTRATO_PRUEBA })).toMatchObject({ net: "testnet", k: CONTRATO_PRUEBA, i: "7" });
    expect(datosDeLaEspera(f, { ...base, contrato: "C" + "A".repeat(55) })).toBeNull();
    expect(datosDeLaEspera(f, { ...base, contrato: null })).toBeNull();
    expect(datosDeLaEspera(f, { ...base, red: "mainnet", contrato: CONTRATO_PRUEBA })).toBeNull();
    // Sin sello en Stellar (el modo libre): el celular no sabría cuándo la sala lanza el sorteo.
    const { raffleId: _sinNumero, ...libre } = f;
    expect(datosDeLaEspera(libre, { ...base, contrato: CONTRATO_PRUEBA })).toBeNull();
  });

  it("las etiquetas viajan siempre con su marca: 1 si son de personas (una campaña de empresa) y 0 si son de equipos", () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)];
    const f = { names: cuentas, listHash: "ab", ts: 1, at: "", prize: "", round: 10, raffleId: 7n };
    const base = { juego: "race" as const, ritmo: "normal" as const, premios: 1, red: "testnet" as const, contrato: CONTRATO_PRUEBA, equipo: (c: string) => (c === cuentas[0] ? "Ana R." : "Beto S.") };
    const deEquipos = datosDeLaEspera(f, base);
    expect(deEquipos?.e).toHaveLength(2);
    expect(deEquipos?.q).toBe(0);
    const dePersonas = datosDeLaEspera(f, { ...base, personas: true });
    expect(dePersonas?.q).toBe(1);
    // La marca hace el viaje entero por el fragmento y se lee igual, también el cero.
    expect(datosDelEnlace(new URL(enlaceEspectador(dePersonas as DatosEspectador, "https://tinkazo.app")).hash)?.q).toBe(1);
    expect(datosDelEnlace(new URL(enlaceEspectador(deEquipos as DatosEspectador, "https://tinkazo.app")).hash)?.q).toBe(0);
    // Sin etiquetas no hay nada que marcar.
    expect(datosDeLaEspera(f, { juego: "race", ritmo: "normal", premios: 1, red: "testnet", contrato: CONTRATO_PRUEBA, personas: true })?.q).toBeUndefined();
  });

  it("una campaña con varios premios en un solo show viaja con c: 1, y el sorteo de a uno sin ella (issue 424)", () => {
    const f = { names: NOMBRES, listHash: "ab", ts: 1, at: "", prize: "", round: 10, raffleId: 7n };
    const base = { juego: "wheel" as const, ritmo: "normal" as const, red: "testnet" as const, contrato: CONTRATO_PRUEBA };
    const deCampana = datosDeLaEspera(f, { ...base, premios: 3, unShow: true });
    expect(deCampana?.c).toBe(1);
    expect(datosDelEnlace(new URL(enlaceEspectador(deCampana as DatosEspectador, "https://tinkazo.app")).hash)?.c).toBe(1);
    // De a uno, o con un premio, no hay nada que encadenar.
    expect(datosDeLaEspera(f, { ...base, premios: 3 })?.c).toBeUndefined();
    expect(datosDeLaEspera(f, { ...base, premios: 1, unShow: true })?.c).toBeUndefined();
    expect(datosDelEnlace(new URL(enlaceEspectador(datos(), "https://tinkazo.app")).hash)?.c).toBeUndefined();
    // Cualquier otro valor es un enlace roto.
    expect(datosDelEnlace(new URL(enlaceEspectador({ ...datos(), c: 2 } as unknown as DatosEspectador, "https://tinkazo.app")).hash)).toBeNull();
  });

  it("todos en un juego viaja aparte de una campaña: la sala lo dice en su tarjeta, y el celular también (#809)", () => {
    const f = { names: NOMBRES, listHash: "ab", ts: 1, at: "", prize: "", round: 10, raffleId: 7n };
    const base = { juego: "race" as const, ritmo: "normal" as const, premios: 3, red: "testnet" as const, contrato: CONTRATO_PRUEBA, unShow: true };
    const juntos = datosDeLaEspera({ ...f, enUnJuego: true }, base);
    expect(juntos).toMatchObject({ c: 1, u: 1 });
    expect(datosDelEnlace(new URL(enlaceEspectador(juntos as DatosEspectador, "https://tinkazo.app")).hash)).toMatchObject({ c: 1, u: 1 });
    expect(datosDeLaEspera({ ...f, enUnJuego: false }, base)?.u).toBeUndefined();
    // Lo que no se entiende no rompe el enlace: el juego sale igual, con todos.
    expect(datosDelEnlace(new URL(enlaceEspectador({ ...juntos, u: 4 } as unknown as DatosEspectador, "https://tinkazo.app")).hash)).toMatchObject({ c: 1 });
    expect(datosDelEnlace(new URL(enlaceEspectador({ ...juntos, u: 4 } as unknown as DatosEspectador, "https://tinkazo.app")).hash)?.u).toBeUndefined();
  });

  it("con varios premios de a uno, el enlace de la espera lleva la marca de que la sala escribe los lugares (issue 627)", () => {
    const f = { names: NOMBRES, listHash: "ab", ts: 1, at: "", prize: "", round: 10, raffleId: 7n };
    const base = { juego: "race" as const, ritmo: "normal" as const, red: "testnet" as const, contrato: CONTRATO_PRUEBA };
    const deAUno = datosDeLaEspera(f, { ...base, premios: 3 });
    expect(deAUno?.l).toBe(1);
    // La marca hace el viaje entero por el fragmento: sin ella, el celular mostraría todos antes que la sala.
    expect(datosDelEnlace(new URL(enlaceEspectador(deAUno as DatosEspectador, "https://tinkazo.app")).hash)?.l).toBe(1);
    // Una campaña muestra todos en un solo show, y con un premio no hay lugares que seguir.
    expect(datosDeLaEspera(f, { ...base, premios: 3, unShow: true })?.l).toBeUndefined();
    expect(datosDeLaEspera(f, { ...base, premios: 1 })?.l).toBeUndefined();
  });

  it("desde cuándo salieron juntos los que faltaban viaja con los lugares, y lo que no se entiende se ignora sin romper el enlace", () => {
    const y = (extra: Record<string, unknown>): unknown => {
      const leido = datosDelEnlace(new URL(enlaceEspectador({ ...datos(), w: 3, ...extra } as DatosEspectador, "https://tinkazo.app")).hash);
      expect(leido).not.toBeNull();
      return leido?.y;
    };
    expect(y({ l: 3, y: 1 })).toBe(1);
    // Juntos son dos o más: en un show de una sola persona no hay nada que decir.
    for (const roto of [{ l: 3, y: 2 }, { l: 3, y: 3 }, { l: 3, y: 0 }, { l: 3, y: "1" }, { l: 3, y: 1.5 }, { l: 1, y: 1 }, { y: 1 }]) expect(y(roto), JSON.stringify(roto)).toBeUndefined();
  });

  it("un enlace de una sala anterior, con etiquetas y sin marca, se lee sin marca: no se sabe de qué son", () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)];
    const viejo = { ...datos(), n: cuentas, e: [[cuentas[0], "Ana R."]] } as unknown as DatosEspectador;
    const leido = datosDelEnlace(new URL(enlaceEspectador(viejo, "https://tinkazo.app")).hash);
    expect(leido?.e).toEqual([[cuentas[0], "Ana R."]]);
    expect(leido?.q).toBeUndefined();
  });

  it("una marca que no es la que escribe la sala rompe el enlace: no se abre a medias", () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)];
    const roto = { ...datos(), n: cuentas, e: [[cuentas[0], "Ana R."]], q: 2 } as unknown as DatosEspectador;
    expect(datosDelEnlace(new URL(enlaceEspectador(roto, "https://tinkazo.app")).hash)).toBeNull();
  });
});
