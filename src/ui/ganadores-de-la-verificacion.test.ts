// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import "../i18n";
import { htmlDeLosGanadores } from "./ganadores-de-la-verificacion";

/**
 * Los ganadores en la página de verificación (`ganadores-de-la-verificacion.ts`): debajo de las tarjetas, el
 * aviso de quien salió más de una vez. Estas tarjetas no llevan el número de cada premio, así que el aviso dice
 * cuántas veces salió, con una frase y con estilo de nota, no con los premios.
 */
describe("los ganadores de la verificación", () => {
  const avatar = (nombre: string): string => `data:cara-${nombre}`;

  it("quien salió dos veces lleva debajo una frase con cuántas veces salió, y la cara sale del nombre limpio", () => {
    const names = ["Ana (1/2)", "Ana (2/2)", "Beto (1/1)"];
    const html = htmlDeLosGanadores(names, [0, 2, 1], "Polera", avatar, true);
    expect(html).toContain('<p class="again-note veces">Ana salió 2 veces.</p>');
    expect(html).toContain('src="data:cara-Ana"');
    expect(html).not.toContain("cara-Ana (2 veces)");
    expect(html).not.toContain("#1");
  });

  it("sin lectura por persona no hay aviso, y en un orden de turnos no se junta a nadie", () => {
    const names = ["Ana (1/2)", "Ana (2/2)", "Beto (1/1)"];
    expect(htmlDeLosGanadores(names, [0, 2, 1], "Polera", avatar, false)).not.toContain("again-note");
    const turnos = htmlDeLosGanadores(["Ana", "Beto", "Carla"], [0, 1, 2], "Turnos", avatar, true);
    expect(turnos).not.toContain("veces");
    expect(turnos).not.toContain("again-note");
  });
});

describe("cada persona con su premio", () => {
  const names = ["Ana", "Beto", "Carla", "Nora"];
  const tarjetas = (premio: string, winners: readonly number[]): string[] => {
    const doc = new DOMParser().parseFromString(htmlDeLosGanadores(names, winners, premio, null), "text/html");
    return [...doc.querySelectorAll(".winner-card")].map((c) => `${c.querySelector(".winner-name")?.textContent}: ${c.querySelector(".winner-prize")?.textContent ?? "nada"}`);
  };

  it("con un premio por lugar, cada tarjeta dice solo el suyo, en el orden en que salieron", () => {
    expect(tarjetas("1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", [2, 0, 1])).toEqual(["Carla: Se lleva: Bici", "Ana: Se lleva: Polera", "Beto: Se lleva: Termo"]);
    expect(tarjetas("1st prize: Bike, 2nd prize: Mug", [3, 1])).toEqual(["Nora: Se lleva: Bike", "Beto: Se lleva: Mug"]);
  });

  it("con diez premios, que van en la lista corta, cada tarjeta también dice el suyo", () => {
    const diez = "10 en orden: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta, Entrada doble al cine, Canasta de frutas.";
    expect(tarjetas(diez, [2, 0, 1])).toEqual(["Carla: Se lleva: Polera", "Ana: Se lleva: Stickers", "Beto: Se lleva: Taza"]);
  });

  it("un premio que quedó con su número va solo: su lugar cuenta al revés que la pantalla grande", async () => {
    const { htmlDeGanadores } = await import("./resultado-ganadores");
    const doc = new DOMParser().parseFromString(htmlDeGanadores({ names, winners: [2, 0, 1], prize: "3 en orden: Premio 3, Bici, Premio 1.", reemplazo: false }), "text/html");
    expect([...doc.querySelectorAll(".winner-prize")].map((x) => x.textContent)).toEqual(["Premio 3", "2.º premio: Bici", "Premio 1"]);
    // En un sorteo de antes ese nombre lo escribió una persona: su lugar se sigue diciendo.
    const deAntes = new DOMParser().parseFromString(htmlDeGanadores({ names, winners: [2, 0], prize: "1.er premio: Premio 2, 2.º premio: Premio 1", reemplazo: false }), "text/html");
    expect([...deAntes.querySelectorAll(".winner-prize")].map((x) => x.textContent)).toEqual(["1.er premio: Premio 2", "2.º premio: Premio 1"]);
  });

  it("a un lugar sin premio escrito no se le inventa uno", () => {
    expect(tarjetas("1.er premio: Bici, 3.er premio: Termo", [2, 0, 1, 3])).toEqual(["Carla: Se lleva: Bici", "Ana: nada", "Beto: Se lleva: Termo", "Nora: nada"]);
  });

  it("con un solo premio escrito, vale para todas, como siempre", () => {
    expect(tarjetas("Polera", [0, 1])).toEqual(["Ana: Se lleva: Polera", "Beto: Se lleva: Polera"]);
    expect(tarjetas("", [0, 1])).toEqual(["Ana: nada", "Beto: nada"]);
  });
});
