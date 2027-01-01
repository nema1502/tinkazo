// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { montarCelulares, type Celular, type Pestana } from "./celulares-falso";
import { personaDePrueba, sesionDePrueba } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));
/** Lo que el Worker lee del contrato. */
const red = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => red.valor }));
/** El token de Google de mentira dice de quién es en su `sub`. Cómo se verifica uno de verdad está en `campana-persona.test.ts`. */
vi.mock("../../workers/sala/src/identidad-google", () => ({
  verificarIdentidadDeGoogle: async (token: string) => {
    const usuario = (JSON.parse(Buffer.from(token.split(".")[1] as string, "base64url").toString()) as { sub: string }).sub;
    return { ok: true, usuario: `google:${usuario}`, correo: `${usuario}@example.org`, nombre: "", foto: "", azp: "igual" };
  },
}));

/**
 * Quien vuelve a la lista juega, y sus celulares dicen lo mismo. Con la sala de verdad y los celulares de verdad en la misma prueba: quien
 * organiza saca a Ana por error y la deja volver, y quien se anotó en dos celulares se entera en los dos.
 */
const AHORA = Date.UTC(2026, 11, 27, 15, 0, 0);
const HORA = 3_600_000;
const YA_ESTABA = "Ya estabas en la lista";
const ADENTRO = /^Ya est(?:ás adentro|abas en la lista)$/u;
const SALISTE = "Saliste de la lista";
/** Lo que cada campaña lleva distinto: con premio en dólares nace con la regla de los 7 días, y con premio en mano no. */
const CAMPANAS = [
  ["con premio en mano", { premios: ["0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } }, {}, {}],
  ["con premio en dólares", { premios: ["50000000"] }, { CUENTA_DEL_PREMIO: "1", CODIGO_ABRE: "1", PERFILES: "1", PREMIO_DE_LA_PERSONA: "1" }, { codigo: true }],
] as const;

type Mundo = Awaited<ReturnType<typeof montarCelulares>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  red.valor = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe.each(CAMPANAS)("una campaña %s", (_nombre, cambios, variables, delSitio) => {
  let m: Mundo;
  beforeEach(async () => {
    m = await montarCelulares(red, { ...cambios, cierra_ms: AHORA + 6 * HORA, sorteo_ms: AHORA + 7 * HORA }, { ...variables }, { ...delSitio });
  });

  /** Ana se anota en ese celular y queda con la página abierta. */
  async function anotada(celular: Celular, usuario = "ana"): Promise<Pestana> {
    const pestana = await celular.abrir();
    await pestana.anotarse(usuario);
    expect(pestana.titulo()).toMatch(ADENTRO);
    return pestana;
  }
  const quitarYDejarVolver = async (celular: Celular): Promise<void> => {
    expect(await m.dejarVolver(await m.quitar(celular))).toBe(204);
  };

  describe("volvió a la lista y todavía no se anotó de nuevo", () => {
    it("con la página cerrada, al abrirla se puede anotar, y al hacerlo figura una sola vez", async () => {
      const celular = m.celular();
      (await anotada(celular)).cerrar();
      await quitarYDejarVolver(celular);
      const pestana = await celular.abrir();
      expect(pestana.titulo()).not.toContain(YA_ESTABA);
      expect(pestana.ofreceAnotarse()).toBe(true);
      await pestana.anotarse("ana");
      expect(pestana.titulo()).toMatch(ADENTRO);
      expect(m.enLaLista()).toBe(1);
      for (let i = 0; i < 4; i++) await pestana.turno();
      expect(pestana.titulo()).toMatch(ADENTRO);
      pestana.cerrar();
      expect((await celular.abrir()).titulo()).toMatch(ADENTRO);
    });

    it("con la página cerrada, también si la abre una hora después, y otra vez si la cierra sin anotarse", async () => {
      const celular = m.celular();
      (await anotada(celular)).cerrar();
      await quitarYDejarVolver(celular);
      vi.setSystemTime(Date.now() + HORA);
      for (let i = 0; i < 3; i++) {
        const pestana = await celular.abrir();
        expect(pestana.ofreceAnotarse()).toBe(true);
        for (let j = 0; j < 3; j++) await pestana.turno();
        expect(pestana.ofreceAnotarse()).toBe(true);
        pestana.cerrar();
        vi.setSystemTime(Date.now() + 10 * 60_000);
      }
    });

    it("con la página abierta todo el rato, sin que llegara a ver que salió", async () => {
      const celular = m.celular();
      const pestana = await anotada(celular);
      await quitarYDejarVolver(celular);
      await pestana.turno(30_000);
      expect(pestana.ofreceAnotarse()).toBe(true);
      expect(pestana.titulo()).not.toContain(YA_ESTABA);
      await pestana.anotarse("ana");
      await pestana.turno();
      expect(pestana.titulo()).toMatch(ADENTRO);
      expect(m.enLaLista()).toBe(1);
    });

    it("con la página abierta, si vio que salió", async () => {
      const celular = m.celular();
      const pestana = await anotada(celular);
      const linea = await m.quitar(celular);
      await pestana.turno(30_000);
      expect(pestana.titulo()).toBe(SALISTE);
      await m.dejarVolver(linea);
      await pestana.turno();
      expect(pestana.ofreceAnotarse()).toBe(true);
    });

    it("con dos pestañas del mismo celular, también la que quedó escondida", async () => {
      const celular = m.celular();
      const una = await anotada(celular);
      const otra = await celular.abrir();
      expect(otra.titulo()).toMatch(ADENTRO);
      otra.esconder();
      await quitarYDejarVolver(celular);
      for (let i = 0; i < 4; i++) await una.turno();
      expect(una.ofreceAnotarse()).toBe(true);
      await otra.mirar();
      expect(otra.ofreceAnotarse()).toBe(true);
      await una.turno();
      expect(una.ofreceAnotarse()).toBe(true);
      await otra.anotarse("ana");
      await una.turno(30_000);
      expect([una.titulo(), otra.titulo()]).toEqual([expect.stringMatching(ADENTRO), expect.stringMatching(ADENTRO)]);
      expect(m.enLaLista()).toBe(1);
    });

    it("la pantalla que se quedó sin conexión en vivo y pregunta por lo nuevo también la recibe", async () => {
      const celular = m.celular();
      const pestana = await anotada(celular);
      const nuevos = async (desde: number): Promise<{ n: number; v: number }[]> =>
        (await (await m.mundo.pedir(`/v1/sala/${m.sala.id}/equipos?desde=${desde}`, { cabeceras: { Authorization: `Bearer ${m.sala.token}` } })).json()) as never;
      const visto = Math.max(...(await nuevos(0)).map((f) => f.v));
      await quitarYDejarVolver(celular);
      await pestana.turno(30_000);
      await pestana.anotarse("ana");
      expect(await nuevos(visto)).toEqual([expect.objectContaining({ n: (await m.filaDe(celular))?.n })]);
    });

    it("se la puede sacar y dejar volver muchas veces", async () => {
      const celular = m.celular();
      const pestana = await anotada(celular);
      for (let i = 0; i < 3; i++) {
        await quitarYDejarVolver(celular);
        await pestana.turno(30_000);
        expect(pestana.ofreceAnotarse()).toBe(true);
        await pestana.anotarse("ana");
        await pestana.turno(30_000);
        expect(pestana.titulo()).toMatch(ADENTRO);
      }
      expect(m.enLaLista()).toBe(1);
    });
  });

  describe("con dos celulares", () => {
    /** Ana se anota en el primero y después entra en el segundo. */
    async function enDos(): Promise<{ uno: Celular; dos: Celular; enUno: Pestana; enDos: Pestana }> {
      const [uno, dos] = [m.celular(), m.celular()];
      return { uno, dos, enUno: await anotada(uno), enDos: await anotada(dos) };
    }

    it("al salir de la lista los dos lo dicen", async () => {
      const a = await enDos();
      await m.quitar(a.dos);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect([a.enUno.titulo(), a.enDos.titulo()]).toEqual([SALISTE, SALISTE]);
    });

    it.each(["el primero", "el segundo"])("los dos le ofrecen anotarse, lo hace desde %s, y los dos dicen que está", async (cual) => {
      const a = await enDos();
      await quitarYDejarVolver(a.dos);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect([a.enUno.ofreceAnotarse(), a.enDos.ofreceAnotarse()]).toEqual([true, true]);
      const [anota, mira, celularQueMira] = cual === "el primero" ? [a.enUno, a.enDos, a.dos] : [a.enDos, a.enUno, a.uno];
      await anota.anotarse("ana");
      for (let i = 0; i < 2; i++) {
        await anota.turno(30_000);
        await mira.turno(30_000);
        expect([anota.titulo(), mira.titulo()]).toEqual([expect.stringMatching(ADENTRO), expect.stringMatching(ADENTRO)]);
      }
      mira.cerrar();
      expect((await celularQueMira.abrir()).titulo()).toMatch(ADENTRO);
      expect(m.enLaLista()).toBe(1);
    });

    it("el que no se enteró de nada hasta que ella ya se anotó de nuevo nunca deja de decir que está", async () => {
      const a = await enDos();
      await quitarYDejarVolver(a.dos);
      await a.enDos.turno(30_000);
      await a.enDos.anotarse("ana");
      await a.enUno.turno(30_000);
      expect(a.enUno.titulo()).toMatch(ADENTRO);
      expect(a.enUno.leidos.every((t) => !t.includes(SALISTE))).toBe(true);
    });

    it("si se anota a la vez desde los dos, figura una sola vez y los dos dicen que está", async () => {
      const a = await enDos();
      await quitarYDejarVolver(a.dos);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      await Promise.all([a.enUno.anotarse("ana"), a.enDos.anotarse("ana")]);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect([a.enUno.titulo(), a.enDos.titulo()]).toEqual([expect.stringMatching(ADENTRO), expect.stringMatching(ADENTRO)]);
      expect(m.enLaLista()).toBe(1);
    });

    it("quien solo se mudó de celular sigue en la lista en los dos", async () => {
      const a = await enDos();
      for (let i = 0; i < 3; i++) await a.enUno.turno(30_000);
      expect(a.enUno.titulo()).toMatch(ADENTRO);
      expect(a.enUno.leidos.every((t) => !t.includes(SALISTE))).toBe(true);
    });
  });

  describe("si otra persona usa después ese celular", () => {
    it("se anota ella, y no ve nada de la primera aunque la primera se anote en otro", async () => {
      const celular = m.celular();
      const pestana = await anotada(celular);
      await quitarYDejarVolver(celular);
      await pestana.turno(30_000);
      await pestana.anotarse("beto");
      expect(pestana.titulo()).toMatch(ADENTRO);
      const otro = m.celular();
      const deAna = await otro.abrir();
      await deAna.anotarse("ana");
      await pestana.turno(30_000);
      expect(m.enLaLista()).toBe(2);
      const { cuenta } = (await m.filaDe(otro)) as { cuenta: string };
      await m.sortear(cuenta);
      await pestana.turno();
      await deAna.turno();
      expect(deAna.seLee()).toContain("Ganaste");
      expect(pestana.seLee()).not.toContain("Ganaste");
      expect(pestana.seLee()).toContain("Salió otra persona");
    });
  });

  describe("en un celular que usaron dos personas, la vuelta de la primera no tapa la salida de la otra", () => {
    const altaEn = (celular: Celular, usuario: string): Promise<Response> =>
      m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba(usuario), d: "A".repeat(60), llave: celular.llave() } });
    const yo = async (celular: Celular): Promise<unknown> => (await m.pedir("/yo", { llave: celular.llave() })).json();

    it.each(["se anotó ahí", "se pasó a ese celular"])("si la otra %s y después la sacaron", async (como) => {
      const compartido = m.celular();
      await altaEn(compartido, "ana");
      const deAna = await m.quitar(compartido);
      if (como === "se pasó a ese celular") await altaEn(m.celular(), "beto");
      if (como === "se pasó a ese celular") expect(await m.dejarVolver(deAna)).toBe(204);
      expect((await altaEn(compartido, "beto")).ok).toBe(true);
      if (como === "se anotó ahí") expect(await m.dejarVolver(deAna)).toBe(204);
      await m.quitar(compartido);
      expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "evento" });
      expect(await yo(compartido)).not.toHaveProperty("volvio");
    });

    it("si sacaron a las dos y vuelve la que se anotó primero", async () => {
      const compartido = m.celular();
      await altaEn(compartido, "ana");
      const deAna = await m.quitar(compartido);
      await altaEn(compartido, "beto");
      await m.quitar(compartido);
      expect(await m.dejarVolver(deAna)).toBe(204);
      expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "evento" });
      expect(await yo(compartido)).not.toHaveProperty("volvio");
    });

    it("si vuelve la última que se anotó ahí, se le ofrece anotarse", async () => {
      const compartido = m.celular();
      await altaEn(compartido, "ana");
      await m.quitar(compartido);
      await altaEn(compartido, "beto");
      expect(await m.dejarVolver(await m.quitar(compartido))).toBe(204);
      expect(await yo(compartido)).toMatchObject({ anotada: false, volvio: true });
    });
  });

  it("con la lista llena no vuelve, y su celular sigue diciendo que salió", async () => {
    const celular = m.celular();
    const pestana = await anotada(celular);
    await anotada(m.celular(), "beto");
    const linea = await m.quitar(celular);
    m.sql("INSERT INTO sala (k, v) VALUES ('aforo', '1')");
    expect(await m.dejarVolver(linea)).toBe(429);
    for (let i = 0; i < 3; i++) await pestana.turno();
    expect(pestana.titulo()).toBe(SALISTE);
  });

  describe.each(["cerrada a mano", "pasada la hora"])("si la lista queda %s antes de que se anote de nuevo", (como) => {
    const cerrar = async (): Promise<void> => {
      if (como === "cerrada a mano") await m.poner("cerrada");
      else vi.setSystemTime(AHORA + 6 * HORA);
    };

    it.each([["la página de ahora", false], ["la página de antes", true]])("%s, abierta todo el rato, nunca más dice que está adentro, ni al sortear", async (_cual, vieja) => {
      const celular = m.celular();
      const pestana = await celular.abrir({ vieja });
      await pestana.anotarse("ana");
      const beto = m.celular();
      await anotada(beto, "beto");
      await quitarYDejarVolver(celular);
      await cerrar();
      await pestana.turno(30_000);
      expect(pestana.titulo()).toBe(SALISTE);
      if (!vieja) expect(pestana.seLee()).toContain("La lista cerró antes de que te anotaras de nuevo.");
      for (let i = 0; i < 3; i++) await pestana.turno();
      expect(pestana.titulo()).toBe(SALISTE);
      await m.sortear((await m.filaDe(beto))?.cuenta as string);
      await pestana.turno();
      expect(pestana.titulo()).toBe(SALISTE);
      pestana.cerrar();
      expect((await celular.abrir({ vieja })).titulo()).toBe(SALISTE);
    });

    it("y con la página cerrada, al abrirla", async () => {
      const celular = m.celular();
      (await anotada(celular)).cerrar();
      await quitarYDejarVolver(celular);
      await cerrar();
      const pestana = await celular.abrir();
      expect(pestana.titulo()).toBe(SALISTE);
      expect(pestana.seLee()).toContain("La lista cerró antes de que te anotaras de nuevo.");
      expect(pestana.leidos.at(-1)).toBe(SALISTE);
    });
  });

  it("al volver a la página lee que puede anotarse de nuevo, y quien llega por primera vez no", async () => {
    const AVISO = "Ya podés volver a la lista. Anotate de nuevo.";
    const celular = m.celular();
    const pestana = await anotada(celular);
    await quitarYDejarVolver(celular);
    await pestana.turno(30_000);
    expect(pestana.seLee()).toContain(AVISO);
    pestana.cerrar();
    const otra = await celular.abrir();
    expect(otra.seLee()).toContain(AVISO);
    await otra.anotarse("ana");
    expect(otra.seLee()).not.toContain(AVISO);
    expect((await m.celular().abrir()).seLee()).not.toContain(AVISO);
  });
});

