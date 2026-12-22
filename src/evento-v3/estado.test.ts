import { describe, expect, it } from "vitest";
import { eventId } from "../protocol/v3";
import { AHORA, CONTRATO, CUENTA, eventoDePrueba, planear, sellar, sortear } from "./ayuda-de-pruebas";
import {
  conPedido,
  deshacerNoEsta,
  estadoDelPremio,
  etiquetaDelPremio,
  faltaAnotar,
  leerCuadro,
  noEsta,
  nuevoEvento,
  numeroDelEvento,
  ponerOtraVuelta,
  ponerPrograma,
  premiosQueFaltan,
  programaDe,
  quienesPueden,
  resultadoDe,
  salioElNumero,
  seCerro,
  seGrabo,
  seLeyoLaApertura,
  seMostro,
  sumarPremio,
  tandaSellada,
  ultimaTanda,
  type EventoV3,
} from "./estado";
import { MAX_NUMERO, etiquetaDe, leerEtiqueta } from "./etiqueta";

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Rosa", "Tito", "Elsa"];
const cuadro = (...n: string[]): string => n.join("\n");
const conLista = (premios: string[], nombres = NOMBRES, otraVuelta = false): EventoV3 => leerCuadro(eventoDePrueba(premios, otraVuelta), cuadro(...nombres)).evento;
const saleBeto = (elegidas: readonly number[]): boolean => elegidas[0] === 1;

describe("un evento nuevo", () => {
  it("nace con una clave y un secreto al azar, distintos cada vez", () => {
    const nuevo = (): EventoV3 => nuevoEvento({ red: "testnet", cuenta: CUENTA, contrato: CONTRATO, ahora: AHORA });
    const [a, b] = [nuevo(), nuevo()];
    for (const e of [a, b]) for (const x of [e.clave, e.secreto]) expect(x).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set([a.clave, a.secreto, b.clave, b.secreto]).size).toBe(4);
    // El de una clave común: con la misma clave, el durable es otro.
    expect(numeroDelEvento(a)).toBe(eventId(CUENTA, a.clave, false));
    expect(numeroDelEvento(a)).not.toBe(eventId(CUENTA, a.clave, true));
  });

  it("acepta la clave y el secreto que ya tenía otro aparato", () => {
    const e = nuevoEvento({ red: "testnet", cuenta: CUENTA, contrato: "C", ahora: AHORA, clave: "ab".repeat(32), secreto: "cd".repeat(32) });
    expect(e).toMatchObject({ clave: "ab".repeat(32), secreto: "cd".repeat(32) });
  });
});

