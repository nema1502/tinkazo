// @vitest-environment jsdom
// Ponerle un nombre a un enlace, como lo hace quien organiza, contra el código del servicio.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { crearHoja } from "../juntos/pizarra";
import { servicioDeVerdad } from "./ayuda-de-pruebas";
import { type ControlDeNombre, crearNombre } from "./campo";
import { cartelDeCuantos } from "./cuantos";
import { anotado, ponerNombre, seguir } from "./mio";
import { type Enlace, type Red, abrirNombre, tomar } from "./red";

const tx = (k: string): string => String(T.es[k as keyof typeof T.es] ?? k);
type Servicio = Awaited<ReturnType<typeof servicioDeVerdad>>;
let s: Servicio;
/** Con qué habla el campo: el servicio, o uno que falla a propósito. */
let red: Red;
let e: Enlace;
let c: ControlDeNombre;
let dia = Date.UTC(2028, 0, 1);
const $ = <X extends HTMLElement>(sel: string): X => {
  const x = document.querySelector<X>(sel);
  if (!x) throw new Error(`falta ${sel}`);
  return x;
};
const hoja = async (): Promise<Enlace> => {
  const h = await crearHoja({ x: "e" }, s);
  if (!h) throw new Error("no nació");
  return { id: h.id, clave: h.clave, permiso: h.permiso };
};
const poner = (sugerido = "", de = "noche"): void => {
  document.body.replaceChildren();
  c = crearNombre({ de, tx, enlace: async () => e, id: () => e.id, sugerido: () => sugerido, red });
  document.body.append(c.el);
};
const escribir = (x: string): void => {
  const q = $<HTMLInputElement>("input");
  q.value = x;
  q.dispatchEvent(new Event("input"));
};
const salir = (): void => void $("input").dispatchEvent(new Event("change"));
const estado = (): string => $(".nom-estado").textContent ?? "";
const libres = (): number => s.pedidos.filter((p) => p.endsWith("/libre")).length;

beforeEach(async () => {
  dia += 40 * 86_400_000;
  vi.spyOn(Date, "now").mockReturnValue(dia);
  localStorage.clear();
  s = await servicioDeVerdad();
  red = s;
  e = await hoja();
  poner();
});
afterEach(() => c.quitar());

