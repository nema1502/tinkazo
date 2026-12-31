// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

/**
 * La noche en vivo, del lado de la sala (`sala.ts`): un solo enlace para todo el evento, la hora exacta de cada show, y nada
 * que frene al sorteo. Con el servicio de mentira y las reglas de verdad para reescribir.
 */
const h = vi.hoisted(() => ({ nombres: [] as string[], atraso: 40 as number | null, show: null as null | Record<string, unknown>, alDia: vi.fn(), ensayo: false, aMano: false, campana: false, cuenta: null as null | { address: string; mail?: string } }));
vi.mock("../ui/participants", () => ({ parseNames: () => [...h.nombres] }));
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => (h.aMano ? { address: "GAAA", aMano: true } : h.cuenta) }));
vi.mock("../ui/sorteo-de-campana", () => ({ sorteoDeCampana: () => h.campana }));
vi.mock("../ensayo-modo", async (orig) => ({ ...(await orig<typeof import("../ensayo-modo")>()), sinGrabar: () => h.ensayo }));
vi.mock("../reloj-de-la-ronda", async (orig) => ({ ...(await orig<typeof import("../reloj-de-la-ronda")>()), atrasoDeLaMedida: () => h.atraso }));
vi.mock("../games/en-hora", async (orig) => ({ ...(await orig<typeof import("../games/en-hora")>()), estadoDelShow: () => h.show, ponerseAlDiaAlVolver: () => h.alDia() }));

import { app } from "../state";
import { escribir, NADA } from "../vestidor/codigo";
import { poner } from "../vestidor/registro";
import { roundTime } from "../protocol/quicknet";
import { servicioDeMentira } from "./ayuda-de-pruebas";
import { alSalirDeLaCuenta } from "../ui/noche-guardada";
import { huellaDeLaLista, leerHoja, listaDe, marcaDeQuitado, pizarraDe, type Donde, type Pizarra } from "./pizarra";
import { hayNocheGuardada } from "./carga";
import { avisarQueEmpieza, avisarQueMostro, avisarQueSeVe, hayPublico } from "./puente";
import { abrirLaMia, CAMBIO_EL_AVISO, CAMBIO_EL_ENLACE, cuentaLoDeAhora, enlaceDeLaNoche, escribiendoAhora, esLaDeOtraCuenta, hayQueMandarlo, hoyYaNo, invitarALaNoche, olvidarLaNoche, hojaDelEnlace, pedirElEnlace, retomarLaNoche, seBorro, sePuedeSeguir, terminarLaNoche, vanAtrasados, yaSeMando } from "./sala";

const R = 1_000_000;
const NOMBRES = ["Ana", "Beto", "Nora", "Dani"];
const A_LA_PAR = { arranco: true, tardeAlArrancar: 0, reanclado: false, atraso: 0, seEscondio: false, oculto: false, retenido: false, retenidoS: 0, coronado: false };
let s: ReturnType<typeof servicioDeMentira>;

const dondeEs = (corto: string): Donde => {
  const u = new URL(corto);
  return { id: u.pathname.split("/")[2] ?? "", clave: u.hash.slice(1) };
};
/** Lo que lee un celular con ese enlace, siguiendo las mudanzas. */
async function leida(corto = enlaceDeLaNoche() ?? ""): Promise<Pizarra> {
  let d = dondeEs(corto);
  for (let i = 0; i < 10; i++) {
    const l = await leerHoja(d, s);
    const p = l && typeof l !== "string" ? pizarraDe(l.contenido) : null;
    if (!p) throw new Error("la pizarra no se entiende");
    if (!p.n) return p;
    d = { id: p.n.i, clave: p.n.k };
  }
  throw new Error("muchas mudanzas");
}
/** El cifrado no corre con el reloj de mentira: se espera de verdad a que termine lo que se está escribiendo. */
const asentar = async (): Promise<void> => {
  do await new Promise((r) => setImmediate(r));
  while (escribiendoAhora());
};
/** Pasa el tiempo de a medio segundo y deja terminar lo que se escribe. */
const pasar = async (ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 500) {
    await vi.advanceTimersByTimeAsync(Math.min(500, ms - t));
    await asentar();
  }
};
const sellar = (nombres: string[], premios = 1, extra: Partial<NonNullable<typeof app.frozen>> = {}): NonNullable<typeof app.frozen> => {
  app.frozen = { names: nombres, listHash: huellaDeLaLista(nombres), ts: 1, at: "", prize: "Un termo", round: R, numWinners: premios, raffleId: 7n, ...extra };
  app.drawn = null;
  return app.frozen;
};
const salieron = (ganadores: number[], revelados?: number): void => {
  app.drawn = { beacon: { round: R, randomness: "aa".repeat(32), signature: "AB".repeat(48) }, winners: ganadores, ...(revelados ? { revelados } : {}) };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(roundTime(R) * 1000 - 60_000);
  document.body.innerHTML = `<input id="nw" value="1"><input id="prize" value="Un termo">`;
  localStorage.clear();
  olvidarLaNoche();
  s = servicioDeMentira();
  h.nombres = [...NOMBRES];
  h.atraso = 40;
  h.show = null;
  h.ensayo = false;
  h.aMano = false;
  h.campana = false;
  h.cuenta = null;
  h.alDia.mockReset();
  app.frozen = null;
  app.drawn = null;
  app.game = "race";
});
afterEach(() => {
  olvidarLaNoche();
  vi.useRealTimers();
});

