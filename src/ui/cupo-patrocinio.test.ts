// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVISO_CAMBIO_SOLO } from "../evento-cuenta";
import type { EstadoDelPatrocinio } from "../stellar/patrocinador";

/**
 * La línea del cupo y sus dos líneas hermanas, con el cobro por uso del modo Oficial prendido y apagado. El portero y la
 * cuenta son de mentira.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

const h = vi.hoisted(() => ({
  cobro: true,
  pago: false,
  sesion: { kind: "external", address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" } as { kind: string; address: string; aMano?: boolean } | null,
  estados: [] as unknown[],
  dado: null as unknown,
  opciones: [] as unknown[],
  /** El servicio de verdad le avisa cada respuesta a toda la página, también que no contestó. */
  avisa: false,
  antesDeContestar: null as (() => void) | null,
  consultas: 0,
  /** Lo que dice el flujo del regalo: cuántos sorteos puede recibir la cuenta ahora, o `null`. */
  regalo: null as number | null,
  /** Hasta cuándo vale lo leído del regalo, como lo dice el flujo con el plazo del servidor, o `null` si no lo dice. */
  hasta: null as number | null,
  preguntasDelRegalo: 0,
  recibidos: 0,
  /** Cómo sale «Recibirlos». */
  recibe: "dado" as "dado" | "lleno" | "ya" | "lleno-con-sorteos" | "ya-con-sorteos" | "sin-sorteos" | "error",
  paquetes: [] as { id: string; usdc: string; sorteos: number; dias: number }[],
  puede: true,
  practicar: vi.fn(),
  sumar: vi.fn(async () => false),
}));

vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
// La línea del cupo es de Oficial: el tope de ganadores es el de la red principal, que pasa de 50.
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), topeDeGanadores: () => 100 }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => h.cobro }));
vi.mock("../stellar/alta-config", () => ({ altaPagoActivo: () => h.pago }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => h.practicar(), puedeCambiarDeModo: () => h.puede }));
vi.mock("../stellar/alta-oferta", async (orig) => ({
  ...(await orig<typeof import("../stellar/alta-oferta")>()),
  leerOferta: async () => ({ alta: null, paquetes: h.paquetes }),
}));
vi.mock("./cuenta-lista-flujo", () => ({
  regaloDisponible: async () => {
    h.preguntasDelRegalo++;
    return h.regalo;
  },
  leerElRegalo: async () => {
    h.preguntasDelRegalo++;
    return { disponible: h.regalo, nuncaTuvo: null, ...(h.hasta === null ? {} : { hasta: h.hasta }) };
  },
  recibirRegalo: async () => {
    h.recibidos++;
    if (h.recibe !== "error") h.regalo = null;
    return h.recibe;
  },
  abrirSumarSorteos: () => h.sumar(),
}));
vi.mock("../stellar/patrocinador", async (orig) => {
  const real = await orig<typeof import("../stellar/patrocinador")>();
  return {
    ...real,
    urlDelPortero: () => "https://pm.ejemplo",
    estadoDelPatrocinio: async (_g: unknown, o: unknown) => {
      h.consultas++;
      h.opciones.push(o);
      // Sin nada nuevo que decir, repite lo último.
      h.dado = h.estados.shift() ?? h.dado;
      h.antesDeContestar?.();
      if (h.avisa) document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: h.sesion?.address, estado: h.dado } }));
      return h.dado;
    },
  };
});

// Cada prueba arranca con los módulos nuevos: `iniciarCupo` deja oyentes en la página y en el cambio de idioma.
let app: (typeof import("../state"))["app"];
let iniciarCupo: (typeof import("./cupo-patrocinio"))["iniciarCupo"];
let anotarSellosDeAUno: (typeof import("./cupo-patrocinio"))["anotarSellosDeAUno"];
let setLang: (typeof import("../i18n"))["setLang"];

function portero(quedan: number, sellos = 50): EstadoDelPatrocinio {
  return {
    rige: "portero",
    cupo: { sellos: { usados: 0, max: 100, quedan: sellos }, sorteos: { usados: 0, max: 200, quedan: 100 }, liberaEn: Date.UTC(2026, 11, 1) },
    oficial: { acceso: true, sorteos: { quedan, proximoVence: { fecha: Date.UTC(2027, 0, 14, 16), cuantos: 3 } } },
  };
}

const sinOficial = (): EstadoDelPatrocinio => {
  const e = portero(5) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
  const { oficial: _o, ...resto } = e;
  return { ...resto, cupo: { ...e.cupo, sellos: { usados: 2, max: 20, quedan: 18 } } };
};

const texto = (id: string): string | null => {
  const el = document.getElementById(id);
  return el && el.style.display !== "none" ? el.textContent : null;
};
const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const sesionEvento = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
const ganan = (n: number): void => {
  const nw = document.getElementById("nw") as HTMLInputElement;
  nw.value = String(n);
  nw.dispatchEvent(new Event("input", { bubbles: true }));
};

beforeEach(async () => {
  vi.resetModules();
  ({ app } = await import("../state"));
  ({ iniciarCupo, anotarSellosDeAUno } = await import("./cupo-patrocinio"));
  ({ setLang } = await import("../i18n"));
  document.body.innerHTML = '<input id="nw" value="1" /><p id="cupo-linea" style="display:none"></p><div id="again-row"><div id="again-acciones"></div></div><div id="names"></div>';
  h.cobro = true;
  h.pago = false;
  h.sesion = { kind: "external", address: CUENTA };
  h.estados = [portero(13)];
  h.dado = null;
  h.avisa = false;
  h.antesDeContestar = null;
  h.opciones = [];
  h.consultas = 0;
  h.regalo = null;
  h.hasta = null;
  h.preguntasDelRegalo = 0;
  h.recibidos = 0;
  h.recibe = "dado";
  h.paquetes = [];
  h.puede = true;
  h.practicar.mockClear();
  h.sumar.mockClear();
  app.frozen = null;
  // La primera vez importa todo en frío: en una máquina lenta pasa los 10 segundos que trae de fábrica una preparación.
}, 60_000);
afterEach(() => {
  app.frozen = null;
  // El diccionario se arma al importarlo: la prueba que sigue no hereda la venta prendida.
  h.pago = false;
});

