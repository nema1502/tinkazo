// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { PerspectiveCamera, type Scene, type ShaderMaterial, type Mesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../webgl", () => ({ hasWebGL: () => true }));
// Con el mapa de sombras, como una PC en calidad alta: ahí el agua refleja también a las llamas.
vi.mock("../tres/caja", async (orig) => {
  const caja = await orig<typeof import("../tres/caja")>();
  return { ...caja, ajustesDeLaCaja: (dpr: number) => ({ ...caja.ajustesDeLaCaja(dpr), sombras: "mapa" }) };
});

import { huellaDeLaLista, pizarraDe } from "../../juntos/pizarra";
import { fotoDelLugar } from "../../juntos/mundo/fondo";
import { app, type Frozen, type Game } from "../../state";
import { datosDeLaEspera, datosDelEnlace, enlaceEspectador } from "../../ui/espectador-enlace";
import { arriboDe } from "../../ui/espera-viva/viaje/ruta";
import { claveNombre, fondoDe } from "../../ui/gamecard";
import { empezarLosPremios, juegoDelPremio, juegosParaElPremio, olvidarJuegosDeLosPremios, retomarElDeTodos } from "../../ui/juego-por-premio";
import { fotoDelJuego } from "../../ui/show/carta-juego";
import { vestirLaNoche } from "../../ui/show/ganaron";
import { JUNTOS, loJugado } from "../../ui/video/lo-jugado";
import { videosDe } from "../../ui/video/datos";
import { planosDe } from "../../video/tomas";
import { saleEnElVideo } from "../../video/trato";
import { loreFor } from "../lore";
import { delViaje, paraElViaje } from "../ediciones";
import { escucharAlJuego } from "../para-el-video";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import type { Geometria3D } from "./carrera-3d-mapa";
import { EDICION_SALAR } from "./carrera-salar-edicion";

/** El nombre del juego llega entero a todos lados, y la página que no lo conoce muestra la carrera de siempre. */
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", NOMBRES = ["Ana", "Beto", "Nora"];
const RONDA = { round: 1000, randomness: "ab".repeat(32), signature: "" };
const crudo = (hash: string): Record<string, unknown> => {
  const b64 = hash.replace("#espectador=", "").replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
};
/** Como lo arma la sala en la espera. */
const enlaceCon = (juego: Game): string => {
  const f = { names: NOMBRES, round: 1000, raffleId: 42n, prize: "" } as unknown as Frozen, d = datosDeLaEspera(f, { juego, ritmo: "normal", premios: 1, red: "testnet", contrato: CONTRATO });
  if (!d) throw new Error("sin enlace");
  return new URL(enlaceEspectador(d, "https://tinkazo.app")).hash;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.dataset.mundo = "1";
  olvidarJuegosDeLosPremios();
  app.game = "race";
});
afterEach(() => {
  escucharAlJuego(null);
  delete document.body.dataset.mundo;
  app.game = "race";
});

describe("al celular de quien mira", () => {
  it("por el enlace: llega la carrera de noche, y la página de antes lee la carrera", () => {
    const hash = enlaceCon("salar");
    expect(datosDelEnlace(hash)?.g).toBe("salar");
    // Lo que lee la página de antes, que no mira `s`.
    expect(crudo(hash)).toMatchObject({ v: 1, g: "race", s: "salar" });
    // Un enlace que se reescribe (los lugares, la corona) la conserva.
    const otra = datosDelEnlace(hash);
    expect(otra && datosDelEnlace(new URL(enlaceEspectador({ ...otra, f: 1 }, "https://tinkazo.app")).hash)).toMatchObject({ g: "salar", f: 1 });
  });

  it("con los demás juegos el enlace queda letra por letra como estaba", () => {
    for (const g of ["race", "sapo", "wheel"] as const) {
      expect(crudo(enlaceCon(g))).not.toHaveProperty("s");
      expect(datosDelEnlace(enlaceCon(g))?.g).toBe(g);
      expect(paraElViaje(g)).toEqual({ g });
    }
  });

  it("por la noche en vivo, igual", () => {
    const l = { i: "Hoja0001", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(NOMBRES) }, p = { x: "s", q: 3, w: 1, p: "normal", l, d: { r: 1000, net: "testnet", k: CONTRATO, i: "7" } };
    expect(paraElViaje("salar")).toEqual({ g: "race", s: "salar" });
    expect(pizarraDe({ ...p, ...paraElViaje("salar") })?.g).toBe("salar");
    expect(pizarraDe({ ...p, g: "race" })?.g).toBe("race");
  });

  it("una edición que esta página no conoce, o que no es de ese juego, cae en el juego", () => {
    for (const s of ["carnaval", "sapo", "constructor", "", 7, null, undefined]) expect(delViaje("race", s), String(s)).toBe("race");
    expect(delViaje("sapo", "salar")).toBe("sapo");
    expect(delViaje("race", "salar")).toBe("salar");
  });
});

