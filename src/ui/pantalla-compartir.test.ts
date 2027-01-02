// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// El diccionario entero, como en la página del sorteo: la pantalla lee sus textos de ahí.
import { T } from "../i18n";
import type { SorteoDelEvento } from "../protocol/evento";
import { abrirSorteo, compartirEvento } from "./compartir";
import * as foto from "./foto";
import * as proof from "../protocol/proof";
import {
  abrirPantallaDeCompartir, ANTES_DE_ABRIR_WHATSAPP, type Canal, type Fotos, HASTA_QUEDARSE, LO_QUE_DURA_EL_AVISO, type ParaCompartir, PLAZO_DE_LA_HOJA, PLAZO_DE_LAS_FOTOS, PLAZO_DEL_VIDEO,
} from "./pantalla-compartir";

/**
 * La pantalla de compartir: qué foto sale de cada botón, qué pasa cuando el aparato no sabe compartir o falla, y que no haya ninguna
 * frase fija, salvo cuántos nombres muestra el enlace. Lo demás que hay que saber sale cuando pasa.
 */

const ENLACE = "https://tinkazo.app/c/Abcd1234#" + "k".repeat(22);
const MENSAJE = `Ganó Ana Quispe\n${ENLACE}`;
const png = (que: string): Blob => new Blob([que], { type: "image/png" });
const CON_QR = "con qr".length, SIN_QR = "sin qr, para bajar".length, VERTICAL = "la vertical".length;
const FOTOS: Fotos = { mandar: png("con qr"), bajar: png("sin qr, para bajar"), historia: png("la vertical") };

const abiertas: string[] = [];
/** Los archivos que se bajaron: su nombre y cuánto pesan, que acá dice cuál de las tres fotos es. */
const bajadas: Array<[string, number]> = [];
const canales: Canal[] = [];
let tactil = false;
/** Una pestaña que sí se abre. */
const abrirPestana = (url: string): object => (abiertas.push(url), {});

beforeEach(() => {
  abiertas.length = bajadas.length = canales.length = 0;
  tactil = false;
  document.body.innerHTML = "";
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("open", abrirPestana);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && tactil, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  URL.createObjectURL = (b) => `blob:${(b as File).name}/${(b as File).size}`;
  URL.revokeObjectURL = () => undefined;
  // Bajar la foto es un enlace que se toca: jsdom no navega.
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    bajadas.push([this.download, Number(this.href.split("/").at(-1))]);
  });
  // jsdom no trae los diálogos modales: lo justo para abrir y cerrar.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** El navegador de la prueba: lo que sabe hacer al compartir y al copiar. */
function navegador(o: { share?: (d: ShareData) => Promise<void>; puede?: boolean; writeText?: (t: string) => Promise<void>; write?: (i: unknown[]) => Promise<void> } = {}): void {
  const clipboard = { writeText: o.writeText ?? (async () => undefined), ...(o.write ? { write: o.write } : {}) };
  const compartir = o.share ? { share: o.share, canShare: () => o.puede ?? true } : { share: undefined, canShare: undefined };
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), compartir, { clipboard }));
}

const asentar = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(0));
const dlg = (): HTMLDialogElement => document.querySelector("dialog.cmp-dlg") as HTMLDialogElement;
const b = (dato: string): HTMLButtonElement => dlg().querySelector(`[data-${dato}]`) as HTMLButtonElement;
const tocar = async (dato: string): Promise<void> => {
  b(dato).click();
  await asentar();
};
const cartel = (): string => dlg().querySelector(".pco-cartel")?.textContent ?? "";
const verticalALaVista = (): boolean => dlg().classList.contains("pco-vertical-a-la-vista");

async function abrir(cambios: Partial<ParaCompartir> = {}, lang: "es" | "en" = "es"): Promise<void> {
  const listo: ParaCompartir = { mensaje: MENSAJE, enlace: ENLACE, archivo: "tinkazo-sorteo-1", fotos: async () => FOTOS, ...cambios };
  abrirPantallaDeCompartir({ titulo: "Compartir el sorteo", preparar: async () => listo, alCompartir: (c) => void canales.push(c) }, lang);
  await asentar();
}

const fallaCon = (nombre: string) => async (): Promise<void> => {
  throw new DOMException("no", nombre);
};

