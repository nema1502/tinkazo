// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadoDelPatrocinio } from "../../stellar/patrocinador";
import type { LecturaDeMomentos } from "./momentos";

/**
 * La mesa por momentos con sus fichas, su vitrina y la tecla que dice antes del toque lo que falta (#626, parte 1b). Con la página de
 * verdad (`index.html`). La red, la cuenta y lo que contestó el servicio se ponen a mano: nada de esto pregunta a nadie.
 */
const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  puede: true,
  guardadas: [] as string[],
  estado: null as unknown,
  /** Hace cuánto se leyó `estado`, en ms, y lo que contesta el servicio si se le vuelve a preguntar. */
  edad: 0,
  alReleer: null as unknown,
  lecturas: 0,
  cupon: null as string | null,
  pendiente: null as unknown,
  pasos: [] as string[],
  sigue: true,
}));
vi.mock("../../stellar/config", async (orig) => {
  const o = await orig<typeof import("../../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    topeDeGanadores: () => 300,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../../stellar/cobro-oficial", async (orig) => ({ ...(await orig<typeof import("../../stellar/cobro-oficial")>()), cobroPorUso: () => h.red === "mainnet", redPrincipalConPollar: () => true }));
vi.mock("../../stellar/cuenta-guardada", async (orig) => ({ ...(await orig<typeof import("../../stellar/cuenta-guardada")>()), hayCuentaGuardada: (n: string) => h.guardadas.includes(n) }));
vi.mock("../../stellar/cupon-guardado", async (orig) => ({ ...(await orig<typeof import("../../stellar/cupon-guardado")>()), cuponGuardado: () => h.cupon }));
vi.mock("../../stellar/patrocinador", async (orig) => ({ ...(await orig<typeof import("../../stellar/patrocinador")>()),
  ultimoEstado: (_g: string, o?: { maxEdadMs?: number }) => (o?.maxEdadMs !== undefined && h.edad > o.maxEdadMs ? null : h.estado),
  estadoDelPatrocinio: async (g: string) => {
    h.lecturas++;
    h.estado = h.alReleer;
    h.edad = 0;
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: g, estado: h.alReleer } }));
    return h.alReleer;
  },
}));
vi.mock("../sello-seguro", () => ({ leerPendiente: () => h.pendiente }));
vi.mock("../modo-ui", () => ({
  otroModo: (n: string) => (n === "mainnet" ? "testnet" : "mainnet"),
  puedeCambiarDeModo: () => h.puede,
  textoCuentaAlCambiar: () => "En Oficial entrás de nuevo.",
  pasarAModo: (n: string, o?: { cupon?: boolean }) => h.pasos.push(`pasar ${n}${o?.cupon ? " con cupón" : ""}`) > 0,
  practicarEnPrueba: () => h.pasos.push("practicar") > 0,
}));
vi.mock("../cuenta-lista-flujo", () => ({
  aplica: () => true,
  abrirSumarSorteos: async () => h.pasos.push("sumar") > 0,
  abrirElCupon: async (de: string) => h.pasos.push(`cupón ${de}`) > 0,
  abrirParaElError: async (para: string, _v: unknown, o: { cupon?: string } = {}) => {
    h.pasos.push(`paso ${para}${o.cupon ? ` ${o.cupon}` : ""}`);
    return h.sigue;
  },
}));

const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const DIEZ = ["Ana Rojas", "Beto Mamani", "Carla Suarez", "Diego Flores", "Elena Condori", "Franco Ibanez", "Gina Vargas", "Hugo Apaza", "Ines Tapia", "Juan Choque"];

let estado: LecturaDeMomentos;
let modulo: typeof import("./momentos") | null = null;
let otraRed = false;
let guardados = 0;

const oficial = (quedan: number, acceso = true): EstadoDelPatrocinio =>
  ({ rige: "portero", cupo: { sellos: { quedan: 99 } }, oficial: { acceso, ...(acceso ? { sorteos: { quedan, proximoVence: null } } : {}) } }) as unknown as EstadoDelPatrocinio;

function comoLaCompu(): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width: 900px"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

async function montar(o: { cuenta?: { address: string; label: string } | null } = {}): Promise<typeof import("./momentos")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  $<HTMLTextAreaElement>("ta").value = DIEZ.slice(0, estado.nombres).join("\n");
  $("rules-pre-row").style.display = "";
  (await import("../boton-de-sellar")).anotarLaCuenta(estado.nombres, "nombres");
  const cuenta = o.cuenta === undefined ? { address: "GAAA", label: "Google" } : o.cuenta;
  (await import("./en-la-mesa")).ponerPaginaDeLaMesa({ cuenta: () => cuenta, otraRed: () => otraRed, guardar: () => void guardados++ });
  // La pieza que sabe si un sello quedó en duda, ya bajada: la mesa la pide sola con la página quieta.
  await import("../sello-seguro");
  const m = await import("./momentos");
  m.montarMomentos({ leer: () => estado });
  return m;
}

const teclaDice = (texto: string): Promise<void> => vi.waitFor(() => expect($("btn-freeze").textContent).toBe(texto));

beforeEach(() => {
  Object.assign(h, { red: "mainnet", puede: true, guardadas: [], estado: null, edad: 0, alReleer: null, lecturas: 0, cupon: null, pendiente: null, pasos: [], sigue: true });
  otraRed = false;
  guardados = 0;
  estado = { nombres: 10, sellada: false, revelado: false };
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#mesa");
});
afterEach(() => {
  modulo?.desmontarMomentos();
  modulo = null;
  vi.unstubAllGlobals();
  delete document.body.dataset.ficha;
  delete document.body.dataset.ensayo;
  delete document.body.dataset.vista;
  delete document.body.dataset.tab;
  document.body.innerHTML = "";
});

