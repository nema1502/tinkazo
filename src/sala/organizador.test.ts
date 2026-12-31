// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearPanelInteractivo, ENTRE_AVISOS_MS, initOrganizadorInteractivo, TOPE_DE_LA_BAJADA_MS, VECES_QUE_AVISA, type DepsDePanel } from "./organizador";
import { anotarseEnSala, ganadoresDe, listaEnOrden, resultadoPersonal, seguirVivo } from "./participante";
import { bytesToHex } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { t, T } from "../i18n";
import { despiertaPedida, soltarDespierta } from "../ui/despierta";
import { ANTES_DEL_TRES_MS, CADA_NUMERO_MS } from "../momento/tres-dos-uno";

/**
 * El panel del organizador de los juegos interactivos (`sala/organizador.ts`): abre la sala, muestra
 * el QR del participante, ve la lista en vivo, cierra la lista, sella compartiendo la ronda y
 * anuncia. Acá corre contra una sala de mentira que cumple el protocolo de `workers/sala`, así que
 * la prueba de flujo completo pasa por el mismo camino que pasa en producción: el participante se
 * anota con su nombre cifrado, la pantalla lo descifra por el WebSocket, y el celular calcula su
 * resultado personal con la ronda compartida.
 */

vi.mock("../ui/qr", () => ({
  pintarQr: vi.fn(async (img: HTMLImageElement) => {
    img.setAttribute("src", "data:image/png;base64,qr");
    return true;
  }),
  precargarQr: vi.fn(async () => undefined),
}));

/* --------------------------------------------------- la sala de mentira */

/**
 * Lo que lee la sala de un alta, como `leerAlta` en workers/sala/src/nombres.ts: una sala nueva (la forma 2, la de toda
 * sala que se crea hoy) rechaza el texto plano y exige el JSON con el nombre cifrado, su huella y la llave del celular.
 * Una sala anterior acepta el texto plano o el JSON, del que usa solo `d`.
 */
function leerAltaDeMentira(cuerpo: string, nueva: boolean): { d: string; h?: string; llave?: string } | null {
  let x: unknown = cuerpo.trim();
  if (cuerpo.trim().startsWith("{")) {
    try {
      x = JSON.parse(cuerpo);
    } catch {
      return null;
    }
  }
  if (typeof x === "string") return nueva ? null : { d: x };
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.d !== "string") return null;
  if (!nueva) return { d: o.d };
  if (typeof o.h !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(o.h) || typeof o.llave !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(o.llave)) return null;
  return { d: o.d, h: o.h, llave: o.llave };
}

/**
 * `servicio: "anterior"` es el servicio de antes de los juegos interactivos: no tiene las rutas del cierre, la ronda ni
 * lo que mira el celular, y a cada una le contesta 404 como a cualquier ruta que no conoce.
 */
