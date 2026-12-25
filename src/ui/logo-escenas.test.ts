// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { medidorDePrueba } from "../foto/letra-de-prueba";
import { type Foto, planCuadrada, planVertical } from "../foto/resultado";
import { T } from "../i18n";
import { usarTextos } from "../idioma";
import { ESCENAS, marcado } from "./logo-escenas";
import { EN, ES } from "./logo-ventana-textos";
import { altoDelLogo } from "./show/disposicion";
import { comprobar } from "../sitio/paginas/comprobar";
import { DE_VISTA, LOGO_EN_TARJETA, LUGARES, PISO_EN_TARJETA } from "../logo-lugares";

/**
 * La muestra de la ventana Tu logo no promete nada que la pantalla no haga: cada escena se arma con las clases de su
 * pantalla de verdad y pone el logo en el mismo lugar. Si una pantalla cambia de estructura, esta prueba lo dice.
 */

const dom = (cual: (typeof ESCENAS)[number]): HTMLElement => {
  const d = document.createElement("div");
  d.innerHTML = marcado(cual)[2];
  return d;
};
const fuente = (f: string): string => readFileSync(f, "utf8");

describe("las escenas de la muestra son las pantallas de verdad", () => {
  it("son cuatro: la pantalla grande, quien gana, la foto y el celular de quien mira", () => {
    expect(ESCENAS).toEqual(["pantalla", "gana", "foto", "celular"]);
  });

  it("ninguna escena enseña un lugar que todavía no sale: cada hueco es de su pestaña y de un lugar que ya sale", () => {
    for (const e of ESCENAS) {
      for (const lg of dom(e).querySelectorAll<HTMLElement>(".lg")) {
        const l = lg.dataset.lugar as keyof typeof LUGARES;
        expect(LUGARES[l].sale, `${e}: ${l}`).toBe(true);
        // La pantalla grande junta la espera y el show, y la foto el chat y la historia.
        expect([...DE_VISTA[e], "historia"], `${e}: ${l}`).toContain(l);
      }
    }
  });

  it("quien gana: la tarjeta amarilla de pantalla.ts con el logo adentro, arriba del nombre, y el QR aparte", () => {
    const pantalla = fuente("src/ui/pantalla.ts");
    for (const clase of ["pantalla-ganadores", "pantalla-ganador", "pantalla-nombre", "pantalla-premio", "pantalla-qr", "pantalla-marca"]) {
      expect(pantalla, clase).toContain(clase);
    }
    // En la pantalla de verdad, el logo de un solo ganador entra a su tarjeta, y Hecho con Tinkazo queda solo arriba.
    expect(pantalla).toContain('back.querySelector<HTMLElement>(".pantalla-ganador > div")');
    expect(pantalla).toContain("tarjeta.prepend(marca)");
    expect(pantalla).toContain("hechoConTinkazo()");
    const d = dom("gana");
    const tarjeta = d.querySelector(".pantalla-ganadores > .pantalla-ganador");
    expect(tarjeta).not.toBeNull();
    // El logo va primero en la columna del nombre, en su propio renglón arriba del nombre.
    const col = tarjeta!.querySelector(":scope > div")!;
    expect(col.firstElementChild?.classList.contains("pantalla-marca")).toBe(true);
    expect(col.querySelector('.pantalla-marca .lg[data-lugar="gano"]')).not.toBeNull();
    expect(col.querySelector(".pantalla-nombre")).not.toBeNull();
    // Su tope es el 0,9 de la letra del nombre, con el piso de la pantalla, el mismo de pantalla.ts.
    const letra = parseFloat(d.querySelector<HTMLElement>(".pantalla-ganadores")!.style.getPropertyValue("--letra"));
    expect(Number(col.querySelector<HTMLElement>(".lg")!.dataset.tope)).toBe(Math.round(Math.max(PISO_EN_TARJETA, letra * LOGO_EN_TARJETA)));
    expect(pantalla).toContain("PISO_EN_TARJETA");
    // La firma sola lleva la llama, como hechoConTinkazo().
    expect(d.querySelector(".arriba .firma.sola .llama svg")).not.toBeNull();
    expect(fuente("src/ui/logo-sorteo.ts")).toContain('llama.className = "logo-llama"');
    // El QR va aparte, nunca adentro de la tarjeta, y el logo nunca en el QR.
    expect(d.querySelector(".pantalla-qr .qr")).not.toBeNull();
    expect(d.querySelector(".pantalla-qr .lg")).toBeNull();
    expect(d.querySelector(".pantalla-ganador .qr")).toBeNull();
  });

  it("la espera: las clases de espera.ts, el logo arriba a la izquierda solo con Hecho con, y sin QR", () => {
    const espera = fuente("src/ui/espera.ts");
    for (const clase of ["espera-premio", "espera-reloj", "espera-nombres", "espera-pie"]) expect(espera, clase).toContain(clase);
    const d = dom("pantalla");
    const arriba = d.querySelector(".espera .arriba")!;
    expect([...arriba.children].map((e) => e.className)).toEqual(["lg", "firma"]);
    for (const clase of ["espera-premio", "espera-reloj", "espera-nombres", "espera-pie"]) expect(d.querySelector(`.espera .${clase}`), clase).not.toBeNull();
    expect(d.querySelector(".espera .qr")).toBeNull();
  });

  it("el show: el logo solo en la banda de arriba, y nada en la escena que no esté en la pantalla de verdad", () => {
    const d = dom("pantalla");
    expect(d.querySelectorAll('.esquina .lg[data-lugar="show"]')).toHaveLength(1);
    expect(d.querySelector(".lupa")).toBeNull();
  });

  it("las fotos: la cuadrada y la vertical de foto.ts, con el hueco del logo donde cada una lo dibuja", () => {
    const d = dom("foto");
    expect([...d.querySelectorAll<HTMLElement>(".foto-c")].map((c) => c.dataset.forma)).toEqual(["cuadrada", "vertical"]);
    expect([...d.querySelectorAll<HTMLElement>(".lg-foto .lg")].map((e) => e.dataset.lugar)).toEqual(["foto", "historia"]);
    const f: Foto = { titulo: "Ganó", filas: [{ nombre: "Ana Quispe", breves: [] }], mas: "", fecha: "16 dic 2026", entre: "entre 60 personas", logo: 1.74 };
    const [cuadrada, vertical] = [...d.querySelectorAll<HTMLElement>(".foto-caja")];
    for (const [caja, plan] of [[cuadrada, planCuadrada(medidorDePrueba(), f, true)], [vertical, planVertical(medidorDePrueba(), f)]] as const) {
      const k = Number.parseFloat(caja!.style.width) / plan.w, hueco = caja!.querySelector<HTMLElement>(".lg-foto")!;
      const logo = plan.piezas.find((p) => p.tipo === "logo")!;
      expect(Number.parseFloat(caja!.style.height) / plan.h).toBeCloseTo(k, 5);
      expect(Number.parseFloat(hueco.style.left) / k).toBeCloseTo(logo.x, 5);
      expect(Number.parseFloat(hueco.style.top) / k).toBeCloseTo(logo.y, 5);
    }
  });

  it("el celular de quien mira: la página de comprobar con su franja, y nada que esa página todavía no muestre", () => {
    const d = dom("celular");
    expect(d.querySelectorAll(".tel")).toHaveLength(1);
    expect(d.querySelector('.t-comp .logo-franja .lg[data-lugar="comprobar"]')).not.toBeNull();
    expect(d.querySelectorAll(".lg")).toHaveLength(1);
    // La franja de la página de comprobar es la de logo-franja.ts.
    expect(fuente("src/ui/logo-franja.ts")).toContain('lugar: "comprobar"');
  });

  it("todo logo de una escena lleva su Hecho con Tinkazo al lado o en la pantalla", () => {
    for (const e of ESCENAS) {
      const d = dom(e);
      if (e === "foto") continue;
      expect(d.querySelectorAll(".firma").length, e).toBeGreaterThan(0);
    }
  });
});