describe("la vitrina", () => {
  it("lleva la escena de siempre: en el celular, arriba de la hoja vacía y en la mesa; con nombres en la hoja no está", async () => {
    estado = { ...estado, nombres: 0 };
    history.replaceState(null, "", "/#sortear");
    modulo = await montar();
    const caja = $("mesa-vitrina");
    expect(caja.contains($("ficha-escena"))).toBe(true);
    expect($("momento-lista").firstElementChild).toBe(caja);
    expect(caja.hidden).toBe(false);
    estado = { ...estado, nombres: 1 };
    modulo.refrescarMomentos();
    expect(caja.hidden).toBe(true);
    estado = { ...estado, nombres: 10 };
    modulo.irAlMomento("mesa");
    expect(caja.hidden).toBe(false);
    expect($("mesa-plegada").nextElementSibling).toBe(caja);
  });

  it("en la compu, sin dos nombres es la pantalla de título al lado de la hoja, y con dos va arriba de la mesa", async () => {
    comoLaCompu();
    estado = { ...estado, nombres: 0 };
    modulo = await montar();
    const caja = $("mesa-vitrina");
    expect(caja.parentElement?.classList.contains("ficha-hoja")).toBe(true);
    expect(caja.classList.contains("sola")).toBe(true);
    estado = { ...estado, nombres: 10 };
    modulo.refrescarMomentos();
    expect(caja.parentElement).toBe($("momento-mesa"));
    expect(caja.classList.contains("sola")).toBe(false);
  });

  it("tu logo se ve en su esquina y en su ficha, con la misma imagen", async () => {
    modulo = await montar();
    expect(document.querySelector<HTMLElement>(".mesa-vitrina-logo")?.hidden).toBe(true);
    const mini = document.createElement("img");
    mini.className = "logo-mini";
    mini.src = "data:image/png;base64,AAAA";
    $("logo-poner").prepend(mini);
    await vi.waitFor(() => expect(document.querySelector<HTMLImageElement>(".mesa-vitrina-logo img")?.src).toBe(mini.src));
    expect($("mesa-ficha-logo").querySelector("img")?.src).toBe(mini.src);
    mini.remove();
    await vi.waitFor(() => expect($("mesa-ficha-logo").querySelector("img")).toBeNull());
    expect($("mesa-ficha-logo").querySelector<HTMLElement>(".mesa-ficha-dibujo")?.dataset.ico).toBe("imagen");
  });

  it("el logo no se ve en el Amigo secreto ni en el ejemplo, que no lo usan y no tienen su ficha", async () => {
    modulo = await montar();
    const mini = document.createElement("img");
    mini.className = "logo-mini";
    mini.src = "data:image/png;base64,AAAA";
    $("logo-poner").prepend(mini);
    const logo = document.querySelector<HTMLElement>(".mesa-vitrina-logo") as HTMLElement;
    await vi.waitFor(() => expect(logo.hidden).toBe(false));
    const escena = $("ficha-escena");
    const juego = escena.dataset.juego ?? "race";
    escena.dataset.juego = "amigo";
    await vi.waitFor(() => expect([logo.hidden, logo.childElementCount]).toEqual([true, 0]));
    escena.dataset.juego = juego;
    await vi.waitFor(() => expect(logo.hidden).toBe(false));
    document.body.dataset.ensayo = "1";
    modulo.refrescarMomentos();
    expect(logo.hidden).toBe(true);
  });

  it("con el movimiento reducido no se mueve nada: la imagen y el regalo solo se animan sin esa preferencia", () => {
    const css = leer("src/ficha.css").replace(/\r\n/g, "\n");
    const abre = css.indexOf("@media (prefers-reduced-motion: no-preference) {");
    const bloque = css.slice(abre, css.indexOf("\n}", abre));
    for (const cual of ["mesa-paneo", "mesa-regalo"]) {
      expect(css.split(`animation: ${cual}`).length - 1, cual).toBe(1);
      expect(bloque, cual).toContain(`animation: ${cual}`);
    }
  });

  it("se mueve una sola vez y menos de cinco segundos: al lado se escribe, y no hay con qué pararla", () => {
    const css = leer("src/ficha.css");
    for (const cual of ["mesa-paneo", "mesa-regalo"]) {
      const regla = new RegExp(`animation: ${cual} ([^;]+);`).exec(css)?.[1] ?? "";
      expect(regla, cual).not.toMatch(/infinite|alternate/);
      expect(Number.parseFloat(regla), cual).toBeLessThan(5);
      expect(Number.parseFloat(regla), cual).toBeGreaterThan(0);
    }
  });

  it("es un dato y no un botón: en la fila del juego va sin fondo", () => {
    expect(leer("src/ficha.css")).toMatch(/\.mesa-vitrina:not\(\.sola\) \{ display: flex;[^}]*background: none;/);
  });

  it("al desarmar, la escena vuelve a su lugar de siempre", async () => {
    modulo = await montar();
    modulo.desmontarMomentos();
    modulo = null;
    expect($("ficha-escena").parentElement?.classList.contains("ficha-lado")).toBe(true);
    expect(document.getElementById("mesa-vitrina")).toBeNull();
  });
});

describe("lo que la mesa no toca", () => {
  it("con la bandera, la lista cerrada, la espera, el estadio y el resultado quedan exactamente como están en la página", async () => {
    const original = new DOMParser().parseFromString(pagina, "text/html");
    modulo = await montar();
    for (const id of ["sec-frozen", "sec-draw", "stadium", "winner-box"]) {
      const antes = original.getElementById(id);
      expect(antes, id).not.toBeNull();
      expect($(id).outerHTML, id).toBe(antes?.outerHTML);
    }
  });
});