describe("tarjetas por premio", () => {
  const datos = { enlace: ENLACE, numero: "28", ganadores: ["Sol", "Luz", "Paz", "Mar"], total: 5, premio: "4 en orden: Bici, -, Termo x2." };
  const pasarPor = (i: number): void => {
    const select = dlg().querySelector("select")!;
    select.selectedIndex = i;
    select.dispatchEvent(new Event("change"));
  };
  const elegir = async (i: number): Promise<void> => {
    pasarPor(i);
    await vi.advanceTimersByTimeAsync(HASTA_QUEDARSE);
  };
  beforeEach(() => {
    vi.spyOn(proof, "decodeProof").mockResolvedValue({ names: datos.ganadores } as proof.Proof);
    vi.spyOn(foto, "traerDibujos").mockResolvedValue(null);
    vi.spyOn(foto, "fotoParaMandar").mockResolvedValue(FOTOS.mandar);
    vi.spyOn(foto, "fotoParaBajar").mockResolvedValue(FOTOS.bajar);
    vi.spyOn(foto, "fotoParaHistoria").mockResolvedValue(FOTOS.historia);
    vi.spyOn(foto, "premiosTarde").mockResolvedValue(false);
  });

  it.each(["es", "en"] as const)("manda su invitación con el enlace para verlo, sin la foto que ya lo cuenta, y vuelve al grupo (%s)", async (lang) => {
    const writeText = vi.fn(), share = vi.fn();
    tactil = true;
    navegador({ writeText, share });
    abrirSorteo({ ...datos, sinSello: true }, lang, { corto: false });
    await asentar();
    expect(dlg().querySelector("select")?.selectedIndex).toBe(0);
    expect(dlg().querySelectorAll("option")).toHaveLength(4);
    expect(dlg().querySelector(".pco-ve")?.hasAttribute("hidden")).toBe(false);
    await elegir(3);
    expect(dlg().querySelector("img")?.alt).toContain("Mar");
    expect(foto.fotoParaBajar).toHaveBeenLastCalledWith(expect.objectContaining({ filas: [expect.objectContaining({ nombre: "Mar" })], premio: "Termo" }));
    // El enlace es el mismo del grupo, y se dice igual cuántos nombres muestra.
    expect([b("copiar").hidden, b("copiar").disabled, dlg().querySelector(".pco-ve")?.hasAttribute("hidden")]).toEqual([false, false, false]);
    // La foto dice que ganó y qué: si fuera con el mensaje, se enteraría en la notificación. Queda en Historia y en Bajar la foto.
    expect(b("mandar").textContent).toBe(T[lang].cmpMandarEnlace);
    expect([b("historia").disabled, b("bajar").disabled]).toEqual([false, false]);
    await tocar("mandar");
    const texto = lang === "es" ? "Mar, tenés que ver cómo salió el sorteo sin guardar" : "Mar, you have to see how the unsaved draw turned out";
    expect(share).toHaveBeenLastCalledWith({ text: `${texto}\n${ENLACE}` });
    expect(foto.fotoParaMandar).not.toHaveBeenCalled();
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-28-4.png", SIN_QR]]);
    await elegir(0);
    expect(b("mandar").textContent).toBe(T[lang].cmpMandarEnlace);
    await tocar("mandar");
    expect(share).toHaveBeenLastCalledWith({ text: `${lang === "es" ? "Mirá cómo salió el sorteo sin guardar" : "See how the unsaved draw turned out"}\n${ENLACE}` });
    await tocar("copiar");
    expect(writeText).toHaveBeenLastCalledWith(ENLACE);
    expect(b("mandar").getAttribute("aria-describedby")).toBe("pco-ve");
  });

  it("sin su foto, la invitación y el enlace salen igual", async () => {
    navegador();
    abrirSorteo(datos, "es", { corto: false });
    await asentar();
    vi.mocked(foto.fotoParaMandar).mockResolvedValue(null);
    vi.mocked(foto.fotoParaBajar).mockResolvedValue(null);
    await elegir(2);
    expect(cartel()).toBe("");
    await tocar("mandar");
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(`Paz, tenés que ver cómo salió el sorteo\n${ENLACE}`)}`]);
  });

  it("al cambiar de tarjeta no dice que ya bajó la nueva", async () => {
    navegador();
    abrirSorteo(datos, "es", { corto: false });
    await asentar();
    await elegir(2);
    await tocar("bajar");
    expect(b("bajar").textContent).toBe(T.es.cmpBajada);
    await elegir(3);
    expect(b("bajar").textContent).toBe("Bajar la foto");
  });

  it("una foto que llega tarde no sustituye a la elegida ni se descarga", async () => {
    navegador();
    abrirSorteo(datos, "es", { corto: false });
    await asentar();
    let resolver!: (foto: Blob | null) => void;
    vi.mocked(foto.fotoParaBajar).mockReturnValueOnce(new Promise((r) => { resolver = r; }));
    await elegir(1);
    expect(b("mandar").disabled).toBe(true);
    await elegir(2);
    resolver(FOTOS.bajar);
    await asentar();
    expect(dlg().querySelector("img")?.alt).toContain("Paz");
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-28-3.png", SIN_QR]]);
  });

  // Un premio escrito para todos no dice qué se lleva cada quien, y con una sola persona su foto ya es la del resultado.
  it.each([
    ["un orden de turnos", { premio: "Turnos", total: 4 }],
    ["un Amigo secreto", { premio: "Amigo secreto", total: 4 }],
    ["un sorteo sin premio", { premio: "" }],
    ["un premio escrito para todos", { premio: "4 entradas" }],
    ["una sola persona", { ganadores: ["Sol"], premio: "Bici" }],
    ["la foto de quien ganó uno de varios premios", { ganadores: ["Luz"], premio: "Termo", enlace: "" }],
    ["la misma persona en los dos lugares", { ganadores: ["Sol", "Sol"], premio: "2 en orden: Bici, Termo.", personas: 4 }],
  ])("no ofrece tarjetas para %s", async (_, cambios) => {
    abrirSorteo({ ...datos, ...cambios }, "es", { corto: false });
    await asentar();
    expect(dlg().querySelector("img")).not.toBeNull();
    expect(dlg().querySelector("select")).toBeNull();
  });

  it("cada opción dice el premio y la persona, sin signos raros ni un número que la sala no vio", async () => {
    abrirSorteo(datos, "es", { corto: false });
    await asentar();
    expect([...dlg().querySelectorAll("option")].map((o) => o.textContent)).toEqual([T.es.cmpGrupo, "Bici, Sol", "Termo, Paz", "Termo, Mar"]);
  });

  it("quien no estaba no lleva tarjeta: su premio se sorteó de nuevo", async () => {
    abrirSorteo({ ...datos, ausentes: [0, 3] }, "es", { corto: false });
    await asentar();
    expect([...dlg().querySelectorAll("option")].map((o) => o.textContent)).toEqual([T.es.cmpGrupo, "Termo, Paz"]);
  });

  it("quien ganó dos veces lo mismo tiene una sola tarjeta de eso: serían dos opciones iguales", async () => {
    abrirSorteo({ ...datos, ganadores: ["Sol", "Luz", "Mar", "Mar"] }, "es", { corto: false });
    await asentar();
    expect([...dlg().querySelectorAll("option")].map((o) => o.textContent)).toEqual([T.es.cmpGrupo, "Bici, Sol", "Termo, Mar"]);
  });

  it("con una campaña, cada tarjeta lleva el premio y la marca que muestra la foto del grupo", async () => {
    const empresa = { nombre: "Café del Centro", color: null, logo: null };
    abrirSorteo({ ...datos, ganadores: ["Sol", "Luz"], premio: "2 en orden: 40 dólares digitales, 20 dólares digitales." }, "en", { corto: false, campana: async () => ({ empresa, premio: "2 in order: 40 digital dollars, 20 digital dollars." }) });
    await asentar();
    expect(dlg().querySelectorAll("option")[2]?.textContent).toBe("20 digital dollars, Luz");
    await elegir(2);
    expect(foto.fotoParaBajar).toHaveBeenLastCalledWith(expect.objectContaining({ empresa, premio: "20 digital dollars" }));
  });

  it("pasar por varias con las flechas hace las fotos de la última, y nada más", async () => {
    abrirSorteo(datos, "es", { corto: false });
    await asentar();
    vi.mocked(foto.fotoParaBajar).mockClear();
    for (const i of [1, 2, 3]) {
      pasarPor(i);
      await vi.advanceTimersByTimeAsync(HASTA_QUEDARSE / 2);
      expect(b("mandar").disabled).toBe(true);
    }
    await vi.advanceTimersByTimeAsync(HASTA_QUEDARSE);
    expect(foto.fotoParaBajar).toHaveBeenCalledTimes(1);
    expect(dlg().querySelector("img")?.alt).toContain("Mar");
  });

  it("con el celular acostado o el zoom al 200 % la ventana se recorre entera", () => {
    expect(readFileSync("src/compartir.css", "utf8")).toMatch(/@media \(max-height: 520px\) \{ \.pco-caja \{ height: auto; \} \}/);
  });
});

describe("lo que se ve", () => {
  it("la foto, un botón principal y tres íconos iguales, sin ninguna frase", async () => {
    navegador();
    await abrir();
    expect(dlg().querySelectorAll("img.pco-png:not(.pco-png-vertical):not(.pco-png-bajar)")).toHaveLength(1);
    const visibles = [...dlg().querySelectorAll<HTMLButtonElement>("button")].filter((x) => !x.closest("[hidden]"));
    expect(visibles.map((x) => x.textContent || x.getAttribute("aria-label"))).toEqual(["Cerrar", "Mandar", "Copiar enlace", "Historia", "Bajar la foto"]);
    expect(visibles.filter((x) => x.classList.contains("primary")).map((x) => x.textContent)).toEqual(["Mandar"]);
    const parrafos = [...dlg().querySelectorAll("p, small, textarea, a")].filter((x) => !x.closest("[hidden]"));
    expect(parrafos).toEqual([]);
    expect(dlg().querySelector(".pco-aviso")?.textContent).toBe("");
  });

  it("en inglés, los mismos botones", async () => {
    navegador();
    await abrir({}, "en");
    expect(["mandar", "copiar", "historia", "bajar"].map((x) => b(x).textContent)).toEqual(["Send", "Copy link", "Story", "Save photo"]);
  });

  it("sin enlace no hay qué copiar: quedan Historia y Bajar la foto", async () => {
    navegador();
    await abrir({ enlace: "", mensaje: "Sorteo de Café del Centro" });
    expect(b("copiar").hidden).toBe(true);
    expect(b("historia").hidden || b("bajar").hidden).toBe(false);
  });

  it("los íconos que pide existen en la hoja de íconos, o en la suya", () => {
    const pedidos = [...readFileSync("src/ui/pantalla-compartir.ts", "utf8").matchAll(/data-ico="(\w+)"|opcion\("[\w-]+", "(\w+)"|dataset\.ico = "(\w+)"/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const hoja = readFileSync("src/iconos.css", "utf8") + readFileSync("src/ui/pantalla-compartir.css", "utf8");
    expect(pedidos.length).toBeGreaterThan(7);
    for (const p of pedidos) expect(hoja, p).toContain(`[data-ico="${p}"]`);
  });

  it("para el lector de pantalla: el diálogo y la foto dicen qué son, y al quedar lista el foco va a Mandar", async () => {
    navegador();
    let soltar = (_f: Fotos): void => undefined;
    await abrir({ fotos: () => new Promise((r) => (soltar = r)) });
    expect(dlg().querySelector(`#${dlg().getAttribute("aria-labelledby")}`)?.textContent).toBe("Compartir el sorteo");
    expect(dlg().querySelector("[aria-busy]")?.textContent).toBe("Preparando la foto");
    expect(b("mandar").disabled).toBe(true);
    soltar(FOTOS);
    await asentar();
    expect(dlg().querySelector("[aria-busy]")).toBeNull();
    expect(dlg().querySelector("img")?.alt).toBe("Foto: Ganó Ana Quispe");
    expect(document.activeElement).toBe(b("mandar"));
    expect(dlg().querySelector(".pco-aviso")?.getAttribute("role")).toBe("status");
  });

  it("los textos van en los dos idiomas, sin comillas angulares, punto y coma ni flechas", () => {
    const claves = Object.keys(T.es).filter((k) => k.startsWith("cmp"));
    expect(claves.length).toBeGreaterThan(12);
    const signos = new RegExp(`[;${String.fromCharCode(0xab, 0xbb, 0xb7, 0x2014, 0x2192)}]`);
    for (const k of claves) for (const l of ["es", "en"] as const) expect(String(T[l][k]), `${l}.${k}`).not.toMatch(signos);
  });
});