describe("un enlace para toda la noche", () => {
  it("nace con la lista, antes de sortear, y es uno solo aunque se pida dos veces", async () => {
    expect(hayPublico()).toBe(false);
    const [a, b] = await Promise.all([pedirElEnlace(s), pedirElEnlace(s)]);
    expect(a).toBe(b);
    expect(s.pedidos.POST).toBe(2);
    expect(hayPublico()).toBe(true);
    const p = await leida();
    expect(p).toMatchObject({ x: "e", q: 4, z: "Un termo" });
    const lista = await leerHoja({ id: p.l?.i ?? "", clave: p.l?.k ?? "" }, s);
    expect(lista && typeof lista !== "string" && listaDe(lista.contenido, p.l?.h ?? "")?.n).toEqual(NOMBRES);
  });

  it("lleva el personaje que quien organiza eligió, si su nombre está en la lista, y otro distinto cuenta como lista nueva (#849)", async () => {
    const [RULOS, PIEL] = [escribir({ ...NADA, peinado: 8 }), escribir({ ...NADA, piel: 6 })], nora = { address: "GNORA", name: "Nora" };
    const hoja = async (): Promise<{ c: string | undefined; m: unknown }> => {
      const { l } = await leida(), leyo = await leerHoja({ id: l?.i ?? "", clave: l?.k ?? "" }, s);
      return { c: l?.c, m: leyo && typeof leyo !== "string" ? listaDe(leyo.contenido, l?.h ?? "")?.m : "no se leyó" };
    };
    try {
      poner(nora, RULOS);
      await pedirElEnlace(s);
      const una = await hoja();
      expect(una).toEqual({ c: expect.stringMatching(/^[0-9a-f]{16}$/) as string, m: [[2, RULOS]] });
      poner(nora, PIEL);
      await pasar(20_000);
      const otra = await hoja();
      expect(otra.m).toEqual([[2, PIEL]]);
      expect(otra.c).not.toBe(una.c);
      // Sellada y recargada: hasta que vuelve la cuenta no se sabe quién es, y a los celulares nadie les cambia de cara.
      sellar(h.nombres);
      await pasar(3_000);
      const escritas = s.pedidos.PUT;
      poner(null);
      await pasar(5_000);
      expect(await hoja()).toEqual(otra);
      expect(s.pedidos.PUT).toBe(escritas);
      // En la lista que sigue no está, y no va ninguno.
      app.frozen = null;
      h.nombres = ["Ana", "Beto", "Dani"];
      await pasar(20_000);
      expect(await hoja()).toEqual({ c: undefined, m: undefined });
    } finally {
      poner(null);
    }
  });

  it("en la espera, sin novedades, no escribe nada: ni gasta el cupo ni puede salir que van atrasados", async () => {
    await pedirElEnlace(s);
    sellar(NOMBRES);
    await pasar(3_000);
    const antes = s.pedidos.PUT ?? 0;
    s.sinInternet(true);
    await pasar(5 * 60_000);
    expect([(s.pedidos.PUT ?? 0) - antes, vanAtrasados()]).toEqual([0, false]);
  });

  describe("lo último que mostró, para quien no estaba mirando (#593)", () => {
    /** Sella, sortea y muestra uno entero. */
    const mostrar = async (nombres: string[], id: bigint, gana = 1): Promise<void> => {
      const f = sellar(nombres, 1, { raffleId: id });
      await pasar(3_000);
      salieron([gana]);
      avisarQueEmpieza(f, 1, performance.now() + 6_500);
      await pasar(1_000);
      avisarQueMostro(f, 1);
      await pasar(1_000);
    };
    const quedan = ["Ana", "Nora", "Dani"];

    it("con la sala ya en otro dice cuál fue y quién ganó, y a nadie más de esa lista: el que escanea después no lee a los demás", async () => {
      await pedirElEnlace(s);
      await mostrar(NOMBRES, 7n);
      // Mientras está a la vista lo dice la pizarra misma.
      expect(await leida()).toMatchObject({ x: "m", m: 1 });
      expect((await leida()).t).toBeUndefined();
      const d = (await leida()).d;
      app.frozen = app.drawn = null;
      h.nombres = [...quedan];
      await pasar(20_000);
      const p = await leida();
      expect(p).toMatchObject({ x: "e", q: 3 });
      expect(p.t).toEqual({ ...d, m: 1, w: 1, q: NOMBRES.length, z: "Un termo", g: [[0, "Beto"]] });
      // Y la hoja de la lista es una sola: la de antes se escribió encima.
      expect(s.quedan()).toHaveLength(2);
    });

    it("dice quiénes se llaman igual que quien ganó, y nada de los demás", async () => {
      await pedirElEnlace(s);
      await mostrar(["Ana Quispe", "Ana Quispe (2)", "Beto Rojas", "Nora Paz"], 7n);
      app.frozen = app.drawn = null;
      await pasar(20_000);
      expect((await leida()).t).toMatchObject({ g: [[0, "Ana Quispe (2)"]], n: ["Ana Quispe"] });
    });

    it("lo sigue diciendo mientras corre y se muestra el que viene, y ahí pasa a decir ese", async () => {
      await pedirElEnlace(s);
      await mostrar(NOMBRES, 7n);
      const f = sellar(quedan, 1, { raffleId: 8n });
      await pasar(3_000);
      expect(await leida()).toMatchObject({ x: "s", d: { i: "8" }, t: { i: "7" } });
      salieron([0]);
      avisarQueEmpieza(f, 1, performance.now() + 6_500);
      await pasar(1_000);
      expect(await leida()).toMatchObject({ x: "j", t: { i: "7" } });
      avisarQueMostro(f, 1);
      await pasar(1_000);
      expect(await leida()).toMatchObject({ x: "m", d: { i: "8" }, t: { i: "7", g: [[0, "Beto"]] } });
      sellar(["Ana", "Nora"], 1, { raffleId: 9n });
      await pasar(3_000);
      expect(await leida()).toMatchObject({ x: "s", d: { i: "9" }, t: { i: "8", g: [[0, "Ana"]] } });
    });

    it("con varios premios dice solo los que mostró, y si quien organiza recarga la página no se pierde", async () => {
      await pedirElEnlace(s);
      const f = sellar(NOMBRES, 3, { prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza" });
      await pasar(1_500);
      salieron([0, 1, 2], 1);
      avisarQueMostro(f, 1);
      avisarQueMostro(f, 2);
      await pasar(1_000);
      olvidarLaNoche({ soloMemoria: true });
      app.frozen = app.drawn = null;
      expect(retomarLaNoche(s)).toBe(true);
      await pasar(5_000);
      const p = await leida();
      // El primero se muestra al final: quién se lo lleva no lo dice nadie todavía.
      expect(p).toMatchObject({ x: "c", t: { i: "7", m: 2, w: 3, g: [[1, NOMBRES[1]], [2, NOMBRES[2]]] } });
      expect(JSON.stringify(p.t)).not.toContain(NOMBRES[0]);
    });

    it("muchos sorteos en una noche no gastan hojas nuevas, y al terminar no queda ninguna", async () => {
      await pedirElEnlace(s);
      const altas = s.pedidos.POST;
      for (let i = 0; i < 6; i++) await mostrar([...NOMBRES, `Persona ${i}`], BigInt(20 + i));
      expect([s.pedidos.POST, s.quedan().length]).toEqual([altas, 2]);
      await terminarLaNoche();
      expect(s.quedan()).toEqual([]);
    });

    it("de un orden de turnos no dice nada: ahí nadie gana", async () => {
      await pedirElEnlace(s);
      const f = sellar(NOMBRES, NOMBRES.length, { prize: "Turnos" });
      await pasar(3_000);
      salieron([1, 0, 2, 3]);
      avisarQueMostro(f, 1);
      await pasar(1_000);
      app.frozen = app.drawn = null;
      await pasar(20_000);
      expect((await leida()).t).toBeUndefined();
    });

    it("a quien ganó y no estaba no lo nombra, ni marcado ni reemplazado: su premio es de otra persona (#744)", async () => {
      const { marcarQuienNoEsta, seVaAReemplazar } = await import("../ui/quien-no-esta");
      try {
        await pedirElEnlace(s);
        const f = sellar(NOMBRES, 2, { prize: "1.er premio: Bici, 2.º premio: Termo" });
        await pasar(1_500);
        salieron([0, 1]);
        avisarQueMostro(f, 1);
        avisarQueMostro(f, 2);
        marcarQuienNoEsta(1);
        await pasar(2_000);
        seVaAReemplazar(["Beto"]);
        app.frozen = app.drawn = null;
        h.nombres = ["Nora", "Dani"];
        await pasar(20_000);
        expect(await leida()).toMatchObject({ x: "e", r: ["Beto"], t: { i: "7", g: [[0, "Ana"]] } });
        // Con un solo premio se reemplaza en el mismo toque, sin marcarlo antes: no queda nadie a quien nombrar.
        seVaAReemplazar([]);
        await mostrar(["Nora", "Dani"], 8n, 0);
        seVaAReemplazar(["Nora"]);
        app.frozen = app.drawn = null;
        h.nombres = ["Dani", "Eva"];
        await pasar(20_000);
        // Va igual, sin nadie: con eso el celular de quien no estaba deja de decirle que ganó.
        expect((await leida()).t).toMatchObject({ i: "8", g: [] });
      } finally {
        seVaAReemplazar([]);
      }
    });

    it("lo que ya se le pagó a quien no estaba sigue siendo suyo, y solo el otro premio deja de contarse, marcado y ya reemplazado (#744)", async () => {
      const { marcarQuienNoEsta, mirarLosPagos, seVaAReemplazar } = await import("../ui/quien-no-esta"), dobles = ["Ana", "Beto", "Beto", "Nora", "Dani"];
      try {
        // Beto ganó el 1, que ya se le pagó, y el 3.
        mirarLosPagos((k) => k === 0);
        h.nombres = dobles;
        await pedirElEnlace(s);
        const f = sellar(dobles, 3, { prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" }), salio = [[0, "Beto"], [1, "Ana"]];
        await pasar(1_500);
        salieron([1, 0, 2]);
        for (const n of [1, 2, 3]) avisarQueMostro(f, n);
        await pasar(1_500);
        marcarQuienNoEsta(2);
        await pasar(1_500);
        const { frozen, drawn } = app;
        app.frozen = app.drawn = null;
        h.nombres = ["Nora", "Dani"];
        await pasar(20_000);
        expect((await leida()).t).toMatchObject({ i: "7", g: salio });
        seVaAReemplazar(["Beto"], { frozen, drawn, lugares: [2] });
        await pasar(20_000);
        expect((await leida()).t).toMatchObject({ i: "7", g: salio });
        // Sin los lugares, como lo guardado antes de anotarlos, va por el nombre.
        seVaAReemplazar(["Beto"], { frozen, drawn });
        await pasar(20_000);
        expect((await leida()).t).toMatchObject({ i: "7", g: [[1, "Ana"]] });
      } finally {
        mirarLosPagos(() => false);
        seVaAReemplazar([]);
      }
    });

    it("lo que sortea otra cuenta en la misma compu no se cuenta en la noche de la primera", async () => {
      h.cuenta = { address: "GAAA" };
      await pedirElEnlace(s);
      await mostrar(NOMBRES, 7n);
      h.cuenta = { address: "GBBB" };
      await mostrar(quedan, 8n, 0);
      h.cuenta = { address: "GAAA" };
      app.frozen = app.drawn = null;
      await pasar(20_000);
      expect((await leida()).t?.i).toBe("7");
    });
  });

  it("en cuanto en la sala se empieza a ver quién gana lo dice, antes de su cartel: los celulares no se quedan quietos esperando", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    await pasar(3_000);
    expect((await leida()).j?.c).toBe(0);
    avisarQueSeVe({}, 1);
    avisarQueSeVe(f, 2);
    await pasar(500);
    expect((await leida()).j?.c).toBe(0);
    avisarQueSeVe(f, 1);
    await pasar(50);
    expect(await leida()).toMatchObject({ x: "j", m: 0, j: { n: 1, c: 1 } });
    // En el que sigue empieza de cero.
    avisarQueMostro(f, 1);
    avisarQueEmpieza(f, 2, performance.now() + 1_000);
    await pasar(500);
    expect((await leida()).j).toMatchObject({ n: 2 });
    expect((await leida()).j?.c).toBe(0);
  });

  it("antes de sellar dice los mismos premios que después se sellan, y no el primero para todos", async () => {
    document.body.innerHTML = `<input id="nw" value="3"><input id="prize" value="Bicicleta"><div id="prize-lugares"><input data-lugar="2" value="Termo"><input data-lugar="3" value="Polera"></div>`;
    await pedirElEnlace(s);
    expect(await leida()).toMatchObject({ x: "e", w: 3, z: "1.er premio: Bicicleta, 2.º premio: Termo, 3.er premio: Polera" });
  });

  it("es el mismo del primer sorteo al último", async () => {
    const corto = await pedirElEnlace(s);
    for (const ronda of [0, 1, 2]) {
      const f = sellar(NOMBRES.slice(ronda), 1, { raffleId: BigInt(7 + ronda), round: R + ronda });
      await pasar(2_000);
      expect(await leida()).toMatchObject({ x: "s", d: { i: String(7 + ronda), r: R + ronda }, q: 4 - ronda });
      salieron([0]);
      avisarQueMostro(f, 1);
      await pasar(1_000);
      expect(await leida()).toMatchObject({ x: "m", m: 1 });
      h.nombres = NOMBRES.slice(ronda + 1);
      app.frozen = null;
      app.drawn = null;
      await pasar(1_500);
      expect(await leida()).toMatchObject({ x: "e", q: 3 - ronda });
    }
    expect(enlaceDeLaNoche()).toBe(corto);
  });

  it("no escribe cada letra: mientras se arma la lista espera a que quede quieta", async () => {
    await pedirElEnlace(s);
    const antes = s.pedidos.PUT ?? 0;
    for (let i = 0; i < 40; i++) {
      h.nombres = [...NOMBRES, `Persona ${i}`];
      await pasar(500);
    }
    expect((s.pedidos.PUT ?? 0) - antes).toBeLessThanOrEqual(2);
    await pasar(20_000);
    expect((await leida()).q).toBe(5);
    const quieta = s.pedidos.PUT ?? 0;
    await pasar(60_000);
    expect(s.pedidos.PUT).toBe(quieta);
  });

  it("no se ofrece en un Amigo secreto ni en el ensayo, y uno sellado no se cuenta", async () => {
    await pedirElEnlace(s);
    sellar(NOMBRES, NOMBRES.length, { prize: "Amigo secreto de la oficina" });
    expect(sePuedeSeguir()).toBe(false);
    await pasar(20_000);
    const p = await leida();
    expect(p).toMatchObject({ x: "e", q: 0 });
    expect(p.d ?? p.l ?? p.z).toBeUndefined();
    // Tampoco muestra el enlace que ya había: no llevaría a ningún sorteo.
    expect(await pedirElEnlace(s)).toBeNull();
    h.ensayo = true;
    expect(sePuedeSeguir()).toBe(false);
  });

  it("sin el servicio no hay enlace, y el sorteo ni se entera", async () => {
    s.sinInternet(true);
    expect(await pedirElEnlace(s)).toBeNull();
    expect(hayPublico()).toBe(false);
    const f = sellar(NOMBRES);
    expect(() => {
      avisarQueEmpieza(f, 1, performance.now());
      avisarQueMostro(f, 1);
    }).not.toThrow();
  });
});

describe("cada premio a la vez", () => {
  it("con la espera en grande abierta dice que sale solo, y con la billetera propia no: lo lanza un toque", async () => {
    await pedirElEnlace(s);
    sellar(NOMBRES);
    await pasar(1_500);
    expect((await leida()).u).toBeUndefined();
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"></div>`);
    await pasar(1_500);
    expect((await leida()).u).toBe(1);
    h.aMano = true;
    await pasar(1_500);
    expect((await leida()).u).toBeUndefined();
  });

  it("con menos movimiento la sala no hace show, y no les dice a los celulares que lancen uno", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    try {
      await pedirElEnlace(s);
      sellar(NOMBRES);
      document.body.insertAdjacentHTML("beforeend", `<div class="espera"></div>`);
      await pasar(1_500);
      expect(await leida()).toMatchObject({ x: "s" });
      expect((await leida()).u).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("con la cara nueva la sala juega igual con las animaciones apagadas, y los celulares también lanzan el suyo", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubEnv("VITE_MUNDO", "1");
    try {
      await pedirElEnlace(s);
      sellar(NOMBRES);
      document.body.insertAdjacentHTML("beforeend", `<div class="espera"></div>`);
      await pasar(1_500);
      expect((await leida()).u).toBe(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("si el enlace nace con el resultado a la vista, dice lo que la sala ya mostró y no se queda en la cuenta", async () => {
    const f = sellar(NOMBRES, 3);
    salieron([0, 1, 2], 1);
    avisarQueEmpieza(f, 1, performance.now());
    await pasar(20_000);
    avisarQueMostro(f, 1);
    await pedirElEnlace(s);
    await asentar();
    expect(await leida()).toMatchObject({ x: "m", m: 1, o: 1, w: 3 });
    // Nació bien de una: nada que corregir después.
    expect(s.pedidos.PUT).toBe(0);
  });

  it("si nace con un show en marcha, dice a qué hora empezó", async () => {
    const f = sellar(NOMBRES, 3);
    salieron([0, 1, 2], 1);
    avisarQueMostro(f, 1);
    const empezo = Date.now() - 5_000;
    avisarQueEmpieza(f, 2, performance.now() - 5_000);
    await pedirElEnlace(s);
    await asentar();
    expect(await leida()).toMatchObject({ x: "j", m: 1, j: { n: 2, t: empezo + 40 } });
    // Lo que pasó con otro sello no se cuenta con este.
    await terminarLaNoche();
    sellar(NOMBRES, 1, { raffleId: 8n });
    await pedirElEnlace(s);
    expect((await leida()).x).toBe("s");
  });

  it("el primero que sale solo y más tarde de lo previsto no dice que va a horario: algún celular ya va delante", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"></div>`);
    await pasar(65_000);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 4_000);
    h.show = { ...A_LA_PAR };
    await pasar(12_000);
    expect(await leida()).toMatchObject({ x: "j", j: { n: 1 } });
    expect((await leida()).j?.p).toBeUndefined();
  });

  it("escribe la hora exacta en el toque, del primer premio al último, y cuántos ya mostró", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 3);
    await pasar(1_500);
    expect(await leida()).toMatchObject({ x: "s", o: 1, w: 3 });
    for (const n of [1, 2, 3]) {
      salieron([0, 1, 2], Math.max(1, n - 1));
      const empieza = Date.now() + 6_500;
      avisarQueEmpieza(f, n, performance.now() + 6_500);
      await pasar(50);
      expect(await leida()).toMatchObject({ x: "j", m: n - 1, j: { n, t: empieza + 40 }, b: "ab".repeat(48) });
      await pasar(20_000);
      avisarQueMostro(f, n);
      await pasar(50);
      expect(await leida()).toMatchObject({ x: "m", m: n });
    }
  });

  it("el juego de cada premio viaja en la misma escritura que su hora (#773)", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 3);
    await pasar(1_500);
    for (const [n, juego] of [[1, "race"], [2, "sapo"], [3, "toborochi"]] as const) {
      salieron([0, 1, 2], Math.max(1, n - 1));
      const antes = s.pedidos.PUT ?? 0;
      // Lo que hace el toque de Siguiente: pone el juego y avisa, en el mismo paso.
      app.game = juego;
      avisarQueEmpieza(f, n, performance.now() + 6_500);
      await pasar(50);
      expect(await leida()).toMatchObject({ x: "j", g: juego, j: { n } });
      expect((s.pedidos.PUT ?? 0) - antes).toBe(1);
      await pasar(20_000);
      avisarQueMostro(f, n);
      await pasar(50);
      expect(await leida()).toMatchObject({ x: "m", m: n, g: juego });
    }
  });

  it("los que faltan juntos: se dice en el mismo toque, a horario se dice aparte, y terminan todos mostrados", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 4);
    salieron([0, 1, 2, 3], 1);
    avisarQueMostro(f, 1);
    avisarQueEmpieza(f, 2, performance.now() + 6_500, true);
    await pasar(50);
    expect(await leida()).toMatchObject({ x: "j", o: 1, m: 1, j: { n: 2, f: 1 } });
    h.show = { ...A_LA_PAR };
    await pasar(12_000);
    const j = (await leida()).j;
    // Y hasta cuándo vale, como con un premio solo.
    expect(j?.f).toBeGreaterThan(Date.now());
    // Un celular con el sitio de antes no conoce `f`: sin `p` retiene su final hasta que la sala los muestre.
    expect(j?.p).toBeUndefined();
    avisarQueMostro(f, 4);
    await pasar(50);
    // Quien llega después sabe que el primero salió solo y los otros tres, juntos.
    expect(await leida()).toMatchObject({ x: "m", m: 4, y: 1 });
  });

  it("el enlace que nace cuando ya salieron los que faltaban juntos también lo dice", async () => {
    const f = sellar(NOMBRES, 4);
    salieron([0, 1, 2, 3], 4);
    (app.drawn as NonNullable<typeof app.drawn>).juntosDesde = 1;
    avisarQueMostro(f, 4);
    await pedirElEnlace(s);
    await pasar(1_000);
    expect(await leida()).toMatchObject({ x: "m", m: 4, y: 1 });
  });

  it("todos en un juego: los celulares los juegan juntos desde el primero, y a horario también se dice aparte", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 3, { enUnJuego: true });
    await pasar(1_500);
    expect((await leida()).o).toBeUndefined();
    salieron([0, 1, 2]);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR };
    await pasar(5_000);
    const { j } = await leida();
    expect(j?.n).toBe(1);
    expect(j?.f).toBeGreaterThan(Date.now());
    expect(j?.p).toBeUndefined();
    avisarQueMostro(f, 1);
    await pasar(50);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
    // Ya va por otra lista: de aquel dice que mostró los tres premios, no uno.
    app.frozen = app.drawn = null;
    h.nombres = ["Uno", "Dos", "Tres"];
    await pasar(20_000);
    expect((await leida()).t).toMatchObject({ m: 3, w: 3, g: [[0, NOMBRES[0]], [1, NOMBRES[1]], [2, NOMBRES[2]]] });
  });

  it("si va a horario lo dice, y desde ahí la sala no se puede atrasar", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    avisarQueEmpieza(f, 2, performance.now() + 6_500);
    await pasar(7_000);
    h.show = { ...A_LA_PAR };
    expect((await leida()).j?.p).toBeUndefined();
    await pasar(4_000);
    expect((await leida()).j?.p).toBeGreaterThan(Date.now());
    expect(h.alDia).toHaveBeenCalledTimes(1);
  });

  it("con un juego que sabe su final lo dice recién unos segundos antes, y no a mitad del juego", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR, falta: 20 };
    await pasar(10_000);
    expect((await leida()).j?.p).toBeUndefined();
    h.show = { ...A_LA_PAR, falta: 6.5 };
    await pasar(1_000);
    // Y dice hasta cuándo vale: tres segundos después de su final. Si la compu se apaga, vence solo.
    const vale = ((await leida()).j?.p ?? 0) - Date.now();
    expect(vale).toBeGreaterThan(8_000);
    expect(vale).toBeLessThanOrEqual(9_540);
  });

  it.each([
    ["se esconde la pestaña", { oculto: true }],
    ["se cuelga y queda atrás", { atraso: 1.5 }],
  ])("si después de decirlo %s, se desdice, y en ese show no lo vuelve a decir", async (_n, como) => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR };
    await pasar(5_000);
    expect((await leida()).j?.p).toBeGreaterThan(Date.now());
    h.show = { ...A_LA_PAR, ...como };
    await pasar(1_500);
    expect(await leida()).toMatchObject({ x: "j", j: { n: 1 } });
    // Pide que la esperen, mientras dure.
    expect((await leida()).j?.p).toBe(1);
    h.show = { ...A_LA_PAR };
    await pasar(5_000);
    expect((await leida()).j?.p).toBeUndefined();
    // En el que sigue empieza de cero.
    avisarQueMostro(f, 1);
    avisarQueEmpieza(f, 2, performance.now() + 1_000);
    await pasar(5_000);
    expect((await leida()).j).toMatchObject({ n: 2, p: expect.any(Number) });
  });

  it("apenas se esconde la pestaña pide que la esperen, sin aguardar a la próxima mirada: puede ser justo antes de quién gana", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR };
    await pasar(5_000);
    expect((await leida()).j?.p).toBeGreaterThan(1);
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    onTestFinished(() => visible.mockRestore());
    document.dispatchEvent(new Event("visibilitychange"));
    await pasar(50);
    expect((await leida()).j?.p).toBe(1);
  });

  it("con el reloj sin medir, la hora del show va marcada: los celulares no la toman por buena", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    await pasar(500);
    expect((await leida()).j?.d).toBeUndefined();
    avisarQueMostro(f, 1);
    h.atraso = null;
    avisarQueEmpieza(f, 2, performance.now() + 1_000);
    await pasar(500);
    expect((await leida()).j).toMatchObject({ n: 2, d: 1 });
  });

  it.each([
    ["se escondió la pestaña y ya volvió", { seEscondio: true }, undefined],
    ["está escondida", { oculto: true }, 1],
    ["arrancó tarde y ya corre", { reanclado: true }, undefined],
    ["va atrasada", { atraso: 2 }, 1],
    ["va en el mundo sin WebGL, que corona a su propio tiempo", { aSuTiempo: true }, 1],
    ["todavía no arrancó", { arranco: false }, 1],
  ])("si %s, no dice que va a horario, y pide que la esperen solo si su juego no corre como lo anunció", async (_n, como, dice) => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR, ...como };
    await pasar(15_000);
    expect((await leida()).j?.p).toBe(dice);
    avisarQueMostro(f, 1);
    await pasar(500);
    expect((await leida()).x).toBe("m");
  });

  it.each([
    ["sin el reloj medido", null],
    ["con el reloj medido por un wifi muy lento", 900],
    ["con un wifi que va y viene, que le puede errar por más de lo que ellos van detrás", 300],
  ])("%s tampoco lo dice", async (_n, atraso) => {
    h.atraso = atraso;
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    h.show = { ...A_LA_PAR };
    await pasar(15_000);
    expect((await leida()).j?.p).toBeUndefined();
  });

  it("con un wifi lento su reloj medido va atrasado, y la hora que escribe lo compensa: ningún celular arranca antes", async () => {
    h.atraso = 700;
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    const empieza = Date.now() + 6_500;
    avisarQueEmpieza(f, 2, performance.now() + 6_500);
    await pasar(50);
    expect((await leida()).j?.t).toBe(empieza + 700);
  });

  it.each([
    ["arranca desde cero, tarde", { reanclado: true }],
    ["se esconde y al volver sigue donde estaba", { seEscondio: true }],
  ])("si el juego de la sala %s, la hora escrita pasa a ser la de verdad", async (_n, como) => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    const t = Date.now() + 1_000;
    // El estado del show de antes todavía está un instante: su hora no es la de este.
    h.show = { ...A_LA_PAR, ...como, inicio: performance.now() - 60_000 };
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    await pasar(1_500);
    expect((await leida()).j?.t).toBe(t + 40);
    const deVerdad = Date.now() + 3_500;
    const inicio = performance.now() + 3_500;
    // Escondida no se sabe cuándo vuelve: todavía no se toca.
    h.show = { ...A_LA_PAR, ...como, inicio, oculto: true };
    await pasar(1_500);
    expect((await leida()).j?.t).toBe(t + 40);
    h.show = { ...A_LA_PAR, ...como, inicio };
    await pasar(1_500);
    expect((await leida()).j).toMatchObject({ n: 1, t: deVerdad + 40 });
    // Una vez: la hora ya es esa, y no se sigue escribiendo.
    const escritas = s.pedidos.PUT;
    await pasar(3_000);
    expect(s.pedidos.PUT).toBe(escritas);
  });

  it("sin el reloj medido, lo que se corre es lo que se pausó, aunque el reloj se mida en el medio", async () => {
    const { olvidarElReloj, partirDelDesfase } = await import("../reloj-de-la-ronda");
    onTestFinished(olvidarElReloj);
    h.atraso = null;
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    salieron([0, 1], 1);
    const inicio = performance.now() + 1_000;
    avisarQueEmpieza(f, 1, inicio);
    await pasar(1_500);
    const t = (await leida()).j?.t ?? 0;
    partirDelDesfase(240);
    h.atraso = 40;
    h.show = { ...A_LA_PAR, seEscondio: true, inicio: inicio + 9_000 };
    await pasar(1_500);
    expect((await leida()).j).toMatchObject({ n: 1, d: 1, t: t + 9_000 });
  });

  it("si el sorteo se corta sin resultado y se vuelve a lanzar, nadie ve quién ganó antes que la sala", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    await pasar(1_500);
    // El corte: el sorteo avisa que terminó, sin que haya salido nadie.
    avisarQueMostro(f, 1);
    await pasar(1_500);
    // Otra vez con el mismo sello: hay resultado y el juego está por empezar.
    salieron([2]);
    await pasar(1_500);
    expect((await leida()).x).toBe("s");
    avisarQueEmpieza(f, 1, performance.now() + 4_000);
    await pasar(500);
    expect(await leida()).toMatchObject({ x: "j", m: 0, j: { n: 1 } });
    avisarQueMostro(f, 1);
    await pasar(500);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
  });

  it("quién ganó no sale antes de que la sala lo muestre: hasta ahí la pizarra no dice que terminó", async () => {
    await pedirElEnlace(s);
    sellar(NOMBRES);
    salieron([2]);
    await pasar(5_000);
    const p = await leida();
    expect(p.x).toBe("s");
    expect(p.m).toBeUndefined();
  });
});

