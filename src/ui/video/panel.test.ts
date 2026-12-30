// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// El diccionario entero, como en la herramienta: la pantalla de compartir lee sus textos de ahí.
import { setLang } from "../../i18n";
import { nombresCortos } from "../../video/letra";
import type { SorteoDelVideo } from "../../video/tipos";
import { abrirPantallaDeCompartir, type Canal, type Paquete, type ParaCompartir } from "../pantalla-compartir";
import type { Proof } from "../../protocol/proof";
import { videosDe, videosDelEvento } from "./datos";
import { crearFabrica, type Fabrica } from "./fabrica";
import { JUNTOS } from "./lo-jugado";
import { montarElVideo } from "./panel";
import { seGrabaEnVivo } from "./sonido-del-toque";
import { TEXTOS } from "./textos";

/**
 * Foto o Video en la pantalla de compartir: con un toque se arma, con otro se manda, y si no se puede, la foto sigue ahí.
 */

type Opciones = Parameters<NonNullable<Parameters<typeof crearFabrica>[0]>>[1];
const QR = "https://example.org/c/Abcd1234";
const LISTO: ParaCompartir = { mensaje: `Mirá cómo salió el sorteo\n${QR}`, soloEnlace: true, enlace: QR, qr: QR, archivo: "tinkazo-sorteo-4", nombres: 5, fotos: async () => ({ mandar: null, bajar: null, historia: null }) };
const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const uno = { evento: "", participantes: GENTE, ganan: [0], premio: "Termo", ronda: { round: 7, signature: "", randomness: "ab".repeat(32) }, oficial: true, jugado: { [JUNTOS]: "race" as const } };
const MP4 = new Blob(["un video"], { type: "video/mp4" });

let armados: { s: SorteoDelVideo; o: Opciones; ok: (b: Blob) => void; mal: () => void }[] = [], fabrica: Fabrica, bajadas: string[] = [], abiertas: string[] = [], canales: Canal[] = [], tactil = false, dejaAbrir = true;
const $ = <T extends HTMLElement>(sel: string): T => document.querySelector(sel) as T;
const boton = (dice: string): HTMLButtonElement => {
  const b = [...document.querySelectorAll<HTMLButtonElement>(".cmp-dlg button, .vd-burbuja")].find((x) => x.closest("[hidden], .pco-en-video .pco-lado") === null && (x.textContent === dice || x.getAttribute("aria-label") === dice));
  if (!b) throw new Error(`no está el botón ${dice}`);
  return b;
};
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function abrir(s: Partial<typeof uno> = {}, mas: Partial<Paquete> = {}, listo: Partial<ParaCompartir> = {}, plazo?: number): Promise<void> {
  abrirPantallaDeCompartir({
    titulo: "Compartir", preparar: async () => ({ ...LISTO, ...listo }), alCompartir: (c) => void canales.push(c),
    video: Promise.resolve((p) => montarElVideo(p, videosDe({ ...uno, ...s }), fabrica, plazo)), ...mas,
  }, "es");
  await calma();
}

