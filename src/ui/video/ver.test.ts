// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineaDePrueba } from "../../campana/cuentas-de-prueba";
import { setLang } from "../../idioma";
import type { Logo } from "../../logo";
import type { SorteoDelEvento } from "../../protocol/evento";
import type { SorteoDeOtraParte } from "../../protocol/noche";
import type { Revision } from "../../protocol/verificacion";

/** Ver el video, al lado de Compartir: qué sorteos lo tienen, y que no pese ni aparezca donde no va. */

const h = vi.hoisted(() => ({ puede: true, evento: vi.fn(), sorteo: vi.fn(), bajo: 0 }));
vi.mock("../../video-camino", async (de) => {
  h.bajo++;
  return { ...(await de<object>()), caminoDelVideo: async () => (h.puede ? "codificador" : null) };
});
vi.mock("../compartir", () => ({ compartirEvento: h.evento, compartirSorteo: h.sorteo }));

const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const SORTEO = { names: GENTE, ganadores: ["Ana Paz"], prize: "Termo" };
const DEL_EVENTO = { v: 2, round: 7, signature: "83".repeat(48), ...SORTEO } as SorteoDelEvento;
const calma = async (): Promise<void> => {
  await vi.dynamicImportSettled();
  await new Promise((r) => setTimeout(r, 0));
};
const videos = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("[data-ver-video]")];

let aLaVista: (() => void)[] = [];
beforeEach(() => {
  vi.resetModules();
  Object.assign(h, { puede: true, bajo: 0 });
  h.evento.mockReset();
  h.sorteo.mockReset();
  aLaVista = [];
  setLang("es");
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly fn: (v: { isIntersecting: boolean }[]) => void) {}
    observe(): void {
      aLaVista.push(() => this.fn([{ isIntersecting: true }]));
    }
    disconnect(): void {}
  });
  document.body.innerHTML = `<div id="caja"><button class="primary mini" type="button" data-principal data-compartir="0">Compartir</button><button class="ghost mini" type="button" data-compartir="1">Compartir</button></div>`;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("qué sorteos tienen video", () => {
  it("uno con nombres sí. Los turnos, el Amigo secreto, uno sin sello y una lista de cuentas o de códigos, no", async () => {
    const { tieneVideo } = await import("./ver");
    expect(tieneVideo(SORTEO)).toBe(true);
    expect(tieneVideo({ ...SORTEO, ganadores: [] })).toBe(false);
    expect(tieneVideo({ ...SORTEO, ganadores: ["Nora"] })).toBe(false);
    expect(tieneVideo({ ...SORTEO, ganadores: GENTE, prize: "Turnos" })).toBe(false);
    expect(tieneVideo({ ...SORTEO, ganadores: GENTE, prize: "Amigo secreto" })).toBe(false);
    expect(tieneVideo({ ...SORTEO, sinSello: true } as typeof SORTEO)).toBe(false);
    const lineas = [lineaDePrueba(1), lineaDePrueba(2)];
    expect(tieneVideo({ ...SORTEO, names: lineas, ganadores: lineas.slice(0, 1) })).toBe(false);
  });
});

