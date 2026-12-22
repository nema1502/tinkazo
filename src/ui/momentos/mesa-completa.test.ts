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
vi.mock("../../stellar/patrocinador", async (orig) => ({ ...(await orig<typeof import("../../stellar/patrocinador")>()), ultimoEstado: () => h.estado }));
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
  Object.assign(h, { red: "mainnet", puede: true, guardadas: [], estado: null, cupon: null, pendiente: null, pasos: [], sigue: true });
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

  it("en Prueba dice Prueba, sin cuántos quedan", async () => {
    h.red = "testnet";
    modulo = await montar();
    expect($("mesa-ficha-modo").querySelector("b")?.textContent).toBe("Prueba");
    expect($("mesa-ficha-modo").classList.contains("es-prueba")).toBe(true);
    expect($("mesa-ficha-modo").querySelector<HTMLElement>("small")?.hidden).toBe(true);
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
    expect(document.activeElement).toBe(prueba);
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

  it("con la billetera en la otra red lo dice, y el toque sigue siendo el de siempre, que le vuelve a preguntar", async () => {
    otraRed = true;
    await conToques();
    expect($("btn-freeze").textContent).toBe("Tu billetera está en otra red");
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
    // Un premio que parece una marca de la plantilla no se vuelve a reemplazar.
    expect(resumenDeLasBases({ premio: "{n} vales", personas: 3, ganan: 1, conGanadores: true })).toBe("Sorteo de {n} vales entre 3 personas. Gana 1.");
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
