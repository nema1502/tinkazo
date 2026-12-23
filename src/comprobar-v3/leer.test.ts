import { describe, expect, it } from "vitest";
import { CUENTA, Noche, OTRO_CONTRATO } from "../recibo-v3/ayuda-de-pruebas";
import type { Recibo } from "../recibo-v3/recibo";
import { decirEn } from "../i18n-v3/verificar";
import { LISTA, es, fuentesDe, hora, noche, nocheAbierta, vistos } from "./ayuda-de-pruebas";
import { comprobar, type Fuentes } from "./juntar";
import { dondeEntro, enFila, esLaQueSeCerro, limitesDe, loQueFalta, renglonesDelEvento, resumenDe, tarjetasDe, titularDe, type ParaLeer } from "./leer";

/** Lo que lee la gente en cada caso. Los colores salen de la revisión de verdad. */

async function leer(n: Noche, cambios: Partial<Recibo> = {}, red: Partial<Fuentes> = {}, repetida: boolean | null = false): Promise<ParaLeer> {
  const c = await comprobar(n.recibo(cambios), fuentesDe(n, red).fuentes);
  return { revision: c.revision, lista: c.recibo.lista, repetida, tarde: false, decir: es, hora };
}
const titulo = (p: ParaLeer): unknown[] => [titularDe(p).estado, titularDe(p).titulo];
const nombres = (p: ParaLeer): (string | null)[] => tarjetasDe(p).flatMap((t) => t.premios.map((x) => x.quien));