describe("la ficha del modo y su ventana", () => {
  it("dice Oficial, con Queda 1 sorteo, Sin sorteos o Usa 2 sorteos solo cuando importa", async () => {
    modulo = await montar();
    const ficha = $("mesa-ficha-modo");
    const dato = ficha.querySelector("small") as HTMLElement;
    expect(ficha.querySelector("b")?.textContent).toBe("Oficial");
    expect(ficha.classList.contains("es-oficial")).toBe(true);
    const con = (e: EstadoDelPatrocinio | null): string => {
      h.estado = e;
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: "GAAA", estado: e } }));
      return dato.hidden ? "" : (dato.textContent ?? "");
    };
    expect(con(null)).toBe("");
    expect(con(oficial(4))).toBe("");
    expect(con(oficial(1))).toBe("Queda 1 sorteo");
    expect(con(oficial(0))).toBe("Sin sorteos");
    // Más de cincuenta que ganan gastan dos.
    estado = { ...estado, nombres: 60 };
    modulo.refrescarMomentos();
    $<HTMLInputElement>("nw").value = "55";
    expect(con(oficial(4))).toBe("Usa 2 sorteos");
    // El sello cobra por renglones: con participaciones, menos de cincuenta personas también pueden usar dos.
    estado = { ...estado, nombres: 40, lineas: 60 };
    modulo.refrescarMomentos();
    expect(con(oficial(4))).toBe("Usa 2 sorteos");
    estado = { ...estado, lineas: 40 };
    modulo.refrescarMomentos();
    expect(con(oficial(4))).toBe("");
  });

  it("la barra de lo que sigue lleva el modo solo cuando su toque sella", async () => {
    h.estado = oficial(4);
    modulo = await montar();
    expect(modulo.modoEnLaBarra()).toEqual({ texto: "Oficial", oficial: true });
    h.estado = oficial(0);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: "GAAA", estado: h.estado } }));
    await vi.waitFor(() => expect($("btn-freeze").textContent).toBe("Sumar sorteos"));
    expect(modulo.modoEnLaBarra()).toBeNull();
    expect(leer("src/ui/siguiente.ts")).toContain("const modo = s.paso === 2 ? modoEnLaBarra() : null;");
  });

  it("cuántos quedan no se repite junto a la tecla si lo dice la ficha, y ningún otro aviso de al lado se esconde", async () => {
    modulo = await montar();
    const linea = $("cupo-linea");
    const con = (e: EstadoDelPatrocinio | null): boolean => {
      h.estado = e;
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: "GAAA", estado: e } }));
      return linea.hasAttribute("data-en-la-ficha");
    };
    expect([con(oficial(1)), con(oficial(0)), con(oficial(4)), con(null)]).toEqual([true, true, false, false]);
    // Con Usa 2 sorteos en la ficha, que queda uno lo dice solo la línea.
    estado = { ...estado, nombres: 60 };
    modulo.refrescarMomentos();
    $<HTMLInputElement>("nw").value = "55";
    expect(con(oficial(1))).toBe(false);
    $<HTMLInputElement>("nw").value = "1";
    expect(con(oficial(1))).toBe(true);
    // En Prueba la ficha dice Se borra: cuántos quedan este mes lo dice la línea.
    h.red = "testnet";
    modulo.refrescarMomentos();
    expect(linea.hasAttribute("data-en-la-ficha")).toBe(false);
    h.red = "mainnet";
    modulo.refrescarMomentos();
    expect(linea.hasAttribute("data-en-la-ficha")).toBe(true);
    modulo.desmontarMomentos();
    modulo = null;
    expect(linea.hasAttribute("data-en-la-ficha")).toBe(false);
    // La hoja de estilos: ninguna regla de la mesa apaga la caja entera, y la línea se recorta para la vista sin sacarla del lector.
    const css = leer("src/ficha.css").replace(/\r\n/g, "\n");
    const deLaMesa = css.split("\n").filter((r) => r.includes("[data-momento]") && r.includes(".tecla-cupo"));
    const apagan = deLaMesa.filter((r) => r.includes("display: none"));
    expect(apagan).toHaveLength(1);
    expect(apagan[0]).toContain("#cupo-linea[data-corta][data-en-la-ficha] + #cupo-sumar {");
    expect(deLaMesa.find((r) => r.includes("clip-path"))).toContain("> #cupo-linea[data-corta][data-en-la-ficha] {");
    // Con eventos por vencer esta semana la línea vuelve a la vista, después de la que la recorta, y dice cuándo vencen.
    const seVen = css.indexOf("> #cupo-linea[data-corta][data-en-la-ficha][data-vence] { position: static; width: auto; height: auto;");
    expect(seVen).toBeGreaterThan(css.indexOf("> #cupo-linea[data-corta][data-en-la-ficha] {"));
    expect(css).toContain("> #cupo-linea[data-corta][data-en-la-ficha][data-vence]::before { content: attr(data-vence); }");
  });

  it("en el mundo la ficha dice solo el modo, así que la línea se lee entera junto a la tecla", () => {
    const css = leer("src/ficha.css").replace(/\r\n/g, "\n");
    const [ficha, linea, dice, aire] = css.slice(css.indexOf("body[data-mundo-vivo] header #mesa-ficha-modo.es-oficial small {")).split("\n");
    // Recortada y no apagada: el lector la sigue oyendo.
    expect(ficha).toContain("clip-path: inset(50%)");
    expect(ficha).not.toContain("display: none");
    expect(linea).toContain("body[data-mundo-vivo]");
    expect(linea).toContain("> #cupo-linea[data-corta][data-en-la-ficha] { position: static; width: auto; height: auto;");
    expect(linea).toContain("clip-path: none;");
    // Entera: qué hace este sorteo, cuándo vencen y cuántos entran, y no solo lo que la ficha no sabe.
    expect(dice).toContain("body[data-mundo-vivo]");
    expect(dice).toContain("[data-en-la-ficha]::before { content: attr(data-corta); }");
    expect(aire).toContain("{ margin: 0 0 10px; }");
    // Va después de las reglas de la mesa, que si no ganan ellas.
    expect(css.indexOf("body[data-mundo-vivo] header #mesa-ficha-modo.es-oficial small {")).toBeGreaterThan(css.indexOf("[data-en-la-ficha][data-vence]::before { content: attr(data-vence); }"));
  });

  it("si los sorteos no alcanzan para todos los premios, la barra lo dice cuando la tecla no se ve, sin apagarla", async () => {
    h.estado = oficial(3);
    modulo = await montar();
    expect(modulo.loQueFaltaEnLaMesa()).toBeNull();
    const aviso = document.createElement("p");
    aviso.id = "cupo-premios";
    aviso.textContent = "Tu sorteo tiene 5 premios y te quedan 3.";
    $("cupo-linea").after(aviso);
    expect(modulo.loQueFaltaEnLaMesa()).toEqual({ texto: "Tu sorteo tiene 5 premios y te quedan 3.", frena: false });
    aviso.style.display = "none";
    expect(modulo.loQueFaltaEnLaMesa()).toBeNull();
  });

  it("en Prueba dice Prueba y que se borra, siempre a la vista, con el dedo y con mouse", async () => {
    h.red = "testnet";
    modulo = await montar();
    expect($("mesa-ficha-modo").querySelector("b")?.textContent).toBe("Prueba");
    expect($("mesa-ficha-modo").classList.contains("es-prueba")).toBe(true);
    const dato = $("mesa-ficha-modo").querySelector("small") as HTMLElement;
    expect([dato.textContent, dato.hidden]).toEqual(["Se borra", false]);
    expect($("mesa-ficha-modo").title).toContain("se borra cada tanto");
    const reglas = [...leer("src/ficha.css").matchAll(/^.*\.mesa-ficha small[^{\n]*\{([^}]*)\}/gm)].map((m) => m[1] ?? "");
    expect(reglas.length).toBeGreaterThan(0);
    for (const r of reglas) expect(r).not.toMatch(/display: none|font-size: 0|clip/);
  });

  it("abre dos tarjetas, la de ahora marcada: tocar la otra guarda lo armado y cambia sin preguntar", async () => {
    h.estado = oficial(4);
    modulo = await montar();
    $("mesa-ficha-modo").click();
    const deOficial = $("mesa-modo-ventana-oficial");
    const prueba = $("mesa-modo-ventana-prueba");
    expect($("mesa-modo-ventana").hasAttribute("open")).toBe(true);
    expect([deOficial.getAttribute("aria-pressed"), prueba.getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    // La de ahora lo dice con su palabra y su tilde, y cuántos quedan va debajo. La otra no dice nada.
    const dato = (r: HTMLElement): HTMLElement => r.querySelector(".momento-op-dato") as HTMLElement;
    expect([dato(deOficial).textContent, dato(deOficial).dataset.ico, dato(deOficial).hidden]).toEqual(["Ahora", "listo", false]);
    expect([dato(prueba).textContent, dato(prueba).dataset.ico, dato(prueba).hidden]).toEqual(["", undefined, true]);
    expect(deOficial.querySelector(".mesa-modo-quedan")?.textContent).toBe("Quedan 4 sorteos");
    // El foco va a la de ahora: el lector oye en qué modo está, y un Enter de más no recarga la página. La otra dice qué pasa al tocarla.
    expect(document.activeElement).toBe(deOficial);
    expect(prueba.title).toBe("La página vuelve con tu lista, tus premios y el juego.");
    prueba.click();
    expect(guardados).toBe(1);
    // Sin una cuenta de Prueba guardada, entra solo con la cuenta de prueba.
    expect(h.pasos).toEqual(["practicar"]);
    expect($("mesa-modo-ventana-estado").textContent).toBe("La página vuelve con tu lista, tus premios y el juego.");
  });

  it("cuántos quedan se dice bien con uno y con ninguno, igual que en la ficha", async () => {
    modulo = await montar();
    for (const [quedan, dice] of [[1, "Queda 1 sorteo"], [0, "Sin sorteos"]] as const) {
      h.estado = oficial(quedan);
      $("mesa-ficha-modo").click();
      expect($("mesa-modo-ventana-oficial").querySelector(".mesa-modo-quedan")?.textContent).toBe(dice);
      $("mesa-modo-ventana-cerrar").click();
    }
    // La línea de siempre dice además cuándo vence: en la ventana se lee entera.
    h.estado = oficial(1);
    const linea = $("cupo-linea");
    linea.dataset.corta = "Queda 1 sorteo";
    linea.textContent = "Te queda 1 sorteo oficial. Vence el 14 de enero.";
    $("mesa-ficha-modo").click();
    expect($("mesa-modo-ventana-oficial").querySelector(".mesa-modo-quedan")?.textContent).toBe("Te queda 1 sorteo oficial. Vence el 14 de enero.");
    $("mesa-modo-ventana-cerrar").click();
    h.estado = null;
    $("mesa-ficha-modo").click();
    expect($("mesa-modo-ventana-oficial").querySelector<HTMLElement>(".mesa-modo-quedan")?.hidden).toBe(true);
  });

  it("de Prueba a Oficial dice además que se entra de nuevo, si allá no hay cuenta, y Tengo un cupón pasa con él", async () => {
    h.red = "testnet";
    modulo = await montar();
    $("mesa-ficha-modo").click();
    expect($("mesa-modo-ventana-oficial").title).toContain("En Oficial entrás de nuevo.");
    expect($("mesa-modo-ventana-sumar").hidden).toBe(true);
    $("mesa-modo-ventana-cupon").click();
    $("mesa-modo-ventana-oficial").click();
    expect(h.pasos).toEqual(["pasar mainnet con cupón", "pasar mainnet"]);
    expect(guardados).toBe(2);
  });

  it("con el Google de Tinkazo, Tengo un cupón va por su camino y Sumar sorteos no se ofrece", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      modulo = await montar({ cuenta: { address: `tk:${"a".repeat(64)}`, label: "Tinkazo" } });
      // Después de montar: `montar` olvida los módulos, y la acción tiene que quedar en el mismo que usa la ventana.
      (await import("../../ingreso/tecla")).ponerAcciones({ "abrir-cupon": () => void h.pasos.push("cupón propio") });
      $("mesa-ficha-modo").click();
      expect($("mesa-modo-ventana-sumar").hidden).toBe(true);
      expect($("mesa-modo-ventana-cupon").hidden).toBe(false);
      $("mesa-modo-ventana-cupon").click();
      expect($("mesa-modo-ventana").hasAttribute("open")).toBe(false);
      await new Promise((r) => setTimeout(r, 0));
      // Ni la hoja ni el paso de la cuenta del proveedor, que con esta cuenta dirían que no cargaron.
      expect(h.pasos).toEqual(["cupón propio"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("con un sello en curso o sin sortear, la otra tarjeta queda apagada y se dice por qué", async () => {
    h.puede = false;
    modulo = await montar();
    $("mesa-ficha-modo").click();
    expect($<HTMLButtonElement>("mesa-modo-ventana-prueba").disabled).toBe(true);
    expect($("mesa-modo-ventana-estado").textContent).toBe("Terminá este sorteo antes de cambiar de modo.");
    $("mesa-modo-ventana-prueba").click();
    expect(h.pasos).toEqual([]);
  });
});

describe("la tecla dice antes del toque lo que falta, y su toque lo resuelve", () => {
  const sellos = vi.fn();
  const conToques = async (o: Parameters<typeof montar>[0] = {}): Promise<void> => {
    sellos.mockClear();
    modulo = await montar(o);
    $("btn-freeze").addEventListener("click", sellos);
  };

  it("con todo en orden dice Sellar 10 nombres, con el candado y el aro, y el toque sella", async () => {
    h.estado = oficial(4);
    await conToques();
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
    expect($("btn-freeze").dataset.ico).toBe("candado");
    expect($("btn-freeze").classList.contains("lista")).toBe(true);
    $("btn-freeze").click();
    expect(sellos).toHaveBeenCalledTimes(1);
  });

  it("si a la cuenta le falta un paso, Dejá tu cuenta lista abre el paso, y al terminarlo el mismo camino sella", async () => {
    h.estado = oficial(4);
    await conToques();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta-leida", { detail: { cuenta: "GAAA", falta: true } }));
    await teclaDice("Dejá tu cuenta lista");
    expect($("btn-freeze").dataset.ico).toBe("cuenta");
    expect($("btn-freeze").classList.contains("lista")).toBe(false);
    $("btn-freeze").click();
    expect(sellos).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(h.pasos).toEqual(["paso sello"]));
    await vi.waitFor(() => expect(sellos).toHaveBeenCalledTimes(1));
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
  });

  it("si la persona sale del paso sin terminarlo, no se sella nada", async () => {
    h.estado = oficial(4);
    h.sigue = false;
    await conToques();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta-leida", { detail: { cuenta: "GAAA", falta: true } }));
    await teclaDice("Dejá tu cuenta lista");
    $("btn-freeze").click();
    await vi.waitFor(() => expect(h.pasos).toEqual(["paso sello"]));
    expect(sellos).not.toHaveBeenCalled();
    expect($("btn-freeze").textContent).toBe("Dejá tu cuenta lista");
  });

  it("sin acceso y con un cupón del enlace, Usar un cupón abre el paso en el campo del cupón", async () => {
    h.estado = oficial(0, false);
    h.cupon = "EVENTO";
    h.sigue = false;
    await conToques();
    await teclaDice("Usar un cupón");
    $("btn-freeze").click();
    await vi.waitFor(() => expect(h.pasos).toEqual(["paso sello escribir"]));
  });

  it("sin sorteos que alcancen, Sumar sorteos; si los del mes están para pedir, Recibir mis sorteos del mes", async () => {
    h.estado = oficial(0);
    await conToques();
    await teclaDice("Sumar sorteos");
    $("btn-freeze").click();
    await vi.waitFor(() => expect(h.pasos).toEqual(["sumar"]));
    // El botón de siempre (`../cupo-patrocinio.ts`) dice que están para pedir: el toque de la tecla es el suyo.
    const recibir = document.createElement("button");
    recibir.id = "cupo-recibir";
    const pedido = vi.fn();
    recibir.addEventListener("click", pedido);
    $("cupo-linea").after(recibir);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: "GAAA", estado: h.estado } }));
    await teclaDice("Recibir mis sorteos del mes");
    $("btn-freeze").click();
    expect(pedido).toHaveBeenCalledTimes(1);
    expect(sellos).not.toHaveBeenCalled();
  });

  it("si lo leído es de hace rato y ya llegaron sorteos, el toque no manda a sumar: lee de nuevo, dice Sellar y no sella solo", async () => {
    h.estado = oficial(0);
    h.edad = 61_000;
    h.alReleer = oficial(5);
    await conToques();
    await teclaDice("Sumar sorteos");
    $("btn-freeze").click();
    // Mientras lee lo dice, y otro toque no hace nada.
    expect([$("mesa-linea").textContent, $("btn-freeze").getAttribute("aria-busy")]).toEqual(["Revisando…", "true"]);
    $("btn-freeze").click();
    await teclaDice("Sellar 10 nombres");
    await vi.waitFor(() => expect($("mesa-linea").textContent).toBe("Listo, ya podés sellar."));
    expect($("btn-freeze").hasAttribute("aria-busy")).toBe(false);
    expect([h.lecturas, h.pasos]).toEqual([1, []]);
    expect(sellos).not.toHaveBeenCalled();
    // El toque que sigue sella, y la línea se va.
    $("btn-freeze").click();
    expect(sellos).toHaveBeenCalledTimes(1);
    expect($("mesa-linea").textContent).toBe("");
  });

  it("si lo leído es de hace rato y siguen faltando, el toque abre Sumar sorteos; con una lectura fresca no se pregunta nada", async () => {
    h.estado = oficial(0);
    h.edad = 61_000;
    h.alReleer = oficial(0);
    await conToques();
    $("btn-freeze").click();
    await vi.waitFor(() => expect(h.pasos).toEqual(["sumar"]));
    expect([h.lecturas, $("mesa-linea").textContent]).toEqual([1, ""]);
    $("btn-freeze").click();
    await vi.waitFor(() => expect(h.pasos).toEqual(["sumar", "sumar"]));
    expect(h.lecturas).toBe(1);
    expect(sellos).not.toHaveBeenCalled();
  });

  it("si el servicio no contesta, no se sabe: la tecla vuelve a decir Sellar, sin prometer nada", async () => {
    h.estado = oficial(0);
    h.edad = 61_000;
    h.alReleer = null;
    await conToques();
    $("btn-freeze").click();
    await teclaDice("Sellar 10 nombres");
    await vi.waitFor(() => expect($("btn-freeze").hasAttribute("aria-busy")).toBe(false));
    expect([$("mesa-linea").textContent, h.pasos]).toEqual(["", []]);
  });

  it("Ya podés sellar se va si deja de ser cierto", async () => {
    h.estado = oficial(0);
    h.edad = 61_000;
    h.alReleer = oficial(5);
    await conToques();
    $("btn-freeze").click();
    await vi.waitFor(() => expect($("mesa-linea").textContent).toBe("Listo, ya podés sellar."));
    $("btn-freeze").dataset.i = "freezeHintUno";
    modulo?.refrescarMomentos();
    expect($("mesa-linea").textContent).toBe("");
  });

  it("al volver a la página, lo leído hace rato se lee de nuevo; lo fresco no, y con la tecla ocupada en un sello tampoco", async () => {
    h.estado = oficial(0);
    h.alReleer = oficial(5);
    await conToques();
    window.dispatchEvent(new Event("focus"));
    expect(h.lecturas).toBe(0);
    h.edad = 61_000;
    $<HTMLButtonElement>("btn-freeze").disabled = true;
    window.dispatchEvent(new Event("focus"));
    expect(h.lecturas).toBe(0);
    $<HTMLButtonElement>("btn-freeze").disabled = false;
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(h.lecturas).toBe(1);
    await teclaDice("Sellar 10 nombres");
    expect($("mesa-linea").textContent).toBe("");
    modulo?.desmontarMomentos();
    modulo = null;
    h.edad = 61_000;
    window.dispatchEvent(new Event("focus"));
    expect(h.lecturas).toBe(1);
  });

  it("con la billetera en la otra red dice qué hace su toque, y el toque sigue siendo el de siempre, que le vuelve a preguntar", async () => {
    otraRed = true;
    await conToques();
    expect($("btn-freeze").textContent).toBe("Revisar tu billetera");
    // Es la única acción que lo resuelve: el lector no la puede oír apagada, ni verse como el freno de los premios.
    expect($("btn-freeze").hasAttribute("aria-disabled")).toBe(false);
    expect(leer("src/ficha.css")).not.toContain("data-otra-red");
    $("btn-freeze").click();
    expect(sellos).toHaveBeenCalledTimes(1);
    otraRed = false;
    modulo?.refrescarMomentos();
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
  });

  it("los sorteos no alcanzaron en el toque: la línea se anuncia, la tecla y la barra dicen cómo seguir, y se va cuando llegan", async () => {
    h.estado = oficial(4);
    await conToques();
    const linea = $("mesa-linea");
    // La región está desde antes, vacía: así el lector anuncia lo que se escribe en ella.
    expect([linea.getAttribute("role"), linea.textContent]).toEqual(["status", ""]);
    const { decirSinSorteos } = await import("./antes-del-toque");
    decirSinSorteos();
    expect($("mesa-linea")).toBe(linea);
    expect(linea.textContent).toBe("No te alcanzan los sorteos. Este todavía no se selló.");
    // Lo último que leyó la página decía que quedaban 4: manda lo que dijo el servicio en el toque.
    expect($("btn-freeze").textContent).toBe("Sumar sorteos");
    expect(modulo?.loQueFaltaEnLaMesa()).toEqual({ texto: linea.textContent, frena: false });
    modulo?.refrescarMomentos();
    expect(linea.textContent).not.toBe("");
    const aviso = (n: number): void => {
      h.estado = oficial(n);
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: "GAAA", estado: h.estado } }));
    };
    aviso(0);
    expect(linea.textContent).not.toBe("");
    aviso(5);
    expect([linea.textContent, linea.isConnected]).toEqual(["", true]);
    expect(modulo?.loQueFaltaEnLaMesa()).toBeNull();
    await teclaDice("Sellar 10 nombres");
  });

  it("si la lista pasa a usar menos sorteos de los que faltaron, la línea también se va", async () => {
    estado = { ...estado, nombres: 60 };
    h.estado = oficial(1);
    await conToques();
    $<HTMLTextAreaElement>("ta").value = Array.from({ length: 60 }, (_, i) => `Persona ${"abcdefghij"[i % 10]}${"klmnop"[Math.floor(i / 10)]}`).join("\n");
    $<HTMLInputElement>("nw").value = "55";
    const { decirSinSorteos } = await import("./antes-del-toque");
    decirSinSorteos();
    expect($("mesa-linea").textContent).not.toBe("");
    $<HTMLInputElement>("nw").value = "3";
    modulo?.refrescarMomentos();
    expect($("mesa-linea").textContent).toBe("");
    expect($("btn-freeze").textContent).not.toBe("Sumar sorteos");
  });

  it("sin ningún sello guardado, la tecla dice lo que falta desde el primer momento, sin esperar la pieza que mira la duda", async () => {
    h.estado = oficial(0);
    await conToques();
    expect($("btn-freeze").textContent).toBe("Sumar sorteos");
    const { CLAVE_DE_LOS_SELLOS_EN_DUDA } = await import("./antes-del-toque");
    expect(leer("src/ui/sello-seguro.ts")).toContain(`export const CLAVE_PENDIENTE = "${CLAVE_DE_LOS_SELLOS_EN_DUDA}";`);
  });

  it("con un sello de esta lista en duda la tecla no dice otra cosa: el toque pregunta por él primero", async () => {
    h.estado = oficial(0);
    h.pendiente = { round: 1 };
    localStorage.setItem("tinkazo.sello.pendiente", "[]");
    await conToques();
    // La pieza que lo sabe ya bajó (la pide la mesa) y se vuelve a pintar: sigue diciendo Sellar.
    await vi.dynamicImportSettled();
    modulo?.refrescarMomentos();
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
    $("btn-freeze").click();
    expect(sellos).toHaveBeenCalledTimes(1);
  });

  it("mientras faltan nombres la tecla no lleva el dibujo de lo que destraba: dice otra cosa", async () => {
    h.estado = oficial(0);
    comoLaCompu();
    await conToques();
    const tecla = $("btn-freeze");
    expect([tecla.textContent, tecla.dataset.ico]).toEqual(["Sumar sorteos", "mas"]);
    // Quedó un solo nombre: lo escribe la lista (`../participants.ts`).
    estado = { ...estado, nombres: 1 };
    (await import("../boton-de-sellar")).anotarLaCuenta(1, "nombres");
    tecla.dataset.i = "freezeHintUno";
    tecla.textContent = "Falta 1 nombre";
    modulo?.refrescarMomentos();
    expect([tecla.textContent, tecla.dataset.ico]).toEqual(["Falta 1 nombre", "candado"]);
  });

  it("lo que escribe el ingreso propio, o la red que falló, no se pisa", async () => {
    h.estado = oficial(0);
    await conToques({ cuenta: { address: "tk:a", label: "Tinkazo" } });
    const tecla = $("btn-freeze");
    tecla.dataset.momento = "preparar";
    tecla.textContent = "Preparar esta compu";
    modulo?.refrescarMomentos();
    expect(tecla.textContent).toBe("Preparar esta compu");
    delete tecla.dataset.momento;
    tecla.classList.add("red-accion");
    tecla.textContent = "Probar de nuevo";
    modulo?.refrescarMomentos();
    expect(tecla.textContent).toBe("Probar de nuevo");
    expect(tecla.dataset.ico).toBe("red");
  });

  it("en Prueba, y sin saber nada de la cuenta, la tecla no frena", async () => {
    h.red = "testnet";
    h.estado = oficial(0);
    await conToques();
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
    modulo?.desmontarMomentos();
    h.red = "mainnet";
    h.estado = null;
    await conToques();
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres");
  });
});

