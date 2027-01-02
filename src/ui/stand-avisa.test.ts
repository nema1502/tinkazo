// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Sala } from "../sala/cliente";

/** Lo que la pantalla del stand les dice a los celulares. La sala es de mentira y contesta lo que cada prueba pide. */
const h = vi.hoisted(() => ({ app: { frozen: null as null | { names: string[] }, drawn: null as null | { winners: number[] } }, contesta: vi.fn(async (): Promise<boolean | "no-existe"> => true), dijo: [] as Record<string, unknown>[] }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("../sala/cifra", () => ({ cifrarNombre: async (_: string, x: string) => x }));
vi.mock("../sala/cliente", () => ({
  anunciarEnSala: async (_: Sala, a: string) => {
    const r = await h.contesta();
    if (r === true) h.dijo.push(JSON.parse(a) as Record<string, unknown>);
    return r;
  },
}));

import { avisarMomento } from "./show/momentos";
import { avisarALosCelulares, type AvisaALosCelulares, type DelCelular } from "./stand-avisa";

const SALA: Sala = { id: "AbCd1234", token: "T".repeat(22), clave: "A".repeat(22), vence: 9e15, servicio: "https://sala.test" };
let avisa: AvisaALosCelulares | null = null, desde = 0;
const quitados = new Set<number>();
const gente: DelCelular[] = [];
const empezar = (): void => void (avisa = avisarALosCelulares(SALA, { quienes: () => gente, quitados: () => quitados, desde: () => desde }));
const paso = async (ms = 0): Promise<void> => {
  document.dispatchEvent(new CustomEvent("tinkazo:paso"));
  await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  document.body.innerHTML = '<div id="winner-box" style="display: none"></div>';
  h.app.frozen = h.app.drawn = null;
  h.contesta.mockReset().mockResolvedValue(true);
  h.dijo.length = 0;
  desde = 0;
  quitados.clear();
  gente.splice(0, gente.length, { n: 1, nombre: "Ana", puesta: true }, { n: 2, nombre: "Beto", puesta: true });
  avisarMomento("fuera");
});
afterEach(() => {
  avisa?.parar();
  vi.useRealTimers();
});

describe("lo que los celulares del stand saben de la ronda", () => {
  it("al empezar dice con quiénes, y quién salió recién cuando la pantalla ya lo mostró", async () => {
    empezar();
    await paso();
    expect(h.dijo).toEqual([]);
    h.app.frozen = { names: ["Ana", "Beto", "Nora a mano"] };
    await paso();
    // Quien llega con la ronda andando no entra en ella.
    gente.push({ n: 3, nombre: "Carla", puesta: false });
    h.app.drawn = { winners: [1] };
    for (const m of ["entra", "corre"] as const) avisarMomento(m);
    await paso();
    expect(h.dijo).toEqual([{ e: "corre", van: [1, 2] }]);
    // El golpe es antes del cartel: todavía no.
    avisarMomento("golpe", { nombres: ["Beto"] });
    await paso();
    expect(h.dijo).toHaveLength(1);
    avisarMomento("ganaron", { nombres: ["Beto"] });
    await paso();
    expect(h.dijo.slice(1)).toEqual([{ e: "salio", van: [1, 2], salen: [2], dicen: ["Beto"], k: 1 }]);
  });

  it("mientras no se sumó ningún celular solo dice que hay una ronda en marcha: los nombres escritos a mano no salen de la pantalla", async () => {
    gente.length = 0;
    empezar();
    h.app.frozen = { names: ["Nora a mano", "Beto a mano"] };
    await paso();
    h.app.drawn = { winners: [0] };
    // El primero que se suma en este rato lee que entra en la que sigue, y no que ya está en la ronda.
    expect(h.dijo).toEqual([{ e: "corre", van: [] }]);
    avisarMomento("gano");
    await paso();
    expect(h.dijo.slice(1)).toEqual([{ e: "espera", van: [] }]);
    // Se suma alguien después: ahí sí, para que sepa que entra en la que sigue.
    gente.push({ n: 1, nombre: "Ana", puesta: false });
    await paso();
    expect(h.dijo.slice(2)).toEqual([{ e: "salio", van: [], salen: [], dicen: ["Nora a mano"], k: 1 }]);
  });

  it("sin nadie sumado y sin ronda no manda nada", async () => {
    gente.length = 0;
    empezar();
    await paso();
    expect(h.contesta).not.toHaveBeenCalled();
  });

  it("a quien borraron de la lista a mano se lo dice sin esperar a la ronda que sigue, y con la lista cerrada vale esa lista", async () => {
    empezar();
    gente[1] = { n: 2, nombre: "Beto", puesta: true, borrada: true };
    await paso();
    expect(h.dijo).toEqual([{ e: "espera", van: [], no: [2] }]);
    h.app.frozen = { names: ["Ana", "Beto"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1, 2] });
  });

  it("si al único que se sumó lo quitaron, su celular igual se entera", async () => {
    gente.length = 0;
    quitados.add(1);
    empezar();
    await paso();
    expect(h.dijo).toEqual([{ e: "espera", van: [], no: [1] }]);
  });

  it("si salen varios espera a que estén todos, y dice también a quien se escribió a mano", async () => {
    empezar();
    h.app.frozen = { names: ["Ana", "Beto", "Nora Quispe Mamani"] };
    h.app.drawn = { winners: [2, 0] };
    avisarMomento("golpe", { nombres: ["Nora Quispe Mamani"] });
    await paso();
    expect(h.dijo.at(-1)?.e).toBe("corre");
    avisarMomento("ganaron");
    await paso();
    // Varios juntos van con su primer nombre y su primer apellido.
    expect(h.dijo.at(-1)).toEqual({ e: "salio", van: [1, 2], salen: [1], dicen: ["Nora Quispe", "Ana"], k: 2 });
  });

  it("los nombres de quienes salieron se acortan mirando la lista entera: nadie que no salió lee el suyo", async () => {
    empezar();
    h.app.frozen = { names: ["María José Flores", "Ana", "María Elena Flores", "Juan Carlos Paz"] };
    h.app.drawn = { winners: [0, 3] };
    avisarMomento("ganaron");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ dicen: ["María José Flores", "Juan Paz"], k: 2 });
  });

  it("a quien se llama igual que alguien escrito a mano se lo dice, y si sale ese nombre no le dice que salió él", async () => {
    gente[1] = { n: 2, nombre: "Beto", puesta: true, aMano: true };
    empezar();
    await paso();
    expect(h.dijo).toEqual([{ e: "espera", van: [], igual: [2] }]);
    h.app.frozen = { names: ["Ana", "Beto"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1, 2], igual: [2] });
    h.app.drawn = { winners: [1, 0] };
    avisarMomento("ganaron");
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "salio", van: [1, 2], salen: [1], quizas: [2], dicen: ["Beto", "Ana"], k: 2, igual: [2] });
  });

  it("sin el show vale el resultado en la página", async () => {
    empezar();
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    await paso();
    expect(h.dijo.at(-1)?.e).toBe("corre");
    document.getElementById("winner-box")!.style.display = "block";
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ e: "salio", salen: [1] });
  });

  it("entre una ronda y la otra queda el último resultado, y la que sigue suma a quien esperaba", async () => {
    empezar();
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso();
    h.app.frozen = h.app.drawn = null;
    avisarMomento("fuera");
    await paso();
    expect(h.dijo).toHaveLength(1);
    gente.push({ n: 3, nombre: "Carla", puesta: true });
    h.app.frozen = { names: ["Ana", "Beto", "Carla"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1, 2, 3] });
  });

  it("el cartel de la ronda anterior no adelanta el resultado de la que sigue", async () => {
    empezar();
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso();
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [1] };
    await paso();
    expect(h.dijo.at(-1)?.e).toBe("corre");
    avisarMomento("gano");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ e: "salio", salen: [2] });
  });

  it("si se vuelve a la lista antes de que salga alguien, o se recarga la pantalla a la mitad, esa ronda no fue", async () => {
    empezar();
    h.app.frozen = { names: ["Ana", "Beto"] };
    await paso();
    h.app.frozen = null;
    await paso();
    expect(h.dijo.map((x) => x.e)).toEqual(["corre", "espera"]);
    h.app.frozen = { names: ["Ana", "Beto"] };
    await paso();
    avisa?.parar();
    h.app.frozen = null;
    empezar();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dijo.map((x) => x.e)).toEqual(["corre", "espera", "corre", "espera"]);
  });

  it("con gente nueva dice desde qué número cuenta", async () => {
    empezar();
    desde = 3;
    avisa?.alDia();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dijo).toEqual([{ e: "espera", van: [], desde: 3 }]);
  });

  it("dice quiénes no están en la lista: los que esperan revisión, los quitados y los que se borraron a mano", async () => {
    empezar();
    gente.push({ n: 3, nombre: "Palabra fea", puesta: false, revisar: true });
    quitados.add(4);
    avisa?.alDia();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dijo).toEqual([{ e: "espera", van: [], no: [3, 4] }]);
    // Empieza la ronda sin Beto, que quien atiende borró del cuadro. Carla llega después: no está en ningún lado y entra en la que sigue.
    h.app.frozen = { names: ["Ana", "Nora"] };
    await paso();
    gente.push({ n: 5, nombre: "Carla", puesta: false });
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1], no: [2, 3, 4] });
    expect(h.dijo).toHaveLength(2);
    // Los números de una gente anterior no viajan.
    desde = 4;
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ no: [4], desde: 4 });
  });

  it("a quien le corrigieron el renglón a mano no se le dice que no está: con una tilde, el apellido que faltaba o una letra corregida es él", async () => {
    gente.splice(0, gente.length, { n: 1, nombre: "jose quispe", puesta: true, renglon: "José Quispe" }, { n: 2, nombre: "Beto", puesta: true, renglon: "Beto Rojas" }, { n: 3, nombre: "Jaun", puesta: true, renglon: "Juan" }, { n: 4, nombre: "Carla Paz", puesta: true });
    empezar();
    h.app.frozen = { names: ["José Quispe", "Beto Rojas", "Juan", "Nora"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1, 2, 3], no: [4] });
    h.app.drawn = { winners: [0, 1] };
    avisarMomento("ganaron");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ salen: [1, 2], dicen: ["José Quispe", "Beto Rojas"] });
    expect(h.dijo.at(-1)).not.toHaveProperty("quizas");
  });

  it("a quien borraron no se le dice que juega ni que salió porque otra persona se llame parecido", async () => {
    gente.splice(0, gente.length, { n: 1, nombre: "Juan", puesta: true }, { n: 2, nombre: "Rosa Mamani", puesta: true }, { n: 3, nombre: "Ana", puesta: true, renglon: "Ana" });
    empezar();
    // Juana y Nora Mamani se escribieron a mano.
    h.app.frozen = { names: ["Juana", "Nora Mamani", "Ana"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [3], no: [1, 2] });
    h.app.drawn = { winners: [0, 1] };
    avisarMomento("ganaron");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ e: "salio", van: [3], salen: [], no: [1, 2] });
  });

  it("si en su renglón quedó algo que puede ser su nombre o el de otra persona, no se le dice ni que juega ni que no está", async () => {
    gente.splice(0, gente.length, { n: 1, nombre: "李伟", puesta: true, renglon: "李玮" }, { n: 2, nombre: "Rosa Mamani", puesta: true, renglon: "Nora Mamani" }, { n: 3, nombre: "Hugo", puesta: true, renglon: "Pedro" });
    empezar();
    h.app.frozen = { names: ["李玮", "Nora Mamani", "Pedro"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [], quizas: [1, 2], no: [3] });
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ e: "salio", van: [], salen: [], quizas: [1, 2], dicen: ["李玮"] });
  });

  it("si escribieron a Juana encima de Juan y sale ella, al celular de Juan no se le dice que salió él", async () => {
    gente.splice(0, gente.length, { n: 1, nombre: "Beto", puesta: true, renglon: "Beto" }, { n: 2, nombre: "Juan", puesta: true, renglon: "Juana" });
    empezar();
    h.app.frozen = { names: ["Beto", "Juana"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1], quizas: [2] });
    h.app.drawn = { winners: [1] };
    avisarMomento("gano");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ e: "salio", van: [1], salen: [], quizas: [2], dicen: ["Juana"] });
  });

  it("si la pantalla se recarga con el resultado a la vista, un aviso nuevo no lo borra del celular de quien salió", async () => {
    empezar();
    gente.push({ n: 3, nombre: "Hugo", puesta: true });
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso();
    avisa?.parar();
    h.app.frozen = h.app.drawn = null;
    avisarMomento("fuera");
    // Al volver, los nombres llegan de a uno, y quitan a Beto.
    gente.splice(1, 1);
    quitados.add(2);
    empezar();
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "salio", van: [1, 2], salen: [1], dicen: ["Ana"], k: 1, no: [2, 3] });
    // Con otra ronda empieza de nuevo.
    h.app.frozen = { names: ["Ana", "Hugo"] };
    await paso();
    expect(h.dijo.at(-1)).toEqual({ e: "corre", van: [1, 3], no: [2] });
  });

  it("dos con el mismo nombre son un solo renglón, y los dos están adentro", async () => {
    empezar();
    gente.push({ n: 3, nombre: "Ana", puesta: true });
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso();
    expect(h.dijo.at(-1)).toMatchObject({ van: [1, 3, 2], salen: [1, 3] });
  });

  it("con un corte largo no abandona: sigue probando más espaciado, y al volver la señal manda enseguida", async () => {
    empezar();
    h.contesta.mockResolvedValue(false);
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso(300_000);
    // En cinco minutos, unas doce veces: cada 30 segundos como mucho.
    expect(h.contesta.mock.calls.length).toBeGreaterThan(8);
    expect(h.contesta.mock.calls.length).toBeLessThan(16);
    h.contesta.mockResolvedValue(true);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dijo).toEqual([expect.objectContaining({ e: "salio", salen: [1] })]);
  });

  it("sin señal vuelve a probar con lo último, y con una sala de antes no insiste", async () => {
    empezar();
    h.contesta.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    h.app.frozen = { names: ["Ana", "Beto"] };
    await paso();
    h.app.drawn = { winners: [0] };
    avisarMomento("gano");
    await paso(7_000);
    expect(h.dijo).toEqual([{ e: "salio", van: [1, 2], salen: [1], dicen: ["Ana"], k: 1 }]);
    h.contesta.mockResolvedValue("no-existe");
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = null;
    avisarMomento("corre");
    await paso(1_000);
    const veces = h.contesta.mock.calls.length;
    h.app.frozen = { names: ["Ana"] };
    await paso(20_000);
    expect(h.contesta.mock.calls.length).toBe(veces);
  });
});