function salaDeMentira(opciones: { forma?: "nueva" | "vieja"; servicio?: "actual" | "anterior" } = {}) {
  const st = {
    id: "AbCd1234",
    token: "t".repeat(22),
    nueva: (opciones.forma ?? "nueva") === "nueva",
    anterior: opciones.servicio === "anterior",
    nombres: new Map<number, string>(),
    /** La huella de cada nombre y el número de cada llave: con ellas la sala no repite nombres ni personas. */
    huellas: new Map<number, string>(),
    llaves: new Map<string, number>(),
    estado: "abierta" as "abierta" | "cerrada",
    ronda: null as { r: number; randomness: string; listHash: string; k: number } | null,
    seq: 0,
    borrada: false,
  };
  /** Saca un número de la sala con su huella y su llave, como borrar la fila en la sala de verdad. */
  const sacar = (n: number): void => {
    st.nombres.delete(n);
    st.huellas.delete(n);
    for (const [llave, m] of st.llaves) if (m === n) st.llaves.delete(llave);
  };
  const sockets: SocketDeMentira[] = [];
  const json = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status });
  const avisar = (m: object): void => {
    for (const s of sockets) if (s.presentada) s.recibir(JSON.stringify(m));
  };

  class SocketDeMentira {
    presentada = false;
    oyentes: Record<string, ((e: unknown) => void)[]> = {};
    constructor(public url: string) {
      sockets.push(this);
    }
    addEventListener(t: string, f: (e: unknown) => void): void {
      (this.oyentes[t] ??= []).push(f);
    }
    send(d: string): void {
      const m = JSON.parse(d) as { t?: string; token?: string };
      if (m.t === "hola" && m.token === st.token) {
        this.presentada = true;
        this.recibir(JSON.stringify({ t: "listo", hay: st.nombres.size, estado: st.estado, ronda: st.ronda }));
      }
    }
    close(): void {}
    emitir(t: string, e: unknown = {}): void {
      for (const f of this.oyentes[t] ?? []) f(e);
    }
    recibir(texto: string): void {
      for (const f of this.oyentes["message"] ?? []) f({ data: texto });
    }
  }

  const router = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const partes = u.pathname.split("/").filter(Boolean);
    const metodo = init?.method ?? "GET";
    const conToken = ((init?.headers as Record<string, string> | undefined)?.Authorization ?? "") === `Bearer ${st.token}`;
    // Crear la sala.
    if (partes.length === 2 && metodo === "POST") return json({ id: st.id, token: st.token, vence: 9e15 }, 201);
    if (partes[1] !== "sala" || partes[2] !== st.id || st.borrada) return json({ error: "no-existe" }, 404);
    // Un nombre cifrado de un celular.
    if (partes.length === 3 && metodo === "POST") {
      if (st.estado === "cerrada") return json({ error: "cerrada" }, 409);
      const alta = leerAltaDeMentira(String(init?.body), st.nueva);
      if (!alta) return json({ error: "forma" }, 400);
      if (!alta.h || !alta.llave) {
        const n = ++st.seq;
        st.nombres.set(n, alta.d);
        avisar({ t: "nombre", n, d: alta.d });
        return json({ n }, 201);
      }
      const propia = st.llaves.get(alta.llave);
      // El mismo celular con el mismo nombre: no cambia nada y contesta 200.
      if (propia !== undefined && st.huellas.get(propia) === alta.h) return json({ n: propia }, 200);
      if ([...st.huellas].some(([n, h]) => h === alta.h && n !== propia)) return json({ error: "repetido" }, 409);
      const n = ++st.seq;
      st.nombres.set(n, alta.d);
      st.huellas.set(n, alta.h);
      if (propia !== undefined) {
        // Una corrección: el número viejo se va y el nuevo dice a cuál reemplaza.
        sacar(propia);
        st.llaves.set(alta.llave, n);
        avisar({ t: "quitado", n: propia });
        avisar({ t: "nombre", n, d: alta.d, r: [propia] });
        return json({ n, r: [propia] }, 200);
      }
      st.llaves.set(alta.llave, n);
      avisar({ t: "nombre", n, d: alta.d });
      return json({ n }, 201);
    }
    if (partes.length === 3 && metodo === "DELETE") {
      st.borrada = true;
      st.nombres.clear();
      st.huellas.clear();
      st.llaves.clear();
      return new Response(null, { status: 204 });
    }
    if (partes[3] === "nombres" && partes.length === 4 && metodo === "GET") {
      if (!conToken) return json({ error: "token" }, 403);
      const desde = Number(u.searchParams.get("desde") ?? 0);
      return json([...st.nombres].filter(([n]) => n > desde).map(([n, d]) => ({ n, d })));
    }
    if (partes[3] === "nombres" && partes.length === 5 && metodo === "DELETE") {
      const n = Number(partes[4]);
      sacar(n);
      avisar({ t: "quitado", n });
      return new Response(null, { status: 204 });
    }
    if (st.anterior && partes.length === 4 && ["vivo", "ronda", "cierre"].includes(partes[3] ?? "")) return json({ error: "no-existe" }, 404);
    if (partes[3] === "vivo") {
      const desde = Number(u.searchParams.get("desde") ?? 0);
      return json({
        hay: st.nombres.size,
        estado: st.estado,
        ronda: st.ronda,
        ns: [...st.nombres.keys()],
        nombres: [...st.nombres].filter(([n]) => n > desde).map(([n, d]) => ({ n, d })),
      });
    }
    if (partes[3] === "ronda" && metodo === "PUT") {
      if (!conToken) return json({ error: "token" }, 403);
      st.ronda = JSON.parse(String(init?.body));
      avisar({ t: "ronda", ...st.ronda });
      return new Response(null, { status: 204 });
    }
    if (partes[3] === "cierre" && metodo === "POST") {
      if (!conToken) return json({ error: "token" }, 403);
      st.estado = "cerrada";
      avisar({ t: "lista-cerrada" });
      return new Response(null, { status: 204 });
    }
    return json({ error: "no-existe" }, 404);
  });

  return { st, router, sockets, SocketDeMentira };
}

/* ------------------------------------------------------- los ayudantes */

const SERVICIO = "http://sala.test";

/** Las dependencias de un celular: cada uno con su propia llave, como cada teléfono de verdad. */
const celular = (sala: ReturnType<typeof salaDeMentira>, i: number) => ({
  fetch: sala.router as unknown as typeof fetch,
  llave: `celular${i}`.padEnd(22, "x"),
});

/** Un show que se ve en el acto: para las pruebas que miran lo que pasa después. */
const showAlToque: NonNullable<DepsDePanel["jugar"]> = async (_nombres, _ganadores, _ronda, alCoronar) => {
  alCoronar();
  return true;
};

/** El panel, con la sala de mentira por detrás. Devuelve también la clave que salió en el QR. */
function panelDe(sala: ReturnType<typeof salaDeMentira>, cambios: Partial<DepsDePanel> = {}) {
  const claves: { id: string; clave: string }[] = [];
  const panel = crearPanelInteractivo({
    tx: (k) => t(k),
    qr: async (img: HTMLImageElement) => {
      img.setAttribute("src", "data:image/png;base64,qr");
      return true;
    },
    enlaceDeParticipante: (d) => {
      claves.push({ ...d });
      return `${SERVICIO}/${d.id}#${d.clave}`;
    },
    servicio: SERVICIO,
    dep: { fetch: sala.router as unknown as typeof fetch, socket: (u) => new sala.SocketDeMentira(u) as unknown as WebSocket },
    jugar: showAlToque,
    ...cambios,
  });
  return { panel, clave: () => claves[0]?.clave ?? "" };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
});

const boton = (raiz: HTMLElement, clase: string): HTMLButtonElement => raiz.querySelector<HTMLButtonElement>(clase) as HTMLButtonElement;
/**
 * Espera a que algo pase: descifrar nombres usa crypto de verdad, y hay que darle vueltas al bucle. Cada vuelta pasa
 * también por el mismo grupo de hilos donde corre el descifrado: con la máquina cargada, la espera se estira al mismo
 * ritmo que el descifrado y no se acaba antes de que lleguen los nombres (con vueltas de reloj falso solamente, se
 * acababa en unos 20 ms y el celular que entra tarde quedaba con la lista vacía).
 */
