// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { seCuentaPorPersona } from "../participaciones";
import { MAX_WINNERS } from "../protocol/select";
import { app } from "../state";
import { MAX_TARJETAS, alTocarAusente, enLista, htmlDeGanadores } from "./resultado-ganadores";

/**
 * Los ganadores en la página del resultado: tarjetas hasta seis, y con más la del primero y una lista numerada de
 * renglones cortos (hasta 300). Se prueba el markup y el cambio de «No está» a su pregunta; cómo se acomoda en un celular
 * o en un proyector se mira con un navegador.
 */

const nombres = (n: number): string[] => Array.from({ length: n + 5 }, (_, i) => `Persona <${i}> & Co`);
const ganan = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 2);
/** Un toque en ese elemento, como lo recibe el manejador de `#winner-cards`. */
const toque = (el: Element | null): Event => ({ target: el }) as unknown as Event;

function pintar(n: number, extra: { prize?: string; reemplazo?: boolean; stand?: boolean } = {}): HTMLElement {
  const caja = document.createElement("div");
  caja.id = "winner-cards";
  caja.innerHTML = htmlDeGanadores({ names: nombres(n), winners: ganan(n), prize: extra.prize ?? "", reemplazo: extra.reemplazo ?? true, ...(extra.stand ? { stand: true } : {}) });
  document.body.replaceChildren(caja);
  return caja;
}

beforeEach(() => {
  document.body.innerHTML = "";
  setLang("es");
});

describe("el final de una ronda del stand con más de seis personas", () => {
  it("nombra a todas las que salieron y su título no habla de ganadores", () => {
    const c = pintar(8, { stand: true });
    expect(c.querySelector(".winner-lista-t")?.textContent).toBe("Los otros 7 que salieron, en orden");
    // La primera en su tarjeta y las otras siete en la lista: ocho nombres a la vista, y ningún premio.
    expect(c.querySelectorAll(".winner-card")).toHaveLength(1);
    expect(c.querySelectorAll(".winner-fila")).toHaveLength(7);
    expect(c.querySelectorAll(".winner-name")).toHaveLength(8);
    expect(c.querySelector(".winner-lista-premio")).toBeNull();
    setLang("en");
    expect(pintar(8, { stand: true }).querySelector(".winner-lista-t")?.textContent).toBe("The other 7 picked, in order");
    for (const l of ["es", "en"] as const) expect(T[l].standOtros, l).toContain("{n}");
    expect(T.es.standOtros).not.toMatch(/gan/i);
    expect(T.en.standOtros).not.toMatch(/winner/i);
  });

  it("hasta seis, una tarjeta cada una, como siempre", () => {
    expect(pintar(6, { stand: true }).querySelectorAll(".winner-card")).toHaveLength(6);
  });

  it("sin la marca del stand, el título es el de siempre", () => {
    expect(pintar(8).querySelector(".winner-lista-t")?.textContent).toBe("Los otros 7 ganadores, en orden");
  });
});

describe("un premio que quedó con su número", () => {
  it("no lleva al lado el número de su lugar, que es otro, ni en la tarjeta ni en la lista", () => {
    const c = pintar(8, { prize: "8 en orden: Premio 8, Mate, Premio 6, Bici, Polera, Gorra, Premio 2, Buzo." });
    expect(c.querySelector(".winner-card .winner-lugar")).toBeNull();
    expect(c.querySelector(".winner-card .winner-prize")?.textContent).toBe("Premio 8");
    expect([...c.querySelectorAll(".winner-num")].map((e) => e.textContent)).toEqual(["#2", "", "#4", "#5", "#6", "", "#8"]);
    const tres = pintar(3, { prize: "3 en orden: Premio 3, Mate, Bici." });
    expect([...tres.querySelectorAll(".winner-lugar")].map((e) => e.textContent)).toEqual(["2", "3"]);
  });
});