describe("cada foto a su tiempo", () => {
  /** Las tres fotos en camino, y cómo se termina cada una. */
  function enCamino(): { fotos: ParaCompartir["fotos"]; termina: Record<keyof Fotos, (b: Blob | null) => void> } {
    const termina = {} as Record<keyof Fotos, (b: Blob | null) => void>;
    const una = (cual: keyof Fotos): Promise<Blob | null> => new Promise((r) => (termina[cual] = r));
    const p = { mandar: una("mandar"), bajar: una("bajar"), historia: una("historia") };
    return { fotos: () => p, termina };
  }

  it("Mandar no espera a que se dibujen las otras dos: se prende con la suya, y los otros botones cuando llega cada una", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    const { fotos, termina } = enCamino();
    await abrir({ fotos, alt: "Foto: Ganó una mochila: Ana Quispe" });
    expect(b("mandar").disabled).toBe(true);
    termina.mandar(png("con qr"));
    await asentar();
    expect([b("mandar").disabled, b("bajar").disabled, b("historia").disabled]).toEqual([false, true, true]);
    expect(dlg().querySelector("img")?.alt).toBe("Foto: Ganó una mochila: Ana Quispe");
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(1);
    termina.bajar(png("sin qr, para bajar"));
    await asentar();
    expect([b("bajar").disabled, b("historia").disabled]).toEqual([false, true]);
    termina.historia(png("la vertical"));
    await asentar();
    expect(b("historia").disabled).toBe(false);
    expect(dlg().querySelectorAll("img")).toHaveLength(3);
  });

  it("el lugar de Foto o Video está desde que se abre: lo que llega con los botones ya prendidos no corre nada", async () => {
    const conLugar = (): boolean => dlg().classList.contains("pco-con-video");
    for (const llegaCon of [null, vi.fn()]) {
      let llega = (_: null | (() => void)): void => undefined;
      abrirPantallaDeCompartir({ titulo: "Compartir el sorteo", video: new Promise((r) => (llega = r)), preparar: async () => ({ mensaje: MENSAJE, enlace: ENLACE, archivo: "tinkazo-sorteo-1", fotos: async () => FOTOS }) }, "es");
      expect(conLugar()).toBe(true);
      await asentar();
      expect([b("mandar").disabled, conLugar()]).toEqual([false, true]);
      llega(llegaCon);
      await asentar();
      expect(conLugar()).toBe(true);
      if (llegaCon) expect(llegaCon).toHaveBeenCalledOnce();
    }
    // Las medidas con ese lugar van en la hoja de la pantalla, que ya está puesta, y no en la del video, que baja después.
    expect(readFileSync("src/ui/video/video.css", "utf8")).not.toContain("pco-con-video");
    // Sin video en este sitio, la pantalla es la de siempre.
    await abrir();
    expect(conLugar()).toBe(false);
  });

  it("lo que se suma a la pantalla va cada vez que se abre, también al reabrirla para el video (#854)", async () => {
    const con: HTMLDialogElement[] = [];
    let reabrir = (): void => undefined;
    abrirPantallaDeCompartir({
      titulo: "Compartir el sorteo",
      video: Promise.resolve((p) => void (reabrir = p.reabrir)),
      preparar: async () => ({ mensaje: MENSAJE, enlace: ENLACE, archivo: "tinkazo-sorteo-1", fotos: async () => FOTOS }),
      alMostrar: (d) => void con.push(d),
    }, "es");
    await asentar();
    expect(con).toEqual([dlg()]);
    reabrir();
    await asentar();
    expect(con).toHaveLength(2);
    expect(con[1]).toBe(dlg());
    expect(con[0]).not.toBe(con[1]);
  });

  describe("si tocaron Ver el video", () => {
    const enVideo = async (video: Promise<null>): Promise<void> => {
      abrirPantallaDeCompartir({ titulo: "Compartir el sorteo", alAbrir: "video", video, preparar: async () => ({ mensaje: MENSAJE, enlace: ENLACE, archivo: "tinkazo-sorteo-1", fotos: async () => FOTOS }) }, "es");
      await asentar();
    };

    it("Mandar espera a que esté el video: con la foto prendida antes, mandarían la foto creyendo que es el video", async () => {
      let llega = (_: null): void => undefined;
      await enVideo(new Promise((r) => (llega = r)));
      expect([b("mandar").disabled, dlg().querySelector("img")]).toEqual([true, null]);
      llega(null);
      await asentar();
      expect(b("mandar").disabled).toBe(false);
    });

    it("si no va a haber video, el lugar de Foto o Video se suelta antes de prender los botones", async () => {
      let llega = (_: null): void => undefined;
      await enVideo(new Promise((r) => (llega = r)));
      expect(dlg().classList.contains("pco-con-video")).toBe(true);
      llega(null);
      await asentar();
      expect([dlg().classList.contains("pco-con-video"), b("mandar").disabled]).toEqual([false, false]);
    });

    it("si el video no llega nunca, la foto sale igual", async () => {
      await enVideo(new Promise(() => undefined));
      expect(b("mandar").disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(PLAZO_DEL_VIDEO);
      expect(b("mandar").disabled).toBe(false);
    });
  });

  it("si la foto no se puede copiar y la que se baja todavía no está, la espera y la baja", async () => {
    navegador();
    const { fotos, termina } = enCamino();
    await abrir({ fotos });
    termina.mandar(png("con qr"));
    await asentar();
    await tocar("mandar");
    expect(bajadas).toEqual([]);
    termina.bajar(png("sin qr, para bajar"));
    await asentar();
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    expect(cartel()).toBe("Adjuntá la foto");
  });

  it("si no salió la del chat, se ve y se manda la que no lleva QR", async () => {
    navegador();
    const { fotos, termina } = enCamino();
    await abrir({ fotos });
    termina.mandar(null);
    await asentar();
    expect(b("mandar").disabled).toBe(true);
    termina.bajar(png("sin qr, para bajar"));
    await asentar();
    expect(b("mandar").disabled).toBe(false);
    expect(dlg().querySelectorAll("img")).toHaveLength(2);
  });
});