async function hasta(condicion: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condicion(); i++) {
    await vi.advanceTimersByTimeAsync(50);
    await crypto.subtle.digest("SHA-256", new Uint8Array(0));
  }
}

describe("el panel del organizador", () => {
  it("se abre cerrado, y «Abrir la sala» crea la sala y muestra el QR del participante", async () => {
    const sala = salaDeMentira();
    const { panel } = panelDe(sala);
    panel.abrir();
    expect(panel.abierta()).toBe(true);
    expect(panel.raiz.textContent).toContain(T.es.jiAbrir);
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.router).toHaveBeenCalledWith(`${SERVICIO}/v1/sala`, { method: "POST" });
    // El QR lleva el enlace del participante (con la clave), no la página del stand.
    expect(panel.raiz.querySelector<HTMLImageElement>(".ji-qr img")?.getAttribute("src")).toBeTruthy();
    expect(panel.raiz.textContent).toContain(T.es.jiQrSub);
  });

  it("con el QR a la vista la pantalla no se apaga, y se suelta al cerrar el panel o la sala", async () => {
    soltarDespierta("sala-interactiva");
    const sala = salaDeMentira();
    const { panel } = panelDe(sala);
    panel.abrir();
    expect(despiertaPedida()).toBe(false);
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(despiertaPedida()).toBe(true);
    // Volver a la pestaña con el QR a la vista la vuelve a pedir (el motivo sigue puesto).
    document.dispatchEvent(new Event("visibilitychange"));
    expect(despiertaPedida()).toBe(true);
    // Cerrar el panel suelta; volver a abrirlo con la sala viva la pide de nuevo.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.abierta()).toBe(false);
    expect(despiertaPedida()).toBe(false);
    panel.abrir();
    expect(despiertaPedida()).toBe(true);
    // Cerrar la sala la suelta del todo.
    boton(panel.raiz, ".ji-cerrar-sala").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.borrada).toBe(true);
    expect(despiertaPedida()).toBe(false);
  });

  it("si se cierra el panel mientras la sala se crea, la pantalla no queda encendida", async () => {
    soltarDespierta("sala-interactiva");
    const sala = salaDeMentira();
    const { panel } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    // La sala todavía no contestó y quien organiza ya cerró.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.abierta()).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(despiertaPedida()).toBe(false);
    // Al volver a abrir, la sala ya está y el QR se ve: ahora sí se pide.
    panel.abrir();
    expect(despiertaPedida()).toBe(true);
    soltarDespierta("sala-interactiva");
  });

  it("con la sala abierta, el socket se presenta y el estado dice en vivo", async () => {
    const sala = salaDeMentira();
    const { panel } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.textContent).toContain(T.es.standSalaEnVivo);
  });

  it("un celular nuevo entra con el JSON de la sala, y la sala nueva rechaza el texto plano y el mismo nombre dos veces", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const texto = await sala.router(`${SERVICIO}/v1/sala/${sala.st.id}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "A".repeat(60),
    });
    expect(texto.status).toBe(400);
    await expect(anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1))).resolves.toEqual({ ok: true, n: 1 });
    // El mismo celular que vuelve a mandar su nombre (recargó la página): 200, el mismo número.
    await expect(anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1))).resolves.toEqual({ ok: true, n: 1 });
    await expect(anotarseEnSala(sala.st.id, clave(), " ana ", SERVICIO, celular(sala, 2))).resolves.toEqual({ ok: false, motivo: "repetido" });
    expect([...sala.st.nombres.keys()]).toEqual([1]);
  });

  it("los nombres que llegan se descifran y se ven; los repetidos van a «Para revisar»", async () => {
    // Solo una sala anterior a los nombres únicos deja entrar el mismo nombre dos veces: el panel igual lo aparta.
    const sala = salaDeMentira({ forma: "vieja" });
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
    expect([...panel.raiz.querySelectorAll(".ji-nombres .ji-nombre")].map((li) => li.textContent)).toEqual(["Ana"]);
    // El segundo Ana espera en «Para revisar», con su botón para mostrarlo.
    await hasta(() => panel.raiz.querySelectorAll(".ji-revisar-lista .ji-nombre").length === 1);
    expect(panel.raiz.textContent).toContain(T.es.standSalaRevisarT);
    expect([...panel.raiz.querySelectorAll(".ji-revisar-lista .ji-nombre")].map((li) => li.textContent)).toEqual(["Ana"]);
    boton(panel.raiz, ".ji-mostrar").click();
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    expect([...panel.raiz.querySelectorAll(".ji-nombres .ji-nombre")].map((li) => li.textContent)).toEqual(["Ana", "Ana"]);
  });

  it("si un nombre tarda más en descifrarse, la lista igual se ve en el orden en que se anotaron", async () => {
    const sala = salaDeMentira(), descifrar = crypto.subtle.decrypt.bind(crypto.subtle);
    let van = 0;
    const lento = vi.spyOn(crypto.subtle, "decrypt").mockImplementation(async (...a) => {
      const tarda = ++van === 1, claro = await descifrar(...a);
      if (tarda) await hasta(() => van === 2 && panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
      return claro;
    });
    const { panel, clave } = panelDe(sala);
    try {
      panel.abrir();
      boton(panel.raiz, ".ji-abrir").click();
      await vi.advanceTimersByTimeAsync(0);
      (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
      await vi.advanceTimersByTimeAsync(0);
      for (const [i, nombre] of ["Beto", "Ana Quispe"].entries()) await anotarseEnSala(sala.st.id, clave(), nombre, SERVICIO, celular(sala, i + 1));
      await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
      expect([...panel.raiz.querySelectorAll(".ji-nombres .ji-nombre")].map((x) => x.textContent)).toEqual(["Beto", "Ana Quispe"]);
    } finally {
      lento.mockRestore();
    }
  });

  it("dos personas con el apellido primero y una coma son dos, en la pantalla y en los celulares", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    const escritos = ["Mamani, Rosa", "Mamani, Juan", "Ana Quispe"];
    for (const [i, nombre] of escritos.entries()) await anotarseEnSala(sala.st.id, clave(), nombre, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 3);
    expect([...panel.raiz.querySelectorAll(".ji-nombres .ji-nombre")].map((li) => li.textContent)).toEqual(["Mamani Rosa", "Mamani Juan", "Ana Quispe"]);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await hasta(() => sala.st.estado === "cerrada" && !boton(panel.raiz, ".ji-sellar").disabled);
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => sala.st.ronda !== null);
    const ronda = sala.st.ronda as NonNullable<typeof sala.st.ronda>;
    expect(ronda.listHash).toBe(bytesToHex(listHash(["Mamani Rosa", "Mamani Juan", "Ana Quispe"])));
    // El celular arma la misma lista con lo que escribió cada uno, y exactamente uno lee que le tocó.
    const enElCelular = listaEnOrden(new Map(escritos.map((n, i) => [i + 1, n])));
    const resultados = escritos.map((mio) => resultadoPersonal(enElCelular, ronda, mio));
    expect(resultados.filter((r) => r === "te-toco")).toHaveLength(1);
    expect(resultados.filter((r) => r === "no-gano")).toHaveLength(2);
    // Una pantalla abierta desde antes cortaba en la coma: el celular reconoce esa lista, y a quien quedó junto con otro no
    // le afirma nada.
    const { listHash: _, ...resto } = ronda;
    const deAntes = { ...resto, k: 1, listHash: bytesToHex(listHash(["Mamani", "Ana Quispe", "Beto"])) };
    const conBeto = [...enElCelular, "Beto"];
    expect(ganadoresDe(conBeto, deAntes)).toHaveLength(1);
    expect(resultadoPersonal(conBeto, deAntes, "Mamani, Rosa")).toBe("lista-distinta");
    expect(["te-toco", "no-gano"]).toContain(resultadoPersonal(conBeto, deAntes, "Beto"));
  });

  it("un nombre con enlace se descarta y se quita de la sala solo", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "mira malo.xyz", SERVICIO, celular(sala, 1));
    await hasta(() => sala.st.nombres.size === 0);
    expect(panel.raiz.querySelectorAll(".ji-nombres li").length).toBe(0);
  });

  it("quitar un nombre lo saca de la lista y de la sala", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
    boton(panel.raiz, ".ji-quitar").click();
    await hasta(() => sala.st.nombres.size === 0);
    expect(panel.raiz.querySelectorAll(".ji-nombres li").length).toBe(0);
  });

  it("«Cerrar la lista» cierra, y «Sellar y anunciar» comparte la ronda y muestra quién salió", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    // Antes de cerrar la lista no se puede sellar.
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(true);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.estado).toBe("cerrada");
    expect(panel.raiz.textContent).toContain(T.es.jiListaCerrada);
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(false);
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    // La ronda compartida: la huella de la lista canónica de los dos nombres, con un número público de 32 bytes.
    const ronda = sala.st.ronda;
    expect(ronda).not.toBeNull();
    expect(ronda?.randomness).toMatch(/^[0-9a-f]{64}$/);
    const lista = ["Ana", "Beto"];
    expect(ronda?.listHash).toBe(bytesToHex(listHash(lista)));
    expect(ronda?.k).toBe(1);
    // El resultado en la pantalla: el nombre que salió, con el mismo select del protocolo.
    const sale = ganadoresDe(lista, ronda as never)?.[0] as string | undefined;
    expect(sale, "la ronda compartida tiene un ganador").toBeTruthy();
    expect(panel.raiz.textContent).toContain((T.es.jiResultadoT as string).replace("{n}", "2"));
    expect(panel.raiz.textContent).toContain(sale);
    expect(panel.raiz.textContent).toContain(T.es.jiRondaEjemplo);
  });

  it("con menos de dos nombres no se puede sellar, y lo dice", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.ronda).toBeNull();
    expect(panel.raiz.textContent).toContain(T.es.jiPocos);
  });

  it("si no se pudo compartir el número prueba sola, después lo dice, y el botón manda la misma ronda sin sortear otra vez", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    const mandadas = (): unknown[] => sala.router.mock.calls.filter(([url]) => String(url).endsWith("/ronda")).map(([, init]) => JSON.parse(String(init?.body)));
    for (let i = 0; i < VECES_QUE_AVISA; i++) sala.router.mockImplementationOnce(async () => new Response("no", { status: 500 }));
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    // La pantalla ya lo dijo: eso no se pierde. Los celulares, todavía no.
    const salio = panel.raiz.querySelector(".ji-res-nombres")?.textContent;
    expect(["Ana", "Beto"]).toContain(salio);
    expect(panel.raiz.textContent).not.toContain(T.es.jiErrRonda);
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(VECES_QUE_AVISA * ENTRE_AVISOS_MS);
    expect(panel.raiz.textContent).toContain(T.es.jiErrRonda);
    expect(mandadas()).toHaveLength(VECES_QUE_AVISA);
    expect(sala.st.ronda).toBeNull();
    expect(boton(panel.raiz, ".ji-sellar").textContent).toBe(T.es.jiAvisar);
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.ronda).toEqual(mandadas()[0]);
    expect(ganadoresDe(["Ana", "Beto"], sala.st.ronda as never)).toEqual([salio]);
    expect(panel.raiz.querySelector(".ji-res-nombres")?.textContent).toBe(salio);
    expect(panel.raiz.textContent).not.toContain(T.es.jiErrRonda);
  });

  it("si el servicio no conoce el cierre (404), lo dice y no da la lista por cerrada", async () => {
    const sala = salaDeMentira({ servicio: "anterior" });
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.textContent).toContain(T.es.jiErrNoDisponible);
    expect(panel.raiz.querySelector<HTMLElement>(".ji-cerrada")?.hidden).toBe(true);
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(true);
    // No queda probando: el botón se queda quieto y no sale otro pedido.
    expect(boton(panel.raiz, ".ji-cerrar-lista").disabled).toBe(true);
    const cierres = (): number => sala.router.mock.calls.filter(([url]) => String(url).endsWith("/cierre")).length;
    expect(cierres()).toBe(1);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(cierres()).toBe(1);
  });

  it("si la sala no conoce la ronda (404), lo dice una vez y no queda reintentando", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    sala.router.mockImplementationOnce(async () => new Response(JSON.stringify({ error: "no-existe" }), { status: 404 }));
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.textContent).toContain(T.es.jiErrNoDisponible);
    expect(panel.raiz.textContent).not.toContain(T.es.jiErrRonda);
    expect(sala.st.ronda).toBeNull();
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(true);
    const pedidos = sala.router.mock.calls.length;
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.router.mock.calls.length).toBe(pedidos);
  });

  it("«Cerrar la sala» borra todo y el panel vuelve al principio", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
    boton(panel.raiz, ".ji-cerrar-sala").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.borrada).toBe(true);
    expect(panel.raiz.textContent).toContain(T.es.jiAbrir);
  });

  it("Escape cierra el panel; la sala sigue (se vuelve a abrir con lo que había)", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 1);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.abierta()).toBe(false);
    panel.abrir();
    expect(panel.raiz.querySelectorAll(".ji-nombres li").length).toBe(1);
  });

  it("todo lo que dice el panel tiene su texto, en los dos idiomas", () => {
    // Una clave sin texto se vería tal cual: así estaba el botón de quitar a alguien.
    const claves = [...new Set([...readFileSync("src/sala/organizador.ts", "utf8").matchAll(/"((?:ji|standSala|sala)[A-Z]\w*)"/g)].map((m) => m[1] as string))];
    expect(claves.length).toBeGreaterThan(20);
    for (const clave of claves) for (const l of ["es", "en"] as const) expect(T[l][clave], `${l} ${clave}`).toBeTruthy();
  });

  it("el botón de la portada abre el panel", async () => {
    document.body.innerHTML = `<button class="enlace" type="button" id="btn-interactivos">Juegos interactivos</button>`;
    const sala = salaDeMentira();
    initOrganizadorInteractivo({
      tx: (k) => t(k),
      qr: async (img: HTMLImageElement) => {
        img.setAttribute("src", "data:image/png;base64,qr");
        return true;
      },
      enlaceDeParticipante: (d) => `${SERVICIO}/${d.id}#${d.clave}`,
      servicio: SERVICIO,
      dep: { fetch: sala.router as unknown as typeof fetch, socket: (u) => new sala.SocketDeMentira(u) as unknown as WebSocket },
    });
    document.getElementById("btn-interactivos")?.click();
    expect(document.querySelector(".ji-capa")).toBeTruthy();
  });

  it("al cerrarlo, si el botón quedó adentro de un panel que se escondió, el foco vuelve al botón que abre ese panel", async () => {
    document.body.innerHTML =
      `<button type="button" id="btn-mas-formas" aria-controls="mas-formas">Más formas</button>` +
      `<div id="mas-formas"><button type="button" id="btn-interactivos">Jugar en celulares</button></div>`;
    const sala = salaDeMentira();
    initOrganizadorInteractivo({
      tx: (k) => t(k),
      qr: async (img: HTMLImageElement) => {
        img.setAttribute("src", "data:image/png;base64,qr");
        return true;
      },
      enlaceDeParticipante: (d) => `${SERVICIO}/${d.id}#${d.clave}`,
      servicio: SERVICIO,
      dep: { fetch: sala.router as unknown as typeof fetch, socket: (u) => new sala.SocketDeMentira(u) as unknown as WebSocket },
    });
    document.getElementById("btn-interactivos")?.click();
    // La ficha cierra Más formas al elegir (ficha.ts): el botón que abrió el panel ya no se puede enfocar.
    (document.getElementById("mas-formas") as HTMLElement).hidden = true;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.activeElement?.id).toBe("btn-mas-formas");
  });
});