describe("el cuadro de la lista", () => {
  it("pegar la lista entera de nuevo suma solo los nombres nuevos, en cualquier orden", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
    const r = leerCuadro(e, cuadro("Zoe", ...[...NOMBRES].reverse(), "Hugo"));
    expect(r.evento.llegadas).toEqual(["Zoe", "Hugo"]);
    expect(r.evento.retiros).toEqual([]);
    expect(r.yaGanaron).toEqual(["Beto"]);
    expect(r.evento.lista).toEqual(e.lista);
  });

  it("borrar una línea sellada la retira, y volver a escribirla antes del sello deshace el retiro", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
    const sinNora = leerCuadro(e, cuadro(...NOMBRES.filter((n) => n !== "Nora"))).evento;
    expect(sinNora.retiros).toEqual([2]);
    expect(leerCuadro(sinNora, cuadro(...NOMBRES)).evento.retiros).toEqual([]);
  });

  it("corregir un nombre retira la línea vieja y suma la nueva al final", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
    const r = leerCuadro(e, cuadro(...NOMBRES.map((n) => (n === "Nora" ? "Norah" : n)))).evento;
    expect(r).toMatchObject({ retiros: [2], llegadas: ["Norah"] });
  });

  it("un nombre que ya se retiró en un sello no vuelve a entrar así, y se avisa", () => {
    let e = sortear(conLista(["Bici", "Taza", "Vaso"]), { premios: [3] }, saleBeto);
    e = leerCuadro(e, cuadro(...NOMBRES.filter((n) => n !== "Nora"))).evento;
    e = sortear(e, { premios: [2] });
    const r = leerCuadro(e, cuadro(...NOMBRES));
    expect(r.noVuelven).toEqual(["Nora"]);
    expect(r.evento).toMatchObject({ llegadas: [], retiros: [] });
  });

  it("que falte alguien que ya ganó no lo retira", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
    expect(leerCuadro(e, cuadro(...NOMBRES.filter((n) => n !== "Beto"))).evento.retiros).toEqual([]);
  });

  it("quien ganó no vuelve con otra cantidad de participaciones", () => {
    const e = sortear(conLista(["Bici", "Taza"], ["Ana (1/2)", "Ana (2/2)", "Beto", "Nora"]), { premios: [2] }, (x) => x[0] === 0);
    const r = leerCuadro(e, cuadro("Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora", "Luz"));
    expect(r.yaGanaron).toEqual(["Ana"]);
    expect(planear(r.evento, { premios: [1] })).toMatchObject({ suman: ["Luz"], entran: { lineas: 3, personas: 3 } });
  });

  it("de quien no estaba no se dice que ganó, y tampoco vuelve", () => {
    const e = sortear(conLista(["Bici", "Taza"], ["Ana (1/2)", "Ana (2/2)", "Beto", "Nora", "Luz"]), { premios: [2], suplentes: 1 }, (x) => x.join() === "0,2");
    const falto = noEsta(e, 0) as EventoV3;
    const lista = cuadro("Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora", "Luz");
    expect(leerCuadro(e, lista)).toMatchObject({ yaGanaron: ["Ana"], noEstaban: [] });
    expect(leerCuadro(falto, lista)).toMatchObject({ yaGanaron: ["Beto"], noEstaban: ["Ana"], noVuelven: [] });
    // Si se deshace, ganó.
    expect(leerCuadro(deshacerNoEsta(falto) as EventoV3, lista)).toMatchObject({ yaGanaron: ["Ana"], noEstaban: [] });
  });

  it("quien ganó en una tanda y no estaba en otra, ganó", () => {
    let e = sortear(conLista(["Bici", "Taza"], NOMBRES, true), { premios: [2] }, saleBeto);
    e = noEsta(sortear(e, { premios: [1], conTodos: true, suplentes: 0 }, saleBeto), 0) as EventoV3;
    expect(leerCuadro(e, cuadro(...NOMBRES))).toMatchObject({ yaGanaron: ["Beto"], noEstaban: [] });
  });
});

describe("mientras un sello está en camino", () => {
  const base = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
  const conZoe = leerCuadro(base, cuadro(...NOMBRES, "Zoe")).evento;
  const plan = planear(conZoe, { premios: [1] });
  const mandando = conPedido(conZoe, { tipo: "sellar", tanda: 2, horaLimite: 1, plan });

  it("quien llega queda para la próxima", () => {
    const e = sellar(leerCuadro(mandando, cuadro(...NOMBRES, "Zoe", "Hugo")).evento, plan);
    expect(e.lista.map((l) => l.nombre)).toEqual([...NOMBRES, "Zoe"]);
    expect(e.lista[8]).toEqual({ nombre: "Zoe", tanda: 2 });
    expect(e).toMatchObject({ llegadas: ["Hugo"], retiros: [], pedido: null });
  });

  it("quien se borra después del toque entra igual, y se retira en la próxima", () => {
    const e = sellar(leerCuadro(mandando, cuadro(...NOMBRES)).evento, plan);
    expect(e.lista).toHaveLength(9);
    expect(e.retiros).toEqual([8]);
  });

  it("no se toca No está ni se deshace: el sello ya lleva sus ausencias", () => {
    expect(noEsta(base, 0)).not.toBeNull();
    expect(noEsta(mandando, 0)).toBeNull();
    const falto = noEsta(base, 0) as EventoV3;
    expect(deshacerNoEsta(conPedido(falto, mandando.pedido as NonNullable<EventoV3["pedido"]>))).toBeNull();
    // Grabar no lleva ausencias: no frena nada.
    expect(noEsta(conPedido(base, { tipo: "grabar", tanda: 1, horaLimite: 0 }), 0)).not.toBeNull();
  });

  it("anotar dos veces la misma tanda no cambia nada, y una salteada no se anota", () => {
    const e = sellar(mandando, plan);
    expect(sellar(e, plan)).toBe(e);
    expect(() => sellar(e, { ...plan, tanda: 4 })).toThrow(RangeError);
  });
});