describe("Mandar", () => {
  it("en el celular, con la hoja del teléfono, manda la cuadrada con el mensaje", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir();
    await tocar("mandar");
    const datos = share.mock.calls[0]?.[0] as ShareData;
    expect(datos.files?.map((x) => [x.name, x.size])).toEqual([["tinkazo-sorteo-1-chat.png", CON_QR]]);
    expect(datos.text).toBe(MENSAJE);
    expect(canales).toEqual(["native"]);
    expect(abiertas).toEqual([]);
  });

  it("en la compu va directo a WhatsApp Web, aunque haya hoja del sistema: copia la foto, dice Pegá la foto y lo abre con el texto", async () => {
    const write = vi.fn(async (_i: unknown[]) => undefined);
    const share = vi.fn(async (_d: ShareData) => undefined);
    vi.stubGlobal("ClipboardItem", class { constructor(public datos: Record<string, Blob>) {} });
    navegador({ write, share });
    await abrir();
    await tocar("mandar");
    expect(share).not.toHaveBeenCalled();
    const [item] = write.mock.calls[0]?.[0] as Array<{ datos: Record<string, Blob> }>;
    expect(item?.datos["image/png"]?.size).toBe(CON_QR);
    // Se lee antes de que la otra pestaña tape la página.
    expect(cartel()).toBe("Pegá la foto");
    expect(abiertas).toEqual([]);
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(MENSAJE)}`]);
    expect(bajadas).toEqual([]);
    expect(canales).toEqual(["whatsapp"]);
    // Sigue ahí al volver, con la foto que se copió marcada, hasta que se toca otra cosa.
    expect(cartel()).toBe("Pegá la foto");
    expect(dlg().classList.contains("pco-pegar")).toBe(true);
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(false);
    await tocar("bajar");
    expect(cartel()).toBe("");
    expect(dlg().classList.contains("pco-pegar")).toBe(false);
  });

  it("si copiar la foto tardó, abre WhatsApp en cuanto termina: Safari solo deja hasta un segundo después del toque", async () => {
    const tarda = ANTES_DE_ABRIR_WHATSAPP + 100;
    vi.stubGlobal("ClipboardItem", class { constructor(public datos: Record<string, Blob>) {} });
    navegador({ write: () => new Promise((r) => setTimeout(r, tarda)) });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(tarda - 1);
    expect(abiertas).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(abiertas).toHaveLength(1);
    expect(cartel()).toBe("Pegá la foto");
  });

  it("si la foto no se puede copiar, baja la que no lleva QR, la muestra marcada y dice Adjuntá la foto", async () => {
    navegador();
    await abrir();
    await tocar("mandar");
    // Ninguna foto que se baja abre la lista: el enlace va en el mensaje.
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    expect(cartel()).toBe("Adjuntá la foto");
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(true);
    expect(dlg().classList.contains("pco-pegar")).toBe(true);
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toHaveLength(1);
    // Al volver sigue diciéndolo, hasta el próximo toque.
    expect(cartel()).toBe("Adjuntá la foto");
    await tocar("historia");
    expect(dlg().classList.contains("pco-pegar")).toBe(false);
  });

  it("un celular que no sabe compartir archivos abre la aplicación con el texto", async () => {
    tactil = true;
    navegador();
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toEqual([`https://wa.me/?text=${encodeURIComponent(MENSAJE)}`]);
  });

  it("si el navegador no deja abrir WhatsApp, el botón pasa a ser WhatsApp y el toque siguiente lo abre en el acto", async () => {
    const write = vi.fn(async (_i: unknown[]) => undefined);
    vi.stubGlobal("ClipboardItem", class { constructor(public datos: Record<string, Blob>) {} });
    vi.stubGlobal("open", () => null);
    navegador({ write });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(canales).toEqual([]);
    expect(b("mandar").textContent).toBe("WhatsApp");
    expect(cartel()).toBe("Pegá la foto");
    vi.stubGlobal("open", abrirPestana);
    // En el mismo gesto, sin copiar otra vez ni esperar.
    b("mandar").click();
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(MENSAJE)}`]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(cartel()).toBe("Pegá la foto");
    expect(b("mandar").textContent).toBe("Mandar");
    expect(canales).toEqual(["whatsapp"]);
  });

  it("en el celular, cerrar la hoja no hace nada más: ni baja, ni abre, ni cuenta", async () => {
    tactil = true;
    navegador({ share: fallaCon("AbortError") });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(5_000);
    expect([abiertas, bajadas, canales]).toEqual([[], [], []]);
    expect(b("mandar").textContent).toBe("Mandar");
  });

  it.each(["NotAllowedError", "DataError"])("si compartir falla con %s, sigue por el otro camino", async (nombre) => {
    tactil = true;
    navegador({ share: fallaCon(nombre) });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    expect(abiertas).toHaveLength(1);
  });

  it("con otra hoja ya abierta (InvalidStateError) no abre nada encima", async () => {
    tactil = true;
    navegador({ share: fallaCon("InvalidStateError") });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(5_000);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("un toque doble comparte una sola vez, y mientras la hoja está abierta los demás botones esperan", async () => {
    tactil = true;
    const share = vi.fn(() => new Promise<void>(() => undefined));
    navegador({ share });
    await abrir();
    b("mandar").click();
    b("mandar").click();
    await tocar("bajar");
    expect(share).toHaveBeenCalledTimes(1);
    expect(bajadas).toEqual([]);
  });

  it("si la hoja no avisa nunca que se cerró, el botón se suelta con su plazo, o antes si la página vuelve a la vista", async () => {
    tactil = true;
    const share = vi.fn(() => new Promise<void>(() => undefined));
    navegador({ share });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_HOJA);
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event("visibilitychange"));
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(3);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("un intento viejo que falla tarde, con uno más nuevo en curso, no baja ni abre nada", async () => {
    tactil = true;
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 30_000));
    const share = vi.fn<() => Promise<void>>().mockImplementationOnce(tarde).mockImplementationOnce(async () => undefined);
    navegador({ share });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_HOJA);
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(canales).toEqual(["native"]);
    expect([abiertas, bajadas]).toEqual([[], []]);
  });

  it("y si no hay uno más nuevo, el que falla tarde sigue por el otro camino", async () => {
    tactil = true;
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 30_000));
    navegador({ share: tarde });
    await abrir();
    await tocar("mandar");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(abiertas).toHaveLength(1);
  });

  it("cerrada la pantalla, lo que falla tarde no abre nada", async () => {
    tactil = true;
    const tarde = (): Promise<void> => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "DataError")), 5_000));
    navegador({ share: tarde });
    await abrir();
    await tocar("mandar");
    b("cerrar").click();
    await vi.advanceTimersByTimeAsync(10_000);
    expect([abiertas, bajadas]).toEqual([[], []]);
    expect(document.querySelector("dialog")).toBeNull();
  });
});

describe("al grupo va la invitación con su enlace, y nunca la foto con quien ganó", () => {
  const INVITA = `Mirá cómo salió el sorteo del 16 de diciembre\n${ENLACE}`;
  const alGrupo = (cambios: Partial<ParaCompartir> = {}, lang: "es" | "en" = "es"): Promise<void> => abrir({ mensaje: INVITA, soloEnlace: true, ...cambios }, lang);

  it("el botón dice lo que manda, y la foto sigue a la vista para bajarla", async () => {
    navegador();
    await alGrupo();
    expect(["mandar", "copiar", "historia", "bajar"].map((x) => b(x).textContent)).toEqual(["Mandar el enlace", "Copiar enlace", "Historia", "Bajar la foto"]);
    expect(dlg().querySelector("img.pco-png")).not.toBeNull();
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    await alGrupo({}, "en");
    expect(b("mandar").textContent).toBe("Send the link");
  });

  it("en el celular, la hoja del teléfono lleva el mensaje solo", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await alGrupo();
    await tocar("mandar");
    expect(share.mock.calls).toEqual([[{ text: INVITA }]]);
    expect([canales, abiertas, bajadas]).toEqual([["native"], [], []]);
  });

  it("en la compu abre WhatsApp en el mismo toque: no copia ni baja la foto, ni pide pegarla", async () => {
    const write = vi.fn(async (_i: unknown[]) => undefined);
    vi.stubGlobal("ClipboardItem", class { constructor(public datos: Record<string, Blob>) {} });
    navegador({ write });
    await alGrupo();
    b("mandar").click();
    // Un toque doble abre una sola pestaña.
    b("mandar").click();
    expect(abiertas).toEqual([`https://web.whatsapp.com/send?text=${encodeURIComponent(INVITA)}`]);
    await asentar();
    expect([write.mock.calls.length, bajadas, cartel(), canales]).toEqual([0, [], "", ["whatsapp"]]);
    expect(dlg().classList.contains("pco-pegar")).toBe(false);
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    await tocar("mandar");
    expect(abiertas).toHaveLength(2);
  });

  it("si el navegador no deja abrir WhatsApp, el botón pasa a ser WhatsApp, y al abrirlo vuelve a decir lo suyo", async () => {
    navegador();
    vi.stubGlobal("open", () => null);
    await alGrupo();
    await tocar("mandar");
    expect([b("mandar").textContent, canales, bajadas]).toEqual(["WhatsApp", [], []]);
    vi.stubGlobal("open", abrirPestana);
    await tocar("mandar");
    expect(abiertas).toHaveLength(1);
    expect(b("mandar").textContent).toBe("Mandar el enlace");
  });

  it("si la hoja del teléfono no deja, sigue por WhatsApp, también sin la foto", async () => {
    tactil = true;
    navegador({ share: fallaCon("NotAllowedError") });
    await alGrupo();
    await tocar("mandar");
    expect([abiertas, bajadas, cartel()]).toEqual([[`https://wa.me/?text=${encodeURIComponent(INVITA)}`], [], ""]);
  });

  describe("cada uno que manda", () => {
    const uno = { enlace: ENLACE, ganadores: ["Ana Quispe"], total: 5, premio: "Una bici", fecha: Date.UTC(2026, 11, 16, 16) / 1000 };
    beforeEach(() => {
      vi.spyOn(proof, "decodeProof").mockResolvedValue({ names: ["Ana Quispe"] } as proof.Proof);
      vi.spyOn(foto, "traerDibujos").mockResolvedValue(null);
      vi.spyOn(foto, "fotoParaMandar").mockResolvedValue(FOTOS.mandar);
      vi.spyOn(foto, "fotoParaBajar").mockResolvedValue(FOTOS.bajar);
      vi.spyOn(foto, "fotoParaHistoria").mockResolvedValue(FOTOS.historia);
      vi.spyOn(foto, "premiosTarde").mockResolvedValue(false);
      tactil = true;
    });
    const loQueSale = async (abre: () => unknown): Promise<ShareData | undefined> => {
      const share = vi.fn(async (_d: ShareData) => undefined);
      navegador({ share });
      abre();
      await vi.waitFor(() => expect(b("mandar").disabled).toBe(false));
      await tocar("mandar");
      return share.mock.calls[0]?.[0];
    };

    it("un sorteo: el mensaje solo, y la foto a la vista es la misma que se baja, sin el QR que abre la lista", async () => {
      expect(await loQueSale(() => abrirSorteo(uno, "es", { corto: false }))).toEqual({ text: INVITA });
      expect(foto.fotoParaMandar).not.toHaveBeenCalled();
      expect(dlg().querySelector("img")?.src).toContain(`/${SIN_QR}`);
    });

    it("un evento, igual", async () => {
      const s = { v: 2, names: ["Ana Quispe", "Beto Paz"], round: 7, signature: "ab", prize: "Bici", ganadores: ["Ana Quispe"], net: "mainnet", contract: "C", id: "1" } as unknown as SorteoDelEvento;
      const sale = await loQueSale(() => compartirEvento("Meetup", [s], "es", null, undefined, { enlace: ENLACE }));
      expect(sale?.files).toBeUndefined();
      expect(sale?.text).toMatch(/^Mirá cómo salió\. Meetup: 1 sorteo\nhttps/);
      expect(foto.fotoParaMandar).not.toHaveBeenCalled();
    });

    it.each([["es", "Mandar", "Mi foto en el sorteo del 16 de diciembre"], ["en", "Send", "My photo from the December 16 draw"]] as const)("Mandar mi foto, de quien ganó: va su foto, con una línea que no invita a abrir nada (%s)", async (lang, tecla, texto) => {
      const { enlace: _, ...suyo } = uno;
      const sale = await loQueSale(() => abrirSorteo({ ...suyo, enlace: "" }, lang, { corto: false, miFoto: true }));
      expect([sale?.text, sale?.files?.map((f) => f.size)]).toEqual([texto, [CON_QR]]);
      expect(foto.fotoParaMandar).toHaveBeenLastCalledWith(expect.anything(), "");
      expect([b("mandar").textContent, b("copiar").hidden]).toEqual([tecla, true]);
    });

    it("Mandar mi foto sin la foto no manda una línea suelta: lo dice, y Mandar queda apagado", async () => {
      navegador();
      vi.mocked(foto.fotoParaMandar).mockResolvedValue(null);
      vi.mocked(foto.fotoParaBajar).mockResolvedValue(null);
      abrirSorteo({ ...uno, enlace: "" }, "es", { corto: false, miFoto: true });
      await vi.waitFor(() => expect(cartel()).toBe("La foto no salió"));
      expect(b("mandar").disabled).toBe(true);
    });

    it("sin un enlace no dice Mandar el enlace: va la foto", async () => {
      const sale = await loQueSale(() => abrirSorteo({ ...uno, enlace: "" }, "es", { corto: false }));
      expect([sale?.files?.length, b("mandar").textContent]).toEqual([1, "Mandar"]);
    });

    it("un orden de turnos queda como siempre: la foto del orden con su mensaje, porque es para usarlo", async () => {
      const sale = await loQueSale(() => abrirSorteo({ ...uno, ganadores: ["Ana", "Beto", "Sol"], total: 3, premio: "Turnos" }, "es", { corto: false }));
      expect(sale?.files?.map((f) => f.size)).toEqual([CON_QR]);
      expect(sale?.text).toBe(`Orden de los turnos\n${ENLACE}`);
      expect(b("mandar").textContent).toBe("Mandar");
    });
  });
});