beforeEach(() => {
  armados = [];
  bajadas = [];
  abiertas = [];
  canales = [];
  tactil = false;
  dejaAbrir = true;
  setLang("es");
  fabrica = crearFabrica((s, o) => new Promise((ok, mal) => {
    armados.push({ s, o, ok: (archivo) => ok({ archivo }), mal: () => mal(new Error("no salió")) });
    o.senal.addEventListener("abort", () => mal(o.senal.reason));
  }));
  document.body.innerHTML = "";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && tactil, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("open", (url: string) => (abiertas.push(url), dejaAbrir ? {} : null));
  URL.createObjectURL = (b) => `blob:${(b as File).name ?? "video"}`;
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    bajadas.push(this.download);
  });
  HTMLMediaElement.prototype.play = async () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  fabrica.dejar();
  document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("con un toque se arma", () => {
  it("se abre en la foto y no arma nada hasta que tocan Video", async () => {
    await abrir();
    expect(boton("Foto").getAttribute("aria-pressed")).toBe("true");
    expect(armados).toHaveLength(0);
    boton("Video").click();
    await calma();
    expect(armados).toHaveLength(1);
    expect(armados[0]?.s).toMatchObject({ enlace: QR, idioma: "es", juego: "race", ganaron: [{ persona: 0, premio: "Termo" }] });
    // En la compu, acostado.
    expect(armados[0]?.o.forma).toBe("horizontal");
    expect($(".vd-panel").dataset.como).toBe("armando");
    expect($(".vd-dice").textContent).toBe("Armando tu video");
    expect(document.querySelectorAll(".vd-gana svg").length).toBeGreaterThan(0);
  });

  it("en el celular va parado, y desde el botón Video se abre ya armándose", async () => {
    tactil = true;
    await abrir({}, { alAbrir: "video" });
    await calma();
    expect($(".cmp-dlg").classList.contains("pco-en-video")).toBe(true);
    expect(armados[0]?.o.forma).toBe("vertical");
  });

  it("con varios premios sale el de todos, y tocar a una persona arma el suyo", async () => {
    await abrir({ ganan: [2, 0], premio: "1.er premio: Bici, 2.º premio: Termo" }, { alAbrir: "video" });
    await calma();
    expect(armados[0]?.s.ganaron).toHaveLength(2);
    boton("Carla Soto, Bici").click();
    await calma();
    expect(armados[0]?.o.senal.aborted).toBe(true);
    expect(armados[1]?.s.ganaron).toEqual([{ persona: 2, premio: "Bici" }]);
  });

  it("con nombres largos, cada uno se elige por el nombre corto con que sale en el video", async () => {
    const gente = ["María de los Ángeles Fernández Villarroel 1", "Juan Sebastián Gutiérrez de la Fuente 2", "Juan Sebastián Gutiérrez de la Fuente 3", "Eva Nina"];
    await abrir({ participantes: gente, ganan: [1, 2, 0], premio: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" }, { alAbrir: "video" });
    await calma();
    const dicen = [...document.querySelectorAll(".vd-cual span")].map((s) => s.textContent);
    expect(dicen).toHaveLength(4);
    for (const d of dicen.slice(1)) expect(nombresCortos(gente)).toContain(d);
    expect(new Set(dicen).size).toBe(4);
    expect(boton("Juan Sebastián Gutiérrez de la Fuente 2, Bici")).toBeTruthy();
  });

  it("lo que muestra el enlace se lee antes de mandarlo, como en la foto", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    expect($(".vd-panel .pco-ve").textContent).toContain("5");
  });

  it("sin un enlace que entre en el QR no hay video: queda la foto sola", async () => {
    await abrir({}, {}, { qr: "" });
    expect(document.querySelector(".vd-que, .vd-panel")).toBeNull();
    expect($(".cmp-dlg").className).toBe("cmp-dlg");
  });
});

describe("si el enlace corto no salió", () => {
  const largo = `https://example.org/verificar.html#${"x".repeat(400)}`;

  it("quien abrió en la foto no ve un Video que no puede salir", async () => {
    await abrir({}, {}, { qr: largo });
    expect(document.querySelector(".vd-que")).toBeNull();
  });

  it("a quien tocó Video se lo dice, y probar otra vez vuelve a pedir el enlace", async () => {
    const preparar = vi.fn(async () => ({ ...LISTO, qr: preparar.mock.calls.length > 1 ? QR : largo }));
    await abrir({}, { alAbrir: "video", preparar });
    await calma();
    expect($(".vd-dice").textContent).toBe(TEXTOS.es.sinEnlace);
    expect(armados).toHaveLength(0);
    boton("Probar otra vez").click();
    await calma();
    await calma();
    expect(armados).toHaveLength(1);
  });

  it("si no hay ninguno para el QR también lo dice, y el enlace se manda con un toque", async () => {
    await abrir({}, { alAbrir: "video" }, { qr: "" });
    await calma();
    expect($<HTMLElement>(".vd-panel").hidden).toBe(false);
    expect($(".vd-dice").textContent).toBe(TEXTOS.es.sinEnlace);
    boton("Mandar el enlace").click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
  });

  it("si no se pudo preparar nada, no ofrece una foto que no está: solo probar otra vez", async () => {
    const preparar = vi.fn(async () => {
      if (preparar.mock.calls.length < 2) throw new Error("sin red");
      return LISTO;
    });
    await abrir({}, { alAbrir: "video", preparar });
    await calma();
    expect([...document.querySelectorAll(".vd-acciones button")].map((b) => b.textContent)).toEqual(["Probar otra vez"]);
    boton("Probar otra vez").click();
    await calma();
    await calma();
    expect(armados).toHaveLength(1);
  });

  it("mientras el enlace no está dice que se prepara, sin avance ni nada que dejar por atrás", async () => {
    let llega: (l: ParaCompartir) => void = () => undefined;
    await abrir({}, { alAbrir: "video", preparar: () => new Promise((ok) => (llega = ok)) });
    expect($(".vd-panel").dataset.como).toBe("preparando");
    expect($(".vd-dice").textContent).toBe(TEXTOS.es.preparando);
    expect($(".vd-tira").hasAttribute("inert")).toBe(true);
    expect([...document.querySelectorAll(".vd-acciones button")].map((b) => b.textContent)).toEqual(["Cancelar"]);
    llega(LISTO);
    await calma();
    expect($(".vd-dice").textContent).toBe(TEXTOS.es.armando);
    expect($(".vd-tira").hasAttribute("inert")).toBe(false);
    expect(armados).toHaveLength(1);
  });

  it("si el enlace no llega nunca no se queda esperando, y si llega tarde el video se arma igual", async () => {
    let llega: (l: ParaCompartir) => void = () => undefined;
    await abrir({}, { alAbrir: "video", preparar: () => new Promise((ok) => (llega = ok)) }, {}, 5);
    await vi.waitFor(() => expect($(".vd-dice").textContent).toBe(TEXTOS.es.sinEnlace));
    expect(boton("Probar otra vez")).toBeTruthy();
    llega(LISTO);
    await calma();
    expect($(".vd-panel").dataset.como).toBe("armando");
    expect(armados).toHaveLength(1);
  });

  it("si se cerró antes de que llegue el enlace, no se arma un video que nadie espera", async () => {
    let llega: (l: ParaCompartir) => void = () => undefined;
    await abrir({}, { alAbrir: "video", preparar: () => new Promise((ok) => (llega = ok)) });
    $<HTMLDialogElement>("dialog").close();
    llega(LISTO);
    await calma();
    expect(armados).toHaveLength(0);
    expect(document.querySelector(".vd-burbuja")).toBeNull();
  });
});

describe("mientras se arma", () => {
  it("cancelar lo deja y vuelve a la foto", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Cancelar").click();
    expect(armados[0]?.o.senal.aborted).toBe(true);
    expect($<HTMLElement>(".vd-panel").hidden).toBe(true);
    expect(boton("Foto").getAttribute("aria-pressed")).toBe("true");
  });

  it("al seguir en la página se sigue armando, la burbuja avisa, y tocarla vuelve con el video listo", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Seguir en la página").click();
    await calma();
    expect(document.querySelector("dialog")).toBeNull();
    expect(boton(TEXTOS.es.burbuja)).toBeTruthy();
    armados[0]?.ok(MP4);
    await calma();
    boton(TEXTOS.es.burbujaLista).click();
    await calma();
    await calma();
    expect(document.querySelector(".vd-burbuja")).toBeNull();
    expect($(".vd-panel").dataset.como).toBe("listo");
    expect(armados).toHaveLength(1);
  });

  it("otro sorteo se lleva la burbuja: en ese momento no queda nada encima", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Seguir en la página").click();
    document.dispatchEvent(new Event("tinkazo:en-marcha"));
    expect(document.querySelector(".vd-burbuja")).toBeNull();
  });

  it("quien volvió a la foto y cierra ya no lo espera: se deja de armar y no queda ninguna burbuja", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Foto").click();
    // Ir a ver la foto y volver no pierde lo que ya salió.
    boton("Video").click();
    expect(armados[0]?.o.senal.aborted).toBe(false);
    boton("Foto").click();
    $<HTMLDialogElement>("dialog").close();
    expect(armados[0]?.o.senal.aborted).toBe(true);
    expect(document.querySelector(".vd-burbuja")).toBeNull();
  });

  it("si se deja desde afuera con la pantalla abierta, vuelve a la foto: no queda esperando un video que nadie arma", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    fabrica.dejar();
    expect($<HTMLElement>(".vd-panel").hidden).toBe(true);
    expect(boton("Foto").getAttribute("aria-pressed")).toBe("true");
    boton("Video").click();
    await calma();
    expect(armados).toHaveLength(2);
    expect($(".vd-panel").dataset.como).toBe("armando");
  });

  it("si no sale, lo dice, el enlace se manda con un toque y se puede probar otra vez", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    armados[0]?.mal();
    await calma();
    expect($(".vd-dice").textContent).toBe("El video no salió");
    boton("Probar otra vez").click();
    await calma();
    expect(armados).toHaveLength(2);
    armados[1]?.mal();
    await calma();
    boton("Mandar el enlace").click();
    expect($<HTMLElement>(".vd-panel").hidden).toBe(true);
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(canales).toEqual(["whatsapp"]);
  });
});

