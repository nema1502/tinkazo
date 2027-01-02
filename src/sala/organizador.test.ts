// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearPanelInteractivo, initOrganizadorInteractivo, PAUSA_TRAS_EL_RESULTADO_MS } from "./organizador";
import { anotarseEnSala, ganadoresDe, listaEnOrden, resultadoPersonal, seguirVivo } from "./participante";
import { bytesToHex } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { t, T } from "../i18n";
import { despiertaPedida, soltarDespierta } from "../ui/despierta";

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
function salaDeMentira(opciones: { forma?: "nueva" | "vieja"; servicio?: "actual" | "anterior" | "sin-otra" } = {}) {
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
        ...(opciones.servicio === "sin-otra" ? {} : { reabre: true }),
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
    if (partes[3] === "cierre" && metodo === "DELETE" && opciones.servicio !== "sin-otra") {
      if (!conToken) return json({ error: "token" }, 403);
      st.estado = "abierta";
      st.ronda = null;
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

/** El panel, con la sala de mentira por detrás. Devuelve también la clave que salió en el QR. */
function panelDe(sala: ReturnType<typeof salaDeMentira>) {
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
  for (let i = 0; i < 600 && !condicion(); i++) {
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
    // Apagado, y al lado dice por qué. El lector lo oye con el botón.
    const sellar = boton(panel.raiz, ".ji-sellar"), falta = panel.raiz.querySelector<HTMLElement>(".ji-falta");
    expect([sellar.disabled, boton(panel.raiz, ".ji-cerrar-lista").disabled]).toEqual([true, true]);
    expect([falta?.textContent, sellar.getAttribute("aria-describedby")]).toEqual([T.es.standSalaFalta1, falta?.id]);
    // Se ve al lado de cuántos hay: con una persona, debajo de los botones ya no entraba en la pantalla.
    const cuenta = panel.raiz.querySelector<HTMLElement>(".ji-cuenta");
    expect([falta?.hidden, cuenta?.textContent]).toEqual([true, `${T.es.standSalaCuenta1}. ${T.es.standSalaFalta1}`]);
    expect(panel.raiz.querySelector(".ji-fijo")?.hasAttribute("data-listo")).toBe(false);
    sellar.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.ronda).toBeNull();
    // Con la segunda persona ya se puede, sin nada más que tocar.
    await anotarseEnSala(sala.st.id, clave(), "Beto", SERVICIO, celular(sala, 2));
    await hasta(() => !sellar.disabled);
    expect([sellar.disabled, falta?.hidden, cuenta?.textContent]).toEqual([false, true, (T.es.standSalaCuentaN as string).replace("{n}", "2")]);
    expect(panel.raiz.querySelector(".ji-fijo")?.hasAttribute("data-listo")).toBe(true);
  });

  /** El panel con el QR a la vista y esta gente adentro. */
  async function conGente(sala: ReturnType<typeof salaDeMentira>, nombres: readonly string[]) {
    const { panel, clave } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, nombre] of nombres.entries()) await anotarseEnSala(sala.st.id, clave(), nombre, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === nombres.length);
    return { panel, clave };
  }

  it("el botón de cada nombre dice Quitar, y a quién", async () => {
    const { panel } = await conGente(salaDeMentira(), ["Ana", "Beto"]);
    expect([...panel.raiz.querySelectorAll(".ji-quitar")].map((b) => [b.textContent, b.getAttribute("aria-label")])).toEqual([["Quitar", "Quitar a Ana"], ["Quitar", "Quitar a Beto"]]);
  });

  it("Sortear cierra la lista solo, con quien entró justo antes aunque la pantalla no lo haya visto llegar", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]);
    // Se corta el aviso al instante: Carla entra y la pantalla todavía no lo sabe.
    for (const s of sala.sockets) s.presentada = false;
    await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3));
    expect(panel.raiz.querySelectorAll(".ji-nombres li")).toHaveLength(2);
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.estado).toBe("cerrada");
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  it("al terminar se juega otra sin cerrar el QR: la lista se abre, entra alguien más y sale otro número", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    const primera = sala.st.ronda;
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    expect([sellar.disabled, boton(panel.raiz, ".ji-cerrar-lista").hidden]).toEqual([false, true]);
    sellar.click();
    await hasta(() => sala.st.estado === "abierta");
    await vi.advanceTimersByTimeAsync(0);
    expect([sala.st.ronda, sellar.textContent, panel.raiz.querySelector<HTMLElement>(".ji-resultado")?.hidden]).toEqual([null, T.es.jiSellar, true]);
    expect(await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3))).toMatchObject({ ok: true });
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 3);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.r).toBe((primera?.r ?? 0) + 1);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  /** El próximo pedido con este método y este final pasa por acá: `real` lo hace en la sala. */
  function intervenir(sala: ReturnType<typeof salaDeMentira>, metodo: string, final: string, que: (real: () => Promise<Response>) => Promise<Response>): void {
    const delServicio = sala.router.getMockImplementation() as NonNullable<ReturnType<typeof sala.router.getMockImplementation>>;
    sala.router.mockImplementation(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") !== metodo || !String(url).endsWith(final)) return delServicio(url, init);
      sala.router.mockImplementation(delServicio);
      return que(() => delServicio(url, init));
    });
  }
  const enLaLista = (raiz: HTMLElement): (string | null)[] => [...raiz.querySelectorAll(".ji-nombres .ji-nombre")].map((x) => x.textContent);

  it("un toque de más al salir el resultado no lo borra: Otra ronda se puede tocar un momento después", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar"), res = panel.raiz.querySelector<HTMLElement>(".ji-resultado");
    sellar.click();
    await hasta(() => res?.hidden === false);
    expect([sellar.textContent, sellar.disabled]).toEqual([T.es.standOtra, true]);
    for (let i = 0; i < 4; i++) {
      sellar.click();
      await vi.advanceTimersByTimeAsync(PAUSA_TRAS_EL_RESULTADO_MS / 5);
    }
    expect([res?.hidden, sala.st.estado]).toEqual([false, "cerrada"]);
    await vi.advanceTimersByTimeAsync(PAUSA_TRAS_EL_RESULTADO_MS);
    expect(sellar.disabled).toBe(false);
    sellar.click();
    await hasta(() => sala.st.estado === "abierta");
    expect(sala.st.estado).toBe("abierta");
  });

  it("con la red muy lenta espera más de ocho segundos por paso, y sortea", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    for (const s of sala.sockets) s.presentada = false;
    const lento = async (real: () => Promise<Response>): Promise<Response> => (await new Promise((r) => setTimeout(r, 12_000)), real());
    intervenir(sala, "POST", "/cierre", lento);
    sellar.click();
    await hasta(() => sala.st.estado === "cerrada");
    intervenir(sala, "PUT", "/ronda", lento);
    await hasta(() => sellar.textContent === T.es.standOtra);
    expect([sellar.textContent, sala.st.ronda !== null]).toEqual([T.es.standOtra, true]);
    expect(panel.raiz.textContent).not.toContain(T.es.jiErrRonda);
  });

  it("si la respuesta de compartir el número llega después de la espera, la pantalla muestra lo mismo que los celulares sin tocar nada", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    for (const s of sala.sockets) s.presentada = false;
    let llega = (): void => undefined;
    intervenir(sala, "PUT", "/ronda", async (real) => {
      const r = await real();
      await new Promise<void>((s) => (llega = s));
      return r;
    });
    sellar.click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.jiErrRonda as string) ?? false);
    expect([sellar.textContent, sala.st.ronda !== null]).toEqual([T.es.jiSellar, true]);
    llega();
    await hasta(() => sellar.textContent === T.es.standOtra);
    expect(panel.raiz.querySelector(".ji-res-nombres")?.textContent).toBe(ganadoresDe(["Ana", "Beto"], sala.st.ronda as never)?.[0]);
    expect(panel.raiz.textContent).not.toContain(T.es.jiErrRonda);
  });

  it("mientras dice Sorteando no se quita a nadie, y si otra pantalla lo saca igual se ve quién salió", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    let llega = (): void => undefined, pidio = false;
    intervenir(sala, "PUT", "/ronda", async (real) => {
      pidio = true;
      await new Promise<void>((s) => (llega = s));
      return real();
    });
    sellar.click();
    await hasta(() => pidio);
    const quitar = [...panel.raiz.querySelectorAll<HTMLButtonElement>(".ji-quitar")];
    expect([quitar.length, quitar.every((b) => b.disabled)]).toEqual([2, true]);
    for (const b of quitar) b.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(enLaLista(panel.raiz)).toEqual(["Ana", "Beto"]);
    // Otra pantalla de la misma sala sí pudo: la ronda es la de la lista que se mandó.
    await sala.router(`${SERVICIO}/v1/sala/${sala.st.id}/nombres/1`, { method: "DELETE", headers: { Authorization: `Bearer ${sala.st.token}` } });
    await hasta(() => enLaLista(panel.raiz).length === 1);
    llega();
    await hasta(() => sellar.textContent === T.es.standOtra);
    expect(panel.raiz.querySelector(".ji-res-nombres")?.textContent).toBe(ganadoresDe(["Ana", "Beto"], sala.st.ronda as never)?.[0]);
    expect(panel.raiz.querySelector(".ji-res-t")?.textContent).toBe((T.es.jiResultadoT as string).replace("{n}", "2"));
  });

  it("si a quien se quitó justo antes de sortear no se lo pudo sacar de la sala, vuelve a la lista y no se sortea sin verlo", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto", "Nora"]), sellar = boton(panel.raiz, ".ji-sellar");
    let falla = (): void => undefined, pidio = false;
    intervenir(sala, "DELETE", "/nombres/1", async () => {
      pidio = true;
      await new Promise<void>((s) => (falla = s));
      return new Response("{}", { status: 503 });
    });
    boton(panel.raiz, ".ji-quitar").click();
    await hasta(() => pidio);
    sellar.click();
    await hasta(() => sala.st.estado === "cerrada");
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(50);
    expect(sala.st.ronda).toBeNull();
    falla();
    await hasta(() => sellar.textContent === T.es.jiSellar);
    expect([enLaLista(panel.raiz), sala.st.ronda]).toEqual([["Ana", "Beto", "Nora"], null]);
    expect(panel.raiz.textContent).toContain(T.es.standSalaErrQuitar);
    // Con otro toque salen los tres, que son los que ven los celulares.
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra);
    expect(panel.raiz.querySelector(".ji-res-nombres")?.textContent).toBe(ganadoresDe(["Ana", "Beto", "Nora"], sala.st.ronda as never)?.[0]);
  });

  it("cada vez que se abre, la ventana que estaba abierta le deja el lugar, y vuelve al cerrarlo", async () => {
    vi.useRealTimers();
    const { crearVentana, dejarPasar } = await import("../ui/mundo/ventana");
    const gente = crearVentana("gente-de-prueba", "salaCerrar"), dejar = dejarPasar([gente], () => 0, () => undefined), { panel } = panelDe(salaDeMentira());
    const traer = document.createElement("button");
    document.body.append(gente.caja, traer);
    traer.focus();
    for (const vez of [1, 2, 3]) {
      if (!gente.abierta()) gente.abrir();
      panel.abrir();
      await vi.waitFor(() => expect(gente.abierta(), `abre ${vez}`).toBe(false));
      // En algo que se ve: el resultado, todavía escondido, no lo puede tomar y el teclado quedaba en la página de atrás.
      const foco = document.activeElement;
      expect([panel.raiz.contains(foco), foco?.closest("[hidden]")], `foco ${vez}`).toEqual([true, null]);
      panel.cerrar();
      await vi.waitFor(() => expect(gente.abierta(), `cierra ${vez}`).toBe(true));
    }
    dejar();
    await gente.cerrar(true);
  });

  it("quien se anota antes de que la pantalla sepa que la lista se abrió no se pierde", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    // La sala ya abrió y la respuesta todavía viaja: Carla entra en ese hueco.
    let llega = (): void => undefined;
    intervenir(sala, "DELETE", "/cierre", async (real) => {
      const r = await real();
      await new Promise<void>((s) => (llega = s));
      return r;
    });
    sellar.click();
    await hasta(() => sala.st.estado === "abierta");
    expect(await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3))).toMatchObject({ ok: true });
    await hasta(() => enLaLista(panel.raiz).length === 3);
    llega();
    await hasta(() => sellar.textContent === T.es.jiSellar);
    expect(enLaLista(panel.raiz)).toEqual(["Ana", "Beto", "Carla"]);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  it("si se pierde la respuesta de volver a abrir, quien se anota entra igual, y el resultado a la vista no cambia", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    const resultado = (): string => panel.raiz.querySelector(".ji-resultado")?.textContent ?? "";
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    const antes = resultado();
    intervenir(sala, "DELETE", "/cierre", async (real) => {
      await real();
      throw new TypeError("sin red");
    });
    sellar.click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.jiErrRonda as string) ?? false);
    expect(await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3))).toMatchObject({ ok: true });
    await hasta(() => enLaLista(panel.raiz).length === 3);
    expect([sellar.textContent, resultado()]).toEqual([T.es.standOtra, antes]);
    sellar.click();
    await hasta(() => sellar.textContent === T.es.jiSellar);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  it("si se pierde la respuesta de compartir el número, volver a tocar no cambia quién salió", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    // Tampoco llega el aviso: la pantalla no tiene cómo saber que esa ronda ya está en los celulares.
    for (const s of sala.sockets) s.presentada = false;
    intervenir(sala, "PUT", "/ronda", async (real) => {
      await real();
      throw new TypeError("sin red");
    });
    sellar.click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.jiErrRonda as string) ?? false);
    const primera = sala.st.ronda;
    expect(primera).not.toBeNull();
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    expect(sala.st.ronda).toEqual(primera);
  });

  it("Sortear no saca a quien entró justo antes y espera revisión sin que quien organiza lo haya visto", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    const falta = panel.raiz.querySelector<HTMLElement>(".ji-falta");
    for (const s of sala.sockets) s.presentada = false;
    await anotarseEnSala(sala.st.id, clave(), "pendejo", SERVICIO, celular(sala, 3));
    sellar.click();
    await hasta(() => sala.st.estado === "cerrada" && !sellar.disabled);
    // Frena: el nombre queda a la vista, y al lado del botón se lee qué pasa si se sortea así.
    expect([sala.st.ronda, sala.st.nombres.size, panel.raiz.querySelectorAll(".ji-revisar-lista .ji-nombre").length]).toEqual([null, 3, 1]);
    // Dice que todavía no se sorteó, y el foco va ahí: el botón volvía a estar igual que antes del toque.
    expect([falta?.hidden, falta?.textContent, document.activeElement === falta]).toEqual([false, T.es.jiEntroOtro, true]);
    boton(panel.raiz, ".ji-mostrar").click();
    expect(falta?.hidden).toBe(true);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "pendejo"])));
  });

  it.each([["falla", async () => new Response("no", { status: 500 })], ["no contesta", () => new Promise<Response>(() => undefined)]])("si la lectura de los últimos nombres %s, no se sortea sin ellos: lo dice, y el toque que sigue los trae", async (_que, contesta) => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    for (const s of sala.sockets) s.presentada = false;
    await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3));
    intervenir(sala, "GET", "/nombres?desde=2", contesta);
    sellar.click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.jiErrRonda as string) ?? false);
    expect([sala.st.estado, sala.st.ronda, sellar.disabled]).toEqual(["cerrada", null, false]);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  it("si Sortear cerró la lista y no llegó a sortear, se puede abrir otra vez: quien llega en ese rato no queda afuera", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar"), lista = boton(panel.raiz, ".ji-cerrar-lista");
    intervenir(sala, "PUT", "/ronda", async () => new Response("no", { status: 500 }));
    expect([lista.textContent, lista.disabled]).toEqual([T.es.jiCerrarLista, false]);
    sellar.click();
    await hasta(() => panel.raiz.textContent?.includes(T.es.jiErrRonda as string) ?? false);
    expect([sala.st.estado, lista.textContent, lista.disabled, sellar.textContent]).toEqual(["cerrada", T.es.jiAbrirLista, false, T.es.jiSellar]);
    lista.click();
    await hasta(() => sala.st.estado === "abierta" && !lista.disabled);
    expect([lista.textContent, panel.raiz.querySelector<HTMLElement>(".ji-cerrada")?.hidden]).toEqual([T.es.jiCerrarLista, true]);
    await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 3));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 3);
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Ana", "Beto", "Carla"])));
  });

  it("si la cerró quien organiza, un toque de más en ese botón no la abre", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), lista = boton(panel.raiz, ".ji-cerrar-lista");
    lista.click();
    await hasta(() => sala.st.estado === "cerrada" && !boton(panel.raiz, ".ji-sellar").disabled);
    expect([lista.textContent, lista.disabled]).toEqual([T.es.jiCerrarLista, true]);
  });

  it("el QR mide lo mismo desde que se abre: no se achica cuando entra la segunda persona, que es mientras lo escanean", async () => {
    const css = readFileSync(join(process.cwd(), "src/sala/organizador.css"), "utf8").replace(/\/\*[^*]*\*\//g, "");
    const reglas = css.split("}").filter((r) => r.includes(".ji-qr img"));
    expect([reglas.filter((r) => r.includes("dvh")).length, reglas.filter((r) => r.includes("data-listo")).length]).toEqual([2, 0]);
    // El pie sí cambia con la segunda persona, y el código no cuelga de eso.
    for (const [gente, pegado] of [[["Ana"], false], [["Ana", "Beto"], true]] as const) {
      const { panel } = await conGente(salaDeMentira(), gente);
      expect([panel.raiz.querySelector(".ji-qr img")?.closest("[data-listo]"), panel.raiz.querySelector(".ji-fijo[data-listo]") !== null]).toEqual([null, pegado]);
    }
  });

  it("al sortear, el foco va a quién salió: se ve sin buscarlo y el lector lo dice", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), res = panel.raiz.querySelector<HTMLElement>(".ji-resultado");
    boton(panel.raiz, ".ji-sellar").focus();
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => res?.hidden === false);
    const sale = ganadoresDe(["Ana", "Beto"], sala.st.ronda as never)?.[0];
    expect([document.activeElement === res, res?.getAttribute("aria-label")]).toEqual([true, `${(T.es.jiResultadoT as string).replace("{n}", "2")} ${sale}`]);
  });

  it("Otra ronda vuelve a mostrar el QR entero: el resultado había bajado el panel", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar"), caja = panel.raiz.querySelector(".ji-caja") as HTMLElement;
    const traidos: string[] = [];
    (panel.raiz.querySelector(".ji-qr img") as HTMLElement).scrollIntoView = () => void traidos.push("qr");
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    caja.scrollTop = 400;
    sellar.click();
    await hasta(() => sellar.textContent === T.es.jiSellar);
    expect([caja.scrollTop, traidos]).toEqual([0, ["qr"]]);
  });

  it("al quitar a alguien con la lista cerrada, el botón no dice que está sorteando, y si no se pudo abrir la lista se abre desde ahí", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await hasta(() => sala.st.estado === "cerrada" && !sellar.disabled);
    let suelta = (): void => undefined;
    intervenir(sala, "DELETE", "/cierre", () => new Promise((r) => (suelta = () => r(new Response("{}", { status: 503 })))));
    boton(panel.raiz, ".ji-quitar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect([sellar.textContent, sellar.disabled]).toEqual([T.es.jiSellar, true]);
    suelta();
    await hasta(() => !sellar.disabled);
    const errores = [...panel.raiz.querySelectorAll<HTMLElement>(".ji-error:not([hidden])")].map((x) => x.textContent);
    expect([sellar.textContent, errores.at(-1)]).toEqual([T.es.jiAbrirLista, T.es.jiErrAbrir]);
    sellar.click();
    await hasta(() => sala.st.estado === "abierta");
    await vi.advanceTimersByTimeAsync(0);
    expect([sala.st.estado, sala.st.ronda, sellar.textContent, sellar.disabled]).toEqual(["abierta", null, T.es.jiSellar, true]);
  });

  it("si la lista se abrió y esta pantalla no lo supo, quien entra mientras tanto no se pierde: antes de sortear se cierra y se lee otra vez", async () => {
    const sala = salaDeMentira(), { panel, clave } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    boton(panel.raiz, ".ji-cerrar-lista").click();
    await hasta(() => sala.st.estado === "cerrada" && !sellar.disabled);
    // La sala abre la lista y la respuesta se pierde.
    intervenir(sala, "DELETE", "/cierre", async (seguir) => (await seguir(), Promise.reject(new TypeError("sin red"))));
    boton(panel.raiz, ".ji-quitar").click();
    await hasta(() => sellar.textContent === T.es.jiAbrirLista);
    expect(sala.st.estado).toBe("abierta");
    await anotarseEnSala(sala.st.id, clave(), "Carla", SERVICIO, celular(sala, 7));
    await hasta(() => sellar.textContent === T.es.jiSellar && !sellar.disabled);
    // El aviso de Dani no llega a esta pantalla: está en su celular y en la sala.
    for (const s of sala.sockets) s.presentada = false;
    await anotarseEnSala(sala.st.id, clave(), "Dani", SERVICIO, celular(sala, 8));
    for (const s of sala.sockets) s.presentada = true;
    sellar.click();
    await hasta(() => sala.st.ronda !== null);
    expect(sala.st.estado).toBe("cerrada");
    expect([...panel.raiz.querySelectorAll(".ji-nombres li")].map((li) => li.textContent).join()).toContain("Dani");
    expect(sala.st.ronda?.listHash).toBe(bytesToHex(listHash(["Beto", "Carla", "Dani"])));
  });

  it("al lado del botón se lee quiénes entraron, sin repetir cuántos, el último primero: en el celular el pie tapa la lista", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana María Quispe", "Beto", "Nora Paz"]), ultimos = panel.raiz.querySelector(".ji-fijo .ji-ultimos") as HTMLElement;
    expect([ultimos.hidden, ultimos.textContent]).toEqual([false, "Nora Paz, Beto, Ana Quispe"]);
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => sala.st.ronda !== null && ultimos.hidden !== false);
    expect(ultimos.hidden).toBe(true);
  });

  it("con mucha gente, al lado del botón van los seis últimos", async () => {
    const { panel } = await conGente(salaDeMentira(), ["Ana", "Beto", "Carla", "Dani", "Eva", "Felipe", "Hugo", "Iris"]);
    expect(panel.raiz.querySelector(".ji-fijo .ji-ultimos")?.textContent).toBe("Iris, Hugo, Felipe, Eva, Dani, Carla");
  });

  it("con el resultado a la vista, Cerrar el QR está al lado de Otra ronda y es la acción segunda, y con la lista abierta vuelve abajo", async () => {
    const sala = salaDeMentira(), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar"), cerrar = boton(panel.raiz, ".ji-cerrar-sala");
    expect(cerrar.parentElement?.className).toBe("ji-pie");
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    expect([...panel.raiz.querySelectorAll<HTMLElement>(".ji-acciones button")].filter((b) => !b.hidden)).toEqual([cerrar, sellar]);
    expect([cerrar.classList.contains("primary"), sellar.classList.contains("primary")]).toEqual([false, true]);
    sellar.click();
    await hasta(() => cerrar.parentElement?.className === "ji-pie");
    expect(boton(panel.raiz, ".ji-sellar").textContent).toBe(T.es.jiSellar);
  });

  it("con una sala que no sabe volver a abrir la lista, se juega otra con la misma gente", async () => {
    const sala = salaDeMentira({ servicio: "sin-otra" }), { panel } = await conGente(sala, ["Ana", "Beto"]), sellar = boton(panel.raiz, ".ji-sellar");
    sellar.click();
    await hasta(() => sellar.textContent === T.es.standOtra && !sellar.disabled);
    sellar.click();
    await hasta(() => sellar.textContent === T.es.jiSellar);
    // Los celulares siguen mostrando la ronda anterior con esa lista: si se quitaba a alguien, dejaban de saber quién había salido.
    expect(panel.raiz.querySelectorAll(".ji-nombres li")).toHaveLength(2);
    expect(panel.raiz.querySelectorAll(".ji-quitar")).toHaveLength(0);
    sellar.click();
    await hasta(() => sala.st.ronda?.r === 2);
    expect(sala.st.ronda?.r).toBe(2);
  });

  it("si no se pudo compartir el número, lo dice y «Sellar» reintenta", async () => {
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
    sala.router.mockImplementationOnce(async () => new Response("no", { status: 500 }));
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.raiz.textContent).toContain(T.es.jiErrRonda);
    expect(sala.st.ronda).toBeNull();
    boton(panel.raiz, ".ji-sellar").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(sala.st.ronda).not.toBeNull();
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

  it("al cerrar el QR no dice que venció, aunque el aviso de la sala llegue antes que la respuesta", async () => {
    const sala = salaDeMentira(), { panel } = panelDe(sala);
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const socket = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    socket.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    let suelta = (): void => undefined;
    intervenir(sala, "DELETE", `/sala/${sala.st.id}`, async (real) => {
      const r = await real();
      socket.emitir("close", { code: 1000 });
      await new Promise<void>((s) => (suelta = s));
      return r;
    });
    boton(panel.raiz, ".ji-cerrar-sala").click();
    await hasta(() => panel.raiz.querySelector<HTMLElement>(".ji-inicio")?.hidden === false);
    const avisos = (): string[] => [...panel.raiz.querySelectorAll(".ji-error")].map((x) => x.textContent ?? "");
    expect(avisos()).toEqual(["", ""]);
    suelta();
    await vi.advanceTimersByTimeAsync(0);
    expect(avisos()).toEqual(["", ""]);
    // Si se cierra sola, sí.
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    const otro = sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>;
    otro.emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    otro.emitir("close", { code: 1000 });
    expect(avisos()[0]).toBe(T.es.standSalaVencida);
  });

  it("con gente anotada y sin sortear, el navegador pregunta antes de salir: si no, esperan una ronda que no llega", async () => {
    // Solo lo que escucha este panel: los de otras pruebas siguen en la ventana.
    const escuchan = vi.spyOn(window, "addEventListener"), sala = salaDeMentira(), { panel, clave } = panelDe(sala);
    const alSalir = escuchan.mock.calls.find((c) => c[0] === "beforeunload")?.[1] as (e: Event) => void;
    escuchan.mockRestore();
    const pregunta = (): boolean => {
      const e = new Event("beforeunload", { cancelable: true });
      alSalir(e);
      return e.defaultPrevented;
    };
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    expect(pregunta()).toBe(false);
    for (const [i, x] of ["Ana", "Beto"].entries()) await anotarseEnSala(sala.st.id, clave(), x, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    expect(pregunta()).toBe(true);
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => panel.raiz.querySelector<HTMLElement>(".ji-resultado")?.hidden === false);
    // Con el resultado a la vista también: la ronda que sigue saldría con otro QR, y sus celulares les dicen que ya están adentro.
    expect(pregunta()).toBe(true);
  });

  it("si se va igual, la sala se cierra con un pedido que sale aunque la página se vaya: los celulares no esperan una ronda que no llega", async () => {
    const escuchan = vi.spyOn(window, "addEventListener"), sala = salaDeMentira(), { panel, clave } = panelDe(sala);
    const alIrse = escuchan.mock.calls.find((c) => c[0] === "pagehide")?.[1] as (e: Event) => void;
    escuchan.mockRestore();
    const cierres = (): RequestInit[] => sala.router.mock.calls.filter(([u, i]) => u.endsWith(`/sala/${sala.st.id}`) && i?.method === "DELETE").map(([, i]) => i as RequestInit);
    alIrse(new Event("pagehide"));
    panel.abrir();
    boton(panel.raiz, ".ji-abrir").click();
    await vi.advanceTimersByTimeAsync(0);
    (sala.sockets.at(-1) as InstanceType<typeof sala.SocketDeMentira>).emitir("open");
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, x] of ["Ana", "Beto"].entries()) await anotarseEnSala(sala.st.id, clave(), x, SERVICIO, celular(sala, i + 1));
    await hasta(() => panel.raiz.querySelectorAll(".ji-nombres li").length === 2);
    boton(panel.raiz, ".ji-sellar").click();
    await hasta(() => panel.raiz.querySelector<HTMLElement>(".ji-resultado")?.hidden === false);
    expect(cierres()).toEqual([]);
    // El navegador la guarda entera por si vuelve atrás: la sala sigue, y al volver está como la dejó.
    alIrse(Object.assign(new Event("pagehide"), { persisted: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect([cierres().length, panel.raiz.querySelector<HTMLElement>(".ji-viva")?.hidden, panel.raiz.querySelectorAll(".ji-nombres li").length]).toEqual([0, false, 2]);
    alIrse(new Event("pagehide"));
    expect(cierres().map((i) => i.keepalive)).toEqual([true]);
    await hasta(() => sala.st.borrada);
    // Si el navegador trae de vuelta la página, no muestra una sala que ya no está.
    expect([panel.raiz.querySelector<HTMLElement>(".ji-viva")?.hidden, panel.raiz.querySelector<HTMLElement>(".ji-inicio")?.hidden]).toEqual([true, false]);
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