describe("Copiar enlace", () => {
  it("copia el enlace solo, y lo muestra en su lugar un momento", async () => {
    const writeText = vi.fn(async (_t: string) => undefined);
    navegador({ writeText });
    await abrir();
    await tocar("copiar");
    expect(writeText).toHaveBeenCalledWith(ENLACE);
    expect(b("copiar").textContent).toBe("¡Copiado!");
    expect(canales).toEqual(["copy"]);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(b("copiar").textContent).toBe("Copiar enlace");
  });

  it("sin portapapeles, el enlace queda a la vista y elegido para copiarlo a mano", async () => {
    navegador({ writeText: fallaCon("NotAllowedError") });
    document.execCommand = () => false;
    await abrir();
    await tocar("copiar");
    const campo = dlg().querySelector<HTMLInputElement>(".pco-a-mano");
    expect(campo?.hidden).toBe(false);
    expect(campo?.value).toBe(ENLACE);
    expect(canales).toEqual([]);
  });

  it("el respaldo copia desde adentro del diálogo: lo de afuera no se puede elegir mientras está abierto", async () => {
    navegador({ writeText: fallaCon("NotAllowedError") });
    let donde: Element | null = null;
    document.execCommand = () => {
      donde = document.querySelector("textarea")?.closest("dialog") ?? null;
      return true;
    };
    await abrir();
    await tocar("copiar");
    expect(donde).toBe(dlg());
    expect(canales).toEqual(["copy"]);
  });
});