describe("las bases", () => {
  it("la primera línea dice qué se sortea, entre cuántos y cuántos ganan", async () => {
    modulo = await montar();
    const { resumenDeLasBases } = await import("./ventana-bases");
    expect(resumenDeLasBases({ premio: " Termo,  Bici ", personas: 12, ganan: 4, conGanadores: true })).toBe("Sorteo de Termo, Bici entre 12 personas. Ganan 4.");
    expect(resumenDeLasBases({ premio: "", personas: 12, ganan: 1, conGanadores: true })).toBe("Sorteo entre 12 personas. Gana 1.");
    expect(resumenDeLasBases({ premio: "Turnos", personas: 12, ganan: 12, conGanadores: false })).toBe("Sorteo de Turnos entre 12 personas.");
    expect(resumenDeLasBases({ premio: "Termo", personas: 1, ganan: 1, conGanadores: true })).toBe("Sorteo de Termo con 1 persona. Gana 1.");
    expect(resumenDeLasBases({ premio: "", personas: 1, ganan: 1, conGanadores: true })).toBe("Sorteo con 1 persona. Gana 1.");
    // Un premio que parece una marca de la plantilla no se vuelve a reemplazar.
    expect(resumenDeLasBases({ premio: "{n} vales", personas: 3, ganan: 1, conGanadores: true })).toBe("Sorteo de {n} vales entre 3 personas. Gana 1.");
  });
});

