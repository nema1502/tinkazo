// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dejarLoJusto } from "../../workers/sala/src/premio-siete-dias";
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
/** Lo que dice el celular que alguien dejó por otro, que pudo ser prestado. */
const SALIO_QUIEN = "Quien se anotó acá salió de la lista";
const GANO_QUIEN = "Quien se anotó acá ganó";
const SACAR = "No soy yo, sacar de este celular";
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

    it("al salir de la lista los dos lo dicen, y el motivo está solo en el celular donde entró último", async () => {
      const a = await enDos();
      await m.quitar(a.dos);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect([a.enUno.titulo(), a.enDos.titulo()]).toEqual([SALIO_QUIEN, SALISTE]);
      expect(a.enDos.seLee()).toContain("Motivo: no estás en el evento.");
      expect(a.enDos.seLee()).not.toContain("No soy yo");
      expect(a.enUno.seLee()).not.toMatch(/Motivo:|te sacó|en el evento/u);
      expect(a.enUno.seLee()).toContain("Si sos vos, mirá el motivo en el otro celular donde entraste.");
      const yo = async (c: Celular): Promise<unknown> => (await m.pedir("/yo?con=mira", { llave: c.llave() })).json();
      expect(await yo(a.uno)).toMatchObject({ anotada: false, quitada: "otro", mira: true });
      expect(await yo(a.dos)).toMatchObject({ anotada: false, quitada: "evento" });
      expect(await yo(a.dos)).not.toHaveProperty("mira");
      // Al recargar se pinta antes de preguntar, y dice lo mismo.
      a.enUno.cerrar();
      const otraVez = await a.uno.abrir();
      expect(otraVez.leidos.filter((t) => t !== "")).toEqual([SALIO_QUIEN]);
    });

    it("en el que le prestaron, su dueño toca No soy yo y se anota", async () => {
      const a = await enDos();
      await m.quitar(a.dos);
      await a.enUno.turno(30_000);
      await a.enUno.tocar(SACAR);
      // Quien salió de la lista no puede volver a entrar: la pregunta no lo promete.
      expect(a.enUno.barra()).toContain("¿Lo sacamos de este celular?");
      expect(a.enUno.barra()).not.toContain("puede volver a verlo");
      await a.enUno.tocar("Sí, sacar");
      a.enUno.cerrar();
      const suya = await a.uno.abrir();
      expect(suya.ofreceAnotarse()).toBe(true);
      await suya.anotarse("beto");
      for (let i = 0; i < 2; i++) await suya.turno();
      expect(suya.titulo()).toMatch(ADENTRO);
      await a.enDos.turno();
      expect(a.enDos.titulo()).toBe(SALISTE);
    });

    it("al dejarla volver, el celular que dejó no le habla a su dueño como si fuera ella", async () => {
      const a = await enDos();
      await quitarYDejarVolver(a.dos);
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect(a.enUno.seLee()).toContain("Quien se anotó acá puede volver a la lista. Si sos vos, anotate de nuevo.");
      expect(a.enUno.seLee()).not.toContain("Ya podés volver a la lista");
      expect(a.enDos.seLee()).toContain("Ya podés volver a la lista. Anotate de nuevo.");
      await m.poner("cerrada");
      await a.enUno.turno(30_000);
      await a.enDos.turno(30_000);
      expect([a.enUno.titulo(), a.enDos.titulo()]).toEqual([SALIO_QUIEN, SALISTE]);
      expect(a.enUno.seLee()).toContain("La lista cerró antes de que se anotara de nuevo.");
    });

    it("sacada y vuelta a anotar dos veces, los dos celulares se siguen enterando", async () => {
      const a = await enDos();
      for (let i = 0; i < 2; i++) {
        await quitarYDejarVolver(a.dos);
        await a.enUno.turno(30_000);
        await a.enDos.turno(30_000);
        expect([a.enUno.ofreceAnotarse(), a.enDos.ofreceAnotarse()]).toEqual([true, true]);
        await a.enDos.anotarse("ana");
        await a.enUno.turno(30_000);
        expect([a.enUno.titulo(), a.enDos.titulo()]).toEqual([expect.stringMatching(ADENTRO), expect.stringMatching(ADENTRO)]);
      }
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
    const yo = async (celular: Celular): Promise<unknown> => (await m.pedir("/yo?con=mira", { llave: celular.llave() })).json();

    it("si sacan a la última que se anotó ahí y la otra sigue en la lista, el celular sigue diciendo que está, y no si ganó", async () => {
      const compartido = m.celular();
      await altaEn(compartido, "ana");
      const { cuenta: deAna } = (await m.filaDe(compartido)) as { cuenta: string };
      const pestana = await compartido.abrir();
      expect(pestana.titulo()).toMatch(ADENTRO);
      await altaEn(compartido, "beto");
      const { n } = m.sql<{ n: number }>("SELECT n FROM equipos ORDER BY n DESC LIMIT 1")[0] as { n: number };
      expect((await m.pedir("/quitar", { n, motivo: "repetida" })).status).toBe(204);
      await pestana.turno(30_000);
      expect(pestana.titulo()).toMatch(ADENTRO);
      expect(await yo(compartido)).toMatchObject({ anotada: true });
      for (const k of ["quitada", "mira", "queda"]) expect(await yo(compartido)).not.toHaveProperty(k);
      await m.sortear(deAna);
      for (const k of ["quitada", "gano", "puesto", "codigo"]) expect(await yo(compartido)).not.toHaveProperty(k);
      await pestana.turno();
      expect(pestana.leidos).not.toContain(SALISTE);
    });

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

    it("si la otra estaba en la lista de antes y entró en ese celular después de que la sacaron", async () => {
      await altaEn(m.celular(), "beto");
      const compartido = m.celular();
      await altaEn(compartido, "ana");
      const deAna = await m.quitar(compartido);
      await altaEn(compartido, "beto");
      const deBeto = await m.quitar(compartido);
      expect(await m.dejarVolver(deAna)).toBe(204);
      for (let i = 0; i < 2; i++) {
        expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "evento" });
        expect(await yo(compartido)).not.toHaveProperty("volvio");
      }
      expect(await m.dejarVolver(deBeto)).toBe(204);
      expect(await yo(compartido)).toMatchObject({ anotada: false, volvio: true });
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

    describe("si la otra sigue en la lista con ese celular, y quien vuelve fue la última que lo usó", () => {
      let compartido: Celular;
      /** Ana se anota y después Beto, en el mismo celular. A Beto lo sacan y lo dejan volver. */
      beforeEach(async () => {
        compartido = m.celular();
        await altaEn(compartido, "ana");
        await altaEn(compartido, "beto");
        const { cuenta, n } = m.sql<{ cuenta: string; n: number }>("SELECT cuenta, n FROM equipos ORDER BY n DESC LIMIT 1")[0] as { cuenta: string; n: number };
        expect((await m.pedir("/quitar", { n, motivo: "evento" })).status).toBe(204);
        expect(await m.dejarVolver(cuenta)).toBe(204);
      });

      it("el celular le ofrece anotarse, y al hacerlo están los dos", async () => {
        expect(await yo(compartido)).toMatchObject({ anotada: false, volvio: true });
        const pestana = await compartido.abrir();
        expect(pestana.ofreceAnotarse()).toBe(true);
        await pestana.anotarse("beto");
        await pestana.turno(30_000);
        expect(pestana.titulo()).toMatch(ADENTRO);
        expect(m.enLaLista()).toBe(2);
      });

      it("si la otra entra después en otro celular, ese sigue siendo de quien vuelve", async () => {
        await altaEn(m.celular(), "ana");
        expect(await yo(compartido)).toMatchObject({ anotada: false, volvio: true });
      });

      it("si él se anota en otro, este dice que está, y no dice el resultado de ninguno de los dos", async () => {
        const suyo = m.celular();
        await altaEn(suyo, "beto");
        expect(await yo(compartido)).toMatchObject({ anotada: true, mira: true });
        await m.sortear((await m.filaDe(suyo))?.cuenta as string);
        for (const k of ["gano", "puesto", "codigo"]) expect(await yo(compartido)).not.toHaveProperty(k);
      });

      it.each(["con conexión", "sin conexión"])("si la lista cierra antes y la otra toca No soy yo %s, el celular vuelve a ser el suyo, con su código", async (como) => {
        const deAna = (await m.filaDe(compartido))?.cuenta as string;
        await m.poner("cerrada");
        const pestana = await compartido.abrir();
        expect(pestana.titulo()).toBe(SALIO_QUIEN);
        expect(await yo(compartido)).toMatchObject({ mira: true, queda: true });
        const llave = compartido.llave();
        m.sinRed = como === "sin conexión";
        await pestana.tocar(SACAR);
        await pestana.tocar("Sí, sacar");
        pestana.cerrar();
        m.sinRed = false;
        expect(compartido.llave()).toBe(llave);
        const suya = await compartido.abrir();
        expect(suya.leidos.filter((t) => t !== "")).toEqual([expect.stringMatching(ADENTRO)]);
        await m.sortear(deAna);
        await suya.turno();
        expect(suya.titulo()).toBe("Ganaste");
        expect(await yo(compartido)).toMatchObject({ gano: true, codigo: expect.stringMatching(/^\d{4}$/u) as unknown });
      });

      it("si él se anota en otro y la otra toca No soy yo, el celular vuelve a ser el suyo", async () => {
        const suyo = m.celular();
        await altaEn(suyo, "beto");
        await m.poner("cerrada");
        const llave = compartido.llave();
        const pestana = await compartido.abrir();
        expect(await yo(compartido)).toMatchObject({ anotada: true, mira: true, queda: true });
        await pestana.tocar(SACAR);
        await pestana.tocar("Sí, sacar");
        pestana.cerrar();
        expect(compartido.llave()).toBe(llave);
        expect(await yo(compartido)).toMatchObject({ anotada: true });
        expect(await yo(compartido)).not.toHaveProperty("mira");
        expect(await yo(suyo)).toMatchObject({ anotada: true });
      });

      it("si la lista cierra antes, dice que quien se anotó ahí salió, a cualquiera de las dos, y no si ganó la otra", async () => {
        const deAna = (await m.filaDe(compartido))?.cuenta as string;
        await m.poner("cerrada");
        expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "otro", tarde: true, mira: true });
        expect((await compartido.abrir()).titulo()).toBe(SALIO_QUIEN);
        await m.sortear(deAna);
        expect(await yo(compartido)).toMatchObject({ anotada: false });
        for (const k of ["gano", "puesto", "codigo"]) expect(await yo(compartido)).not.toHaveProperty(k);
        // Tampoco cuando la sala borra lo demás y la fila de la que ganó queda sola. Con premio en mano se borra entera.
        if (!("PREMIO_DE_LA_PERSONA" in variables)) return;
        dejarLoJusto(m.sql, [deAna]);
        expect(await yo(compartido)).toMatchObject({ anotada: false });
        expect(await yo(compartido)).not.toHaveProperty("codigo");
      });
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

  it("con el reloj del celular adelantado también se puede anotar: que la lista cerró lo dice la sala", async () => {
    const celular = m.celular();
    const pestana = await celular.abrir({ adelanto: 7 * HORA });
    await pestana.anotarse("ana");
    await quitarYDejarVolver(celular);
    for (let i = 0; i < 2; i++) {
      await pestana.turno(30_000);
      expect(pestana.ofreceAnotarse()).toBe(true);
      expect(pestana.seLee()).not.toContain("La lista cerró");
    }
    expect(pestana.leidos).not.toContain(SALISTE);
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

    it("lo festeja el suyo, con el código. El que dejó lo dice sin hablarle a su dueño, ninguno antes que el resultado", async () => {
      await (await m.celular().abrir()).anotarse("beto");
      expect(m.enLaLista()).toBe(2);
      await m.poner("cerrada");
      for (const p of [enUno, enDos]) {
        await p.turno(30_000);
        expect(p.seLee()).not.toMatch(/Ganaste|Quien se anotó acá ganó/u);
      }
      await m.sortear(linea);
      await enUno.turno();
      await enDos.turno();
      expect([enUno.titulo(), enDos.titulo()]).toEqual([GANO_QUIEN, "Ganaste"]);
      const yo = async (c: Celular): Promise<unknown> => (await m.pedir("/yo?con=mira", { llave: c.llave() })).json();
      const { codigo: suCodigo, puesto: _p, visto: _v, ...loDeLosDos } = (await yo(dos)) as Record<string, unknown>;
      expect(suCodigo).toMatch(/^\d{4}$/u);
      expect(await yo(uno)).toEqual({ ...loDeLosDos, gano: true, mira: true });
      expect(codigo(enDos)).toBe(suCodigo);
      expect(enDos.seLee()).not.toContain("Verlo acá");
      expect(codigo(enUno)).toBeUndefined();
      // Dónde está el código se lee desde el primer momento. Donde se puede entrar ahí mismo, la barra ocupa su lugar después del anuncio.
      const DONDE = "Si sos vos, tu código está en el otro celular donde entraste. Si no lo tenés, preguntá en el stand.";
      expect(enUno.seLee()).toContain(DONDE);
      expect(enUno.barra()).not.toContain("Entrá con la misma cuenta");
      expect(enUno.seLee()).not.toMatch(/Ganaste|mostrale esta pantalla|Verlo acá/u);
      // Pasado el anuncio, al abrir la página de nuevo ya está la barra, y nunca las dos cosas.
      vi.setSystemTime(Date.now() + 5 * 60_000);
      const despues = await uno.abrir();
      expect(despues.titulo()).toBe(GANO_QUIEN);
      const hayBarra = nombre === "con premio en dólares";
      expect(despues.barra().includes("Entrá con la misma cuenta")).toBe(hayBarra);
      expect(despues.seLee().includes(DONDE)).toBe(!hayBarra);
    });

    it("si la barra no llega a bajar, la línea que dice dónde está el código se queda", async () => {
      await m.sortear(linea);
      await enUno.turno();
      enUno.cerrar();
      vi.setSystemTime(Date.now() + 5 * 60_000);
      vi.doMock("../campana/volver-con-google", () => {
        throw new TypeError("Failed to fetch dynamically imported module");
      });
      try {
        const sinBarra = await uno.abrir();
        await sinBarra.turno();
        expect(sinBarra.titulo()).toBe(GANO_QUIEN);
        expect(sinBarra.barra()).not.toContain("Entrá con la misma cuenta");
        expect(sinBarra.seLee()).toContain("Si sos vos, tu código está en el otro celular donde entraste.");
        sinBarra.cerrar();
      } finally {
        vi.doUnmock("../campana/volver-con-google");
      }
    });

    it("el que dejó no recuerda nada de eso: al recargar dice lo que la sala conteste, y nunca Ganaste", async () => {
      await m.sortear(linea);
      for (let i = 0; i < 3; i++) await enUno.turno();
      enUno.cerrar();
      expect([...Array(uno.almacen.length).keys()].map((i) => uno.almacen.getItem(uno.almacen.key(i) ?? "")).join(" ")).not.toContain("gano");
      const otra = await uno.abrir();
      expect(otra.leidos.filter((t) => t !== "")).toEqual([GANO_QUIEN]);
      // Sin el anuncio de por medio, su dueño lo saca de ahí, y la sala lo olvida apenas se vuelve a abrir.
      vi.setSystemTime(Date.now() + 5 * 60_000);
      const despues = await uno.abrir();
      const suya = uno.llave();
      await despues.tocar(SACAR);
      // Donde no se puede volver a entrar, la pregunta no lo promete.
      expect(despues.barra()).toContain("¿Lo sacamos de este celular?");
      expect(despues.barra().includes("Quien se anotó puede volver a verlo entrando con su cuenta.")).toBe(nombre !== "con premio en mano");
      await despues.tocar("Sí, sacar");
      despues.cerrar();
      expect(uno.llave()).not.toBe(suya);
      expect((await uno.abrir()).seLee()).not.toMatch(/Ganaste|Quien se anotó acá ganó/u);
      expect(await (await m.pedir("/yo?con=mira", { llave: suya })).json()).toMatchObject({ anotada: false });
      // El de ella no cambia.
      await enDos.turno();
      expect(codigo(enDos)).toMatch(/^\d{4}$/u);
    });

    it("sin conexión, No soy yo se avisa la próxima vez que la sala contesta", async () => {
      await enUno.turno(30_000);
      await m.poner("cerrada");
      await enUno.turno(30_000);
      const suya = uno.llave();
      m.sinRed = true;
      await enUno.tocar(SACAR);
      await enUno.tocar("Sí, sacar");
      enUno.cerrar();
      (await uno.abrir()).cerrar();
      const yo = async (): Promise<unknown> => (await m.pedir("/yo?con=mira", { llave: suya })).json();
      expect(await yo()).toMatchObject({ anotada: true, mira: true });
      m.sinRed = false;
      await uno.abrir();
      expect(await yo()).toMatchObject({ anotada: false });
      expect(await yo()).not.toHaveProperty("mira");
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
      if (nombre === "con premio en mano") return expect(pestana.barra()).toBe(SACAR);
      expect(pestana.barra()).toContain("¿Te anotaste? Entrá con la misma cuenta y mirá lo tuyo.");
      expect(pestana.barra()).toContain(SACAR);
      // No soy yo va debajo de la barra: adentro, en un celular chico tapaba el botón de la pantalla.
      expect(document.querySelector(".cmp-volver-abajo")?.textContent).not.toContain(SACAR);
      await pestana.entrarConGoogle("dani");
      pestana.cerrar();
      const despues = await uno.abrir();
      expect(despues.titulo()).toBe("Ganaste");
      await despues.tocar("Verlo acá");
      expect(codigo(despues)).toMatch(/^\d{4}$/u);
    });

    it("quien salió, volvió y se anotó en otro tampoco deja el código en los de antes", async () => {
      expect(await m.dejarVolver(await m.quitar(dos))).toBe(204);
      const tres = m.celular();
      await (await tres.abrir()).anotarse("dani");
      await m.sortear((await m.filaDe(tres))?.cuenta as string);
      for (const c of [uno, dos]) {
        const yo = (await (await m.pedir("/yo?con=mira", { llave: c.llave() })).json()) as Record<string, unknown>;
        expect(yo).toMatchObject({ anotada: true, gano: true });
        expect(yo).not.toHaveProperty("codigo");
      }
    });

    it("el personaje se elige donde entró último, y los dos la dibujan igual", async () => {
      const personaje = (c: Celular, mas: Record<string, unknown> = {}, direccion = "?con=mira"): Promise<Response> =>
        m.mundo.pedir(`/v1/sala/${m.sala.id}/personaje${direccion}`, { cuerpo: { llave: c.llave(), ...mas } });
      expect((await personaje(uno, { p: "15" })).status).toBe(404);
      expect((await personaje(dos, { p: "12" })).status).toBe(204);
      const [a, b] = await Promise.all([uno, dos].map(async (c) => (await personaje(c)).json() as Promise<{ p: string; d: string }>));
      expect(a).toMatchObject({ p: "12" });
      // El que dejó atrás también sabe su nombre, para dibujarla, y que acá no se elige.
      expect(a).toEqual({ ...b, mira: true });
      expect(b).not.toHaveProperty("mira");
      // La página publicada antes ofrecería elegir sin que llegue a la sala: a esa se le contesta como siempre.
      expect((await personaje(uno, {}, "")).status).toBe(404);
      expect((await personaje(dos, {}, "")).status).toBe(200);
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

    it("volver a entrar en el primero lo hace el suyo otra vez", async () => {
      await enUno.turno(30_000);
      const otra = await uno.abrir();
      expect(otra.titulo()).toMatch(ADENTRO);
      await m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba("dani"), d: "A".repeat(60), llave: uno.llave() } });
      await m.sortear(linea);
      await enUno.turno();
      await enDos.turno();
      expect([enUno.titulo(), enDos.titulo()]).toEqual(["Ganaste", GANO_QUIEN]);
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
        expect(p.titulo()).toBe(p === enDos ? SALISTE : SALIO_QUIEN);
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

it("si el QR ya cambió cuando la dejan volver, lee que no está en la lista y qué hacer", async () => {
  const m = await montarCelulares(red, {}, { PASE: "1" });
  const NO_ESTAS = "Todavía no estás en la lista. Escaneá el QR del stand para anotarte de nuevo.";
  const [uno, dos] = [m.celular(), m.celular()];
  const pase = await m.paseDeAhora();
  const enUno = await uno.abrir({ pase });
  await enUno.anotarse("ana");
  const enDos = await dos.abrir({ pase });
  await enDos.anotarse("ana");
  expect(enDos.titulo()).toMatch(ADENTRO);
  vi.setSystemTime(Date.now() + 20 * 60_000);
  expect(await m.dejarVolver(await m.quitar(dos))).toBe(204);
  await enUno.turno();
  await enDos.turno();
  expect(enDos.seLee()).toContain(NO_ESTAS);
  expect(enUno.seLee()).toContain("Quien se anotó acá todavía no está en la lista. Para anotarte, escaneá el QR del stand.");
  enDos.cerrar();
  expect((await dos.abrir({ pase })).seLee()).toContain(NO_ESTAS);
  const conElDeAhora = await dos.abrir({ pase: await m.paseDeAhora() });
  await conElDeAhora.anotarse("ana");
  expect(conElDeAhora.titulo()).toMatch(ADENTRO);
  // A quien llega por primera vez con un QR viejo se le dice lo de siempre.
  expect((await m.celular().abrir({ pase })).seLee()).toContain("Este QR ya cambió.");
});

describe("quien entra en otro celular con la lista ya cerrada", () => {
  const [, cambios, variables, delSitio] = CAMPANAS[1];
  let m: Mundo;
  beforeEach(async () => {
    m = await montarCelulares(red, { ...cambios, cierra_ms: AHORA + 6 * HORA, sorteo_ms: AHORA + 7 * HORA }, { ...variables }, { ...delSitio });
  });
  const altaEn = (celular: Celular, usuario: string): Promise<Response> =>
    m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/alta`, { cuerpo: { google: sesionDePrueba(usuario), d: "A".repeat(60), llave: celular.llave() } });
  const yo = async (celular: Celular): Promise<Record<string, unknown>> => (await (await m.pedir("/yo?con=mira", { llave: celular.llave() })).json()) as Record<string, unknown>;
  const CODIGO = expect.stringMatching(/^\d{4}$/u) as unknown;

  it("el código sigue en el celular donde se anotó, y en los demás donde entró se ve con un toque", async () => {
    const [uno, dos, tres] = [m.celular(), m.celular(), m.celular()];
    const enUno = await uno.abrir();
    await enUno.anotarse("ana");
    const linea = (await m.filaDe(uno))?.cuenta as string;
    await m.poner("cerrada");
    for (const c of [dos, tres]) {
      const pestana = await c.abrir();
      await pestana.entrarConGoogle("ana");
      pestana.cerrar();
    }
    await m.sortear(linea);
    // Entrar en otro con el sorteo hecho tampoco se lo saca a ninguno.
    const cuatro = m.celular();
    expect((await altaEn(cuatro, "ana")).status).toBe(200);
    const suyo = (await yo(uno)).codigo as string;
    expect(suyo).toEqual(CODIGO);
    for (const c of [uno, dos, tres, cuatro]) {
      const r = await yo(c);
      expect(r).toMatchObject({ anotada: true, gano: true, puesto: 0, codigo: suyo });
      expect(r).not.toHaveProperty("mira");
    }
    await enUno.turno();
    expect(enUno.seLee().replaceAll(" ", "")).toContain(suyo);
    expect(enUno.seLee()).not.toContain("Verlo acá");
    const enDos = await dos.abrir();
    expect(enDos.titulo()).toBe("Ganaste");
    expect(enDos.seLee()).toContain("Tu código está guardado. Si este celular es tuyo, miralo acá.");
    for (let i = 0; i < 13; i++) await enDos.turno();
    expect(enDos.seLee().replaceAll(" ", "")).not.toContain(suyo);
    expect(enDos.seLee()).not.toContain("Probar de nuevo");
    await enDos.tocar("Verlo acá");
    expect(enDos.seLee().replaceAll(" ", "")).toContain(suyo);
    expect(enDos.seLee()).not.toMatch(/Verlo acá|Tu código está guardado/u);
    await enUno.turno();
    expect(enUno.seLee().replaceAll(" ", "")).toContain(suyo);
  });

  it("si la sala termina con Ganaste a la vista, el código sigue sin verse hasta que se pide", async () => {
    const [uno, dos] = [m.celular(), m.celular()];
    await altaEn(uno, "ana");
    const linea = (await m.filaDe(uno))?.cuenta as string;
    await m.poner("cerrada");
    const entra = await dos.abrir();
    await entra.entrarConGoogle("ana");
    entra.cerrar();
    await m.sortear(linea);
    const suyo = (await yo(uno)).codigo as string;
    const enDos = await dos.abrir();
    await enDos.turno();
    expect(enDos.seLee()).toContain("Verlo acá");
    expect((await m.mundo.pedir(`/v1/sala/${m.sala.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${m.sala.token}` } })).ok).toBe(true);
    await enDos.turno();
    expect(enDos.titulo()).toBe("Ganaste");
    expect(enDos.seLee()).toContain("Este sorteo ya terminó.");
    expect(enDos.seLee().replaceAll(" ", "")).not.toContain(suyo);
    await enDos.tocar("Verlo acá");
    expect(enDos.seLee().replaceAll(" ", "")).toContain(suyo);
    expect(enDos.seLee()).not.toContain("Verlo acá");
  });

  it("si entró en uno prestado y lo saca de ahí, el suyo sigue con el código, y el prestado vuelve a ser de su dueño", async () => {
    const [uno, prestado] = [m.celular(), m.celular()];
    await altaEn(uno, "ana");
    const linea = (await m.filaDe(uno))?.cuenta as string;
    const deBeto = await prestado.abrir();
    await deBeto.anotarse("beto");
    deBeto.cerrar();
    const laDeBeto = prestado.llave();
    await m.sortear(linea);
    (await prestado.abrir()).cerrar();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    const pestana = await prestado.abrir();
    await pestana.tocar("No soy yo");
    await pestana.entrarConGoogle("ana");
    pestana.cerrar();
    const laDeAna = prestado.llave();
    const comoAna = await prestado.abrir();
    expect(comoAna.titulo()).toBe("Ganaste");
    await comoAna.tocar(SACAR);
    await comoAna.tocar("Sí, sacar");
    comoAna.cerrar();
    expect(prestado.llave()).toBe(laDeBeto);
    expect((await prestado.abrir()).titulo()).toBe("Salió otra persona.");
    // La sala olvidó de quién era la llave de Ana en ese celular.
    expect(await (await m.pedir("/yo?con=mira", { llave: laDeAna })).json()).toMatchObject({ anotada: false });
    expect(await yo(uno)).toMatchObject({ gano: true, codigo: CODIGO });
  });

  it("si en el primero se había anotado también otra persona, ese no queda a nombre de ninguna", async () => {
    const [uno, dos] = [m.celular(), m.celular()];
    await altaEn(uno, "ana");
    const linea = (await m.filaDe(uno))?.cuenta as string;
    await altaEn(uno, "beto");
    await m.poner("cerrada");
    await altaEn(dos, "ana");
    await m.sortear(linea);
    for (const k of ["gano", "puesto", "codigo"]) expect(await yo(uno)).not.toHaveProperty(k);
    expect(await yo(dos)).toMatchObject({ gano: true, codigo: CODIGO });
  });

  it("si después la sacan, el motivo lo lee donde se anotó, y el otro, que pudo ser prestado, no le habla a su dueño", async () => {
    const [uno, dos] = [m.celular(), m.celular()];
    await altaEn(uno, "ana");
    await m.poner("cerrada");
    await altaEn(dos, "ana");
    await m.quitar(uno);
    expect(await yo(uno)).toMatchObject({ anotada: false, quitada: "evento" });
    expect(await yo(uno)).not.toHaveProperty("mira");
    expect(await yo(dos)).toMatchObject({ anotada: false, quitada: "otro", mira: true });
    const pestana = await dos.abrir();
    expect(pestana.titulo()).toBe(SALIO_QUIEN);
    expect(pestana.seLee()).not.toMatch(/Motivo:|te sacó|en el evento/u);
    expect(pestana.seLee()).toContain("No soy yo");
  });

  it("si se vuelve a abrir la lista, la sacan y la dejan volver, la página de antes también termina ofreciendo anotarse ahí", async () => {
    const [uno, dos] = [m.celular(), m.celular()];
    await altaEn(uno, "ana");
    await m.poner("cerrada");
    expect((await altaEn(dos, "ana")).status).toBe(200);
    expect(await m.poner("abierta", { cierraMs: AHORA + 6 * HORA })).toBe(204);
    expect(await m.dejarVolver(await m.quitar(uno))).toBe(204);
    expect(await yo(dos)).toMatchObject({ anotada: false, volvio: true, quitada: "otro", mira: true });
    vi.setSystemTime(Date.now() + 15_000);
    for (let i = 0; i < 2; i++) {
      // Dentro de los diez segundos de empezar de nuevo, contesta lo mismo.
      expect(await yo(dos)).toMatchObject({ anotada: false, volvio: true, mira: true });
      expect(await yo(dos)).not.toHaveProperty("quitada");
    }
    // Y se anota ahí, una sola vez.
    expect((await altaEn(dos, "ana")).status).toBe(201);
    expect(await yo(dos)).toMatchObject({ anotada: true });
    expect(await yo(dos)).not.toHaveProperty("mira");
    expect(m.enLaLista()).toBe(1);
  });

  it("en un celular compartido, si se vuelve a abrir la lista y lo sacan, la vuelta de la otra no tapa su salida", async () => {
    const [suyo, compartido] = [m.celular(), m.celular()];
    await altaEn(suyo, "beto");
    await altaEn(compartido, "ana");
    const deAna = await m.quitar(compartido);
    await m.poner("cerrada");
    expect((await altaEn(compartido, "beto")).status).toBe(200);
    expect(await m.poner("abierta", { cierraMs: AHORA + 6 * HORA })).toBe(204);
    await m.quitar(suyo);
    expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "otro", mira: true });
    expect(await m.dejarVolver(deAna)).toBe(204);
    for (let i = 0; i < 2; i++) {
      expect(await yo(compartido)).toMatchObject({ anotada: false, quitada: "otro", mira: true });
      expect(await yo(compartido)).not.toHaveProperty("volvio");
    }
  });
});

describe("lo que ya está andando cuando esto se publica", () => {
  it("la página de antes, en el celular que dejó por otro, no dice Ganaste ni manda al stand a mostrarla: ve que el sorteo ya se hizo", async () => {
    const m = await montarCelulares(red);
    const [uno, dos] = [m.celular(), m.celular()];
    const enUno = await uno.abrir({ vieja: true });
    await enUno.anotarse("ana");
    await (await dos.abrir()).anotarse("ana");
    await enUno.turno(30_000);
    expect(enUno.titulo()).toMatch(ADENTRO);
    await m.sortear((await m.filaDe(dos))?.cuenta as string);
    await enUno.turno();
    expect(enUno.seLee()).not.toMatch(/Ganaste|mostrale esta pantalla/u);
    const yo = async (direccion: string): Promise<unknown> => (await m.pedir(direccion, { llave: uno.llave() })).json();
    expect(await yo("/yo")).toMatchObject({ anotada: false, fase: "sorteada" });
    for (const k of ["gano", "puesto", "codigo"]) expect(await yo("/yo")).not.toHaveProperty(k);
    expect(await yo("/yo?con=mira")).toMatchObject({ anotada: true, gano: true, mira: true });
  });

  it("la página de antes, en el celular que dejó por otro, no le dice a quien lo tenga que quien organiza lo sacó", async () => {
    const m = await montarCelulares(red);
    const [uno, dos] = [m.celular(), m.celular()];
    const enUno = await uno.abrir({ vieja: true });
    await enUno.anotarse("ana");
    await (await dos.abrir()).anotarse("ana");
    await m.quitar(dos);
    for (let i = 0; i < 2; i++) await enUno.turno(30_000);
    expect(enUno.leidos).not.toContain(SALISTE);
    expect(enUno.seLee()).not.toMatch(/te sacó|Motivo:/u);
    const yo: unknown = await (await m.pedir("/yo", { llave: uno.llave() })).json();
    expect(yo).toMatchObject({ anotada: false });
    for (const k of ["quitada", "mira"]) expect(yo).not.toHaveProperty(k);
  });

  it("una sala creada antes, sin las tablas nuevas, atiende a quien vuelve y a quien tiene dos celulares", async () => {
    const m = await montarCelulares(red);
    const [uno, dos] = [m.celular(), m.celular()];
    const enUno = await uno.abrir();
    await enUno.anotarse("ana");
    for (const tabla of ["campana_celulares", "campana_quitadas_nombres"]) m.sql(`DROP TABLE IF EXISTS ${tabla}`);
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
    expect([enUno.titulo(), enDos.titulo()]).toEqual(["Ganaste", GANO_QUIEN]);
  });

  it("una sala creada antes: quien salió cuando no se recordaban los celulares, y vuelve después, también se entera", async () => {
    const m = await montarCelulares(red);
    const celular = m.celular();
    const pestana = await celular.abrir();
    await pestana.anotarse("ana");
    const linea = await m.quitar(celular);
    m.sql("DROP TABLE campana_celulares");
    expect(await m.dejarVolver(linea)).toBe(204);
    await pestana.turno(30_000);
    expect(pestana.ofreceAnotarse()).toBe(true);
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
