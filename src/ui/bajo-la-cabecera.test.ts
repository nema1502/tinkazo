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
  document.body.innerHTML = '<header class="s-cab"></header><main><div class="mu-hoja"><div class="mu-escena"></div><section id="momento-mesa"><div id="tecla"><p class="mu-nota"></p></div></section></div></main>';
});

describe("una línea debajo de la cabecera", () => {
  it("en la página va justo después de la cabecera", () => {
    ponerBajoLaCabecera(linea("una"));
    expect(document.querySelector("header")?.nextElementSibling?.id).toBe("una");
  });

  it("en la herramienta, que tapa la página entera, va en la hoja y no con la tecla, que queda pegada: ahí tapaba cómo salen los premios. Se muda sola en los dos sentidos sin soltar el foco", async () => {
    const una = linea("una");
    ponerBajoLaCabecera(una);
    una.querySelector("button")?.focus();
    document.body.setAttribute("data-mundo-vivo", "");
    await turno();
    expect(una.closest(".mu-lineas")?.parentElement?.className).toBe("mu-hoja");
    expect(una.closest("#momento-mesa")).toBeNull();
    expect(una.contains(document.activeElement)).toBe(true);
    document.body.removeAttribute("data-mundo-vivo");
    await turno();
    expect(document.querySelector("header")?.nextElementSibling).toBe(una);
  });

  it("la que sale con el resultado va con la tecla. Con la lista vacía esa está escondida: va en la hoja, y pasa arriba de la tecla cuando la mesa aparece", async () => {
    document.body.innerHTML = '<header class="s-cab"></header><main><div class="mu-hoja"><button class="mu-tecla"></button><section id="momento-mesa" hidden><div id="tecla"></div></section></div></main>';
    document.body.setAttribute("data-mundo-vivo", "");
    const una = linea("una"), hoja = document.querySelector(".mu-hoja"), mesa = document.getElementById("momento-mesa") as HTMLElement;
    ponerBajoLaCabecera(una, true);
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

  it("en la herramienta la línea del cupón se ve al pie de la escena, y con gente no queda pegada", () => {
    expect(leer("src/ui/cupon-franja.css")).toContain(".mu-lineas:has(~ #momento-mesa:not([hidden])) { position: relative;");
    expect(leer("src/ui/cupon-franja.css")).toContain(":is(.mu-lineas, #_#_) > :is(#cupon-franja, #in-premio, #premio-espera, #premios-sin-mandar)");
    // En una compu suben delante de la gente y entran con la tecla. En un celular la gente les deja su lugar: encima taparían cómo salen los premios.
    expect(leer("src/ui/cupon-franja.css")).toMatch(/@media \(max-width: 699px\) \{ body\[data-mundo-vivo\]:not\(\[data-mundo-despues\]\) \.mu-hoja:has\(> \.mu-lineas > \*\):has\(> #momento-mesa:not\(\[hidden\]\)\) \.mu-publico \{ display: none; \} \}/);
    expect(leer("src/ui/cupon-franja.css")).toMatch(/@media \(min-width: 700px\) and \(min-height: 481px\) \{\s+body[^{]*\.mu-publico \{ margin-bottom: -76px; \}/);
    // El aviso de los premios que van con su número también sube con ella: la gente lo tapaba.
    expect(leer("src/ui/cupon-franja.css")).toContain(".mu-hoja:has(> .mu-lineas > *) > .mu-escena > :is(.mu-junto, .mu-nota) { position: relative; z-index: 95; }");
    // El cupón que pide entrar va en el lugar de Estás sin cuenta, y de ninguna otra nota. Al lado de otra línea puede quedar escondido: ahí la nota sigue.
    const esconde = leer("src/ui/cupon-franja.css").split("\n").find((l) => l.includes(".mu-nota[data-sin-cuenta]"))?.split(" {")[0] ?? "nada";
    document.body.innerHTML = '<div class="mu-hoja"><div class="mu-lineas"><aside data-modo="entrar"></aside></div><div class="mu-escena"><p class="mu-nota">Es un ejemplo: no se guarda</p></div></div>';
    expect(document.querySelector(esconde)).toBeNull();
    document.querySelector(".mu-nota")?.setAttribute("data-sin-cuenta", "");
    expect(document.querySelector(esconde)).not.toBeNull();
    document.querySelector(".mu-lineas")?.append(linea("premio-espera"));
    expect(document.querySelector(esconde)).toBeNull();
    // Comparten un lugar que las apila, y la escena les deja el alto que de verdad tienen.
    expect(leer("src/ui/cupon-franja.css")).toMatch(/\.mu-lineas \{[^}]*flex-direction: column/);
    expect(leer("src/ui/cupon-franja.css")).toContain("padding-bottom: calc(var(--mu-lineas");
  });

  it("el premio que alguien ganó no esconde los que su empresa debe en una compu: solo donde las dos líneas no entran", () => {
    const reglas = [...leer("src/ui/cupon-franja.css").matchAll(/@media ([^{@]*?) \{ ([^@]*?display: none; \} \})/g)].filter(([, , que]) => que?.includes("#premios-sin-mandar:not("));
    expect(reglas.map(([, donde]) => donde)).toEqual(["(max-height: 700px), (max-width: 699px) and (max-height: 800px)"]);
  });
});