describe("Historia", () => {
  it("en el celular la vertical se ve mientras se abre la hoja, y al cerrarla vuelve la cuadrada", async () => {
    tactil = true;
    let cerrar = (): void => undefined;
    const share = vi.fn((_d: ShareData) => new Promise<void>((r) => (cerrar = r)));
    navegador({ share });
    await abrir();
    b("historia").click();
    expect(verticalALaVista()).toBe(true);
    const datos = share.mock.calls[0]?.[0] as ShareData;
    expect(datos.files?.map((x) => [x.name, x.size])).toEqual([["tinkazo-sorteo-1-historia.png", VERTICAL]]);
    // Sin texto: el enlace de hoy abre la lista entera, y una historia la ve cualquiera.
    expect(datos.text).toBeUndefined();
    cerrar();
    await asentar();
    expect(verticalALaVista()).toBe(false);
    expect(bajadas).toEqual([]);
  });

  it("en la compu baja el archivo y lo muestra un momento", async () => {
    const share = vi.fn(async () => undefined);
    navegador({ share });
    await abrir();
    await tocar("historia");
    expect(share).not.toHaveBeenCalled();
    expect(bajadas).toEqual([["tinkazo-sorteo-1-historia.png", VERTICAL]]);
    expect(verticalALaVista()).toBe(true);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(verticalALaVista()).toBe(false);
  });

  it("si la hoja falla, la baja. Si la persona la cierra, no", async () => {
    tactil = true;
    navegador({ share: fallaCon("DataError") });
    await abrir();
    await tocar("historia");
    expect(bajadas).toHaveLength(1);
    navegador({ share: fallaCon("AbortError") });
    await vi.advanceTimersByTimeAsync(5_000);
    await tocar("historia");
    expect(bajadas).toHaveLength(1);
    expect(verticalALaVista()).toBe(false);
  });
});

describe("Bajar la foto", () => {
  it("baja la que no lleva QR, nunca la que se manda", async () => {
    navegador();
    await abrir();
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    expect(b("bajar").textContent).toBe("¡Lista!");
  });

  it("mientras dice que se bajó, se ve la que se bajó, y después vuelve la que se manda", async () => {
    navegador();
    await abrir();
    const bajada = dlg().querySelector<HTMLImageElement>("img.pco-png-bajar");
    expect(bajada?.src).toBe(`blob:tinkazo-sorteo-1.png/${SIN_QR}`);
    await tocar("bajar");
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(true);
    await vi.advanceTimersByTimeAsync(LO_QUE_DURA_EL_AVISO);
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(false);
    // Tocar otra cosa la saca en el acto.
    await tocar("bajar");
    await tocar("historia");
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(false);
  });
});

