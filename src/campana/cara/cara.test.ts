// @vitest-environment jsdom
/** La gente y los premios del celular: acompañan a la pantalla y no la cambian. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asentar, prepararCelular, propio, SESION } from "../celular-falso";
import type { DepsDelCelular } from "../celular";
import { setLang } from "../../idioma";
import { GRUPO } from "../../sitio/muestras";
import { losMunecos } from "./bajar";
import { cuantaGente, escenaDe, montarLaCara, vestir } from "./cara";
import { montarCelular } from "./celular";
import { estado } from "./estado";
import { EN_LA_IMAGEN, type Gesto } from "./figuras";
import { festejar } from "./festejo";

/** Los muñecos que se pidieron, y cómo contesta quien los hace. */
let pedidos: { quien: string; gesto: Gesto }[] = [], contesta: (quien: string, gesto: Gesto) => Promise<string | null>;
/** El dibujo de alguien, sin su nombre adentro: así se nota si alguien lo escribe en otro lado. */
const dibujoDe = (quien: string, gesto: Gesto): string => `data:image/webp;base64,${[...`${quien}${gesto}`].map((l) => l.charCodeAt(0).toString(36)).join("")}`;
vi.mock("./bajar", () => ({
  cuidaLosDatos: () => false,
  losMunecos: vi.fn(async () => ({
    traerAQuien: (quien: string, gesto: Gesto) => {
      pedidos.push({ quien, gesto });
      return contesta(quien, gesto);
    },
  })),
}));

/** Monta el celular con la cara: las mismas respuestas de mentira de siempre, por el camino nuevo. */
async function montar(cambios: Partial<DepsDelCelular> = {}): Promise<{ raiz: HTMLElement; vista: { pintar(): void } }> {
  const { deps, vista: sinCara, raiz } = await prepararCelular(cambios);
  sinCara.desmontar();
  for (const s of raiz.querySelectorAll("section")) {
    s.hidden = true;
    s.replaceChildren();
  }
  const vista = montarCelular(raiz, deps);
  await asentar();
  vestir(raiz);
  return { raiz, vista };
}

/** Alguien que recién llega: la página todavía no sabe de nadie, ni tiene su dibujo hecho. */
async function sinNadie(): Promise<void> {
  await montar();
  pedidos = [];
}