describe("la cuenta de quien ya salió en otra pestaña (#718)", () => {
  /** Las líneas y los botones del cupo que se ven ahora. */
  const aLaVista = (): string[] => {
    const todas = [...document.querySelectorAll<HTMLElement>("[id^=cupo-]")], seVen = todas.filter((el) => el.style.display !== "none").map((el) => el.id);
    // La hoja de estilos las cuenta por su marca.
    expect(todas.filter((el) => !el.hasAttribute("data-fuera")).map((el) => el.id)).toEqual(seVen);
    return seVen;
  };

  it("tapada la cuenta, se van cuántos le quedan y Sumar sorteos, también al repintar, y al destaparla vuelven", async () => {
    const { taparLaCuenta } = await import("./cuenta-tapada");
    h.pago = true;
    h.paquetes = [{ id: "uno", usdc: "1", sorteos: 2, dias: 365 }];
    h.estados = Array.from({ length: 6 }, () => portero(1));
    iniciarCupo();
    await esperar();
    expect(aLaVista()).toEqual(["cupo-linea", "cupo-sumar"]);
    taparLaCuenta(true);
    expect(aLaVista()).toEqual([]);
    expect(document.getElementById("cupo-linea")?.textContent).toBe("");
    ganan(60);
    sesionEvento();
    await esperar();
    expect(aLaVista()).toEqual([]);
    ganan(1);
    taparLaCuenta(false);
    expect(aLaVista()).toEqual(["cupo-linea", "cupo-sumar"]);
  });

  it("con la lista sellada tampoco dice cuántos le quedan para el premio que sigue", async () => {
    const { taparLaCuenta } = await import("./cuenta-tapada");
    h.estados = Array.from({ length: 6 }, () => portero(1));
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    iniciarCupo();
    await esperar();
    expect(aLaVista()).toEqual(["cupo-siguiente"]);
    taparLaCuenta(true);
    expect(aLaVista()).toEqual([]);
  });
});

describe("el cupo oficial a la vista", () => {
  it.each([13, 3, 2])("con %i sorteos no dice nada: cuántos quedan importa con uno o con ninguno", async (n) => {
    h.estados = [portero(n)];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBeNull();
    expect(texto("cupo-uso")).toBeNull();
  });

  it("con uno lo dice, con su vencimiento", async () => {
    h.estados = [portero(1)];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBe("Te queda 1 sorteo oficial. Vence el 14 de enero.");
    expect(texto("cupo-uso")).toBeNull();
  });

  it("lo que se ve es una etiqueta corta, y la frase entera queda de ayuda", async () => {
    h.estados = [portero(1)];
    iniciarCupo();
    await esperar();
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    expect(linea.dataset.corta).toBe("Queda 1 sorteo");
    expect(linea.title).toBe("Te queda 1 sorteo oficial. Vence el 14 de enero.");
    setLang("en");
    await esperar();
    expect(linea.dataset.corta).toBe("1 draw left");
    setLang("es");
  });

  it("sin sorteos la etiqueta lo dice en dos palabras, y con varios no hay ninguna", async () => {
    h.estados = [portero(0)];
    iniciarCupo();
    await esperar();
    expect(document.getElementById("cupo-linea")?.dataset.corta).toBe("Sin sorteos");
    h.estados = [portero(13)];
    document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
    await esperar();
    expect(document.getElementById("cupo-linea")?.dataset.corta).toBeUndefined();
  });

  it("con varios y algunos que vencen en menos de una semana, la línea lo dice, también en la etiqueta corta", async () => {
    const e = portero(13) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
    const pronto = Date.now() + 3 * 24 * 60 * 60 * 1000;
    h.estados = [{ ...e, oficial: { acceso: true, sorteos: { quedan: 13, proximoVence: { fecha: pronto, cuantos: 3 } } } }];
    iniciarCupo();
    await esperar();
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    expect(texto("cupo-linea")).toMatch(/^Te quedan 13 sorteos oficiales\. 3 vencen el \d+ de \w+\.$/);
    expect(linea.dataset.corta).toMatch(/^3 vencen el \d+ de \w+$/);
    setLang("en");
    await esperar();
    expect(linea.dataset.corta).toMatch(/^3 expire on \w+ \d+$/);
    setLang("es");
  });

  it("con varios que vencen dentro de un mes, no dice nada", async () => {
    const e = portero(13) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
    const lejos = Date.now() + 30 * 24 * 60 * 60 * 1000;
    h.estados = [{ ...e, oficial: { acceso: true, sorteos: { quedan: 13, proximoVence: { fecha: lejos, cuantos: 3 } } } }];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBeNull();
  });

  it("con más de 50 ganadores una nota dice que el sorteo usa 2, y se va al bajar", async () => {
    iniciarCupo();
    await esperar();
    ganan(51);
    expect(texto("cupo-uso")).toBe("Con más de 50 ganadores, este sorteo usa 2.");
    ganan(50);
    expect(texto("cupo-uso")).toBeNull();
  });

  it("la nota sigue lo que dice el contador: con 60 pedidos y 40 nombres en la lista no hay nota", async () => {
    const g = await import("./ganadores");
    iniciarCupo();
    await esperar();
    ganan(60);
    expect(texto("cupo-uso")).toBe("Con más de 50 ganadores, este sorteo usa 2.");
    g.lineasDeLaLista(40);
    await esperar();
    expect(texto("cupo-uso")).toBeNull();
  });

  it("con la lista sellada, la línea se esconde, se vuelve a preguntar y «Siguiente premio» dice cuántos quedan", async () => {
    iniciarCupo();
    await esperar();
    expect(h.consultas).toBe(1);
    h.estados = [portero(12)];
    app.frozen = { names: ["a", "b"], listHash: "x", ts: 0, at: "-", prize: "", round: 1 } as never;
    document.getElementById("names")?.appendChild(document.createElement("span"));
    await esperar();
    await esperar();
    expect(h.consultas).toBe(2);
    expect(texto("cupo-linea")).toBeNull();
    expect(texto("cupo-uso")).toBeNull();
    expect(texto("cupo-siguiente")).toBe("Te quedan 12 sorteos oficiales.");
    expect(document.getElementById("again-acciones")?.nextElementSibling?.id).toBe("cupo-siguiente");
  });

  it("no usa el número de antes del sello mientras llega el de ahora", async () => {
    iniciarCupo();
    await esperar();
    h.estados = [portero(12)];
    app.frozen = { names: ["a", "b"], listHash: "x", ts: 0, at: "-", prize: "", round: 1 } as never;
    document.getElementById("names")?.appendChild(document.createElement("span"));
    expect(texto("cupo-siguiente")).toBeNull();
  });

  it("con cero sorteos lo dice y no pone la nota de cuánto gasta cada premio", async () => {
    h.estados = [portero(0)];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBe("Se te acabaron los sorteos oficiales. Usá otro cupón o seguí gratis en Prueba.");
    expect(texto("cupo-uso")).toBeNull();
  });

  it("con cero sorteos la línea pesa como un aviso, no como una nota gris; con uno o más, vuelve a ser nota", async () => {
    h.estados = [portero(0)];
    iniciarCupo();
    await esperar();
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    expect(linea.classList.contains("cupo-linea--cero")).toBe(true);
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(1) } }));
    expect(linea.classList.contains("cupo-linea--cero")).toBe(false);
    // Con el cobro por uso apagado nunca.
    h.cobro = false;
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(0) } }));
    expect(linea.classList.contains("cupo-linea--cero")).toBe(false);
  });

  it("en inglés", async () => {
    h.estados = [portero(1)];
    iniciarCupo();
    await esperar();
    setLang("en");
    expect(texto("cupo-linea")).toBe("You have 1 Live draw left. It expires on January 14.");
    setLang("es");
  });

  it("con el cobro por uso apagado y muchos del mes no hay ninguna línea", async () => {
    h.cobro = false;
    h.estados = [sinOficial()];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBeNull();
    expect(document.getElementById("cupo-uso")).toBeNull();
    expect(document.getElementById("cupo-siguiente")).toBeNull();
    app.frozen = { names: ["a", "b"], listHash: "x", ts: 0, at: "-", prize: "", round: 1 } as never;
    document.getElementById("names")?.appendChild(document.createElement("span"));
    await esperar();
    expect(h.consultas).toBe(1);
    expect(document.getElementById("cupo-siguiente")).toBeNull();
  });

  it("con el cobro por uso, un portero que no manda lo oficial no muestra «sorteos gratis este mes»", async () => {
    h.estados = [sinOficial()];
    iniciarCupo();
    await esperar();
    expect(texto("cupo-linea")).toBeNull();
  });

  it("sin saber de premios de a uno, el sello de ahora: ni aviso, ni enlace, ni nota", async () => {
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    ganan(5);
    expect(document.getElementById("cupo-premios")).toBeNull();
    expect(document.getElementById("cupo-premios-prueba")).toBeNull();
    expect(texto("cupo-uso")).toBeNull();
  });

  it("cinco premios de a uno con tres sorteos y sin venta: el aviso, con Sortear en Prueba de enlace chico", async () => {
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).toBe("Tu sorteo tiene 5 premios y te quedan 3.");
    expect(texto("cupo-uso")).toBeNull();
    const prueba = document.getElementById("cupo-premios-prueba") as HTMLButtonElement;
    expect(prueba.textContent).toBe("Sortear en Prueba");
    expect(prueba.style.display).toBe("");
    expect(document.getElementById("cupo-premios")?.nextElementSibling).toBe(prueba);
    expect(document.getElementById("cupo-sumar")).toBeNull();
    prueba.click();
    expect(h.practicar).toHaveBeenCalledTimes(1);
  });

  it("con la venta abierta, el aviso va con Sumar sorteos pegado, y sin enlace a Prueba", async () => {
    h.pago = true;
    h.paquetes = [{ id: "p10", usdc: "9", sorteos: 10, dias: 365 }];
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).toBe("Tu sorteo tiene 5 premios y te quedan 3.");
    const sumar = document.getElementById("cupo-sumar") as HTMLButtonElement;
    expect(sumar.textContent).toBe("Sumar sorteos");
    expect(sumar.style.display).toBe("");
    expect(document.getElementById("cupo-premios")?.nextElementSibling).toBe(sumar);
    expect(document.getElementById("cupo-premios-prueba")).toBeNull();
    sumar.click();
    // La ventana de los paquetes se carga aparte: unas vueltas para que llegue.
    for (let i = 0; i < 5 && h.sumar.mock.calls.length === 0; i++) await esperar();
    expect(h.sumar).toHaveBeenCalledTimes(1);
  });

  it("con el cambio de modo cerrado, el aviso va solo: Sortear en Prueba no se muestra (nunca gris)", async () => {
    h.puede = false;
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).toBe("Tu sorteo tiene 5 premios y te quedan 3.");
    expect(document.getElementById("cupo-premios-prueba")).toBeNull();
  });

  it("si los sorteos alcanzan, o se vuelve al sello de ahora, el aviso se va", async () => {
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).not.toBeNull();
    anotarSellosDeAUno([1, 1, 1]);
    expect(texto("cupo-premios")).toBeNull();
    expect((document.getElementById("cupo-premios-prueba") as HTMLElement).style.display).toBe("none");
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    anotarSellosDeAUno(null);
    expect(texto("cupo-premios")).toBeNull();
  });

  it("con la lista sellada, el aviso no sale", async () => {
    h.estados = [portero(3)];
    iniciarCupo();
    await esperar();
    app.frozen = { names: ["a", "b"], listHash: "x", ts: 0, at: "-", prize: "", round: 1 } as never;
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).toBeNull();
  });

  it("con una billetera propia no hay ninguna línea", async () => {
    h.sesion = { kind: "external", address: CUENTA, aMano: true };
    iniciarCupo();
    await esperar();
    sesionEvento();
    await esperar();
    expect(texto("cupo-linea")).toBeNull();
    expect(document.getElementById("cupo-uso")).toBeNull();
  });
});