describe("el enlace muestra la lista: se lee antes de tocar, y ningún botón pide un segundo toque", () => {
  const ve = (): HTMLElement => dlg().querySelector(".pco-ve") as HTMLElement;

  it("dice cuántos nombres muestra arriba de Mandar, y el primer toque manda. También con cada lista nueva", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ nombres: 60 });
    expect(ve().hidden).toBe(false);
    expect(ve().textContent).toBe("El enlace muestra los 60 nombres");
    expect(ve().compareDocumentPosition(b("mandar")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(1);
    expect(b("mandar").closest("[hidden]")).toBeNull();
    b("cerrar").click();
    await abrir({ nombres: 30, enlace: "https://tinkazo.app/c/Zz9Yy8Xx#otra-lista-de-la-clase" });
    expect(ve().textContent).toBe("El enlace muestra los 30 nombres");
    await tocar("mandar");
    expect(share).toHaveBeenCalledTimes(2);
    // En el aparato no queda nada anotado de lo que se compartió.
    expect(localStorage.length).toBe(0);
  });

  it("Copiar enlace también copia con el primer toque", async () => {
    const writeText = vi.fn(async (_t: string) => undefined);
    navegador({ writeText });
    await abrir({ nombres: 12 }, "en");
    expect(ve().textContent).toBe("The link shows all 12 names");
    await tocar("copiar");
    expect(writeText).toHaveBeenCalledWith(ENLACE);
    expect(b("copiar").textContent).toBe("Copied!");
  });

  it("el lector de pantalla lo dice con los dos botones que mandan el enlace, y no con los otros", async () => {
    navegador();
    await abrir({ nombres: 60 });
    for (const x of ["mandar", "copiar"]) expect(document.getElementById(b(x).getAttribute("aria-describedby") ?? ""), x).toBe(ve());
    for (const x of ["historia", "bajar"]) expect(b(x).hasAttribute("aria-describedby"), x).toBe(false);
  });

  it.each([["es", "El enlace muestra 1 nombre"], ["en", "The link shows 1 name"]] as const)("con un solo nombre lo dice en singular (%s)", async (lang, dice) => {
    navegador();
    await abrir({ nombres: 1 }, lang);
    expect(ve().textContent).toBe(dice);
  });

  it("sin nombres que mostrar (una campaña, un orden de turnos) o sin enlace no hay nada que decir", async () => {
    navegador();
    for (const cambios of [{ nombres: 0 }, {}, { nombres: 60, enlace: "" }]) {
      await abrir(cambios);
      expect(ve().hidden).toBe(true);
      expect(b("mandar").hasAttribute("aria-describedby")).toBe(false);
    }
  });
});

describe("abierta desde la campaña: lo del botón, sin otro toque", () => {
  const abrirMandando = async (fotos: Fotos = { mandar: png("la cuadrada"), bajar: png("la cuadrada"), historia: png("la vertical") }): Promise<void> => {
    const listo: ParaCompartir = { mensaje: "Sorteo de Café del Centro", enlace: "", archivo: "cafe", fotos: async () => fotos };
    abrirPantallaDeCompartir({ titulo: "Compartir la foto", alAbrir: "mandar", preparar: async () => listo, alCompartir: (c) => void canales.push(c) }, "es");
    await asentar();
  };

  it("en un celular que comparte, la hoja sale con la cuadrada y su línea: un solo toque, como antes", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrirMandando();
    expect(share).toHaveBeenCalledTimes(1);
    const datos = share.mock.calls[0]?.[0] as ShareData;
    expect(datos.files?.map((x) => x.name)).toEqual(["cafe-chat.png"]);
    expect(datos.text).toBe("Sorteo de Café del Centro");
    expect(canales).toEqual(["native"]);
    // La pantalla queda detrás, con la historia a un toque.
    expect(dlg().open).toBe(true);
    expect(b("historia").disabled).toBe(false);
  });

  it("en la compu, la foto se baja con ese mismo toque y la pantalla muestra la que se bajó", async () => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrirMandando();
    expect(share).not.toHaveBeenCalled();
    expect(bajadas).toEqual([["cafe.png", "la cuadrada".length]]);
    expect(b("bajar").textContent).toBe("¡Lista!");
    expect(abiertas).toEqual([]);
  });

  it("si la hoja no deja (el toque ya venció mientras se dibujaba), la foto se baja con ese mismo toque, como en la compu", async () => {
    tactil = true;
    navegador({ share: fallaCon("NotAllowedError") });
    await abrirMandando();
    expect(bajadas).toEqual([["cafe.png", "la cuadrada".length]]);
    expect(b("bajar").textContent).toBe("¡Lista!");
    expect(abiertas).toEqual([]);
    expect(b("mandar").disabled).toBe(false);
  });

  it("si la foto no salió, lo dice con palabras y no manda una línea suelta, sin foto ni enlace", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrirMandando({ mandar: null, bajar: null, historia: null });
    expect(cartel()).toBe("La foto no salió");
    expect(b("mandar").disabled).toBe(true);
    await tocar("mandar");
    expect(share).not.toHaveBeenCalled();
    expect([abiertas, bajadas, canales]).toEqual([[], [], []]);
    // La salida es cerrar y tocar de nuevo: el foco no queda perdido.
    expect(b("cerrar").disabled).toBe(false);
  });

  it("si la cierran sin mandar, no baja nada: la persona eligió no mandarla", async () => {
    tactil = true;
    navegador({ share: fallaCon("AbortError") });
    await abrirMandando();
    expect(bajadas).toEqual([]);
    expect(abiertas).toEqual([]);
  });

  it("si la hoja falla después de que se cerró la pantalla, no baja nada", async () => {
    tactil = true;
    let fallar: (e: unknown) => void = () => undefined;
    navegador({ share: () => new Promise<void>((_, no) => (fallar = no)) });
    await abrirMandando();
    b("cerrar").click();
    fallar(new DOMException("no", "NotAllowedError"));
    await asentar();
    expect(bajadas).toEqual([]);
  });

  it("sin el pedido, abrir no hace nada por su cuenta", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir();
    expect(share).not.toHaveBeenCalled();
    expect(bajadas).toEqual([]);
  });
});

describe("cuando algo no sale", () => {
  it("sin foto, se puede mandar el mensaje igual", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ fotos: async () => ({ mandar: null, bajar: null, historia: null }) });
    // Un ícono, y la frase solo para el lector de pantalla.
    expect(dlg().querySelector(".pco-foto")?.textContent).toBe("La foto no salió");
    expect(dlg().querySelector(".pco-foto [data-ico]")).not.toBeNull();
    expect(dlg().querySelector(".pco-foto .sr-only")?.textContent).toBe("La foto no salió");
    expect([b("bajar").disabled, b("historia").disabled, b("copiar").disabled]).toEqual([true, true, false]);
    await tocar("mandar");
    expect(share.mock.calls[0]?.[0]).toEqual({ text: MENSAJE });
  });

  it("si no sale la del chat pero sí la de bajar, se ve esa, y es la que se manda y la que se baja", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    navegador({ share });
    await abrir({ fotos: async () => ({ ...FOTOS, mandar: null }) });
    expect(dlg().querySelector(".pco-sin-foto")).toBeNull();
    const principal = dlg().querySelector<HTMLImageElement>("img.pco-png:not(.pco-png-vertical):not(.pco-png-bajar)");
    expect(principal?.src).toContain(`/${SIN_QR}`);
    await tocar("mandar");
    const datos = share.mock.calls[0]?.[0];
    expect(datos?.text).toBe(MENSAJE);
    expect(datos?.files?.map((f) => [f.name, f.size])).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    await tocar("bajar");
    expect(bajadas).toEqual([["tinkazo-sorteo-1.png", SIN_QR]]);
    // Mientras dice que se bajó, la foto sigue a la vista.
    expect(dlg().classList.contains("pco-bajar-a-la-vista")).toBe(true);
    expect(dlg().querySelector<HTMLImageElement>(".pco-png-bajar")?.src).toContain(`/${SIN_QR}`);
  });

  it("un dibujo que no termina nunca no traba la pantalla", async () => {
    navegador();
    await abrir({ fotos: () => new Promise(() => undefined) });
    expect(b("mandar").disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LAS_FOTOS);
    expect(b("mandar").disabled).toBe(false);
  });

  it("si no hay nada que compartir, lo dice y los botones quedan apagados", async () => {
    navegador();
    abrirPantallaDeCompartir({ titulo: "x", preparar: () => Promise.reject(new Error("no")) }, "es");
    await asentar();
    expect(dlg().querySelector(".pco-foto")?.textContent).toBe("La foto no salió");
    expect(["mandar", "copiar", "historia", "bajar"].every((x) => b(x).disabled)).toBe(true);
  });

  it("cerrada mientras se preparaba, no pinta nada, y abrir otra reemplaza a la anterior", async () => {
    navegador();
    await abrir();
    await abrir();
    expect(document.querySelectorAll("dialog")).toHaveLength(1);
  });
});

