// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Invitar a mirar: el QR del evento en grande y Mandar al grupo en un toque, sin esperar nada dentro del toque. */
const h = vi.hoisted(() => ({ enlace: null as string | null, sePuede: true, hoyNo: false, tarda: null as Promise<void> | null, atrasados: false, otro: false, pedir: vi.fn(), terminar: vi.fn(), mandar: vi.fn(), copiar: vi.fn(), pintar: vi.fn(), lista: vi.fn() }));
vi.mock("./sala", () => ({
  CAMBIO_EL_ENLACE: "tinkazo:juntos-enlace",
  CAMBIO_EL_AVISO: "tinkazo:juntos-aviso",
  vanAtrasados: () => h.atrasados,
  hoyYaNo: () => h.hoyNo,
  sePuedeSeguir: () => h.sePuede,
  hayQueMandarlo: () => h.otro,
  yaSeMando: () => {
    h.otro = false;
    document.dispatchEvent(new CustomEvent("tinkazo:juntos-aviso"));
  },
  enlaceDeLaNoche: () => h.enlace,
  terminarLaNoche: async () => h.terminar(),
  pedirElEnlace: async () => {
    h.pedir();
    await h.tarda;
    return h.enlace;
  },
}));
vi.mock("../ui/mandar", () => ({ mandarTexto: async (x: string) => h.mandar(x), copiarTexto: async (x: string) => h.copiar(x) }));
vi.mock("../ui/sala", () => ({ mostrarLista: async (desde: unknown) => h.lista(desde) }));
vi.mock("../ui/qr", () => ({ pintarQr: async (_img: unknown, url: string, lado: number) => (h.pintar(url, lado), true) }));

const n = vi.hoisted(() => ({ url: null as string | null, puestas: 0, quitadas: 0, eligiendo: false, sePodiaMandar: false }));
vi.mock("../nombre/en-la-noche", () => ({
  ponerEnInvitar: (lugar: Element) => {
    n.puestas++;
    n.sePodiaMandar = !document.querySelector<HTMLButtonElement>("[data-mandar]")?.disabled;
    const boton = document.createElement("button");
    boton.dataset.nomPoner = "";
    lugar.append(boton);
    return { url: () => n.url, controles: () => [boton], eligiendo: () => n.eligiendo, quitar: () => n.quitadas++ };
  },
}));

import { invitarAMirar, ladoDelQrDeInvitar } from "./invitar";

const ENLACE = "https://tinkazo.example.org/c/Abcd1234#clave";
const $ = <T extends HTMLElement>(sel: string): T => {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

beforeEach(() => {
  document.body.innerHTML = `<button id="abre"></button>`;
  h.enlace = ENLACE;
  h.tarda = null;
  h.atrasados = false;
  h.sePuede = true;
  h.hoyNo = false;
  h.otro = false;
  for (const f of [h.pedir, h.terminar, h.mandar, h.copiar, h.pintar, h.lista]) f.mockReset();
  h.mandar.mockReturnValue("whatsapp");
  h.copiar.mockReturnValue(true);
});

describe("con el nombre del enlace prendido", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_NOMBRES", "1");
    Object.assign(n, { url: null, puestas: 0, quitadas: 0, eligiendo: false });
  });
  afterEach(() => void vi.unstubAllEnvs());

  it("Mandar y Copiar llevan la dirección con nombre en cuanto está, y el QR sigue con el enlace", async () => {
    await invitarAMirar($("#abre"));
    await vi.waitFor(() => expect(n.puestas).toBe(1));
    $("[data-mandar]").click();
    expect(h.mandar.mock.calls[0]?.[0]).toContain(ENLACE);
    n.url = "https://tinkazo.example.org/devfest";
    $("[data-mandar]").click();
    expect(h.mandar.mock.calls[1]?.[0]).toContain(n.url);
    expect(h.mandar.mock.calls[1]?.[0]).not.toContain(ENLACE);
    $("[data-copiar]").click();
    expect(h.copiar).toHaveBeenLastCalledWith(n.url);
    expect(h.pintar).toHaveBeenCalledWith(ENLACE, expect.any(Number));
    $("[data-cerrar]").click();
  });

  it("dice qué ve quien entra: con el nombre puesto, la lista no pasa para quien escribió la dirección", async () => {
    n.url = null;
    await invitarAMirar($("#abre"));
    await vi.waitFor(() => expect(n.puestas).toBe(1));
    expect($("[data-que-ven]").textContent).toBe("Quien entra ve la lista, también si la cambiás.");
    n.url = "https://tinkazo.example.org/devfest";
    document.dispatchEvent(new CustomEvent("tinkazo:nombre"));
    expect($("[data-que-ven]").textContent).toBe("Con el QR se ve la lista, también si la cambiás. Con la dirección, cada quien escribe su nombre para encontrarse.");
    $("[data-cerrar]").click();
  });

  it("el nombre ya está en su lugar cuando Mandar se puede tocar: los botones no se corren abajo del dedo", async () => {
    let sale: () => void = () => undefined;
    h.tarda = new Promise((r) => (sale = r));
    const abierta = invitarAMirar($("#abre"));
    // El lugar está reservado desde el primer momento, arriba de los botones.
    expect($(".nom-lugar").nextElementSibling).toBe($(".jv-invitar-acc"));
    expect($(".jv-invitar-qr").style.minWidth).toBe(`${ladoDelQrDeInvitar(innerWidth, innerHeight)}px`);
    await import("../nombre/en-la-noche");
    await Promise.resolve();
    expect(n.puestas).toBe(0);
    sale();
    await abierta;
    expect([n.puestas, n.sePodiaMandar]).toEqual([1, false]);
    expect($(".nom-lugar [data-nom-poner]")).toBeTruthy();
    $("[data-cerrar]").click();
  });

  it("el foco pasa también por el nombre, y al cerrar no queda nada mirando", async () => {
    await invitarAMirar($("#abre"));
    await vi.waitFor(() => expect(n.puestas).toBe(1));
    $("[data-nom-poner]").focus();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, cancelable: true }));
    expect(document.activeElement).toBe($("[data-terminar]"));
    dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.activeElement).toBe($("[data-nom-poner]"));
    // Mientras se elige, los de mandar no se ven y el foco no cae en ellos.
    n.eligiendo = true;
    dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.activeElement).toBe($("[data-nom-poner]"));
    $("[data-cerrar]").click();
    expect(n.quitadas).toBe(1);
  });
});