describe("«Recibirlos» en la línea del cupo", () => {
  it("con cero sorteos y el regalo listo: la línea lo ofrece, con «Recibirlos» al lado", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 3 sorteos gratis.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
    expect(document.getElementById("cupo-linea")?.nextElementSibling?.id).toBe("cupo-recibir");
    expect(texto("cupo-sumar")).toBeNull();
  });

  it("en inglés", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    setLang("en");
    expect(texto("cupo-linea")).toBe("Your 3 free Live draws are ready.");
    expect(texto("cupo-recibir")).toBe("Get them");
    setLang("es");
  });

  it("se pregunta una sola vez por sesión, por más que la línea se vuelva a pintar", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(1);
    // Las líneas de las pruebas de antes siguen oyendo la página: con el primer aviso, cada una pregunta una vez.
    const cero = (): void => {
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(0) } }));
    };
    cero();
    await esperar();
    const despues = h.preguntasDelRegalo;
    ganan(2);
    cero();
    cero();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(despues);
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 3 sorteos gratis.");
  });

  it("con sorteos que quedan no se pregunta nada", async () => {
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(0);
    expect(document.getElementById("cupo-recibir")).toBeNull();
  });

  it("sin el regalo (el servicio de antes), con cero la línea de siempre y sin «Recibirlos»", async () => {
    h.estados = [portero(0)];
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(1);
    expect(texto("cupo-linea")).toBe("Se te acabaron los sorteos oficiales. Usá otro cupón o seguí gratis en Prueba.");
    expect(document.getElementById("cupo-recibir")).toBeNull();
  });

  it("con el cobro por uso apagado no se pregunta por el regalo", async () => {
    h.cobro = false;
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(0);
  });

  it("«Recibirlos» lo pide una vez, vuelve a preguntar el cupo y la línea dice lo que quedó", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    h.estados = [portero(3)];
    const antes = h.consultas;
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(h.recibidos).toBe(1);
    expect(h.consultas).toBe(antes + 1);
    expect(texto("cupo-linea")).toBe("Te quedan 3 sorteos oficiales. Vencen el 14 de enero.");
    expect(texto("cupo-recibir")).toBeNull();
  });

  it("si no se supo cómo salió, la línea lo dice y «Recibirlos» queda para probar de nuevo", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    h.recibe = "error";
    iniciarCupo();
    await esperar();
    await esperar();
    h.estados = [portero(0)];
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(h.recibidos).toBe(1);
    expect(texto("cupo-linea")).toBe("No se pudieron recibir tus sorteos gratis, probá de nuevo.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
    h.recibe = "dado";
    h.estados = [portero(3)];
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(h.recibidos).toBe(2);
    expect(texto("cupo-linea")).toBe("Te quedan 3 sorteos oficiales. Vencen el 14 de enero.");
    expect(texto("cupo-recibir")).toBeNull();
  });

  it("con el regalo a la vista, el aviso de premios se calla: una sola acción, «Recibirlos»; al llegar, el aviso vuelve", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    iniciarCupo();
    await esperar();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-recibir")).toBe("Recibirlos");
    expect(texto("cupo-premios")).toBeNull();
    expect(texto("cupo-premios-prueba")).toBeNull();
    expect(texto("cupo-sumar")).toBeNull();
    h.estados = [portero(3)];
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(texto("cupo-recibir")).toBeNull();
    expect(texto("cupo-premios")).toBe("Tu sorteo tiene 5 premios y te quedan 3.");
    expect(texto("cupo-premios-prueba")).toBe("Sortear en Prueba");
  });

  it.each(["lleno", "ya", "lleno-con-sorteos", "ya-con-sorteos"] as const)(
    "sin el gratis por mes, si Recibirlos contesta %s no se suma ninguna línea: la de cero, como siempre",
    async (recibe) => {
      h.estados = [portero(0)];
      h.regalo = 3;
      h.recibe = recibe;
      iniciarCupo();
      await esperar();
      await esperar();
      h.estados = [portero(0)];
      (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
      await esperar();
      await esperar();
      await esperar();
      expect(texto("cupo-linea")).toBe("Se te acabaron los sorteos oficiales. Usá otro cupón o seguí gratis en Prueba.");
      expect(document.getElementById("cupo-regalo")).toBeNull();
      expect(texto("cupo-recibir")).toBeNull();
    },
  );

  it("si el servidor contestó sin sorteos, no se ofrece más y la línea vuelve a la de cero", async () => {
    h.estados = [portero(0)];
    h.regalo = 3;
    h.recibe = "sin-sorteos";
    iniciarCupo();
    await esperar();
    await esperar();
    h.estados = [portero(0)];
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(texto("cupo-linea")).toBe("Se te acabaron los sorteos oficiales. Usá otro cupón o seguí gratis en Prueba.");
    expect(texto("cupo-recibir")).toBeNull();
  });
});