describe("la ventana Bases", () => {
  it("el lector dice qué se manda al abrirla, y Ver todo pasa a Ver menos con el texto abierto", async () => {
    modulo = await montar();
    $("mesa-ficha-bases").click();
    const ventana = $("mesa-bases");
    const linea = $(ventana.getAttribute("aria-describedby") ?? "");
    expect(linea?.textContent).toBe("Sorteo entre 10 personas. Gana 1.");
    expect(document.activeElement).toBe($("mesa-bases-mandar"));
    const ver = $("mesa-bases-ver");
    const dice = (): unknown[] => [ver.textContent, ver.dataset.i, ver.dataset.ico, ver.getAttribute("aria-expanded"), $("mesa-bases-texto").hidden];
    expect(dice()).toEqual(["Ver todo", "momVerTodo", "abajo", "false", true]);
    ver.click();
    expect(dice()).toEqual(["Ver menos", "momVerMenos", "arriba", "true", false]);
    ver.click();
    expect(dice()).toEqual(["Ver todo", "momVerTodo", "abajo", "false", true]);
  });

  it("el texto entero es una región con nombre, y se vuelve a él con Tab", async () => {
    modulo = await montar();
    $("mesa-ficha-bases").click();
    const texto = $("mesa-bases-texto");
    expect([texto.getAttribute("role"), texto.tabIndex]).toEqual(["region", 0]);
    expect($(texto.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Bases");
    $("mesa-bases-ver").click();
    expect(document.activeElement).toBe(texto);
  });

  it("Copiar lo confirma en el botón que se tocó y en una línea que ya estaba, arriba de los botones, hasta cerrar la ventana", async () => {
    const copiado: string[] = [];
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText: async (x: string) => void copiado.push(x) } }));
    modulo = await montar();
    // El de siempre, con su función de verdad.
    const { copyRulesPre } = await import("../freeze");
    const deSiempre = $<HTMLButtonElement>("btn-rules-pre-copiar");
    deSiempre.addEventListener("click", () => void copyRulesPre(deSiempre));
    $("mesa-ficha-bases").click();
    const copiar = $("mesa-bases-copiar");
    const linea = $("mesa-bases-dice");
    expect([linea.getAttribute("role"), linea.hidden, linea.textContent]).toEqual(["status", false, ""]);
    expect(linea.nextElementSibling).toBe($("mesa-bases-mandar"));
    copiar.click();
    await vi.waitFor(() => expect([copiar.textContent, copiar.dataset.ico, linea.textContent]).toEqual(["Copiadas", "listo", "Pegalas en Luma o WhatsApp."]));
    expect($("mesa-bases-dice")).toBe(linea);
    expect(copiado).toHaveLength(1);
    // El aviso de siempre se va a los cuatro segundos. Este no: queda hasta cerrar.
    $("bases-pegar").hidden = true;
    await new Promise((r) => setTimeout(r, 0));
    expect([copiar.textContent, linea.textContent]).toEqual(["Copiadas", "Pegalas en Luma o WhatsApp."]);
    $("mesa-bases-cerrar").click();
    $("mesa-ficha-bases").click();
    expect([copiar.textContent, copiar.dataset.ico, linea.textContent]).toEqual(["Copiar", "copiar", ""]);
  });
});

