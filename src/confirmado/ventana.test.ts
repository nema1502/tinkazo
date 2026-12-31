// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ana, botonQueDice, ENLACE, ESPERANDO, LISTA, LUGARES, NADA, navegadorDeMentira, paginaDeMentira, pantalla, PERSONA, REVISION, servicioDeMentira, tecla, TEXTO, uno } from "./ayuda-de-pruebas";

/** La ventana de verificar la cuenta: qué se pide y cuándo, a dónde lleva cada toque, y el foco. */

const momento = vi.hoisted(() => ({ si: false }));
// Sin placa no hay retratos: va la figura.
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => momento.si }));

type M = typeof import("./ventana");
let m: M, marcas: typeof import("./marcas"), se: typeof import("./seguir"), app: typeof import("../state").app;
const viajes: string[] = [];
const no = (motivo: string): unknown => ({ estado: "no", motivo, lugares: LUGARES });
const llega = (p: string): Promise<void> => vi.waitFor(() => expect(pantalla()).toBe(p));
const escribir = (id: string, texto: string): void => {
  const i = uno<HTMLInputElement>(id) as HTMLInputElement;
  i.value = texto;
  i.dispatchEvent(new Event("input", { bubbles: true }));
};
const aceptar = (): void => uno<HTMLInputElement>('.cf input[type="checkbox"]')?.click();

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = '<button id="de-antes">x</button>';
  momento.si = false;
  viajes.length = 0;
  navegadorDeMentira();
  [m, marcas, se, { app }] = await Promise.all([import("./ventana"), import("./marcas"), import("./seguir"), import("../state")]);
  m.viaje.a = (u) => void viajes.push(u);
});
afterEach(async () => {
  m.cerrarLaVentana();
  se.dejarDeSeguir();
  const { setLang } = await import("../i18n");
  setLang("es");
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("qué se abre y el nombre", () => {
  it("la casilla nace sin marcar, y sin ella no se avanza ni se pide nada", () => {
    const s = servicioDeMentira({});
    m.abrirVentana(ana(), "que");
    const casilla = uno<HTMLInputElement>('.cf input[type="checkbox"]');
    expect(casilla?.checked).toBe(false);
    expect(tecla()?.getAttribute("aria-disabled")).toBe("true");
    tecla()?.click();
    expect(pantalla()).toBe("que");
    expect(document.activeElement).toBe(casilla);
    // En un celular ese foco no se ve: la casilla que falta se marca, y el lector sabe qué le falta al botón.
    expect(uno(".cf-casilla")?.classList.contains("cf-falta")).toBe(true);
    expect(document.getElementById(tecla()?.getAttribute("aria-describedby") ?? "")?.textContent).toContain("Acepto que Didit");
    aceptar();
    expect(uno(".cf-casilla")?.classList.contains("cf-falta")).toBe(false);
    expect(tecla()?.getAttribute("aria-disabled")).toBe("false");
    tecla()?.click();
    expect(pantalla()).toBe("nombre");
    expect(s.pedidos).toEqual([]);
  });

  it("el nombre viene repartido, y Seguir abre la revisión y se va, con la lista guardada y una sola vez", async () => {
    const s = servicioDeMentira({ "POST /abrir": [[200, ESPERANDO]] }), pagina = await import("./pagina"), p = paginaDeMentira();
    pagina.ponerLaPagina(p);
    marcas.marcar(PERSONA, { ahoraNo: true });
    m.abrirVentana(ana(), "nombre");
    expect([uno<HTMLInputElement>("#cf-nombre")?.value, uno<HTMLInputElement>("#cf-apellido")?.value]).toEqual(["Ana", "Rojas Poma"]);
    expect(uno(".cf-adonde")?.textContent).toContain("verify.didit.me");
    const b = tecla();
    b?.click();
    b?.click();
    expect(b?.getAttribute("aria-busy")).toBe("true");
    await vi.waitFor(() => expect(viajes).toEqual([ENLACE]));
    expect(s.de("POST /abrir").map((x) => x.cuerpo)).toEqual([{ nombre: "Ana", apellido: "Rojas Poma", idioma: "es", vuelta: "/", texto: m.TEXTO_ACEPTADO }]);
    expect(m.TEXTO_ACEPTADO).toMatch(/^[a-z0-9][a-z0-9.-]{0,39}$/u);
    expect(p.guardar).toHaveBeenCalledTimes(1);
    // Empezó: el Ahora no de antes ya no vale.
    expect(marcas.marcasDe(PERSONA)).toMatchObject({ fue: expect.any(Number) });
    expect(marcas.marcasDe(PERSONA).ahoraNo).toBeUndefined();
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/Ana|Rojas|didit/iu);
  });

  it("lo que falta se dice sin preguntarle a nadie, y lo que el servicio no acepta queda en su campo, con el foco", async () => {
    const s = servicioDeMentira({ "POST /abrir": [[400, { motivo: "nombre", campo: "apellido", que: "simbolos" }]] });
    m.abrirVentana(ana({ nombre: "Ana" }), "nombre");
    tecla()?.click();
    expect(uno(".cf-ojo")?.textContent).toBe("Falta esta parte de tu nombre.");
    expect(document.activeElement?.id).toBe("cf-apellido");
    expect(s.pedidos).toEqual([]);
    escribir("#cf-apellido", "Rojas 3");
    tecla()?.click();
    await vi.waitFor(() => expect(uno(".cf-ojo")?.textContent).toBe("Acá va tu nombre, solo con letras."));
    const campo = uno<HTMLInputElement>("#cf-apellido");
    expect([campo?.value, campo?.getAttribute("aria-invalid"), campo?.getAttribute("aria-describedby"), document.activeElement === campo]).toEqual(["Rojas 3", "true", "cf-ojo", true]);
    expect(uno("#cf-nombre")?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("adentro de otra app lo dice de entrada, sin hacerla aceptar ni escribir: ofrece copiar el enlace", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14) Instagram 300.0");
    const { leer } = await import("./estado");
    for (const p of ["que", "nombre", "otronombre"] as const) {
      m.abrirVentana(ana(), p);
      expect([pantalla(), tecla()?.textContent, uno("#cf-dice")?.textContent, uno(".cf input")]).toEqual(["enapp", "Copiar el enlace", "Para seguir, abrí Tinkazo en tu navegador.", null]);
      m.cerrarLaVentana();
    }
    // Tampoco se va por el enlace de la que quedó abierta.
    se.anotar(ana(), leer(200, ESPERANDO));
    m.continuar(ana());
    expect([pantalla(), viajes.length]).toEqual(["enapp", 0]);
  });

  it("con un resultado a la vista avisa que se cierra antes de irse, también al seguir la que quedó abierta", async () => {
    const { leer } = await import("./estado"), dice = "Este resultado se cierra. Lo encontrás en Mis sorteos.";
    m.abrirVentana(ana(), "nombre");
    expect(uno(".cf")?.textContent).not.toContain(dice);
    m.cerrarLaVentana();
    Object.assign(app, { frozen: { names: ["Ana", "Beto"] }, drawn: { winners: [0] } });
    m.abrirVentana(ana(), "nombre");
    expect(uno(".cf-adonde")?.textContent).toContain(dice);
    m.cerrarLaVentana();
    // Corregir el nombre también lleva a la página de Didit.
    se.anotar(ana(), leer(200, no("otro-nombre")));
    m.abrirLoQueToca(ana());
    expect([pantalla(), uno(".cf-adonde")?.textContent]).toEqual(["otronombre", expect.stringContaining(dice)]);
    // Ahí no se dice que todo sigue igual: ese resultado se cierra.
    expect(uno(".cf")?.textContent).not.toContain("Todo lo demás sigue igual.");
    m.cerrarLaVentana();
    se.anotar(ana(), leer(200, ESPERANDO));
    m.continuar(ana());
    expect([pantalla(), uno("#cf-dice")?.textContent, viajes.length]).toEqual(["mitad", dice, 0]);
    tecla()?.click();
    expect(viajes).toEqual([ENLACE]);
    // El de la demostración no queda en ningún lado, y no se dice que sí.
    history.replaceState(null, "", "/?demo=race");
    m.abrirLoQueToca(ana());
    expect(uno(".cf")?.textContent).not.toContain(dice);
    history.replaceState(null, "", "/");
  });

  it("al corregir el nombre dice a qué página va, sin repetir lo que ya leyó", async () => {
    const { leer } = await import("./estado");
    se.anotar(ana(), leer(200, { ...no("otro-nombre") as object, antes: TEXTO }));
    m.abrirLoQueToca(ana());
    expect(pantalla()).toBe("otronombre");
    expect(uno(".cf-adonde b")?.textContent).toBe("verify.didit.me");
    expect(uno(".cf-antes")).toBeNull();
    expect(uno(".cf-ojo")?.textContent).toBe("Corregilo y seguí.");
  });

  it("con el mes lleno se dice antes de aceptar y de escribir, venga de donde venga", async () => {
    const s = servicioDeMentira({}), { leer } = await import("./estado"), lugares = { hay: false, abreEl: "2027-01-01" };
    for (const [v, abre] of [[{ ...LISTA, nombre: null, corto: null }, "que"], [{ ...ESPERANDO, enlace: null }, "que"], [no("cara"), "nombre"]] as const) {
      se.anotar(ana(), leer(200, { ...v as object, lugares }));
      m.abrirVentana(ana(), abre);
      expect([pantalla(), uno("#cf-dice")?.textContent, tecla()?.textContent]).toEqual(["lleno", "Volvé el 1 de enero.", "Está bien"]);
      m.cerrarLaVentana();
    }
    se.anotar(ana(), leer(200, { ...no("otro-nombre") as object, lugares }));
    m.abrirLoQueToca(ana());
    expect([uno(".cf .dlg-h")?.textContent, uno("#cf-nombre"), uno("#cf-dice")?.textContent]).toEqual(["El nombre no coincide", null, "Volvé el 1 de enero."]);
    expect(s.pedidos).toEqual([]);
  });

  it("antes de ir dice de hacerlo todo en un aparato, con las palabras del servicio. En una compu, aunque no las mande", async () => {
    const { leer } = await import("./estado");
    m.abrirVentana(ana(), "nombre");
    expect(uno(".cf-antes")).toBeNull();
    m.cerrarLaVentana();
    navegadorDeMentira({ compu: true });
    m.abrirVentana(ana(), "nombre");
    expect(uno(".cf-antes")?.textContent).toContain("todo en este aparato");
    m.cerrarLaVentana();
    se.anotar(ana(), leer(200, { ...NADA, antes: TEXTO }));
    m.abrirVentana(ana(), "nombre");
    expect(uno(".cf-antes")?.textContent).toBe(TEXTO.es);
  });

  it("si hoy no se puede, se dice antes de aceptar y de escribir, y no se pide nada", async () => {
    const s = servicioDeMentira({}), { leer } = await import("./estado");
    for (const [que, titulo] of [["dia", "Por hoy ya está"], ["mes", "Por este mes ya está"]] as const) {
      se.anotar(ana(), leer(200, { ...NADA, frenado: { que, reintentarEn: 1, texto: TEXTO } }));
      for (const p of ["que", "nombre"] as const) {
        m.abrirVentana(ana(), p);
        expect(pantalla()).toBe("hoy");
        expect(uno(".cf .dlg-h")?.textContent).toBe(titulo);
        expect(uno("#cf-dice")?.textContent).toBe(TEXTO.es);
        m.cerrarLaVentana();
      }
    }
    // Al otro nombre se le dice qué pasó, sin hacerle corregir algo que hoy no se puede mandar.
    se.anotar(ana(), leer(200, { ...no("otro-nombre") as object, frenado: { que: "persona", texto: TEXTO } }));
    m.abrirLoQueToca(ana());
    expect([uno(".cf .dlg-h")?.textContent, uno("#cf-nombre"), uno("#cf-dice")?.textContent]).toEqual(["El nombre no coincide", null, TEXTO.es]);
    expect(s.pedidos).toEqual([]);
  });
});

describe("lo que contesta abrir", () => {
  const abrirCon = async (r: readonly [number, unknown] | "sin-red", nombre = "Ana Rojas"): Promise<ReturnType<typeof servicioDeMentira>> => {
    const s = servicioDeMentira({ "POST /abrir": [r, [200, ESPERANDO]], "GET /": [[200, LISTA]] });
    m.abrirVentana(ana({ nombre }), "nombre");
    tecla()?.click();
    return s;
  };

  it("sin internet, lo escrito sigue ahí y Probar de nuevo repite lo mismo", async () => {
    const s = await abrirCon("sin-red");
    await llega("sinred");
    expect(uno(".cf-dice")?.textContent).toContain("Lo que escribiste sigue acá.");
    tecla()?.click();
    await vi.waitFor(() => expect(viajes).toEqual([ENLACE]));
    expect(s.de("POST /abrir")).toHaveLength(2);
    expect(s.pedidos[1]?.cuerpo).toEqual(s.pedidos[0]?.cuerpo);
  });

  it("si falla el aviso después de las fotos, dejarlo para después no borra la espera", async () => {
    const { leer } = await import("./estado"), botones = (): (string | null)[] => [...document.querySelectorAll(".cf .dlg-pie button")].map((b) => b.textContent);
    const s = servicioDeMentira({ "GET /": [[200, ESPERANDO]] });
    m.abrirVentana(ana(), "sinred");
    expect(botones()).toEqual(["Probar de nuevo", "Ahora no"]);
    m.cerrarLaVentana();
    expect(s.pedidos).toEqual([]);
    se.anotar(ana(), leer(200, ESPERANDO));
    marcas.marcar(PERSONA, { fue: 1, volvio: true });
    for (const p of ["sinred", "nosalio"] as const) {
      m.abrirVentana(ana(), p);
      expect(botones()).toEqual(["Probar de nuevo", "Seguir en Tinkazo"]);
      botonQueDice("Seguir en Tinkazo")?.click();
      expect(m.hayVentana()).toBe(false);
      expect(marcas.marcasDe(PERSONA)).toMatchObject({ volvio: true });
      expect(marcas.marcasDe(PERSONA).ahoraNo).toBeUndefined();
      // Y se sigue preguntando.
      expect(se.seSigue(PERSONA)).toBe(true);
      se.dejarDeSeguir();
    }
  });

  it("si el que no contesta es el servicio, no se culpa a internet", async () => {
    await abrirCon([502, { motivo: "sin-respuesta" }]);
    await llega("nosalio");
    // Tampoco se dice que el suyo anda: desde acá no se sabe.
    expect(uno(".cf")?.textContent).not.toMatch(/internet/iu);
    expect(uno("#cf-dice")?.textContent).toBe("Probá en un rato.");
  });

  it("los topes se dicen con las palabras del servicio, como texto, y su título", async () => {
    const titulos = { persona: "Por hoy ya está", conexion: "Por hoy ya está", mes: "Por este mes ya está", hora: "Hay mucha gente ahora" };
    for (const [que, titulo] of Object.entries(titulos)) {
      await abrirCon([429, { motivo: "freno", que, texto: { es: "Mañana <b>podés</b>.", en: "Tomorrow." } }]);
      await llega("hoy");
      expect(uno(".cf .dlg-h")?.textContent).toBe(titulo);
      expect(uno("#cf-dice")?.textContent).toBe("Mañana <b>podés</b>.");
      m.cerrarLaVentana();
    }
    expect(se.estaFrenado(PERSONA)).toBe(true);
  });

  it("si ya tenía una abierta, el tope no la deja afuera: puede seguir con esa", async () => {
    await abrirCon([429, { motivo: "freno", que: "persona", texto: { es: "a", en: "b" }, abierta: { enlace: ENLACE, vence: 1 } }]);
    await llega("hoy");
    expect(tecla()?.textContent).toBe("Seguir");
    tecla()?.click();
    expect(viajes).toEqual([ENLACE]);
  });

  it("con el mes lleno va solo la fecha y una tecla, sin ningún precio", async () => {
    await abrirCon([503, { motivo: "sin-lugares", abreEl: "2027-01-01", texto: { es: "a", en: "b" } }]);
    await llega("lleno");
    expect(uno("#cf-dice")?.textContent).toBe("Volvé el 1 de enero.");
    expect([...document.querySelectorAll(".cf .dlg-pie button")].map((b) => b.textContent)).toEqual(["Está bien"]);
    expect(uno(".cf")?.textContent).not.toMatch(/US\$|2,99|comprar/iu);
    m.cerrarLaVentana();
    await abrirCon([503, { motivo: "pausado", texto: { es: "Por ahora no.", en: "Not now." } }]);
    await llega("hoy");
    expect(uno(".cf .dlg-h")?.textContent).toBe("Por ahora no se puede");
  });

  it("si ya estaba hecho en otro aparato, va a lo que tiene", async () => {
    marcas.marcar(PERSONA, { fiesta: true });
    await abrirCon([409, { motivo: "ya-esta" }]);
    await llega("mostrar");
  });

  it("si la sesión venció pide entrar, y si el servicio está apagado se cierra sin decir nada", async () => {
    const pagina = await import("./pagina"), p = paginaDeMentira();
    pagina.ponerLaPagina(p);
    await abrirCon([401, { motivo: "sesion" }]);
    await llega("entrar");
    tecla()?.click();
    // La página cree que hay alguien adentro, y esa sesión ya no sirve: primero se sale de esa.
    expect([vi.mocked(p.cambiarDeCuenta).mock.calls.length, vi.mocked(p.entrar).mock.calls.length]).toEqual([1, 0]);
    expect(m.hayVentana()).toBe(false);
    pagina.ponerLaPagina(paginaDeMentira({ sesion: () => null, entrar: p.entrar }));
    await abrirCon([401, { motivo: "sesion" }]);
    await llega("entrar");
    tecla()?.click();
    expect(p.entrar).toHaveBeenCalledTimes(1);
    await abrirCon([404, { motivo: "no-existe" }]);
    await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
    expect(se.estaApagado()).toBe(true);
  });
});

describe("cada no", () => {
  it("dice qué pasó y qué hacer, con un título que oye el lector y sin nada que se le quite", async () => {
    const esperan: [string, string, string, string][] = [
      // Sin saber por qué, no se dice que fue la foto.
      ["no-se-leyo", "noseleyo", "Esta vez no salió", "Probar de nuevo"],
      ["movida", "movida", "Salió movida", "Probar de nuevo"],
      ["otro-documento", "otrodoc", "Con ese no se puede", "Probar de nuevo"],
      ["cara", "cara", "Esta vez no salió", "Probar de nuevo"],
      ["otro-nombre", "otronombre", "El nombre no coincide", "Probar de nuevo"],
      ["vencido", "vencido", "Ese documento venció", "Probar de nuevo"],
      ["abandono", "mitad", "Quedó a la mitad", "Seguir"],
    ];
    const { leer } = await import("./estado");
    for (const [motivo, p, titulo, dice] of esperan) {
      marcas.marcar(PERSONA, { volvio: true });
      se.anotar(ana(), leer(200, no(motivo)));
      m.abrirLoQueToca(ana());
      expect(pantalla()).toBe(p);
      const v = uno('[role="dialog"].cf');
      expect(document.getElementById(v?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(titulo);
      expect(tecla()?.textContent).toBe(dice);
      expect(v?.textContent).toContain("Todo lo demás sigue igual.");
      expect(document.activeElement).toBe(v);
      // Al recargar no vuelve a salir solo.
      if (p !== "mitad") expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
      m.cerrarLaVentana();
    }
  });

  it("a quien le salió bien y le faltó algo no se le habla de la luz: van las palabras del servicio, y puede hacer otra", async () => {
    const { leer } = await import("./estado");
    for (const motivo of ["no-volviste", "otra-conexion", "sin-comparar"]) {
      marcas.marcar(PERSONA, { volvio: true });
      se.anotar(ana(), leer(200, { ...no(motivo) as object, texto: TEXTO }));
      m.abrirLoQueToca(ana());
      expect([pantalla(), uno("#cf-dice")?.textContent, tecla()?.textContent]).toEqual(["nofue", TEXTO.es, "Probar de nuevo"]);
      expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
      tecla()?.click();
      expect(pantalla()).toBe("nombre");
      m.cerrarLaVentana();
    }
    // Uno que no se conoce y viene sin palabras: no se inventa por qué.
    se.anotar(ana(), leer(200, no("algo-nuevo")));
    m.abrirLoQueToca(ana());
    expect(uno(".cf .dlg-h")?.textContent).toBe("Esta vez no salió");
    expect(uno(".cf")?.textContent).not.toMatch(/luz|selfie/u);
  });

  it("lo que quedó a la mitad no vuelve a salir solo, ni después de Ahora no", async () => {
    const { leer } = await import("./estado");
    servicioDeMentira({ "GET /": [[200, no("abandono")]] });
    marcas.marcar(PERSONA, { fue: 1, volvio: true });
    se.anotar(ana(), leer(200, no("abandono")));
    m.abrirLoQueToca(ana());
    expect(pantalla()).toBe("mitad");
    expect(marcas.marcasDe(PERSONA)).not.toHaveProperty("volvio");
    m.cerrarLaVentana();
    // Con la que sigue abierta no: si vuelve a la página de Didit, falta reconocerla al volver.
    marcas.marcar(PERSONA, { fue: 1 });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirLoQueToca(ana());
    expect(pantalla()).toBe("mitad");
    expect(marcas.marcasDe(PERSONA).fue).toBe(1);
    botonQueDice("Ahora no")?.click();
    expect(marcas.marcasDe(PERSONA)).not.toHaveProperty("fue");
    // El resultado llega y la ventana se queda cerrada: está en Tu cuenta.
    m.esperarElResultado(ana());
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(se.loUltimo(PERSONA)?.estado).toBe("no"));
    await new Promise((r) => setTimeout(r, 20));
    expect(m.hayVentana()).toBe(false);
  });

  it("con el enlace vencido, Seguir empieza otra en su lugar", async () => {
    const s = servicioDeMentira({ "POST /abrir": [[200, { ...ESPERANDO, enlace: null }], [200, ESPERANDO]] }), { leer } = await import("./estado");
    se.anotar(ana(), leer(200, { ...ESPERANDO, enlace: null }));
    m.abrirLoQueToca(ana());
    // No se le promete seguir donde estaba, ni con un resultado a la vista.
    expect([pantalla(), uno("#cf-dice")?.textContent]).toEqual(["mitad", "Se empieza de nuevo."]);
    tecla()?.click();
    expect(pantalla()).toBe("que");
    aceptar();
    tecla()?.click();
    tecla()?.click();
    // Sin un enlace no hay adónde ir: se dice, y se puede probar de nuevo.
    await llega("nosalio");
    expect(viajes).toEqual([]);
    tecla()?.click();
    await vi.waitFor(() => expect(viajes).toEqual([ENLACE]));
    expect(s.pedidos.map((p) => (p.cuerpo as { deNuevo?: boolean }).deNuevo)).toEqual([true, true]);
  });

  it("menos de 18: no se la reta ni se le pide nada, y elegir un juego abre los juegos", async () => {
    const pagina = await import("./pagina"), p = paginaDeMentira();
    pagina.ponerLaPagina(p);
    m.abrirVentana(ana(), "menor");
    expect([...document.querySelectorAll(".cf .dlg-pie button")].map((b) => b.textContent)).toEqual(["Elegir un juego"]);
    tecla()?.click();
    expect(p.elegirJuego).toHaveBeenCalledTimes(1);
    // El servicio olvida esa respuesta a los días: que no se la vuelva a invitar en grande lo recuerda este aparato, sin decir por qué.
    expect(marcas.marcasDe(PERSONA).ahoraNo).toBe(true);
    expect(marcas.vaElRenglon(PERSONA)).toBe(false);
    expect(JSON.stringify({ ...localStorage })).not.toContain("menor");
  });

  it("Probar de nuevo vuelve al nombre, y Seguir de la mitad va a la que quedó abierta", async () => {
    m.abrirVentana(ana(), "cara");
    tecla()?.click();
    expect(pantalla()).toBe("nombre");
    const { leer } = await import("./estado");
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirLoQueToca(ana());
    expect([pantalla(), uno("#cf-dice")?.textContent]).toEqual(["mitad", "Seguí donde quedaste."]);
    tecla()?.click();
    expect(viajes).toEqual([ENLACE]);
    // La que venció no lleva a ningún lado: se empieza de nuevo, y se vuelve a aceptar.
    se.anotar(ana(), leer(200, { ...ESPERANDO, vence: Date.now() - 1 }));
    m.continuar(ana());
    expect(pantalla()).toBe("que");
  });

  it("salió bien y falta un paso: dice cuál con las palabras del servicio, y puede empezar otra", async () => {
    const s = servicioDeMentira({ "POST /abrir": [[200, ESPERANDO]] }), { leer } = await import("./estado");
    const falta = (que: string): void => {
      se.anotar(ana(), leer(200, { estado: "volver", vence: 1, falta: que, texto: TEXTO, lugares: LUGARES }));
      m.abrirLoQueToca(ana());
      expect([pantalla(), uno("#cf-dice")?.textContent]).toEqual(["volver", TEXTO.es]);
    };
    // Volver no arregla nada: lo principal es hacer otra.
    falta("comparar");
    expect(tecla()?.textContent).toBe("Empezar de nuevo");
    m.cerrarLaVentana();
    falta("conexion");
    expect(tecla()?.textContent).toBe("Seguir en Tinkazo");
    botonQueDice("Empezar de nuevo")?.click();
    tecla()?.click();
    await vi.waitFor(() => expect(viajes).toHaveLength(1));
    expect(s.pedidos[0]?.cuerpo).toMatchObject({ deNuevo: true });
  });

  it("la que se abrió desde otra cuenta se anula sin sesión", async () => {
    const s = servicioDeMentira({ "POST /anular": [[200, { anulada: true }]] });
    m.abrirVentana(ana(), "otracuenta", { revision: REVISION });
    botonQueDice("Anularla")?.click();
    await llega("anulada");
    expect(s.pedidos).toEqual([{ metodo: "POST", ruta: "POST /anular", cuerpo: { revision: REVISION }, sesion: null }]);
  });

  it("si fue ella desde otra cuenta, le dice con cuál entrar y la lleva: al entrar sigue con el mismo número", async () => {
    const pagina = await import("./pagina"), p = paginaDeMentira();
    pagina.ponerLaPagina(p);
    m.abrirVentana(ana(), "otracuenta", { revision: REVISION });
    botonQueDice("Fui yo")?.click();
    expect([pantalla(), uno("#cf-dice")?.textContent]).toEqual(["fuiyo", "Entrá con la cuenta con la que empezaste y se termina sola."]);
    expect(marcas.tomarLaQueFalta()).toBeNull();
    botonQueDice("Cambiar de cuenta")?.click();
    expect(p.cambiarDeCuenta).toHaveBeenCalledTimes(1);
    expect(m.hayVentana()).toBe(false);
    expect(marcas.tomarLaQueFalta()).toBe(REVISION);
  });

  it.each(["fuiyo", "entrar"] as const)("si otra pestaña está usando la cuenta y no se puede cambiar, la ventana queda con su botón para probar de nuevo (%s)", async (cual) => {
    const pagina = await import("./pagina"), p = paginaDeMentira({ cambiarDeCuenta: vi.fn() });
    pagina.ponerLaPagina(p);
    m.abrirVentana(ana(), cual, { revision: REVISION });
    tecla()?.click();
    expect([m.hayVentana(), pantalla()]).toEqual([true, cual]);
    if (cual === "fuiyo") expect(marcas.tomarLaQueFalta()).toBeNull();
    vi.mocked(p.cambiarDeCuenta).mockImplementation((alSalir) => alSalir());
    tecla()?.click();
    expect(p.cambiarDeCuenta).toHaveBeenCalledTimes(2);
    expect(m.hayVentana()).toBe(false);
  });
});

describe("cómo se ve el nombre, y borrarlo", () => {
  const lista = async (o = {}): Promise<void> => {
    const { leer } = await import("./estado");
    marcas.marcar(PERSONA, { fiesta: true });
    se.anotar(ana(), leer(200, { ...LISTA, mostrar: "completo", ...o }));
  };

  it("se elige con un toque, se ve cómo queda y se guarda recién con Está bien", async () => {
    const s = servicioDeMentira({ "POST /mostrar": [[200, { ...LISTA, mostrar: "nada" }]] });
    await lista();
    m.abrirVentana(ana(), "mostrar");
    await vi.waitFor(() => expect(uno(".cf-conf b")?.textContent).toBe("Cuenta verificada: Ana Rojas Poma"));
    // Dice quién lo ve, y sin nombre a la vista no hace falta.
    expect(uno(".cf-muestra")?.textContent).toContain("Lo ve cualquiera que abra tus sorteos.");
    uno('input[value="corto"]')?.click();
    expect(uno(".cf-conf b")?.textContent).toBe("Cuenta verificada: Ana R.");
    uno('input[value="nada"]')?.click();
    expect(uno(".cf-conf, .cf-loven")).toBeNull();
    expect(s.pedidos).toEqual([]);
    tecla()?.click();
    await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
    expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "nada" }]);
  });

  /** Lo de quien ya la verificó baja aparte: se ve cuando está su tecla. */
  const seVe = (p: string, dice: string): Promise<void> => vi.waitFor(() => expect([pantalla(), tecla()?.textContent]).toEqual([p, dice]));

  it("borrar pregunta primero, con Dejarlo como lo más fácil de tocar", async () => {
    const s = servicioDeMentira({ "DELETE /": [[200, { ...LISTA, nombre: null, corto: null }]], "DELETE /?todo=1": [[200, NADA]] });
    await lista();
    m.abrirVentana(ana(), "mostrar");
    await seVe("mostrar", "Está bien");
    botonQueDice("Borrar mi nombre")?.click();
    await seVe("borrar", "Dejarlo");
    // No es ocultarlo: ponerlo de nuevo pide verificar otra vez, y se dice antes.
    expect(uno("#cf-dice")?.textContent).toMatch(/verificar otra vez/u);
    tecla()?.click();
    await seVe("mostrar", "Está bien");
    expect(s.pedidos).toEqual([]);
    botonQueDice("Borrar mi nombre")?.click();
    await seVe("borrar", "Dejarlo");
    botonQueDice("Borrarlo")?.click();
    await vi.waitFor(() => expect(s.de("DELETE /")).toHaveLength(1));
    await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
    // Con todo borrado, la próxima vez es como la primera.
    await lista();
    m.abrirVentana(ana(), "borrar");
    await seVe("borrar", "Dejarlo");
    botonQueDice("Borrar todo, también el prendedor")?.click();
    // Es otra pregunta: dice qué se pierde y que volver tiene un tope, y lo más fácil de tocar es dejarlo.
    await vi.waitFor(() => expect(uno(".cf .dlg-h")?.textContent).toBe("¿Borramos todo?"));
    expect(uno("#cf-dice")?.textContent).toMatch(/prendedor.*verificar de nuevo.*tope por mes/u);
    tecla()?.click();
    await seVe("mostrar", "Está bien");
    expect(s.de("DELETE /?todo=1")).toEqual([]);
    m.abrirVentana(ana(), "borrartodo");
    await seVe("borrartodo", "Dejarlo");
    botonQueDice("Borrar todo")?.click();
    await vi.waitFor(() => expect(s.de("DELETE /?todo=1")).toHaveLength(1));
    await vi.waitFor(() => expect(marcas.marcasDe(PERSONA).fiesta).toBeUndefined());
  });

  it("si borrar falla dice que no se borró, y no habla de algo escrito ni ofrece Ahora no", async () => {
    const s = servicioDeMentira({ "DELETE /": ["sin-red", [502, {}], [200, { ...LISTA, nombre: null, corto: null }]] });
    await lista();
    m.abrirVentana(ana(), "borrar");
    await seVe("borrar", "Dejarlo");
    botonQueDice("Borrarlo")?.click();
    for (const [p, dice] of [["sinred", "No hay internet."], ["nosalio", "Probá en un rato."]] as const) {
      await llega(p);
      expect([uno(".cf .dlg-h")?.textContent, uno("#cf-dice")?.textContent]).toEqual(["Todavía no se borró", dice]);
      expect([...document.querySelectorAll(".cf .dlg-pie button")].map((b) => b.textContent)).toEqual(["Probar de nuevo", "Está bien"]);
      tecla()?.click();
    }
    await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
    expect(s.de("DELETE /")).toHaveLength(3);
    // Lo mismo con la de otra cuenta que no se pudo anular.
    servicioDeMentira({ "POST /anular": ["sin-red"] });
    m.abrirVentana(ana(), "otracuenta", { revision: REVISION });
    botonQueDice("Anularla")?.click();
    await llega("sinred");
    expect(uno(".cf .dlg-h")?.textContent).toBe("Todavía no se anuló");
  });

  it("mientras se borra, Dejarlo no promete nada, y si la cierra igual queda anotado", async () => {
    const s = servicioDeMentira({ "DELETE /?todo=1": [[200, NADA]] }), deMentira = fetch;
    let contestar = (): void => undefined;
    const cuando = new Promise<void>((listo) => (contestar = listo));
    vi.stubGlobal("fetch", async (u: string, o?: RequestInit) => {
      if (o?.method === "DELETE") await cuando;
      return deMentira(u, o);
    });
    await lista();
    m.abrirVentana(ana(), "borrartodo");
    await seVe("borrartodo", "Dejarlo");
    botonQueDice("Borrar todo")?.click();
    tecla()?.click();
    expect([pantalla(), tecla()?.getAttribute("aria-disabled")]).toEqual(["borrartodo", "true"]);
    m.cerrarLaVentana();
    contestar();
    await vi.waitFor(() => expect(se.loUltimo(PERSONA)?.estado).toBe("nada"));
    expect(s.de("DELETE /?todo=1")).toHaveLength(1);
    expect(marcas.marcasDe(PERSONA).fiesta).toBeUndefined();
    expect(m.hayVentana()).toBe(false);
  });

  it("quien todavía no eligió ve que no se muestra, que es como está", async () => {
    await lista({ mostrar: null });
    m.abrirVentana(ana(), "mostrar");
    await seVe("mostrar", "Está bien");
    expect(uno<HTMLInputElement>('input[value="nada"]')?.checked).toBe(true);
    expect(uno(".cf-vacio")?.textContent).toContain("Tu nombre no sale");
  });
});

