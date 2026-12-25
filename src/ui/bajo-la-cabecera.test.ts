// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ponerBajoLaCabecera } from "./bajo-la-cabecera";

/** Lo que se agrega debajo de la cabecera nueva, que es fija: tiene su lugar, y en la herramienta va arriba de la tecla. */
const leer = (f: string): string => readFileSync(join(process.cwd(), f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const turno = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const linea = (id: string): HTMLElement => Object.assign(document.createElement("aside"), { id, innerHTML: "<button>Entrar</button>" });

beforeEach(() => {
  document.body.removeAttribute("data-mundo-vivo");
  document.body.innerHTML = '<header class="s-cab"></header><main><div id="tecla"><p class="mu-nota"></p></div></main>';
});

describe("una línea debajo de la cabecera", () => {
  it("en la página va justo después de la cabecera", () => {
    ponerBajoLaCabecera(linea("una"));
    expect(document.querySelector("header")?.nextElementSibling?.id).toBe("una");
  });

  it("en la herramienta, que tapa la página entera, va arriba de la tecla, y se muda sola en los dos sentidos sin soltar el foco", async () => {
    const una = linea("una");
    ponerBajoLaCabecera(una);
    una.querySelector("button")?.focus();
    document.body.setAttribute("data-mundo-vivo", "");
    await turno();
    expect(document.getElementById("tecla")?.firstElementChild).toBe(una);
    expect(una.contains(document.activeElement)).toBe(true);
    document.body.removeAttribute("data-mundo-vivo");
    await turno();
    expect(document.querySelector("header")?.nextElementSibling).toBe(una);
  });

  it("con la lista vacía la tecla está escondida: va en la hoja, y pasa arriba de la tecla cuando la mesa aparece", async () => {
    document.body.innerHTML = '<header class="s-cab"></header><main><div class="mu-hoja"><button class="mu-tecla"></button><section id="momento-mesa" hidden><div id="tecla"></div></section></div></main>';
    document.body.setAttribute("data-mundo-vivo", "");
    const una = linea("una"), hoja = document.querySelector(".mu-hoja"), mesa = document.getElementById("momento-mesa") as HTMLElement;
    ponerBajoLaCabecera(una);
    const lugar = hoja?.querySelector(":scope > .mu-lineas");
    expect(una.parentElement).toBe(lugar);
    // Otra línea va al mismo lugar, una debajo de la otra: ninguna tapa a la otra.
    const otra = linea("otra");
    ponerBajoLaCabecera(otra);
    expect([...(lugar?.children ?? [])]).toEqual([otra, una]);
    expect(hoja?.querySelectorAll(".mu-lineas")).toHaveLength(1);
    otra.remove();
    mesa.hidden = false;
    await turno();
    expect(document.getElementById("tecla")?.firstElementChild).toBe(una);
    mesa.hidden = true;
    await turno();
    expect(una.parentElement).toBe(lugar);
    // Al irse el mundo la hoja pierde su clase, y la línea no queda ahí adentro.
    hoja?.classList.remove("mu-hoja");
    document.body.removeAttribute("data-mundo-vivo");
    await turno();
    expect(document.querySelector("header")?.nextElementSibling).toBe(una);
  });

  it("la que ya se sacó no vuelve", async () => {
    const una = linea("una");
    ponerBajoLaCabecera(una);
    una.remove();
    document.body.setAttribute("data-mundo-vivo", "");
    await turno();
    expect(document.getElementById("una")).toBeNull();
  });
});

describe("la cabecera fija deja lugar", () => {
  const marco = leer("src/sitio/marco.css");
  it("a lo que venga justo después, sea lo que sea, con el alto de cada tamaño", () => {
    const alto = [...marco.matchAll(/\.s-cab \.bar \{[^}]*?\bheight: (\d+)px/g)].map(([, px]) => px);
    const lugar = [...marco.matchAll(/\.s-cab \+ :not\(main\) \{ margin-top: calc\((\d+)px/g)].map(([, px]) => px);
    expect(alto).toEqual(["66", "78"]);
    expect(lugar).toEqual(alto);
  });

  it("quien pone algo después de la cabecera es una de las líneas conocidas: una nueva se mira antes en un navegador", () => {
    const conocidas = ["src/ui/bajo-la-cabecera.ts", "src/ui/sin-cuenta-franja.ts", "src/ui/wallet-ui.ts"];
    const todos = Object.keys(import.meta.glob("../**/*.ts")).map((f) => f.replace(/^\.\.\//, "src/").replace(/^\.\//, "src/ui/")).filter((f) => !f.endsWith(".test.ts"));
    expect(todos.length).toBeGreaterThan(300);
    expect(todos.filter((f) => /\bcabecera\.after\(/.test(leer(f))).sort()).toEqual(conocidas);
  });

  it("el cupón y el premio pasan por acá", () => {
    for (const f of ["src/ui/cupon-enlace-entorno.ts", "src/ingreso/premio.ts", "src/ui/premio-esperando.ts"]) expect(leer(f), f).toMatch(/insertar: ponerBajoLaCabecera\b|\bponerBajoLaCabecera\(/);
  });

  it("en la herramienta la línea del cupón se ve arriba de la tecla", () => {
    expect(leer("src/ui/cupon-franja.css")).toContain(":is(#tecla#tecla, .mu-lineas) > :is(#cupon-franja, #in-premio, #premio-espera, #premios-sin-mandar)");
    // Con la lista vacía comparten un lugar que las apila, y la escena les deja el alto que de verdad tienen.
    expect(leer("src/ui/cupon-franja.css")).toMatch(/\.mu-lineas \{[^}]*flex-direction: column/);
    expect(leer("src/ui/cupon-franja.css")).toContain("padding-bottom: calc(var(--mu-lineas");
  });

  it("el premio que alguien ganó no esconde los que su empresa debe en una compu: solo donde las dos líneas no entran", () => {
    const reglas = [...leer("src/ui/cupon-franja.css").matchAll(/@media ([^{@]*?) \{ ([^@]*?display: none; \} \})/g)].filter(([, , que]) => que?.includes("#premios-sin-mandar:not("));
    expect(reglas.map(([, donde]) => donde)).toEqual(["(max-height: 700px), (max-width: 699px) and (max-height: 800px)"]);
  });
});