describe("hasta seis ganadores: una tarjeta cada uno, como siempre", () => {
  it.each([1, 2, MAX_TARJETAS])("con %i", (n) => {
    const c = pintar(n, { prize: "Termo" });
    expect(enLista(n)).toBe(false);
    expect(c.querySelectorAll(".winner-card")).toHaveLength(n);
    expect(c.querySelectorAll(".winner-card img")).toHaveLength(n);
    expect(c.querySelector(".winner-lista")).toBeNull();
    expect(c.querySelector("#wn-0")?.textContent).toBe("Persona <2> & Co");
    expect(c.querySelectorAll(".ausente")).toHaveLength(n);
    expect(c.querySelector('.ausente[data-k="0"] button')?.getAttribute("data-i")).toBe("ausenteBtn");
  });

  it("con un solo ganador no lleva número; con varios, cada tarjeta lleva su lugar delante y el premio va una vez arriba", () => {
    expect(pintar(1, { prize: "Termo" }).querySelector(".winner-prize")?.textContent).toBe("Se lleva: Termo");
    expect(pintar(1, { prize: "Termo" }).querySelector(".winner-lugar")).toBeNull();
    const tres = pintar(3, { prize: "Termo" });
    expect([...tres.querySelectorAll(".winner-lugar")].map((e) => e.textContent)).toEqual(["1", "2", "3"]);
    expect(tres.querySelectorAll(".winner-lista-premio")).toHaveLength(1);
    expect(tres.querySelector(".winner-lista-premio")?.textContent).toBe("Cada quien se lleva: Termo");
    // El número va delante del nombre, nunca pegado al premio: «Termo #2» se leía como el termo número dos.
    expect(tres.textContent).not.toMatch(/Termo #\d/);
    expect(pintar(3).querySelectorAll(".winner-lugar")[1]?.textContent).toBe("2");
  });
});

describe("más de seis: la tarjeta del primero y una lista de los demás", () => {
  it.each([MAX_TARJETAS + 1, 32, 50, MAX_WINNERS])("con %i", (n) => {
    const c = pintar(n, { prize: "Termo" });
    expect(enLista(n)).toBe(true);
    // Una sola tarjeta (la del primer premio); los otros n - 1, en renglones, sin una imagen por persona.
    expect(c.querySelectorAll(".winner-card")).toHaveLength(1);
    expect(c.querySelectorAll("img")).toHaveLength(1);
    const filas = [...c.querySelectorAll<HTMLElement>(".winner-lista > li.winner-fila")];
    expect(filas).toHaveLength(n - 1);
    // En el orden de los premios: el segundo es #2, y el último, #n; con los ids que lee el botón de «No está».
    expect(filas[0]?.querySelector(".winner-num")?.textContent).toBe("#2");
    expect(filas[n - 2]?.querySelector(".winner-num")?.textContent).toBe(`#${n}`);
    expect(filas[0]?.querySelector(".winner-name")?.id).toBe("wn-1");
    expect(filas[n - 2]?.querySelector(".winner-name")?.id).toBe(`wn-${n - 1}`);
    expect(filas[0]?.querySelector(".winner-name")?.textContent).toBe("Persona <3> & Co");
    // Cada renglón ofrece «No está», el corto, y apunta a su premio.
    const botones = [...c.querySelectorAll<HTMLButtonElement>(".winner-lista .ausente button")];
    expect(botones).toHaveLength(n - 1);
    expect(botones[0]?.dataset.i).toBe("ausenteBtnCorto");
    expect(botones[0]?.getAttribute("aria-describedby")).toBe("wn-1");
  });

  it("dice cuántos son los otros y qué se lleva cada quien, una sola vez", () => {
    const c = pintar(50, { prize: "Una <b>polera</b>" });
    expect(c.querySelector(".winner-lista-t")?.textContent).toBe("Los otros 49 ganadores, en orden");
    expect(c.querySelectorAll(".winner-lista-premio")).toHaveLength(1);
    expect(c.querySelector(".winner-lista-premio")?.textContent).toBe("Cada quien se lleva: Una <b>polera</b>");
    // Y los nombres y el premio van como texto, nunca como etiquetas.
    expect(c.querySelectorAll("b")).toHaveLength(0);
    expect(c.querySelector(".winner-lista")?.getAttribute("aria-labelledby")).toBe("winner-lista-t");
    expect(c.querySelector("#winner-lista-t")).not.toBeNull();
  });

  it("sin premio no inventa la línea de lo que se llevan", () => {
    expect(pintar(20).querySelector(".winner-lista-premio")).toBeNull();
  });

  it("sin con quién volver a sortear, nadie ofrece «No está»", () => {
    const c = pintar(100, { reemplazo: false });
    expect(c.querySelectorAll(".ausente")).toHaveLength(0);
    expect(c.querySelectorAll(".winner-fila")).toHaveLength(99);
  });

  it("los textos nuevos están en español y en inglés", () => {
    for (const l of ["es", "en"] as const) {
      expect(T[l].winnersOtros, `${l}.winnersOtros`).toContain("{n}");
      for (const k of ["winnersCadaUno", "ausenteBtnCorto"]) expect(typeof T[l][k], `${l}.${k}`).toBe("string");
    }
  });
});

describe("«No está» en un renglón de la lista", () => {
  it("pregunta en el mismo lugar, «Cancelar» vuelve al botón corto, y «Sí» sortea de nuevo ese premio", () => {
    const c = pintar(20);
    const alConfirmar = vi.fn();
    const abrir = c.querySelector<HTMLButtonElement>('.winner-lista .ausente[data-k="7"] button');
    alTocarAusente(toque(abrir), alConfirmar);
    const caja = c.querySelector<HTMLElement>('.winner-lista .ausente[data-k="7"]') as HTMLElement;
    expect(caja.querySelector(".ausente-q")).not.toBeNull();
    expect(caja.querySelectorAll("button")).toHaveLength(2);
    // Cancelar: el botón corto otra vez, no el largo de las tarjetas.
    alTocarAusente(toque(caja.querySelector("[data-ausente-no]")), alConfirmar);
    expect(alConfirmar).not.toHaveBeenCalled();
    expect(caja.querySelector("button")?.getAttribute("data-i")).toBe("ausenteBtnCorto");
    // Sí: sortea de nuevo el premio 7 (el octavo), no otro.
    alTocarAusente(toque(caja.querySelector("button")), alConfirmar);
    alTocarAusente(toque(caja.querySelector("[data-ausente-si]")), alConfirmar);
    expect(alConfirmar).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("la pregunta dice de quién es y qué se sortea de nuevo, en los dos idiomas", () => {
    const names = ["Ana", "Beto <b>", "Caro (1/2)", "Caro (2/2)"], prize = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera";
    const preguntar = (k: number, premio: string, winners: number[], revelados = winners.length): string | null | undefined => {
      Object.assign(app, { frozen: { names, prize: premio, numWinners: winners.length }, drawn: { winners, revelados } });
      const c = document.createElement("div");
      c.innerHTML = htmlDeGanadores({ names, winners, prize: premio, reemplazo: true });
      document.body.replaceChildren(c);
      alTocarAusente(toque(c.querySelector(`.ausente[data-k="${k}"] button`)), vi.fn());
      return c.querySelector(".ausente-q")?.textContent;
    };
    try {
      expect(preguntar(1, prize, [0, 1, 2])).toBe("¿No está Beto <b>? Se sortea de nuevo: Termo.");
      expect(preguntar(0, "Termo", [0, 1])).toBe("¿No está Ana? Se sortea de nuevo: Termo.");
      expect(preguntar(0, "", [0])).toBe("¿No está Ana? Se sortea de nuevo su premio.");
      // Quien salió dos veces se va con sus dos premios. Mientras falte salir alguno, no se adelanta.
      expect(preguntar(0, prize, [2, 0, 3])).toBe("¿No está Caro? Se sortean de nuevo sus 2 premios: Bici, Polera.");
      expect(preguntar(2, prize, [2, 0, 3], 1)).toBe("¿No está Caro? Se sortea de nuevo: Polera.");
      setLang("en");
      expect(preguntar(1, prize, [0, 1, 2])).toBe("Is Beto <b> not here? Drawn again: Termo.");
      expect(preguntar(0, "", [0])).toBe("Is Ana not here? Their prize is drawn again.");
    } finally {
      Object.assign(app, { frozen: null, drawn: null });
    }
  });

  it("en una tarjeta, «Cancelar» vuelve al botón largo de siempre", () => {
    const c = pintar(3);
    alTocarAusente(toque(c.querySelector('.ausente[data-k="1"] button')), vi.fn());
    alTocarAusente(toque(c.querySelector('.ausente[data-k="1"] [data-ausente-no]')), vi.fn());
    expect(c.querySelector('.ausente[data-k="1"] button')?.getAttribute("data-i")).toBe("ausenteBtn");
  });

  it("un toque fuera de un botón de «No está» no hace nada", () => {
    const c = pintar(10);
    const alConfirmar = vi.fn();
    alTocarAusente(toque(c.querySelector(".winner-name")), alConfirmar);
    alTocarAusente(toque(null), alConfirmar);
    expect(alConfirmar).not.toHaveBeenCalled();
  });
});

describe("un reparto que cierra, contado por persona", () => {
  const reparto = ["Ana (1/3)", "Beto", "Ana (2/3)", "Ana (3/3)", "Carla", "Dora", "Eva", "Fran"];
  const pintarReparto = (winners: number[]): HTMLElement => {
    const caja = document.createElement("div");
    caja.innerHTML = htmlDeGanadores({ names: reparto, winners, prize: "Termo", reemplazo: false, porPersona: true });
    return caja;
  };

  it("las tarjetas muestran el nombre de la persona, sin la marca de la línea", () => {
    const c = pintarReparto([0, 2]);
    expect(c.querySelector("#wn-0")?.textContent).toBe("Ana");
    expect(c.querySelector("#wn-1")?.textContent).toBe("Ana");
    expect(c.innerHTML).not.toMatch(/\(\d\/\d\)/);
  });

  it("los renglones también, y quien salió dos veces sigue avisado", () => {
    const c = pintarReparto([0, 2, 1, 4, 5, 6, 7]);
    const filas = [...c.querySelectorAll<HTMLElement>(".winner-lista > li .winner-name")];
    expect(filas.map((f) => f.textContent)).toEqual(["Ana", "Beto", "Carla", "Dora", "Eva", "Fran"]);
    expect(c.querySelector(".again-note")?.textContent).toBe("Ana salió 2 veces: #1 y\u00a0#2.");
  });

  it("si los sufijos no cierran, quien llama pasa la lectura por líneas y los nombres quedan tal cual se sellaron", () => {
    const caja = document.createElement("div");
    const names = ["Ana (1/3)", "Beto", "Carla"];
    caja.innerHTML = htmlDeGanadores({
      names,
      winners: [0, 1],
      prize: "Termo",
      reemplazo: false,
      porPersona: seCuentaPorPersona(names, true),
    });
    expect(caja.querySelector("#wn-0")?.textContent).toBe("Ana (1/3)");
  });

  it("sin contar por persona, los nombres quedan tal cual se sellaron", () => {
    const caja = document.createElement("div");
    caja.innerHTML = htmlDeGanadores({ names: reparto, winners: [0, 2], prize: "Termo", reemplazo: false, porPersona: false });
    expect(caja.querySelector("#wn-0")?.textContent).toBe("Ana (1/3)");
  });
});

describe("la misma lectura por persona que la cuenta, sin modos a la vista", () => {
  const pintarCon = (names: string[], winners: number[]): HTMLElement => {
    const caja = document.createElement("div");
    caja.innerHTML = htmlDeGanadores({ names, winners, prize: "Termo", reemplazo: false, porPersona: seCuentaPorPersona(names, false) });
    return caja;
  };

  it("una lista hecha toda de marcas que cierran se lee sin marca", () => {
    const names = ["Mesa 1 (1/2)", "Mesa 1 (2/2)", "Mesa 2 (1/2)", "Mesa 2 (2/2)"];
    const c = pintarCon(names, [0, 2]);
    expect(c.querySelector("#wn-0")?.textContent).toBe("Mesa 1");
    expect(c.querySelector("#wn-1")?.textContent).toBe("Mesa 2");
  });

  it("una lista común con marcas junto a nombres sueltos se lee tal cual", () => {
    const names = ["Grupo 4 (1/2)", "Grupo 4 (2/2)", "Ana", "Beto"];
    const c = pintarCon(names, [0, 1]);
    expect(c.querySelector("#wn-0")?.textContent).toBe("Grupo 4 (1/2)");
    expect(c.querySelector("#wn-1")?.textContent).toBe("Grupo 4 (2/2)");
  });
});

describe("quien salió más de una vez, con varias participaciones", () => {
  const pintarLista = (names: string[], winners: number[]): HTMLElement => {
    const caja = document.createElement("div");
    caja.innerHTML = htmlDeGanadores({ names, winners, prize: "Termo", reemplazo: false });
    return caja;
  };

  it("debajo de los ganadores dice quién y con cuáles premios salió", () => {
    const c = pintarLista(["Ana (1/3)", "Beto", "Ana (2/3)", "Carla"], [2, 0]);
    expect(c.querySelector(".again-note")?.textContent).toBe("Ana salió 2 veces: #1 y\u00a0#2.");
    // La línea va también cuando los ganadores van en lista (más de seis).
    const muchos = htmlDeGanadores({
      names: ["Ana (1/3)", "Beto", "Ana (2/3)", ...Array.from({ length: 8 }, (_, i) => `Otro ${i}`)],
      winners: [2, 0, 4, 5, 6, 7, 8],
      prize: "Termo",
      reemplazo: false,
    });
    expect(muchos).toContain("Ana salió 2 veces: #1 y\u00a0#2.");
  });

  it("con más de dos premios, el último va con «y»", () => {
    const names = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto"];
    expect(pintarLista(names, [0, 3, 1]).querySelector(".again-note")?.textContent).toBe("Ana salió 2 veces: #1 y\u00a0#3.");
    expect(pintarLista(names, [0, 1, 2]).querySelector(".again-note")?.textContent).toBe("Ana salió 3 veces: #1, #2 y\u00a0#3.");
  });

  it("una lista común, donde nadie sale dos veces, no trae la línea", () => {
    expect(pintar(3).querySelector(".again-note")).toBeNull();
  });

  it("el texto está en español y en inglés", () => {
    expect(T.es.salioVarias("Ana Quispe", 2, [0, 1])).toBe("Ana Quispe salió 2 veces: #1 y\u00a0#2.");
    expect(T.en.salioVarias("Ana Quispe", 2, [0, 1])).toBe("Ana Quispe was drawn 2 times: #1 and\u00a0#2.");
  });
});

describe("con un premio por lugar", () => {
  const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";
  const premios = (c: HTMLElement): string[] => [...c.querySelectorAll(".winner-card .winner-prize")].map((p) => p.textContent ?? "");

  it("cada tarjeta dice el premio de su lugar, con el lugar delante, en el orden del sorteo", () => {
    expect(premios(pintar(3, { prize: TRES }))).toEqual(["1.er premio: Bici", "2.º premio: Termo", "3.er premio: Libro"]);
  });

  it("el premio de un lugar no lleva un número pegado detrás que se lea como parte del premio", () => {
    expect(premios(pintar(3, { prize: TRES })).some((p) => /#\d/.test(p))).toBe(false);
  });

  it("un lugar sin premio escrito se muestra solo con su número, delante del nombre", () => {
    const c = pintar(3, { prize: "1.er premio: Bici, 3.er premio: Libro" });
    expect(premios(c)).toEqual(["1.er premio: Bici", "3.er premio: Libro"]);
    expect([...c.querySelectorAll(".winner-lugar")].map((e) => e.textContent)).toEqual(["1", "2", "3"]);
  });

  it("con un solo lugar a la vista, la tarjeta dice el premio del primero y no los de todos", () => {
    expect(premios(pintar(1, { prize: TRES }))).toEqual(["Se lleva: Bici"]);
  });

  it("lo sellado en inglés se lee igual", () => {
    expect(premios(pintar(2, { prize: "1st prize: Bike, 2nd prize: Mug" }))).toEqual(["1.er premio: Bike", "2.º premio: Mug"]);
  });

  it("sin lugares, el premio de todos va una sola vez, arriba de las tarjetas", () => {
    const c = pintar(2, { prize: "Termo" });
    expect(c.querySelectorAll(".winner-card .winner-prize")).toHaveLength(0);
    expect(c.querySelector(".winner-lista-premio")?.textContent).toBe("Cada quien se lleva: Termo");
  });

  it("con más de seis, la lista no dice que todos se llevan lo mismo y cada renglón dice el suyo", () => {
    const lugares = Array.from({ length: 8 }, (_, i) => `${i + 1}.º premio: P${i + 1}`).join(", ");
    const c = pintar(8, { prize: lugares });
    expect(c.querySelector(".winner-lista-premio")).toBeNull();
    expect(premios(c)).toEqual(["1.er premio: P1"]);
    expect([...c.querySelectorAll(".winner-fila .winner-fila-premio")].map((p) => p.textContent)).toEqual(["P2", "P3", "P4", "P5", "P6", "P7", "P8"]);
    // El nombre sigue en su elemento, sin el premio pegado.
    expect(c.querySelector(".winner-fila .winner-name")?.textContent).toBe("Persona <3> & Co");
  });

  it("con más de seis y un lugar sin premio, ese renglón no dice premio", () => {
    const lugares = Array.from({ length: 8 }, (_, i) => (i === 4 ? "" : `${i + 1}.º premio: P${i + 1}`)).filter(Boolean).join(", ");
    const filas = [...pintar(8, { prize: lugares }).querySelectorAll(".winner-fila")];
    expect(filas[3]?.querySelector(".winner-fila-premio")).toBeNull();
    expect(filas[2]?.querySelector(".winner-fila-premio")?.textContent).toBe("P4");
  });

  it("con más de seis y sin lugares, la lista dice el premio de todos una vez, como siempre", () => {
    const c = pintar(8, { prize: "Termo" });
    expect(c.querySelector(".winner-lista-premio")?.textContent).toBe("Cada quien se lleva: Termo");
    expect(c.querySelector(".winner-fila-premio")).toBeNull();
  });
});