describe("los auditores con la mesa", () => {
  it("lo que tocan con --ficha momentos existe en la mesa armada", async () => {
    comoLaCompu();
    modulo = await montar();
    // Las pestañas Turnos y Amigo secreto las arma `main.ts` con esta pieza.
    (await import("../turnos")).montarTurnos();
    const palabras = leer("scripts/audit-palabras-a-la-vista.mjs");
    const recorrido = palabras.slice(palabras.indexOf("async function medirMomentos"), palabras.indexOf("const browser = await launch"));
    const pasos = leer("scripts/lib/ficha.mjs");
    const ids = [...recorrido.matchAll(/"#([\w-]+)"/g), ...pasos.matchAll(/getElementById\('([\w-]+)'\)/g)].map((m) => m[1] ?? "");
    expect(ids).toEqual(expect.arrayContaining(["momento-lista-seguir", "mesa-ficha-modo", "mesa-bases-cerrar", "momento-qr-menu-cerrar"]));
    for (const id of new Set(ids)) expect(document.getElementById(id), id).not.toBeNull();
    expect(pasos).toContain('a[href=\\"/#como-se-usa\\"]');
    expect(document.querySelector('a[href="/#como-se-usa"]')).not.toBeNull();
    // Adonde vuelve el foco al cerrar Cómo se usa, que mira `audit-ui.mjs`.
    expect($("momento-como-fila")).not.toBeNull();
    expect(document.querySelector(".mas-btn")).not.toBeNull();
    // Los otros dos llegan a la mesa antes de mirar la tecla.
    for (const a of ["audit-flujo", "audit-ui"]) expect(leer(`scripts/${a}.mjs`), a).toContain(".eval(A_LA_MESA_JS)");
  });
});