describe("esperar el resultado", () => {
  it("quien volvió sin terminar allá puede seguir, mientras su enlace sirva", async () => {
    const { leer } = await import("./estado");
    servicioDeMentira({ "GET /": [[200, ESPERANDO]] });
    marcas.marcar(PERSONA, { volvio: true });
    se.anotar(ana(), leer(200, { ...ESPERANDO, enlace: null }));
    m.abrirLoQueToca(ana());
    expect([pantalla(), botonQueDice("No terminé, seguir")]).toEqual(["espera", null]);
    m.cerrarLaVentana();
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirLoQueToca(ana());
    expect([pantalla(), tecla()?.textContent]).toEqual(["espera", "Seguir en Tinkazo"]);
    botonQueDice("No terminé, seguir")?.click();
    expect(viajes).toEqual([ENLACE]);
    expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
  });

  it("una sesión que tarda una vez no corta la espera. Con otra persona adentro, sí", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { leer } = await import("./estado"), s = servicioDeMentira({ "GET /": [[200, no("cara")]] });
    let veces = 0;
    const lenta = ana({ token: async () => { if (++veces === 1) throw new Error("tarda"); return "tk1.x.y"; } });
    marcas.marcar(PERSONA, { volvio: true });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirVentana(lenta, "espera");
    await vi.advanceTimersByTimeAsync(5_100);
    expect([pantalla(), s.pedidos.length, se.seSigue(PERSONA)]).toEqual(["espera", 0, true]);
    await vi.advanceTimersByTimeAsync(5_100);
    expect(pantalla()).toBe("cara");
    m.cerrarLaVentana();
    se.anotar(ana(), leer(200, ESPERANDO));
    se.seguir(ana({ token: async () => null }), () => undefined);
    await vi.advanceTimersByTimeAsync(5_100);
    expect(se.seSigue(PERSONA)).toBe(false);
  });

  it.each([["el celular de quien se anota", () => void (document.body.innerHTML += '<div id="vivo" class="participa"></div>')], ["un sorteo de otra persona", () => history.replaceState(null, "", "/#participante=abc")], ["una campaña que junta gente", () => void (document.body.innerHTML += '<textarea id="ta"></textarea><section id="cpo-panel"></section>')]])("en %s no se abre nada solo", async (_, poner) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { leer } = await import("./estado");
    se.anotar(ana(), leer(200, no("cara")));
    poner();
    m.abrirSolo(ana());
    await vi.advanceTimersByTimeAsync(20_000);
    expect(uno(".cf")).toBeNull();
    // Al salir de ahí, sí.
    uno("#vivo, #cpo-panel")?.remove();
    history.replaceState(null, "", "/");
    await vi.advanceTimersByTimeAsync(1_100);
    expect(pantalla()).toBe("cara");
  });

  it("pregunta cada vez menos, y no deja de preguntar", () => {
    expect([0, 59_000, 60_000, 599_000, 600_000, 36_000_000].map(se.cadaCuanto)).toEqual([5000, 5000, 20000, 20000, 60000, 60000]);
  });

  it("en la compu, con la página a la vista más de diez minutos, el resultado sale igual", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    navegadorDeMentira({ compu: true });
    const { leer } = await import("./estado"), s = servicioDeMentira({ "GET /": [[200, ESPERANDO]] });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirLoQueToca(ana());
    expect(pantalla()).toBe("compuespera");
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(pantalla()).toBe("compuespera");
    s.rutas["GET /"] = [[200, no("cara")]];
    await vi.advanceTimersByTimeAsync(61_000);
    expect(pantalla()).toBe("cara");
  });

  it.each(["focus", "online"])("pregunta en el acto con %s, y deja de oír cuando hay resultado", async (que) => {
    const { leer } = await import("./estado"), s = servicioDeMentira({ "GET /": [[200, no("cara")]] });
    marcas.marcar(PERSONA, { volvio: true });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirVentana(ana(), "espera");
    expect(s.pedidos).toEqual([]);
    dispatchEvent(new Event(que));
    await llega("cara");
    dispatchEvent(new Event(que));
    expect(s.pedidos).toHaveLength(1);
  });

  it("a los seis segundos dice que hay que esperar, y cuando llega un no, pasa solo", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { leer } = await import("./estado");
    servicioDeMentira({ "GET /": [[200, ESPERANDO], [200, no("cara")]] });
    marcas.marcar(PERSONA, { volvio: true });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.abrirVentana(ana(), "vuelta");
    m.esperarElResultado(ana());
    await vi.advanceTimersByTimeAsync(5900);
    expect(pantalla()).toBe("vuelta");
    await vi.advanceTimersByTimeAsync(200);
    expect(pantalla()).toBe("espera");
    await vi.advanceTimersByTimeAsync(4500);
    expect(pantalla()).toBe("cara");
  });

  it("en la compu, al volver con el botón de atrás promete el resultado y lo pregunta, y deja volver al código", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    navegadorDeMentira({ compu: true });
    const s = servicioDeMentira({ "GET /": [[200, ESPERANDO], [200, ESPERANDO], [200, no("cara")]] });
    m.abrirVentana(ana(), "nombre");
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(pantalla()).toBe("compuespera"));
    expect(se.seSigue(PERSONA)).toBe(true);
    botonQueDice("Volver al código")?.click();
    expect(viajes).toEqual([ENLACE]);
    await vi.advanceTimersByTimeAsync(10_100);
    expect(pantalla()).toBe("cara");
    expect(s.de("GET /")).toHaveLength(3);
  });

  it("solo se abre sola una noticia: lo que quedó a la mitad o ya eligió en otro aparato está en Tu cuenta", async () => {
    const { leer } = await import("./estado");
    for (const v of [no("abandono"), { ...LISTA, mostrar: "corto" }, { ...no("abandono") as object, frenado: { que: "dia", texto: TEXTO } }]) {
      marcas.marcar(PERSONA, { fue: 1, volvio: true });
      se.anotar(ana(), leer(200, v));
      m.abrirSolo(ana());
      expect(m.hayVentana()).toBe(false);
      expect(marcas.marcasDe(PERSONA).volvio).toBeUndefined();
    }
    se.anotar(ana(), leer(200, no("vencido")));
    m.abrirSolo(ana());
    expect(pantalla()).toBe("vencido");
  });

  it("si la cerró, el resultado espera a que termine el sorteo y recién ahí sale", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { leer } = await import("./estado");
    servicioDeMentira({ "GET /": [[200, no("cara")]] });
    marcas.marcar(PERSONA, { volvio: true });
    se.anotar(ana(), leer(200, ESPERANDO));
    m.esperarElResultado(ana());
    momento.si = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.hayVentana()).toBe(false);
    momento.si = false;
    await vi.advanceTimersByTimeAsync(1100);
    expect(pantalla()).toBe("cara");
  });
});