describe("en una lista", () => {
  it("baja recién con la lista a la vista, y lleva los datos del Compartir de al lado", async () => {
    const { ponerVerElVideo } = await import("./puerta"), caja = document.getElementById("caja") as HTMLElement;
    ponerVerElVideo(caja, "[data-compartir]", (b) => (b.dataset.compartir === "0" ? [SORTEO] : [{ ...SORTEO, ganadores: [] }]));
    await calma();
    expect([h.bajo, videos().length]).toEqual([0, 0]);
    aLaVista[0]?.();
    await calma();
    const [b, ...mas] = videos();
    expect(mas).toEqual([]);
    expect([b?.textContent, b?.dataset.compartir, b?.className, b?.previousElementSibling?.className]).toEqual(["Ver el video", "0", "mini ghost vd-ver", "primary mini"]);
    // Compartir sigue siendo el único principal.
    expect(b && "principal" in b.dataset).toBe(false);
    // Ya bajado, la lista que se vuelve a pintar lo trae en el mismo paso, y una sola vez.
    ponerVerElVideo(caja, "[data-compartir]", () => [SORTEO]);
    ponerVerElVideo(caja, "[data-compartir]", () => [SORTEO]);
    expect(videos()).toHaveLength(2);
  });

  it("donde el aparato no puede, no aparece nada", async () => {
    h.puede = false;
    const { ponerVerElVideo } = await import("./puerta");
    ponerVerElVideo(document.getElementById("caja") as HTMLElement, "[data-compartir]", () => [SORTEO]);
    aLaVista[0]?.();
    await calma();
    expect(videos()).toEqual([]);
  });

  /** Una hoja de estilos de esa parte que falló: queda en la página sin nada adentro, y el cargador no la vuelve a pedir. */
  const hojaCaida = (): HTMLLinkElement => {
    document.head.innerHTML = '<link rel="stylesheet" href="/video.css">';
    const hoja = document.querySelector("link") as HTMLLinkElement;
    return hoja;
  };

  it("si una hoja de estilos del video falló, se vuelve a pedir y la pantalla la espera: no queda sin estilos", async () => {
    vi.doMock("./modulo", () => ({ soy: "la pantalla" }));
    const { bajarElVideo } = await import("./puerta"), caida = hojaCaida(), llego = vi.fn();
    caida.dispatchEvent(new Event("error"));
    void bajarElVideo()?.then(llego);
    await calma();
    const otra = document.querySelector("link") as HTMLLinkElement;
    expect(otra).not.toBe(caida);
    expect(llego).not.toHaveBeenCalled();
    // Falla otra vez: se prueba de nuevo ahí mismo, y sin ella la pantalla no se da por bajada.
    otra.dispatchEvent(new Event("error"));
    await calma();
    expect(llego).not.toHaveBeenCalled();
    document.querySelector("link")?.dispatchEvent(new Event("load"));
    await calma();
    expect(llego).toHaveBeenCalledOnce();
    vi.doUnmock("./modulo");
    document.head.innerHTML = "";
  });

  it("el botón de una lista tampoco sale sin sus estilos", async () => {
    const { ponerVerElVideo } = await import("./puerta"), caida = hojaCaida();
    ponerVerElVideo(document.getElementById("caja") as HTMLElement, "[data-compartir]", () => [SORTEO]);
    caida.dispatchEvent(new Event("error"));
    aLaVista[0]?.();
    await calma();
    expect(videos()).toEqual([]);
    document.querySelector("link")?.dispatchEvent(new Event("load"));
    await calma();
    expect(videos()).toHaveLength(2);
    document.head.innerHTML = "";
  });

  it("apagado, ni siquiera mira", async () => {
    vi.stubEnv("VITE_VIDEO_DESCARGA", "0");
    const { ponerVerElVideo } = await import("./puerta");
    ponerVerElVideo(document.getElementById("caja") as HTMLElement, "[data-compartir]", () => [SORTEO]);
    expect(aLaVista).toEqual([]);
  });
});