describe("con la cara nueva, quien gana y el celular son los nuevos", () => {
  beforeAll(() => void (document.body.dataset.mundo = "1"));
  afterAll(() => void delete document.body.dataset.mundo);

  it("quien gana: el muñeco con su premio arriba de la placa, y el logo en la noche con su Hecho con Tinkazo", () => {
    const d = dom("gana");
    expect(d.querySelector(".pantalla-ganador")).toBeNull();
    expect(d.querySelectorAll(".quien .muneco img")).toHaveLength(2);
    expect(d.querySelector(".placa .placa-nombre")!.textContent).toBe("Valeria Sofía Torrez Arce");
    expect(d.querySelector(".placa .qr")).not.toBeNull();
    const logo = d.querySelector<HTMLElement>('.arriba > .lg[data-lugar="gano"]')!;
    expect(d.querySelectorAll(".lg")).toHaveLength(1);
    expect(logo.nextElementSibling?.className).toBe("firma");
    // El fondo y el alto son los de la escena de verdad.
    expect(fuente("src/ui/show/show.ts")).toContain(`const NOCHE = "${logo.dataset.fondo}"`);
    expect(altoDelLogo(1080)).toBeCloseTo(Number(logo.dataset.tope), 0);
  });

  it("el celular: el veredicto, quien ganó y la franja del logo debajo", () => {
    const d = dom("celular");
    expect([...d.querySelector(".tel")!.children].map((e) => e.className)).toEqual(["marca-tk", "veredicto-n", "quien", "placa", "logo-franja"]);
    expect(d.querySelectorAll('.lg[data-lugar="comprobar"]')).toHaveLength(1);
    // El mismo orden que en la página de verdad: ahí no hay nada entre quien ganó y el logo.
    const pagina = document.createElement("template");
    pagina.innerHTML = comprobar({ t: (k: string) => k } as unknown as Parameters<typeof comprobar>[0]).main;
    const partes = [...pagina.content.querySelectorAll("#verdict, #s-ganadores, .s-placa, #logo-franja, #s-pruebas, .s-acciones")].map((e) => e.id || e.className);
    expect(partes).toEqual(["verdict", "s-ganadores", "s-placa", "logo-franja", "s-pruebas", "s-acciones"]);
    expect(pagina.content.querySelector(".s-quien > #logo-franja")?.previousElementSibling?.id).toBe("sec-result");
  });

  it("la pantalla grande: Saltar y el relator llevan los colores del show de hoy", () => {
    const d = dom("pantalla");
    const show = fuente("src/ui/show/show.css"), ventana = fuente("src/ui/logo-ventana.css");
    const fondo = (css: string, regla: string): string => {
      const linea = css.split("\n").find((l) => l.startsWith(`body[data-mundo] ${regla} {`))!;
      return linea.match(/background: rgb\(([^)]+)\)/)![1]!.replace(/\b0\./g, ".");
    };
    for (const [clase, delShow] of [["chapa", ":is(.st-actions button, .gc-saltar)"], ["relator", ".commentary"]] as const) {
      expect(d.querySelectorAll(`.show > .${clase}`)).toHaveLength(1);
      expect(fondo(ventana, `.tablero .show > .${clase}`), clase).toBe(fondo(show, delShow));
    }
  });

  it("la pantalla grande: mientras se ve la espera, el logo que va a viajar queda encima de ella", () => {
    // La espera de verdad tiene su propia capa, encima de toda la página: sin una acá, la muestra tapaba el logo los dos primeros segundos.
    const ventana = fuente("src/ui/logo-ventana.css"), capa = (regla: string): number => Number(ventana.match(new RegExp(`^\\${regla} \\{[^}]*z-index: (\\d+)`, "m"))?.[1]);
    expect(capa(".tablero .espera")).toBeGreaterThan(0);
    expect(capa(".tablero .esquina")).toBeGreaterThan(capa(".tablero .espera"));
  });

  it("en una página sin el diccionario entero, la espera de la muestra dice Lista cerrada: 18, igual que la de verdad", () => {
    // Crear campaña abre el mismo editor con sus propios textos, y ese es una función, que no va con ellos: decía 18, suelto.
    expect(ES.ePie.replace("{n}", "18")).toBe((T.es.espPie as (n: number) => string)(18));
    expect(EN.ePie.replace("{n}", "18")).toBe((T.en.espPie as (n: number) => string)(18));
    const suyos = { es: { ...T.es }, en: { ...T.en } };
    delete (suyos.es as Record<string, unknown>).espPie;
    usarTextos(suyos);
    try {
      expect(dom("pantalla").querySelector(".espera-pie")?.textContent).toMatch(/^(Lista cerrada|List closed): 18$/);
    } finally {
      usarTextos(T);
    }
  });

  it("todas las fotos que muestran las escenas están en el sitio", () => {
    for (const e of ESCENAS) for (const img of dom(e).querySelectorAll("img[src]")) {
      const src = img.getAttribute("src")!;
      if (src.startsWith("/")) expect(existsSync(`public${src}`), src).toBe(true);
    }
  });
});