describe("volver a la pantalla con un video a medias", () => {
  const DOS = { ganan: [2, 0], premio: "1.er premio: Gorra, 2.º premio: Taza" };
  const cerrar = (): void => $<HTMLDialogElement>("dialog").close();

  it("tocar la burbuja vuelve al video de quien se había elegido, sin cortarlo ni armar el de todos", async () => {
    await abrir(DOS, { alAbrir: "video" });
    await calma();
    boton("Carla Soto, Gorra").click();
    await calma();
    boton("Seguir en la página").click();
    boton(TEXTOS.es.burbuja).click();
    await calma();
    await calma();
    expect(boton("Carla Soto, Gorra").getAttribute("aria-pressed")).toBe("true");
    expect(armados).toHaveLength(2);
    expect(armados[1]?.o.senal.aborted).toBe(false);
    armados[1]?.ok(MP4);
    await calma();
    expect($(".vd-panel").dataset.como).toBe("listo");
  });

  it("abrir Compartir para mandar la foto no lo toca: sigue armándose, con su burbuja", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Seguir en la página").click();
    await abrir();
    cerrar();
    expect(armados[0]?.o.senal.aborted).toBe(false);
    expect(document.querySelectorAll(".vd-burbuja")).toHaveLength(1);
    // Tampoco desde otro sorteo.
    await abrir({ ganan: [3] });
    cerrar();
    expect(armados[0]?.o.senal.aborted).toBe(false);
    expect(document.querySelectorAll(".vd-burbuja")).toHaveLength(1);
    // Y al entrar a Video la burbuja se va, porque ya se lo está mirando.
    await abrir();
    boton("Video").click();
    expect(document.querySelector(".vd-burbuja")).toBeNull();
    expect(armados).toHaveLength(1);
  });

  it("cancelar uno que todavía espera su enlace no corta el de otro sorteo", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Seguir en la página").click();
    await abrir({ ganan: [3] }, { alAbrir: "video", preparar: () => new Promise(() => undefined) });
    boton("Cancelar").click();
    cerrar();
    expect(armados[0]?.o.senal.aborted).toBe(false);
    expect(document.querySelectorAll(".vd-burbuja")).toHaveLength(1);
  });
});