describe("ganaste, en todos tus celulares", () => {
  describe.each(CAMPANAS)("en una campaña %s", (nombre, cambios, variables, delSitio) => {
    let m: Mundo;
    let uno: Celular;
    let dos: Celular;
    let enUno: Pestana;
    let enDos: Pestana;
    let linea: string;
    beforeEach(async () => {
      m = await montarCelulares(red, cambios, { ...variables }, { ...delSitio });
      [uno, dos] = [m.celular(), m.celular()];
      enUno = await uno.abrir();
      await enUno.anotarse("dani");
      enDos = await dos.abrir();
      await enDos.anotarse("dani");
      linea = (await m.filaDe(dos))?.cuenta as string;
    });
    const codigo = (p: Pestana): string | undefined => /\b\d{4}\b/u.exec(p.seLee().replaceAll(" ", ""))?.[0] ?? /(?:\d\D{0,3}){4}/u.exec(p.seLee())?.[0]?.replace(/\D/gu, "");

    it("los dos lo festejan, ninguno antes que el resultado, y el código está solo donde entró último", async () => {
      await (await m.celular().abrir()).anotarse("beto");
      expect(m.enLaLista()).toBe(2);
      await m.poner("cerrada");
      for (const p of [enUno, enDos]) {
        await p.turno(30_000);
        expect(p.seLee()).not.toContain("Ganaste");
      }
      await m.sortear(linea);
      await enUno.turno();
      await enDos.turno();
      expect([enUno.titulo(), enDos.titulo()]).toEqual([enDos.titulo(), enDos.titulo()]);
      expect(enDos.seLee()).toContain("Ganaste");
      const yo = async (c: Celular): Promise<unknown> => (await m.pedir("/yo", { llave: c.llave() })).json();
      const { codigo: suCodigo, puesto: _p, visto: _v, ...loDeLosDos } = (await yo(dos)) as Record<string, unknown>;
      expect(suCodigo).toMatch(/^\d{4}$/u);
      expect(await yo(uno)).toEqual({ ...loDeLosDos, gano: true });
      expect(codigo(enDos)).toBe(suCodigo);
      expect(codigo(enUno)).toBeUndefined();
      expect(enUno.seLee()).toContain("Tu código está en el otro celular donde entraste. Mostralo desde ahí.");
      expect(enUno.seLee()).not.toContain("mostrale esta pantalla");
      // Al recargar se pinta antes de preguntar, y dice lo mismo.
      enUno.cerrar();
      const otraVez = await uno.abrir();
      expect(otraVez.titulo()).toBe("Ganaste");
      expect(otraVez.seLee()).toContain("Tu código está en el otro celular donde entraste.");
    });

    it("el que dejó atrás no ofrece probar de nuevo, por más que pregunte", async () => {
      await m.sortear(linea);
      for (let i = 0; i < 14; i++) await enUno.turno();
      expect(enUno.titulo()).toBe("Ganaste");
      expect(enUno.seLee()).not.toContain("Probar de nuevo");
      expect(enUno.seLee()).toContain("Tu código está en el otro celular donde entraste.");
    });

    it("el que dejó atrás no muestra el código ni deja la cuenta del premio", async () => {
      await m.sortear(linea);
      const cuenta = (c: Celular, mas: Record<string, unknown> = {}): Promise<Response> =>
        m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/cuenta?con=sesion`, { cuerpo: { llave: c.llave(), ...mas } });
      if (nombre === "con premio en mano") return expect((await cuenta(uno)).status).toBe(503);
      for (const mas of [{}, { cuenta: personaDePrueba(m.mundo, 9).cuenta }]) {
        const r = await cuenta(uno, mas);
        expect([r.status, await r.json()]).toEqual([400, { error: "no-gano" }]);
      }
      expect((await cuenta(dos)).status).toBe(200);
    });

    it("el que dejó atrás ofrece entrar con la misma cuenta, y entrando ahí aparece el código", async () => {
      await m.sortear(linea);
      await enUno.turno();
      enUno.cerrar();
      vi.setSystemTime(Date.now() + 5 * 60_000);
      const pestana = await uno.abrir();
      if (nombre === "con premio en mano") return expect(pestana.barra()).toBe("");
      expect(pestana.barra()).toContain("¿Querés ver tu código acá? Entrá con la misma cuenta.");
      await pestana.entrarConGoogle("dani");
      pestana.cerrar();
      const despues = await uno.abrir();
      expect(despues.titulo()).toBe("Ganaste");
      expect(codigo(despues)).toMatch(/^\d{4}$/u);
      expect(despues.seLee()).not.toContain("el otro celular donde entraste");
    });

    it("quien salió, volvió y se anotó en otro tampoco deja el código en los de antes", async () => {
      expect(await m.dejarVolver(await m.quitar(dos))).toBe(204);
      const tres = m.celular();
      await (await tres.abrir()).anotarse("dani");
      await m.sortear((await m.filaDe(tres))?.cuenta as string);
      for (const c of [uno, dos]) {
        const yo = (await (await m.pedir("/yo", { llave: c.llave() })).json()) as Record<string, unknown>;
        expect(yo).toMatchObject({ anotada: true, gano: true });
        expect(yo).not.toHaveProperty("codigo");
      }
    });

    it("el personaje se elige donde entró último, y con la lista cerrada los dos la dibujan igual", async () => {
      const personaje = (c: Celular, mas: Record<string, unknown> = {}): Promise<Response> => m.mundo.pedir(`/v1/sala/${m.sala.id}/personaje`, { cuerpo: { llave: c.llave(), ...mas } });
      expect((await personaje(uno, { p: "15" })).status).toBe(404);
      expect((await personaje(dos, { p: "12" })).status).toBe(204);
      await m.poner("cerrada");
      expect((await personaje(uno, { p: "15" })).status).toBe(409);
      const [a, b] = await Promise.all([uno, dos].map(async (c) => (await personaje(c)).json() as Promise<{ p: string; d: string }>));
      expect(a).toMatchObject({ p: "12" });
      expect(a).toEqual(b);
    });

    it("si ganó otra persona, los dos lo dicen", async () => {
      const beto = m.celular();
      await (await beto.abrir()).anotarse("beto");
      await m.sortear((await m.filaDe(beto))?.cuenta as string);
      for (const p of [enUno, enDos]) {
        await p.turno();
        expect(p.seLee()).toContain("Salió otra persona");
      }
    });

    it("volver a entrar en el primero deja a los dos igual", async () => {
      await enUno.turno(30_000);
      const otra = await uno.abrir();
      expect(otra.titulo()).toMatch(ADENTRO);
      await m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba("dani"), d: "A".repeat(60), llave: uno.llave() } });
      await m.sortear(linea);
      await enUno.turno();
      await enDos.turno();
      expect([enUno, enDos].map((p) => p.seLee().includes("Ganaste"))).toEqual([true, true]);
    });

    it("si otra persona se anotó después en el primero, ese celular dice lo de ella", async () => {
      const r = await m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba("beto"), d: "A".repeat(60), llave: uno.llave() } });
      expect(r.status).toBe(201);
      await m.sortear(linea);
      await enUno.turno();
      await enDos.turno();
      expect(enDos.seLee()).toContain("Ganaste");
      expect(enUno.seLee()).not.toContain("Ganaste");
    });

    it("si la sacaron de la lista, ninguno dice nada del premio", async () => {
      const beto = m.celular();
      await (await beto.abrir()).anotarse("beto");
      await m.quitar(dos);
      await m.sortear((await m.filaDe(beto))?.cuenta as string);
      for (const p of [enUno, enDos]) {
        await p.turno();
        expect(p.titulo()).toBe(SALISTE);
      }
    });

    it("un celular que usaron dos personas sigue sin decir quién ganó aunque una se mude", async () => {
      const compartido = m.celular();
      await (await compartido.abrir()).anotarse("eva");
      await m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba("fede"), d: "A".repeat(60), llave: compartido.llave() } });
      const deEva = m.celular();
      await (await deEva.abrir()).anotarse("eva");
      await m.sortear((await m.filaDe(deEva))?.cuenta as string);
      const yo = (await (await m.pedir("/yo", { llave: compartido.llave() })).json()) as Record<string, unknown>;
      // Quedó de quien se anotó ahí último: dice lo suyo, y nunca lo de la que se mudó.
      expect(yo).not.toMatchObject({ gano: true });
    });
  });
});

describe("lo que ya está andando cuando esto se publica", () => {
  it("una sala creada antes, sin las tablas nuevas, atiende a quien vuelve y a quien tiene dos celulares", async () => {
    const m = await montarCelulares(red);
    const [uno, dos] = [m.celular(), m.celular()];
    const enUno = await uno.abrir();
    await enUno.anotarse("ana");
    for (const tabla of ["campana_dejados", "campana_vueltas", "campana_quitadas_nombres"]) m.sql(`DROP TABLE IF EXISTS ${tabla}`);
    const enDos = await dos.abrir();
    await enDos.anotarse("ana");
    expect(enDos.titulo()).toMatch(ADENTRO);
    expect(await m.dejarVolver(await m.quitar(dos))).toBe(204);
    await enUno.turno(30_000);
    await enDos.turno(30_000);
    expect([enUno.ofreceAnotarse(), enDos.ofreceAnotarse()]).toEqual([true, true]);
    await enUno.anotarse("ana");
    await m.sortear((await m.filaDe(uno))?.cuenta as string);
    await enUno.turno();
    await enDos.turno();
    expect([enUno, enDos].map((p) => p.seLee().includes("Ganaste"))).toEqual([true, true]);
  });

  it("la página de antes, abierta todo el rato, también termina ofreciendo anotarse y no vuelve a empezar", async () => {
    const m = await montarCelulares(red);
    const celular = m.celular();
    const pestana = await celular.abrir({ vieja: true });
    await pestana.anotarse("ana");
    expect(await m.dejarVolver(await m.quitar(celular))).toBe(204);
    await pestana.turno(30_000);
    expect(pestana.titulo()).toBe(SALISTE);
    await pestana.turno();
    expect(pestana.ofreceAnotarse()).toBe(true);
    for (let i = 0; i < 4; i++) await pestana.turno(30_000);
    expect(pestana.ofreceAnotarse()).toBe(true);
    await pestana.anotarse("ana");
    for (let i = 0; i < 4; i++) await pestana.turno(30_000);
    expect(pestana.titulo()).toMatch(ADENTRO);
    expect(m.enLaLista()).toBe(1);
  });

  it("la página de antes, cerrada justo después de leer que salió, ofrece anotarse al abrirla de nuevo", async () => {
    const m = await montarCelulares(red);
    const celular = m.celular();
    const deAntes = await celular.abrir({ vieja: true });
    await deAntes.anotarse("ana");
    deAntes.cerrar();
    expect(await m.dejarVolver(await m.quitar(celular))).toBe(204);
    const primera = await celular.abrir({ vieja: true });
    expect(primera.titulo()).toBe(SALISTE);
    primera.cerrar();
    vi.setSystemTime(Date.now() + 20 * 60_000);
    const segunda = await celular.abrir({ vieja: true });
    expect(segunda.ofreceAnotarse()).toBe(true);
  });

  it("dos pestañas de la página de antes: la que quedó escondida no se queda diciendo que está", async () => {
    const m = await montarCelulares(red);
    const celular = m.celular();
    const una = await celular.abrir({ vieja: true });
    await una.anotarse("ana");
    const otra = await celular.abrir({ vieja: true });
    otra.esconder();
    expect(await m.dejarVolver(await m.quitar(celular))).toBe(204);
    await una.turno(30_000);
    await una.turno();
    expect(una.ofreceAnotarse()).toBe(true);
    await otra.mirar();
    for (let i = 0; i < 2; i++) await otra.turno();
    expect(otra.ofreceAnotarse()).toBe(true);
  });
});
