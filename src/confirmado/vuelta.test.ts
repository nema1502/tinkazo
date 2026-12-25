// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conLaSesionDeAna, ESPERANDO, LISTA, LUGARES, navegadorDeMentira, paginaDeMentira, pantalla, PERSONA, REVISION, servicioDeMentira, tecla, TEXTO, uno, VALE, botonQueDice } from "./ayuda-de-pruebas";

/** Volver de la página de Didit, recargar esperando, y el celular de quien empezó en la compu. */

const momento = vi.hoisted(() => ({ si: false }));
// Sin placa no hay retratos: va la figura.
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => momento.si }));

const VUELVE = `/?lang=es&verificationSessionId=${REVISION}&status=Approved`;
const no = (motivo: string): unknown => ({ estado: "no", motivo, lugares: LUGARES });
/** Lo que oye cada carga de la página se suelta al terminar: si no, la de una prueba contesta en la siguiente. */
let soltar: (() => void)[] = [];
let v: typeof import("./ventana"), a: typeof import("./arranque"), marcas: typeof import("./marcas");
beforeEach(async () => {
  vi.resetModules();
  const oir = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((...x: Parameters<typeof oir>) => {
    soltar.push(() => document.removeEventListener(...x));
    oir(...x);
  });
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  momento.si = false;
  navegadorDeMentira();
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  history.replaceState(null, "", "/");
  [v, a, marcas] = await Promise.all([import("./ventana"), import("./arranque"), import("./marcas")]);
});
afterEach(async () => {
  v.cerrarLaVentana();
  (await import("./seguir")).dejarDeSeguir();
  for (const f of soltar) f();
  soltar = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("con su sesión: borra el número de la dirección enseguida, avisa que volvió y sale la fiesta", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /vuelta": [[200, LISTA]] });
  marcas.marcar(PERSONA, { fue: Date.now(), a: "#sortear" });
  const va = a.arrancar(paginaDeMentira());
  await vi.waitFor(() => expect(location.search).toBe("?lang=es"));
  await va;
  await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
  // Vuelve a la herramienta, que es de donde salió.
  expect(location.hash).toBe("#sortear");
  expect(s.pedidos.map((p) => [p.ruta, p.cuerpo])).toEqual([["POST /vuelta", { revision: REVISION }]]);
  expect(marcas.marcasDe(PERSONA)).toMatchObject({ fiesta: true });
  expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
});

it("si el resultado no está, espera. Si la persona vuelve con un no, se lo dice", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  servicioDeMentira({ "POST /vuelta": [[200, ESPERANDO]], "GET /": [[200, no("vencido")]] });
  await a.arrancar(paginaDeMentira());
  expect(pantalla()).toBe("vuelta");
  expect(marcas.marcasDe(PERSONA).volvio).toBe(true);
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(pantalla()).toBe("vencido"));
});

it("en un celular sin sesión pide entrar ahí, dice que puede ser de otra cuenta y nunca muestra un nombre. No lo empecé yo la anula", async () => {
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /anular": [[200, { anulada: true }]] });
  await a.arrancar(paginaDeMentira({ sesion: () => null }));
  expect(pantalla()).toBe("celfin");
  // Volver a la compu no confirma nada: lo que falta es entrar en este aparato.
  expect(uno("#cf-dice")?.textContent).toBe("Para terminar, entrá con tu cuenta en este aparato. ¿No lo empezaste vos? Anulala y tu nombre no queda en otra cuenta.");
  expect(tecla()?.textContent).toBe("Entrar");
  expect(s.pedidos).toEqual([]);
  expect(document.body.textContent).not.toMatch(/Ana|Rojas/u);
  botonQueDice("No lo empecé yo, anularla")?.click();
  await vi.waitFor(() => expect(pantalla()).toBe("anulada"));
  expect(s.pedidos.map((p) => p.sesion)).toEqual([null]);
  // Anulada, no queda nada que seguir.
  expect(marcas.tomarLaQueFalta()).toBeNull();
});