describe("con el video ya hecho", () => {
  /** Lo que se ve: el video o la foto. */
  const enVideo = (): boolean => $(".cmp-dlg").classList.contains("pco-en-video");
  const hacerlo = async (): Promise<void> => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    armados[0]?.ok(MP4);
    await calma();
    $<HTMLDialogElement>("dialog").close();
  };

  it("Compartir se abre en el video, que es lo que acompaña al mensaje, y no lo arma de nuevo", async () => {
    await hacerlo();
    await abrir();
    await calma();
    expect([enVideo(), $(".vd-panel").dataset.como, armados.length]).toEqual([true, "listo", 1]);
    expect(document.activeElement).toBe(boton("Mandar"));
    boton("Mandar").click();
    expect(bajadas).toEqual(["tinkazo-sorteo-4-video-horizontal.mp4"]);
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(decodeURIComponent(abiertas[0] ?? "")).toContain("Mirá cómo salió el sorteo");
    // La foto sigue a un toque.
    boton("Foto").click();
    expect(enVideo()).toBe(false);
  });

  it("mientras el enlace no llega, Mandar está apagado. Cuando llega se prende, con el foco en él", async () => {
    await hacerlo();
    let llega = (): void => undefined;
    await abrir({}, { preparar: () => new Promise((ok) => (llega = () => ok(LISTO))) });
    expect([enVideo(), boton("Mandar").disabled]).toEqual([true, true]);
    llega();
    await calma();
    expect(boton("Mandar").disabled).toBe(false);
    expect(document.activeElement).toBe(boton("Mandar"));
    boton("Mandar").click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
  });

  it("el de otro sorteo no cuenta: se abre en la foto", async () => {
    await hacerlo();
    await abrir({ ganan: [3] });
    expect(enVideo()).toBe(false);
  });

  it("con la foto ya a la vista no se cambia la pantalla debajo del dedo", async () => {
    await hacerlo();
    let llega = (): void => undefined;
    const video = new Promise<NonNullable<Awaited<NonNullable<Paquete["video"]>>>>((ok) => (llega = () => ok((p) => montarElVideo(p, videosDe(uno), fabrica))));
    await abrir({}, { video });
    llega();
    await calma();
    expect(document.querySelector(".vd-que")).not.toBeNull();
    expect(enVideo()).toBe(false);
  });
});

