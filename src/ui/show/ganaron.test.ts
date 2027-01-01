// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cascada } from "../ventanas/cascada-prueba";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import { podiosDe } from "../../games/tres/fiesta/pasos";
import { HUECO_ORO } from "../../personajes/tonos";
import { acomodarLaTabla, delMedioHaciaAfuera, dePregunta, filasDeLaFoto, pisoDeLaLista, tablaDeGanadores, vestirLaNoche, type Ganador } from "./ganaron";
import { ponerNoEsta } from "./no-esta-en-la-tabla";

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
  it("la primera persona va al medio, y las demás hacia afuera, del mismo lado que en el podio en 3D", () => {
    expect(delMedioHaciaAfuera([1, 2, 3, 4, 5])).toEqual([4, 2, 1, 3, 5]);
    expect(delMedioHaciaAfuera([1])).toEqual([1]);
    for (let n = 2; n <= 8; n++) {
      const todos = Array.from({ length: n }, (_, k) => k), en3D = podiosDe(n);
      expect(delMedioHaciaAfuera(todos), `${n}`).toEqual([...todos].sort((a, b) => (en3D[a]?.x ?? 0) - (en3D[b]?.x ?? 0)));
    }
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
  it("con dos filas también: la de atrás lleva un número impar si se puede, y el mayor queda justo al medio", () => {
    for (const [n, W, H, filas] of [[5, 370, 640, [3, 2]], [6, 370, 640, [3, 3]], [9, 1290, 700, [5, 4]], [10, 1290, 700, [5, 5]]] as const) {
      vi.stubGlobal("innerWidth", W < 700 ? 390 : 1366);
      vi.stubGlobal("innerHeight", W < 700 ? 844 : 768);
      const tabla = tablaDeGanadores(ganan(n));
      medir(tabla, W, H);
      acomodarLaTabla(tabla);
      const lis = [...tabla.children] as HTMLElement[], caso = `${n} en ${W}`, van = new Map<number, number>();
      for (const li of lis) van.set(parseFloat(li.style.bottom), (van.get(parseFloat(li.style.bottom)) ?? 0) + 1);
      expect([...van].sort((a, b) => b[0] - a[0]).map(([, cuantos]) => cuantos), caso).toEqual([...filas]);
      expect(x(lis[0] as Element), caso).toBe(W / 2);
      for (const li of lis) expect(Math.abs(x(li) - W / 2) + parseFloat(li.style.width) / 2, caso).toBeLessThanOrEqual(W / 2 + 1);
    }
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
    it("si ni con la letra de siempre entran, baja lo justo y no de golpe a la más chica", () => {
      expect(queda(40, 1920, 1080, 10, 27)).toEqual(["27px", true, false]);
      expect(queda(40, 1366, 768, 10, 18)).toEqual(["18px", true, false]);
      expect(queda(40, 1920, 1080, 10, 16)).toEqual(["16px", true, false]);
    });
    it("en el celular, desde siete en lista, crece solo el nombre hasta 22 px sin esconder a nadie", () => {
      vi.stubGlobal("innerHeight", 844);
      for (const [ancho, n, turnos, cabe, nombre] of [[320, 7, false, 22, "22px"], [390, 10, false, 22, "22px"], [412, 10, false, 21, "21px"], [390, 10, false, 18, ""], [390, 6, false, 22, ""], [390, 10, true, 22, ""], [700, 10, false, 22, ""]] as const) {
        vi.stubGlobal("innerWidth", ancho);
        const tabla = tablaDeGanadores(ganan(n), { enElMundo: true, turnos });
        medir(tabla, ancho - 20, 600);
        const letra = (prop: string): number => parseFloat(tabla.style.getPropertyValue(prop));
        Object.defineProperty(tabla, "scrollHeight", { get: () => (letra("--l") > 18 || letra("--sg-nombre") > cabe ? 700 : 600) });
        acomodarLaTabla(tabla);
        expect(tabla.style.getPropertyValue("--sg-nombre"), `${ancho}, ${n}, ${turnos}`).toBe(nombre);
        expect(letra("--l")).toBe(18);
        expect(tabla.classList.contains("sg-hay-mas")).toBe(false);
      }
    });
    it("la letra agrandada nunca parte una palabra ancha ni baja de la de siempre", () => {
      const regla = readFileSync(join(process.cwd(), "src/ui/show/show.css"), "utf8").split("\n").find((l) => l.includes("--sg-nombre")) ?? "";
      const [, siempre, crecido] = /font-size: clamp\(12px, (\d+)cqi \/ var\(--ocupa, var\(--largo\)\), max\(1em, min\(var\(--sg-nombre, 1em\), (\d+)cqi \/ var\(--largo\)\)\)\)/.exec(regla) ?? [];
      // Las mayúsculas más anchas de un apellido miden, de promedio, 0,72 de la letra a este grosor.
      const MAYUSCULAS = 0.74;
      for (const largo of [8, 10, 12, 14]) for (const caja of [140, 170, 200, 250]) {
        const letra = Math.max(12, Math.min((Number(siempre) * caja) / 100 / largo, Math.max(18, Math.min(22, (Number(crecido) * caja) / 100 / largo))));
        if (letra > 18) expect(letra * MAYUSCULAS * largo, `${largo} letras en ${caja}`).toBeLessThanOrEqual(caja);
        expect(letra).toBeGreaterThanOrEqual(Math.max(12, Math.min(18, (145 * caja) / 100 / largo)));
      }
    });
    it("al volver a los bloques se quita la letra de la lista", () => {
      vi.stubGlobal("innerWidth", 390);
      vi.stubGlobal("innerHeight", 844);
      const tabla = tablaDeGanadores(ganan(8));
      let ancho = 190;
      Object.defineProperties(tabla, { clientWidth: { get: () => ancho }, clientHeight: { value: 620 } });
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-en-lista")).toBe(true);
      expect(tabla.style.getPropertyValue("--sg-nombre")).toBe("22px");
      ancho = 370;
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-en-lista")).toBe(false);
      expect(tabla.style.getPropertyValue("--sg-nombre")).toBe("");
      expect(tabla.style.getPropertyValue("--l")).toBe("17px");
    });
    it("con seis o menos, en una pantalla parada y en un orden de turnos la tabla queda como estaba", () => {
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
  it("con más de seis, el nombre también se lee desde el fondo si es largo: su letra sale del ancho del bloque, y va en más filas o en la lista", () => {
    for (const [n, W, H, nombre, enLista] of [[7, 1366, 768, "Rodrigo Gutiérrez", false], [7, 1366, 768, "Maximiliano Paz", false], [10, 1920, 1080, "Rodrigo Gutiérrez", false], [7, 1366, 768, "Ana Schwarzenbergerova", true]] as const) {
      vi.stubGlobal("innerWidth", W);
      vi.stubGlobal("innerHeight", H);
      const tabla = tablaDeGanadores(ganan(n).map((g) => ({ ...g, nombre }))), caso = `${n} ${nombre} en ${W}`;
      medir(tabla, W * 0.9, H * 0.68);
      acomodarLaTabla(tabla);
      expect(tabla.classList.contains("sg-en-lista"), caso).toBe(enLista);
      if (enLista) continue;
      const letra = parseFloat(tabla.style.getPropertyValue("--l")), largo = Math.max(...nombre.split(" ").map((p) => p.length));
      expect(letra, caso).toBe(pisoDeLaLista(n));
      // Lo mismo que la hoja: `145cqi / var(--largo)`, y el bloque lleva .3em a cada lado.
      for (const li of tabla.children as HTMLCollectionOf<HTMLElement>) expect(((parseFloat(li.style.width) - 0.6 * letra) * 1.45) / largo, caso).toBeGreaterThanOrEqual(letra - 0.5);
    }
  });
  it("si una palabra no entra por muy poco, baja apenas la letra y siguen arriba de sus bloques: no se pierde el podio", () => {
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 1080);
    const queda = (nombre: string, n = 7): [boolean, number] => {
      const tabla = tablaDeGanadores(ganan(n).map((g, i) => (i === 3 ? { ...g, nombre } : g)));
      medir(tabla, 1728, 734);
      acomodarLaTabla(tabla);
      const letra = parseFloat(tabla.style.getPropertyValue("--l")), largo = Math.max(...nombre.split(" ").map((p) => p.length));
      // Y entra de verdad: lo mismo que la hoja, `145cqi / var(--largo)`, con .3em a cada lado.
      if (!tabla.classList.contains("sg-en-lista")) for (const li of tabla.children as HTMLCollectionOf<HTMLElement>) expect(((parseFloat(li.style.width) - 0.6 * letra) * 1.45) / largo, nombre).toBeGreaterThanOrEqual(letra - 0.5);
      return [tabla.classList.contains("sg-en-lista"), letra];
    };
    expect([queda("Maximiliano Paz"), queda("Maximiliano Paz", 10), queda("Ana Paz")]).toEqual([[false, 37], [false, 37], [false, 39]]);
    // Una mucho más larga pediría una letra que desde el fondo no se lee: esa va en la lista.
    expect(queda("Ana Schwarzenbergerova")[0]).toBe(true);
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
  it("una palabra de letras anchas cuenta lo que mide, así no se parte, y a ninguna que ya entraba le cambia nada", () => {
    // Lo que mide cada letra con ese grosor, en una tipografía de las más usadas, contra su tamaño.
    const MIDE: Record<string, number> = { M: 0.96, O: 0.81, S: 0.6, Q: 0.81, U: 0.73, E: 0.57, R: 0.68, A: 0.76, G: 0.74, T: 0.62, I: 0.35, Z: 0.61, W: 1.12, N: 0.8, K: 0.72 };
    let letra = 0;
    const papel = { set font(f: string) { letra = Number(/(\d+)px/.exec(f)?.[1]); }, measureText: (x: string) => ({ width: [...x].reduce((s, c) => s + (MIDE[c] ?? 0.58), 0) * letra }) };
    const lienzo = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(papel as never);
    try {
      const CAJA = 95, en = (nombre: string): { ocupa: string; letra: number; antes: number; mide: number } => {
        const b = tablaDeGanadores([{ nombre, clave: null, premio: "", lugar: 0 }]).querySelector(".pantalla-nombre") as HTMLElement, largo = Number(b.style.getPropertyValue("--largo")), ocupa = b.style.getPropertyValue("--ocupa");
        const palabra = b.querySelector(".sg-junto")?.textContent ?? nombre.split(" ").reduce((x, y) => (y.length > x.length ? y : x)), con = (n: number): number => Math.max(12, Math.min(18, (1.45 * CAJA) / n));
        return { ocupa, letra: con(Number(ocupa) || largo), antes: con(largo), mide: [...palabra].reduce((s, c) => s + (MIDE[c] ?? 0.58), 0) - 0.015 * palabra.length };
      };
      for (const ancho of ["Valeria MOSQUERA", "Jorge WAMANWANK", "Ana MOSQUERA 2"]) {
        const x = en(ancho);
        expect(x.antes * x.mide, `${ancho}, como antes`).toBeGreaterThan(CAJA);
        expect(x.letra * x.mide, ancho).toBeLessThanOrEqual(CAJA);
        // Se achica lo justo.
        expect(x.letra * x.mide, ancho).toBeGreaterThan(0.98 * CAJA);
      }
      for (const igual of ["Elena GUTIERREZ", "Maximiliano Paz", "Valeria Mosquera", "Ana Paz"]) expect(en(igual), igual).toMatchObject({ ocupa: "", letra: en(igual).antes });
    } finally {
      lienzo.mockRestore();
    }
  });
  it("con dos que se llaman igual, el apellido y su número no se parten: cuentan juntos", () => {
    const largos = ["Ana Gutiérrez (2)", "Maximiliano Paz (2)", "Ana (2)"].map((nombre) => Number(tablaDeGanadores([{ nombre, clave: null, premio: "", lugar: 0 }]).querySelector<HTMLElement>(".pantalla-nombre")?.style.getPropertyValue("--largo")));
    expect(largos).toEqual([13, 11, 3]);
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

describe("con las hojas en cualquier orden", () => {
  // En el sitio armado la de quienes ganaron llegaba antes que la del show, y el título Ganaron quedaba blanco.
  const HOJAS = ["show", "ganaron", "que-sigue", "carta-juego"].map((x) => `src/ui/show/${x}.css`);
  const enCadaOrden = (p: { ancho: number; alto: number }, cual: string, ...que: string[]): (string | null)[] =>
    [HOJAS, [...HOJAS].reverse()].map((hojas) => cascada(hojas, p)(document.querySelector(cual) as Element, ...que));
  const armar = (sg: string): void => {
    document.body.innerHTML = `<div class="sala pantalla sg ${sg}"><h2 class="sg-titulo">Ganaron</h2><ol class="sg-tabla sg-bloques sg-en-lista"><li><span class="sg-quien"></span></li></ol><p class="sg-nota"></p>
      <div class="sg-abajo"><div id="again-acciones"></div><button class="cj-carta"></button><div class="cj-tira"><button class="cj-op"></button></div></div></div>`;
    document.body.dataset.mundo = "1";
  };
  afterEach(() => void delete document.body.dataset.mundo);
  it("el título de quienes ganaron es dorado, y el de un orden de turnos no", () => {
    armar("sg-todos");
    expect(enCadaOrden({ ancho: 1920, alto: 1080 }, ".sg-titulo", "color")).toEqual(["var(--sg-oro)", "var(--sg-oro)"]);
    expect(enCadaOrden({ ancho: 1920, alto: 1080 }, ".sg", "background")).toEqual(["#0e0a18", "#0e0a18"]);
    armar("sg-todos sg-de-turnos");
    expect(enCadaOrden({ ancho: 1920, alto: 1080 }, ".sg-titulo", "color")).toEqual(["var(--sg-tinta)", "var(--sg-tinta)"]);
  });
  it("lo demás que cambia algo del show también vale, en la compu, en un celular acostado y en uno parado", () => {
    const mira: [sg: string, ancho: number, alto: number, cual: string, que: string[], queda: string][] = [
      ["sg-todos", 1366, 768, ".sg-quien", ["width"], "4.6em"],
      ["sg-todos", 667, 375, ".sg", ["padding", "padding-top"], "8px"],
      ["sg-todos", 667, 375, ".sg-titulo", ["font", "font-size"], "32px"],
      ["sg-todos", 667, 375, ".sg-titulo", ["margin-top"], "44px"],
      ["sg-todos", 667, 375, ".sg-abajo", ["display"], "flex"],
      ["sg-todos", 667, 375, "#again-acciones", ["display"], "flex"],
      ["sg-todos", 340, 640, ".sg-titulo", ["margin-top"], "74px"],
      ["sg-gano sg-retrato", 390, 844, ".cj-carta", ["width"], "100%"],
      ["sg-gano sg-retrato", 340, 640, ".cj-carta", ["font", "font-size"], "16px"],
      ["sg-gano sg-retrato", 390, 844, ".cj-op", ["padding"], "4px 1px 6px"],
      ["sg-gano", 800, 360, ".cj-op", ["padding"], "4px 2px 5px"],
    ];
    for (const [sg, ancho, alto, cual, que, queda] of mira) {
      armar(sg);
      expect(enCadaOrden({ ancho, alto }, cual, ...que), `${cual} en ${ancho} por ${alto}`).toEqual([queda, queda]);
    }
    // Con los renglones más juntos la figura es la chica.
    armar("sg-todos");
    document.querySelector(".sg-tabla")?.classList.add("sg-apretada");
    expect(enCadaOrden({ ancho: 1366, alto: 768 }, ".sg-quien", "width")).toEqual(["2.6em", "2.6em"]);
    // Y es donde se apoyan su muñeco y su premio. Con el movimiento apagado iban todos juntos encima de la lista.
    expect(enCadaOrden({ ancho: 1366, alto: 768 }, ".sg-quien", "position")).toEqual(["relative", "relative"]);
  });
  it("en un celular parado y bajo, o con el zoom al 200 %, los botones siguen en dos columnas. Acostado van en un renglón", () => {
    const con = [...HOJAS, "src/ui/show/despues.css", "src/ui/show/quien-falta.css"];
    armar("sg-todos");
    for (const [ancho, alto, abajo, fila] of [[320, 480, "grid", "contents"], [390, 500, "grid", "contents"], [195, 422, "grid", "contents"], [667, 375, "flex", "flex"], [422, 195, "flex", "flex"]] as const) for (const hojas of [HOJAS, [...HOJAS].reverse(), con]) {
      const se = cascada(hojas, { ancho, alto });
      expect([".sg-abajo", "#again-acciones"].map((q) => se(document.querySelector(q) as Element, "display")), `${ancho} por ${alto}`).toEqual([abajo, fila]);
    }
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