describe("la cabecera", () => {
  it("en la compu, Cómo se usa y el otro idioma a la vista; Precios en Más; los dibujos solo dentro de la herramienta", async () => {
    modulo = await montar();
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    await vi.waitFor(() => expect($("momento-idioma-fila").hidden).toBe(false));
    expect($("momento-idioma-fila").textContent).toBe("EN");
    expect($("momento-idioma-fila").getAttribute("aria-label")).toBe("EN, English");
    expect($("momento-como-fila").getAttribute("href")).toBe("/#como-se-usa");
    expect($("momento-precios").closest(".mas-lista")).not.toBeNull();
    expect(document.querySelector<HTMLElement>('header .topnav > a[href="/#mis-sorteos"]')?.dataset.ico).toBe("historial");
    document.body.dataset.vista = "portada";
    await vi.waitFor(() => expect($("momento-como-fila").hidden).toBe(true));
    expect(document.querySelectorAll("header .topnav [data-ico]").length).toBe(0);
  });

  it("los números del mapa de Cómo se usa van en tinta: el amarillo es de quien gana", () => {
    const css = leer("src/ficha.css");
    const seccion = css.slice(css.indexOf("la mesa por momentos (#626) */"));
    expect(seccion).not.toContain("var(--yellow)");
  });
});