describe("la gente de atrás en la cuenta regresiva", () => {
  it("salta entera, y su cuerpo sigue hasta el cartel: ni cortado en el pecho ni desvanecido", () => {
    const css = readFileSync("src/campana/cara/cara.css", "utf8"), regla = /\.cara-atras \{([^}]*)\}/.exec(css)?.[1] ?? "", salto = Number(/cara-salta \{[^@]*translateY\(-([\d.]+)%\)/.exec(css)?.[1]);
    const de = (r: string, q: string): number => Number(new RegExp(`\\.${r} \\{[^}]*${q}: ([\\d.]+)%`).exec(css)?.[1]);
    expect(salto).toBeGreaterThan(0);
    // Están parados en su piso, y ni saltando se salen de la escena.
    expect(regla).toContain("align-items: flex-end");
    expect(de("cara-atras", "bottom") + de("cara-atras", "height")).toBe(100);
    const alta = Number(/\.cara-atras \.cara-p \{ height: calc\(var\(--alta\) \* ([\d.]+)\)/.exec(css)?.[1]) * 100;
    expect(de("cara-atras", "bottom") + alta * (1 + salto / 100)).toBeLessThan(100);
    // Entre dos de adelante se ve su cuerpo: con lo que se funde parecían fantasmas, y sin nada, un busto flotando. Alcanza también arriba del salto.
    expect(regla).not.toContain("mask");
    const cuerpo = /\.cara-atras \.cara-otra::after \{([^}]*)\}/.exec(css)?.[1] ?? "", sigue = Number(/height: calc\(var\(--alta\) \* ([\d.]+)\)/.exec(cuerpo)?.[1]) * 100;
    expect(cuerpo).toContain('url("/gente/grupo.webp") calc(var(--k) * 100% / 9) 100% / 1000% 6000%');
    expect(sigue).toBeGreaterThan(de("cara-atras", "bottom") + (alta * salto) / 100 + alta * 0.01);
    // Y asoman la cara entera arriba de los sombreros de adelante: el hombro de los de atrás queda a más de la mitad de la fila de adelante.
    expect(de("cara-atras", "bottom")).toBeGreaterThan(de("cara-fila", "height") * 0.6);
    // El borde fundido de las pantallas anchas alcanza a las dos filas enteras: la caja que lo lleva es toda la escena. Con la de la fila de adelante,
    // a quien está atrás en la punta la cara se le borraba de los ojos para abajo y el gorro le quedaba entero.
    expect(de("cara-gente", "height")).toBe(100);
    // Y va en todas las pantallas: en un celular, el borde del vidrio también cortaba derecho a los de la punta.
    expect(/^\.cara-gente \{ mask: ([^}]*);/m.exec(css)?.[1]).toBe("linear-gradient(90deg, #0000, #000 8% 92%, #0000)");
    // Los de adelante bajan lo que saltan.
    expect(Number(/\.cara-empieza \.cara-gente \{ bottom: -([\d.]+)%/.exec(css)?.[1])).toBeGreaterThan((salto * de("cara-fila", "height")) / 100);
  });
});

describe("los altos de la escena", () => {
  it("Ganaste va al medio y más ancho si no trae nada para la otra columna, y al lado del aviso del stand la gente se achica", () => {
    const css = readFileSync("src/campana/cara/celular.css", "utf8"), ancha = css.slice(css.indexOf("@media (min-width: 900px)")), acostado = css.slice(css.indexOf("@media (orientation: landscape) and (max-height: 520px)"));
    // Solo a la izquierda dejaba media pantalla vacía, y en un celular acostado el código quedaba cortado abajo.
    expect(ancha).toMatch(/\.cmp-dos > \.cmp-izq:only-child \{ grid-column: 1 \/ -1; justify-self: center; width: min\(100%, 640px\); \}/);
    const alto = (regla: RegExp): number => Number(regla.exec(acostado)?.[1]);
    expect(alto(/\.cmp-gano > \.cmp-der \+ \.cmp-hero \{ --alto: calc\((\d+) \* var\(--vh\)\)/)).toBeLessThan(alto(/\.cmp-gano, \.cmp-ganada \{ --alto: calc\((\d+) \* var\(--vh\)\)/));
  });

  const css = readFileSync("src/campana/cara/celular.css", "utf8");
  it("cuentan la pantalla que se ve, con la barra del navegador puesta", () => {
    expect(css).toContain("@supports (height: 1svh) { .cmp { --vh: 1svh; } }");
    const altos = css.match(/--(?:lugar|alto): [^;]+;/g) ?? [];
    expect(altos.length).toBeGreaterThan(12);
    expect(altos.filter((x) => /\d[sld]?vh/.test(x))).toEqual([]);
  });

  it("achican a la gente de quien ganó a medida que el celular es más bajo: el código no baja hasta el botón", () => {
    // En un celular parado de cada alto, cuánto mide la gente: la última regla que le toca es la que vale.
    const mide = (alto: number): number => {
      const reglas = [...css.matchAll(/(?:@media \(max-height: (\d+)px\) and \(orientation: portrait\) \{\r?\n(?:(?! {2}\.cmp-gano, |\}).*\r?\n)*? {2})?\.cmp-gano, \.cmp-ganada \{ --alto: ([^}]+); \}/g)];
      const suya = reglas.filter((r, i) => (i === 0 || r[1]) && alto <= Number(r[1] ?? Infinity)).at(-1)?.[2] ?? "";
      const [, piso, veces, techo] = /clamp\((\d+)px, (\d+) \* var\(--vh\), (\d+)px\)/.exec(suya) ?? [];
      return piso ? Math.min(Number(techo), Math.max(Number(piso), (Number(veces) * alto) / 100)) : Number.parseInt(suya, 10);
    };
    // Con la barra a la vista, un celular de 412 por 915 queda en 785, y uno de 360 por 640, en 584.
    expect(mide(844)).toBeCloseTo(303.8, 0);
    expect(mide(785)).toBeLessThanOrEqual(256);
    expect(mide(640)).toBeLessThanOrEqual(170);
    expect(mide(584)).toBe(92);
  });
});

const cara = (raiz: ParentNode): HTMLElement | null => raiz.querySelector(".cara");
/** Qué se ve en el lugar de la persona: la imagen de su muñeco, o nada todavía. */
const seVe = (raiz: ParentNode): string[] => [...(raiz.querySelector(".cara-yo")?.children ?? [])].map((x) => (x instanceof HTMLImageElement ? x.src : x.tagName.toLowerCase()));
const sinLaCara = (raiz: HTMLElement): string => {
  const copia = raiz.cloneNode(true) as HTMLElement;
  copia.querySelectorAll(".cara").forEach((x) => x.remove());
  copia.querySelectorAll(".con-cara").forEach((x) => x.classList.remove("con-cara"));
  return copia.innerHTML;
};
const adentro = { sesion: async () => SESION, yo: async () => propio() } satisfies Partial<DepsDelCelular>;
const gano = { sesion: async () => SESION, yo: async () => ({ ...propio("sorteada"), gano: true }) } satisfies Partial<DepsDelCelular>;
const otra = { sesion: async () => SESION, yo: async () => ({ ...propio("sorteada"), gano: false }), resultado: async () => ({ ganadoras: ["G"], comprobante: null }) } satisfies Partial<DepsDelCelular>;

beforeEach(() => {
  sessionStorage.clear();
  pedidos = [];
  contesta = async (quien, gesto) => dibujoDe(quien, gesto);
  estado.deps = null;
  estado.nombre = null;
  estado.total = 0;
  setLang("es");
});

describe("qué se dibuja en cada pantalla", () => {
  it("antes de anotarse, el premio y la gente que ya está, sin nadie que sea la persona", async () => {
    const { raiz } = await montar();
    expect(escenaDe(raiz)?.escena).toBe("previa");
    expect(cara(raiz)?.querySelector(".cara-premio svg")).not.toBeNull();
    expect(cara(raiz)?.querySelectorAll(".cara-otra")).toHaveLength(11);
    expect(cara(raiz)?.querySelector(".cara-yo")).toBeNull();
  });

  it.each([
    ["hola", { sesion: async () => SESION }],
    ["adentro", adentro],
    ["gano", gano],
    ["otra", { ...gano, yo: async () => ({ ...propio("sorteada"), gano: false }), resultado: async () => ({ ganadoras: [], comprobante: null }) }],
    ["salio", { ...gano, yo: async () => ({ ...propio("sorteada"), anotada: false, quitada: "evento" as const }) }],
  ] as const)("en %s está la persona, y lo escrito queda igual que sin la cara", async (escena, cambios) => {
    const { raiz } = await montar(cambios);
    expect(escenaDe(raiz)?.escena).toBe(escena);
    expect(cara(raiz)?.querySelectorAll(".cara-yo")).toHaveLength(1);
    const conCara = sinLaCara(raiz);
    const { raiz: deSiempre } = await prepararCelular(cambios);
    expect(conCara).toBe(deSiempre.innerHTML);
  });

  it("hasta que llega su muñeco, en su lugar está el premio, y nunca una silueta ni la figura dibujada", async () => {
    await sinNadie();
    let llega: (dibujo: string | null) => void = () => undefined;
    contesta = () => new Promise((listo) => (llega = listo));
    const { raiz } = await montar(adentro);
    expect(seVe(raiz)).toEqual([]);
    expect(raiz.querySelectorAll(".cara-yo:empty ~ .cara-mientras.cara-premio")).toHaveLength(1);
    llega(dibujoDe("ana", "saluda"));
    await asentar();
    expect(seVe(raiz)).toContain(dibujoDe("ana", "saluda"));
    await vi.waitFor(() => expect(seVe(raiz)).toEqual([dibujoDe("ana", "saluda")]));
    // Con la persona en su lugar, la hoja esconde el premio que esperaba ahí.
    expect(raiz.querySelectorAll(".cara-yo:not(:empty) ~ .cara-mientras")).toHaveLength(1);
    expect(readFileSync("src/campana/cara/cara.css", "utf8")).toContain(".cara-yo:not(:empty) ~ .cara-mientras { display: none; }");
  });

  it("si ganó otra persona o ya terminó, no se le muestra el premio a quien mira", async () => {
    await sinNadie();
    contesta = () => new Promise(() => undefined);
    const { raiz } = await montar({ ...gano, yo: async () => ({ ...propio("sorteada"), gano: false }), resultado: async () => ({ ganadoras: [], comprobante: null }) });
    expect(escenaDe(raiz)?.escena).toBe("otra");
    expect(cara(raiz)?.querySelector(".cara-premio")).toBeNull();
  });

  it.each([
    ["otra", { ...gano, yo: async () => ({ ...propio("sorteada"), gano: false }), resultado: async () => ({ ganadoras: [], comprobante: null }) }],
    ["salio", { ...gano, yo: async () => ({ ...propio("sorteada"), anotada: false, quitada: "evento" as const }) }],
  ] as const)("en %s, hasta que llega su muñeco queda la llama del aviso, y no un hueco", async (escena, cambios) => {
    await sinNadie();
    let llega: (dibujo: string | null) => void = () => undefined;
    contesta = () => new Promise((listo) => (llega = listo));
    const { raiz } = await montar(cambios), cartel = raiz.querySelector(".cmp-hero:has(> .cmp-llama)");
    // Como en la página: quien mira los cambios es el que vuelve a vestir cuando llega.
    montarLaCara(raiz);
    expect([escenaDe(raiz)?.escena, seVe(raiz), cartel?.classList.contains("con-cara")]).toEqual([escena, [], false]);
    // Y la llama sola: en los celulares bajos les tapaba la cara a los de al lado.
    expect(cartel?.querySelector(":scope > .cara .cara-gente")).not.toBeNull();
    expect(readFileSync("src/campana/cara/cara.css", "utf8")).toContain(".cmp-hero:not(.con-cara) > .cara { visibility: hidden; }");
    llega(dibujoDe("ana", "quieto"));
    await vi.waitFor(() => expect(cartel?.classList.contains("con-cara")).toBe(true));
    expect(seVe(raiz)).toEqual([dibujoDe("ana", "quieto")]);
  });

  it("si el muñeco no llega nunca, queda el premio y la pantalla es la misma", async () => {
    await sinNadie();
    contesta = () => new Promise(() => undefined);
    const { raiz } = await montar(adentro), antes = sinLaCara(raiz);
    await asentar();
    expect(seVe(raiz)).toEqual([]);
    expect(cara(raiz)?.querySelectorAll(".cara-mientras svg").length).toBeGreaterThan(0);
    expect(sinLaCara(raiz)).toBe(antes);
    await sinNadie();
    vi.mocked(losMunecos).mockResolvedValueOnce(null);
    const { raiz: otra } = await montar(gano);
    expect(seVe(otra)).toEqual([]);
    expect(cara(otra)?.querySelectorAll(".cara-premio:not(.cara-mientras) svg").length).toBeGreaterThan(0);
  });

  it("el dorado es solo de quien ganó, y se pide recién ahí", async () => {
    await sinNadie();
    await montar(adentro);
    await asentar();
    // Quieta queda hecha para la cuenta regresiva.
    expect(pedidos).toEqual([{ quien: SESION.nombre, gesto: "saluda" }, { quien: SESION.nombre, gesto: "quieto" }]);
    pedidos = [];
    const { raiz } = await montar(gano);
    await asentar();
    expect(pedidos.map((p) => p.gesto)).toEqual(["gana"]);
    expect(seVe(raiz)).toContain(dibujoDe(SESION.nombre ?? "", "gana"));
  });

  it("antes de anotarse no se baja nada de los muñecos", async () => {
    vi.mocked(losMunecos).mockClear();
    await montar();
    await asentar();
    expect(losMunecos).not.toHaveBeenCalled();
    expect(pedidos).toEqual([]);
  });

  it("un aviso no lleva a nadie: queda la llama", async () => {
    const { raiz } = await montar({ publico: async () => "red" });
    expect(escenaDe(raiz)?.escena).toBe("nada");
    expect(cara(raiz)).toBeNull();
    expect(raiz.querySelector(".cmp-llama")).not.toBeNull();
  });

  it("todo va escondido para el lector de pantalla", async () => {
    const { raiz } = await montar(adentro);
    expect(cara(raiz)?.getAttribute("aria-hidden")).toBe("true");
    expect(cara(raiz)?.textContent).toBe("");
  });
});

describe("la gente que se ve es la que hay", () => {
  it.each([[0, 0], [1, 1], [5, 5], [300, 11]])("antes de anotarse, con %i en la lista se ven %i", (total, ve) => expect(cuantaGente("previa", total)).toBe(ve));
  it("en Hola la persona todavía no se anotó: se ven todas las que hay", async () => {
    expect(cuantaGente("hola", 5)).toBe(5);
    const { raiz } = await montar({ sesion: async () => SESION, yo: async () => ({ ...propio(), anotada: false, total: 3 }) });
    expect(escenaDe(raiz)?.escena).toBe("hola");
    expect(cara(raiz)?.querySelectorAll(".cara-otra")).toHaveLength(3);
  });

  it("ya adentro, la persona no se cuenta dos veces", () => {
    expect(cuantaGente("adentro", 1)).toBe(0);
    expect(cuantaGente("adentro", 4)).toBe(3);
    expect(cuantaGente("adentro", 0)).toBe(0);
  });
});

describe("a nadie le tapan la cara", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 300])("con %i además de la persona, el lugar del medio va vacío y queda justo en el medio", async (otros) => {
    const { raiz } = await montar(adentro);
    estado.total = otros + 1;
    vestir(raiz);
    const filas = [...(cara(raiz)?.querySelectorAll(".cara-fila") ?? [])].map((f) => [...f.children]).filter((f) => f.length);
    expect(filas.flat().filter((p) => p.classList.contains("cara-otra"))).toHaveLength(Math.min(10, otros));
    for (const fila of filas) {
      expect(fila.length % 2).toBe(1);
      expect(fila[(fila.length - 1) / 2]?.className).toBe("cara-p cara-medio");
      expect(fila.filter((p) => p.classList.contains("cara-medio"))).toHaveLength(1);
    }
  });

  it("antes de anotarse no hay nadie en el medio: la fila de adelante va entera, y atrás se abre para el premio", async () => {
    const { raiz } = await montar(), [atras, adelante] = [...(cara(raiz)?.querySelectorAll(".cara-fila") ?? [])];
    expect([...(adelante?.children ?? [])].map((p) => p.classList.contains("cara-otra"))).toEqual(Array(7).fill(true));
    expect([...(atras?.children ?? [])].map((p) => p.classList.contains("cara-otra"))).toEqual([true, true, false, true, true]);
  });
});