describe("invitar a mirar", () => {
  it("con la bandera apagada no hay nada del nombre", async () => {
    n.puestas = 0;
    await invitarAMirar($("#abre"));
    await Promise.resolve();
    expect(n.puestas).toBe(0);
    expect(document.querySelector(".nom-lugar")).toBeNull();
  });

  it("muestra el QR y manda el mensaje escrito con el enlace, en el mismo toque", async () => {
    await invitarAMirar($("#abre"));
    expect(h.pintar).toHaveBeenCalledWith(ENLACE, ladoDelQrDeInvitar(innerWidth, innerHeight));
    expect($<HTMLImageElement>(".jv-invitar img").hidden).toBe(false);
    $("[data-mandar]").click();
    expect(h.mandar).toHaveBeenCalledTimes(1);
    expect(h.mandar.mock.calls[0]?.[0]).toContain(ENLACE);
    await vi.waitFor(() => expect($("[data-mandar]").textContent).toBe("Enviado"));
  });

  it("no deja mandar hasta que el enlace está", async () => {
    const abierta = invitarAMirar();
    expect($<HTMLButtonElement>("[data-mandar]").disabled).toBe(true);
    await abierta;
    expect($<HTMLButtonElement>("[data-mandar]").disabled).toBe(false);
  });

  it("si el enlace no sale, lo dice y deja probar de nuevo", async () => {
    h.enlace = null;
    await invitarAMirar();
    expect($(".jv-invitar-estado").textContent).toContain("Revisá tu conexión");
    h.enlace = ENLACE;
    $(".jv-invitar-qr button").click();
    await vi.waitFor(() => expect($<HTMLButtonElement>("[data-mandar]").disabled).toBe(false));
    expect(h.pedir).toHaveBeenCalledTimes(2);
  });

  it("donde no se sigue en vivo lo dice, sin culpar a la conexión ni ofrecer probar de nuevo", async () => {
    h.enlace = null;
    h.sePuede = false;
    await invitarAMirar($("#abre"));
    expect($("h2").textContent).toBe("Este sorteo se mira en la pantalla grande, no en el celular.");
    expect($(".jv-invitar-estado").textContent).toBe("");
    expect(document.querySelector(".jv-invitar-qr button")).toBeNull();
    expect($("[data-mandar]").hidden && $("[data-copiar]").hidden).toBe(true);
    // El teclado no queda en un botón que no se ve.
    dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(document.activeElement).toBe($("[data-cerrar]"));
    // Y hay por dónde seguir: la lista en grande.
    $("[data-grande]").click();
    expect(document.querySelector(".jv-invitar")).toBeNull();
    await vi.waitFor(() => expect(h.lista).toHaveBeenCalledWith($("#abre")));
  });

  it("si el servicio no recibe más cambios por hoy, no promete que se ponen al día", async () => {
    h.atrasados = true;
    h.hoyNo = true;
    await invitarAMirar();
    expect($(".jv-invitar-aviso").textContent).toBe("Por hoy, los celulares ya no reciben más cambios. El sorteo sigue igual en esta pantalla.");
  });

  it("si no se puede mandar ni copiar, el enlace queda a la vista y elegido", async () => {
    h.mandar.mockReturnValue(null);
    await invitarAMirar();
    $("[data-mandar]").click();
    await vi.waitFor(() => expect($<HTMLInputElement>("input.sala-a-mano").value).toBe(ENLACE));
  });

  it("se termina con dos toques: el primero dice qué pasa", async () => {
    await invitarAMirar($("#abre"));
    $("[data-terminar]").click();
    expect(h.terminar).not.toHaveBeenCalled();
    expect($(".jv-invitar-fin").textContent).toContain("se borra la lista");
    $("[data-terminar]").click();
    expect(h.terminar).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".jv-invitar")).toBeNull();
  });

  it("recién nacido no ofrece terminarlo: todavía no hay nada que terminar", async () => {
    h.enlace = null;
    const abierta = invitarAMirar();
    h.enlace = ENLACE;
    await abierta;
    expect(document.querySelector("[data-terminar]")).toBeNull();
  });

  it("si los celulares van atrasados lo dice, en el botón y adentro, y cuando se ponen al día se va", async () => {
    document.body.innerHTML = `<button id="btn-invitar"></button>`;
    const atraso = (si: boolean): void => {
      h.atrasados = si;
      document.dispatchEvent(new CustomEvent("tinkazo:juntos-aviso"));
    };
    atraso(true);
    expect($("#btn-invitar").classList.contains("jv-aviso")).toBe(true);
    expect($("#btn-invitar").getAttribute("aria-label")).toContain("Los celulares van atrasados");
    await invitarAMirar($("#btn-invitar"));
    expect($(".jv-invitar-aviso").textContent).toContain("El sorteo sigue igual");
    atraso(false);
    expect($(".jv-invitar-aviso").textContent).toBe("");
    expect($("#btn-invitar").classList.contains("jv-aviso")).toBe(false);
    expect($("#btn-invitar").getAttribute("aria-label")).toBe("Que lo vean en su celular");
  });

  it("lo que dice el botón a la vista es siempre lo mismo: el aviso va en la marca, no en el texto", async () => {
    const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
    const boton = new DOMParser().parseFromString(pagina, "text/html").getElementById("btn-invitar") as HTMLElement;
    document.body.replaceChildren(boton);
    const texto = boton.querySelector<HTMLElement>("[data-i='jvInvitar']");
    expect(texto?.textContent).toBe("Que lo vean en su celular");
    h.atrasados = true;
    document.dispatchEvent(new CustomEvent("tinkazo:juntos-aviso"));
    expect(boton.getAttribute("aria-label")).toContain("Los celulares van atrasados");
    expect(texto?.textContent).toBe("Que lo vean en su celular");
    // La marca es un punto en ::after: ninguna otra hoja le puede poner texto ahí.
    expect(readFileSync(join(process.cwd(), "src/ficha.css"), "utf8")).not.toMatch(/#btn-invitar[^{}]*::after/);
  });

  it("si el enlace que se mandó quedó viejo, pide mandar este, y con el toque se va", async () => {
    document.body.innerHTML = `<button id="btn-invitar"></button>`;
    h.otro = true;
    await invitarAMirar($("#btn-invitar"));
    expect($(".jv-invitar-aviso").textContent).toContain("ya no se actualiza");
    $("[data-mandar]").click();
    expect(h.mandar).toHaveBeenCalledTimes(1);
    expect($(".jv-invitar-aviso").textContent).toBe("");
    expect($("#btn-invitar").classList.contains("jv-aviso")).toBe(false);
  });

  it("Escape la cierra y el foco vuelve a donde estaba", async () => {
    await invitarAMirar($("#abre"));
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".jv-invitar")).toBeNull();
    expect(document.activeElement?.id).toBe("abre");
  });

  it("el QR ocupa lo que deja la pantalla: grande en un proyector, y entero en un celular", () => {
    expect(ladoDelQrDeInvitar(1920, 1080)).toBeGreaterThanOrEqual(900);
    expect(ladoDelQrDeInvitar(3840, 2160)).toBeGreaterThanOrEqual(1_800);
    expect(ladoDelQrDeInvitar(1366, 768)).toBeGreaterThanOrEqual(600);
    expect(ladoDelQrDeInvitar(320, 568)).toBeLessThanOrEqual(272);
  });
});