describe("la línea de las bases sigue a los premios", () => {
  const linea = async (): Promise<string> => {
    await new Promise((r) => setTimeout(r, 0));
    $("mesa-ficha-bases").click();
    const dice = $($("mesa-bases").getAttribute("aria-describedby") ?? "").textContent ?? "";
    ($("mesa-bases") as HTMLDialogElement).removeAttribute("open");
    return dice;
  };

  it("con los premios que escribe otra pantalla, de a uno y sacando uno, los nombra todos", async () => {
    modulo = await montar();
    const { escribirLosRenglones } = await import("./premios-filas");
    const poner = (...premios: string[]): void => escribirLosRenglones(premios.map((premio) => ({ premio, cuantos: 1 })), $<HTMLInputElement>("prize"), $<HTMLInputElement>("nw"));
    poner("Termo");
    expect(await linea()).toBe("Sorteo de Termo entre 10 personas. Gana 1.");
    poner("Termo", "Bici");
    expect(await linea()).toBe("Sorteo de Termo, Bici entre 10 personas. Ganan 2.");
    poner("Termo", "Bici", "Libro");
    expect(await linea()).toBe("Sorteo de Termo, Bici, Libro entre 10 personas. Ganan 3.");
    poner("Termo", "Libro");
    expect(await linea()).toBe("Sorteo de Termo, Libro entre 10 personas. Ganan 2.");
  });
});