describe("en el iPhone que graba el video en vivo", () => {
  const abiertos: { state: string }[] = [];
  beforeEach(() => {
    abiertos.length = 0;
    vi.stubGlobal("AudioContext", class {
      state = "suspended";
      resume = async (): Promise<void> => void (this.state = "running");
      close = async (): Promise<void> => void (this.state = "closed");
      constructor() { abiertos.push(this); }
    });
    seGrabaEnVivo(true);
  });
  afterEach(() => seGrabaEnVivo(false));

  it("el sonido se abre en el mismo toque de Video, aunque el enlace llegue después", async () => {
    let llega: (l: ParaCompartir) => void = () => undefined;
    await abrir({}, { preparar: () => new Promise((ok) => (llega = ok)) });
    boton("Video").click();
    // Sin esperar nada: un toque vencido no lo prende.
    expect(abiertos).toHaveLength(1);
    llega(LISTO);
    await calma();
    expect(armados[0]?.o.contexto).toBe(abiertos[0]);
    boton("Vertical").click();
    expect(abiertos).toHaveLength(2);
    $<HTMLDialogElement>("dialog").close();
  });

  it("si se cierra sin armar nada, el sonido no queda abierto", async () => {
    await abrir({}, { preparar: () => new Promise(() => undefined) });
    boton("Video").click();
    $<HTMLDialogElement>("dialog").close();
    expect(abiertos.map((c) => c.state)).toEqual(["closed"]);
  });

  it("al probar otra vez sin enlace, el que abrió ese toque sirve en la pantalla que vuelve", async () => {
    const preparar = vi.fn(async () => ({ ...LISTO, qr: preparar.mock.calls.length > 1 ? QR : "" }));
    await abrir({}, { alAbrir: "video", preparar });
    await calma();
    boton("Probar otra vez").click();
    await calma();
    await calma();
    expect(armados[0]?.o.contexto).toBe(abiertos[0]);
    expect(abiertos[0]?.state).toBe("running");
  });
});