describe("lo que falla en un evento", () => {
  it("sabe si el enlace ya cuenta lo que la sala muestra: recién con quién ganó escrito, y sin atraso", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES, 2);
    await pasar(1_500);
    expect(cuentaLoDeAhora()).toBe(false);
    salieron([0, 1], 1);
    avisarQueEmpieza(f, 1, performance.now() + 1_000);
    await pasar(3_000);
    expect(cuentaLoDeAhora()).toBe(false);
    avisarQueMostro(f, 1);
    expect(cuentaLoDeAhora()).toBe(false);
    await pasar(500);
    expect(cuentaLoDeAhora()).toBe(true);
    // Sin internet sale el segundo, y lo escrito todavía dice uno solo.
    s.sinInternet(true);
    avisarQueMostro(f, 2);
    await pasar(1_500);
    expect(cuentaLoDeAhora()).toBe(false);
    s.sinInternet(false);
    await pasar(12_000);
    expect(cuentaLoDeAhora()).toBe(true);
  });

  it("una lista que cambia una hora sin parar no gasta el cupo de la conexión, y el sorteo sale igual", async () => {
    s.cupo(300);
    await pedirElEnlace(s);
    for (let i = 0; i < 360; i++) {
      h.nombres = [...NOMBRES, `Persona ${i}`];
      await vi.advanceTimersByTimeAsync(10_000);
      await asentar();
    }
    expect(s.pedidos.PUT).toBeGreaterThan(60);
    expect(s.pedidos.PUT).toBeLessThan(200);
    const f = sellar(h.nombres, 1);
    await pasar(2_000);
    expect((await leida()).x).toBe("s");
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(1_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
    expect(vanAtrasados()).toBe(false);
  });

  it("con el cupo de la conexión lleno lo dice, no insiste a cada rato, y al liberarse se pone al día", async () => {
    await pedirElEnlace(s);
    s.cupo(0);
    const f = sellar(NOMBRES);
    await pasar(2_000);
    expect(vanAtrasados()).toBe(true);
    const antes = s.pedidos.PUT ?? 0;
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(30_000);
    expect(s.pedidos.PUT).toBe(antes);
    s.cupo(300);
    await pasar(61_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
    expect(vanAtrasados()).toBe(false);
  });

  it("con el tope del día del servicio no insiste cada minuto, y dice que por hoy no se ponen al día", async () => {
    await pedirElEnlace(s);
    s.topeDelDia(true);
    const f = sellar(NOMBRES);
    await pasar(2_000);
    expect(vanAtrasados()).toBe(true);
    expect(hoyYaNo()).toBe(true);
    const antes = s.pedidos.PUT ?? 0;
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(10 * 60_000);
    expect(s.pedidos.PUT).toBe(antes);
    s.topeDelDia(false);
    await pasar(21 * 60_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
    expect(hoyYaNo()).toBe(false);
    expect(vanAtrasados()).toBe(false);
  });

  it("con la página cerrada más de lo que el servicio deja cambiar, el enlace pasa a ser uno que lleva a la noche", async () => {
    const corto = (await pedirElEnlace(s)) ?? "";
    olvidarLaNoche({ soloMemoria: true });
    vi.setSystemTime(Date.now() + 7 * 3_600_000);
    const cambio = vi.fn();
    document.addEventListener(CAMBIO_EL_ENLACE, cambio);
    try {
      expect(retomarLaNoche(s)).toBe(true);
      await pasar(3_000);
      sellar(NOMBRES);
      await pasar(3_000);
      const ahora = enlaceDeLaNoche() ?? "";
      expect(ahora).not.toBe(corto);
      expect(await leida(ahora)).toMatchObject({ x: "s" });
      expect(cambio).toHaveBeenCalledTimes(1);
      // Quien organiza lo tiene que mandar de nuevo, y se le dice hasta que lo hace.
      expect(hayQueMandarlo()).toBe(true);
      yaSeMando();
      expect(hayQueMandarlo()).toBe(false);
      // La de antes sigue anotada: al terminar se borra también.
      await terminarLaNoche();
      expect(s.quedan()).toEqual([]);
    } finally {
      document.removeEventListener(CAMBIO_EL_ENLACE, cambio);
    }
  });

  it("sin internet un rato, la sala sigue y al volver la pizarra dice lo de ahora", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    await pasar(2_000);
    s.sinInternet(true);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 4_000);
    await pasar(30_000);
    avisarQueMostro(f, 1);
    await pasar(5_000);
    s.sinInternet(false);
    await pasar(12_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
  });

  it("una escritura que llegó y cuya respuesta se perdió no traba las que siguen", async () => {
    await pedirElEnlace(s);
    s.perderLaRespuesta();
    const f = sellar(NOMBRES);
    await pasar(5_000);
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(5_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
  });

  it.each([
    ["que no llegó", false],
    ["que llegó sin contestar", true],
  ])("una escritura colgada, %s, no demora la hora del show: se corta al segundo y se sigue sin leer nada", async (_como, llega) => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    await pasar(2_000);
    // Llega el número: se escribe, y con el wifi lleno esa escritura no contesta. Enseguida empieza el show.
    s.colgarLaProxima(llega);
    salieron([0]);
    // Colgada, `asentar` no termina nunca: el tiempo pasa sin esperarla.
    const suelto = async (ms: number): Promise<void> => {
      for (let t = 0; t < ms; t += 100) {
        await vi.advanceTimersByTimeAsync(100);
        for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      }
    };
    await suelto(1_100);
    expect(escribiendoAhora()).toBe(true);
    const gets = s.pedidos.GET ?? 0;
    avisarQueEmpieza(f, 1, performance.now() + 6_500);
    await suelto(900);
    expect((await leida()).x).toBe("s");
    await suelto(300);
    // Sin el corte seguiría colgada hasta vencer: se espera con tope, en tiempo de verdad.
    const desde = vi.getRealSystemTime();
    while (escribiendoAhora() && vi.getRealSystemTime() - desde < 3_000) await new Promise((r) => setImmediate(r));
    expect(await leida()).toMatchObject({ x: "j", j: { n: 1 } });
    // Los celulares solo toman un contador más alto que el último, haya llegado o no la que se cortó.
    const l = await leerHoja(dondeEs(enlaceDeLaNoche() ?? ""), s);
    expect(l && typeof l !== "string" && l.n).toBe(4);
    expect((s.pedidos.GET ?? 0) - gets).toBe(3);
    expect(vanAtrasados()).toBe(false);
    // Y la que sigue vuelve a cuidar la versión.
    avisarQueMostro(f, 1);
    await pasar(1_000);
    expect(await leida()).toMatchObject({ x: "m", m: 1 });
  });

  it("la hora del show no espera la pausa de una falla de antes", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    s.sinInternet(true);
    await pasar(20_000);
    s.sinInternet(false);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 6_500);
    await asentar();
    expect(await leida()).toMatchObject({ x: "j", j: { n: 1 } });
  });

  it("si quien organiza recarga, el enlace es el mismo, y a mitad de un sorteo los celulares lo saben sin ver quién ganó", async () => {
    const corto = await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueEmpieza(f, 1, performance.now() + 4_000);
    await pasar(1_000);
    // La recarga: la página de cero, sin sorteo a la vista y con lo que quedó guardado.
    olvidarLaNoche({ soloMemoria: true });
    app.frozen = null;
    app.drawn = null;
    expect(retomarLaNoche(s)).toBe(true);
    expect(enlaceDeLaNoche()).toBe(corto);
    await pasar(5_000);
    const p = await leida();
    expect(p.x).toBe("c");
    expect(p.b ?? p.m).toBeUndefined();
    // Al sellar otra vez, sigue como si nada.
    sellar(NOMBRES, 1, { raffleId: 9n });
    await pasar(3_000);
    expect(await leida()).toMatchObject({ x: "s", d: { i: "9" } });
  });

  it("con la herramienta abierta en otra pestaña escribe una sola, y la que sella manda", async () => {
    const pedidos: { steal: boolean; dar: () => void; sacar: () => void }[] = [];
    const locks = {
      request: (_n: string, o: unknown, f?: () => Promise<void>) =>
        new Promise<void>((_ok, mal) => {
          const hacer = (typeof o === "function" ? o : f) as () => Promise<void>;
          pedidos.push({ steal: (o as { steal?: boolean }).steal === true, dar: () => void hacer(), sacar: () => mal(new DOMException("otra", "AbortError")) });
        }),
    };
    Object.defineProperty(navigator, "locks", { value: locks, configurable: true });
    try {
      await pedirElEnlace(s);
      // La otra pestaña lo tiene: esta no escribe nada.
      h.nombres = ["Uno", "Dos", "Tres"];
      await pasar(30_000);
      expect(s.pedidos.PUT).toBe(0);
      // Se sella acá: esta pestaña se lo saca, una vez.
      sellar(NOMBRES);
      await pasar(1_500);
      expect(pedidos.map((p) => p.steal)).toEqual([false, true]);
      pedidos[1]?.dar();
      await pasar(1_500);
      expect((await leida()).x).toBe("s");
      // Después sella la otra y se lo saca a esta: deja de escribir y no se lo pelea.
      pedidos[1]?.sacar();
      await pasar(1_000);
      const antes = s.pedidos.PUT;
      app.game = "wheel";
      await pasar(5_000);
      expect(s.pedidos.PUT).toBe(antes);
      expect(pedidos).toHaveLength(2);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });

  /** Los candados del navegador, de mentira: la prueba dice cuándo se dan y cuándo se sacan. */
  const conCandados = async (hacer: (pedidos: { steal: boolean; dar: () => void; sacar: () => void }[]) => Promise<void>): Promise<void> => {
    const pedidos: { steal: boolean; dar: () => void; sacar: () => void }[] = [];
    const request = (_n: string, o: unknown, f?: () => Promise<void>): Promise<void> =>
      new Promise<void>((_ok, mal) => {
        const dar = (typeof o === "function" ? o : f) as () => Promise<void>;
        pedidos.push({ steal: (o as { steal?: boolean }).steal === true, dar: () => void dar(), sacar: () => mal(new DOMException("otra", "AbortError")) });
      });
    Object.defineProperty(navigator, "locks", { value: { request }, configurable: true });
    try {
      await hacer(pedidos);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  };

  it("una pestaña vieja no tapa la lista de donde se trabaja: pedir el enlace acá le saca el mando", async () => {
    await conCandados(async (pedidos) => {
      await pedirElEnlace(s);
      // La vieja lo tiene. Acá se arma otra lista y se abre la invitación, la lista en grande o la espera.
      h.nombres = ["Uno", "Dos", "Tres"];
      await pasar(5_000);
      expect((await leida()).q).toBe(4);
      expect(await pedirElEnlace(s)).toBe(enlaceDeLaNoche());
      expect(pedidos.map((p) => p.steal)).toEqual([false, true]);
      pedidos[1]?.dar();
      await pasar(20_000);
      expect((await leida()).q).toBe(3);
      // Con el mando acá, pedirlo de nuevo no se lo saca a nadie.
      await pedirElEnlace(s);
      expect(pedidos).toHaveLength(2);
    });
  });

  it("mirar el enlace en otra pestaña no le saca el mando a la que va por la mitad de un sorteo", async () => {
    await conCandados(async (pedidos) => {
      await pedirElEnlace(s);
      const g = JSON.parse(localStorage.getItem("tinkazo.juntos") ?? "{}") as { escrito: string };
      for (const [x, mas] of [["s", {}], ["j", {}], ["m", { o: 1, m: 1, w: 3 }]] as const) {
        localStorage.setItem("tinkazo.juntos", JSON.stringify({ ...g, escrito: JSON.stringify({ ...(JSON.parse(g.escrito) as object), x, ...mas }) }));
        await pedirElEnlace(s);
        expect(pedidos).toHaveLength(1);
      }
      // Si es acá donde sale el show, manda esta.
      const f = sellar(NOMBRES);
      salieron([0]);
      avisarQueEmpieza(f, 1, performance.now() + 6_500);
      expect(pedidos.map((p) => p.steal)).toEqual([false, true]);
    });
  });

  it("a la pestaña que perdió el mando le vuelve cuando la otra se cierra, y si el navegador no lo da no insiste", async () => {
    await conCandados(async (pedidos) => {
      await pedirElEnlace(s);
      pedidos[0]?.dar();
      await pasar(500);
      pedidos[0]?.sacar();
      await pasar(500);
      expect(pedidos.map((p) => p.steal)).toEqual([false, false]);
      h.nombres = ["Uno", "Dos", "Tres"];
      await pasar(20_000);
      expect((await leida()).q).toBe(4);
      pedidos[1]?.dar();
      await pasar(20_000);
      expect((await leida()).q).toBe(3);
      pedidos[1]?.sacar();
      await pasar(500);
      expect(pedidos).toHaveLength(3);
      // Este no llegó a darse nunca.
      pedidos[2]?.sacar();
      await pasar(5_000);
      expect(pedidos).toHaveLength(3);
    });
  });

  it("recargar entre sorteo y sorteo no asusta a nadie", async () => {
    await pedirElEnlace(s);
    olvidarLaNoche({ soloMemoria: true });
    expect(retomarLaNoche(s)).toBe(true);
    await pasar(5_000);
    expect((await leida()).x).toBe("e");
  });

  it("antes de llegar al tope de cambios, la noche sigue en otra pizarra con el mismo enlace", async () => {
    const corto = (await pedirElEnlace(s)) ?? "";
    const primera = dondeEs(corto).id;
    for (let i = 0; i < 60; i++) {
      sellar(NOMBRES, 1, { raffleId: BigInt(100 + i) });
      await pasar(1_000);
    }
    expect(s.cambios(primera)).toBeLessThanOrEqual(50);
    expect(enlaceDeLaNoche()).toBe(corto);
    expect((await leida(corto)).d?.i).toBe("159");
  });

  it("antes de que pasen las horas del servicio se muda sola, y a las doce horas quieta la noche termina", async () => {
    const corto = (await pedirElEnlace(s)) ?? "";
    // Un salto de seis horas con la página abierta: se muda aunque no haya nada nuevo que decir.
    vi.setSystemTime(Date.now() + 5.6 * 3_600_000);
    await pasar(3_000);
    vi.setSystemTime(Date.now() + 3_600_000);
    sellar(NOMBRES);
    await pasar(3_000);
    expect((await leida(corto)).x).toBe("s");
    vi.setSystemTime(Date.now() + 13 * 3_600_000);
    await pasar(2_000);
    expect(enlaceDeLaNoche()).toBeNull();
    expect(hayPublico()).toBe(false);
  });
});