describe("el titular", () => {
  it("con todo comprobado: cuántos sorteos, premios y personas, y cuántas cosas son la palabra de quien organizó", async () => {
    const p = await leer(noche());
    expect(titulo(p)).toEqual(["ok", "okT"]);
    expect(resumenDe(p)).toBe("3 sorteos, 4 premios y 13 personas.");
    expect(titularDe(p).detalle[1]).toBe("Hay 2 cosas que dijo quien organizó. Están marcadas en su sorteo.");
    expect(loQueFalta(p)).toEqual([]);
    const solo = await leer(new Noche().empezar(["Ana Quispe (1/2)", "Ana Quispe (2/2)"], { etiquetas: ["1. Taza"] }).terminar());
    expect([resumenDe(solo), titularDe(solo).detalle]).toEqual(["1 sorteo, 1 premio y 1 persona.", [es("okD")]]);
  });

  it("nunca es verde si la lista se usó en otro evento, ni si no se pudo mirar", async () => {
    expect(titulo(await leer(noche(), {}, {}, true))).toEqual(["partial", "otraT"]);
    expect(titulo(await leer(noche(), {}, {}, null))).toEqual(["partial", "sinBuscarT"]);
    // Y no tapa un rojo.
    expect(titulo(await leer(noche(), { lista: ["Otra persona", ...LISTA.slice(1)] }, {}, true))).toEqual(["bad", "listaT"]);
  });

  it("si ya no hay dónde buscar otro evento con la misma lista, el verde lo dice ahí mismo", async () => {
    const p = { ...(await leer(noche())), tarde: true };
    expect(titulo(p)).toEqual(["ok", "okT"]);
    // Con una clave común tampoco se puede ver si el mismo número se había abierto antes. Con la única no puede pasar.
    expect(titularDe(p).detalle).toContain(es("okTardeComun"));
    const unica = { ...(await leer(new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { flags: 2 }).terminar())), tarde: true };
    expect(titularDe(unica).detalle).toContain(es("okTarde"));
    expect(titularDe(await leer(noche())).detalle).not.toContain(es("okTardeComun"));
    // Uno que sí se encontró pesa igual.
    expect(titulo({ ...p, repetida: true })).toEqual(["partial", "otraT"]);
  });

  it("dice con palabras distintas que la noche sigue, que no se sabe cómo terminó y que falló la conexión", async () => {
    expect(titulo(await leer(nocheAbierta()))).toEqual(["partial", "sigueT"]);
    const sinSaber = await leer(noche(), { cierre: null }, { avisos: async () => vistos([]), estado: async () => null });
    expect(titulo(sinSaber)).toEqual(["partial", "sinCierreT"]);
    // Lo que ya cuenta el titular no se repite como algo que falló. En una noche que sigue el final no falta: todavía no pasó.
    expect(loQueFalta(sinSaber)).toEqual([]);
    expect(loQueFalta(await leer(nocheAbierta()))).toEqual([]);
    expect(loQueFalta(await leer(nocheAbierta(), {}, { codigo: async () => null }))).toEqual([es("f-codigo-sin-mirar")]);
    expect(loQueFalta(await leer(noche(), { cierre: null }, { avisos: async () => vistos([]), estado: async () => null, codigo: async () => null }))).toEqual([es("f-codigo-sin-mirar"), "El enlace no trae el final de la noche."]);
    const cortada = await leer(noche(), {}, { transacciones: async () => new Map(), codigo: async () => null, avisos: async () => null, estado: async () => null });
    expect(titulo(cortada)).toEqual(["partial", "sinMirarT"]);
    expect(loQueFalta(cortada)).toEqual([es("f-codigo-sin-mirar"), "El registro público no nos confirmó el comienzo, los sorteos 2 y 3 y el final."]);
  });

  it("un número que no salió dice de qué sorteo es y a qué hora sale", async () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"] }).seguir({ etiquetas: ["2. Taza"] }, { sinNumero: true });
    const sale = n.red.batches[1];
    const p = await leer(n, {}, { ahora: () => (n.tandas[1]?.sello?.hora ?? 0n) + 5n });
    expect(titulo(p)).toEqual(["partial", "esperandoT"]);
    expect(titularDe(p).detalle[0]).toMatch(/^El número del sorteo 2 sale a las h\d+\./);
    expect(tarjetasDe(p)[1]).toMatchObject({ rotulo: "cEspera", premios: [], nota: expect.stringMatching(/^Se sortea a las h\d+\.$/) });
    expect(loQueFalta(p)).toEqual([]);
    const cortada = await leer(n, {}, { ahora: () => (n.tandas[1]?.sello?.hora ?? 0n) + 5n, codigo: async () => null });
    expect(loQueFalta(cortada)).toContain("Todavía no salió el número público del sorteo 2.");
    expect(sale).toBeDefined();
  });

  it("cada rojo dice qué pasó, y nadie sale como ganador", async () => {
    const n = noche();
    const tanda = (i: number, cambio: object): Partial<Recibo> => ({ tandas: n.tandas.map((t, k) => (k === i - 1 ? { ...t, ...cambio } : t)) });
    const casos: [Partial<Recibo>, string, string?][] = [
      [{ lista: [...n.lista].reverse() }, "listaT"],
      [{ lista: [...n.lista, "Persona de más"] }, "listaT"],
      [{ contrato: OTRO_CONTRATO }, "ajenoT"],
      [tanda(2, { etiquetas: ["2. Taza", "3. Auto"] }), "premiosT", "El problema está en el sorteo 2."],
      [tanda(3, { firma: n.tandas[0]?.firma ?? null }), "numeroT", "El problema está en el sorteo 3."],
      [{ sala: 5n }, "malT"],
      [{ clave: "22".repeat(32) }, "malT"],
      [{ tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12), cierre: null }, "siguioT"],
    ];
    for (const [cambios, dice, donde] of casos) {
      const p = await leer(n, cambios);
      expect(titulo(p)).toEqual(["bad", dice]);
      if (donde) expect(titularDe(p).detalle).toContain(donde);
      expect(nombres(p)).toEqual([]);
      expect(tarjetasDe(p).flatMap((t) => [...t.renglones, ...t.pasos])).toEqual([]);
    }
    // Una tarjeta suelta dice lo mismo que el titular, también la de un sorteo que no se llegó a rehacer.
    for (const cambios of [{ contrato: OTRO_CONTRATO }, { clave: "22".repeat(32) }]) {
      expect(tarjetasDe(await leer(n, cambios)).map((t) => [t.estado, t.rotulo])).toEqual([["bad", "cMal"], ["bad", "cMal"], ["bad", "cMal"]]);
    }
    const viejo = await leer(n, casos[7]?.[0]);
    expect(titularDe(viejo).detalle).toEqual(["Hubo 3 sorteos y este enlace trae 2. Pedile el último enlace a quien organizó."]);
    expect(tarjetasDe(viejo).map((t) => [t.rotulo, t.nota])).toEqual([["cViejo", es("pediElUltimo")], ["cViejo", es("pediElUltimo")]]);
    const cerrado = await leer(n, { cierre: null }, { avisos: async () => null });
    expect(titulo(cerrado)).toEqual(["bad", "finalT"]);
    // Quedaron viejos: no se dice que algo no cuadra. En los demás, sí.
    expect([viejo, cerrado].map((p) => titularDe(p).kicker)).toEqual(["viejo", "viejo"]);
    expect(titularDe(await leer(n, { sala: 5n })).kicker).toBe("mal");
  });
});

