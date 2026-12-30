// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conLaSesionDeAna, ENLACE, ESPERANDO, LISTA, LUGARES, NADA, navegadorDeMentira, pantalla, PERSONA, servicioDeMentira, TEXTO, uno } from "./ayuda-de-pruebas";

/** La caja en Tu cuenta, abriendo Tu cuenta de verdad. */

const momento = vi.hoisted(() => ({ si: false }));
// Sin placa no hay retratos: va la figura.
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => momento.si }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ sesionGuardada: () => null }) }));
vi.mock("../ui/llave-sello", () => ({ accionesSinLista: () => ({}), laLlave: () => null }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_IDENTIDAD", "1");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = "";
  momento.si = false;
  navegadorDeMentira();
  conLaSesionDeAna();
});
afterEach(async () => {
  (await import("./ventana")).cerrarLaVentana();
  (await import("./seguir")).dejarDeSeguir();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function tuCuenta(persona = PERSONA): Promise<void> {
  const { abrirTuCuenta } = await import("../ingreso/cuenta");
  abrirTuCuenta({ nombre: "Ana Rojas Poma", foto: "", correo: "ana@example.org", salir: () => undefined, persona, red: "mainnet" });
}
const no = (motivo: string): unknown => ({ estado: "no", motivo, lugares: LUGARES });
const caja = (): HTMLElement | null => uno(".cf-caja");
const esta = (cual: string): Promise<void> => vi.waitFor(() => expect(caja()?.dataset.esta).toBe(cual));
const botones = (): (string | null)[] => [...document.querySelectorAll(".cf-caja button")].map((b) => b.textContent);

describe("los estados", () => {
  it("sin hacer: su lugar está guardado desde que se abre, y después invita", async () => {
    servicioDeMentira({ "GET /": [[200, NADA]] });
    await tuCuenta();
    expect(caja()?.style.minHeight).toBe("218px");
    expect(caja()?.textContent).toBe("");
    // Entre lo que le queda y sus puertas.
    expect([caja()?.previousElementSibling?.className, caja()?.nextElementSibling?.className]).toEqual(["in-eventos", "in-puertas"]);
    await esta("sinhacer");
    expect(caja()?.dataset.pin).toBe("hueco");
    expect(botones()).toEqual(["¡Vamos!", "Ahora no"]);
    // Sin ningún juego en este armado, no se nombra ninguno.
    expect(caja()?.textContent).not.toMatch(/juego/iu);
    caja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("que"));
  });

  it("Ahora no deja el botón chico, y se respeta al volver a abrir", async () => {
    servicioDeMentira({ "GET /": [[200, NADA]] });
    await tuCuenta();
    await esta("sinhacer");
    const no = caja()?.querySelectorAll("button")[1];
    no?.focus();
    no?.click();
    expect(botones()).toEqual(["Verificá tu cuenta"]);
    expect(caja()?.contains(document.activeElement)).toBe(true);
    vi.resetModules();
    document.body.innerHTML = "";
    await tuCuenta();
    // Y el lugar que se guarda es el suyo.
    expect(caja()?.style.minHeight).toBe("56px");
    await esta("chico");
  });

  it("esperando, a la mitad y falta volver", async () => {
    const marcas = await import("./marcas");
    servicioDeMentira({ "GET /": [[200, ESPERANDO], [200, ESPERANDO], [200, { estado: "volver", vence: 1, lugares: LUGARES }]] });
    await tuCuenta();
    await esta("mitad");
    const v = await import("./ventana"), viajes: string[] = [];
    v.viaje.a = (u) => void viajes.push(u);
    caja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(viajes).toEqual([ENLACE]));
    marcas.marcar(PERSONA, { volvio: true });
    document.dispatchEvent(new Event("tinkazo:confirmado"));
    expect(caja()?.dataset.esta).toBe("espera");
    expect(uno(".cf-caja [role=status]")?.textContent).toContain("te avisamos");
    const { preguntar } = await import("./seguir"), { ana } = await import("./ayuda-de-pruebas");
    await preguntar(ana());
    await preguntar(ana());
    expect(caja()?.dataset.esta).toBe("volver");
    // Lo que falta es entrar en el otro aparato, y no tocar nada en la página de Didit.
    expect(caja()?.textContent).toContain("Entrá con tu cuenta donde sacaste las fotos.");
    const { anotar } = await import("./seguir"), { leer } = await import("./estado");
    anotar(ana(), leer(200, { estado: "volver", falta: "comparar", texto: TEXTO, lugares: LUGARES }));
    expect(caja()?.textContent).toContain("Probá de nuevo con otra conexión.");
  });

  it("si hoy no puede abrir otra no se la invita en grande, y al tocar lo dice", async () => {
    servicioDeMentira({ "GET /": [[200, { ...NADA, frenado: { que: "dia", texto: TEXTO } }]] });
    await tuCuenta();
    await esta("chico");
    caja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("hoy"));
    expect(uno("#cf-dice")?.textContent).toBe(TEXTO.es);
  });

  it("con el enlace vencido no se cierra: quedó a la mitad y se puede empezar otra", async () => {
    servicioDeMentira({ "GET /": [[200, { ...ESPERANDO, enlace: null }]] });
    await tuCuenta();
    await esta("mitad");
    // Seguir donde estaba se dice solo con el enlace vivo.
    expect(caja()?.textContent).toContain("Se empieza de nuevo.");
    const { anotar } = await import("./seguir"), { leer } = await import("./estado"), { ana } = await import("./ayuda-de-pruebas");
    anotar(ana(), leer(200, ESPERANDO));
    expect(caja()?.textContent).toContain("Seguí donde quedaste.");
    anotar(ana(), leer(200, no("abandono")));
    expect(caja()?.textContent).toContain("Se empieza de nuevo.");
    caja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("que"));
  });

  it("quien ya eligió cómo se ve su nombre no tiene fiesta al abrir Tu cuenta en otro aparato", async () => {
    servicioDeMentira({ "GET /": [[200, { ...LISTA, mostrar: "nada" }]] });
    await tuCuenta();
    await esta("lista");
    await new Promise((r) => setTimeout(r, 30));
    expect(uno(".cf")).toBeNull();
  });

  it("cambia de idioma con la página, y se pone al día aunque esté fuera de ella un rato", async () => {
    const { setLang } = await import("../i18n"), { anotar } = await import("./seguir"), { leer } = await import("./estado"), { ana } = await import("./ayuda-de-pruebas");
    servicioDeMentira({ "GET /": [[200, NADA]] });
    await tuCuenta();
    await esta("sinhacer");
    setLang("en");
    expect(botones()).toEqual(["Let's go!", "Not now"]);
    setLang("es");
    // Mis dólares y Mis aparatos la sacan de la página, y Volver pone la misma.
    const suya = caja() as HTMLElement, padre = suya.parentElement as HTMLElement;
    suya.remove();
    anotar(ana(), leer(200, no("menor")));
    padre.append(suya);
    expect(caja()?.dataset.esta).toBe("chico");
    anotar(ana(), leer(200, NADA));
    expect(caja()?.dataset.esta).toBe("sinhacer");
  });

  it("hecha: el mes, el prendedor puesto, y Cambiar o borrar. La fiesta sale al abrir, una vez", async () => {
    HTMLImageElement.prototype.decode = () => Promise.resolve();
    servicioDeMentira({ "GET /": [[200, LISTA]] });
    await tuCuenta();
    await esta("lista");
    expect(caja()?.dataset.pin).toBe("puesto");
    expect(caja()?.textContent).toContain("Diciembre de 2026");
    await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
    // Tu cuenta sigue atrás, y el teclado es de la fiesta.
    expect(uno(".in-cuenta")?.closest(".modal-back")?.hasAttribute("inert")).toBe(true);
    (await import("./ventana")).cerrarLaVentana();
    expect(uno(".in-cuenta")?.closest(".modal-back")?.hasAttribute("inert")).toBe(false);
    expect(botones()).toEqual(["Cambiar o borrar"]);
    caja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(pantalla()).toBe("mostrar"));
  });

  it("sin nombre: lo ganado sigue siendo suyo, y puede volver a ponerlo", async () => {
    servicioDeMentira({ "GET /": [[200, { ...LISTA, nombre: null, corto: null }]] });
    await tuCuenta();
    await esta("sinnombre");
    expect(caja()?.dataset.pin).toBe("puesto");
    expect(botones()).toEqual(["Poner mi nombre", "Borrar todo"]);
    // Mientras lo vuelve a poner, el prendedor no se le va.
    const { anotar } = await import("./seguir"), { leer } = await import("./estado"), { ana } = await import("./ayuda-de-pruebas");
    anotar(ana(), leer(200, { ...LISTA, nombre: null, corto: null, otra: ESPERANDO }));
    expect([caja()?.dataset.esta, caja()?.dataset.pin]).toEqual(["mitad", "puesto"]);
  });
});

