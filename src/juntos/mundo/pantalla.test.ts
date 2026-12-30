// @vitest-environment jsdom
import { despiertaPedida } from "../../ui/despierta";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** La pantalla que se proyecta antes de empezar: el evento, lo que se sortea, el QR y la gente. Y mandar el enlace en un toque. */
const h = vi.hoisted(() => ({ enlace: null as string | null, nace: null as string | null, deOtra: null as string | null, pidio: vi.fn(), abrio: vi.fn(), sePuede: true, otro: false, ajena: false, tarda: 0, lista: [] as string[], terminar: vi.fn(), mandar: vi.fn(), copiar: vi.fn(), pintar: vi.fn() }));
vi.mock("../sala", () => ({
  CAMBIO_EL_ENLACE: "tinkazo:juntos-enlace",
  CAMBIO_EL_AVISO: "tinkazo:juntos-aviso",
  VIVE_MS: 12 * 60 * 60_000,
  vanAtrasados: () => false,
  hoyYaNo: () => false,
  sePuedeSeguir: () => h.sePuede,
  hayQueMandarlo: () => h.otro,
  yaSeMando: () => (h.otro = false),
  enlaceDeLaNoche: () => h.enlace,
  terminarLaNoche: async () => h.terminar(),
  esLaDeOtraCuenta: () => h.ajena,
  pedirElEnlace: async () => (h.pidio(), h.ajena ? null : (h.enlace = h.nace)),
  abrirLaMia: async () => (h.abrio(), (h.ajena = false), (h.enlace = h.nace)),
  invitarALaNoche: () => (h.enlace ??= h.deOtra),
}));
const n = vi.hoisted(() => ({ puestas: 0, cambiar: null as ((dir: string | null) => void) | null }));
vi.mock("../../nombre/en-la-noche", () => ({
  ponerEnLaLista: (caja: Element, _sigue: () => boolean, alCambiar: (dir: string | null) => void) => {
    n.puestas++;
    caja.append(document.createElement("button"));
    n.cambiar = alCambiar;
  },
}));
vi.mock("../../ui/mandar", async (real) => ({ ...(await real<object>()), mandarTexto: async (x: string) => h.mandar(x), copiarTexto: async (x: string) => h.copiar(x) }));
// Los cuadritos tapan la pantalla antes de que esta entre: `tarda` es ese rato. En cero, entra en el acto.
vi.mock("../../ui/show/cuadritos", () => ({
  pasarEnCuadritos: (alCubrir: () => void) => (h.tarda ? new Promise<void>((r) => setTimeout(() => (alCubrir(), r()), h.tarda)) : (alCubrir(), Promise.resolve())),
}));
vi.mock("../../ui/qr", () => ({ pintarQr: async (_img: unknown, url: string, lado: number) => (h.pintar(url, lado), true) }));
vi.mock("../../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../../protocol/proof")>()), previewUrl: async () => "https://tinkazo.example.org/lista.html#lista" }));
vi.mock("../../ui/participants", () => ({ parseNames: () => h.lista, listaBloqueada: () => false, loadFile: () => undefined, setList: () => undefined }));

import { listHash } from "../../protocol/canonical";
import { bytesToHex } from "../../protocol/quicknet";
import { app } from "../../state";
import { marcarTocoSellar } from "../../ui/logo-a-tiempo";
import { laSalaMira } from "../../ui/tapa-la-sala";
import { abrirPantalla, ESCONDER_MS, lugarDelQr, PREGUNTA_MS } from "./pantalla";

const ENLACE = "https://tinkazo.example.org/v/Abcd1234#clave";
const $ = <T extends HTMLElement>(sel: string): T => {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};
const cambiarLaLista = async (l: string[]): Promise<void> => {
  h.lista = l;
  $("#names").append(document.createElement("i"));
  await vi.waitFor(() => expect($(".vp-cuantos b").textContent).toBe(String(l.length)));
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  localStorage.clear();
  document.body.innerHTML = `<button id="abre"></button><div id="names"></div><input id="prize"><input id="nw"><div id="stadium" style="display:none"></div>`;
  $<HTMLInputElement>("#prize").value = "1.er premio: Bici, 2.º premio: Termo";
  $<HTMLInputElement>("#nw").value = "2";
  Object.assign(h, { enlace: null, nace: ENLACE, deOtra: null, sePuede: true, otro: false, ajena: false, tarda: 0, lista: ["Ana Quispe", "Beto Rojas", "Nora Vargas"] });
  for (const f of [h.terminar, h.mandar, h.copiar, h.pintar, h.pidio, h.abrio]) f.mockReset();
  h.mandar.mockReturnValue("whatsapp");
  h.copiar.mockReturnValue(true);
  app.frozen = null;
  app.drawn = null;
});
afterEach(() => {
  document.querySelector<HTMLElement>(".vp [data-cerrar]")?.click();
  vi.unstubAllGlobals();
});