describe("ponerle un nombre", () => {
  it("al elegirlo, guarda el lugar de lo que va a decir al salir del campo, con ese mismo texto", () => {
    poner("Noche de juegos");
    $("button").click();
    escribir("Feria del barrio");
    const guardado = $(".nom-estado").dataset.espera;
    expect(estado()).toBe("");
    salir();
    expect(estado()).toBe(guardado);
    expect(guardado).toBe("Mirando si está libre");
  });

  it("a quien no le interesa no le pide nada: un botón, y ningún pedido", () => {
    expect(document.querySelector("input")).toBeNull();
    expect($("button").textContent).toBe("Ponerle un nombre corto");
    expect(c.url()).toBeNull();
    expect(s.pedidos.some((p) => p.includes("nombres"))).toBe(false);
  });

  it("se escribe solo con el nombre del evento, se ve letra por letra y se pregunta una vez, al salir", async () => {
    poner("DevFest La Paz");
    $("[data-nom-poner]").click();
    // Lo que hay que saber antes de elegirla, al lado del campo.
    expect($(".nom-sabe").textContent).toBe("Quien la escriba o la adivine entra, y puede llegar a ver la lista.");
    expect($<HTMLInputElement>("input").value).toBe("DevFest La Paz");
    expect($(".nom-placa").textContent).toBe(`${location.host}/devfest-la-paz`);
    await vi.waitFor(() => expect(estado()).toBe("Está libre"));
    expect(libres()).toBe(1);
    for (const x of ["F", "Fe", "Feria", "Feria Ñ"]) escribir(x);
    expect($(".nom-placa").textContent).toBe(`${location.host}/feria-n`);
    expect(estado()).toBe("");
    expect(libres()).toBe(1);
    salir();
    await vi.waitFor(() => expect(estado()).toBe("Está libre"));
    expect(libres()).toBe(2);
  });

  it("puesto, queda la dirección a la vista y es la que se manda", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
    expect($(".nom-placa").textContent).toBe(`Entrá en${location.host}/devfest`);
    expect(document.activeElement).toBe($("[data-nom-cambiar]"));
    expect(await abrirNombre("devfest", s)).toEqual({ id: e.id, clave: e.clave });
    // Al recargar la página sigue ahí.
    c.quitar();
    poner();
    expect(c.url()).toBe(`${location.origin}/devfest`);
  });

  it("ocupada: lo dice, y ofrece otras a un toque", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    c.quitar();
    // Otra persona, en otro navegador.
    localStorage.clear();
    e = await hoja();
    poner("DevFest");
    $("[data-nom-poner]").click();
    await vi.waitFor(() => expect(document.querySelectorAll(".nom-otra")).toHaveLength(2));
    expect(estado()).toBe("No disponible. Probá con otro:");
    const otra = $(".nom-otra").textContent as string;
    $(".nom-otra").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/${otra}`));
  });

  it.each([
    ["ab", "Mínimo 3 letras"],
    ["2026", "Empezá con una letra"],
    ["Precios", "No disponible"],
    ["Banco Tal", "Es el nombre de una marca o una institución. Si es la tuya, escribinos."],
  ])("%s no vale, se dice y no se puede usar: no se le pide al servicio", async (escrito, dice) => {
    $("[data-nom-poner]").click();
    escribir(escrito);
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe(dice));
    expect(c.url()).toBeNull();
    expect(s.pedidos.some((p) => p.startsWith("POST /v1/nombres"))).toBe(false);
  });

  it("se cambia sin perder el de antes hasta que el nuevo está, y se saca con dos toques", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    $("[data-nom-cambiar]").click();
    // Se dice antes de tocar nada: puede estar dicha o impresa.
    expect($("[data-nom-cambia]").textContent).toBe(`Si ponés otra, ${location.host}/devfest deja de abrir.`);
    escribir("Feria de barrio");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/feria-de-barrio`));
    s.desde("181.1.1.2");
    expect(await abrirNombre("devfest", s)).toEqual({ error: "no-existe" });
    // Se arrepiente: el de antes sigue siendo suyo y vuelve a abrir.
    $("[data-nom-cambiar]").click();
    escribir("devfest");
    salir();
    await vi.waitFor(() => expect(estado()).toBe("Ya es tuyo"));
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
    vi.mocked(Date.now).mockReturnValue(dia + 60_000);
    expect(await abrirNombre("devfest", s)).toEqual({ id: e.id, clave: e.clave });
    $("[data-nom-cambiar]").click();
    await vi.waitFor(() => expect(estado()).toBe("Ya es tuyo"));
    $("[data-nom-sacar]").click();
    expect(estado()).toContain("30 días");
    expect(c.url()).toBeTruthy();
    $("[data-nom-sacar]").click();
    await vi.waitFor(() => expect(c.url()).toBeNull());
    expect($("button").textContent).toBe("Ponerle un nombre corto");
    // Sacado también se recupera, aunque para los demás no esté libre.
    $("[data-nom-poner]").click();
    escribir("devfest");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
  });

  it("la noche siguiente se usa el mismo con un toque, y si se elige otro el de antes no se pierde, ni a los dos meses", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    // Otra noche: otro nombre, porque era para otra cosa.
    e = await hoja();
    c.quitar();
    poner("Feria de barrio");
    expect($("[data-nom-otra-vez]").textContent).toBe("Usar devfest otra vez");
    $("[data-nom-poner]").click();
    escribir("Feria de barrio");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/feria-de-barrio`));
    // El de la primera noche sigue abriendo lo suyo, y su permiso sigue acá.
    for (let i = 0; i < 3; i++) {
      vi.mocked(Date.now).mockReturnValue((dia += 20 * 86_400_000));
      s.desde(`181.1.2.${i}`);
      expect(await abrirNombre("devfest", s)).toHaveProperty("id");
      expect(await abrirNombre("feria-de-barrio", s)).toHaveProperty("id");
    }
    e = await hoja();
    c.quitar();
    poner("Feria de barrio");
    $("[data-nom-otra-vez]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/feria-de-barrio`));
    e = await hoja();
    c.quitar();
    poner();
    $("[data-nom-poner]").click();
    escribir("devfest");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
  });

  it("si el servicio vuelve a una versión de antes, que no conoce los nombres, el permiso no se tira", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    e = await hoja();
    red = { fetch: (async () => new Response('{"error":"no-existe"}', { status: 404 })) as typeof fetch };
    c.quitar();
    poner();
    $("[data-nom-otra-vez]").click();
    await vi.waitFor(() => expect(estado()).toBe("No pudimos revisarlo. Probá de nuevo."));
    expect(anotado("noche")?.dir).toBe("devfest");
    // Vuelve la de ahora, y anda.
    red = s;
    c.quitar();
    poner();
    $("[data-nom-otra-vez]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
  });

  it("la marca escribe desde ahí, con el enlace para el que la quiere, y cuando se la dieron la usa", async () => {
    $("[data-nom-poner]").click();
    escribir("Banco Tal");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toContain("marca"));
    // El correo dice qué enlace es, y no lleva su clave.
    const correo = $<HTMLAnchorElement>(".nom-otras a").href;
    expect(decodeURIComponent(correo)).toContain(`subject=tinkazo.app/banco-tal (${e.id})`);
    expect(correo).not.toContain(e.clave);
    expect(await s.deTinkazo("banco-tal", `reserva&para=${e.id}`)).toBe(204);
    $("[data-nom-dejar]").click();
    $("[data-nom-poner]").click();
    escribir("Banco Tal");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/banco-tal`));
    $("[data-nom-cambiar]").click();
    escribir("Banco Otro");
    salir();
    await vi.waitFor(() => expect(estado()).toContain("marca"));
  });

  it("una que se tomó cuando era libre y después pasó a ser de una marca no vuelve como buena con el permiso viejo", async () => {
    // Se tomó y se cambió por otra antes de que la palabra se sumara a las marcas.
    const t = await tomar("banco-tal", e, s);
    if (!t.ok) throw new Error(t.motivo);
    localStorage.setItem("tinkazo.nombres.de-antes", JSON.stringify({ bancotal: { dir: "banco-tal", permiso: t.permiso } }));
    $("[data-nom-poner]").click();
    escribir("Banco Tal");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toContain("marca"));
    expect(c.url()).toBeNull();
    // Tampoco sin pasar por la pantalla: abrirla no la abriría nadie.
    expect(await ponerNombre("noche", "banco-tal", e, s)).toBe("no");
    expect([anotado("noche"), await abrirNombre("banco-tal", s)]).toEqual([null, { error: "no-existe" }]);
    // Si Tinkazo se la da, anda, y al dejarla y volver sigue siendo suya.
    expect(await s.deTinkazo("banco-tal", `reserva&para=${e.id}`)).toBe(204);
    expect(await ponerNombre("noche", "banco-tal", e, s)).toBe("listo");
    expect(await ponerNombre("noche", "feria-de-barrio", e, s)).toBe("listo");
    e = await hoja();
    expect(await ponerNombre("noche", "banco-tal", e, s)).toBe("listo");
    expect(anotado("noche")).toMatchObject({ dir: "banco-tal", marca: true });
    s.desde("181.1.1.9");
    expect(await abrirNombre("banco-tal", s)).toEqual({ id: e.id, clave: e.clave });
  });

  it("si alguien gastó las preguntas de ese wifi, el nombre se puede poner igual, y si está ocupado se dice", async () => {
    const ocupar = await hoja();
    expect((await tomar("ocupada", ocupar, s)).ok).toBe(true);
    red = { fetch: (async (u: string, i?: RequestInit) => (new URL(u).pathname.endsWith("/libre") ? new Response('{"error":"cupo-ip"}', { status: 429 }) : s.fetch(u, i))) as typeof fetch };
    poner("Ocupada");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe("No disponible"));
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false));
    escribir("devfest");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
    // Una marca no: sin saber si se le dio, no se toma.
    $("[data-nom-cambiar]").click();
    escribir("Banco Tal");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe("Ya probaste varios. Volvé en un rato."));
    expect(c.url()).toBe(`${location.origin}/devfest`);
  });

  /** El servicio contesta eso a quien toma uno nuevo. */
  const sinCupo = (error: string): void => {
    red = { fetch: (async (u: string, i?: RequestInit) => (i?.method === "POST" && new URL(u).pathname.startsWith("/v1/nombres/") ? new Response(JSON.stringify({ error }), { status: 429 }) : s.fetch(u, i))) as typeof fetch };
  };
  const usar = async (x: string): Promise<void> => {
    escribir(x);
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false));
    $("[data-nom-usar]").click();
  };

  it("con los nombres nuevos de ese enlace gastados no dice que vuelva en un rato: ofrece los que ya usó, a un toque", async () => {
    expect(await ponerNombre("noche", "devfest", e, s)).toBe("listo");
    expect(await ponerNombre("noche", "feria", e, s)).toBe("listo");
    sinCupo("cupo-enlace");
    poner();
    $("[data-nom-cambiar]").click();
    await usar("kermes");
    await vi.waitFor(() => expect(estado()).toBe("Ya probaste muchos nombres acá. Volvé a uno que ya usaste:"));
    expect([...document.querySelectorAll(".nom-otra")].map((x) => x.textContent)).toEqual(["devfest"]);
    // Mientras tanto, el que tenía sigue puesto.
    expect(c.url()).toBe(`${location.origin}/feria`);
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false));
    $(".nom-otra").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
  });

  it("sin ninguno de antes, o si ya fue y volvió muchas veces, queda mandar el enlace o el QR", async () => {
    sinCupo("cupo-enlace");
    poner();
    $("[data-nom-poner]").click();
    await usar("kermes");
    await vi.waitFor(() => expect(estado()).toBe("Ya probaste muchos nombres acá. Por ahora mandá el enlace o el QR."));
    expect(document.querySelector(".nom-otra")).toBeNull();
    // Ir y volver también tiene su tope en el servicio.
    for (const x of ["devfest", "feria"]) expect(await ponerNombre("noche", x, e, s)).toBe("listo");
    let r = "listo";
    for (let i = 0; i < 20 && r === "listo"; i++) r = await ponerNombre("noche", i % 2 ? "feria" : "devfest", e, s);
    expect(r).toBe("vueltas");
    // El que quedó puesto se confirma igual.
    expect(await seguir("noche", e, s)).toBe("listo");
  });

  it.each(["cupo-ip", "cupo-dia"])("con %s, que dura hasta mañana, dice cuándo y cómo se puede", async (error) => {
    sinCupo(error);
    poner();
    $("[data-nom-poner]").click();
    await usar("kermes");
    await vi.waitFor(() => expect(estado()).toBe("Hoy ya se pidieron muchos nombres. Probá con los datos del celular o volvé mañana."));
  });

  it("una campaña que todavía no tiene enlace lo crea para escribir: el correo tiene que decir cuál es", async () => {
    c.quitar();
    document.body.replaceChildren();
    c = crearNombre({ de: "campana:x", tx, enlace: async () => e, id: () => undefined, sugerido: () => "Banco Tal", red });
    document.body.append(c.el);
    $("[data-nom-poner]").click();
    await vi.waitFor(() => expect(decodeURIComponent($<HTMLAnchorElement>(".nom-otras a").href)).toContain(`banco-tal (${e.id})`));
  });

  it("si se perdió por el tiempo que pasó, se dice cuál era y se puede elegir otro", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    vi.mocked(Date.now).mockReturnValue((dia += 61 * 86_400_000));
    expect(await seguir("noche", e, s)).toBe("perdido");
    expect(c.url()).toBeNull();
    expect(estado()).toBe(`${location.host}/devfest ya no es tuya, porque pasó mucho tiempo sin que entrara nadie. Podés elegir otra.`);
    $("[data-nom-poner]").click();
    $("[data-nom-dejar]").click();
    expect(document.querySelector(".nom-estado")).toBeNull();
  });

  it("confirmar el mismo nombre no rehace nada: quien está por tocar Cambiar no pierde el lugar", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    const boton = $("[data-nom-cambiar]");
    boton.focus();
    expect(await seguir("noche", e, s)).toBe("listo");
    expect($("[data-nom-cambiar]")).toBe(boton);
    expect(document.activeElement).toBe(boton);
  });

  it("el de la noche pasada sirve para esta: está libre porque es suyo, y lleva al enlace nuevo", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    e = await hoja();
    c.quitar();
    poner();
    expect(c.url()).toBeNull();
    $("[data-nom-poner]").click();
    expect($<HTMLInputElement>("input").value).toBe("devfest");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
    s.desde("181.1.1.3");
    expect(await abrirNombre("devfest", s)).toEqual({ id: e.id, clave: e.clave });
  });

  /** El servicio lo guarda y la respuesta no llega: se cortó el wifi justo ahí. */
  const seCorta = (): void => {
    red = {
      fetch: (async (u: string, i: RequestInit = {}) => {
        const r = await s.fetch(u, i);
        if (i.method !== "POST") return r;
        red.fetch = s.fetch;
        throw new TypeError("Failed to fetch");
      }) as typeof fetch,
    };
  };
  const pedirlo = async (nombre: string): Promise<void> => {
    seCorta();
    poner(nombre);
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe("No pudimos revisarlo. Probá de nuevo."));
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false));
  };

  it("si la respuesta se pierde, con otro toque queda puesto, también después de recargar la página", async () => {
    await pedirlo("devfest");
    expect(c.url()).toBeNull();
    c.quitar();
    poner("devfest");
    $("[data-nom-poner]").click();
    await vi.waitFor(() => expect(estado()).toBe("Está libre"));
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
    // Con el permiso que llegó ahora lo puede sacar.
    $("[data-nom-cambiar]").click();
    $("[data-nom-sacar]").click();
    $("[data-nom-sacar]").click();
    await vi.waitFor(() => expect(c.url()).toBeNull());
    expect(await abrirNombre("devfest", s)).toEqual({ error: "no-existe" });
  });

  it("si la respuesta se pierde y elige otro nombre, también queda puesto", async () => {
    await pedirlo("devfest");
    escribir("Feria de barrio");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/feria-de-barrio`));
    s.desde("181.1.1.4");
    expect(await abrirNombre("devfest", s)).toEqual({ error: "no-existe" });
  });

  it("el nombre que abre otra cosa no se propone, y pasarlo acá se pregunta antes: el enlace ya mandado sigue abriendo", async () => {
    const campana = e;
    poner("Café del Centro", "campana:aB3dE6gH");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    c.quitar();
    // La noche en vivo, en el mismo navegador.
    e = await hoja();
    poner();
    $("[data-nom-poner]").click();
    expect($<HTMLInputElement>("input").value).toBe("");
    escribir("Café del Centro");
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe("Esa dirección ya abre tu campaña. Si la usás acá, allá deja de andar."));
    expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(true);
    expect(c.url()).toBeNull();
    s.desde("181.1.1.5");
    expect(await abrirNombre("cafe-del-centro", s)).toMatchObject({ id: campana.id });
    // Escribir otra cosa lo deshace.
    escribir("Café");
    expect(document.querySelector("[data-nom-pasar]")).toBeNull();
    expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false);
    escribir("Café del Centro");
    salir();
    await vi.waitFor(() => expect($("[data-nom-pasar]").textContent).toBe("Usarla acá"));
    $("[data-nom-pasar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/cafe-del-centro`));
    expect(anotado("campana:aB3dE6gH")).toBeNull();
    // Lo que se recuerda unos segundos ya pasó.
    vi.mocked(Date.now).mockReturnValue(dia + 60_000);
    expect(await abrirNombre("cafe-del-centro", s)).toMatchObject({ id: e.id });
  });

  it("si el enlace cambia por dentro, el nombre va con él solo", async () => {
    poner("devfest");
    $("[data-nom-poner]").click();
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBeTruthy());
    e = await hoja();
    await seguir("noche", e, s);
    expect(anotado("noche")?.enlace).toBe(e.id);
    expect(c.url()).toBe(`${location.origin}/devfest`);
  });

  it("sin internet lo dice, y con otro toque anda", async () => {
    $("[data-nom-poner]").click();
    escribir("devfest");
    s.sinInternet(true);
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(estado()).toBe("No pudimos revisarlo. Probá de nuevo."));
    s.sinInternet(false);
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-nom-usar]").disabled).toBe(false));
    $("[data-nom-usar]").click();
    await vi.waitFor(() => expect(c.url()).toBe(`${location.origin}/devfest`));
  });
});