describe("la tarjeta de cada sorteo", () => {
  it("dice quién se llevó cada premio, y pega al sorteo lo que dijo quien organizó", async () => {
    const n = noche();
    const p = await leer(n);
    const duenos = n.red.results().map((r) => r.owners.map((l) => n.lista[l as number]));
    const tarjetas = tarjetasDe(p);
    expect(tarjetas.map((t) => t.premios)).toEqual([["Parlante"], ["Taza", "Polera"], ["Bici"]].map((ps, i) => ps.map((nombre, k) => ({ nombre, quien: duenos[i]?.[k] }))));
    expect(tarjetas.map((t) => [t.estado, t.rotulo])).toEqual([["ok", "cOk"], ["ok", "cNota"], ["ok", "cNota"]]);
    expect(tarjetas.map((t) => t.renglones.length)).toEqual([0, 1, 1]);
    expect(tarjetas[1]?.renglones[0]).toEqual({ texto: expect.stringMatching(/^.+ salió y no estaba\. Pasó a .+\.$/), loDijo: true });
    // Cada paso, para quien lo quiera ver.
    expect(tarjetas[0]?.pasos).toHaveLength(3);
    expect(tarjetas[0]?.pasos[0]).toContain("con 10 personas. Podían salir todos.");
    expect(tarjetas[1]?.pasos[0]).toContain("con 12 personas. Podían salir 11.");
    expect(tarjetas[0]?.pasos[1]).toMatch(/, 3\d segundos después\./);
  });

  it("sin nadie de afuera que confirme el sello no nombra a quien ganó: un enlace inventado con la red cortada lo elegiría", async () => {
    const n = noche();
    const nada = { transacciones: async () => new Map(), codigo: async () => null, avisos: async () => null, estado: async () => null };
    expect(nombres(await leer(n, {}, nada))).toEqual([]);
    // Con un solo sello sin confirmar, se calla ese, el de antes (le puede cambiar las ausencias) y los de después.
    const sin3 = await leer(n, {}, { ...nada, codigo: fuentesDe(n).fuentes.codigo, transacciones: async (_r, hs) => new Map([...n.historial].filter(([h]) => hs.includes(h) && h !== n.tandas[2]?.sello?.hash)) });
    expect(tarjetasDe(sin3).map((t) => t.premios.length)).toEqual([1, 0, 0]);
    // Con una firma que no se pudo comprobar, tampoco.
    const sinFirma = await leer(n, {}, { firmaVale: async () => Promise.reject(new Error("sin hilo")) });
    expect([sinFirma.revision.color, nombres(sinFirma)]).toEqual(["amarillo", []]);
  });

  it("un sorteo que solo no se pudo leer no queda acusado por el problema de otro", async () => {
    const n = noche();
    // El primero trae otros premios que los anunciados, y al tercero no se lo encontró.
    const tandas = n.tandas.map((t, i) => (i === 0 ? { ...t, etiquetas: ["1. Auto"] } : i === 2 ? { ...t, sello: { hash: "ab".repeat(32) } } : t));
    const p = await leer(n, { tandas }, { avisos: async () => vistos([]), estado: async () => null, cierre: async () => null });
    // Al segundo también le falta: el sello que sigue trae sus ausencias.
    expect([p.revision.color, tarjetasDe(p).map((t) => t.rotulo)]).toEqual(["rojo", ["cMal", "cFalta", "cFalta"]]);
    // Uno que no pasa corta la noche: de ahí en adelante no cuadra ninguno.
    const cambiado = await leer(n, { tandas: n.tandas.map((t, i) => (i === 1 ? { ...t, sello: n.tandas[2]?.sello ?? null } : t)) });
    expect(tarjetasDe(cambiado).slice(1).map((t) => t.rotulo)).toEqual(["cMal", "cMal"]);
  });

  it("en un enlace que quedó viejo tampoco acusa al que no se pudo leer, ni da una hora que nadie confirma", async () => {
    const n = noche();
    const corto = { cierre: null, lista: n.lista.slice(0, 12) };
    const sinLeer = await leer(n, { ...corto, tandas: n.tandas.slice(0, 2).map((t, i) => (i === 1 ? { ...t, sello: { hash: "ab".repeat(32) } } : t)) });
    expect([titulo(sinLeer), tarjetasDe(sinLeer).map((t) => t.rotulo)]).toEqual([["bad", "siguioT"], ["cViejo", "cFalta"]]);
    const viejo = { ...corto, tandas: n.tandas.slice(0, 2) };
    const horas = async (red: Partial<Fuentes>): Promise<boolean[]> => tarjetasDe(await leer(n, viejo, red)).map((t) => t.sellada !== null);
    expect(await horas({})).toEqual([true, true]);
    expect(await horas({ transacciones: async () => new Map(), avisos: async () => null })).toEqual([false, false]);
  });

  it("con el evento abierto, el último sorteo puede cambiar de manos y los otros no", async () => {
    const t = tarjetasDe(await leer(nocheAbierta()));
    expect(t.map((x) => x.rotulo)).toEqual(["cOk", "cNota", "cCambia"]);
    expect(t.map((x) => x.nota)).toEqual([null, null, es("puedeCambiar")]);
    expect(t[2]?.premios).toHaveLength(1);
  });

  it("quien organizó sacó a varias personas: va en un solo renglón", async () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"] });
    const gano = n.red.batches[0]?.selected?.[0];
    const fuera = LISTA.map((_, i) => i).filter((i) => i !== gano).slice(0, 7);
    const p = await leer(n.seguir({ etiquetas: ["2. Taza"], retire: fuera }).terminar());
    expect(tarjetasDe(p)[1]?.renglones).toEqual([{ texto: es("retiro", { quienes: `${fuera.slice(0, 5).map((i) => LISTA[i]).join(", ")} y 2 más` }), loDijo: false }]);
    expect(titularDe(p).detalle[1]).toBe(es("dicho1"));
  });

  it("quien tiene varias participaciones se nombra una vez y sin la marca", async () => {
    const lista = ["Ana Quispe (1/3)", "Ana Quispe (2/3)", "Ana Quispe (3/3)"];
    const p = await leer(new Noche().empezar(lista, { etiquetas: ["1. Taza"] }).terminar());
    expect([resumenDe(p), nombres(p)]).toEqual(["1 sorteo, 1 premio y 1 persona.", ["Ana Quispe"]]);
    expect(dondeEntro([0, 1, 2], p)).toEqual(["Ana Quispe entró en el sorteo 1. Se llevó Taza en el sorteo 1."]);
  });

  it("un sorteo para sacar el orden de todos lo muestra entero", async () => {
    const [t] = tarjetasDe(await leer(new Noche().empezar(LISTA, { etiquetas: ["Orden completo"] }).terminar()));
    expect(new Set(t?.orden)).toEqual(new Set(LISTA));
    expect([t?.orden?.length, t?.premios]).toEqual([LISTA.length, []]);
    // Los demás sorteos no llevan un orden.
    expect(tarjetasDe(await leer(noche())).map((x) => x.orden)).toEqual([null, null, null]);
  });

  it("en un sorteo para sacar el orden, al buscarse se ve el puesto, y no que no ganó", async () => {
    const p = await leer(new Noche().empezar(LISTA, { etiquetas: ["Orden completo"] }).terminar());
    const orden = tarjetasDe(p)[0]?.orden ?? [];
    for (const puesto of [1, 7]) {
      const quien = orden[puesto - 1] as string;
      expect(dondeEntro([LISTA.indexOf(quien)], p)).toEqual([`${quien} entró en el sorteo 1. Le tocó el puesto ${puesto} en el sorteo 1.`]);
    }
  });
});