describe("en las páginas que abre cualquiera", () => {
  const pagina = (): HTMLElement => {
    document.body.innerHTML = `<div class="verdict" id="veredicto"><p>Cuadra</p></div><section><button class="primary s-tecla" id="ev-compartir" type="button"><span>Mandar</span></button><button id="ev-copiar">Copiar</button></section>`;
    return document.getElementById("ev-compartir") as HTMLElement;
  };
  const veredicto = (): HTMLElement => document.getElementById("veredicto") as HTMLElement;
  /** El lugar que la página guarda con el veredicto, antes de que baje el botón. */
  const lugar = async (donde: HTMLElement = veredicto()): Promise<HTMLElement> => (await import("./lugar")).guardarElLugar(donde);

  /** Lo que se comprobó de un sorteo libre, donde el enlace es la única fuente, o de uno con su sello. */
  const visto = (s: SorteoDelEvento = DEL_EVENTO, r: object = {}): { s: SorteoDelEvento; r: Revision } => ({ s, r: { ancla: { tipo: "libre" }, firma: s.signature ?? null, registro: null, historial: null, fuente: "estado", ...r } as unknown as Revision });

  it("en la del evento, un toque abre el video de la noche con el nombre que se lee", async () => {
    const { ofrecerEnElEvento } = await import("./en-las-paginas");
    const compartir = pagina(), barra = compartir.parentElement as HTMLElement, antes = [...barra.children];
    history.replaceState(null, "", "/evento.html?o=short#rFIESTA");
    const logo = { t: "image/webp", b: "AAAA" } as unknown as Logo, otras = [{ contract: "C1", id: "4" }] as SorteoDeOtraParte[];
    await ofrecerEnElEvento(compartir, await lugar(), [visto()], () => "Fiesta", { logo, otras });
    const [b] = videos();
    expect([b?.id, b?.textContent, b?.className]).toEqual(["", "Ver el video", "s-boton ghost vd-ver"]);
    // Va al final del veredicto: la barra de Compartir queda como estaba, porque el botón llega cuando alguien ya la puede estar tocando.
    expect(veredicto().lastElementChild?.firstElementChild).toBe(b);
    expect([...barra.children]).toEqual(antes);
    b?.click();
    await calma();
    // El mismo enlace que manda Compartir, con el logo de quien organiza y lo que dice de las otras partes.
    expect(h.evento).toHaveBeenCalledWith("Fiesta", [DEL_EVENTO], "es", logo, "video", { enlace: `${location.origin}/evento.html#rFIESTA`, otras, sinNombre: true });
    expect([b?.textContent, b?.hasAttribute("aria-busy")]).toEqual(["Ver el video", false]);
  });

  it("con el premio o la fecha del enlace cambiados a mano, no manda ese enlace: arma otro con lo del sello", async () => {
    const { ofrecerEnElEvento } = await import("./en-las-paginas"), mandado = async (delEnlace: object, sello: object): Promise<unknown> => {
      const compartir = pagina();
      h.evento.mockReset();
      await ofrecerEnElEvento(compartir, await lugar(), [visto({ ...DEL_EVENTO, ...delEnlace } as SorteoDelEvento, { ancla: { tipo: "oficial" }, registro: { sello } })], () => "Fiesta");
      videos()[0]?.click();
      await calma();
      return (h.evento.mock.calls[0]?.[5] as { enlace?: string }).enlace;
    };
    expect(await mandado({ prize: "Un auto 0 km", sealedAt: 9_000 }, { meta: "Termo", sealedAt: 9_000 })).toBeUndefined();
    expect(await mandado({ prize: "Termo", sealedAt: 90_000 }, { meta: "Termo", sealedAt: 9_000 })).toBeUndefined();
    // Los dos relojes nunca marcan justo lo mismo.
    expect(await mandado({ prize: "Termo", sealedAt: 9_004 }, { meta: "Termo", sealedAt: 9_000 })).toContain("/evento.html#");
  });

  it("si la pantalla no baja, lo dice al lado del botón, y tocar de nuevo la abre", async () => {
    let cortada = true;
    vi.doMock("../compartir", () => {
      if (cortada) throw new Error("se cortó");
      return { compartirEvento: h.evento };
    });
    const { ofrecerEnElEvento } = await import("./en-las-paginas"), compartir = pagina();
    await ofrecerEnElEvento(compartir, await lugar(), [visto()], () => "Fiesta");
    const [b] = videos(), renglon = veredicto().querySelector("[role=status]"), dice = (): string | null | undefined => renglon?.textContent;
    // El renglón que avisa ya estaba antes del toque, vacío y sin esconder: un lector de pantalla no lee uno que nace con el aviso puesto.
    expect([renglon?.isConnected, dice()]).toEqual([true, ""]);
    b?.click();
    // Se nota en el mismo toque, y otro toque mientras tanto no la pide dos veces.
    expect([b?.textContent, b?.getAttribute("aria-busy")]).toEqual(["Preparando tu video", "true"]);
    b?.click();
    await vi.waitFor(() => expect(dice()).toBe("No se abrió. Tocá otra vez"), { timeout: 10_000 });
    expect([b?.textContent, b?.hasAttribute("aria-busy"), h.evento.mock.calls.length]).toEqual(["Ver el video", false, 0]);
    cortada = false;
    vi.resetModules();
    b?.click();
    await vi.waitFor(() => expect(h.evento).toHaveBeenCalledOnce(), { timeout: 10_000 });
    expect([dice(), renglon?.isConnected]).toEqual(["", true]);
    vi.doMock("../compartir", () => ({ compartirEvento: h.evento, compartirSorteo: h.sorteo }));
  });

  it("el premio y la fecha son los del sello, o de su transacción, y no los del enlace", async () => {
    const { comoSeSello } = await import("./en-las-paginas"), delEnlace = { ...DEL_EVENTO, prize: "Un auto 0 km", sealedAt: 1 } as SorteoDelEvento, oficial = { ancla: { tipo: "oficial" } };
    const con = (r: object): unknown[] => { const x = visto(delEnlace, { ...oficial, ...r }), s = comoSeSello(x.s, x.r); return [s.prize, s.sealedAt]; };
    expect(con({ registro: { sello: { meta: "Termo", sealedAt: 90 } } })).toEqual(["Termo", 90]);
    expect(con({ fuente: "historial", historial: { ok: true, sello: { meta: "Termo", closedAt: 80 } } })).toEqual(["Termo", 80]);
    // El premio que escribe la herramienta cuando nadie puso uno no es un premio.
    expect(con({ registro: { sello: { meta: "Sorteo Tinkazo", sealedAt: 90 } } })[0]).not.toBe("Un auto 0 km");
    // Sin sello no hay otra fuente: queda lo del enlace.
    const x = visto(delEnlace);
    expect(comoSeSello(x.s, x.r)).toMatchObject({ prize: "Un auto 0 km", sealedAt: 1 });
  });

  it("en la de comprobar va último, y un toque hace lo de Compartir directo en el video", async () => {
    const { ofrecerEnElComprobante } = await import("./en-las-paginas"), abrir = vi.fn(), compartir = pagina();
    await ofrecerEnElComprobante(compartir, await lugar(compartir.parentElement as HTMLElement), DEL_EVENTO, abrir);
    expect(compartir.parentElement?.lastElementChild?.firstElementChild).toBe(videos()[0]);
    videos()[0]?.click();
    expect(abrir).toHaveBeenCalledOnce();
  });

  it("el lugar mide lo mismo vacío y con el botón, así que lo de abajo no se corre, y el renglón del aviso nunca se esconde", async () => {
    const css = readFileSync("src/ui/video/lugar.css", "utf8"), alto = (de: RegExp): string | undefined => /min-height: (\d+px)/.exec(de.exec(css)?.[1] ?? "")?.[1];
    expect(alto(/^\.vd-lugar \{([^}]*)\}/m)).toBeTruthy();
    expect(alto(/^\.vd-lugar > button\.vd-ver\.vd-ver \{([^}]*)\}/m)).toBe(alto(/^\.vd-lugar \{([^}]*)\}/m));
    expect(css.split("\n").filter((x) => x.startsWith(".vd-no")).join()).not.toContain("display");
    pagina();
    // Guardarlo dos veces da el mismo.
    expect(await lugar()).toBe(await lugar());
    expect(veredicto().querySelectorAll(".vd-lugar")).toHaveLength(1);
  });

  it("si a uno le falta la firma, no se ofrece", async () => {
    const { ofrecerEnElEvento } = await import("./en-las-paginas"), { signature: _f, ...sinFirma } = DEL_EVENTO;
    await ofrecerEnElEvento(pagina(), await lugar(), [visto(), visto(sinFirma as SorteoDelEvento)], () => "");
    expect(videos()).toEqual([]);
  });
});
