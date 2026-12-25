// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conLaSesionDeAna, LISTA, LUGARES, NADA, navegadorDeMentira, paginaDeMentira, pantalla, PERSONA, servicioDeMentira, tecla } from "../confirmado/ayuda-de-pruebas";

/** La fila de los juegos que se ganan, unida con quien verifica la cuenta, como en `main.ts`. */
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => false }));

const oidos: (() => void)[] = [], oir = document.addEventListener.bind(document);
let cuerpo: HTMLElement, app: typeof import("../state").app;
const elegir = vi.fn(), verConOtro = vi.fn();
const teclas = (): (string | null)[] => [...cuerpo.querySelectorAll(".jp-tecla")].map((x) => x.textContent);
const abrirVentana = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:las-cartas", { detail: { cuerpo, elegido: "race", motivo: () => null } }));

/** Las dos partes y su unión. `adentro`: hay alguien con su cuenta, y lo que la verifica ya bajó. */
async function unir(adentro: boolean, o: Parameters<typeof paginaDeMentira>[0] = {}): Promise<ReturnType<typeof paginaDeMentira>> {
  const [fila, u, arranque] = await Promise.all([import("./juegos-de-premio/fila"), import("./ver-un-juego"), import("../confirmado/arranque")]);
  const p = paginaDeMentira({ ...(adentro ? {} : { sesion: () => null }), abrirJuego: (id) => u.verUnJuego(id as "salar", { elegir, verConOtro }), ...o });
  let cuenta: typeof arranque | null = null;
  const traer = async (): Promise<typeof arranque> => {
    cuenta = arranque;
    void arranque.arrancar(p);
    return arranque;
  };
  if (adentro) await traer();
  fila.ponerLaFila(u.losAbreLaCuenta(() => cuenta, traer));
  return p;
}

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  document.addEventListener = ((tipo: string, f: EventListener, o?: AddEventListenerOptions) => {
    if (tipo.startsWith("tinkazo:")) oidos.push(() => document.removeEventListener(tipo, f));
    oir(tipo, f, o);
  }) as typeof document.addEventListener;
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  Object.assign(document.body.dataset, { vista: "app", tab: "nuevo" });
  document.body.innerHTML = "";
  cuerpo = document.body.appendChild(document.createElement("div"));
  navegadorDeMentira();
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  for (const x of ["VITE_IDENTIDAD", "VITE_JUEGOS_DE_PREMIO"]) vi.stubEnv(x, "1");
  ({ app } = await import("../state"));
});
afterEach(async () => {
  (await import("../confirmado/ventana")).cerrarLaVentana();
  (await import("../confirmado/seguir")).dejarDeSeguir();
  for (const f of oidos.splice(0)) f();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la fila unida con la cuenta", () => {
  it("sin nadie adentro invita, no pregunta nada, y Abrirla lleva a entrar", async () => {
    const s = servicioDeMentira({}), p = await unir(false);
    abrirVentana();
    expect(teclas()).toEqual(["Probarla", "Abrirla"]);
    cuerpo.querySelector<HTMLButtonElement>(".jp-si")?.click();
    await vi.waitFor(() => expect(p.entrar).toHaveBeenCalledTimes(1));
    expect(s.pedidos).toEqual([]);
  });

  it("con la cuenta sin verificar, Abrirla abre la ventana que lo explica", async () => {
    conLaSesionDeAna();
    servicioDeMentira({ "GET /": [[200, NADA]] });
    await unir(true);
    abrirVentana();
    expect(teclas()).toEqual(["Probarla", "Abrirla"]);
    cuerpo.querySelector<HTMLButtonElement>(".jp-si")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("que"));
    // Y ahí ya se nombra lo que se abre.
    expect(document.querySelector(".cf-carrera")?.textContent).toBe("Carrera de noche");
  });

  it("a quien entró con una billetera le queda Probarla: Abrirla lo mandaba a entrar otra vez, en círculo", async () => {
    const s = servicioDeMentira({}), p = await unir(true, { sesion: () => ({ address: "GABC", label: "Varial" }) });
    abrirVentana();
    expect([teclas(), cuerpo.querySelector(".jp-cinta")]).toEqual([["Probarla"], null]);
    // Aunque la toque antes de que se sepa, no se le pide entrar.
    await (await import("../confirmado/arranque")).abrirLosDePremio();
    expect([vi.mocked(p.entrar).mock.calls.length, pantalla(), s.pedidos.length]).toEqual([0, undefined, 0]);
  });

  it("si cambia quién está adentro con la ventana abierta, la fila cambia sola", async () => {
    servicioDeMentira({ "GET /": [[200, NADA]] });
    let quien: { address: string; label: string } | null = null;
    await unir(true, { sesion: () => quien });
    abrirVentana();
    for (const [va, quedan] of [[{ address: "GABC", label: "Varial" }, ["Probarla"]], [null, ["Probarla", "Abrirla"]]] as const) {
      quien = va;
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: va?.address ?? null }));
      expect(teclas()).toEqual(quedan);
    }
  });

  it("con su sesión de Tinkazo vencida, Abrirla le dice que entre de nuevo", async () => {
    const p = await unir(true);
    abrirVentana();
    expect(teclas()).toEqual(["Probarla", "Abrirla"]);
    cuerpo.querySelector<HTMLButtonElement>(".jp-si")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("entrar"));
    tecla()?.click();
    expect([vi.mocked(p.cambiarDeCuenta).mock.calls.length, vi.mocked(p.entrar).mock.calls.length]).toEqual([1, 0]);
  });

  it.each(["antes de abrir la ventana", "al preguntar", "al tocarla"])("con el servicio apagado queda solo Probarla (%s)", async (cuando) => {
    conLaSesionDeAna();
    const s = servicioDeMentira({ "GET /": cuando === "al tocarla" ? ["sin-red", [404, { motivo: "no-existe" }]] : [[404, { motivo: "no-existe" }]] }, { sinSesion: cuando === "al tocarla" ? "sin-red" : "falta" });
    await unir(true);
    // Lo supo Tu cuenta, que pregunta por su lado.
    if (cuando === "antes de abrir la ventana") await (await import("../confirmado/seguir")).preguntar((await import("../confirmado/ayuda-de-pruebas")).ana());
    abrirVentana();
    if (cuando === "al tocarla") {
      await vi.waitFor(() => expect(s.pedidos).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 10));
      expect(teclas()).toEqual(["Probarla", "Abrirla"]);
      cuerpo.querySelector<HTMLButtonElement>(".jp-si")?.click();
    }
    await vi.waitFor(() => expect(teclas()).toEqual(["Probarla"]));
    expect(pantalla()).toBeUndefined();
  });

  it("con el mes lleno, Abrirla dice cuándo", async () => {
    conLaSesionDeAna();
    servicioDeMentira({ "GET /": [[200, { ...NADA, lugares: { ...LUGARES, hay: false } }]] });
    await unir(true);
    await (await import("../confirmado/arranque")).abrirLosDePremio();
    expect(pantalla()).toBe("lleno");
  });

  it("a quien ya la verificó en otro aparato se le abre sola, apenas se sabe", async () => {
    conLaSesionDeAna();
    const s = servicioDeMentira({ "GET /": [[200, LISTA]] });
    await unir(true);
    abrirVentana();
    expect(teclas()).toEqual(["Probarla", "Abrirla"]);
    await vi.waitFor(() => expect(cuerpo.querySelector("button[data-juego='salar']")).not.toBeNull());
    expect([cuerpo.querySelector("h3")?.textContent, teclas()]).toEqual(["Tu juego nuevo", []]);
    expect(s.pedidos).toHaveLength(1);
  });

  it("la fiesta lleva a la carrera de noche de verdad, en la herramienta", async () => {
    conLaSesionDeAna();
    servicioDeMentira({ "GET /": [[200, LISTA]] });
    await unir(true);
    await (await import("../confirmado/arranque")).abrirLosDePremio();
    await vi.waitFor(() => expect(tecla()?.textContent).toBe("Ver la carrera de noche"));
    tecla()?.click();
    await vi.waitFor(() => expect(elegir).toHaveBeenCalledWith("salar"));
    expect(JSON.stringify({ ...localStorage })).toContain("fiesta");
    expect(PERSONA).toBeTruthy();
  });

  it("con un Amigo secreto a la vista la fiesta no ofrece ver la carrera, que no llevaría a ningún lado, y la nombra igual", async () => {
    conLaSesionDeAna();
    servicioDeMentira({ "GET /": [[200, LISTA]] });
    await unir(true, { sePuedeVer: () => false });
    await (await import("../confirmado/arranque")).abrirLosDePremio();
    await vi.waitFor(() => expect(tecla()?.textContent).toBe("Está bien"));
    expect(document.querySelector(".cf-arco b")?.textContent).toBe("Carrera de noche");
    expect(document.body.textContent).not.toContain("Ver la carrera de noche");
  });

  it("cada juego que se promete está en la fila, con el mismo nombre", async () => {
    const [{ LOS_DE_PREMIO }, { losQueSeAbren }, { ponerComoSeAbre }, { claveNombre }, { t }] = await Promise.all([import("./juegos-de-premio/textos"), import("../confirmado/juegos"), import("../confirmado/enganche"), import("./gamecard"), import("../i18n")]);
    ponerComoSeAbre(() => undefined);
    expect(losQueSeAbren().map((j) => [j.id, j.nombre.es])).toEqual(LOS_DE_PREMIO.map(({ juego }) => [juego, t(claveNombre(juego))]));
  });
});