describe("cuántos ya entraron", () => {
  it("dice el número de celulares que están leyendo, y con el servicio de antes no aparece", async () => {
    const h = { id: e.id, permiso: e.permiso };
    let cartel = cartelDeCuantos(tx, () => h, s);
    await vi.waitFor(() => expect(cartel.el.hidden).toBe(false));
    expect(cartel.el.textContent).toBe("Esperando celulares");
    cartel.quitar();
    for (let i = 0; i < 42; i++) {
      vi.mocked(Date.now).mockReturnValue((dia += 1_500));
      await s.fetch(`https://c.tinkazo.app/v1/${e.id}?a=${String(i).padStart(12, "0")}`);
    }
    cartel = cartelDeCuantos(tx, () => h, s);
    await vi.waitFor(() => expect(cartel.el.textContent).toBe("Ya entraron 42 celulares"));
    cartel.quitar();
    const viejo = vi.fn(async () => new Response("{}", { status: 404 }));
    cartel = cartelDeCuantos(tx, () => h, { fetch: viejo as unknown as typeof fetch });
    await vi.waitFor(() => expect(viejo).toHaveBeenCalled());
    expect(cartel.el.hidden).toBe(true);
    cartel.quitar();
  });

  it("si el servicio se duerme y empieza de cero con la sala llena, el número no baja", async () => {
    let n = 40;
    const lee = { fetch: (async () => new Response(JSON.stringify({ n }))) as typeof fetch };
    const h = { id: "Dormida1", permiso: "x" };
    let cartel = cartelDeCuantos(tx, () => h, lee);
    await vi.waitFor(() => expect(cartel.el.textContent).toBe("Ya entraron 40 celulares"));
    cartel.quitar();
    n = 0;
    cartel = cartelDeCuantos(tx, () => h, lee);
    await vi.waitFor(() => expect(cartel.el.hidden).toBe(false));
    expect(cartel.el.textContent).toBe("Ya entraron 40 celulares");
    cartel.quitar();
    // Otra noche empieza de cero.
    cartel = cartelDeCuantos(tx, () => ({ ...h, id: "OtraNoch" }), lee);
    await vi.waitFor(() => expect(cartel.el.textContent).toBe("Esperando celulares"));
    cartel.quitar();
  });

  it("si deja de contestar, a la tercera se va: un número viejo no se muestra como si fuera el de ahora", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let anda = true;
      const cartel = cartelDeCuantos(tx, () => ({ id: "Abcd1234", permiso: "x" }), { fetch: (async () => (anda ? new Response('{"n":7}') : new Response("{}", { status: 503 }))) as typeof fetch });
      await vi.advanceTimersByTimeAsync(10);
      expect(cartel.el.textContent).toBe("Ya entraron 7 celulares");
      anda = false;
      await vi.advanceTimersByTimeAsync(6_100);
      expect(cartel.el.hidden).toBe(false);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(cartel.el.hidden).toBe(true);
      anda = true;
      await vi.advanceTimersByTimeAsync(3_000);
      expect([cartel.el.hidden, cartel.el.textContent]).toEqual([false, "Ya entraron 7 celulares"]);
      cartel.quitar();
    } finally {
      vi.useRealTimers();
    }
  });
});