it("sin el ingreso propio, el toque de Sellar lo dice la herramienta: ahí tampoco se abre, y espera", async () => {
  const { marcarTocoSellar } = await import("../ui/logo-a-tiempo"), hacer = vi.fn();
  marcarTocoSellar(true);
  m.abrirVentana(ana(), "que");
  expect(uno(".cf")).toBeNull();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  se.cuandoSePueda(hacer, true);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(hacer).not.toHaveBeenCalled();
  marcarTocoSellar(false);
  await vi.advanceTimersByTimeAsync(1_100);
  expect(hacer).toHaveBeenCalledTimes(1);
});

it("desde la que venció sin respuesta, Probar de nuevo pide otra en su lugar", async () => {
  const s = servicioDeMentira({ "POST /abrir": [[502, { motivo: "sin-respuesta", puedeDeNuevo: true }], [200, ESPERANDO]] });
  m.abrirVentana(ana(), "nombre");
  tecla()?.click();
  await llega("nosalio");
  tecla()?.click();
  await vi.waitFor(() => expect(viajes).toEqual([ENLACE]));
  expect(s.pedidos.map((p) => (p.cuerpo as { deNuevo?: true }).deNuevo)).toEqual([undefined, true]);
});

it("en pleno sorteo no se abre, ni con un toque", () => {
  momento.si = true;
  m.abrirVentana(ana(), "que");
  expect(uno(".cf")).toBeNull();
});