describe("quién salió se descubre en la pantalla", () => {
  /** Con la lista cerrada y dos personas adentro, listo para sortear. */
  async function listo(cambios: Partial<DepsDePanel>) {
    const sala = salaDeMentira(), { panel, clave } = panelDe(sala, cambios);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, nombre] of ["Ana", "Beto"].entries()) await anotarseEnSala(sala.st.id, clave(), nombre, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    const salio = (): string => panel.raiz.querySelector(".ji-res-nombres")?.textContent ?? "";
    return { sala, panel, salio, res: (): HTMLElement => panel.raiz.querySelector(".ji-resultado") as HTMLElement };
  }

  it("la ronda sale a los celulares recién cuando la pantalla corona, y el panel tampoco lo dice antes", async () => {
    let coronar = (): void => undefined, cerrar = (_: boolean): void => undefined;
    const jugar = vi.fn<NonNullable<DepsDePanel["jugar"]>>((_n, _g, _r, alCoronar, alEmpezar) => (alEmpezar(), (coronar = alCoronar), new Promise((r) => (cerrar = r)))), preparar = vi.fn();
    const { sala, panel, salio, res } = await listo({ jugar, preparar });
    // El show baja desde que se cierra la lista.
    expect(preparar).toHaveBeenCalledWith(["Ana", "Beto"]);
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(30_000);
    // El juego está corriendo: tapa todo, y nadie sabe nada.
    expect(panel.raiz.hidden).toBe(true);
    expect(sala.st.ronda).toBeNull();
    expect(res().hidden).toBe(true);
    expect(salio()).toBe("");
    // Escape es del show, y no cierra el panel que está atrás.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.abierta()).toBe(true);
    coronar();
    await vi.advanceTimersByTimeAsync(0);
    const [nombres, ganadores] = jugar.mock.calls[0] as Parameters<typeof jugar>;
    expect(sala.st.ronda).toEqual(jugar.mock.calls[0]?.[2]);
    expect(panel.raiz.hidden).toBe(true);
    cerrar(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.hidden).toBe(false);
    expect(salio()).toBe(nombres[ganadores[0] as number]);
    expect(document.activeElement).toBe(panel.raiz.querySelector(".ji-res-t"));
    expect(jugar).toHaveBeenCalledTimes(1);
    expect(sala.router.mock.calls.filter(([url]) => String(url).endsWith("/ronda"))).toHaveLength(1);
  });

  it("hasta que el show tapa la pantalla el panel sigue, dice que lo prepara y no se cierra: atrás está la herramienta", async () => {
    let empezar = (): boolean => false, cerrar = (_: boolean): void => undefined;
    const { sala, panel } = await listo({ jugar: (_n, _g, _r, _c, alEmpezar) => ((empezar = alEmpezar), new Promise((r) => (cerrar = r))) });
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(panel.raiz.hidden).toBe(false);
    expect(boton(panel.raiz, ".ji-sellar").textContent).toBe(T.es.jiAnunciando);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    boton(panel.raiz, ".ji-panel-cerrar").click();
    boton(panel.raiz, ".ji-cerrar-sala").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.abierta()).toBe(true);
    expect(panel.raiz.hidden).toBe(false);
    expect(sala.st.borrada).toBe(false);
    expect(empezar()).toBe(true);
    expect(panel.raiz.hidden).toBe(true);
    cerrar(false);
    await vi.advanceTimersByTimeAsync(0);
    // Terminado, se cierra como siempre.
    boton(panel.raiz, ".ji-panel-cerrar").click();
    expect(panel.abierta()).toBe(false);
  });

  it("si el código del show no termina de bajar, el panel no espera para siempre: cuenta él, y el que llega tarde no juega", async () => {
    let llego = (_: unknown): void => undefined;
    const carga = new Promise((r) => (llego = r)), tarde = vi.fn(async () => true);
    vi.doMock("../ui/show-de-ejemplo", () => carga);
    document.body.innerHTML = `<button type="button" id="btn-interactivos">Jugar en celulares</button>`;
    const sala = salaDeMentira();
    let clave = "";
    initOrganizadorInteractivo({
      qr: async () => true,
      enlaceDeParticipante: (d) => ((clave = d.clave), `${SERVICIO}/${d.id}`),
      servicio: SERVICIO,
      dep: { fetch: sala.router as unknown as typeof fetch, socket: (u) => new sala.SocketDeMentira(u) as unknown as WebSocket },
    });
    document.getElementById("btn-interactivos")?.click();
    const raiz = document.querySelector(".ji-capa") as HTMLElement;
    boton(raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, nombre] of ["Ana", "Beto"].entries()) await anotarseEnSala(sala.st.id, clave, nombre, SERVICIO, celular(sala, i + 1));
    await hasta(() => raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    boton(raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_BAJADA_MS - 1);
    expect(raiz.querySelector<HTMLElement>(".ji-resultado")?.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(1 + ANTES_DEL_TRES_MS);
    expect(raiz.querySelector(".ji-tres")?.textContent).toBe("3");
    llego({ showDeEjemplo: tarde, prepararElShowDeEjemplo: () => undefined });
    await vi.advanceTimersByTimeAsync(3 * CADA_NUMERO_MS);
    expect(["Ana", "Beto"]).toContain(raiz.querySelector(".ji-res-nombres")?.textContent);
    await vi.dynamicImportSettled();
    expect(tarde).not.toHaveBeenCalled();
    vi.doUnmock("../ui/show-de-ejemplo");
  });

  it("si la página se cierra en pleno show, la sala se cierra: los celulares no esperan horas ni se enteran de quién salió", async () => {
    const { sala, panel } = await listo({ jugar: (_n, _g, _r, _c, alEmpezar) => (alEmpezar(), new Promise(() => undefined)) });
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.router.mock.calls.at(-1)?.[1]).toMatchObject({ method: "DELETE", keepalive: true });
    expect(sala.st.borrada).toBe(true);
    expect(sala.st.ronda).toBeNull();
  });

  it("si se cierra cuando la pantalla ya lo dijo y la red falló, los celulares reciben la ronda, y después cerrarla no cambia nada", async () => {
    let cerrar = (_: boolean): void => undefined;
    const { sala, panel } = await listo({ jugar: (_n, _g, _r, alCoronar) => {
      sala.router.mockImplementationOnce(async () => new Response("no", { status: 500 }));
      alCoronar();
      return new Promise((r) => (cerrar = r));
    } });
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.ronda).toBeNull();
    dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.router.mock.calls.at(-1)?.[1]).toMatchObject({ method: "PUT", keepalive: true });
    expect(sala.st.ronda).not.toBeNull();
    cerrar(true);
    await vi.advanceTimersByTimeAsync(VECES_QUE_AVISA * ENTRE_AVISOS_MS);
    const van = sala.router.mock.calls.length;
    dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.router.mock.calls).toHaveLength(van);
    expect(sala.st.borrada).toBe(false);
  });

  it("mientras la pantalla juega, el celular dice que se la mire y no que espere un número", () => {
    expect(T.es.jiPCerrada).toContain("mirá la pantalla");
    expect(T.en.jiPCerrada).toContain("watch the screen");
  });

  it("la herramienta baja el panel con la página quieta: el primer toque no espera a la red", () => {
    const main = readFileSync("src/main.ts", "utf8"), quieta = main.slice(main.indexOf("setTimeout(() => {"), main.indexOf("}, 4000);"));
    expect(quieta).toContain('void import("./sala/organizador").catch(() => undefined);');
  });

  it.each([
    ["con menos movimiento o sin cómo armar el juego", async () => false],
    ["si el show no baja", async () => { throw new TypeError("sin red"); }],
    ["sin show", undefined],
  ] as [string, DepsDePanel["jugar"]][])("%s, el panel cuenta 3, 2, 1 y recién ahí lo dice", async (_, jugar) => {
    const { sala, panel, salio, res } = await listo({ jugar }), tres = panel.raiz.querySelector(".ji-tres") as HTMLElement;
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(ANTES_DEL_TRES_MS);
    for (const n of ["3", "2", "1"]) {
      expect(res().hidden).toBe(false);
      expect(res().querySelector(".ji-res-t")?.textContent).toBe(T.es.jiQuien);
      expect(tres.textContent).toBe(n);
      expect(salio()).toBe("");
      expect(sala.st.ronda).toBeNull();
      await vi.advanceTimersByTimeAsync(CADA_NUMERO_MS);
    }
    expect(["Ana", "Beto"]).toContain(salio());
    expect(tres.hidden).toBe(true);
    expect(sala.st.ronda).not.toBeNull();
  });

  it("si la sala se cierra con el show en marcha, no queda ninguna ronda a medio decir", async () => {
    let coronar = (): void => undefined, cerrar = (_: boolean): void => undefined, empezar = (): boolean => true;
    const { sala, panel, res } = await listo({ jugar: (_n, _g, _r, alCoronar, alEmpezar) => ((coronar = alCoronar), (empezar = alEmpezar), new Promise((r) => (cerrar = r))) });
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("close", { code: 1000 });
    // El show que todavía no había empezado ya no empieza.
    expect(empezar()).toBe(false);
    expect(panel.raiz.hidden).toBe(false);
    coronar();
    cerrar(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.hidden).toBe(false);
    expect(panel.raiz.querySelector<HTMLElement>(".ji-viva")?.hidden).toBe(true);
    expect(res().hidden).toBe(true);
    expect(sala.st.ronda).toBeNull();
  });
});