it.each([[false, false], [false, true], [true, false], [true, true]])("después de entrar sigue sola, con el mismo número (recargó: %s, se fue de este aparato: %s)", async (recarga, seFueDeAca) => {
  history.replaceState(null, "", VUELVE);
  if (seFueDeAca) marcas.marcar(PERSONA, { fue: Date.now() });
  const s = servicioDeMentira({ "POST /vuelta": [[200, no("vencido")]] });
  let adentro = false;
  const p = paginaDeMentira({ sesion: () => (adentro ? { address: PERSONA, label: "Tinkazo" } : null) });
  await a.arrancar(p);
  expect(pantalla()).toBe(seFueDeAca ? "entrar" : "celfin");
  tecla()?.click();
  expect(p.entrar).toHaveBeenCalledTimes(1);
  expect(s.pedidos).toEqual([]);
  conLaSesionDeAna();
  adentro = true;
  if (recarga) {
    for (const f of soltar) f();
    vi.resetModules();
    [v, a, marcas] = await Promise.all([import("./ventana"), import("./arranque"), import("./marcas")]);
    await a.arrancar(p);
  } else document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: PERSONA }));
  await vi.waitFor(() => expect(pantalla()).toBe("vencido"));
  expect(s.pedidos.map((x) => [x.ruta, x.cuerpo])).toEqual([["POST /vuelta", { revision: REVISION }]]);
});

it("quien ya había salido bien y entra desde el aparato de las fotos queda confirmado: se manda también su otra conexión, una vez", async () => {
  conLaSesionDeAna();
  marcas.marcar(PERSONA, { volvio: true });
  const falta = [200, { estado: "volver", vence: 1, falta: "conexion", texto: TEXTO, lugares: LUGARES }] as const;
  const s = servicioDeMentira({ "GET /": [falta], "POST /vuelta": [falta] }, { vale: VALE }), { preguntar } = await import("./seguir"), { ana } = await import("./ayuda-de-pruebas");
  await preguntar(ana());
  await preguntar(ana());
  expect(s.de("POST /vuelta").map((p) => p.cuerpo)).toEqual([{ vale: VALE }]);
});

it("con el código para anotarse a la vista de la sala no se abre nada solo, y al cerrarlo sí", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  conLaSesionDeAna();
  document.body.innerHTML = '<div class="campana-grande sala"></div>';
  marcas.marcar(PERSONA, { volvio: true });
  servicioDeMentira({ "GET /": [[200, LISTA]] });
  await a.arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(20_000);
  expect(uno(".cf")).toBeNull();
  uno(".sala")?.remove();
  await vi.advanceTimersByTimeAsync(1100);
  expect(uno(".cf")).not.toBeNull();
});

it("si la abrió otra cuenta lo dice, y no queda esperando nada", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /vuelta": [[409, { motivo: "otra-cuenta", texto: { es: "a", en: "b" } }]], "POST /anular": [[200, { anulada: true }]] });
  await a.arrancar(paginaDeMentira());
  await vi.waitFor(() => expect(pantalla()).toBe("otracuenta"));
  expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
  botonQueDice("Anularla")?.click();
  await vi.waitFor(() => expect(pantalla()).toBe("anulada"));
  expect(s.de("POST /anular").map((p) => p.cuerpo)).toEqual([{ revision: REVISION }]);
});

it("sin internet al volver, Probar de nuevo manda otra vez la vuelta y no se pierde", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /vuelta": ["sin-red", [200, no("cara")]] });
  await a.arrancar(paginaDeMentira());
  await vi.waitFor(() => expect(pantalla()).toBe("sinred"));
  tecla()?.click();
  await vi.waitFor(() => expect(pantalla()).toBe("cara"));
  expect(s.de("POST /vuelta")).toHaveLength(2);
});