it("Ahora no y Escape la cierran, y el foco vuelve a donde estaba", () => {
  uno("#de-antes")?.focus();
  m.abrirVentana(ana(), "que");
  botonQueDice("Ahora no")?.click();
  expect(document.activeElement?.id).toBe("de-antes");
  expect(marcas.marcasDe(PERSONA).ahoraNo).toBe(true);
  m.abrirVentana(ana(), "cara");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  expect(uno(".cf")).toBeNull();
});

it("cada pantalla tiene título, una sola tecla principal y todos sus botones con nombre, en los dos idiomas", async () => {
  const { leer } = await import("./estado"), { setLang } = await import("../i18n");
  marcas.marcar(PERSONA, { fiesta: true });
  se.anotar(ana(), leer(200, LISTA));
  await import("./hecha");
  for (const lang of ["es", "en"] as const) {
    setLang(lang);
    for (const p of ["que", "nombre", "enapp", "fuiyo", "borrartodo", "vuelta", "espera", "compuespera", "celfin", "volver", "otracuenta", "anulada", "mostrar", "borrar", "noseleyo", "movida", "otrodoc", "cara", "otronombre", "vencido", "menor", "mitad", "hoy", "lleno", "sinred", "nosalio", "entrar"] as const) {
      m.abrirVentana(ana(), p, { revision: REVISION });
      if (["mostrar", "borrar", "borrartodo"].includes(p)) await vi.waitFor(() => expect(uno(".cf")?.dataset.pantalla).toBe(p));
      const v = uno(".cf") as HTMLElement;
      expect(v.dataset.pantalla).toBe(p);
      expect(v.querySelector(".dlg-h")?.textContent).toMatch(/\S/u);
      expect(v.querySelectorAll(".cf-tecla")).toHaveLength(1);
      for (const b of v.querySelectorAll("button")) expect(`${b.textContent}${b.getAttribute("aria-label") ?? ""}`).toMatch(/\S/u);
      for (const i of v.querySelectorAll<HTMLInputElement>("input")) expect(i.labels?.length).toBe(1);
      for (const i of v.querySelectorAll("img")) expect(i.getAttribute("alt")).toBe("");
      if (lang === "en") expect(v.textContent).toMatch(/^[\x20-\x7e]+$/u);
    }
  }
});
