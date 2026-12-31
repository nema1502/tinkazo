// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { app } from "../state";
import { aQuienesSeReemplaza, avisoDeLaMesa, avisoDelReemplazo, botonDeSortearDeNuevo, CAMBIO_QUIEN_NO_ESTA, diceElToque, lineaDeLoQueFalta, loDe, lugaresPorSortear, marcarQuienNoEsta, mirarLosPagos, noEsta, notaDeVarios, premiosDe, quienesNoEstan, seMarca, sePuedeMarcar, seVaAReemplazar } from "./quien-no-esta";

/** Quien ganó y no está, marcado en el momento (#744): qué se dice, qué premios son y cuándo se puede. No sortea ni cambia nada de lo sellado. */
const NOMBRES = ["Ana", "Beto", "Caro", "Dani", "Eva", "Fito"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";

function salio(winners: number[], revelados: number | undefined, prize = TRES, names = NOMBRES): void {
  app.frozen = { names, listHash: "ab", ts: 0, at: "-", prize, round: 7, numWinners: winners.length };
  app.drawn = { beacon: { round: 7, randomness: "ab", signature: "" }, winners, ...(revelados !== undefined ? { revelados } : {}) };
}

beforeEach(() => setLang("es"));
afterEach(() => {
  setLang("es");
  app.frozen = app.drawn = null;
  history.replaceState(null, "", "/");
});

describe("con premios por salir", () => {
  it("marca y vuelve a poner con un toque, avisa cada cambio y no toca a quién le tocó", () => {
    // Con premios distintos salen del último al primero: ya se vio el 3.
    salio([0, 1, 2], 1);
    const oye = vi.fn();
    document.addEventListener(CAMBIO_QUIEN_NO_ESTA, oye);
    expect([seMarca(), noEsta(2), diceElToque(2), lineaDeLoQueFalta()]).toEqual([true, false, "No está", ""]);
    marcarQuienNoEsta(2);
    expect([noEsta(2), diceElToque(2), quienesNoEstan(), lugaresPorSortear()]).toEqual([true, "Volvió", ["Caro"], [2]]);
    expect(lineaDeLoQueFalta(2)).toBe("Al final se sortea de nuevo: Libro");
    // Lo que sigue es el premio que sigue, no volver a sortear.
    expect(botonDeSortearDeNuevo()).toBe("");
    expect(app.drawn?.winners).toEqual([0, 1, 2]);
    marcarQuienNoEsta(2);
    expect([noEsta(2), quienesNoEstan(), lineaDeLoQueFalta()]).toEqual([false, [], ""]);
    expect(oye).toHaveBeenCalledTimes(2);
    // Lo mismo dicho dos veces no avisa de nuevo.
    marcarQuienNoEsta(2, false);
    expect(oye).toHaveBeenCalledTimes(2);
    document.removeEventListener(CAMBIO_QUIEN_NO_ESTA, oye);
  });

  it("quien juega varias veces se marca con lo que ya se vio, y lo que gana después entra solo, sin adelantarlo", () => {
    history.replaceState(null, "", "/?modo=participaciones");
    salio([0, 3, 1], 1, TRES, ["Ana (1/2)", "Ana (2/2)", "Beto", "Caro", "Dani", "Eva", "Fito"]);
    marcarQuienNoEsta(2);
    expect([lugaresPorSortear(), lineaDeLoQueFalta()]).toEqual([[2], "Al final se sortea de nuevo: Libro"]);
    if (app.drawn) app.drawn.revelados = 3;
    expect([lugaresPorSortear(), quienesNoEstan()]).toEqual([[0, 2], ["Ana"]]);
    expect(botonDeSortearDeNuevo()).toBe("Sortear de nuevo 2 premios");
    // Volver a ponerla saca todos sus premios.
    marcarQuienNoEsta(0);
    expect(lugaresPorSortear()).toEqual([]);
  });
});

describe("con todo mostrado", () => {
  it("dice qué premios faltan y el botón los sortea, en los dos idiomas", () => {
    salio([0, 1, 2], 3);
    marcarQuienNoEsta(1);
    expect([botonDeSortearDeNuevo(), lineaDeLoQueFalta()]).toEqual(["Sortear de nuevo: Termo", "Falta sortear de nuevo: Termo"]);
    marcarQuienNoEsta(0);
    expect([botonDeSortearDeNuevo(), lineaDeLoQueFalta(), quienesNoEstan()]).toEqual(["Sortear de nuevo 2 premios", "Falta sortear de nuevo: Bici, Termo", ["Ana", "Beto"]]);
    setLang("en");
    expect([botonDeSortearDeNuevo(), lineaDeLoQueFalta(), diceElToque(0)]).toEqual(["Draw 2 prizes again", "Still to draw again: Bici, Termo", "Back again"]);
  });

  it("un premio sin nombre o con uno muy largo no se dice en el botón", () => {
    salio([0, 1], undefined, "");
    marcarQuienNoEsta(0);
    expect([botonDeSortearDeNuevo(), lineaDeLoQueFalta()]).toEqual(["Sortear de nuevo", "Falta sortear de nuevo"]);
    // Con el dibujo del botón y los demás al lado, en una tableta cortaba a Compartir.
    salio([0, 1], undefined, "Parlante con luces");
    marcarQuienNoEsta(0);
    expect(botonDeSortearDeNuevo()).toBe("Sortear de nuevo");
    salio([0, 1], undefined, "Una noche para dos personas en la montaña");
    marcarQuienNoEsta(0);
    expect([botonDeSortearDeNuevo(), lineaDeLoQueFalta()]).toEqual(["Sortear de nuevo", "Falta sortear de nuevo: Una noche para dos personas en la montaña"]);
  });

  it("los premios iguales se dicen una vez, con cuántos son", () => {
    expect(premiosDe("1.er premio: Termo, 2.º premio: Libro, 3.er premio: Termo", [0, 1, 2])).toBe("Termo x2, Libro");
    expect(premiosDe("Polera", [0, 2])).toBe("Polera x2");
  });
});

describe("cuándo se puede", () => {
  it("mientras quede con quién volver a sortear, y a quien ya está marcado se lo puede volver a poner siempre", () => {
    salio([0, 1, 2, 3], undefined, "Termo");
    expect([0, 1, 2, 3].map(sePuedeMarcar)).toEqual([true, true, true, true]);
    marcarQuienNoEsta(0);
    marcarQuienNoEsta(1);
    // Quedan dos personas sin premio, y ya hay dos premios para ellas.
    expect([0, 1, 2, 3].map(sePuedeMarcar)).toEqual([true, true, false, false]);
    marcarQuienNoEsta(2);
    expect(lugaresPorSortear()).toEqual([0, 1]);
  });

  it("nunca se marcan más premios que líneas quedan: cuentan todos los de esa persona, también los que faltan salir", () => {
    history.replaceState(null, "", "/?modo=participaciones");
    // Ana ganó dos premios y Beto uno. Quedan dos líneas para reemplazar.
    const names = ["Ana (1/2)", "Ana (2/2)", "Beto", "Caro", "Dani"];
    salio([0, 2, 1], undefined, TRES, names);
    expect([0, 1, 2].map(sePuedeMarcar)).toEqual([true, true, true]);
    marcarQuienNoEsta(1);
    // Con el de Beto queda lugar para uno solo, y Ana tiene dos: en el orden que sea, da lo mismo.
    expect([0, 1, 2].map(sePuedeMarcar)).toEqual([false, true, false]);
    marcarQuienNoEsta(0);
    expect(lugaresPorSortear()).toEqual([1]);
    salio([0, 2, 1], undefined, TRES, names);
    marcarQuienNoEsta(0);
    expect([lugaresPorSortear(), sePuedeMarcar(1)]).toEqual([[0, 2], false]);
    // Se vio uno solo de los dos de Ana, y el otro ya cuenta: al salir no puede sobrar ningún premio.
    salio([0, 2, 1], 2, TRES, names);
    marcarQuienNoEsta(2);
    expect([lugaresPorSortear(), sePuedeMarcar(1)]).toEqual([[2], false]);
  });

  it("cuando ya no queda con quién, lo dice la línea de todos y la ventana de esa persona, en los dos idiomas", () => {
    salio([0, 1, 2, 3], undefined, "Termo");
    marcarQuienNoEsta(0);
    expect([lineaDeLoQueFalta(), loDe(2)]).toEqual(["Falta sortear de nuevo: Termo", ""]);
    marcarQuienNoEsta(1);
    expect(lineaDeLoQueFalta()).toBe("Falta sortear de nuevo: Termo x2. Ya no queda nadie para otro reemplazo.");
    // Lo de cada quien no lo repite.
    expect([loDe(0), loDe(2)]).toEqual(["No está. Falta sortear de nuevo: Termo", "Ya no queda nadie para otro reemplazo."]);
    setLang("en");
    expect(loDe(2)).toBe("No one is left for another replacement.");
  });

  it("con un solo premio no se marca: No está pregunta y sortea de nuevo ahí mismo", () => {
    salio([0], undefined, "Termo");
    expect(seMarca()).toBe(false);
  });
});

describe("lo que se lee en la mesa, en un renglón", () => {
  it("con premios por salir dice cuántos se sortean al final, y con todo mostrado lo dice el botón", () => {
    salio([0, 1, 2], 2);
    expect(avisoDeLaMesa()).toBe("");
    marcarQuienNoEsta(2);
    expect(avisoDeLaMesa()).toBe("Al final se sortea de nuevo: Libro");
    marcarQuienNoEsta(1);
    expect(avisoDeLaMesa()).toBe("Al final se sortean 2 de nuevo");
    if (app.drawn) app.drawn.revelados = 3;
    expect([avisoDeLaMesa(), botonDeSortearDeNuevo()]).toEqual(["", "Sortear de nuevo 2 premios"]);
    salio([0, 1], 1, "Una noche para dos personas en la montaña");
    marcarQuienNoEsta(0);
    expect(avisoDeLaMesa()).toBe("Al final se sortea de nuevo");
  });

  it("mientras se arma el reemplazo habla de una o de varias", () => {
    expect([avisoDelReemplazo(1), avisoDelReemplazo(3)]).toEqual(["Quien ganó no estaba. Se sortea de nuevo.", "No estaban. Se sortea de nuevo."]);
    setLang("en");
    expect([avisoDelReemplazo(1), avisoDelReemplazo(3)]).toEqual(["The winner was not here. Their prize is drawn again.", "They were not here. We draw again."]);
  });
});

it("la nota de arriba de la lista nombra a todas, y un nombre raro no rompe la cuenta", () => {
  expect(notaDeVarios(["Ana", "Beto", "{n}"], 3, 5, false)).toBe("Ana, Beto y {n} no están: sus 3 premios se sortean de nuevo entre las 5 personas que quedan.");
  setLang("en");
  expect(notaDeVarios(["Pumas", "Osos"], 2, 1, true)).toBe("Pumas and Osos are not here: their 2 prizes are drawn again among the 1 teams left.");
});

describe("a quienes se va a reemplazar", () => {
  it("se los nombra una vez, aunque tuvieran dos premios, y con otro sorteo se olvidan", () => {
    salio([0, 1], undefined);
    seVaAReemplazar(["Ana", "Ana", "Beto"]);
    const quedan = NOMBRES.slice(2);
    expect(aQuienesSeReemplaza(quedan)).toMatchObject({ quienes: ["Ana", "Beto"], sello: { names: NOMBRES } });
    seVaAReemplazar([]);
    expect(aQuienesSeReemplaza(quedan)).toBeNull();
  });

  it("vale mientras la lista siga siendo la de ellos: con otra gente ya es otro sorteo, y si la de antes vuelve también vuelve", () => {
    salio([0, 1], undefined);
    seVaAReemplazar(["Ana"]);
    // Quedaron Caro, Dani, Eva y Fito.
    expect(aQuienesSeReemplaza(["Caro", "Dani", "Eva", "Gabi"])?.quienes).toEqual(["Ana"]);
    for (const otra of [[], ["Uno", "Dos", "Tres"], ["Caro", "Dani", "Uno", "Dos"]]) expect(aQuienesSeReemplaza(otra)).toBeNull();
    expect(aQuienesSeReemplaza(NOMBRES.slice(2))?.quienes).toEqual(["Ana"]);
    seVaAReemplazar([]);
  });
});

describe("un premio que ya se pagó", () => {
  afterEach(() => mirarLosPagos(() => false));

  it("no se sortea de nuevo: el toque no lo marca, y se dice por qué en los dos idiomas", () => {
    salio([0, 1, 2], undefined);
    mirarLosPagos((k) => k === 1);
    marcarQuienNoEsta(1);
    expect([sePuedeMarcar(1), noEsta(1), lugaresPorSortear(), loDe(1)]).toEqual([false, false, [], "Su premio ya se pagó o se está pagando."]);
    expect([sePuedeMarcar(0), loDe(0)]).toEqual([true, ""]);
    setLang("en");
    expect(loDe(1)).toBe("This prize is already paid or being paid.");
  });

  it("marcado antes de saberlo, sale de lo que se sortea de nuevo", () => {
    salio([0, 1, 2], undefined);
    marcarQuienNoEsta(0);
    marcarQuienNoEsta(1);
    expect(botonDeSortearDeNuevo()).toBe("Sortear de nuevo 2 premios");
    mirarLosPagos((k) => k === 1);
    expect([lugaresPorSortear(), quienesNoEstan(), botonDeSortearDeNuevo()]).toEqual([[0], ["Ana"], "Sortear de nuevo: Bici"]);
    mirarLosPagos(() => true);
    expect([lugaresPorSortear(), botonDeSortearDeNuevo()]).toEqual([[], ""]);
  });

  it("lo que ya se sabía de ese resultado vale mientras el panel no contesta, como al recargar", () => {
    salio([0, 1, 2], undefined);
    marcarQuienNoEsta(0);
    marcarQuienNoEsta(1);
    Object.assign(app.drawn as object, { pagos: { 1: "pagado" } });
    expect([lugaresPorSortear(), sePuedeMarcar(1), loDe(1), botonDeSortearDeNuevo()]).toEqual([[0], false, "Su premio ya se pagó o se está pagando.", "Sortear de nuevo: Bici"]);
  });
});