it("un número que no es de una revisión se borra igual y no se manda a ningún lado", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", "/?verificationSessionId=%3Cimg%3E");
  const s = servicioDeMentira({});
  await a.arrancar(paginaDeMentira());
  expect(location.search).toBe("");
  expect(uno(".cf")).toBeNull();
  expect(s.pedidos).toEqual([]);
});

it("si al volver hay un sorteo en marcha, espera a que se cierre su resultado", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  servicioDeMentira({ "POST /vuelta": [[200, no("cara")]] });
  momento.si = true;
  await a.arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(30_000);
  expect(uno(".cf")).toBeNull();
  momento.si = false;
  await vi.advanceTimersByTimeAsync(1100);
  expect(pantalla()).toBe("cara");
});

it("al recargar esperando, el resultado sale solo. Armando la lista, espera", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  conLaSesionDeAna();
  document.body.innerHTML = '<textarea id="ta">Nora</textarea>';
  marcas.marcar(PERSONA, { volvio: true });
  servicioDeMentira({ "GET /": [[200, no("cara")]] });
  await a.arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(5000);
  expect(uno(".cf")).toBeNull();
  (uno<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement).value = "";
  await vi.advanceTimersByTimeAsync(1100);
  expect(pantalla()).toBe("cara");
});

it.each([["la fiesta", LISTA], ["un no", no("cara")]])("con una ventana de armar el sorteo abierta y la lista vacía, %s espera a que la cierre", async (_, r) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  conLaSesionDeAna();
  document.body.innerHTML = '<textarea id="ta"></textarea><dialog open></dialog>';
  marcas.marcar(PERSONA, { volvio: true });
  servicioDeMentira({ "GET /": [[200, r]] });
  await a.arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(5_000);
  expect(uno(".cf")).toBeNull();
  expect(marcas.marcasDe(PERSONA).fiesta).toBeUndefined();
  uno("dialog")?.removeAttribute("open");
  await vi.advanceTimersByTimeAsync(1_100);
  expect(uno(".cf")).not.toBeNull();
});

it("al volver de Didit tampoco se pone encima de una ventana de armar el sorteo", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  conLaSesionDeAna();
  document.body.innerHTML = "<dialog open></dialog>";
  history.replaceState(null, "", VUELVE);
  servicioDeMentira({ "POST /vuelta": [[200, no("cara")]] });
  await a.arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(5_000);
  expect(uno(".cf")).toBeNull();
  uno("dialog")?.removeAttribute("open");
  await vi.advanceTimersByTimeAsync(1_100);
  expect(pantalla()).toBe("cara");
});

/** Otra carga de la herramienta, en la compu. `como`: recargada, o por el botón de atrás. */
async function otraCarga(como: "reload" | "back_forward"): Promise<{ ventana: typeof import("./ventana"); seguir: typeof import("./seguir") }> {
  vi.resetModules();
  navegadorDeMentira({ compu: true });
  Object.defineProperty(performance, "getEntriesByType", { value: () => [{ type: como }], configurable: true });
  await (await import("./arranque")).arrancar(paginaDeMentira());
  return { ventana: await import("./ventana"), seguir: await import("./seguir") };
}

it("en la compu, al entrar o recargar no se abre nada, y el resultado se sigue preguntando. Con el botón de atrás dice que siga en el celular, una vez", async () => {
  conLaSesionDeAna();
  marcas.marcar(PERSONA, { fue: Date.now() });
  const s = servicioDeMentira({ "GET /": [[200, ESPERANDO]] });
  // En el celular tampoco aparece nada solo.
  await a.arrancar(paginaDeMentira());
  expect([uno(".cf"), s.pedidos.length]).toEqual([null, 0]);
  for (const [como, sale] of [["reload", undefined], ["back_forward", "compuespera"], ["back_forward", undefined], ["reload", undefined]] as const) {
    const m = await otraCarga(como);
    expect(pantalla(), como).toBe(sale);
    expect(m.seguir.seSigue(PERSONA)).toBe(true);
    m.ventana.cerrarLaVentana();
    m.seguir.dejarDeSeguir();
  }
  Reflect.deleteProperty(performance, "getEntriesByType");
});

