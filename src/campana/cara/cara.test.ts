// @vitest-environment jsdom
/** La gente y los premios del celular: acompañan a la pantalla y no la cambian. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cuaderno, TrazoDePrueba, type Pintada } from "../../ayuda-de-pruebas-figura";
import { asentar, prepararCelular, propio, SESION } from "../celular-falso";
import type { DepsDelCelular } from "../celular";
import { setLang } from "../../idioma";
import { medidas } from "../../personajes/figuras";
import { HUECO, HUECO_ORO, TONOS_GANA } from "../../personajes/tonos";
import { cuantaGente, escenaDe, vestir } from "./cara";
import { montarCelular } from "./celular";
import { estado } from "./estado";
import { festejar } from "./festejo";

/** Lo pintado en cada lienzo, y los colores que se ven. */
let hojas: Pintada[][] = [];
const pintados = (): string[] => [...new Set(hojas.flat().map((p) => p.color))];
HTMLCanvasElement.prototype.getContext = (() => {
  const { c, pintadas } = cuaderno();
  hojas.push(pintadas);
  return c;
}) as never;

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

describe("la gente de atrás en la cuenta regresiva", () => {
  it("salta entera: lo que la funde con el piso no le corta la cabeza ni el gorro", () => {
    const css = readFileSync("src/campana/cara/cara.css", "utf8"), regla = /\.cara-atras \{([^}]*)\}/.exec(css)?.[1] ?? "", salto = Number(/cara-salta \{[^@]*translateY\(-([\d.]+)%\)/.exec(css)?.[1]);
    const alto = Number(/ 0 100% \/ 100% (\d+)%/.exec(regla)?.[1]);
    expect(salto).toBeGreaterThan(0);
    // La caja de la máscara sigue para arriba más de lo que saltan, y afuera de la fila no recorta.
    expect(alto - 100).toBeGreaterThan(salto);
    expect(regla).toContain("no-clip");
  });
});

const cara = (raiz: ParentNode): HTMLElement | null => raiz.querySelector(".cara");
const sinLaCara = (raiz: HTMLElement): string => {
  const copia = raiz.cloneNode(true) as HTMLElement;
  copia.querySelectorAll(".cara").forEach((x) => x.remove());
  copia.querySelectorAll(".con-cara").forEach((x) => x.classList.remove("con-cara"));
  return copia.innerHTML;
};
const adentro = { sesion: async () => SESION, yo: async () => propio() } satisfies Partial<DepsDelCelular>;
const gano = { sesion: async () => SESION, yo: async () => ({ ...propio("sorteada"), gano: true }) } satisfies Partial<DepsDelCelular>;

beforeEach(() => {
  sessionStorage.clear();
  hojas = [];
  vi.stubGlobal("Path2D", TrazoDePrueba);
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
    expect(cara(raiz)?.querySelectorAll(".cara-otra")).toHaveLength(12);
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
    expect(cara(raiz)?.querySelectorAll(".cara-yo canvas").length).toBeGreaterThan(0);
    const conCara = sinLaCara(raiz);
    const { raiz: deSiempre } = await prepararCelular(cambios);
    expect(conCara).toBe(deSiempre.innerHTML);
  });

  it("el amarillo es solo de quien ganó", async () => {
    await montar(adentro);
    expect(pintados().length).toBeGreaterThan(0);
    // El dorado de la ropa y el resplandor.
    const dorados = [HUECO_ORO, TONOS_GANA.claro.brillo?.[1]];
    for (const color of dorados) expect(pintados()).not.toContain(color);
    await montar(gano);
    for (const color of dorados) expect(pintados()).toContain(color);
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
  it.each([[0, 0], [1, 1], [5, 5], [300, 12]])("antes de anotarse, con %i en la lista se ven %i", (total, ve) => expect(cuantaGente("previa", total)).toBe(ve));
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
    const guardado = Object.values({ ...sessionStorage }).join(" ");
    expect(guardado).toMatch(/#[\da-f]{6}/);
    expect(guardado.toLowerCase()).not.toMatch(/nora|beltrana/);
    await montar();
    expect(Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara."))).toEqual([]);
  });

  it("quien recarga se sigue viendo, aunque la página ya no sepa su nombre", async () => {
    await montar({ sesion: async () => SESION });
    const [llave = ""] = Object.keys({ ...sessionStorage }).filter((k) => k.startsWith("tinkazo.cara."));
    const suyo = sessionStorage.getItem(llave);
    vi.resetModules();
    const otra = await import("./cara");
    const { raiz } = await montar(adentro);
    estado.nombre = null;
    cara(raiz)?.remove();
    const suyos = pintados();
    expect(suyos).not.toContain(HUECO);
    hojas = [];
    otra.vestir(raiz);
    expect(cara(raiz)?.querySelectorAll(".cara-yo canvas")).toHaveLength(2);
    // Con sus colores, y no como la silueta de quien no tiene nombre.
    expect(pintados().length).toBeGreaterThan(8);
    expect(suyos).toEqual(expect.arrayContaining(pintados()));
    expect(sessionStorage.getItem(llave)).toBe(suyo);
  });

  it("un dibujo guardado que no lo es se ignora", async () => {
    sessionStorage.setItem("tinkazo.cara.demo", JSON.stringify([[["#123456"], ["url(x)"]], ["<img src=x>"], ["012/01"], [7]]));
    vi.resetModules();
    const otra = await import("./cara");
    const { raiz } = await montar(adentro);
    cara(raiz)?.remove();
    otra.vestir(raiz);
    expect(raiz.querySelector("img")).toBeNull();
    expect(cara(raiz)?.querySelector(".cara-yo")).not.toBeNull();
  });

  it("un nombre raro no se vuelve código", async () => {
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
    const { ancho, alto: suAlto } = medidas("chico"), paso = alto - (2 * margen * 390) / 100;
    expect(paso).toBeLessThan((alto * ancho) / suAlto);
    expect(paso).toBeGreaterThan(alto * 0.7);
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

  it("con movimiento reducido no cae nada, y al anotarse tampoco", async () => {
    const { raiz } = await montar(gano), seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    festejar(seccion, { grande: true, reducido: true, vibrar: () => undefined });
    festejar(seccion, { grande: false, reducido: false, vibrar: () => undefined });
    vestir(raiz);
    expect(raiz.querySelector(".cara-papelitos")).toBeNull();
  });
});