describe("el botón Recibirlos con el gratis por mes (VITE_GRATIS_MES=1)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  /** Los módulos otra vez, con la compuerta prendida: el diccionario se arma al importarlo. */
  const conGratisMes = async (): Promise<void> => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.resetModules();
    ({ app } = await import("../state"));
    ({ iniciarCupo, anotarSellosDeAUno } = await import("./cupo-patrocinio"));
    app.frozen = null;
  };

  // Los del mes se pierden si no se piden en su mes: con sorteos de un cupón o de una compra también se ofrecen. Sin nada más que
  // decir, el ofrecimiento ocupa el lugar de la línea, y si la línea dice algo, va debajo.
  it.each([13, 3])("con %i sorteos y los de este mes sin recibir, los ofrece en lugar de la línea, con Recibirlos", async (n) => {
    await conGratisMes();
    h.estados = [portero(n)];
    h.regalo = 5;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(1);
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-regalo")).toBeNull();
    expect(texto("cupo-recibir")).toBe("Recibirlos");
    expect(document.getElementById("cupo-linea")?.classList.contains("cupo-linea--cero")).toBe(false);
  });

  it("con un sorteo la línea sigue diciendo cuántos quedan, y el ofrecimiento va debajo con Recibirlos", async () => {
    await conGratisMes();
    h.estados = [portero(1)];
    h.regalo = 5;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-linea")).toBe("Te queda 1 sorteo oficial. Vence el 14 de enero.");
    expect(texto("cupo-regalo")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
    expect(document.getElementById("cupo-regalo")?.nextElementSibling?.id).toBe("cupo-recibir");
  });

  it("con sorteos que no alcanzan para los premios de a uno, el aviso sigue a la vista junto al ofrecimiento", async () => {
    await conGratisMes();
    h.estados = [portero(3)];
    h.regalo = 5;
    iniciarCupo();
    await esperar();
    await esperar();
    anotarSellosDeAUno([1, 1, 1, 1, 1]);
    expect(texto("cupo-premios")).toBe("Tu sorteo tiene 5 premios y te quedan 3.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
  });

  it("con un sorteo y la venta abierta, Sumar sorteos va junto a la línea; con dos no hay ninguno de los dos", async () => {
    await conGratisMes();
    h.pago = true;
    h.paquetes = [{ id: "p10", usdc: "9", sorteos: 10, dias: 365 }];
    h.estados = [portero(1)];
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-linea")).toBe("Te queda 1 sorteo oficial. Vence el 14 de enero.");
    expect(texto("cupo-sumar")).toBe("Sumar sorteos");
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(2) } }));
    expect(texto("cupo-linea")).toBeNull();
    expect(texto("cupo-sumar")).toBeNull();
  });

  it("con cero sorteos, como siempre: el ofrecimiento va en lugar de la línea, sin línea aparte", async () => {
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = 5;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-regalo")).toBeNull();
    expect(document.getElementById("cupo-linea")?.nextElementSibling?.id).toBe("cupo-recibir");
  });

  it("si cambia el mes de Bolivia con la página abierta, la próxima vez que se pinta se vuelve a preguntar", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:00:00.000Z"));
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = null;
    iniciarCupo();
    await esperar();
    await esperar();
    const antes = h.preguntasDelRegalo;
    expect(antes).toBeGreaterThanOrEqual(1);
    expect(texto("cupo-recibir")).toBeNull();
    // En el mismo mes, pintar otra vez no pregunta.
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(0) } }));
    await esperar();
    const mismoMes = h.preguntasDelRegalo;
    // Pasado el 30 de noviembre a las 00:00 de La Paz, el servicio ya cuenta diciembre: lo sabido de noviembre ya no vale.
    vi.setSystemTime(new Date("2026-11-30T04:00:01.000Z"));
    h.regalo = 5;
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(0) } }));
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBeGreaterThan(mismoMes);
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
  });

  it.each([
    ["lleno", "Ahora no hay sorteos gratis para dar."],
    ["ya", "Los sorteos gratis de este mes ya los recibiste."],
    ["lleno-con-sorteos", "Ahora no hay sorteos gratis para dar."],
    ["ya-con-sorteos", "Los sorteos gratis de este mes ya los recibiste."],
  ] as const)("si Recibirlos contesta %s, la línea lo dice y deja de ofrecerlo", async (recibe, dice) => {
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = 5;
    iniciarCupo();
    await esperar();
    await esperar();
    h.recibe = recibe;
    h.estados = [portero(0)];
    (document.getElementById("cupo-recibir") as HTMLButtonElement).click();
    await esperar();
    await esperar();
    await esperar();
    expect(h.recibidos).toBe(1);
    expect(texto("cupo-linea")).toBe("Se te acabaron los sorteos oficiales. Usá otro cupón o seguí gratis en Prueba.");
    expect(texto("cupo-regalo")).toBe(dice);
    expect(texto("cupo-recibir")).toBeNull();
    // Al volver a pintar sigue igual, sin volver a preguntar.
    const preguntas = h.preguntasDelRegalo;
    ganan(2);
    await esperar();
    expect(texto("cupo-regalo")).toBe(dice);
    expect(texto("cupo-recibir")).toBeNull();
    expect(h.preguntasDelRegalo).toBe(preguntas);
  });

  it("con la pestaña abierta en el cambio de mes, al volver a ella se pregunta otra vez y aparece Recibirlos", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:00:00.000Z"));
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = null;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-recibir")).toBeNull();
    const antes = h.preguntasDelRegalo;
    vi.setSystemTime(new Date("2026-11-30T04:00:01.000Z"));
    h.regalo = 5;
    document.dispatchEvent(new Event("visibilitychange"));
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBeGreaterThan(antes);
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
  });

  it("con el reloj del aparato adelantado, lo leído vale hasta el fin del mes del servidor y después se pregunta otra vez", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Para el aparato ya es diciembre, para el servidor faltan 2 segundos de noviembre.
    const ahora = Date.parse("2026-12-01T04:00:01.000Z");
    vi.setSystemTime(new Date(ahora));
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = null;
    h.hasta = ahora + 2_000;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(texto("cupo-recibir")).toBeNull();
    const antes = h.preguntasDelRegalo;
    // Vencido el plazo del servidor, ya es diciembre para él: se pregunta y aparece Recibirlos.
    vi.setSystemTime(new Date(ahora + 3_000));
    h.regalo = 5;
    h.hasta = Date.parse("2027-01-01T04:00:00.000Z");
    document.dispatchEvent(new Event("visibilitychange"));
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBeGreaterThan(antes);
    expect(texto("cupo-linea")).toBe("Ya podés recibir tus 5 sorteos gratis de este mes.");
    expect(texto("cupo-recibir")).toBe("Recibirlos");
  });

  it("si ya recibió los de este mes, la línea de siempre y sin el botón Recibirlos", async () => {
    await conGratisMes();
    h.estados = [portero(0)];
    h.regalo = null;
    iniciarCupo();
    await esperar();
    await esperar();
    expect(h.preguntasDelRegalo).toBe(1);
    expect(texto("cupo-linea")).not.toBeNull();
    expect(texto("cupo-linea")).not.toContain("Ya podés recibir");
    expect(document.getElementById("cupo-recibir")).toBeNull();
  });
});