it("quien ya terminó y eligió en su celular no recibe ninguna ventana en la compu", async () => {
  conLaSesionDeAna();
  marcas.marcar(PERSONA, { fue: Date.now() });
  servicioDeMentira({ "GET /": [[200, { ...LISTA, mostrar: "completo" }]] });
  await otraCarga("reload");
  expect(uno(".cf")).toBeNull();
  // Y no se vuelve a preguntar en la próxima carga.
  expect(marcas.marcasDe(PERSONA).fue).toBeUndefined();
  Reflect.deleteProperty(performance, "getEntriesByType");
});

/** Vuelve de Didit, y el servicio contesta recién cuando se lo pide la prueba. Mientras, cierra la ventana y sigue con su lista. */
async function cierraYArma(r: readonly [number, unknown] | "sin-red"): Promise<{ contestar: () => void; s: ReturnType<typeof servicioDeMentira>; va: Promise<void> }> {
  conLaSesionDeAna();
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /vuelta": [r], "GET /": [[200, ESPERANDO]] }), deMentira = fetch;
  let contestar = (): void => undefined;
  const cuando = new Promise<void>((listo) => (contestar = listo));
  vi.stubGlobal("fetch", async (u: string, o?: RequestInit) => {
    if (String(u).endsWith("/vuelta")) await cuando;
    return deMentira(u, o);
  });
  const va = a.arrancar(paginaDeMentira());
  await vi.waitFor(() => expect(pantalla()).toBe("vuelta"));
  tecla()?.click();
  expect(uno(".cf")).toBeNull();
  (uno<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement).value = "Nora";
  return { contestar, s, va };
}

it.each([["la fiesta", [200, LISTA]], ["un no", [200, no("cara")]], ["otra cuenta", [409, { motivo: "otra-cuenta" }]]] as const)("si cerró la ventana y arma su lista, %s no se le abre encima: espera a que quede libre", async (_, r) => {
  const { contestar, va } = await cierraYArma(r);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  contestar();
  await va;
  await vi.advanceTimersByTimeAsync(5_000);
  expect(uno(".cf")).toBeNull();
  (uno<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement).value = "";
  await vi.advanceTimersByTimeAsync(1_100);
  expect(uno(".cf")).not.toBeNull();
});

it("un error con la ventana cerrada no se abre nunca solo, y el resultado se sigue preguntando", async () => {
  const { contestar, va } = await cierraYArma("sin-red");
  (uno<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement).value = "";
  contestar();
  await va;
  expect(uno(".cf")).toBeNull();
  expect((await import("./seguir")).seSigue(PERSONA)).toBe(true);
});

it.each([["la fiesta", LISTA, "momento", "sin-red"], ["un no", no("cara"), "cara", [502, {}]], ["lo que falta", { estado: "volver", vence: 1, falta: "conexion", texto: TEXTO, lugares: LUGARES }, "volver", "sin-red"]] as const)("un error que llega tarde no tapa %s, que ya se supo preguntando", async (_, r, cual, tarde) => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  servicioDeMentira({ "POST /vuelta": [tarde], "GET /": [[200, r]] });
  const deMentira = fetch;
  let contestar = (): void => undefined;
  const cuando = new Promise<void>((listo) => (contestar = listo));
  vi.stubGlobal("fetch", async (u: string, o?: RequestInit) => {
    if (String(u).endsWith("/vuelta")) await cuando;
    return deMentira(u, o);
  });
  const va = a.arrancar(paginaDeMentira());
  await vi.waitFor(() => expect(pantalla()).toBe("vuelta"));
  const { preguntar } = await import("./seguir"), { ana } = await import("./ayuda-de-pruebas");
  // Lo que falta se avisa solo una vez, y ese aviso también viaja por la misma ruta.
  if (cual === "volver") (await import("./seguir")).anotar(ana(), (await import("./estado")).leer(200, r));
  else await preguntar(ana());
  await vi.waitFor(() => expect(pantalla()).toBe(cual));
  if (cual === "momento") await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
  contestar();
  await va;
  await new Promise((x) => setTimeout(x, 20));
  expect(pantalla()).toBe(cual);
  if (cual === "momento") expect(uno(".cf-m")).not.toBeNull();
});