describe("la apertura", () => {
  it("guarda la sala, la hora que dio el contrato y el plazo del pedido, y las tandas siguientes no los cambian", () => {
    const e = conLista(["Bici", "Taza"]);
    const plan = planear(e, { premios: [2] });
    const pedido = conPedido(e, { tipo: "abrir", tanda: 1, horaLimite: 5, terminaA: 900, plan });
    const abierto = tandaSellada(pedido, plan, { hash: "h", sobre: "xdr", bloque: 7, hora: 100, ronda: 33_000_001n, sala: 100_007n, abiertoA: 99n });
    expect(abierto.apertura).toEqual({ hash: "h", sobre: "xdr", bloque: 7, hora: 100, sala: "100007", abiertoA: "99", terminaA: 900 });
    expect(abierto.tandas[0]).toMatchObject({ ronda: "33000001", sello: { hash: "h", sobre: "xdr", bloque: 7, hora: 100 } });
    const otra = sortear(salioElNumero(abierto, 1, "11".repeat(32)), { premios: [1] });
    expect(otra.apertura).toEqual(abierto.apertura);
  });

  it("lo que no se supo al abrir se completa con el evento leído de la red, y lo que ya estaba no cambia", () => {
    const e = conLista(["Bici", "Taza"]);
    // La respuesta se perdió: se sabe que entró, y nada más.
    const abierto = tandaSellada(e, planear(e, { premios: [2] }), { hash: "h", hora: 100, ronda: 33_000_001n, terminaA: 900 });
    expect(abierto.apertura).toEqual({ hash: "h", hora: 100, terminaA: 900 });
    const leido = seLeyoLaApertura(abierto, { sala: 100_007n, abiertoA: 99n });
    expect(leido.apertura).toEqual({ hash: "h", hora: 100, terminaA: 900, sala: "100007", abiertoA: "99" });
    expect({ ...leido, apertura: null }).toEqual({ ...abierto, apertura: null });
    // El mismo evento si no hay nada que sumar: leer de nuevo no hace guardar de nuevo.
    expect(seLeyoLaApertura(leido, { sala: 5n, abiertoA: 5n })).toBe(leido);
    expect(seLeyoLaApertura(abierto, { sala: undefined, abiertoA: undefined })).toBe(abierto);
    expect(seLeyoLaApertura(e, { sala: 5n, abiertoA: 5n })).toBe(e);
  });

  it("sin un plazo que sirva no se anota: con cero, la noche no dejaría sellar más", () => {
    const e = conLista(["Bici", "Taza"]);
    const plan = planear(e, { premios: [2] });
    const entro = { hash: "h", ronda: 33_000_001n };
    for (const terminaA of [undefined, 0, Number.NaN]) {
      expect(() => tandaSellada(e, plan, { ...entro, ...(terminaA === undefined ? {} : { terminaA }) })).toThrow(RangeError);
    }
    const pedido = conPedido(e, { tipo: "abrir", tanda: 1, horaLimite: 5, terminaA: 900, plan });
    expect(tandaSellada(pedido, plan, { ...entro, terminaA: 0 }).apertura?.terminaA).toBe(900);
  });
});

describe("el pedido firmado no se pierde al entrar", () => {
  const e = conLista(["Bici", "Taza"]);
  const plan = planear(e, { premios: [2] });
  const abriendo = conPedido(e, { tipo: "abrir", tanda: 1, horaLimite: 5, terminaA: 900, plan, hash: "a", sobre: "xdr-a" });
  const abierto = tandaSellada(abriendo, plan, { hash: "a", ronda: 33_000_001n });

  it("la apertura, el sello, la grabación y el cierre se quedan con el del pedido", () => {
    expect(abierto).toMatchObject({ pedido: null, apertura: { hash: "a", sobre: "xdr-a" }, tandas: [{ sello: { hash: "a", sobre: "xdr-a" } }] });
    const salio = salioElNumero(abierto, 1, "11".repeat(32));
    const grabada = seGrabo(conPedido(salio, { tipo: "grabar", tanda: 1, horaLimite: 0, hash: "g", sobre: "xdr-g" }), 1, { hash: "g" });
    expect(grabada.tandas[0]?.grabacion).toEqual({ hash: "g", sobre: "xdr-g" });
    const cerrado = seCerro(conPedido(grabada, { tipo: "cerrar", tanda: 1, horaLimite: 0, hash: "c", sobre: "xdr-c" }), [], { hash: "c" });
    expect(cerrado.cierre).toEqual({ hash: "c", sobre: "xdr-c" });
  });

  it("si entró otra transacción, no se le pone el sobre de esta, y el que trae quien avisa manda", () => {
    expect(tandaSellada(abriendo, plan, { hash: "otra", ronda: 33_000_001n }).tandas[0]?.sello).toEqual({ hash: "otra" });
    expect(tandaSellada(abriendo, plan, { hash: "a", sobre: "leido", ronda: 33_000_001n }).tandas[0]?.sello).toEqual({ hash: "a", sobre: "leido" });
  });
});