describe("con el teclado", () => {
  it("Foto o Video se recorre antes que la foto y sus botones, como se ve", async () => {
    await abrir();
    const partes = [...($(".pco-caja").children as unknown as Iterable<HTMLElement>)].map((e) => e.classList[0]);
    expect(partes.indexOf("vd-que")).toBe(partes.indexOf("pco-x") + 1);
    expect(partes.indexOf("vd-que")).toBeLessThan(partes.indexOf("pco-foto"));
    expect(partes.indexOf("vd-panel")).toBeGreaterThan(partes.indexOf("pco-lado"));
  });

  it("al abrir en Video el foco va a Video, y con el video listo pasa a Mandar", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    expect(document.activeElement?.textContent).toBe("Video");
    armados[0]?.ok(MP4);
    await calma();
    expect(document.activeElement?.textContent).toBe("Mandar");
    expect(document.activeElement?.closest(".vd-panel")).not.toBeNull();
  });

  it("si la persona ya estaba en otro botón, no se lo saca", async () => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    boton("Horizontal").focus();
    armados[0]?.ok(MP4);
    await calma();
    expect(document.activeElement?.textContent).toBe("Horizontal");
  });
});

describe("en un evento con varias listas", () => {
  it("quien ganó dos premios tiene dos botones distintos, y cada video baja con su nombre", async () => {
    await abrir({ ganan: [2, 2], premio: "1.er premio: Bici, 2.º premio: Termo" }, { alAbrir: "video" });
    await calma();
    const suyos = [...document.querySelectorAll<HTMLButtonElement>(".vd-cual")].slice(1);
    expect(suyos.map((b) => b.textContent)).toEqual(["Carla Soto, Bici", "Carla Soto, Termo"]);
    for (const b of suyos) {
      b.click();
      await calma();
      armados.at(-1)?.ok(MP4);
      await calma();
      boton("Bajar").click();
    }
    expect(bajadas.map((n) => n.replace("-horizontal", ""))).toEqual(["tinkazo-sorteo-4-video-1.mp4", "tinkazo-sorteo-4-video-2.mp4"]);
  });

  it("del premio que levanta quien festeja no se ven los ojos cerrados, que están debajo de su dibujo", async () => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync("src/premios-vivos/premios-vivos.css", "utf8") + readFileSync("src/ui/video/video.css", "utf8");
    document.head.append(hoja);
    await abrir({}, { alAbrir: "video" });
    await calma();
    expect(getComputedStyle($(".vd-cosa > svg")).overflow).toBe("hidden");
    hoja.remove();
  });

  it("dos personas con el mismo nombre corto se distinguen en De quién", async () => {
    const [una, otra] = ["Ana María Paz Soto", "Ana Lucía Paz Vera"], de = (names: string[], round: number, gano: string): Proof & { ganadores: string[] } => ({ v: 2, names, round, prize: "Termo", signature: "83".repeat(48), net: "mainnet", id: "4", contract: "C", ganadores: [gano] });
    const evento = [de([una, "Beto Ríos"], 7, una), de([otra, "Carla Soto"], 9, otra)], posibles = videosDelEvento("Fiesta", evento, () => ({ mostrar: (l) => l, personas: 2 }));
    await abrir({}, { alAbrir: "video", video: Promise.resolve((p) => montarElVideo(p, posibles, fabrica)) });
    const dicen = [...document.querySelectorAll(".vd-cual span")].map((s) => s.textContent);
    expect(dicen).toHaveLength(3);
    expect(new Set(dicen).size).toBe(3);
  });
});