describe("ver el juego que se abrió", () => {
  it("armando el sorteo queda elegido, y con un resultado a la vista abre la ventana de los juegos sin tocarlo", async () => {
    const { verUnJuego } = await import("./ver-un-juego");
    document.body.append(Object.assign(document.createElement("button"), { id: "mundo-juego" }));
    verUnJuego("salar", { elegir, verConOtro });
    expect([elegir.mock.calls, verConOtro.mock.calls.length, document.activeElement?.id]).toEqual([[["salar"]], 0, "mundo-juego"]);
    app.drawn = { winners: [0] } as never;
    verUnJuego("salar", { elegir, verConOtro });
    expect([elegir.mock.calls.length, verConOtro.mock.calls.length]).toEqual([1, 1]);
    app.drawn = null;
  });

  it("la ventana de los juegos, que dejó pasar a la de la cuenta, vuelve al cerrarla y no vuelve si se va a ver el juego", async () => {
    const [{ verUnJuego }, { crearVentana, dejarPasar }] = await Promise.all([import("./ver-un-juego"), import("./mundo/ventana")]);
    const v = crearVentana("juegos", "mundoJuego" as never), dejar = dejarPasar([v], () => 0, () => undefined);
    document.body.append(v.caja);
    for (const [ve, queda] of [[false, true], [true, false]] as const) {
      if (!v.abierta()) v.abrir();
      const cuenta = Object.assign(document.createElement("div"), { className: "modal-back" });
      document.body.append(cuenta);
      await vi.waitFor(() => expect(v.abierta()).toBe(false));
      cuenta.remove();
      if (ve) verUnJuego("salar", { elegir, verConOtro });
      await new Promise((r) => setTimeout(r, 10));
      expect(v.abierta()).toBe(queda);
    }
    dejar();
  });

  it("desde la portada o Mis sorteos, primero va a la herramienta", async () => {
    const { verUnJuego } = await import("./ver-un-juego");
    Object.assign(document.body.dataset, { vista: "app", tab: "historial" });
    history.replaceState(null, "", "/#mis-sorteos");
    verUnJuego("salar", { elegir, verConOtro });
    expect([location.hash, elegir.mock.calls.length]).toEqual(["#sortear", 0]);
    await vi.waitFor(() => expect(elegir).toHaveBeenCalledTimes(1));
  });
});

it("main.ts une las dos partes: la fila sabe quién la abre, y la cuenta, cómo se abre un juego", () => {
  const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
  expect(main).toContain('f.ponerLaFila(import.meta.env.VITE_IDENTIDAD === "1" ? losAbreLaCuenta(() => laCuenta, traerLaCuenta) : null)');
  expect(main).toContain("abrirJuego: (id: string) => verUnJuego(id as Game, { elegir: elegirJuegoSinMas, verConOtro: elegirOtroJuegoParaVer }), sePuedeVer: sePuedeVerConOtro }");
  // En el celular de quien se anota o mira no se arranca nada de esto.
  expect(main).toContain('if (import.meta.env.VITE_IDENTIDAD === "1" && !/^#(juntos|espectador|participante)=/.test(location.hash)) {');
});
