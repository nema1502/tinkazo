// @vitest-environment jsdom
// El nombre de un evento en la pantalla de compartir y el de una campaña al lado de su enlace, contra el código del servicio.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { T } from "../i18n";
import type { SorteoDelEvento } from "../protocol/evento";
import { type EnlaceParaMandar, crearEnlaceDelQr } from "../ui/campana-enlace-qr";
import { type Listo, prepararEvento } from "../ui/compartir";
import { servicioDeVerdad } from "./ayuda-de-pruebas";
import { abrirNombre } from "./red";
import { abrir, olvidarMemoria } from "../enlace-corto";
import { claveDelEvento } from "./de-evento";
import { type NombreDelEvento, ponerEnCompartir } from "./en-compartir";
import { anotado, ponerNombre } from "./mio";

vi.mock("../ui/foto", async (orig) => ({ ...(await orig<typeof import("../ui/foto")>()), traerFigurantes: async () => undefined }));

let s: Awaited<ReturnType<typeof servicioDeVerdad>>;
let dia = Date.UTC(2029, 0, 1);
const mandado = vi.fn();
beforeEach(async () => {
  dia += 40 * 86_400_000;
  vi.spyOn(Date, "now").mockReturnValue(dia);
  localStorage.clear();
  olvidarMemoria();
  document.body.replaceChildren();
  s = await servicioDeVerdad();
  mandado.mockReset();
  vi.stubGlobal("fetch", s.fetch);
  // El Blob de jsdom no se puede comprimir: el enlace del evento va sin comprimir, que también vale.
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("open", (u: string) => (mandado(decodeURIComponent(u)), { opener: null }));
  vi.stubEnv("VITE_NOMBRES", "1");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const sorteo = (n: number): SorteoDelEvento => ({ v: 1, names: ["Ana", "Beto", "Cami"], prize: `Premio ${n}`, round: 1_000 + n, sealedAt: 1_790_000_000 + n, id: String(n), ganadores: ["Ana"] });

describe("de qué evento es cada dirección", () => {
  const con = (de: string, titulo: string, sorteos: SorteoDelEvento[]) => prepararEvento(titulo, sorteos, "es", { de: claveDelEvento(de) });
  const poner = async (l: Listo, dir: string): Promise<string> => ponerNombre(l.nombre?.de as string, dir, l.nombre?.enlace as never);

  it("cambiarle el nombre al evento no le hace perder la suya, y dos que se llaman igual tienen cada uno la suya", async () => {
    expect(await poner(await con("aa", "DevFest", [sorteo(1)]), "devfest")).toBe("listo");
    const otroNombre = await con("aa", "DevFest La Paz", [sorteo(1)]);
    expect(anotado(otroNombre.nombre?.de as string)?.dir).toBe("devfest");
    expect(anotado((await con("bb", "DevFest", [sorteo(2)])).nombre?.de as string)).toBeNull();
  });

  it("la que quedó anotada por el nombre, de antes, pasa al evento que tiene esos sorteos", async () => {
    expect(await poner(await prepararEvento("DevFest", [sorteo(1)], "es"), "devfest")).toBe("listo");
    await con("bb", "DevFest", [sorteo(2)]);
    expect(anotado("evento:DevFest")?.dir).toBe("devfest");
    const suyo = await con("aa", "DevFest", [sorteo(1), sorteo(3)]);
    expect([anotado("evento:DevFest"), anotado(suyo.nombre?.de as string)?.dir]).toEqual([null, "devfest"]);
  });
});

describe("el nombre de un evento", () => {
  it("sin nombre se manda el enlace corto de siempre, y con nombre, la dirección. El QR sigue con el enlace", async () => {
    const sin = await prepararEvento("DevFest", [sorteo(1)], "es");
    expect(sin.enlace).toMatch(/\/c\/[0-9A-Za-z]{8}#/);
    expect(sin.mensaje).toContain(sin.enlace);
    const n = sin.nombre;
    if (!n) throw new Error("falta con qué ponerle un nombre");
    expect(n.sugerido).toBe("DevFest");
    expect(await ponerNombre(n.de, "devfest", n.enlace)).toBe("listo");
    const con = await prepararEvento("DevFest", [sorteo(1)], "es");
    expect(con.mensaje).toContain(`${location.origin}/devfest`);
    expect(con.mensaje).not.toContain("/c/");
    expect([con.enlaces, con.enlace]).toEqual([`${location.origin}/devfest`, sin.enlace]);
  });

  it("a quien abre la página del evento para ver el video no se le ofrece ponerle un nombre: eso es de quien organiza", async () => {
    const otro = await prepararEvento("DevFest", [sorteo(1)], "es", { sinNombre: true });
    expect([otro.nombre, otro.alMandar]).toEqual([undefined, undefined]);
    expect(otro.enlace).toMatch(/\/c\/[0-9A-Za-z]{8}#/);
    expect(otro.mensaje).toContain(otro.enlace);
  });

  const adondeLleva = async (ip: string): Promise<string> => {
    s.desde(ip);
    vi.mocked(Date.now).mockReturnValue((dia += 60_000));
    const d = await abrirNombre("devfest");
    if ("error" in d) throw new Error(d.error);
    return d.id;
  };
  const idDe = (l: Listo): string => l.enlace.split("/c/")[1]?.slice(0, 8) ?? "";

  it("abrir la pantalla de compartir no cambia nada: recién al mandarlo la dirección abre el evento de ahora", async () => {
    const uno = await prepararEvento("DevFest", [sorteo(1)], "es");
    if (!uno.nombre) throw new Error("falta");
    expect(await ponerNombre(uno.nombre.de, "devfest", uno.nombre.enlace)).toBe("listo");
    const dos = await prepararEvento("DevFest", [sorteo(1), sorteo(2)], "es");
    expect(dos.enlace).not.toBe(uno.enlace);
    // La dirección todavía abre el de antes, sin el sorteo nuevo: lo que se manda es el enlace, que abre lo que se está compartiendo.
    expect(dos.enlaces).toBeUndefined();
    expect(dos.mensaje).toContain(dos.enlace);
    // Mirarlo no le pide nada al servicio: quien ya tiene la dirección sigue abriendo lo mismo.
    expect(s.pedidos.some((p) => p.startsWith("PUT /v1/nombres"))).toBe(false);
    expect(await adondeLleva("181.2.2.2")).toBe(idDe(uno));
    dos.alMandar?.();
    await vi.waitFor(() => expect(anotado("evento:DevFest")?.enlace).toBe(idDe(dos)));
    expect((await prepararEvento("DevFest", [sorteo(1), sorteo(2)], "es")).mensaje).toContain(`${location.origin}/devfest`);
    expect(await adondeLleva("181.2.2.7")).toBe(idDe(dos));
    expect(await abrir(idDe(dos), dos.enlace.split("#")[1] ?? "")).toMatchObject({ ruta: expect.stringMatching(/^\/evento\.html#/) });
  });

  it("si el evento creció, la placa no invita a entrar: dice qué abre todavía y con un toque queda al día", async () => {
    const uno = await prepararEvento("DevFest", [sorteo(1)], "es");
    if (!uno.nombre) throw new Error("falta");
    expect(await ponerNombre(uno.nombre.de, "devfest", uno.nombre.enlace)).toBe("listo");
    const dos = await prepararEvento("DevFest", [sorteo(1), sorteo(2)], "es");
    const quitar = ponerEnCompartir(document.body, dos.nombre as NombreDelEvento, (k) => String(T.es[k as keyof typeof T.es] ?? k), () => undefined);
    const placa = (): string => document.querySelector(".nom-placa")?.textContent ?? "";
    const estado = (): string => document.querySelector(".nom-estado")?.textContent ?? "";
    expect([placa().includes("devfest"), placa().includes("Entrá en"), estado()]).toEqual([true, false, "Todavía abre el evento sin los últimos sorteos."]);
    // Sin internet lo dice, y el botón queda.
    const boton = (): HTMLButtonElement | null => document.querySelector("[data-nom-renovar]");
    expect(boton()?.textContent).toBe("Ponerla al día");
    s.sinInternet(true);
    boton()?.click();
    await vi.waitFor(() => expect(estado()).toBe("No pudimos revisarlo. Probá de nuevo."));
    s.sinInternet(false);
    boton()?.focus();
    boton()?.click();
    await vi.waitFor(() => expect(placa()).toContain("Entrá en"));
    expect(boton()).toBeNull();
    // El botón que se tocó ya no está: el foco queda en el que sigue, que lee que ya quedó.
    await vi.waitFor(() => expect(estado()).toBe("Ya abre con los últimos sorteos."));
    const cambiar = document.querySelector<HTMLElement>("[data-nom-cambiar]");
    expect(document.activeElement).toBe(cambiar);
    expect(document.getElementById(cambiar?.getAttribute("aria-describedby") ?? "")?.textContent).toBe(estado());
    expect(await adondeLleva("181.2.2.6")).toBe(idDe(dos));
    quitar();
  });

  it("una que quedó vencida y es de otra persona no se manda: se pregunta al abrir la pantalla, y se dice", async () => {
    const uno = await prepararEvento("DevFest", [sorteo(1)], "es");
    if (!uno.nombre) throw new Error("falta");
    expect(await ponerNombre(uno.nombre.de, "devfest", uno.nombre.enlace)).toBe("listo");
    // Dos meses sin que entre nadie, y la toma otra persona desde su navegador.
    vi.mocked(Date.now).mockReturnValue((dia += 61 * 86_400_000));
    const suyo = JSON.stringify(anotado("evento:DevFest"));
    localStorage.removeItem("tinkazo.nombres");
    const otro = await prepararEvento("Otra Feria", [sorteo(5)], "es");
    if (!otro.nombre) throw new Error("falta");
    expect(await ponerNombre(otro.nombre.de, "devfest", otro.nombre.enlace)).toBe("listo");
    localStorage.setItem("tinkazo.nombres", JSON.stringify({ "evento:DevFest": JSON.parse(suyo) }));
    // Quien la tenía vuelve: el mensaje sale con su enlace.
    const vuelve = await prepararEvento("DevFest", [sorteo(1)], "es");
    expect(vuelve.mensaje).toContain(vuelve.enlace);
    expect(vuelve.mensaje).not.toContain("/devfest");
    const avisa = vi.fn();
    const quitar = ponerEnCompartir(document.body, vuelve.nombre as NombreDelEvento, (k) => String(T.es[k as keyof typeof T.es] ?? k), avisa);
    await vi.waitFor(() => expect(document.querySelector(".nom-estado")?.textContent).toContain("ya no es tuya"));
    expect(avisa).toHaveBeenLastCalledWith(null);
    quitar();
  });

  it("pasado un rato, la que sigue siendo suya se confirma al abrir la pantalla, y recién ahí va en el mensaje", async () => {
    const uno = await prepararEvento("DevFest", [sorteo(1)], "es");
    if (!uno.nombre) throw new Error("falta");
    await ponerNombre(uno.nombre.de, "devfest", uno.nombre.enlace);
    vi.mocked(Date.now).mockReturnValue((dia += 2 * 86_400_000));
    const vuelve = await prepararEvento("DevFest", [sorteo(1)], "es");
    expect(vuelve.mensaje).toContain(vuelve.enlace);
    const avisa = vi.fn();
    const quitar = ponerEnCompartir(document.body, vuelve.nombre as NombreDelEvento, (k) => String(T.es[k as keyof typeof T.es] ?? k), avisa);
    await vi.waitFor(() => expect(avisa).toHaveBeenLastCalledWith(`${location.origin}/devfest`));
    // Lo que ve quien la abra se lee al elegirla: en un evento, los ganadores y la lista.
    document.querySelector<HTMLButtonElement>("[data-nom-cambiar]")?.click();
    expect(document.querySelector(".nom-sabe")?.textContent).toContain("ve quién ganó y la lista");
    quitar();
  });

  it("con menos sorteos, o con los de otra noche que se llama igual, no se usa solo: se dice qué abre hoy y se pregunta", async () => {
    const uno = await prepararEvento("DevFest", [sorteo(1), sorteo(2)], "es");
    if (!uno.nombre) throw new Error("falta");
    expect(await ponerNombre(uno.nombre.de, "devfest", uno.nombre.enlace)).toBe("listo");
    for (const otros of [[sorteo(1)], [sorteo(7), sorteo(8), sorteo(9)]]) {
      const l = await prepararEvento("DevFest", otros, "es");
      expect(l.enlaces).toBeUndefined();
      expect(l.mensaje).toContain(l.enlace);
      l.alMandar?.();
      await new Promise((r) => setTimeout(r, 20));
      expect(anotado("evento:DevFest")?.enlace).toBe(idDe(uno));
    }
    expect(await adondeLleva("181.2.2.8")).toBe(idDe(uno));
  });

  it("con la bandera apagada no hay nada nuevo ni ningún pedido de más", async () => {
    vi.stubEnv("VITE_NOMBRES", "");
    const listo = await prepararEvento("Feria", [sorteo(1)], "es");
    expect(listo.nombre).toBeUndefined();
    expect(s.pedidos.some((p) => p.includes("nombres"))).toBe(false);
  });
});

describe("el nombre de una campaña", () => {
  const url = (pase: string): string => `${location.origin}/participar.html?c=cafe-del-centro-k7m2&s=aB3dE6gH&p=${pase}&red=prueba#jDOoY026Kq3n2x37-FP-3g`;
  let ahora: EnlaceParaMandar | null;
  const armar = (conNombre: boolean) => {
    const donde = document.createElement("div");
    document.body.append(donde);
    const e = crearEnlaceDelQr({ tx: (k) => TEXTOS_SALA_CAMPANA.es[k] ?? String(T.es[k as keyof typeof T.es] ?? k), esperar: () => () => undefined, vigente: () => ahora, poner: (b) => donde.append(b), conNombre });
    e.pintar(ahora);
    return e;
  };
  const MIN = 60_000;
  beforeEach(() => void (ahora = { url: url("pase0000uno1"), empresa: "Café del Centro", hora: "14:16", queda: 14 * MIN }));
  const mandar = (): string => {
    mandado.mockClear();
    document.querySelector<HTMLButtonElement>(".cpo-enlace-mandar")?.click();
    return String(mandado.mock.calls[0]?.[0]);
  };
  const renovados = (): number => s.pedidos.filter((p) => p.startsWith("PUT /v1/nombres")).length;
  const conNombre = async () => {
    const e = armar(true);
    await vi.waitFor(() => expect(document.querySelector("[data-nom-poner]")).toBeTruthy());
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    document.querySelector<HTMLButtonElement>("[data-nom-usar]")?.click();
    await vi.waitFor(() => expect(document.querySelector("[data-nom-cambiar]")).toBeTruthy());
    return e;
  };

  it("se escribe solo con la marca, y lo que se manda es la dirección, con la hora hasta la que sirve", async () => {
    const e = armar(true);
    await vi.waitFor(() => expect(document.querySelector("[data-nom-poner]")).toBeTruthy());
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    expect(document.querySelector<HTMLInputElement>(".nom input")?.value).toBe("Café del Centro");
    expect(document.querySelector(".nom label")?.textContent).toBe("Nombre de tu marca");
    document.querySelector<HTMLButtonElement>("[data-nom-usar]")?.click();
    await vi.waitFor(() => expect(document.querySelector(".cpo-enlace-qr a")?.textContent).toBe(`${location.origin}/cafe-del-centro`));
    expect(document.querySelector(".nom-estado")?.textContent).toBe("Abre hasta las 14:16.");
    // Pasa el tiempo y el pase es otro. Se manda con la hora de la dirección, que es la segura, y pasa al de ahora.
    vi.mocked(Date.now).mockReturnValue(dia + 2 * MIN);
    ahora = { url: url("pase0000dos2"), empresa: "Café del Centro", hora: "14:18", queda: 14 * MIN };
    e.pintar(ahora);
    // El enlace que se toca es el entero, con el pase de ahora: el nombre es para leerlo.
    expect(document.querySelector<HTMLAnchorElement>(".cpo-enlace-qr a")?.href).toBe(url("pase0000dos2"));
    const texto = mandar();
    expect(texto).toContain(`${location.origin}/cafe-del-centro`);
    expect(texto).toContain("14:16");
    expect(texto).not.toContain("participar.html");
    await vi.waitFor(() => expect(s.pedidos.some((p) => p.startsWith("PUT /v1/nombres"))).toBe(true));
    s.desde("181.2.2.3");
    vi.mocked(Date.now).mockReturnValue(dia + 4 * MIN);
    await vi.waitFor(async () => expect(await abrirNombre("cafe-del-centro")).toMatchObject({ campana: new URL(url("pase0000dos2")).pathname + new URL(url("pase0000dos2")).search + "#jDOoY026Kq3n2x37-FP-3g" }));
    expect(document.querySelector(".nom-estado")?.textContent).toBe("Abre hasta las 14:18.");
    expect(mandar()).toContain("14:18");
    // Lo que sale de fondo termina acá, y no en la prueba que sigue.
    await vi.waitFor(() => expect(renovados()).toBe(2));
  });

  it("con poco tiempo por delante se manda el enlace entero, que recién empieza, y la dirección queda al día para la próxima", async () => {
    const e = await conNombre();
    vi.mocked(Date.now).mockReturnValue(dia + 10 * MIN);
    ahora = { url: url("pase0000cin5"), empresa: "Café del Centro", hora: "14:26", queda: 14 * MIN };
    e.pintar(ahora);
    const texto = mandar();
    expect(texto).toContain("p=pase0000cin5");
    expect(texto).toContain("14:26");
    expect(texto).not.toContain("/cafe-del-centro ");
    await vi.waitFor(() => expect(document.querySelector(".nom-estado")?.textContent).toBe("Abre hasta las 14:26."));
    expect(mandar()).toContain(`${location.origin}/cafe-del-centro`);
    await vi.waitFor(() => expect(renovados()).toBe(2));
  });

  it("pasada su hora la pantalla dice que ya no abre, el enlace vuelve a ser el entero y con un toque abre otra vez", async () => {
    const e = await conNombre();
    vi.mocked(Date.now).mockReturnValue(dia + 15 * MIN);
    ahora = { url: url("pase0000sie7"), empresa: "Café del Centro", hora: "14:31", queda: 14 * MIN };
    e.pintar(ahora);
    expect(document.querySelector(".nom-estado")?.textContent).toBe("Ya no abre. Con el QR se pueden seguir anotando.");
    expect(document.querySelector(".nom-placa")?.textContent).not.toContain("Entrá en");
    expect(document.querySelector(".cpo-enlace-qr a")?.textContent).toBe(url("pase0000sie7"));
    expect(renovados()).toBe(0);
    document.querySelector<HTMLButtonElement>("[data-nom-renovar]")?.click();
    await vi.waitFor(() => expect(document.querySelector(".nom-estado")?.textContent).toBe("Abre hasta las 14:31."));
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-nom-cambiar]")));
    expect(document.querySelector(".nom-placa")?.textContent).toContain("Entrá en");
    expect(document.querySelector(".cpo-enlace-qr a")?.textContent).toBe(`${location.origin}/cafe-del-centro`);
    s.desde("181.2.2.9");
    expect(await abrirNombre("cafe-del-centro")).toMatchObject({ campana: expect.stringContaining("p=pase0000sie7") });
  });

  it("si no hay internet al renovarla lo dice, y el botón queda para probar de nuevo", async () => {
    const e = await conNombre();
    vi.mocked(Date.now).mockReturnValue(dia + 15 * MIN);
    e.pintar((ahora = { url: url("pase0000sie7"), empresa: "Café del Centro", hora: "14:31", queda: 14 * MIN }));
    s.sinInternet(true);
    document.querySelector<HTMLButtonElement>("[data-nom-renovar]")?.click();
    await vi.waitFor(() => expect(document.querySelector(".nom-estado")?.textContent).toBe("No pudimos revisarlo. Probá de nuevo."));
    expect(document.querySelector<HTMLButtonElement>("[data-nom-renovar]")?.disabled).toBe(false);
  });

  it("sin mandarlo de nuevo no se renueva: la dirección vence con su pase, como el enlace de hoy", async () => {
    const e = armar(true);
    await vi.waitFor(() => expect(document.querySelector("[data-nom-poner]")).toBeTruthy());
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    document.querySelector<HTMLButtonElement>("[data-nom-usar]")?.click();
    await vi.waitFor(() => expect(document.querySelector("[data-nom-cambiar]")).toBeTruthy());
    const antes = s.pedidos.length;
    for (const p of ["pase0000dos2", "pase0000tre3"]) e.pintar((ahora = { url: url(p), empresa: "Café del Centro", hora: "14:20", queda: 14 * MIN }));
    await new Promise((r) => setTimeout(r, 20));
    expect(s.pedidos.length).toBe(antes);
    s.desde("181.2.2.4");
    expect(await abrirNombre("cafe-del-centro")).toMatchObject({ campana: expect.stringContaining("p=pase0000uno1") });
  });

  it("quien organiza una campaña no ve el botón: su dirección lleva la clave que abre los nombres, y esa no llega a ningún servidor", () => {
    expect(readFileSync("src/ui/campana-sala.ts", "utf8")).not.toMatch(/\bconNombre\b/);
  });

  it("en la pantalla que mira la sala no se elige ningún nombre", async () => {
    armar(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(document.querySelector(".nom")).toBeNull();
    expect(document.querySelector(".cpo-enlace-qr a")?.textContent).toBe(url("pase0000uno1"));
  });
});