it("sin nada pendiente, entrar no pregunta nada", async () => {
  conLaSesionDeAna();
  const s = servicioDeMentira({});
  await a.arrancar(paginaDeMentira());
  await new Promise((r) => setTimeout(r, 20));
  expect(s.pedidos).toEqual([]);
  expect(uno(".cf")).toBeNull();
});

it("la fila de los juegos: abre la pantalla que va, y sin nadie adentro lleva a entrar", async () => {
  const p = paginaDeMentira({ sesion: () => null });
  await a.arrancar(p);
  await a.abrirLosDePremio();
  expect(p.entrar).toHaveBeenCalledTimes(1);
  conLaSesionDeAna();
  marcas.marcar(PERSONA, { fiesta: true });
  const s = servicioDeMentira({ "GET /": ["sin-red"] });
  await a.arrancar(paginaDeMentira());
  // Este aparato recuerda que ya lo festejó: se contesta que sí en el acto, y se pregunta de fondo una sola vez.
  expect([a.tieneLosDePremio(), a.tieneLosDePremio()]).toEqual([true, true]);
  await vi.waitFor(() => expect(s.pedidos).toHaveLength(1));
  s.rutas["GET /"] = ["sin-red", [200, LISTA]];
  await a.abrirLosDePremio();
  expect(pantalla()).toBe("sinred");
  tecla()?.click();
  await vi.waitFor(() => expect(pantalla()).toBe("mostrar"));
  expect(a.tieneLosDePremio()).toBe(true);
});

it("a quien nunca lo hizo, la fila le dice que no, y si en otro aparato ya está, avisa", async () => {
  conLaSesionDeAna();
  servicioDeMentira({ "GET /": [[200, LISTA]] });
  await a.arrancar(paginaDeMentira());
  const aviso = vi.fn();
  document.addEventListener("tinkazo:confirmado", aviso);
  expect(a.tieneLosDePremio()).toBe(false);
  await vi.waitFor(() => expect(aviso).toHaveBeenCalled());
  expect(a.tieneLosDePremio()).toBe(true);
  // En pleno sorteo no se pregunta nada.
  expect(uno(".cf")).toBeNull();
});

it("si al volver su sesión ya no sirve, sale de esa, entra y se sigue con el mismo número", async () => {
  conLaSesionDeAna();
  history.replaceState(null, "", VUELVE);
  const s = servicioDeMentira({ "POST /vuelta": [[401, { motivo: "sesion", texto: TEXTO }], [200, no("vencido")]] });
  let adentro = true;
  const p = paginaDeMentira({ sesion: () => (adentro ? { address: PERSONA, label: "Tinkazo" } : null) });
  await a.arrancar(p);
  await vi.waitFor(() => expect(pantalla()).toBe("entrar"));
  tecla()?.click();
  expect([vi.mocked(p.cambiarDeCuenta).mock.calls.length, vi.mocked(p.entrar).mock.calls.length]).toEqual([1, 0]);
  adentro = false;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
  adentro = true;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: PERSONA }));
  await vi.waitFor(() => expect(pantalla()).toBe("vencido"));
  expect(s.pedidos.map((x) => x.cuerpo)).toEqual([{ revision: REVISION }, { revision: REVISION }]);
});