describe("con otro se manda", () => {
  const listo = async (): Promise<void> => {
    await abrir({}, { alAbrir: "video" });
    await calma();
    armados[0]?.ok(MP4);
    await calma();
  };

  it("en el celular, la hoja del teléfono con el video y el mensaje", async () => {
    tactil = true;
    const share = vi.fn(async (_d: ShareData) => undefined);
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { share, canShare: () => true }));
    await listo();
    boton("Mandar").click();
    await calma();
    const d = share.mock.calls[0]?.[0];
    expect([d?.text, d?.files?.[0]?.name, d?.files?.[0]?.type]).toEqual([LISTO.mensaje, "tinkazo-sorteo-4-video.mp4", "video/mp4"]);
    expect(canales).toEqual(["native"]);
    expect([bajadas, abiertas]).toEqual([[], []]);
  });

  it("si la hoja no avisa que se cerró, al volver a la página los botones siguen andando", async () => {
    tactil = true;
    const share = vi.fn((_d: ShareData) => new Promise<void>(() => undefined));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { share, canShare: () => true }));
    await listo();
    boton("Mandar").click();
    await calma();
    boton("Mandar").click();
    expect(share).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    boton("Mandar").click();
    expect(share).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event("visibilitychange"));
    boton("Horizontal").click();
    expect(boton("Horizontal").getAttribute("aria-pressed")).toBe("true");
  });

  it("en la compu lo baja, lo dice y abre WhatsApp con el mensaje escrito", async () => {
    await listo();
    boton("Mandar").click();
    expect(bajadas).toEqual(["tinkazo-sorteo-4-video-horizontal.mp4"]);
    expect($(".vd-dice").textContent).toBe("Ya se bajó. Adjuntalo en el chat");
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(new URL(abiertas[0] ?? "").searchParams.get("text")).toBe(LISTO.mensaje);
    expect(canales).toEqual(["whatsapp"]);
  });

  it("si el navegador no deja abrir WhatsApp, el botón pasa a abrirlo, sin bajar el video otra vez", async () => {
    dejaAbrir = false;
    await listo();
    boton("Mandar").click();
    await vi.waitFor(() => expect(boton("Abrir WhatsApp")).toBeTruthy());
    dejaAbrir = true;
    boton("Abrir WhatsApp").click();
    await calma();
    expect(abiertas).toHaveLength(2);
    expect(bajadas).toHaveLength(1);
    expect(boton("Mandar")).toBeTruthy();
  });

  it("se ve ahí mismo, sin sonido hasta que lo piden, y se baja", async () => {
    await listo();
    const v = $<HTMLVideoElement>(".vd-cine video");
    expect([v.muted, v.loop]).toEqual([true, true]);
    // Sonido se llama siempre igual, y dice si está prendido.
    const voz = boton("Sonido");
    expect(voz.getAttribute("aria-pressed")).toBe("false");
    voz.click();
    expect([v.muted, voz.getAttribute("aria-pressed"), voz.getAttribute("aria-label")]).toEqual([false, "true", "Sonido"]);
    voz.click();
    expect([v.muted, voz.getAttribute("aria-pressed")]).toEqual([true, "false"]);
    boton("Bajar").click();
    expect(bajadas).toEqual(["tinkazo-sorteo-4-video-horizontal.mp4"]);
  });
});

describe("lo que se lee", () => {
  it("está en los dos idiomas, y en los dos sin los signos que no van", () => {
    expect(Object.keys(TEXTOS.en)).toEqual(Object.keys(TEXTOS.es));
    for (const x of Object.values(TEXTOS.en)) expect(x).toMatch(/^[\x20-\x7e]+$/);
    for (const x of [...Object.values(TEXTOS.es), ...Object.values(TEXTOS.en)]) expect(x).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2192]/);
  });
});

describe("con poca altura o con zoom", () => {
  it("los mandos arrancan debajo de Foto o Video y nunca se desbordan hacia arriba", () => {
    const css = readFileSync("src/ui/video/video.css", "utf8"), desde = css.indexOf("@media (min-width: 560px) and (max-height: 520px), (min-width: 641px) and (max-height: 700px) {"), bloque = css.slice(desde, css.indexOf("\n}\n", desde));
    expect(desde).toBeGreaterThan(0);
    // Lo que no sabe de `safe` se queda con `start`: centrado, lo que no entra se mete detrás de Foto o Video.
    expect(bloque).toMatch(/\.vd-mandos \{ align-self: start; align-self: safe center;/);
    expect(bloque).toMatch(/\.pco-mandar ~ \.vd-tono\) \{ grid-column: auto;/);
  });
});