describe("al recargar y al ver de nuevo", () => {
  it("lo que falta salir sigue con la carrera de noche, y no se ofrece sola en ningún premio", () => {
    app.game = "salar";
    const tres = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
    expect(empezarLosPremios(tres, 3, 10)).toBe("salar");
    expect(juegoDelPremio("Termo", { quedan: 9, todos: 10, premios: 3 })).toBe("salar");
    expect(retomarElDeTodos("salar", tres, 3, 10)).toBe("salar");
    expect(juegosParaElPremio({ quedan: 10, todos: 10 })).not.toContain("salar");
    for (const no of ["constructor", 3, null, undefined, "ledger"]) expect(retomarElDeTodos(no, tres, 3, 10), String(no)).toBeNull();
  });

  it("cuenta la historia de la carrera y llega a su mismo lugar de la espera", () => {
    for (const fin of ["0000", "0001", "0002", "0003"]) {
      const ronda = { ...RONDA, randomness: "ab".repeat(30) + fin };
      expect(loreFor("salar", ronda)).toEqual(loreFor("race", ronda));
    }
    expect(arriboDe("salar")).toBe(arriboDe("race"));
    expect(claveNombre("salar")).toBe("jgSalarN");
  });

  it("donde va la foto del juego va la suya, y existe", () => {
    const suya = "/juegos/mundo/salar.webp", portada = "/juegos/portada/salar-360";
    expect([fotoDelLugar("salar", true), fotoDelLugar("salar", false)]).toEqual([suya, suya]);
    expect([fondoDe("salar"), fotoDelJuego("salar"), fotoDelJuego("salar", true)]).toEqual([`${portada}.webp`, `${portada}.webp`, `${portada}-light.webp`]);
    for (const f of [suya, `${portada}.webp`, `${portada}-light.webp`]) expect(existsSync(resolve(process.cwd(), `public${f}`)), f).toBe(true);
    const raiz = document.createElement("div"), vestir = (juego: Game): string => {
      raiz.replaceChildren();
      vestirLaNoche(raiz, { juego, otros: [], turnos: false, muneco: () => null });
      return (raiz.querySelector(".sg-mundo") as HTMLElement).style.backgroundImage;
    };
    expect(vestir("salar")).toContain(suya);
    expect(vestir("salar")).not.toContain("portada");
    expect(vestir("race")).toContain("/juegos/portada/race.webp");
  });
});

describe("en el video", () => {
  it("sale la carrera de noche que vio la sala, también desde el comprobante", () => {
    localStorage.setItem("tinkazo.video.juegos", JSON.stringify([["1000:3", { [JUNTOS]: "salar" }]]));
    const [v] = videosDe({ evento: "", participantes: NOMBRES, ganan: [1], premio: "Termo", ronda: RONDA, oficial: false, jugado: loJugado(1000, 3) });
    expect([v?.sorteo.juego, v?.conJuego]).toEqual(["salar", true]);
    expect(saleEnElVideo("salar")).toBe(true);
  });

  it("se filma a las mismas horas que la carrera, sin ladear la cámara", () => {
    for (const vertical of [true, false]) {
      const j = { decisivo: 14.8, corona: 19.8 }, noche = planosDe("salar", j, vertical), siempre = planosDe("race", j, vertical);
      expect(noche.map((p) => [p.desde, p.dura, p.velocidad, p.nombres])).toEqual(siempre.map((p) => [p.desde, p.dura, p.velocidad, p.nombres]));
      for (const p of noche) expect([p.de?.cae ?? 0, p.a?.cae ?? 0]).toEqual([0, 0]);
      expect(siempre.some((p) => p.de?.cae)).toBe(true);
    }
  });

  it("el cielo se apoya en el horizonte de la cámara con la que se dibuja, y no en la del show", async () => {
    const PISTA = {
      w: 720, h: 1280, u: 1, F0: -70, Xs: 0, metaX: 3000, gateX: -900, y0: -100, y1: 100, carY0: -100, carY1: 100, carN: 3, zonas: [], pasoPostes: 150,
      conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620, rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [],
      bordeCorral: { arriba: -120, abajo: 120 }, bordeMeta: { arriba: -120, abajo: 120 }, bordePista: { arriba: -120, abajo: 120 }, altoLlama: 130,
    } as unknown as Geometria3D;
    const base = (e: Scene, cual = "uBase"): number => {
      let sale = NaN;
      e.traverse((o) => { if (o.userData.que === "agua") sale = ((o as Mesh).material as ShaderMaterial).uniforms[cual]!.value as number; });
      return sale;
    };
    const mirarHaciaAbajo = async (video: boolean): Promise<[number, number]> => {
      escucharAlJuego(video ? () => undefined : null);
      const { vista, frame } = await escenaDePrueba(PISTA, { nombres: NOMBRES, grupos: [[0, 1, 2]] }, EDICION_SALAR), escena = frame({ t: 8 }), antes = base(escena);
      const camara = escena.children.find((o): o is PerspectiveCamera => (o as { isCamera?: boolean }).isCamera === true)!;
      // Lo que hace el video justo antes de dibujar: otra cámara, al ras del piso y de frente al horizonte.
      camara.position.set(20, 1.5, 12);
      camara.lookAt(20, 1.5, -40);
      camara.updateMatrixWorld();
      escena.onBeforeRender(null as never, escena, camara, null as never, null as never, null as never);
      const despues = base(escena);
      // El espejo se mira antes de que el video mueva la cámara: ahí no va, y las luces se reflejan igual.
      expect(base(escena, "uHayEspejo")).toBe(video ? 0 : 1);
      vista.destruir();
      return [antes, despues];
    };
    const [show, delVideo] = await mirarHaciaAbajo(true);
    expect(delVideo).not.toBeCloseTo(show, 2);
    // Al ras del piso y derecho, el horizonte queda casi en el medio.
    expect(Math.abs(delVideo)).toBeLessThan(0.2);
    // En el show nadie mueve la cámara después: no hace nada de más.
    const [a, b] = await mirarHaciaAbajo(false);
    expect(b).toBe(a);
  });
});
