// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cascada } from "../ventanas/cascada-prueba";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import { HUECO_ORO } from "../../personajes/tonos";
import { acomodarLaTabla, delMedioHaciaAfuera, dePregunta, filasDeLaFoto, pisoDeLaLista, ponerNoEsta, tablaDeGanadores, vestirLaNoche, type Ganador } from "./ganaron";

/** La foto de la noche (#773): todos arriba del escenario, y el lector los oye en el orden de los premios. */
const ganan = (n: number, premio = (k: number): string => `Premio ${k}`): Ganador[] => Array.from({ length: n }, (_, k) => ({ nombre: `Persona ${k + 1}`, clave: null, premio: premio(k), lugar: k }));
/** Una pantalla de mentira: jsdom no mide nada. */
function medir(tabla: HTMLElement, W: number, H: number, letrero = 90): void {
  Object.defineProperties(tabla, { clientWidth: { value: W }, clientHeight: { value: H } });
  for (const d of tabla.querySelectorAll(".sg-dice")) Object.defineProperty(d, "offsetHeight", { value: letrero });
}
const x = (li: Element): number => parseFloat((li as HTMLElement).style.left);
const alto = (li: Element): number => parseFloat((li as HTMLElement).style.getPropertyValue("--alto"));
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("dónde va cada quien", () => {
  it("la primera persona va al medio, y las demás hacia afuera", () => {
    expect(delMedioHaciaAfuera([1, 2, 3, 4, 5])).toEqual([5, 3, 1, 2, 4]);
    expect(delMedioHaciaAfuera([1])).toEqual([1]);
  });
  it("en la compu seis van en una fila, y en el celular en dos", () => {
    expect(filasDeLaFoto(6, 1290, 520, 110).filas).toBe(1);
    expect(filasDeLaFoto(6, 370, 600, 90).filas).toBe(2);
    for (const n of [1, 2, 3, 6, 8, 24]) for (const [W, H] of [[1290, 520], [370, 600], [1800, 800]] as const) {
      const q = filasDeLaFoto(n, W, H, 90);
      expect(q.ancho * Math.ceil(n / q.filas), `${n} en ${W}`).toBeLessThanOrEqual(W);
      expect(q.figura * 1.12 + 90, `${n} en ${W}`).toBeLessThanOrEqual(q.alto + 0.01);
    }
  });
  it("el premio mayor va en el medio y más arriba, y el orden de la página es el de los premios", () => {
    const tabla = tablaDeGanadores(ganan(5));
    medir(tabla, 1290, 520);
    acomodarLaTabla(tabla);
    const lis = [...tabla.children];
    expect(lis.map((li) => li.querySelector("b")?.textContent)).toEqual(["Persona 1", "Persona 2", "Persona 3", "Persona 4", "Persona 5"]);
    expect(tabla.querySelectorAll(".sg-mayor")).toHaveLength(1);
    expect(lis[0]?.classList.contains("sg-mayor")).toBe(true);
    expect(x(lis[0] as Element)).toBe(645);
    for (const li of lis.slice(1)) expect(alto(li)).toBeLessThan(alto(lis[0] as Element));
  });
  it("la pregunta de No está entra entera en la pantalla, también la de quien está en la punta", () => {
    for (const [n, W, H] of [[3, 338, 430], [4, 300, 460], [5, 338, 430], [6, 370, 600], [1, 300, 330], [5, 1290, 520]] as const) {
      vi.stubGlobal("innerWidth", W + 20);
      const tabla = tablaDeGanadores(ganan(n));
      medir(tabla, W, H);
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-en-lista"), `${n} en ${W}`).toBe(false);
      for (const li of tabla.children as HTMLCollectionOf<HTMLElement>) {
        const medio = x(li) + parseFloat(li.style.getPropertyValue("--corre")), mitad = Math.max(dePregunta(), parseFloat(li.style.width)) / 2;
        expect(medio - mitad, `${n} en ${W}`).toBeGreaterThanOrEqual(-1);
        expect(medio + mitad, `${n} en ${W}`).toBeLessThanOrEqual(W + 1);
      }
    }
    const hoja = readFileSync(join(process.cwd(), "src/ui/show/show.css"), "utf8").split("\n").find((l) => l.startsWith(":is(.sg-al-pie .sg-tabla, .sg-bloques:not(.sg-en-lista)) .sg-ausente:has(.ausente-q)")) ?? "";
    expect(hoja).toContain("translate: calc(-50% + var(--corre, 0px)) 0");
  });
  it("en la lista cada renglón mide lo que lleva adentro, y no se pisa con el de abajo", () => {
    expect(readFileSync(join(process.cwd(), "src/ui/show/show.css"), "utf8")).toMatch(/\.sg-tabla \{[^}]*grid-auto-rows: max-content;/);
  });
  it("en una pantalla parada la letra sigue al ancho de cada quien, así el nombre no se parte a la mitad", () => {
    vi.stubGlobal("innerWidth", 820);
    vi.stubGlobal("innerHeight", 1180);
    const letra = (n: number, W: number, H: number): string => {
      const tabla = tablaDeGanadores(ganan(n));
      medir(tabla, W, H);
      acomodarLaTabla(tabla);
      return tabla.style.getPropertyValue("--l");
    };
    expect([letra(14, 738, 772), letra(3, 738, 772)]).toEqual(["18px", "30px"]);
  });
  it("si diez no entran en un celular van de a dos por renglón, y en la compu siguen como estaban", () => {
    // Con el zoom al 200 % en un celular, de a dos quedaba una letra por renglón.
    for (const [ancho, alto, dos] of [[360, 640, true], [844, 390, true], [1366, 768, false], [195, 422, false], [206, 392, false]] as const) {
      vi.stubGlobal("innerWidth", ancho);
      vi.stubGlobal("innerHeight", alto);
      const tabla = tablaDeGanadores(ganan(16));
      medir(tabla, 292, 330);
      Object.defineProperty(tabla, "scrollHeight", { value: 700 });
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-dos"), `${ancho} por ${alto}`).toBe(dos);
    }
  });
  describe("con más de seis, quién ganó se lee desde el fondo", () => {
    /** La letra con que queda una lista que suelta entra hasta con `suelta` px y con los renglones más juntos hasta con `junta`. */
    const queda = (n: number, W: number, H: number, suelta: number, junta: number, op: { turnos?: boolean } = {}): [letra: string, apretada: boolean, sigueAbajo: boolean] => {
      vi.stubGlobal("innerWidth", W);
      vi.stubGlobal("innerHeight", H);
      const tabla = tablaDeGanadores(ganan(n), { enElMundo: true, ...op }), px = (): number => parseFloat(tabla.style.getPropertyValue("--l"));
      medir(tabla, W * 0.9, 600);
      Object.defineProperty(tabla, "scrollHeight", { configurable: true, get: () => (px() <= (tabla.classList.contains("sg-apretada") ? junta : suelta) ? 600 : 700) });
      acomodarLaTabla(tabla);
      return [tabla.style.getPropertyValue("--l"), tabla.classList.contains("sg-apretada"), tabla.classList.contains("sg-hay-mas")];
    };
    it("en el proyector y en la compu los nombres crecen, y para eso los renglones van más juntos", () => {
      expect(queda(10, 1920, 1080, 30, 60)).toEqual(["39px", true, false]);
      expect(queda(7, 1366, 768, 22, 60)).toEqual(["28px", true, false]);
      // Si suelta ya entra más grande, sigue suelta.
      expect(queda(10, 1920, 1080, 44, 60)).toEqual(["44px", false, false]);
    });
    it("si con esa letra no entran todos, la más grande con que entran: nadie queda abajo ni se lee más chico que antes", () => {
      expect(queda(20, 1920, 1080, 29, 33)).toEqual(["33px", true, false]);
      expect(queda(20, 1920, 1080, 31, 31)).toEqual(["31px", true, false]);
      expect(queda(40, 1920, 1080, 10, 28)).toEqual(["28px", true, false]);
      expect(queda(300, 1920, 1080, 5, 5)).toEqual(["28px", true, true]);
    });
    it("con seis o menos, en el celular, en una pantalla parada y en un orden de turnos queda como estaba", () => {
      expect(queda(6, 1920, 1080, 30, 60)).toEqual(["30px", false, false]);
      expect(queda(10, 412, 785, 20, 60)).toEqual(["20px", false, false]);
      expect(queda(10, 820, 1180, 32, 60)).toEqual(["32px", false, false]);
      expect(queda(10, 1920, 1080, 30, 60, { turnos: true })).toEqual(["30px", false, false]);
      expect([[6, 1920, 1080], [10, 1920, 1080], [10, 1366, 768], [10, 412, 785], [10, 844, 390]].map(([n = 0, W, H]) => (vi.stubGlobal("innerWidth", W), vi.stubGlobal("innerHeight", H), pisoDeLaLista(n)))).toEqual([28, 39, 28, 18, 18]);
    });
    it("arriba de sus bloques también crecen, en más filas si hace falta, y si así no entran van en la lista", () => {
      const bloques = (n: number, W: number, H: number, letrero: (px: number) => number, alto = 780): [string, boolean] => {
        vi.stubGlobal("innerWidth", W);
        vi.stubGlobal("innerHeight", H);
        const tabla = tablaDeGanadores(ganan(n, () => "Bicicleta con casco"));
        Object.defineProperties(tabla, { clientWidth: { value: W * 0.9 }, clientHeight: { value: alto } });
        for (const d of tabla.querySelectorAll(".sg-dice")) Object.defineProperty(d, "offsetHeight", { get: () => letrero(parseFloat(tabla.style.getPropertyValue("--l"))) });
        acomodarLaTabla(tabla);
        return [tabla.style.getPropertyValue("--l"), tabla.classList.contains("sg-en-lista")];
      };
      expect(bloques(10, 1920, 1080, (px) => px * 2.6)).toEqual(["39px", false]);
      expect(bloques(10, 1366, 768, (px) => px * 2.6, 520)).toEqual(["28px", false]);
      expect(bloques(7, 1366, 768, (px) => px * 2.6, 520)).toEqual(["28px", false]);
      expect(bloques(6, 1920, 1080, (px) => px * 2.6)).toEqual(["29px", false]);
      expect(bloques(10, 1920, 1080, (px) => (px > 30 ? 340 : 100))[1]).toBe(true);
    });
  });
  it("con premios de nombre largo, de a dos ocuparían más: van de a uno, y se nota que hay más abajo", () => {
    vi.stubGlobal("innerWidth", 277);
    vi.stubGlobal("innerHeight", 492);
    const tabla = tablaDeGanadores(ganan(16));
    medir(tabla, 240, 180);
    Object.defineProperty(tabla, "scrollHeight", { configurable: true, get: () => (tabla.classList.contains("sg-dos") ? 400 : 260) });
    acomodarLaTabla(tabla);
    expect([tabla.classList.contains("sg-dos"), tabla.classList.contains("sg-hay-mas")]).toEqual([false, true]);
    // Con más lugar entran todos, y ya no hay nada abajo.
    Object.defineProperty(tabla, "scrollHeight", { configurable: true, get: () => 180 });
    acomodarLaTabla(tabla);
    expect(tabla.classList.contains("sg-hay-mas")).toBe(false);
  });
  it("en la tableta, un premio o un apellido con una palabra que no entra en su bloque va en la lista: se partía o lo tapaba el de al lado", () => {
    vi.stubGlobal("innerWidth", 768);
    vi.stubGlobal("innerHeight", 1024);
    const enLista = (premio: string, nombre = "Beto Mamani"): boolean => {
      const tabla = tablaDeGanadores(ganan(5, (k) => (k === 1 ? premio : "Buzo")).map((g) => ({ ...g, nombre })));
      medir(tabla, 691, 700, 200);
      acomodarLaTabla(tabla);
      return tabla.classList.contains("sg-en-lista");
    };
    // Una que no entra con los cinco en una fila va en dos, con la letra entera. La lista queda para la que tampoco entra así.
    expect([enLista("Vale de compra en el supermercado"), enLista("Electrodomesticos"), enLista("Beca", "Ana Schwarzenbergerova"), enLista("Otorrinolaringologistas")]).toEqual([false, false, false, true]);
    const hojas = ["show", "quien-falta"].map((x) => readFileSync(join(process.cwd(), `src/ui/show/${x}.css`), "utf8"));
    // Mamani son seis letras anchas, y mide 4 em: con 145 del ancho entra, y con 167 no.
    for (const hoja of hojas) for (const [, cuanto] of hoja.matchAll(/([\d.]+)cqi \/ var\(--largo\)/g)) expect((Number(cuanto) / 6) * 4).toBeLessThan(100);
    expect(hojas[1]).toMatch(/\.sg-tabla\.sg-bloques:not\(\.sg-en-lista\) \.sg-premio \{[^}]*overflow-wrap: anywhere;[^}]*font-size: clamp\(12px, 145cqi/);
  });
  it("con diez en una compu, un premio de palabras largas se lee desde el fondo: van en dos filas antes que con letra de 12 px", () => {
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    const anchos = (premio: string, n = 10): number[] => {
      const tabla = tablaDeGanadores(ganan(n, (k) => `${premio} ${k}`));
      medir(tabla, 1290, 560, 120);
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-en-lista")).toBe(false);
      return [...tabla.children].map((li) => parseFloat((li as HTMLElement).style.width));
    };
    // La letra sale del ancho del bloque: 145 % de lo que mide, repartido en las letras de la palabra más larga.
    for (const ancho of anchos("Vale para el supermercado")) expect((ancho * 1.45) / "supermercado".length).toBeGreaterThanOrEqual(16);
    // Con nombres cortos también: en una sola fila, los diez iban con letra de 20 px.
    expect((Math.min(...anchos("Buzo")) / 0.94) * 0.17).toBeGreaterThan(28);
    expect(Math.max(...anchos("Buzo", 6))).toBeLessThan(240);
  });
  it("con varias filas el premio mayor no pisa a sus vecinos: con nombres largos les tapaba letras", () => {
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    const tabla = tablaDeGanadores(ganan(10, (k) => `Vale para el supermercado ${k}`));
    medir(tabla, 1290, 560, 120);
    acomodarLaTabla(tabla);
    const mayor = tabla.querySelector(".sg-mayor") as HTMLElement, van = ([...tabla.children] as HTMLElement[]).filter((li) => li.style.bottom === mayor.style.bottom).map((li) => ({ x: parseFloat(li.style.left), w: parseFloat(li.style.width) })).sort((a, b) => a.x - b.x);
    expect(tabla.classList.contains("sg-varias-filas")).toBe(true);
    van.slice(1).forEach((b, i) => expect(b.x - b.w / 2).toBeGreaterThanOrEqual((van[i]?.x ?? 0) + (van[i]?.w ?? 0) / 2));
  });
  it("de a dos por renglón no va si igual hay que correr la lista y un nombre pasa de tres renglones", () => {
    vi.stubGlobal("innerWidth", 320);
    vi.stubGlobal("innerHeight", 568);
    const deADos = (nombre: number, alto: number): boolean => {
      const tabla = tablaDeGanadores(ganan(16));
      medir(tabla, 292, 330);
      Object.defineProperty(tabla, "scrollHeight", { configurable: true, get: () => (tabla.classList.contains("sg-dos") ? alto : 500) });
      for (const b of tabla.querySelectorAll("b")) Object.defineProperty(b, "offsetHeight", { value: nombre });
      acomodarLaTabla(tabla);
      return tabla.classList.contains("sg-dos");
    };
    // Tres renglones; seis, y no entran; seis, pero así se ven todos.
    expect([deADos(53, 480), deADos(106, 480), deADos(106, 330)]).toEqual([true, false, true]);
  });
  it("con el zoom al 200 % en un celular, el QR no le saca el ancho a los nombres", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/show/despues.css"), "utf8"), suyas = /@media \(max-width: 260px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    // Tres veces `#_`: quien-falta.css dice lo contrario y puede llegar después.
    expect(suyas).toMatch(/:is\(\.sala\.sg-con-qr, #_#_#_\) \{ --sg-lq: 56px; \}/);
    expect(suyas).toMatch(/:is\(\.sg-con-qr \.sg-titulo, #_#_#_\) \{ margin-top: 56px; padding: 0; font-size: 22px; \}/);
    expect(suyas).toMatch(/:is\(\.sg-con-qr :is\(\.sg-tabla, \.sg-tabla li\), #_#_#_\) \{ min-height: 0; margin-left: 0; \}/);
    // La figura y el dibujo del premio, al lado, mandaban el nombre a otro renglón, que no se llegaba a ver.
    expect(suyas).toMatch(/\.sg-tabla :is\(\.sg-quien, \.sg-cosa\), #_#_#_\) \{ display: none; \}/);
  });
  it("al 200 % y con las barras del navegador, el alto es del primer nombre: entre cuántos salió se ve solo si entra", () => {
    const escena = document.createElement("div");
    escena.innerHTML = '<div class="sala sg sg-todos sg-con-qr"><h2 class="sg-titulo">Ganaron<small class="sg-entre">Salieron entre 14 personas</small></h2></div>';
    document.body.replaceChildren(escena);
    const se = (ancho: number, alto: number): string | null => cascada(["src/ui/show/show.css", "src/ui/show/ganaron.css", "src/ui/show/despues.css"], { ancho, alto })(escena.querySelector(".sg-entre") as Element, "display");
    expect(se(195, 332)).toBe("none");
    for (const [ancho, alto] of [[195, 422], [390, 844], [844, 390], [1366, 768]] as const) expect(se(ancho, alto), `${ancho} por ${alto}`).not.toBe("none");
  });
  it("cada nombre lleva lo que mide su palabra más larga: la letra se achica antes de partirla", () => {
    const [li] = tablaDeGanadores([{ nombre: "Maximiliano Paz", clave: null, premio: "", lugar: 0 }], { turnos: true }).children, b = li?.querySelector<HTMLElement>(".pantalla-nombre");
    expect(b?.textContent).toBe("Maximiliano Paz");
    expect(Number(b?.style.getPropertyValue("--largo"))).toBe(11);
  });
  it("con el mismo premio para todos nadie es el mayor", () => {
    const tabla = tablaDeGanadores(ganan(3, () => "Termo"));
    medir(tabla, 1290, 520);
    acomodarLaTabla(tabla);
    expect(tabla.querySelector(".sg-mayor")).toBeNull();
  });
  it("si no entran arriba de bloques, o son más de 24, es una lista que se recorre", () => {
    const apretada = tablaDeGanadores(ganan(16));
    medir(apretada, 292, 330);
    acomodarLaTabla(apretada);
    expect(apretada.classList.contains("sg-en-lista")).toBe(true);
    expect((apretada.firstElementChild as HTMLElement).style.left).toBe("");
    const muchos = tablaDeGanadores(ganan(300));
    expect(muchos.classList.contains("sg-bloques")).toBe(false);
    expect(muchos.children).toHaveLength(300);
  });
});

describe("lo que se puede hacer", () => {
  const uno = (): HTMLCanvasElement => document.createElement("canvas");
  it("No está se suma una sola vez, y no a quien ya había ganado antes", () => {
    const tabla = tablaDeGanadores([{ nombre: "Ana", clave: null, premio: "Bici", lugar: -1 }, ...ganan(2)]);
    const boton = (k: number): HTMLElement | null => (k < 0 ? null : Object.assign(document.createElement("div"), { className: "ausente" }));
    ponerNoEsta(tabla, boton);
    ponerNoEsta(tabla, boton);
    expect([...tabla.children].map((li) => li.querySelectorAll(".ausente").length)).toEqual([0, 1, 1]);
  });
  it("en un orden de turnos no hay rayos ni luz de quien gana, y lo dibujado no lo oye el lector", () => {
    const raiz = document.createElement("div");
    vestirLaNoche(raiz, { juego: "race", otros: [null, null], turnos: true, muneco: uno });
    expect(raiz.querySelector(".sg-rayos, .sg-halo")).toBeNull();
    for (const c of raiz.children) expect(c.getAttribute("aria-hidden")).toBe("true");
    expect(raiz.querySelectorAll(".sg-gente canvas")).toHaveLength(2);
  });
  it("a quien mira y le falta su muñeco no se lo ve, y aparece cuando llega: nunca de otra manera", () => {
    const raiz = document.createElement("div"), hay = new Set<unknown>([null]);
    const sumar = vestirLaNoche(raiz, { juego: "race", otros: [clave("Ana Rojas"), null], turnos: false, muneco: (k) => (hay.has(k) ? uno() : null) }), gente = (): string[] => [...raiz.querySelectorAll(".sg-gente i")].map((i) => [...i.children].map((x) => x.tagName).join());
    expect(gente()).toEqual(["", "CANVAS"]);
    hay.add(clave("Ana Rojas"));
    sumar();
    sumar();
    expect(gente()).toEqual(["CANVAS", "CANVAS"]);
  });
  it("quien pidió menos movimiento no ve caer papelitos", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion") }));
    const raiz = document.createElement("div");
    vestirLaNoche(raiz, { juego: "race", otros: [], turnos: false, muneco: uno });
    expect(raiz.querySelector(".sg-papel")).toBeNull();
  });
});