describe("lo que queda guardado", () => {
  /** Los nombres que se leen en la hoja de lista que dice la pizarra. */
  const nombresPublicados = async (): Promise<string[] | null> => {
    const p = await leida();
    if (!p.l) return null;
    const l = await leerHoja({ id: p.l.i, clave: p.l.k }, s);
    return l && typeof l !== "string" ? (listaDe(l.contenido, p.l.h)?.n ?? null) : null;
  };

  it("terminar el en vivo borra todo, también las hojas de antes, y el enlace que sigue es otro", async () => {
    const corto = await pedirElEnlace(s);
    for (let i = 0; i < 60; i++) {
      sellar([...NOMBRES, `Persona ${i}`], 1, { raffleId: BigInt(100 + i) });
      await pasar(1_000);
    }
    await seBorro();
    // Una pizarra que lleva a la otra y una sola lista: las listas de antes ya se fueron, con sus nombres.
    expect(await nombresPublicados()).toEqual([...NOMBRES, "Persona 59"]);
    expect(s.quedan()).toHaveLength(3);
    await terminarLaNoche();
    expect(s.quedan()).toEqual([]);
    expect(enlaceDeLaNoche()).toBeNull();
    expect(hayPublico()).toBe(false);
    expect(localStorage.length).toBe(0);
    expect(await pedirElEnlace(s)).not.toBe(corto);
  });

  it("si se termina sin internet, se borra la próxima vez que se abre", async () => {
    await pedirElEnlace(s);
    s.sinInternet(true);
    await terminarLaNoche();
    expect(s.quedan()).toHaveLength(2);
    s.sinInternet(false);
    olvidarLaNoche({ soloMemoria: true });
    expect(hayNocheGuardada()).toBe(true);
    expect(retomarLaNoche(s)).toBe(false);
    await seBorro();
    expect(s.quedan()).toEqual([]);
    expect(hayNocheGuardada()).toBe(false);
  });

  it("si se termina sin internet y la página sigue abierta, se borra solo en cuanto vuelve", async () => {
    for (const avisa of [false, true]) {
      await pedirElEnlace(s);
      s.sinInternet(true);
      await terminarLaNoche();
      expect(s.quedan()).toHaveLength(2);
      s.sinInternet(false);
      if (avisa) window.dispatchEvent(new Event("online"));
      else await vi.advanceTimersByTimeAsync(61_000);
      await seBorro();
      expect(s.quedan()).toEqual([]);
      expect(localStorage.length).toBe(0);
    }
  });

  it("si venció con la página cerrada, también", async () => {
    await pedirElEnlace(s);
    olvidarLaNoche({ soloMemoria: true });
    vi.setSystemTime(Date.now() + 13 * 3_600_000);
    expect(retomarLaNoche(s)).toBe(false);
    await seBorro();
    expect(s.quedan()).toEqual([]);
  });

  it("a las doce horas del último sorteo termina sola, aunque después se siga escribiendo otra lista", async () => {
    await pedirElEnlace(s);
    const f = sellar(NOMBRES);
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(1_500);
    app.frozen = null;
    app.drawn = null;
    for (let hora = 0; hora < 13; hora++) {
      h.nombres = ["Otra", "Gente", `Hora ${hora}`];
      vi.setSystemTime(Date.now() + 3_600_000);
      await pasar(20_000);
    }
    await seBorro();
    expect(enlaceDeLaNoche()).toBeNull();
    expect(s.quedan()).toEqual([]);
  });

  it("antes del primer sorteo, preparar la lista todo el día no la vence", async () => {
    const corto = await pedirElEnlace(s);
    for (let rato = 0; rato < 42; rato++) {
      h.nombres = [...NOMBRES, `Rato ${rato}`];
      vi.setSystemTime(Date.now() + 20 * 60_000);
      await pasar(20_000);
    }
    expect(enlaceDeLaNoche()).toBe(corto);
  });

  it("la lista de un Amigo secreto o de una campaña no sale de la compu, aunque el enlace siga abierto", async () => {
    await pedirElEnlace(s);
    const antes = await leida();
    const listaDeAntes = { id: antes.l?.i ?? "", clave: antes.l?.k ?? "" };
    const publicada = async (): Promise<unknown> => {
      const l = await leerHoja(listaDeAntes, s);
      return l && typeof l !== "string" ? (l.contenido as { n: string[] }).n : null;
    };
    h.nombres = ["Secreta Uno", "Secreta Dos", "Secreta Tres"];
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    (document.getElementById("prize") as HTMLInputElement).value = "Amigo secreto de la oficina";
    await pasar(40_000);
    sellar(h.nombres, 3, { prize: "Amigo secreto de la oficina" });
    await pasar(5_000);
    expect(await leida()).toMatchObject({ x: "e", q: 0 });
    expect(await publicada()).toEqual(NOMBRES);
    app.frozen = null;
    (document.getElementById("nw") as HTMLInputElement).value = "1";
    (document.getElementById("prize") as HTMLInputElement).value = "Un auto";
    h.campana = true;
    h.nombres = ["Cliente Uno", "Cliente Dos"];
    await pasar(40_000);
    expect(await leida()).toMatchObject({ x: "e", q: 0 });
    expect(await publicada()).toEqual(NOMBRES);
  });

  it("si otra pestaña terminó el en vivo, esta no lo revive", async () => {
    await pedirElEnlace(s);
    localStorage.removeItem("tinkazo.juntos");
    const antes = s.pedidos.POST;
    sellar(NOMBRES);
    await pasar(5_000);
    expect(enlaceDeLaNoche()).toBeNull();
    expect(s.pedidos.POST).toBe(antes);
  });

  it("si la pizarra no llega a nacer, la lista que ya se había guardado se borra", async () => {
    let pedidas = 0;
    const falla: typeof fetch = async (u, i) => {
      if (i?.method === "POST" && ++pedidas === 2) throw new TypeError("Failed to fetch");
      return s.fetch(u, i);
    };
    expect(await pedirElEnlace({ fetch: falla })).toBeNull();
    await seBorro();
    expect(s.quedan()).toEqual([]);
  });
});