describe("con el ingreso propio (#557)", () => {
  it("la sesión propia no es una cuenta del proveedor: no se le pregunta al portero y la línea no sale", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      h.sesion = { kind: "external", address: `tk:${"a".repeat(64)}`, label: "Tinkazo", aMano: false } as unknown as typeof h.sesion;
      h.estados = [portero(0)];
      iniciarCupo();
      await esperar();
      sesionEvento();
      await esperar();
      expect(h.consultas).toBe(0);
      expect(texto("cupo-linea")).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("contando el evento entero como uno", () => {
  const H = 3_600_000;
  /** Lo del evento, ya leído: con uno abierto donde entran hasta 40 premios más, o ninguno. */
  const conEvento = (quedan: number, o: { prendida?: boolean; abierto?: boolean; cortesia?: number; lugar?: boolean; vence?: number; tope?: { quedan: number; max: number; vuelve: number | null; deRegalo?: true; crece?: true }; caben?: number | null } = {}): EstadoDelPatrocinio => {
    const e = portero(quedan) as Extract<EstadoDelPatrocinio, { rige: "portero" }>;
    const evento = {
      prendida: o.prendida ?? true,
      horas: 12,
      tandas: 2,
      premios: 50,
      abierto: o.abierto ? { termina: Date.now() + 5 * H, lleva: 1, quedan: 1 } : null,
      usa: [...(o.abierto ? [{ hasta: 40, usa: 0 }] : []), { hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }],
      cortesia: o.cortesia ?? 0,
      lugar: o.lugar ?? true,
      ...(o.caben === undefined ? {} : { caben: o.caben }),
      tope: o.tope ?? { quedan: 9, max: 12, vuelve: null },
    };
    return { ...e, oficial: { ...e.oficial, acceso: true, sorteos: { quedan, proximoVence: o.vence ? { fecha: o.vence, cuantos: 3 } : null }, evento } } as EstadoDelPatrocinio;
  };
  const corta = (): string | undefined => document.getElementById("cupo-linea")?.dataset.corta;
  const arrancar = async (e: EstadoDelPatrocinio): Promise<void> => {
    h.estados = [e, e, e];
    iniciarCupo();
    await esperar();
  };

  it("dice antes del toque si abre uno, si entra en el de hoy o si abre otro, y cambia con cuántos ganan", async () => {
    await arrancar(conEvento(5));
    expect([texto("cupo-linea"), corta()]).toEqual(["Este evento usa 1 de los 5 que te quedan. Entran hasta 2 sorteos en 12 horas.", "Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas"]);
    ganan(60);
    expect(texto("cupo-linea")).toBe("Con más de 50 premios, este evento usa 2 de los 5 que te quedan. Entran hasta 2 sorteos en 12 horas.");
    expect(texto("cupo-uso")).toBeNull();
    setLang("en");
    ganan(1);
    expect(texto("cupo-linea")).toBe("This event uses 1 of the 5 you have left. It fits up to 2 draws in 12 hours.");
  });

  it("con el último ya abierto dice que entra sin gastar, y no manda a sumar", async () => {
    h.pago = true;
    h.paquetes = [{ id: "sorteo", usdc: "0.5", sorteos: 1, dias: 365 }];
    await arrancar(conEvento(0, { abierto: true }));
    expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    expect(document.getElementById("cupo-linea")?.classList.contains("cupo-linea--cero")).toBe(false);
    expect(texto("cupo-sumar")).toBeNull();
    // Y si lo que arma no entra, lo dice ahí, con Sumar eventos al lado.
    ganan(45);
    expect(texto("cupo-linea")).toBe("Se te acabaron los eventos. Usá un cupón o sumá más.");
    expect(texto("cupo-sumar")).toBe("Sumar eventos");
  });

  it("con uno y más de 50 premios dice que pide 2 y, sin nada que sumar, deja Sortear en Prueba al lado", async () => {
    const enPrueba = (): HTMLElement | null => document.getElementById("cupo-premios-prueba");
    await arrancar(conEvento(1));
    expect(enPrueba()?.style.display ?? "none").toBe("none");
    ganan(60);
    expect([texto("cupo-linea"), corta()]).toEqual(["Con más de 50 premios, este sorteo usa 2 eventos y te queda 1.", "Usa 2 eventos y te queda 1"]);
    expect(texto("cupo-sumar")).toBeNull();
    expect([enPrueba()?.textContent, enPrueba()?.style.display]).toEqual(["Sortear en Prueba", ""]);
    enPrueba()?.click();
    expect(h.practicar).toHaveBeenCalledTimes(1);
    // Vuelve a alcanzar: la salida se va.
    ganan(1);
    expect(enPrueba()?.style.display).toBe("none");
  });

  it("con Sumar eventos al lado, el botón dice lo que usa y cuántos entran queda a la vista en la línea, aparte", async () => {
    h.pago = true;
    h.paquetes = [{ id: "sorteo", usdc: "0.5", sorteos: 1, dias: 365 }];
    await arrancar(conEvento(1));
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    const sumar = document.getElementById("cupo-sumar") as HTMLElement;
    expect(sumar.textContent).toBe("Sumar eventos");
    expect(sumar.dataset.corta).toBe("Usa tu último evento");
    expect(linea.dataset.caben).toBe("Entran hasta 2 sorteos en 12 horas");
    // Si no hay nada que decir de cuántos entran, la línea vuelve a ir entera adentro del botón.
    ganan(60);
    expect(sumar.dataset.corta).toBe("Usa 2 eventos y te queda 1");
    expect(linea.dataset.caben).toBeUndefined();
    // Sin el botón, la línea dice las dos cosas.
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: conEvento(5) } }));
    ganan(1);
    expect(sumar.style.display).toBe("none");
    expect(linea.dataset.caben).toBeUndefined();
    expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas");
  });

  it("con el ingreso propio, si la tecla lleva a sellar con otra cuenta no promete cuántos entran, y al volver a la llave lo dice", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    try {
      const propia = `tk:${"a".repeat(64)}`;
      h.sesion = { kind: "external", address: propia, label: "Tinkazo", aMano: false } as unknown as typeof h.sesion;
      const tecla = document.createElement("button");
      tecla.id = "btn-freeze";
      tecla.dataset.momento = "proveedor";
      document.body.append(tecla);
      const evento = (conEvento(5) as unknown as { oficial: { evento: import("../evento-cuenta").EventoDeHoy } }).oficial.evento;
      (await import("../ingreso/tecla")).anotarDelMomento({ de: propia, quedan: 5, evento: { ...evento, tandas: 8 }, leida: true });
      iniciarCupo();
      await esperar();
      expect(corta()).toBe("Usa 1 de 5 eventos");
      tecla.dataset.momento = "campana";
      await esperar();
      expect(corta()).toBe("Usa 1 de 5 eventos");
      // Preparó el aparato: la tecla dice Sellar y la línea se entera por ella.
      delete tecla.dataset.momento;
      await esperar();
      expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 8 sorteos en 12 horas");
      tecla.dataset.momento = "proveedor";
      await esperar();
      expect(corta()).toBe("Usa 1 de 5 eventos");
    } finally {
      (network as { name: string }).name = antes;
      vi.unstubAllEnvs();
    }
  });

  it("si hay algo que sumar, la salida es esa y no dos", async () => {
    h.pago = true;
    h.paquetes = [{ id: "sorteo", usdc: "0.5", sorteos: 1, dias: 365 }];
    await arrancar(conEvento(1));
    ganan(60);
    expect(texto("cupo-sumar")).toBe("Sumar eventos");
    expect(document.getElementById("cupo-premios-prueba")?.style.display ?? "none").toBe("none");
  });

  it("la primera noche sin llave, con un evento y tres premios: que entran 2 se lee antes del primero, y no después del segundo", async () => {
    await arrancar(conEvento(1));
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    expect(corta()).toBe("Usa tu último evento. Entran hasta 2 sorteos en 12 horas");
    // En la mesa por momentos la ficha del modo dice lo que usa, y la línea se ve con lo demás.
    expect(linea.dataset.vence).toBe("Entran hasta 2 sorteos en 12 horas");
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: conEvento(0, { abierto: true }) } }));
    expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    expect(texto("cupo-linea")).toBe("Este sorteo entra en tu evento de hoy. No gasta otro. Es el último que entra.");
    expect(linea.dataset.vence).toBe("Es el último que entra");
  });

  it("al cambiar cuántos ganan, la tecla se vuelve a escribir si el sorteo deja de alcanzar o vuelve a alcanzar, y si no, no", async () => {
    await arrancar(conEvento(1));
    const laTecla = vi.fn();
    document.addEventListener(AVISO_CAMBIO_SOLO, laTecla);
    try {
      ganan(40);
      expect(laTecla).not.toHaveBeenCalled();
      ganan(60);
      expect(laTecla).toHaveBeenCalledTimes(1);
      ganan(70);
      expect(laTecla).toHaveBeenCalledTimes(1);
      ganan(1);
      expect(laTecla).toHaveBeenCalledTimes(2);
    } finally {
      document.removeEventListener(AVISO_CAMBIO_SOLO, laTecla);
    }
  });

  it("con la regla recién apagada habla de sorteos, y solo lo que entra en el evento de hoy lo dice", async () => {
    await arrancar(conEvento(1, { prendida: false, abierto: true }));
    expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    ganan(45);
    expect(texto("cupo-linea")).toMatch(/^Te queda 1 sorteo oficial\./);
  });

  it("cuando se cierra el evento de hoy, lo vuelve a decir sola", async () => {
    const e = conEvento(5, { abierto: true });
    const laTecla = vi.fn();
    document.addEventListener(AVISO_CAMBIO_SOLO, laTecla);
    vi.useFakeTimers();
    try {
      h.estados = [e, e, e];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(0);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
      expect(laTecla).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5 * H);
      expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas");
      // Y la tecla se entera una vez: no queda diciendo lo de antes.
      expect(laTecla).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener(AVISO_CAMBIO_SOLO, laTecla);
      vi.useRealTimers();
    }
  });

  /** Lo que dice el servicio de un evento al que le faltan 5 horas y 10 minutos: primero redondeado, y al minuto en su último rato. */
  const conElFinalRedondeado = (): EstadoDelPatrocinio[] => {
    const [redondo, justo] = [conEvento(5, { abierto: true }), conEvento(5, { abierto: true })] as Array<Extract<EstadoDelPatrocinio, { rige: "portero" }>>;
    const abierto = justo?.oficial?.evento?.abierto;
    if (!redondo || !abierto) throw new Error("sin evento");
    abierto.termina += 10 * 60_000;
    return [redondo, justo as EstadoDelPatrocinio];
  };
  const MIN = 60_000;

  it("un cuarto de hora antes del final que le dijeron vuelve a preguntar, y desde ahí dice cuándo cierra de verdad", async () => {
    vi.useFakeTimers();
    try {
      const [redondo, justo] = conElFinalRedondeado();
      h.estados = [redondo, justo, justo, justo];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(5 * H - 16 * MIN);
      expect(h.consultas).toBe(1);
      await vi.advanceTimersByTimeAsync(2 * MIN);
      expect(h.consultas).toBe(2);
      // Ya pasó el final redondeado, y sigue entrando hasta el de verdad.
      await vi.advanceTimersByTimeAsync(18 * MIN);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
      await vi.advanceTimersByTimeAsync(4 * MIN);
      expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas");
      expect(h.consultas).toBeLessThanOrEqual(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si a esa hora el servicio no contesta, vuelve a probar a los dos minutos hasta saberlo", async () => {
    vi.useFakeTimers();
    try {
      const [redondo, justo] = conElFinalRedondeado();
      const mudo = { rige: "cerrado", motivo: "sin-respuesta" };
      h.estados = [redondo, mudo, mudo, justo, justo, justo];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(5 * H - 14 * MIN);
      expect(h.consultas).toBe(2);
      await vi.advanceTimersByTimeAsync(5 * MIN);
      expect(h.consultas).toBe(4);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el aparato durmió y la página se pinta pasada esa hora, pregunta igual", async () => {
    vi.useFakeTimers();
    try {
      const [redondo, justo] = conElFinalRedondeado();
      h.estados = [redondo, justo, justo, justo];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(MIN);
      // El reloj avanza sin que corra ningún temporizador, como al despertar un celular, y algo vuelve a pintar antes. Se cambia cuántos
      // ganan y no se avisa a toda la página: las pruebas de antes dejaron ahí sus oyentes.
      vi.setSystemTime(Date.now() + 5 * H - 10 * MIN);
      ganan(2);
      expect(h.consultas).toBe(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(h.consultas).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el aparato despierta pasado el final redondeado, igual pregunta, y dice que todavía entra", async () => {
    vi.useFakeTimers();
    try {
      const [redondo, justo] = conElFinalRedondeado();
      h.estados = [redondo, justo];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(MIN);
      // Faltan 5 minutos para el de verdad, y el redondeado ya pasó.
      vi.setSystemTime(Date.now() + 5 * H + 4 * MIN);
      ganan(2);
      expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(h.consultas).toBe(2);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    } finally {
      vi.useRealTimers();
    }
  });

  it("mientras el servicio no contesta a esa pregunta, la línea del evento sigue a la vista, también con el aviso que le llega a toda la página", async () => {
    vi.useFakeTimers();
    try {
      const [redondo] = conElFinalRedondeado();
      const mudo = { rige: "cerrado", motivo: "sin-respuesta" };
      h.estados = [redondo, mudo];
      h.avisa = true;
      // Otra cuenta: las pruebas de antes dejaron en la página sus oyentes de la de siempre.
      h.sesion = { kind: "external", address: `G${"A".repeat(55)}` };
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(5 * H - 14 * MIN);
      expect(h.consultas).toBe(2);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
      // Volver a pintar no lo hace preguntar antes de los dos minutos.
      ganan(2);
      await vi.advanceTimersByTimeAsync(MIN / 2);
      expect(h.consultas).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("desde el toque de Sellar no pregunta de fondo, y lo que venía en camino no cambia la línea", async () => {
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    vi.useFakeTimers();
    try {
      const [redondo, justo] = conElFinalRedondeado();
      h.estados = [redondo, justo];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(5 * H - 16 * MIN);
      marcarTocoSellar(true);
      await vi.advanceTimersByTimeAsync(5 * MIN);
      expect(h.consultas).toBe(1);
      // El sello no salió: a los dos minutos pregunta.
      marcarTocoSellar(false);
      await vi.advanceTimersByTimeAsync(3 * MIN);
      expect(h.consultas).toBe(2);
    } finally {
      marcarTocoSellar(false);
      vi.useRealTimers();
    }
  });

  it("si Sellar se toca con la pregunta en camino, la respuesta no cambia la línea hasta después", async () => {
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    vi.useFakeTimers();
    try {
      const [redondo] = conElFinalRedondeado();
      h.estados = [redondo, conEvento(0)];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(5 * H - 16 * MIN);
      h.antesDeContestar = () => marcarTocoSellar(true);
      await vi.advanceTimersByTimeAsync(2 * MIN);
      expect(h.consultas).toBe(2);
      expect(corta()).toBe("Entra en tu evento de hoy. Es el último que entra");
    } finally {
      marcarTocoSellar(false);
      vi.useRealTimers();
    }
  });

  it("con el tope de los sorteos gratis vuelve a preguntar cada dos minutos, porque se puede levantar antes, y con el de todos no", async () => {
    for (const deRegalo of [true, false]) {
      vi.useFakeTimers();
      try {
        const lleno = conEvento(5, { tope: { quedan: 0, max: deRegalo ? 8 : 12, vuelve: Date.now() + 26 * H, ...(deRegalo ? { deRegalo: true as const } : {}) } });
        h.estados = [lleno, conEvento(5)];
        h.consultas = 0;
        document.body.innerHTML = '<input id="nw" value="1" /><p id="cupo-linea" style="display:none"></p><div id="names"></div>';
        h.sesion = { kind: "external", address: CUENTA };
        iniciarCupo();
        await vi.advanceTimersByTimeAsync(5 * MIN);
        expect(corta(), String(deRegalo)).toMatch(deRegalo ? /^Usa 1 de 5 eventos/ : /^Podés sellar /);
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it("si puede sellar pero el lugar no está apartado, vuelve a preguntar: que se lo llevaron se sabe antes del toque", async () => {
    const casos: Array<[string, EstadoDelPatrocinio, EstadoDelPatrocinio, RegExp]> = [
      ["el tope", conEvento(5, { tope: { quedan: 1, max: 12, vuelve: null, deRegalo: true, crece: true } }), conEvento(5, { tope: { quedan: 0, max: 8, vuelve: Date.now() + 26 * H, deRegalo: true } }), /^Podés sellar /],
      ["la bolsa", conEvento(5, { caben: null }), conEvento(5, { lugar: false }), /^Ahora no entra/],
    ];
    for (const [que, antes, despues, dice] of casos) {
      vi.useFakeTimers();
      try {
        h.estados = [antes, despues];
        h.opciones = [];
        document.body.innerHTML = '<input id="nw" value="1" /><p id="cupo-linea" style="display:none"></p><div id="names"></div>';
        iniciarCupo();
        await vi.advanceTimersByTimeAsync(MIN);
        // No dice cuántos ni que es el último: no lo sabe.
        expect(corta(), que).toBe("Usa 1 de 5 eventos");
        await vi.advanceTimersByTimeAsync(2 * MIN);
        expect(corta(), que).toMatch(dice);
        // Esa pregunta no la pidió nadie: si no se contesta, nada se entera.
        expect(h.opciones.slice(0, 2), que).toEqual([{ forzar: false }, { forzar: true, callada: true }]);
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it("con el tope de la persona dice cuándo vuelve, con Sortear en Prueba al lado", async () => {
    await arrancar(conEvento(5, { tope: { quedan: 0, max: 12, vuelve: Date.now() + 26 * H } }));
    expect(texto("cupo-linea")).toMatch(/^Llegaste al tope de 12 sorteos\. Podés volver a sellar (mañana a las|el) /);
    expect(corta()).toMatch(/^Podés sellar (mañana a las|el) /);
    expect(document.getElementById("cupo-premios-prueba")?.style.display).toBe("");
  });

  it("junto a Siguiente premio dice si el que sigue entra", async () => {
    await arrancar(conEvento(4, { abierto: true }));
    app.frozen = {} as never;
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: conEvento(4, { abierto: true }) } }));
    await esperar();
    expect(texto("cupo-siguiente")).toBe("El premio que sigue entra en tu evento de hoy. No gasta otro. Es el último que entra.");
    app.frozen = null;
  });

  it("con premios del mismo sello por mostrar no dice que el que sigue abre otro evento: lo dice al mostrarse el último", async () => {
    const boton = document.createElement("button");
    boton.id = "btn-again-sin";
    boton.className = "primary";
    document.getElementById("again-acciones")?.append(boton);
    await arrancar(conEvento(4));
    app.frozen = {} as never;
    app.drawn = { winners: [1, 0, 2], revelados: 1 } as never;
    const llega = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: conEvento(4) } }));
    llega();
    expect(texto("cupo-siguiente")).toBeNull();
    (app.drawn as unknown as { revelados: number }).revelados = 2;
    llega();
    expect(texto("cupo-siguiente")).toBeNull();
    // El último a la vista: el botón pasa a ser Otro sorteo, y la línea se entera por él, sin otra lectura.
    (app.drawn as unknown as { revelados: number }).revelados = 3;
    boton.className = "ghost";
    await esperar();
    expect(texto("cupo-siguiente")).toBe("El premio que sigue abre otro evento. Te quedan 4.");
    // En un Amigo secreto ese botón no está: no sigue ningún premio.
    boton.style.display = "none";
    await esperar();
    expect(texto("cupo-siguiente")).toBeNull();
    app.frozen = null;
    app.drawn = null;
  });

  it("con varios por vencer esta semana, lo que se ve dice siempre cuándo vencen: solo eso si abre uno, y junto a lo que hace si usa 2, entra en el de hoy o abre otro", async () => {
    const vence = Date.now() + 3 * 24 * H;
    await arrancar(conEvento(5, { vence }));
    expect(corta()).toMatch(/^3 vencen el [^.]+\. Entran hasta 2 sorteos en 12 horas$/);
    expect(texto("cupo-linea")).toMatch(/^Este evento usa 1 de los 5 que te quedan\. Entran hasta 2 sorteos en 12 horas\. 3 vencen el .*\.$/);
    const linea = document.getElementById("cupo-linea") as HTMLElement;
    // Lo mismo para la mesa por momentos, donde la ficha del modo ya dice qué hace el sorteo.
    expect(linea.dataset.vence).toBe(corta());
    ganan(60);
    expect(corta()).toMatch(/^3 vencen el [^.]+\. Usa 2 de 5 eventos\. Entran hasta 2 sorteos en 12 horas$/);
    expect(linea.dataset.vence).toMatch(/^3 vencen el [^.]+\. Entran hasta 2 sorteos en 12 horas$/);
    ganan(1);
    const llega = (e: EstadoDelPatrocinio): void => void document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: e } }));
    llega(conEvento(5, { vence, abierto: true }));
    // Entra sin gastar, así que cuántos quedan no se ve en otro lado: se dicen los dos datos.
    expect(corta()).toMatch(/^Entra en tu evento de hoy\. Quedan 5 eventos\. 3 vencen el [^.]+\. Es el último que entra$/);
    expect(texto("cupo-linea")).toMatch(/^Este sorteo entra en tu evento de hoy\. No gasta otro\. Es el último que entra\. Quedan 5 eventos\. 3 vencen el [^.]+\.$/);
    expect(linea.dataset.vence).toMatch(/^Quedan 5 eventos\. 3 vencen el [^.]+\. Es el último que entra$/);
    ganan(45);
    expect(corta()).toMatch(/^3 vencen el [^.]+\. Abre otro evento, quedan 4\. Entran hasta 2 sorteos en 12 horas$/);
    ganan(1);
    llega(conEvento(1, { vence }));
    expect(corta()).toBe("Usa tu último evento. Entran hasta 2 sorteos en 12 horas");
    expect(linea.dataset.vence).toBe("Entran hasta 2 sorteos en 12 horas");
    llega(conEvento(5, { vence: Date.now() + 30 * 24 * H }));
    expect(corta()).toBe("Usa 1 de 5 eventos. Entran hasta 2 sorteos en 12 horas");
  });

  it("sin lugar hoy en el servicio lo dice antes del toque, con Sortear en Prueba al lado y sin ofrecer sumar", async () => {
    h.pago = true;
    h.paquetes = [{ id: "sorteo", usdc: "0.5", sorteos: 1, dias: 365 }];
    await arrancar(conEvento(1, { lugar: false }));
    expect(corta()).toBe("Ahora no entra, probá más tarde");
    expect(texto("cupo-sumar")).toBeNull();
    expect(document.getElementById("cupo-premios-prueba")?.style.display).toBe("");
  });

  it("mientras el servicio no tiene lugar vuelve a preguntar sola, y al volver a tenerlo la tecla se entera", async () => {
    const [sin, con] = [conEvento(1, { lugar: false }), conEvento(1)];
    vi.useFakeTimers();
    try {
      h.estados = [sin, sin, con, con, con];
      iniciarCupo();
      await vi.advanceTimersByTimeAsync(0);
      expect(corta()).toBe("Ahora no entra, probá más tarde");
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      expect(corta()).toBe("Usa tu último evento. Entran hasta 2 sorteos en 12 horas");
      // Con lugar ya no pregunta más.
      const quedan = h.estados.length;
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      expect(h.estados.length).toBe(quedan);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el servicio deja de contar así, la página vuelve a lo de siempre", async () => {
    await arrancar(conEvento(1));
    expect(corta()).toBe("Usa tu último evento. Entran hasta 2 sorteos en 12 horas");
    document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: CUENTA, estado: portero(1) } }));
    expect([texto("cupo-linea"), corta()]).toEqual(["Te queda 1 sorteo oficial. Vencen el 14 de enero.".replace("Vencen", "Vence"), "Queda 1 sorteo"]);
  });
});