describe("repintar no la hace nacer de nuevo", () => {
  it("vuelve el mismo dibujo, y si llega alguien se suma sin tocar lo demás", async () => {
    const { raiz, vista } = await montar(adentro);
    const antes = cara(raiz), yo = antes?.querySelector(".cara-yo");
    vista.pintar();
    expect(cara(raiz)).toBeNull();
    vestir(raiz);
    expect(cara(raiz)).toBe(antes);
    estado.total = 4;
    vestir(raiz);
    expect(cara(raiz)?.querySelectorAll(".cara-otra")).toHaveLength(3);
    expect(cara(raiz)?.querySelector(".cara-yo")).toBe(yo);
  });
});

describe("el nombre no se guarda ni llega a la página como código", () => {
  it("en la pestaña queda el dibujo y nunca el nombre, y al usar otra cuenta se borra", async () => {
    await montar({ sesion: async () => ({ cuenta: SESION.cuenta, nombre: "Nora Beltrana" }) });
    await asentar();
    const guardado = Object.values({ ...sessionStorage }).join(" ");
    expect(guardado).toContain("data:image/webp;base64,");
    expect(guardado.toLowerCase()).not.toMatch(/nora|beltrana/);
    await montar();
    expect(Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara2."))).toEqual([]);
  });

  it("quien recarga se sigue viendo, aunque la página ya no sepa su nombre", async () => {
    await sinNadie();
    await montar({ sesion: async () => SESION });
    await asentar();
    const [llave = ""] = Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara2.")), suyo = sessionStorage.getItem(llave);
    vi.resetModules();
    const otra = await import("./cara");
    const { raiz } = await montar(adentro);
    estado.nombre = null;
    cara(raiz)?.remove();
    pedidos = [];
    otra.vestir(raiz);
    // De entrada, sin espera.
    expect(seVe(raiz)).toEqual([dibujoDe(SESION.nombre ?? "", "saluda")]);
    await asentar();
    expect(pedidos).toEqual([]);
    expect(sessionStorage.getItem(llave)).toBe(suyo);
  });

  it("los que dejó la versión de antes no se usan: con ellos su personaje cambiaría justo al ganar", async () => {
    await sinNadie();
    await montar({ sesion: async () => SESION });
    await asentar();
    const [llave = ""] = Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara2."));
    expect(llave).not.toBe("");
    sessionStorage.setItem(llave.replace("cara2", "cara"), sessionStorage.getItem(llave) as string);
    sessionStorage.removeItem(llave);
    vi.resetModules();
    const otra = await import("./cara"), { raiz } = await montar(adentro);
    cara(raiz)?.remove();
    otra.vestir(raiz);
    // Nada de quien estaba: hasta que se hace el suyo, en su lugar está el premio.
    expect(seVe(raiz)).toEqual([]);
  });

  it("si al recargar es otra persona, no ve los dibujos de quien estaba: se hacen los suyos", async () => {
    await sinNadie();
    await montar({ sesion: async () => SESION });
    await asentar();
    vi.resetModules();
    const otra = await import("./cara"), { estado: nuevo } = await import("./estado");
    const { raiz } = await montar(adentro);
    cara(raiz)?.remove();
    nuevo.nombre = "Beto Rojas";
    pedidos = [];
    otra.vestir(raiz);
    expect(seVe(raiz)).toEqual([]);
    await asentar();
    expect(seVe(raiz)).toContain(dibujoDe("Beto Rojas", "saluda"));
  });

  it("quien vuelve a entrar después del sorteo se ve, y su nombre no queda en la pestaña", async () => {
    await sinNadie();
    sessionStorage.setItem("tinkazo.cara2.demo.vuelve", "Beto Rojas");
    vi.resetModules();
    const otra = await import("./cara");
    const { raiz } = await montar(gano);
    estado.nombre = null;
    cara(raiz)?.remove();
    otra.vestir(raiz);
    await asentar();
    expect(seVe(raiz)).toContain(dibujoDe("Beto Rojas", "gana"));
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/Beto|vuelve/);
  });

  it("la figura dibujada, de donde no hay WebGL, no queda guardada: al recargar se vuelve a mirar si ya hay", async () => {
    await sinNadie();
    contesta = async () => "data:image/svg+xml,%3Csvg%3E";
    const { raiz } = await montar(adentro);
    await asentar();
    expect(seVe(raiz)).toContain("data:image/svg+xml,%3Csvg%3E");
    expect(Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara2."))).toEqual([]);
  });

  it("un dibujo guardado que no es una imagen se ignora", async () => {
    sessionStorage.setItem("tinkazo.cara2.demo", JSON.stringify({ saluda: "https://afuera.example/x.png", quieto: "javascript:alert(1)", gana: 7 }));
    vi.resetModules();
    const otra = await import("./cara");
    contesta = async () => null;
    const { raiz } = await montar(adentro);
    cara(raiz)?.remove();
    otra.vestir(raiz);
    expect(raiz.querySelector("img")).toBeNull();
    expect(seVe(raiz)).toEqual([]);
  });

  it("un nombre raro no se vuelve código", async () => {
    await sinNadie();
    contesta = async () => null;
    const { raiz } = await montar({ sesion: async () => ({ cuenta: SESION.cuenta, nombre: "<img src=x onerror=alert(1)>" }) });
    expect(raiz.querySelector("img")).toBeNull();
    expect(cara(raiz)?.querySelector(".cara-yo")).not.toBeNull();
  });
});

describe("el celular con la cara es el de siempre", () => {
  it("cada pedido pasa con lo suyo y vuelve sin tocar", async () => {
    const yo = vi.fn(async () => propio()), entrar = vi.fn(async () => SESION), salir = vi.fn(async () => undefined);
    const { raiz } = await montar({ yo, entrar, salir });
    expect(estado.total).toBe(37);
    raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary")?.click();
    await asentar();
    expect(entrar).toHaveBeenCalledTimes(1);
    expect(estado.nombre).toBe(SESION.nombre);
    raiz.querySelector<HTMLButtonElement>(".cmp-otra-cuenta")?.click();
    await asentar();
    expect(salir).toHaveBeenCalledTimes(1);
    expect(estado.nombre).toBeNull();
  });

  it("en una campaña de personas, el nombre llega con el botón de Google", async () => {
    let entrar: (s: typeof SESION) => void = () => undefined;
    const { PANTALLAS_DE_PERSONA } = await import("../pantallas-persona");
    const { raiz } = await montar({
      persona: { pantallas: PANTALLAS_DE_PERSONA, google: { montar: (_caja, alEntrar) => { entrar = alEntrar; return () => undefined; } } },
    });
    entrar(SESION);
    await asentar();
    vestir(raiz);
    expect(estado.nombre).toBe(SESION.nombre);
    expect(escenaDe(raiz)?.escena).toBe("hola");
  });
});

describe("la fila de los que ya están", () => {
  it("van juntos: de uno a otro no hay más que el ancho de una figura", () => {
    // Un celular de 390 por 844: la gente mide el 46 % de un lugar de 270, y el margen sale del ancho.
    const alto = 270 * 0.46, margen = Number(/\.cara-fila \.cara-p \{ flex: none; margin: 0 -([\d.]+)%/.exec(readFileSync("src/campana/cara/cara.css", "utf8"))?.[1]);
    const paso = alto - (2 * margen * 390) / 100;
    expect(paso).toBeLessThan(alto * 0.9);
    expect(paso).toBeGreaterThan(alto * 0.7);
  });

  it("en un celular de tres puntos por píxel baja la misma imagen al doble, en los dos lugares donde se usa: estirada se veía blanda", () => {
    const css = readFileSync("src/campana/cara/cara.css", "utf8"), fina = css.indexOf('@media (min-resolution: 2.5dppx) { .cara-p.cara-otra, .cara-atras .cara-otra::after { background-image: url("/gente/grupo-fino.webp"); } }');
    // Va después de las otras dos, y les cambia solo la imagen: el lugar de cada persona es el mismo.
    expect(fina).toBeGreaterThan(css.lastIndexOf('url("/gente/grupo.webp")'));
  });

  it("son los muñecos de muestra del sitio, y la hoja sabe cuántos hay en la imagen", async () => {
    expect(EN_LA_IMAGEN).toBe(GRUPO.length);
    expect(readFileSync("src/campana/cara/cara.css", "utf8")).toContain(`.cara-p.cara-otra { background: url("/gente/grupo.webp") calc(var(--k) * 100% / ${GRUPO.length - 1}) 0 / ${GRUPO.length}00% 100% no-repeat`);
    const { raiz } = await montar(), van = [...raiz.querySelectorAll<HTMLElement>(".cara-otra")].map((x) => x.style.getPropertyValue("--k"));
    expect(new Set(van).size).toBe(GRUPO.length);
    expect(raiz.querySelector(".cara-otra")?.childElementCount).toBe(0);
  });
});

describe("la fiesta", () => {
  it("es una sola vez y solo de quien ganó", async () => {
    // El celular de siempre festeja con su propio festejo. En el armado ese import sale de esta carpeta.
    const { raiz } = await montar(gano), seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement, vibrar = vi.fn();
    festejar(seccion, { grande: true, reducido: false, vibrar });
    expect(vibrar).toHaveBeenCalledWith([80, 60, 80, 60, 80]);
    vestir(raiz);
    vestir(raiz);
    expect(raiz.querySelectorAll(".cara-papelitos")).toHaveLength(1);
  });

  it.each([["con su muñeco", true], ["sin que llegue ninguno", false]] as const)("quien no ganó se ve a sí misma con la gente que festeja, %s: ni el premio ni un ganador inventado", async (_, llega) => {
    if (!llega) contesta = async () => null;
    // Otra persona en cada vuelta: la página recuerda los dibujos de quien ya estaba.
    const nombre = llega ? "Nora Q." : "Beto R.";
    const { raiz } = await montar({ ...otra, sesion: async () => ({ ...SESION, nombre }) }), seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    // Lo que deja dicho el momento de saber quién ganó (`campana/momento.ts`).
    seccion.dataset.fiesta = "1";
    for (let vez = 0; vez < 2; vez++) {
      // Repintar la misma pantalla no tira más papelitos.
      vestir(raiz);
      await asentar();
      expect(escenaDe(raiz)?.escena).toBe("otra");
      expect(raiz.querySelector(".cara-otra")).not.toBeNull();
      expect(raiz.querySelector(".cara.cara-festejan .cara-fila")).not.toBeNull();
      expect(raiz.querySelectorAll(".cara-papelitos")).toHaveLength(1);
      // Ni el premio en grande, que se leía como Ganaste, ni el gesto de quien gana. Lo que Comprobar yo copia de acá es su persona.
      expect(raiz.querySelector(".cara-premio, .cara-gano")).toBeNull();
      expect(raiz.querySelectorAll(".cara-yo img")).toHaveLength(llega ? 1 : 0);
    }
    expect(new Set(pedidos.map((p) => p.quien))).toEqual(new Set([nombre]));
    expect(pedidos.map((p) => p.gesto)).not.toContain("gana");
  });

  it("quien vuelve a abrir la campaña y no ganó se ve a sí misma, sin la fiesta de antes", async () => {
    const { raiz } = await montar(otra);
    expect(escenaDe(raiz)?.escena).toBe("otra");
    expect(raiz.querySelector(".cara-festejan, .cara-papelitos, .cara-premio")).toBeNull();
  });

  it("con movimiento reducido no cae nada, y al anotarse tampoco", async () => {
    const { raiz } = await montar(gano), seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    festejar(seccion, { grande: true, reducido: true, vibrar: () => undefined });
    festejar(seccion, { grande: false, reducido: false, vibrar: () => undefined });
    vestir(raiz);
    expect(raiz.querySelector(".cara-papelitos")).toBeNull();
  });
});