describe("el flujo completo: unirse, cerrar, sellar y el resultado personal", () => {
  it("dos celulares se suman, el organizador cierra y sella, y cada celular ve si le tocó", async () => {
    const sala = salaDeMentira();
    const dep = { fetch: sala.router as unknown as typeof fetch, socket: (u: string) => new sala.SocketDeMentira(u) as unknown as WebSocket };
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);

    // Los dos celulares: siguen /vivo con el cliente de participante de verdad.
    const celulares = ["Ana", "Beto"].map((nombre, i) => {
      const visto = { nombres: new Map<number, string>(), quitados: [] as number[], cerrada: false, ronda: null as null | { r: number; randomness: string; listHash: string; k: number }, vencida: false };
      const s = seguirVivo(sala.st.id, clave(), SERVICIO, {
        alNombre: (n, nom) => void visto.nombres.set(n, nom),
        alQuitado: (n) => void visto.quitados.push(n),
        alCierre: () => {
          visto.cerrada = true;
        },
        alRonda: (r) => {
          visto.ronda = r;
        },
        alVencida: () => {
          visto.vencida = true;
        },
      }, dep);
      return { nombre, llave: celular(sala, i + 1).llave, visto, s };
    });

    // Cada uno se anota con su nombre, cifrado con la clave del QR.
    for (const c of celulares) {
      const r = await anotarseEnSala(sala.st.id, clave(), c.nombre, SERVICIO, { ...dep, llave: c.llave });
      expect(r.ok).toBe(true);
    }
    // La pantalla los ve llegar (los descifra por el WebSocket).
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    // Y los celulares también, por el sondeo de /vivo.
    for (const c of celulares) await hasta(() => c.visto.nombres.size === 2);
    expect([...celulares[0]!.visto.nombres.values()].sort()).toEqual(["Ana", "Beto"]);

    // Cerrar la lista desde la pantalla; los celulares se enteran.
    boton(panel.raiz, ".ji-cerrar-lista").click();
    for (const c of celulares) await hasta(() => c.visto.cerrada);

    // Sellar y anunciar: la ronda compartida llega a los celulares.
    boton(panel.raiz, ".ji-sellar").click();
    for (const c of celulares) await hasta(() => c.visto.ronda !== null);

    const ronda = sala.st.ronda as { r: number; randomness: string; listHash: string; k: number };
    const lista = ["Ana", "Beto"];
    const sale = ganadoresDe(lista, ronda)?.[0] as string | undefined;
    expect(sale, "la ronda compartida tiene un ganador").toBeTruthy();
    // En la pantalla: el resultado con el nombre que salió.
    expect(panel.raiz.textContent).toContain((T.es.jiResultadoT as string).replace("{n}", "2"));
    expect(panel.raiz.textContent).toContain(sale);
    // En cada celular: el resultado personal, calculado con la misma matemática.
    for (const c of celulares) {
      const nombres = [...c.visto.nombres.values()];
      const esperado = resultadoPersonal(nombres, ronda, c.nombre);
      const texto = esperado === "te-toco" ? T.es.jiPTeToco : T.es.jiPNoGano;
      expect(texto, c.nombre).toBeTruthy();
      // Y el nombre que salió está en la lista que el celular reconstruyó.
      expect(nombres).toContain(sale);
    }
    for (const c of celulares) c.s.parar();
  });

  it("un nombre que quedó en «Para revisar» sale de la sala al sellar, y cada celular llega a la lista sellada", async () => {
    const sala = salaDeMentira();
    const dep = { fetch: sala.router as unknown as typeof fetch, socket: (u: string) => new sala.SocketDeMentira(u) as unknown as WebSocket };
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    const celulares = ["Ana", "Beto", "pendejo"].map((nombre, i) => {
      const visto = { nombres: new Map<number, string>(), alSortear: null as ReturnType<typeof resultadoPersonal> | null };
      const s = seguirVivo(sala.st.id, clave(), SERVICIO, {
        alNombre: (n, nom) => void visto.nombres.set(n, nom),
        alQuitado: (n) => void visto.nombres.delete(n),
        // Lo que el celular calcula en el momento en que le llega la ronda: es lo que pinta la vista.
        alRonda: (r) => {
          visto.alSortear = resultadoPersonal(listaEnOrden(visto.nombres), r, nombre);
        },
      }, dep);
      return { nombre, llave: celular(sala, i + 1).llave, visto, s };
    });
    for (const c of celulares) await anotarseEnSala(sala.st.id, clave(), c.nombre, SERVICIO, { ...dep, llave: c.llave });
    await hasta(() => panel.raiz.querySelectorAll(".ji-revisar-lista .ji-nombre").length === 1);
    for (const c of celulares) await hasta(() => c.visto.nombres.size === 3);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    // Quitar y compartir pasan antes del sondeo siguiente: el celular se entera de las dos cosas en la misma respuesta.
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    await hasta(() => sala.st.ronda !== null);
    // La pantalla selló solo a Ana y Beto, y la sala ya no tiene al que esperaba revisión.
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto"])));
    expect([...sala.st.nombres.keys()]).toEqual([1, 2]);
    for (const c of celulares) await hasta(() => c.visto.alSortear !== null);
    for (const c of celulares) expect(c.visto.alSortear, c.nombre).not.toBe("lista-distinta");
    for (const c of celulares) c.s.parar();
  });

  it("si no se puede sacar de la sala lo que espera revisión, no sella y lo dice", async () => {
    const sala = salaDeMentira();
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, nombre] of ["Ana", "Beto", "pendejo"].entries()) await anotarseEnSala(sala.st.id, clave(), nombre, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-revisar-lista .ji-nombre").length === 1);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    // Sin conexión justo al quitar: la ronda no sale, y el botón sigue para volver a probar.
    const delServicio = sala.router.getMockImplementation();
    sala.router.mockImplementation(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "DELETE") throw new TypeError("sin red");
      return (delServicio as NonNullable<typeof delServicio>)(url, init);
    });
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.standSalaErrQuitar as string) ?? false);
    expect(sala.st.ronda).toBeNull();
    expect(sala.st.nombres.size).toBe(3);
    expect(panel.raiz.textContent).toContain(T.es.standSalaErrQuitar);
    expect(boton(panel.raiz, ".ji-sellar").disabled).toBe(false);
  });

  it("un celular que entra tarde reconstruye la lista y ve el mismo resultado", async () => {
    const sala = salaDeMentira();
    const dep = { fetch: sala.router as unknown as typeof fetch, socket: (u: string) => new sala.SocketDeMentira(u) as unknown as WebSocket };
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    await anotarseEnSala(sala.st.id, clave(), "Ana", SERVICIO, celular(sala, 1));
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await vi.advanceTimersByTimeAsync(0);
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    const ronda = sala.st.ronda as { r: number; randomness: string; listHash: string; k: number };

    // El que llegó tarde: pide todo desde cero y, con la ronda ya compartida, decide igual.
    const visto = { nombres: new Map<number, string>(), ronda: null as null | typeof ronda };
    const s = seguirVivo(sala.st.id, clave(), SERVICIO, {
      alNombre: (n, nom) => void visto.nombres.set(n, nom),
      alRonda: (r) => {
        visto.ronda = r;
      },
    }, dep);
    await hasta(() => visto.ronda !== null && visto.nombres.size === 2);
    // La lista reconstruida es la misma que la que se selló (los nombres, en el orden en que entraron).
    const nombres = [...visto.nombres.values()];
    expect(nombres).toEqual(["Ana", "Beto"]);
    const sale = ganadoresDe(nombres, ronda)?.[0] as string | undefined;
    expect(sale, "la ronda compartida tiene un ganador").toBeTruthy();
    // El resultado del celular coincide con el de la pantalla.
    expect(resultadoPersonal(nombres, ronda, sale as string)).toBe("te-toco");
    s.parar();
  });
});