describe("la pantalla grande antes de empezar", () => {
  it("dice qué se sortea, cuánta gente hay y dónde mirarlo, y no muestra el nombre de nadie", async () => {
    await abrirPantalla($("#abre"));
    expect($(".vp h2").textContent).toBe("Hoy se sortea");
    expect([...document.querySelectorAll(".vp-premio-n")].map((x) => x.textContent)).toEqual(["Termo", "Bici"]);
    expect($(".vp-cuantos").textContent).toBe("3 personas");
    expect(h.pintar.mock.calls[0]?.[0]).toBe(ENLACE);
    expect($<HTMLImageElement>(".vp-qr img").hidden).toBe(false);
    expect($(".vp-enlace").textContent).toBe("tinkazo.example.org/v/Abcd1234#clave");
    for (const n of h.lista) expect($(".vp").textContent).not.toContain(n);
  });

  it("cuenta como lo que mira la sala: nada se abre solo encima mientras está", async () => {
    expect(laSalaMira()).toBe(false);
    await abrirPantalla();
    expect(laSalaMira()).toBe(true);
    $(".vp [data-cerrar]").click();
    await vi.waitFor(() => expect(laSalaMira()).toBe(false));
  });

  it("con un premio distinto por lugar los dice todos, y se pone al día si cambia cualquiera", async () => {
    $("#prize").insertAdjacentHTML("afterend", `<div id="prize-lugares"><input data-lugar="2"><input data-lugar="3"></div>`);
    $<HTMLInputElement>("#prize").value = "Bicicleta";
    $<HTMLInputElement>("#nw").value = "3";
    const [segundo, tercero] = [...document.querySelectorAll<HTMLInputElement>("#prize-lugares input")] as [HTMLInputElement, HTMLInputElement];
    segundo.value = "Termo";
    tercero.value = "Polera";
    await abrirPantalla();
    const dice = (): (string | null)[] => [...document.querySelectorAll(".vp-premios li")].map((x) => x.textContent);
    expect(dice()).toEqual(["Polera", "Termo", "Bicicleta"]);
    tercero.value = "Termo";
    tercero.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(dice()).toEqual(["x2Termo", "Bicicleta"]));
  });

  it("lo que se esconde solo es de la pantalla que se proyecta: en el celular el nombre corto queda a la vista", () => {
    const css = readFileSync("src/juntos/mundo/pantalla.css", "utf8").replace(/\r\n/g, "\n");
    const desde = css.indexOf("@media (min-width: 700px) {"), hasta = css.indexOf("\n}", desde);
    const esconden = [...css.matchAll(/\[data-quieta\][^{]*\{[^}]*opacity: 0/g)];
    expect(esconden.some((m) => m[0].includes(".vp-nom"))).toBe(true);
    for (const m of esconden) expect(m.index > desde && m.index < hasta, m[0]).toBe(true);
  });

  it("con Sellar ya tocado no se abre, tampoco si se tocó mientras entraba", async () => {
    try {
      marcarTocoSellar(true);
      await abrirPantalla();
      expect(document.querySelector(".vp")).toBeNull();
      marcarTocoSellar(false);
      h.tarda = 20;
      const entrando = abrirPantalla();
      marcarTocoSellar(true);
      await entrando;
      expect(document.querySelector(".vp")).toBeNull();
    } finally {
      marcarTocoSellar(false);
    }
    // El sello terminó o falló mientras entraba: lo pedido antes de ese toque tampoco se abre.
    const tarde = abrirPantalla();
    marcarTocoSellar(true);
    marcarTocoSellar(false);
    await tarde;
    expect(document.querySelector(".vp")).toBeNull();
    // Tocada después, vuelve a abrir.
    h.tarda = 0;
    await abrirPantalla();
    expect(document.querySelector(".vp")).not.toBeNull();
  });

  it("quien se suma a la lista aparece, sin tocar nada", async () => {
    await abrirPantalla();
    await cambiarLaLista([...h.lista, "Rita Condori", "Pablo Arce"]);
    await cambiarLaLista(["Ana Quispe"]);
    expect($(".vp-cuantos").textContent).toBe("1 persona");
  });

  it("manda el mensaje escrito con el enlace en un toque, y lo dice", async () => {
    await abrirPantalla();
    $(".vp [data-mandar]").click();
    expect(h.mandar).toHaveBeenCalledTimes(1);
    expect(h.mandar.mock.calls[0]?.[0]).toContain(ENLACE);
    await vi.waitFor(() => expect($(".vp [data-mandar]").textContent).toBe("Enviado"));
  });

  it("si no se puede mandar, el enlace queda a la vista y elegido", async () => {
    h.mandar.mockReturnValue(null);
    await abrirPantalla();
    $(".vp [data-mandar]").click();
    await vi.waitFor(() => expect($<HTMLInputElement>(".vp-a-mano").value).toBe(ENLACE));
  });

  it("si el enlace no sale lo dice, no proyecta el QR con los nombres de la lista, y deja probar de nuevo", async () => {
    h.nace = null;
    await abrirPantalla();
    expect($(".vp-estado").textContent).toContain("Revisá tu conexión");
    expect(h.pintar).not.toHaveBeenCalled();
    expect($<HTMLImageElement>(".vp-qr img").hidden).toBe(true);
    expect($<HTMLButtonElement>(".vp [data-mandar]").disabled).toBe(true);
    expect($(".vp-cuantos b").textContent).toBe("3");
    h.nace = ENLACE;
    $(".vp-qr .vp-boton").click();
    await vi.waitFor(() => expect(h.pintar.mock.calls.at(-1)?.[0]).toBe(ENLACE));
    await vi.waitFor(() => expect($(".vp-estado").textContent).toBe(""));
    expect($(".vp-qr p").textContent).toBe("Escaneá y miralo en tu celular");
  });

  it("un sorteo que no se puede seguir en vivo lo dice, sin QR, sin nada que mandar ni que volver a probar", async () => {
    h.nace = null;
    h.sePuede = false;
    await abrirPantalla();
    expect($(".vp-estado").textContent).toBe("Este sorteo se mira en la pantalla grande, no en el celular.");
    expect(h.pintar).not.toHaveBeenCalled();
    expect($<HTMLImageElement>(".vp-qr img").hidden).toBe(true);
    expect($(".vp-enlace").hidden).toBe(true);
    expect($(".vp [data-mandar]").hidden).toBe(true);
    expect(document.querySelector(".vp-qr .vp-boton")).toBeNull();
    // Era un Amigo secreto y cambió el premio: el QR aparece solo.
    h.nace = ENLACE;
    h.sePuede = true;
    await cambiarLaLista([...h.lista, "Rita Condori"]);
    await vi.waitFor(() => expect(h.pintar.mock.calls.at(-1)?.[0]).toBe(ENLACE));
    expect($(".vp-estado").textContent).toBe("");
    expect($(".vp [data-mandar]").hidden).toBe(false);
  });

  it("una tecla mientras entra no le corta los botones: abierta, se cierra igual con la equis o con Escape", async () => {
    for (const cerrarla of [() => $(".vp [data-cerrar]").click(), () => dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))]) {
      h.tarda = 60;
      const abierta = abrirPantalla();
      expect(document.querySelector(".vp")).toBeNull();
      dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
      await abierta;
      expect(document.querySelectorAll(".vp")).toHaveLength(1);
      expect(despiertaPedida()).toBe(true);
      cerrarla();
      expect(despiertaPedida()).toBe(false);
      expect(document.querySelector(".vp")).toBeNull();
    }
  });

  it("la pantalla suelta el pedido cuando arranca el juego", async () => {
    await abrirPantalla();
    expect(despiertaPedida()).toBe(true);
    document.dispatchEvent(new Event("tinkazo:show"));
    expect(despiertaPedida()).toBe(false);
  });

  it("si el juego sale mientras entra, no queda encima", async () => {
    h.tarda = 60;
    const abierta = abrirPantalla();
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "entra" } }));
    await abierta;
    await new Promise((r) => setTimeout(r, 90));
    expect(document.querySelector(".vp")).toBeNull();
    expect(h.pintar).not.toHaveBeenCalled();
  });

  it("lo del sorteo nunca queda abajo: si sale la espera, la tarjeta o la cortina se va sola, y si ya están no se abre", async () => {
    for (const cual of ["espera", "game-card", "cortina"]) {
      const poner = (): HTMLElement => {
        const e = document.createElement("div");
        e.className = cual;
        document.body.append(e);
        return e;
      };
      await abrirPantalla();
      expect(document.querySelector(".vp"), cual).not.toBeNull();
      const una = poner();
      await vi.waitFor(() => expect(document.querySelector(".vp"), cual).toBeNull());
      await abrirPantalla();
      expect(document.querySelector(".vp"), cual).toBeNull();
      una.remove();
      // Sale mientras esta todavía está entrando.
      h.tarda = 60;
      const abierta = abrirPantalla(), otra = poner();
      await abierta;
      await new Promise((r) => setTimeout(r, 90));
      expect(document.querySelector(".vp"), cual).toBeNull();
      otra.remove();
      h.tarda = 0;
    }
    // Encima del resultado en grande, de donde también se abre, y debajo de todo lo del sorteo.
    const capa = (hoja: string, regla: RegExp): number => Number(regla.exec(readFileSync(hoja, "utf8"))?.[1]);
    const vp = capa("src/juntos/mundo/pantalla.css", /position: fixed; inset: 0; z-index: (\d+); overflow: hidden; background: var\(--vp-base\)/);
    expect(vp).toBeGreaterThan(capa("src/ui/show/show.css", /\.sala\.sg[^{]*\{ z-index: (\d+)/));
    expect(vp).toBeLessThan(capa("src/styles.css", /\n {2}\.espera \{\s*position: fixed; inset: 0; z-index: (\d+)/));
  });

  it("con el zoom al doble se baja, y donde entra todo no se corre ni desde adentro", () => {
    const css = readFileSync("src/juntos/mundo/pantalla.css", "utf8");
    const primera = /\n\.vp \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(primera.match(/overflow: \w+/g)).toEqual(["overflow: hidden", "overflow: clip"]);
    // Un celular parado, y una laptop, que queda muy baja.
    for (const cual of ["(max-aspect-ratio: 1/1) and (max-width: 300px)", "(min-aspect-ratio: 1/1) and (max-height: 380px)"])
      expect(css.split(`@media ${cual} {`)[1]?.slice(0, 60), cual).toContain(".vp { overflow-y: auto;");
  });

  it("con el sorteo ya hecho invita a mirarlo, y no dice que hoy se sortea lo que ya se entregó", async () => {
    app.frozen = { names: h.lista, listHash: "ab", sealedAt: 1, ts: 1, prize: "1.er premio: Bici, 2.º premio: Termo", numWinners: 2, round: 1 } as unknown as NonNullable<typeof app.frozen>;
    app.drawn = { beacon: {}, winners: [0, 1] } as unknown as NonNullable<typeof app.drawn>;
    h.enlace = ENLACE;
    await abrirPantalla();
    expect($(".vp h2").textContent).toBe("Miralo en tu celular");
    expect(document.querySelectorAll(".vp-premios li")).toHaveLength(0);
    // Siguiente premio: otra vez es antes de empezar.
    app.drawn = null;
    document.dispatchEvent(new CustomEvent("tinkazo:juego"));
    await vi.waitFor(() => expect($(".vp h2").textContent).toBe("Hoy se sortea"));
    expect(document.querySelectorAll(".vp-premios li")).toHaveLength(2);
  });

  it("con el juego ya a la vista no se abre, y después sí", async () => {
    $("#stadium").style.display = "block";
    await abrirPantalla($("#abre"));
    expect(document.querySelector(".vp")).toBeNull();
    expect(h.pidio).not.toHaveBeenCalled();
    $("#stadium").style.display = "none";
    await abrirPantalla($("#abre"));
    expect(document.querySelectorAll(".vp")).toHaveLength(1);
  });

  it("si tarda mucho en entrar, igual queda con su QR y se puede volver a abrir", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      h.tarda = 4_000;
      const abierta = abrirPantalla();
      await vi.advanceTimersByTimeAsync(4_100);
      await abierta;
      expect($<HTMLImageElement>(".vp-qr img").hidden).toBe(false);
      $(".vp [data-cerrar]").click();
      h.tarda = 0;
      await abrirPantalla();
      expect(document.querySelectorAll(".vp")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("en un celular los premios van en un renglón, y dice cuántos más hay", async () => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    $<HTMLInputElement>("#prize").value = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera, 4.º premio: Gorra, 5.º premio: Taza";
    $<HTMLInputElement>("#nw").value = "5";
    h.lista = ["Ana Quispe", "Beto Rojas", "Nora Vargas", "Rita Condori", "Pablo Arce", "Eva Luna"];
    await abrirPantalla();
    expect(document.querySelectorAll(".vp-premio-n")).toHaveLength(3);
    expect($(".vp-mas").textContent).toBe("Y 2 más");
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    dispatchEvent(new Event("resize"));
    expect(document.querySelectorAll(".vp-premio-n")).toHaveLength(5);
    expect(document.querySelector(".vp-mas")).toBeNull();
  });

  it.each([["un celular acostado", 844, 390, true], ["una laptop con la ventana baja", 1093, 480, false]])("la lista en %s", async (_, ancho, alto, celular) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse") && celular, addEventListener: () => undefined, removeEventListener: () => undefined }));
    vi.stubGlobal("innerWidth", ancho);
    vi.stubGlobal("innerHeight", alto);
    h.lista = ["Ana Quispe", "Beto Rojas"];
    await abrirPantalla(null, { lista: true });
    // En el celular se recorre con el dedo. La laptop proyecta: ahí la letra se ajusta y, si no entran, pasa sola.
    expect($(".vp-nombres").hasAttribute("data-corre")).toBe(celular);
  });

  it("con el zoom muy alto la lista no tiene alto propio: queda en 19 px y no la agranda", async () => {
    vi.stubGlobal("innerWidth", 280);
    vi.stubGlobal("innerHeight", 400);
    const hoja = document.createElement("style");
    hoja.textContent = ".vp-nombres { overflow-y: visible; }";
    document.head.append(hoja);
    h.lista = ["Ana Quispe", "Beto Rojas"];
    await abrirPantalla(null, { lista: true });
    hoja.remove();
    expect($(".vp-nombres").style.fontSize).toBe("19px");
    expect($(".vp-nombres").hasAttribute("data-corre")).toBe(true);
    expect($(".vp-nombres").hasAttribute("data-tramos")).toBe(false);
  });

  it("el en vivo se termina con dos toques: el primero dice qué pasa", async () => {
    h.enlace = ENLACE;
    await abrirPantalla();
    $(".vp [data-terminar]").click();
    expect(h.terminar).not.toHaveBeenCalled();
    expect($(".vp-nota").textContent).toContain("se borra la lista");
    $(".vp [data-terminar]").click();
    expect(h.terminar).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".vp")).toBeNull();
  });

  it("a terminar el en vivo se le puede decir que no, y sin respuesta la pregunta se va sola", async () => {
    h.enlace = ENLACE;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const abierta = abrirPantalla();
      await vi.advanceTimersByTimeAsync(100);
      await abierta;
      const terminar = $(".vp [data-terminar]"), dejarlo = $(".vp [data-dejarlo]");
      const normal = (): void => {
        expect(terminar.textContent).toBe("Terminar el en vivo");
        expect(dejarlo.hidden).toBe(true);
        expect($(".vp [data-mandar]").hidden).toBe(false);
        expect($(".vp-nota").textContent).not.toContain("se borra la lista");
      };
      normal();
      terminar.click();
      expect(dejarlo.hidden).toBe(false);
      expect($(".vp [data-mandar]").hidden).toBe(true);
      dejarlo.click();
      normal();
      terminar.click();
      await vi.advanceTimersByTimeAsync(PREGUNTA_MS + 50);
      normal();
      expect(h.terminar).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("recuerda el nombre del evento en este navegador", async () => {
    await abrirPantalla();
    const e = $<HTMLInputElement>(".vp-evento input");
    e.value = "Fiesta de fin de año";
    e.dispatchEvent(new Event("input"));
    $(".vp [data-cerrar]").click();
    await abrirPantalla();
    expect($<HTMLInputElement>(".vp-evento input").value).toBe("Fiesta de fin de año");
  });

  it("el nombre del evento de otro día no se proyecta delante de otra gente", async () => {
    const guardar = (x: unknown): void => localStorage.setItem("tinkazo.evento", typeof x === "string" ? x : JSON.stringify(x));
    const HORA = 3_600_000, viejo = { nombre: "Cumple de Ana", noche: null, t: Date.now() - 20 * HORA };
    const dice = async (): Promise<string> => {
      await abrirPantalla();
      const v = $<HTMLInputElement>(".vp-evento input").value;
      $(".vp [data-cerrar]").click();
      return v;
    };
    guardar(viejo);
    expect(await dice()).toBe("");
    expect(localStorage.getItem("tinkazo.evento")).toBeNull();
    // Lo que se guardaba antes, sin fecha: no se sabe de cuándo es.
    guardar("Cumple de Ana");
    expect(await dice()).toBe("");
    guardar({ ...viejo, t: Date.now() - 2 * HORA });
    expect(await dice()).toBe("Cumple de Ana");
    // La misma noche en vivo sigue siendo la misma, por larga que sea.
    h.enlace = ENLACE;
    guardar({ ...viejo, noche: "/v/Abcd1234" });
    expect(await dice()).toBe("Cumple de Ana");
    guardar({ ...viejo, noche: "/v/Otra5678" });
    expect(await dice()).toBe("");
  });

  it("trae el nombre de arriba de la herramienta, y si se borra acá no vuelve solo, salvo que sea otro", async () => {
    const { conQuienOrganiza } = await import("../../evento-ahora/cual"), arriba = (nombre: string): void => localStorage.setItem("tinkazo.evento-de-ahora.testnet", JSON.stringify({ ahora: { id: nombre, nombre, cuenta: "", t: Date.now() } }));
    const dice = async (escribe?: string): Promise<string> => {
      await abrirPantalla();
      const e = $<HTMLInputElement>(".vp-evento input"), v = e.value;
      if (escribe !== undefined) {
        e.value = escribe;
        e.dispatchEvent(new Event("input"));
      }
      $(".vp [data-cerrar]").click();
      return v;
    };
    conQuienOrganiza(() => "");
    arriba("Feria");
    expect(await dice("")).toBe("Feria");
    expect(await dice()).toBe("");
    h.enlace = ENLACE;
    await abrirPantalla();
    $(".vp [data-terminar]").click();
    $(".vp [data-terminar]").click();
    h.enlace = null as never;
    expect(await dice()).toBe("");
    // Tampoco al otro día, ni después de abrirla con el evento en pausa: solo cuando arriba hay otro nombre.
    const dia = Date.now() + 26 * 3_600_000, reloj = vi.spyOn(Date, "now").mockReturnValue(dia);
    expect(await dice()).toBe("");
    localStorage.removeItem("tinkazo.evento-de-ahora.testnet");
    expect(await dice()).toBe("");
    arriba("Feria");
    expect(await dice()).toBe("");
    reloj.mockRestore();
    arriba("Cena");
    expect(await dice()).toBe("Cena");
  });

  it("al terminar el en vivo se olvida el nombre del evento", async () => {
    h.enlace = ENLACE;
    await abrirPantalla();
    const e = $<HTMLInputElement>(".vp-evento input");
    e.value = "Fiesta de fin de año";
    e.dispatchEvent(new Event("input"));
    expect(localStorage.getItem("tinkazo.evento")).toContain("Fiesta");
    $(".vp [data-terminar]").click();
    $(".vp [data-terminar]").click();
    expect(localStorage.getItem("tinkazo.evento")).toBeNull();
  });

  it("con el enlace a la vista dice que la página quede abierta y que quien entra ve la lista", async () => {
    await abrirPantalla();
    expect($(".vp-nota").hidden).toBe(false);
    expect($(".vp-nota").textContent).toBe("Dejá esta página abierta: es la que lleva el sorteo a los celulares. Quien entra ve la lista, también si la cambiás.");
    // También en el celular, parado y acostado: ninguna regla la esconde.
    const css = readFileSync("src/juntos/mundo/pantalla.css", "utf8");
    expect(css).not.toMatch(/\.vp-nota(?::not\(\[data-aviso\]\))? \{ display: none/);
  });

  it("con la lista cerrada y sin sortear no se ofrece terminar el en vivo", async () => {
    h.enlace = ENLACE;
    app.frozen = { names: h.lista, listHash: "ab", sealedAt: 1, ts: 1, prize: "", round: 1 } as unknown as NonNullable<typeof app.frozen>;
    await abrirPantalla();
    expect($(".vp [data-terminar]").hidden).toBe(true);
    $(".vp [data-cerrar]").click();
    app.drawn = { beacon: {}, winners: [0] } as unknown as NonNullable<typeof app.drawn>;
    await abrirPantalla();
    expect($(".vp [data-terminar]").hidden).toBe(false);
  });

  it("lo que se toca se esconde solo y vuelve al mover el mouse", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const abierta = abrirPantalla();
      await vi.advanceTimersByTimeAsync(100);
      await abierta;
      const vp = $(".vp");
      (document.activeElement as HTMLElement).blur();
      await vi.advanceTimersByTimeAsync(ESCONDER_MS + 50);
      expect(vp.hasAttribute("data-quieta")).toBe(true);
      vp.dispatchEvent(new Event("pointermove", { bubbles: true }));
      expect(vp.hasAttribute("data-quieta")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("se cierra con Escape y el foco vuelve, y si sale el juego se va sola", async () => {
    await abrirPantalla($("#abre"));
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".vp")).toBeNull();
    await abrirPantalla();
    $("#stadium").style.display = "block";
    await vi.waitFor(() => expect(document.querySelector(".vp")).toBeNull());
  });

  it("abierta desde Detalles, que ya se cerró, el foco vuelve a su botón", async () => {
    // Sin dibujar, jsdom no dice qué se ve: acá se ve solo el de Detalles.
    const deDetalles = document.createElement("button"), chip = document.createElement("button");
    deDetalles.id = "mundo-abrir-detalles";
    chip.id = "mundo-pantalla";
    deDetalles.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.append(chip, deDetalles);
    await abrirPantalla(chip);
    $(".vp [data-cerrar]").click();
    expect(document.activeElement).toBe(deDetalles);
  });

  it("abierta dos veces, hay una sola", async () => {
    await Promise.all([abrirPantalla(), abrirPantalla()]);
    expect(document.querySelectorAll(".vp")).toHaveLength(1);
  });
});

describe("con el en vivo de otra cuenta en la misma compu", () => {
  const visibles = (): string[] => [...document.querySelectorAll<HTMLButtonElement>(".vp-mandos button")].filter((b) => !b.hidden).map((b) => b.textContent || (b.getAttribute("aria-label") ?? ""));
  beforeEach(() => void (h.ajena = true));

  it("lo dice, y abrir uno nuevo pide confirmarlo: el primer toque cuenta qué pasa con el que ya se mandó", async () => {
    await abrirPantalla($("#abre"));
    expect($(".vp-nota").hidden).toBe(false);
    expect($(".vp-nota").textContent).toBe("El enlace que ya se mandó es de otra cuenta y está en pausa. Volvé a esa cuenta para seguir con ese, o abrí uno nuevo.");
    expect(visibles()).toEqual(["Abrir uno nuevo", "Cerrar la pantalla"]);
    expect($(".vp-estado").textContent).toBe("");
    // Es la tecla, y una sola a la vista.
    const teclas = (): string[] => [...document.querySelectorAll<HTMLButtonElement>(".vp .vp-tecla")].filter((b) => !b.hidden).map((b) => b.textContent ?? "");
    expect(teclas()).toEqual(["Abrir uno nuevo"]);
    $(".vp [data-terminar]").click();
    expect(teclas()).toEqual([]);
    expect(h.abrio).not.toHaveBeenCalled();
    expect($(".vp-nota").textContent).toBe("El enlace anterior deja de andar, y se borra su lista. Quien lo tenga va a necesitar el nuevo.");
    expect(visibles()).toEqual(["Sí, abrir uno nuevo", "No, seguir", "Cerrar la pantalla"]);
    // Decir que no lo deja como estaba.
    $(".vp [data-dejarlo]").click();
    expect(visibles()).toEqual(["Abrir uno nuevo", "Cerrar la pantalla"]);
    $(".vp [data-terminar]").click();
    $(".vp [data-terminar]").click();
    await vi.waitFor(() => expect($<HTMLButtonElement>(".vp [data-mandar]").disabled).toBe(false));
    expect(h.abrio).toHaveBeenCalledTimes(1);
    expect(h.terminar).not.toHaveBeenCalled();
    expect(visibles()).toEqual(["Mandar al grupo", "Cerrar la pantalla"]);
    expect($(".vp-enlace").textContent).toBe("tinkazo.example.org/v/Abcd1234#clave");
  });

  it("con la lista cerrada y sin sortear también se puede", async () => {
    app.frozen = { names: h.lista, listHash: "ab".repeat(32), prize: "Bici" } as NonNullable<typeof app.frozen>;
    await abrirPantalla($("#abre"));
    expect(visibles()).toEqual(["Abrir uno nuevo", "Cerrar la pantalla"]);
  });

  it("desde la lista en grande pregunta lo mismo, y mientras tanto el QR sigue siendo el de la lista", async () => {
    await abrirPantalla($("#abre"), { lista: true });
    expect($(".vp-nota").hidden).toBe(true);
    $(".vp [data-invitar]").click();
    expect(h.abrio).not.toHaveBeenCalled();
    expect($(".vp-nota").hidden).toBe(false);
    expect($(".vp-nota").textContent).toContain("El enlace anterior deja de andar");
    expect(document.activeElement).toBe($(".vp [data-dejarlo]"));
    $(".vp [data-dejarlo]").click();
    expect($(".vp [data-invitar]").hidden).toBe(false);
    expect(document.activeElement).toBe($(".vp [data-invitar]"));
    $(".vp [data-invitar]").click();
    $(".vp [data-terminar]").click();
    await vi.waitFor(() => expect(h.pintar.mock.calls.at(-1)?.[0]).toBe(ENLACE));
    expect(h.abrio).toHaveBeenCalledTimes(1);
  });

  it("en un sorteo que no se mira en el celular no ofrece abrir ninguno", async () => {
    h.sePuede = false;
    await abrirPantalla($("#abre"));
    expect(visibles()).toEqual(["Cerrar la pantalla"]);
    expect($(".vp-nota").hidden).toBe(true);
  });
});

describe("dónde va el QR en una pantalla parada", () => {
  // Lo que mide cada cosa en un celular chico, en uno común y en una tele vertical.
  const casos = [
    { hasta: 404, lado: 176, textos: 32, enlace: 58 },
    { hasta: 638, lado: 261, textos: 38, enlace: 65 },
    { hasta: 1574, lado: 595, textos: 86, enlace: 90 },
  ];
  it("nunca tapa lo de arriba ni a la gente, por más que el título y los premios ocupen", () => {
    for (const c of casos) for (const parte of [0.3, 0.4, 0.5, 0.6]) {
      const desde = Math.round(c.hasta * parte), r = lugarDelQr({ desde, ...c }), dice = JSON.stringify({ desde, ...c, r });
      expect(r.arriba, dice).toBeGreaterThan(desde);
      if (r.lado > 110) expect(r.arriba + r.lado + c.textos + (r.justo ? 0 : c.enlace), dice).toBeLessThanOrEqual(c.hasta);
      expect(r.lado, dice).toBeLessThanOrEqual(c.lado);
    }
  });
  it("con lugar de sobra queda del tamaño que tiene que tener, con el enlace escrito", () => {
    expect(lugarDelQr({ desde: 200, hasta: 1574, lado: 595, textos: 86, enlace: 90 })).toMatchObject({ lado: 595, justo: false });
  });
  it("si queda chico, el enlace escrito le deja su lugar", () => {
    expect(lugarDelQr({ desde: 270, hasta: 500, lado: 200, textos: 30, enlace: 60 })).toMatchObject({ lado: 176, justo: true });
  });
});

describe("Ver la lista en grande, con la cara del mundo", () => {
  const nombres = (): (string | null)[] => [...document.querySelectorAll(".vp-nombres li")].map((x) => x.textContent);
  const verla = async (): Promise<void> => (await import("../../ui/sala")).mostrarLista($("#abre"));
  beforeEach(() => {
    document.body.dataset.mundo = "1";
  });
  afterEach(() => {
    delete document.body.dataset.mundo;
  });

  it("muestra todos los nombres, marca los repetidos y dice la huella", async () => {
    h.lista = ["Ana Quispe", "Beto Rojas", "Ana Quispe"];
    await verla();
    expect($(".vp h2").textContent).toBe("La lista, antes de sellar");
    expect(nombres()).toEqual(["Ana Quispe repetido", "Beto Rojas", "Ana Quispe repetido"]);
    expect($(".vp-cuenta").textContent).toBe("2 personas, 3 participaciones");
    expect($(".vp-huella b").textContent).toBe(bytesToHex(listHash(h.lista)).slice(0, 12));
    h.lista = ["Nora Vargas", "Beto Rojas"];
    $("#names").append(document.createElement("i"));
    await vi.waitFor(() => expect(nombres()).toEqual(["Nora Vargas", "Beto Rojas"]));
  });

  it("cerrada sin sello dice que no se puede comprobar, y también en el enlace", async () => {
    app.frozen = { names: h.lista, listHash: bytesToHex(listHash(h.lista)), sealedAt: 1, ts: 1, prize: "", round: 1, sinSello: true } as unknown as NonNullable<typeof app.frozen>;
    h.nace = null;
    h.sePuede = false;
    await verla();
    expect($(".vp h2").textContent).toBe("Lista cerrada, sin sello");
    expect($(".vp-pie").textContent).toContain("no se puede comprobar");
    expect(new URL(h.pintar.mock.calls.at(-1)?.[0] as string).searchParams.get("sellada")).toBe("sin");
  });

  it("sin internet el QR está igual, para buscarse en la lista", async () => {
    h.nace = null;
    await verla();
    expect($<HTMLImageElement>(".vp-qr img").hidden).toBe(false);
    expect(h.pintar.mock.calls.every(([u]) => new URL(u as string).pathname === "/lista.html")).toBe(true);
    expect(nombres()).toHaveLength(3);
    // El QR que está sirve: no se dice que algo falló encima de los nombres.
    expect($(".vp-estado").textContent).toBe("");
    expect(document.querySelector(".vp-qr .vp-boton")).toBeNull();
  });

  it("ver la lista no abre un en vivo que nadie pidió", async () => {
    await verla();
    expect(h.pidio).not.toHaveBeenCalled();
    expect(h.pintar.mock.calls.map(([u]) => new URL(u as string).pathname)).toEqual(["/lista.html"]);
    expect(document.querySelector(".vp-nota:not([hidden])")).toBeNull();
  });

  it("Que lo vean en su celular está ahí mismo: abre el en vivo, y el QR pasa a ser el del evento", async () => {
    await verla();
    const invitar = $(".vp [data-invitar]"), mandar = $(".vp [data-mandar]");
    expect(invitar.hidden).toBe(false);
    expect(invitar.textContent).toBe("Que lo vean en su celular");
    // Una sola acción principal.
    expect(document.querySelectorAll(".vp-tecla:not([hidden])")).toHaveLength(1);
    invitar.click();
    await vi.waitFor(() => expect(h.pintar.mock.calls.at(-1)?.[0]).toBe(ENLACE));
    await vi.waitFor(() => expect(invitar.hidden).toBe(true));
    expect(h.pidio).toHaveBeenCalledTimes(1);
    expect([...document.querySelectorAll(".vp-tecla:not([hidden])")]).toEqual([mandar]);
    expect($(".vp-qr p").textContent).toBe("Escaneá y miralo en tu celular");
    expect($(".vp-nota").textContent).toContain("Dejá esta página abierta");
    expect($(".vp [data-terminar]").hidden).toBe(true);
    mandar.click();
    expect(h.mandar.mock.calls[0]?.[0]).toContain(ENLACE);
  });

  it("si el en vivo no se pudo abrir lo dice, y queda el QR de la lista", async () => {
    h.nace = null;
    await verla();
    $(".vp [data-invitar]").click();
    await vi.waitFor(() => expect($(".vp-nota").hidden).toBe(false));
    expect($(".vp-nota").textContent).toContain("Revisá tu conexión");
    expect(new URL(h.pintar.mock.calls.at(-1)?.[0] as string).pathname).toBe("/lista.html");
    expect($<HTMLButtonElement>(".vp [data-invitar]").disabled).toBe(false);
  });

  it("con la lista cerrada, con un en vivo que ya está o si este sorteo no se sigue, esa acción no está", async () => {
    const esta = async (): Promise<boolean> => {
      await verla();
      const si = !$(".vp [data-invitar]").hidden;
      $(".vp [data-cerrar]").click();
      return si;
    };
    expect(await esta()).toBe(true);
    h.sePuede = false;
    expect(await esta()).toBe(false);
    Object.assign(h, { sePuede: true, enlace: ENLACE });
    expect(await esta()).toBe(false);
    h.enlace = null;
    app.frozen = { names: h.lista, listHash: bytesToHex(listHash(h.lista)), sealedAt: 1, ts: 1, prize: "", round: 1 } as unknown as NonNullable<typeof app.frozen>;
    expect(await esta()).toBe(false);
  });

  it("el enlace se copia, el de la lista o el del evento, y si no se puede queda escrito", async () => {
    await verla();
    const copiar = $(".vp [data-copiar]");
    expect(copiar.textContent).toBe("Copiar enlace");
    copiar.click();
    expect(new URL(h.copiar.mock.calls[0]?.[0] as string).pathname).toBe("/lista.html");
    $(".vp [data-cerrar]").click();
    h.enlace = ENLACE;
    h.copiar.mockReturnValue(false);
    await verla();
    $(".vp [data-copiar]").click();
    await vi.waitFor(() => expect($<HTMLInputElement>(".vp-a-mano").value).toBe(ENLACE));
  });

  it("si el en vivo ya está, de esta pestaña o de otra, el QR es ese: uno solo para todo el evento", async () => {
    for (const cual of ["enlace", "deOtra"] as const) {
      Object.assign(h, { enlace: null, deOtra: null, [cual]: ENLACE });
      h.pintar.mockReset();
      await verla();
      expect(h.pintar.mock.calls.map(([u]) => new URL(u as string).pathname)).toEqual(["/v/Abcd1234"]);
      $(".vp [data-cerrar]").click();
    }
    expect(h.pidio).not.toHaveBeenCalled();
  });

  it("si este sorteo no se sigue en vivo, el QR es el de la lista aunque haya un en vivo abierto", async () => {
    Object.assign(h, { enlace: ENLACE, sePuede: false });
    await verla();
    expect(h.pintar.mock.calls.map(([u]) => new URL(u as string).pathname)).toEqual(["/lista.html"]);
  });
});

describe("la pantalla grande con el nombre del enlace (#535)", () => {
  afterEach(() => void vi.unstubAllEnvs());

  it("con la bandera apagada no hay nada del nombre", async () => {
    await abrirPantalla($("#abre"));
    expect(document.querySelector(".vp-nom")).toBeNull();
    expect(n.puestas).toBe(0);
  });

  it("muestra la dirección en lugar del enlace entero, y Mandar y Copiar la llevan", async () => {
    vi.stubEnv("VITE_NOMBRES", "1");
    await abrirPantalla($("#abre"));
    await vi.waitFor(() => expect(n.puestas).toBe(1));
    n.cambiar?.(null);
    // El enlace entero escrito le deja su lugar al botón del nombre, y se puede copiar.
    await vi.waitFor(() => expect($(".vp-enlace").hidden).toBe(true));
    expect($(".vp [data-copiar]").hidden).toBe(false);
    n.cambiar?.("https://tinkazo.example.org/devfest");
    expect($(".vp-nota span").textContent).toContain("cada quien escribe su nombre");
    $(".vp [data-mandar]").click();
    expect(h.mandar.mock.calls[0]?.[0]).toContain("https://tinkazo.example.org/devfest");
    $(".vp [data-copiar]").click();
    expect(h.copiar).toHaveBeenLastCalledWith("https://tinkazo.example.org/devfest");
    // El QR sigue con el enlace, que abre en el acto.
    expect(h.pintar.mock.calls.at(-1)?.[0]).toBe(ENLACE);
  });

  it("con la lista en grande el QR queda de su tamaño, y en la de invitar le deja su lugar a la gente", async () => {
    vi.stubEnv("VITE_NOMBRES", "1");
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    h.enlace = ENLACE;
    // Lo que mide cada cosa en esa pantalla. En la lista la gente está escondida, y lo escondido mide cero.
    const mide = (e: HTMLElement, gente: number, nombre: number, qr: number): number =>
      e.matches(".vp-gente") ? (e.closest("[data-lista]") ? 0 : gente) : e.matches(".vp-nom") ? nombre : e.matches(".vp-qr") ? qr : 0;
    const espias = [
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return mide(this, 222, 160, 0); }),
      vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return mide(this, 546, 0, 92); }),
    ];
    try {
      const lado = async (lista: boolean): Promise<number> => {
        h.pintar.mockReset();
        await abrirPantalla($("#abre"), { lista });
        $(".vp [data-cerrar]").click();
        return h.pintar.mock.calls.at(-1)?.[1] as number;
      };
      expect(await lado(true)).toBe(Math.floor(1366 * 0.24));
      expect(await lado(false)).toBe(Math.floor(546 + 768 * 0.02 - 92 - (160 + 768 * 0.02)));
    } finally {
      for (const e of espias) e.mockRestore();
    }
  });
});