describe("lo que se arma no sale de la compu si nadie invitó a mirar", () => {
  const SIGUEN = ["Beto", "Nora", "Dani", "Eva", "Fede"];
  /** Cada cosa que se manda al servicio, con el toque que la precede. */
  let anotado: string[] = [];
  const anotar = (): void => {
    const deVerdad = s.fetch;
    anotado = [];
    s.fetch = (async (a: RequestInfo | URL, i: RequestInit = {}) => {
      if (i.method === "PUT" || i.method === "POST") anotado.push(`${i.method} ${new URL(String(a)).pathname.split("/")[2] ?? "nueva"}`);
      return deVerdad(a, i);
    }) as typeof fetch;
  };
  /** El sorteo salió y quien organiza arma el que sigue. */
  const armarElQueSigue = (): void => {
    app.frozen = null;
    app.drawn = null;
    h.nombres = [...SIGUEN];
    (document.getElementById("prize") as HTMLInputElement).value = "Una bici";
  };
  const guardada = (): Record<string, unknown> => JSON.parse(localStorage.getItem("tinkazo.juntos") ?? "{}") as Record<string, unknown>;
  /** La abre la espera del sorteo, sin que nadie lo pida. */
  const abrirSola = async (): Promise<string | null> => {
    const f = sellar(NOMBRES);
    const corto = await pedirElEnlace(s, true);
    await pasar(2_000);
    salieron([0]);
    avisarQueMostro(f, 1);
    await pasar(1_000);
    return corto;
  };

  it("la noche que abrió la espera cuenta el sorteo, y de la lista que sigue no sale nada: ni cuántos son, ni el premio, ni un nombre", async () => {
    anotar();
    const corto = await abrirSola();
    expect(corto).not.toBeNull();
    expect(await leida()).toMatchObject({ x: "m", m: 1, q: 4 });
    armarElQueSigue();
    anotado = [];
    await pasar(60_000);
    const p = await leida();
    expect(p).toMatchObject({ x: "e", q: 0, w: 1 });
    expect(p.z).toBeUndefined();
    expect(p.l).toBeUndefined();
    // Una sola escritura: que se espera lo próximo. La hoja de la lista no se toca.
    expect(anotado).toEqual([`PUT ${dondeEs(corto ?? "").id}`]);
    // Seguir escribiendo tampoco manda nada: ni se nota afuera que la lista cambia.
    for (let i = 0; i < 20; i++) {
      h.nombres = [...SIGUEN, `Persona ${i}`];
      await pasar(3_000);
    }
    expect(anotado).toHaveLength(1);
    // Al sellar se cuenta, con el mismo enlace.
    sellar(h.nombres, 1, { raffleId: 8n, round: R + 1 });
    await pasar(2_000);
    expect(await leida()).toMatchObject({ x: "s", q: 6, d: { i: "8" } });
    expect(enlaceDeLaNoche()).toBe(corto);
  });

  it.each([
    ["Que lo vean en su celular", async () => void (await pedirElEnlace(s))],
    ["Mostrar en grande", async () => void invitarALaNoche()],
  ])("desde el toque de %s se cuenta también la lista que se arma, y se acuerda al recargar", async (_, toque) => {
    const corto = await abrirSola();
    armarElQueSigue();
    await pasar(20_000);
    expect((await leida()).q).toBe(0);
    await toque();
    await pasar(20_000);
    expect(await leida()).toMatchObject({ q: 5, z: "Una bici" });
    const lista = (await leida()).l;
    const hoja = await leerHoja({ id: lista?.i ?? "", clave: lista?.k ?? "" }, s);
    expect(hoja && typeof hoja !== "string" && listaDe(hoja.contenido, lista?.h ?? "")?.n).toEqual(SIGUEN);
    olvidarLaNoche({ soloMemoria: true });
    expect(retomarLaNoche(s)).toBe(true);
    h.nombres = SIGUEN.slice(1);
    await pasar(40_000);
    expect(await leida(corto ?? "")).toMatchObject({ q: 4 });
  });

  it("una noche guardada de antes, sin ese dato, es una noche a la que nadie invitó", async () => {
    const corto = await pedirElEnlace(s);
    const { invitada, ...deAntes } = guardada();
    expect(invitada).toBe(true);
    olvidarLaNoche({ soloMemoria: true });
    localStorage.setItem("tinkazo.juntos", JSON.stringify(deAntes));
    retomarLaNoche(s);
    h.nombres = [...SIGUEN];
    await pasar(40_000);
    expect(await leida(corto ?? "")).toMatchObject({ x: "e", q: 0, w: 1 });
  });

  it("sin nada sellado la espera no abre ninguna, y mostrar en grande tampoco", async () => {
    expect(await pedirElEnlace(s, true)).toBeNull();
    expect(invitarALaNoche()).toBeNull();
    expect(s.pedidos.POST).toBe(0);
  });

  describe("con otra cuenta en la misma compu", () => {
    // Larga, como una de verdad: cuatro letras aparecían cada tanto, por casualidad, adentro del enlace, que sale al azar.
    const ANA = { address: "GANADELANOCHE", mail: "Ana@example.org" }, BETO = { address: "GBETO", mail: "beto@example.org" };

    it("la noche de la anterior no cuenta lo de la nueva, ni su lista ni su sorteo, y no se le muestra", async () => {
      h.cuenta = ANA;
      const corto = await pedirElEnlace(s);
      await pasar(2_000);
      anotar();
      h.cuenta = BETO;
      h.nombres = [...SIGUEN];
      await pasar(60_000);
      sellar(SIGUEN, 1, { raffleId: 9n });
      await pasar(5_000);
      expect(anotado).toEqual([]);
      expect(await leida(corto ?? "")).toMatchObject({ x: "e", q: 4 });
      expect(enlaceDeLaNoche()).toBeNull();
      expect([vanAtrasados(), hoyYaNo(), hayQueMandarlo(), cuentaLoDeAhora()]).toEqual([false, false, false, false]);
      // La espera de su sorteo no se queda con la noche ajena ni la termina: la sala muestra el enlace de ese sorteo.
      expect(await pedirElEnlace(s, true)).toBeNull();
      expect(guardada().corto).toBe(corto);
      // Ni al recargar, antes de que su cuenta vuelva.
      olvidarLaNoche({ soloMemoria: true });
      h.cuenta = null;
      retomarLaNoche(s);
      await pasar(5_000);
      expect(enlaceDeLaNoche()).toBeNull();
      expect(anotado).toEqual([]);
      // Lo que se guarda para reconocerla no dice de quién es.
      expect(localStorage.getItem("tinkazo.juntos")).not.toMatch(/GANADELANOCHE|example/i);
    });

    it("si la nueva invita a mirar, el enlace que ya se mandó sigue andando hasta que se confirma: recién ahí nace la suya", async () => {
      h.cuenta = ANA;
      const corto = await pedirElEnlace(s);
      h.cuenta = BETO;
      h.nombres = [...SIGUEN];
      for (let i = 0; i < 2; i++) expect(await pedirElEnlace(s)).toBeNull();
      await seBorro();
      expect(esLaDeOtraCuenta()).toBe(true);
      expect(s.quedan()).toContain(dondeEs(corto ?? "").id);
      expect(await leida(corto ?? "")).toMatchObject({ x: "e", q: 4 });
      const suyo = await abrirLaMia();
      expect(esLaDeOtraCuenta()).toBe(false);
      expect(suyo).not.toBeNull();
      expect(suyo).not.toBe(corto);
      vi.useRealTimers();
      await seBorro();
      expect(s.quedan()).not.toContain(dondeEs(corto ?? "").id);
      expect(await leida(suyo ?? "")).toMatchObject({ x: "e", q: 5 });
    });

    it("avisa al entrar la otra cuenta, al recargar con ella y al volver la suya", async () => {
      const avisos: boolean[] = [], oir = (): void => void avisos.push(esLaDeOtraCuenta());
      h.cuenta = ANA;
      await pedirElEnlace(s);
      await pasar(2_000);
      document.addEventListener(CAMBIO_EL_AVISO, oir);
      expect(esLaDeOtraCuenta()).toBe(false);
      h.cuenta = BETO;
      await pasar(1_500);
      expect(avisos.at(-1)).toBe(true);
      olvidarLaNoche({ soloMemoria: true });
      avisos.length = 0;
      retomarLaNoche(s);
      expect(avisos.at(-1)).toBe(true);
      h.cuenta = ANA;
      await pasar(1_500);
      expect(avisos.at(-1)).toBe(false);
      document.removeEventListener(CAMBIO_EL_AVISO, oir);
    });

    describe("cuando su cuenta sale", () => {
      /** Salir, en el orden de la página: primero no hay nadie, y después se avisa. */
      const sale = (vencio = false): void => {
        const era = h.cuenta?.address ?? null;
        h.cuenta = null;
        alSalirDeLaCuenta(era, vencio);
      };

      it("si tocó Salir, lo que se arma y se sella después en esa compu no va a sus celulares, tampoco al recargar", async () => {
        h.cuenta = ANA;
        const corto = await pedirElEnlace(s);
        await pasar(2_000);
        anotar();
        sale();
        h.nombres = [...SIGUEN];
        await pasar(60_000);
        olvidarLaNoche({ soloMemoria: true });
        retomarLaNoche(s);
        await pasar(60_000);
        sellar(SIGUEN, 1, { raffleId: 9n });
        await pasar(5_000);
        expect(anotado).toEqual([]);
        expect(await leida(corto ?? "")).toMatchObject({ x: "e", q: 4 });
        expect(enlaceDeLaNoche()).toBeNull();
        expect(await pedirElEnlace(s)).toBeNull();
        expect(localStorage.getItem("tinkazo.juntos")).not.toMatch(/GANADELANOCHE|example/i);
      });

      it("si sale en medio de una escritura, la que sigue ya no lleva la lista nueva", async () => {
        h.cuenta = ANA;
        const corto = await pedirElEnlace(s);
        await pasar(20_000);
        h.nombres = [...NOMBRES, "Eva"];
        const deVerdad = s.fetch;
        let salio = false;
        s.fetch = (async (a: RequestInfo | URL, i: RequestInit = {}) => {
          const r = await deVerdad(a, i);
          if (i.method === "PUT" && !salio) {
            salio = true;
            sale();
            h.nombres = [...SIGUEN, "Gabi", "Hugo"];
          }
          return r;
        }) as typeof fetch;
        await pasar(60_000);
        expect(salio).toBe(true);
        expect((await leida(corto ?? "")).q).not.toBe(SIGUEN.length + 2);
      });

      it("si vuelve a entrar la misma, sigue con el mismo enlace, aunque se la reconozca por el correo", async () => {
        h.cuenta = ANA;
        const corto = await pedirElEnlace(s);
        await pasar(2_000);
        sale();
        await pasar(5_000);
        h.cuenta = { address: "GANAOTRA", mail: "ana@example.org" };
        h.nombres = [...SIGUEN];
        await pasar(40_000);
        expect(enlaceDeLaNoche()).toBe(corto);
        expect(await leida(corto ?? "")).toMatchObject({ q: 5 });
      });

      it("recargar la página o que se venza su sesión no es irse: la noche sigue", async () => {
        h.cuenta = ANA;
        const corto = await pedirElEnlace(s);
        await pasar(2_000);
        sale(true);
        h.nombres = [...SIGUEN];
        await pasar(40_000);
        expect(await leida(corto ?? "")).toMatchObject({ q: 5 });
        olvidarLaNoche({ soloMemoria: true });
        retomarLaNoche(s);
        h.nombres = SIGUEN.slice(1);
        await pasar(40_000);
        expect(enlaceDeLaNoche()).toBe(corto);
        expect(await leida(corto ?? "")).toMatchObject({ q: 4 });
      });

      it("si sale mientras el enlace nace, tampoco", async () => {
        h.cuenta = ANA;
        const pedido = pedirElEnlace(s);
        sale();
        await pedido;
        anotar();
        h.nombres = [...SIGUEN];
        await pasar(40_000);
        expect(anotado).toEqual([]);
        expect(esLaDeOtraCuenta()).toBe(true);
      });
    });

    it("salir y volver a entrar con la misma no la corta, aunque cambie de dirección o se tarde", async () => {
      h.cuenta = ANA;
      const corto = await pedirElEnlace(s);
      for (const despues of [null, BETO, { address: "GANAOTRA", mail: "ana@example.org" }, null, { address: "GANAOTRA" }]) {
        h.cuenta = despues;
        await pasar(3_000);
      }
      expect(enlaceDeLaNoche()).toBe(corto);
      h.nombres = [...SIGUEN];
      await pasar(20_000);
      expect(await leida(corto ?? "")).toMatchObject({ q: 5 });
    });
  });
});