describe("No está", () => {
  it("pasa el premio al suplente, y el último se deshace", () => {
    const e = sortear(conLista(["Bici", "Taza", "Vaso"]), { premios: [2, 3] }, (x) => x.join() === "1,4,2,6");
    const uno = noEsta(e, 1) as EventoV3;
    const dos = noEsta(uno, 1) as EventoV3;
    expect(resultadoDe(uno, 1)?.duenos).toEqual([1, 2]);
    expect(resultadoDe(dos, 1)?.duenos).toEqual([1, 6]);
    expect(deshacerNoEsta(dos)).toEqual(uno);
    expect(deshacerNoEsta(uno)).toEqual(e);
    expect(deshacerNoEsta(e)).toBeNull();
    expect([e, uno, dos].map(faltaAnotar)).toEqual([false, true, true]);
    // Sin más suplentes, el premio queda sin nadie y no hay a quién declarar.
    const tres = noEsta(dos, 1) as EventoV3;
    expect(resultadoDe(tres, 1)?.sinDueno).toEqual([1]);
    expect(noEsta(tres, 1)).toBeNull();
  });

  it("no se puede antes de que salga el número, ni después del cierre", () => {
    const e = conLista(["Bici"]);
    expect(noEsta(e, 0)).toBeNull();
    const sellado = sellar(e, planear(e, { premios: [1] }));
    expect(noEsta(sellado, 0)).toBeNull();
    const salio = salioElNumero(sellado, 1, "22".repeat(32));
    expect(noEsta(seCerro(salio, [], { hash: "c" }), 0)).toBeNull();
  });

  it("lo declarado en un sello queda fijo", () => {
    const e = noEsta(sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto), 0) as EventoV3;
    const siguiente = sellar(e, planear(e, { premios: [1] }));
    expect(siguiente.tandas[0]).toMatchObject({ declaradas: [0], grabada: true });
    expect(faltaAnotar(siguiente)).toBe(false);
    expect(resultadoDe(siguiente, 1)).toEqual(resultadoDe(e, 1));
  });
});

