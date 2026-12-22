import { describe, expect, it } from "vitest";
import { CUENTA, Noche, OTRO_CONTRATO } from "../recibo-v3/ayuda-de-pruebas";
import type { Recibo } from "../recibo-v3/recibo";
import { LISTA, es, fuentesDe, hora, noche, nocheAbierta } from "./ayuda-de-pruebas";
import { comprobar, type Fuentes } from "./juntar";
import { dondeEntro, enFila, limitesDe, loQueFalta, renglonesDelEvento, resumenDe, tarjetasDe, titularDe, type ParaLeer } from "./leer";

/** Lo que lee la gente en cada caso. Los colores salen de la revisión de verdad. */

async function leer(n: Noche, cambios: Partial<Recibo> = {}, red: Partial<Fuentes> = {}, repetida: boolean | null = false): Promise<ParaLeer> {
  const c = await comprobar(n.recibo(cambios), fuentesDe(n, red).fuentes);
  return { revision: c.revision, lista: c.recibo.lista, repetida, decir: es, hora };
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

  it("dice con palabras distintas que la noche sigue, que no se sabe cómo terminó y que falló la conexión", async () => {
    expect(titulo(await leer(nocheAbierta()))).toEqual(["partial", "sigueT"]);
    const sinSaber = await leer(noche(), { cierre: null }, { avisos: async () => [], estado: async () => null });
    expect(titulo(sinSaber)).toEqual(["partial", "sinCierreT"]);
    expect(loQueFalta(sinSaber)).toEqual(["El enlace no trae el final de la noche."]);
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
    expect(loQueFalta(p)[0]).toBe("Todavía no salió el número público del sorteo 2.");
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
    const viejo = await leer(n, casos[7]?.[0]);
    expect(titularDe(viejo).detalle).toEqual(["Hubo 3 sorteos y este enlace trae 2. Pedile el último enlace a quien organizó."]);
    expect(tarjetasDe(viejo).map((t) => [t.rotulo, t.nota])).toEqual([["cViejo", es("pediElUltimo")], ["cViejo", es("pediElUltimo")]]);
    const cerrado = await leer(n, { cierre: null }, { avisos: async () => null });
    expect(titulo(cerrado)).toEqual(["bad", "finalT"]);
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
    expect(new Set(t?.premios.map((x) => x.quien))).toEqual(new Set(LISTA));
    expect(t?.premios.map((x) => x.nombre)).toEqual(LISTA.map((_, i) => String(i + 1)));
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

  it("no afirma nada que no esté comprobado", async () => {
    const n = noche();
    const rojo = await leer(n, { sala: 5n });
    expect(dondeEntro([0], rojo)).toEqual(["Ana Quispe está en la lista de este enlace, en el puesto 1."]);
    const cortada = await leer(n, {}, { transacciones: async () => new Map(), avisos: async () => null, estado: async () => null });
    expect(dondeEntro([n.red.results()[0]?.owners[0] as number], cortada)[0]).not.toMatch(/llevó/);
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