describe("el enlace que puede llevar un nombre (#535)", () => {
  afterEach(() => void delete document.body.dataset.mundo);

  it.each([["", "/c/"], ["1", "/v/"]])("se reconoce en sus dos formas (mundo %s)", async (mundo, ruta) => {
    if (mundo) document.body.dataset.mundo = mundo;
    const corto = await pedirElEnlace(s);
    expect(corto).toContain(ruta);
    expect(hojaDelEnlace()).toMatchObject(dondeEs(corto as string));
  });
});

describe("quien ganó y no estaba (#744)", () => {
  it("los celulares se enteran cuando se marca y mientras se arma el reemplazo, y dejan de decirlo si aparece", async () => {
    const { marcarQuienNoEsta, seVaAReemplazar } = await import("../ui/quien-no-esta");
    try {
      await pedirElEnlace(s);
      const f = sellar(NOMBRES, 2, { prize: "1.er premio: Bici, 2.º premio: Termo" });
      salieron([0, 1], 1);
      avisarQueMostro(f, 1);
      await pasar(1_500);
      expect(await leida()).not.toHaveProperty("r");
      marcarQuienNoEsta(1);
      await pasar(1_500);
      expect(await leida()).toMatchObject({ x: "m", m: 1, r: ["Beto"] });
      marcarQuienNoEsta(1);
      await pasar(1_500);
      expect(await leida()).not.toHaveProperty("r");
      // Se tocó Sortear de nuevo: la lista está sin sellar.
      seVaAReemplazar(["Beto"]);
      app.frozen = app.drawn = null;
      h.nombres = ["Nora", "Dani"];
      await pasar(4_000);
      expect(await leida()).toMatchObject({ x: "e", r: ["Beto"] });
      // Todavía puede aparecer.
      expect(await leida()).not.toHaveProperty("f");
      // Con el reemplazo sellado nadie falta, y a quien se reemplaza su celular le sigue diciendo qué pasó con su premio.
      sellar(["Nora", "Dani"], 1, { raffleId: 8n });
      await pasar(4_000);
      const p = await leida();
      expect([p.x, p.r, p.v]).toEqual(["s", undefined, ["Beto"]]);
      // Y eso queda dicho toda la noche: también en los que siguen, y si la página se recarga.
      const quitado = [marcaDeQuitado(f.round, "Beto")];
      expect(p.f).toEqual(quitado);
      seVaAReemplazar([]);
      app.frozen = app.drawn = null;
      h.nombres = ["Uno", "Dos", "Tres"];
      await pasar(20_000);
      expect(await leida()).toMatchObject({ x: "e", f: quitado });
      sellar(["Uno", "Dos", "Tres"], 1, { raffleId: 9n });
      await pasar(4_000);
      expect(await leida()).toMatchObject({ x: "s", d: { i: "9" }, f: quitado });
    } finally {
      seVaAReemplazar([]);
    }
  });

  it("a quien ya se le pagó otro premio de ese sorteo se le quita solo el que se sortea de nuevo, no todo lo suyo", async () => {
    const { marcarQuienNoEsta, mirarLosPagos, seVaAReemplazar } = await import("../ui/quien-no-esta"), dobles = ["Ana", "Beto", "Beto", "Nora", "Dani", "Eva"];
    try {
      // Beto ganó el 1, que ya se le pagó, y el 3. Ana ganó el 2 y tampoco está.
      mirarLosPagos((k) => k === 0);
      h.nombres = dobles;
      await pedirElEnlace(s);
      const f = sellar(dobles, 3, { prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" });
      salieron([1, 0, 2]);
      for (const n of [1, 2, 3]) avisarQueMostro(f, n);
      await pasar(1_500);
      expect(await leida()).not.toHaveProperty("c");
      marcarQuienNoEsta(2);
      marcarQuienNoEsta(1);
      await pasar(1_500);
      // Con el resultado a la vista también se dice qué conserva.
      expect(await leida()).toMatchObject({ x: "m", r: ["Ana", "Beto"], c: [0] });
      const { frozen, drawn } = app;
      seVaAReemplazar(["Ana", "Beto"], { frozen, drawn, lugares: [1, 2] });
      app.frozen = app.drawn = null;
      h.nombres = ["Nora", "Dani", "Eva"];
      await pasar(4_000);
      sellar(["Nora", "Dani", "Eva"], 2, { raffleId: 8n });
      await pasar(4_000);
      const p = await leida();
      expect([p.x, p.t?.g]).toEqual(["s", [[0, "Beto"]]]);
      expect(p.f).toEqual([marcaDeQuitado(f.round, "Ana"), marcaDeQuitado(f.round, "Beto", 1), marcaDeQuitado(f.round, "Beto", 2)]);
    } finally {
      mirarLosPagos(() => false);
      seVaAReemplazar([]);
    }
  });

  it("si en vez del reemplazo se trae otra lista, sus nombres dejan de salir solos", async () => {
    const { seVaAReemplazar } = await import("../ui/quien-no-esta");
    try {
      await pedirElEnlace(s);
      const f = sellar(NOMBRES);
      salieron([0]);
      avisarQueMostro(f, 1);
      await pasar(1_500);
      seVaAReemplazar(["Ana"]);
      app.frozen = app.drawn = null;
      h.nombres = NOMBRES.slice(1);
      await pasar(20_000);
      expect(await leida()).toMatchObject({ x: "e", r: ["Ana"] });
      h.nombres = ["Uno", "Dos", "Tres"];
      await pasar(20_000);
      expect(await leida()).not.toHaveProperty("r");
      sellar(["Uno", "Dos", "Tres"], 1, { raffleId: 8n });
      await pasar(4_000);
      expect(await leida()).not.toHaveProperty("v");
      expect(await leida()).not.toHaveProperty("f");
    } finally {
      seVaAReemplazar([]);
    }
  });

  it("los nombres de quienes no estaban no salen nunca de una lista que no se debe nombrar", async () => {
    const { contenido } = await import("./sala"), { seVaAReemplazar } = await import("../ui/quien-no-esta"), quedan = NOMBRES.slice(1);
    const lista = (nombres: string[]): Parameters<typeof contenido>[0] => ({ h: huellaDeLaLista(nombres) }) as Parameters<typeof contenido>[0];
    const nombra = (invitada: boolean): boolean => JSON.stringify([contenido(null, invitada), contenido(lista(quedan), invitada)]).includes("Ana");
    /** Se deja el sorteo en que ganó Ana, y queda la lista del reemplazo sin sellar. */
    const dejar = (extra: Partial<NonNullable<typeof app.frozen>> = {}): void => {
      sellar(NOMBRES, 1, extra);
      salieron([0]);
      seVaAReemplazar(["Ana"]);
      app.frozen = app.drawn = null;
      h.nombres = quedan;
    };
    try {
      dejar();
      // El que se siguió: también sin invitar a mirar la lista que se arma, que no dice quiénes son.
      expect([nombra(true), nombra(false)]).toEqual([true, true]);
      expect(contenido(null, false)).toMatchObject({ q: 0, r: ["Ana"] });
      // Un sorteo en Prueba sin sello no se siguió nunca: esos celulares no vieron ese nombre.
      dejar();
      seVaAReemplazar([]);
      sellar(NOMBRES);
      delete (app.frozen as unknown as { raffleId?: bigint }).raffleId;
      salieron([0]);
      seVaAReemplazar(["Ana"]);
      app.frozen = app.drawn = null;
      expect([nombra(true), nombra(false)]).toEqual([false, false]);
      sellar(quedan, 1, { raffleId: 8n });
      expect(nombra(true)).toBe(false);
      // Ni con la lista de una campaña en el cuadro, ni sellada.
      dejar();
      h.campana = true;
      expect([nombra(true), nombra(false)]).toEqual([false, false]);
      sellar(quedan, 1, { raffleId: 8n });
      expect(nombra(true)).toBe(false);
    } finally {
      h.campana = false;
      seVaAReemplazar([]);
    }
  });
});