describe("los premios del programa", () => {
  it("dice cuáles faltan, cuáles esperan y cuáles tienen dueño", () => {
    const e = conLista(["Bici", "Taza"]);
    expect(estadoDelPremio(e, 2)).toBe("falta");
    const sellado = sellar(e, planear(e, { premios: [2] }));
    expect(estadoDelPremio(sellado, 2)).toBe("en-juego");
    expect(premiosQueFaltan(sellado).map((p) => p.numero)).toEqual([1]);
    expect(estadoDelPremio(salioElNumero(sellado, 1, "33".repeat(32)), 2)).toBe("con-dueno");
  });

  it("un premio sin dueño se sortea de nuevo dos veces como mucho, con su misma etiqueta", () => {
    let e = conLista(["Bici", "Taza"]);
    for (let vez = 0; vez < 3; vez++) {
      expect(premiosQueFaltan(e).map((p) => p.numero)).toEqual([1, 2]);
      e = sortear(e, { premios: [1] });
      e = noEsta(e, 0) as EventoV3;
      expect(ultimaTanda(e)?.etiquetas).toEqual(["1. Bici"]);
      expect(estadoDelPremio(e, 1)).toBe(vez < 2 ? "de-nuevo" : "sin-dueno");
    }
    expect(premiosQueFaltan(e).map((p) => p.numero)).toEqual([2]);
  });

  it("se suma uno a mitad de la noche con el número que sigue, y ordenar no cambia los números", () => {
    const e = sumarPremio(sortear(conLista(["Bici", "Taza"]), { premios: [2] }), " Polera  azul ", "es", true);
    expect(e.programa[2]).toEqual({ numero: 3, texto: "Polera azul", aparte: true });
    const otro = ponerPrograma(e, [...e.programa].reverse(), "es");
    expect(otro.programa.map((p) => etiquetaDelPremio(otro, p.numero))).toEqual(["3. Polera azul", "2. Taza", "1. Bici"]);
  });

  it("un premio sellado no se puede sacar ni cambiar de nombre", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] });
    expect(ponerPrograma(e, [{ numero: 1, texto: "Moto" }], "es").programa).toEqual([
      { numero: 2, texto: "Taza" },
      { numero: 1, texto: "Moto" },
    ]);
    expect(ponerPrograma(e, [{ numero: 2, texto: "Vaso" }], "es").programa).toEqual([{ numero: 2, texto: "Taza" }]);
    expect(() => ponerPrograma(e, [{ numero: 1, texto: "a" }, { numero: 1, texto: "b" }], "es")).toThrow(RangeError);
  });

  it("el número de un premio llega hasta donde llega su etiqueta: uno más no entra al programa, y así no traba el plan", () => {
    const con = (numero: number): EventoV3 => ponerPrograma(conLista(["Bici"]), [{ numero, texto: "Bici" }], "es");
    expect(planear(con(MAX_NUMERO), { premios: [MAX_NUMERO] }).etiquetas).toEqual([`${MAX_NUMERO}. Bici`]);
    expect(leerEtiqueta(`${MAX_NUMERO}. Bici`)).toEqual({ numero: MAX_NUMERO, texto: "Bici" });
    expect(() => etiquetaDe(MAX_NUMERO + 1, "Bici", "es")).toThrow(RangeError);
    expect(() => con(MAX_NUMERO + 1)).toThrow(/premio del programa/);
  });

  it("uno sin texto lleva el nombre del idioma con que se armó el programa, y no cambia si después se cambia de idioma", () => {
    const e = leerCuadro({ ...eventoDePrueba([]), programa: programaDe(["", "Mug"], "en") }, cuadro(...NOMBRES)).evento;
    const conOtro = sumarPremio(e, " ", "es");
    expect(conOtro.programa.map((p) => p.texto)).toEqual(["Prize", "Mug", "Premio"]);
    expect(ponerPrograma(conOtro, conOtro.programa, "es").programa).toEqual(conOtro.programa);
    expect(planear(conOtro, { premios: [1, 3] }).etiquetas).toEqual(["1. Prize", "3. Premio"]);
    // Si se borra el texto de uno que lo tenía, pasa a llamarse igual que los que no lo tuvieron nunca.
    expect(ponerPrograma(e, [{ numero: 2, texto: "" }], "en").programa).toEqual([{ numero: 2, texto: "Prize" }]);
    // Aunque el programa llegue sin texto, la etiqueta no va vacía.
    expect(etiquetaDelPremio({ ...e, programa: [{ numero: 7, texto: "" }] }, 7)).toBe("7. Premio");
  });

  it("otra vuelta con todos se anuncia antes de abrir y después no cambia", () => {
    const e = ponerOtraVuelta(conLista(["Bici", "Taza"]), true);
    expect(e.otraVuelta).toBe(true);
    expect(ponerOtraVuelta(sortear(e, { premios: [2] }), false).otraVuelta).toBe(true);
  });
});

describe("lo que ve la sala", () => {
  it("recibe solo los nombres de quienes pueden salir", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] }, saleBeto);
    const otra = sellar(e, planear(e, { premios: [1] }));
    const pueden = quienesPueden(otra, 2);
    expect(pueden.nombres).toEqual(NOMBRES.filter((n) => n !== "Beto"));
    expect(pueden.lineas).toEqual([0, 2, 3, 4, 5, 6, 7]);
    expect(pueden.personas).toBe(7);
  });

  it("anota los premios mostrados una vez cada uno, en el orden en que se vieron", () => {
    let e = sortear(conLista(["Bici", "Taza", "Vaso"]), { premios: [1, 2, 3] });
    for (const p of [2, 1, 2, 9, -1]) e = seMostro(e, 1, p);
    expect(e.tandas[0]?.mostrados).toEqual([2, 1]);
  });

  it("grabar suelta su pedido, y no el de otra tanda", () => {
    const e = sortear(conLista(["Bici", "Taza"]), { premios: [2] });
    const grabando = conPedido(e, { tipo: "grabar", tanda: 1, horaLimite: 0 });
    expect(seGrabo(grabando, 1, { hash: "g" })).toMatchObject({ pedido: null, tandas: [{ grabada: true, grabacion: { hash: "g" } }] });
    const sellando = conPedido(e, { tipo: "cerrar", tanda: 1, horaLimite: 0 });
    expect(seGrabo(sellando, 1).pedido).toEqual(sellando.pedido);
  });

  it("el número se anota una sola vez", () => {
    const e = sortear(conLista(["Bici"]), { premios: [1] });
    expect(salioElNumero(e, 1, "ff".repeat(32))).toBe(e);
  });
});