describe("cuando no va", () => {
  it("apagado, sin sesión o sin respuesta: el lugar se cierra y no se dice nada", async () => {
    for (const r of [[404, null], [401, { motivo: "sesion" }], [500, null], "sin-red"] as const) {
      vi.resetModules();
      document.body.innerHTML = "";
      servicioDeMentira({ "GET /": [r] });
      await tuCuenta();
      await vi.waitFor(() => expect(caja()?.hidden).toBe(true));
      expect(caja()?.textContent).toBe("");
    }
  });

  it("con un portero sin estas rutas queda apagado: la próxima vez ni se guarda el lugar ni se pregunta", async () => {
    const s = servicioDeMentira({ "GET /": ["sin-red"] }, { sinSesion: "falta" });
    await tuCuenta();
    await vi.waitFor(() => expect(caja()?.hidden).toBe(true));
    document.body.innerHTML = "";
    await tuCuenta();
    expect(caja()).toBeNull();
    expect(s.pedidos).toHaveLength(1);
  });

  it("a una persona que no le toca no le apaga nada a la que entra después, sin recargar", async () => {
    const s = servicioDeMentira({ "GET /": [[404, { motivo: "no-existe" }], [200, NADA]] });
    await tuCuenta();
    await vi.waitFor(() => expect(caja()?.hidden).toBe(true));
    const se = await import("./seguir"), { ana } = await import("./ayuda-de-pruebas"), otra = { ...ana(), persona: "otra-persona" };
    expect([se.estaApagado(PERSONA), se.estaApagado(otra.persona)]).toEqual([true, false]);
    expect((await se.preguntar(otra)).tipo).toBe("visto");
    expect((await se.preguntar(ana())).tipo).toBe("apagado");
    expect(s.pedidos).toHaveLength(2);
  });

  it("si tarda más de tres segundos se cierra, y lo que llega después no corre nada de lugar", async () => {
    let contestar = (_: Response): void => undefined;
    servicioDeMentira({});
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (contestar = r)));
    await tuCuenta();
    await vi.waitFor(() => expect(caja()?.hidden).toBe(true), { timeout: 5000 });
    contestar(new Response(JSON.stringify(NADA), { status: 200 }));
    await new Promise((r) => setTimeout(r, 20));
    expect(caja()?.hidden).toBe(true);
    // La próxima vez que se abre ya se sabe, y se ve de entrada.
    document.body.innerHTML = "";
    await tuCuenta();
    await esta("sinhacer");
  }, 15_000);

  it("en pleno sorteo no está, ni se guarda su hueco ni se pregunta nada, y si empieza con Tu cuenta abierta, se va", async () => {
    const s = servicioDeMentira({ "GET /": [[200, NADA]] });
    momento.si = true;
    await tuCuenta();
    expect(caja()).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.pedidos).toEqual([]);
    momento.si = false;
    document.body.innerHTML = "";
    await tuCuenta();
    await esta("sinhacer");
    momento.si = true;
    document.dispatchEvent(new Event("tinkazo:momento"));
    expect(caja()?.hidden).toBe(true);
  });

  it("con la llave apagada, o con cualquier valor que no sea 1, Tu cuenta es la de siempre y nadie pregunta nada", async () => {
    for (const v of ["", "0", "true", "si", " 1"]) {
      vi.resetModules();
      vi.stubEnv("VITE_IDENTIDAD", v);
      document.body.innerHTML = "";
      const s = servicioDeMentira({ "GET /": [[200, NADA]] });
      await tuCuenta();
      await new Promise((r) => setTimeout(r, 20));
      expect(caja()).toBeNull();
      expect(s.pedidos).toEqual([]);
    }
  });

  it("a quien entró solo con una billetera no se le muestra nada. A quien entró con Google por el proveedor, sí", async () => {
    const { lugarDeConfirmado } = await import("./lugar"), cuenta = `G${"A".repeat(55)}`, s = servicioDeMentira({});
    for (const label of ["Varial", "Freighter", "Cuenta de prueba"]) expect(lugarDeConfirmado({ address: cuenta, label }, "mainnet")).toBeNull();
    expect(lugarDeConfirmado({ address: cuenta, label: "Google" }, "testnet")).toBeNull();
    expect(s.pedidos).toEqual([]);
    expect(lugarDeConfirmado({ address: cuenta, label: "Google" }, "mainnet")).not.toBeNull();
  });
});

it("tu personaje se ve de cerca desde que está el lugar de la tarjeta, y no recién con la respuesta", () => {
  const hoja = readFileSync("src/confirmado/tarjeta.css", "utf8"), encuadres = [...hoja.matchAll(/^\s*(body\[data-ventanas\] [^{\n]*> \.vn-escena \.vn-persona) \{ top:/gmu)].map((x) => x[1] ?? "");
  // De pie y acostado.
  expect(encuadres).toHaveLength(2);
  for (const x of encuadres) {
    expect(x).not.toContain("data-pin");
    // Si el lugar se cierra porque nadie contestó, vuelve a verse entero.
    expect(x).toContain(".cf-caja:not([hidden])");
  }
});