describe("el enlace de un evento con nombre", () => {
  it("mirarlo no avisa nada: el nombre pasa al evento de ahora recién al tocar Mandar o Copiar", async () => {
    navegador();
    const alMandar = vi.fn();
    await abrir({ alMandar });
    await tocar("bajar");
    expect(alMandar).not.toHaveBeenCalled();
    await tocar("copiar");
    expect(alMandar).toHaveBeenCalledTimes(1);
    await tocar("mandar");
    expect(alMandar).toHaveBeenCalledTimes(2);
  });
});

describe("un premio que salió en silueta y llega con la pantalla abierta", () => {
  const ENTERAS: Fotos = { mandar: png("con qr y su premio"), bajar: png("sin qr y con su premio, para bajar"), historia: png("la vertical con su premio") };
  const PESOS = [ENTERAS.mandar, ENTERAS.bajar, ENTERAS.historia].map((x) => x?.size);
  const aLaVista = (): number[] => [...dlg().querySelectorAll<HTMLImageElement>("img.pco-png")].map((x) => Number(x.src.split("/").at(-1)));
  /** Abre con las siluetas. `llega` es el aviso de que las imágenes ya están. */
  async function conSiluetas(): Promise<{ llega: (habia: boolean) => Promise<void>; fotos: ReturnType<typeof vi.fn>; lugar: () => unknown }> {
    let avisar: (habia: boolean) => void = () => undefined, lugar: unknown;
    const fotos = vi.fn().mockResolvedValueOnce(FOTOS).mockResolvedValue(ENTERAS);
    await abrir({ fotos, tarde: (l) => ((lugar = l), new Promise((r) => { avisar = r; })) });
    return { llega: async (habia) => (avisar(habia), asentar()), fotos, lugar: () => lugar };
  }

  it("las tres se cambian juntas, una sola vez y sin apagar Mandar, y es la que se manda", async () => {
    const write = vi.fn(async () => undefined), copiadas: number[] = [];
    vi.stubGlobal("ClipboardItem", class { constructor(d: Record<string, Blob>) { copiadas.push(d["image/png"]?.size ?? 0); } });
    navegador({ write });
    const { llega, fotos, lugar } = await conSiluetas();
    expect(aLaVista()).toEqual([CON_QR, SIN_QR, VERTICAL]);
    expect(lugar()).toBe(dlg());
    const apagado = new MutationObserver(() => undefined);
    apagado.observe(b("mandar"), { attributes: true });
    await llega(true);
    expect(aLaVista()).toEqual(PESOS);
    expect([apagado.takeRecords(), fotos.mock.calls.length, b("mandar").disabled]).toEqual([[], 2, false]);
    await tocar("mandar");
    expect(copiadas).toEqual([PESOS[0]]);
    await vi.advanceTimersByTimeAsync(ANTES_DE_ABRIR_WHATSAPP);
    await tocar("bajar");
    expect(bajadas.at(-1)?.[1]).toBe(PESOS[1]);
  });

  it("si ningún premio salió en silueta no se rehace nada", async () => {
    navegador();
    const { llega, fotos } = await conSiluetas();
    await llega(false);
    expect([fotos.mock.calls.length, aLaVista()]).toEqual([1, [CON_QR, SIN_QR, VERTICAL]]);
  });

  it.each(["mandar", "historia", "bajar", "copiar"])("si ya se tocó %s no se cambia: la que se ve es la que se mandó", async (cual) => {
    navegador();
    const { llega, fotos } = await conSiluetas();
    await tocar(cual);
    await llega(true);
    expect([fotos.mock.calls.length, aLaVista()]).toEqual([1, [CON_QR, SIN_QR, VERTICAL]]);
  });

  it("si rehacerlas falla, queda la que estaba, con Mandar prendido y sin ningún error suelto", async () => {
    navegador();
    const sueltos: unknown[] = [], anotar = (e: unknown): void => void sueltos.push(e);
    process.on("unhandledRejection", anotar);
    try {
      const fotos = vi.fn().mockResolvedValueOnce(FOTOS).mockImplementation(() => { throw new Error("sin memoria"); });
      await abrir({ fotos, tarde: async () => true });
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 20));
      expect([fotos.mock.calls.length, sueltos, aLaVista(), b("mandar").disabled]).toEqual([2, [], [CON_QR, SIN_QR, VERTICAL], false]);
    } finally {
      process.off("unhandledRejection", anotar);
    }
  });

  it("tampoco si se toca mientras se rehace, ni con la pantalla cerrada", async () => {
    navegador();
    let salen: (f: Fotos) => void = () => undefined;
    const fotos = vi.fn().mockResolvedValueOnce(FOTOS).mockReturnValue(new Promise<Fotos>((r) => { salen = r; }));
    await abrir({ fotos, tarde: async () => true });
    expect(fotos).toHaveBeenCalledTimes(2);
    await tocar("mandar");
    salen(ENTERAS);
    await asentar();
    expect(aLaVista()).toEqual([CON_QR, SIN_QR, VERTICAL]);
    dlg().close();
    const otra = await conSiluetas(), direcciones = vi.spyOn(URL, "createObjectURL");
    dlg().close();
    await otra.llega(true);
    expect([otra.fotos.mock.calls.length, direcciones.mock.calls.length]).toEqual([1, 0]);
  });

  it("si se cierra mientras se rehacen, no se crea ninguna dirección que nadie va a soltar", async () => {
    navegador();
    let salen: (f: Fotos) => void = () => undefined;
    const fotos = vi.fn().mockResolvedValueOnce(FOTOS).mockReturnValue(new Promise<Fotos>((r) => { salen = r; }));
    await abrir({ fotos, tarde: async () => true });
    expect(fotos).toHaveBeenCalledTimes(2);
    const direcciones = vi.spyOn(URL, "createObjectURL");
    dlg().close();
    salen(ENTERAS);
    await asentar();
    expect(direcciones).not.toHaveBeenCalled();
  });
});