describe("buscarse", () => {
  it("dice en qué sorteos entró y qué se llevó", async () => {
    const n = noche();
    const p = await leer(n);
    const [r1, r2] = n.red.results();
    const gano = r1?.owners[0] as number;
    expect(dondeEntro([gano], p)).toEqual([`${n.lista[gano]} entró en el sorteo 1. Se llevó Parlante en el sorteo 1.`]);
    const falto = n.red.batches[1]?.selected?.[1] as number;
    expect(r2?.owners).not.toContain(falto);
    expect(dondeEntro([falto], p)[0]).toContain("Salió en el sorteo 2, y el premio pasó a otra persona.");
    // Quien llegó tarde no estaba en el primero.
    const sara = n.lista.indexOf("Sara Villca");
    expect(dondeEntro([sara], p)[0]).toMatch(/^Sara Villca entró en el sorteo 3\./);
  });

  it("que no se llevó nada se dice recién cuando ya no puede cambiar", async () => {
    const nadie = (n: Noche): number => LISTA.findIndex((_, i) => n.red.batches.every((b) => !b.selected?.includes(i)));
    const cerrada = noche();
    const p = await leer(cerrada);
    expect(dondeEntro([nadie(cerrada)], p)[0]).toMatch(/ No se llevó un premio\.$/);
    // Con el evento abierto, una ausencia todavía le puede pasar un premio. Y puede haber otro sorteo.
    const abierta = nocheAbierta();
    expect(dondeEntro([nadie(abierta)], await leer(abierta))[0]).toMatch(/ Por ahora no se llevó un premio, y todavía puede cambiar\.$/);
    const sinSaber = await leer(cerrada, { cierre: null }, { avisos: async () => vistos([]), estado: async () => null });
    expect(dondeEntro([nadie(cerrada)], sinSaber)[0]).toMatch(/ Por ahora no se llevó/);
    // Con un sorteo que no se pudo rehacer no se sabe.
    const falta = { ...p, revision: { ...p.revision, sinRehacer: [4] } };
    expect(dondeEntro([nadie(cerrada)], falta)[0]).not.toContain(es("noGano"));
  });

  it("un premio que todavía puede pasar a otra persona no se da por seguro", async () => {
    const n = nocheAbierta();
    const p = await leer(n);
    const [r1, , r3] = n.red.results();
    expect(dondeEntro([r3?.owners[0] as number], p)[0]).toMatch(/Se llevó Bici en el sorteo 3\. Todavía puede cambiar de manos\.$/);
    expect(dondeEntro([r1?.owners[0] as number], p)[0]).toMatch(/Se llevó Parlante en el sorteo 1\.(?! Todavía)/);
  });

  it("en inglés cada frase tiene de quién habla", async () => {
    const n = noche();
    const p = { ...(await leer(n)), decir: decirEn("en") };
    const [r1] = n.red.results();
    const gano = r1?.owners[0] as number;
    expect(dondeEntro([gano], p)).toEqual([`${n.lista[gano]} was in draw 1. They got Parlante in draw 1.`]);
    expect(dondeEntro([n.red.batches[1]?.selected?.[1] as number], p)[0]).toContain("They came up in draw 2, and the prize went to someone else.");
  });

  it("no afirma nada que no esté comprobado", async () => {
    const n = noche();
    const rojo = await leer(n, { sala: 5n });
    expect(dondeEntro([0], rojo)).toEqual(["Ana Quispe está en la lista de este enlace, en el puesto 1."]);
    const cortada = await leer(n, {}, { transacciones: async () => new Map(), avisos: async () => null, estado: async () => null });
    expect(dondeEntro([n.red.results()[0]?.owners[0] as number], cortada)[0]).not.toMatch(/llevó/);
  });

  it("con un sorteo sin comprobar no dice que alguien no entró en ninguno, ni que un nombre agregado se cerró", async () => {
    const n = noche();
    // Al tercer sello lo inventó quien armó el enlace, y sumó un nombre.
    const inventado = { tandas: n.tandas.map((t, i) => (i === 2 ? { ...t, sello: { hash: "ab".repeat(32) } } : t)), lista: [...n.lista, "Persona de más"] };
    const p = await leer(n, inventado, { avisos: async () => vistos([]), estado: async () => null });
    expect([titulo(p), p.revision.sinRehacer]).toEqual([["partial", "sinMirarT"], [3]]);
    for (const quien of ["Sara Villca", "Persona de más"]) expect(dondeEntro([p.lista.indexOf(quien)], p)).toEqual([es("noSeSabe", { a: quien })]);
    // Lo que sí se comprobó se cuenta igual, y nada más que eso.
    expect(dondeEntro([n.lista.indexOf("Zoe Aguilar")], p)[0]).toMatch(/^Zoe Aguilar entró en el sorteo 2\./);
    expect([resumenDe(p), esLaQueSeCerro(p.revision)]).toEqual(["2 sorteos, 3 premios y 12 personas.", false]);
    expect(esLaQueSeCerro((await leer(n)).revision)).toBe(true);
  });

  it("si nadie confirma el final que trae el enlace, no cuenta los sorteos como si fueran todos", async () => {
    const n = noche();
    const p = await leer(n, { cierre: { hash: "ab".repeat(32) } }, { avisos: async () => vistos([]), estado: async () => null });
    expect([titulo(p), resumenDe(p)]).toEqual([["partial", "sinMirarT"], ""]);
  });

  it("si la lista se usó en demasiados eventos lo dice, y no le echa la culpa a la conexión", async () => {
    const p = { ...(await leer(noche(), {}, {}, null)), demasiados: true };
    expect([titulo(p), titularDe(p).detalle]).toEqual([["partial", "sinBuscarT"], [es("otrosMuchos")]]);
  });

  it("sin nadie de afuera que confirme los sellos no dice a qué hora se cerró la lista ni quién entró", async () => {
    // Un recibo con todo adentro que nunca se mandó a la red: las cuentas dan, y nada de eso pasó.
    const n = noche();
    const nadie = { transacciones: async () => new Map(), avisos: async () => vistos([]), estado: async () => null };
    const p = await leer(n, {}, nadie);
    expect([p.revision.color, esLaQueSeCerro(p.revision)]).toEqual(["amarillo", false]);
    expect(tarjetasDe(p).map((t) => [t.sellada, t.pasos])).toEqual([[null, []], [null, []], [null, []]]);
    // Tampoco cuenta sorteos, premios y personas como si hubieran pasado.
    expect(resumenDe(p)).toBe("");
    expect(dondeEntro([0], p)).toEqual([es("estaEnLaLista", { a: "Ana Quispe", p: 1 })]);
    // Con el tercer sello sin confirmar, los otros dos se cuentan.
    const sin3 = await leer(n, {}, { ...nadie, transacciones: async (_r, hs) => new Map([...n.historial].filter(([h]) => hs.includes(h) && h !== n.tandas[2]?.sello?.hash)) });
    expect(tarjetasDe(sin3).map((t) => t.sellada !== null && t.pasos.length > 0)).toEqual([true, true, false]);
  });

  it("con muchas personas pide escribir un poco más", async () => {
    expect(dondeEntro([0, 1, 2, 3, 4, 5], await leer(noche()))).toEqual(["Hay 6 nombres así. Escribí un poco más."]);
  });
});

describe("lo demás", () => {
  it("un verde lleva al lado lo que no prueba, y el evento dice lo que encontró", async () => {
    const p = await leer(noche());
    expect(limitesDe(p)).toHaveLength(p.revision.limites.length);
    expect(renglonesDelEvento(p, true, true)).toEqual([es("cierreHallado"), es("otraApertura")]);
    expect(renglonesDelEvento(await leer(noche(), { sala: 5n }), true, true)).toEqual([]);
  });

  it("escribe varias cosas en una frase", () => {
    expect([enFila([], es), enFila(["a"], es), enFila(["a", "b"], es), enFila(["a", "b", "c"], es), enFila(["a", "b", "c", "d"], es, 2)]).toEqual(["", "a", "a y b", "a, b y c", "a, b y 2 más"]);
    // Un nombre con llaves no se lee como un texto.
    expect(es("noEstaba", { a: "{b}", b: "Nora" })).toBe("{b} salió y no estaba. Pasó a Nora.");
    expect(CUENTA).toMatch(/^G/);
  });
});
