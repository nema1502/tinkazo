import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ESPERA_ALTA_MS,
  PARECE_COLGADO_MS,
  SERVICIO,
  abrir,
  acortar,
  alAcortar,
  borrarCorto,
  borrarTodos,
  cifrar,
  cortoGuardado,
  cortosBorrables,
  descifrar,
  enlaceParaElQr,
  esRuta,
  olvidarMemoria,
  puedeBorrar,
  rutaDe,
  valeInsistir,
  type Corto,
} from "./enlace-corto";
import { readFileSync } from "node:fs";
import { T } from "./i18n";
import { eventoUrl } from "./protocol/evento";
import { PROOF_VERSION, decodeProof, proofUrl, type Proof } from "./protocol/proof";

const avisos = vi.hoisted(() => ({ avisarError: vi.fn() }));
vi.mock("./errores/aviso", () => avisos);

const ORIGEN = "https://tinkazo.app";

/** Un `localStorage` de mentira: el de Node no está sin una bandera. */
class Almacen {
  m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
}

/** El servicio de enlaces cortos, en memoria, con lo mismo que contesta el de verdad. */
function servicioFalso(prefijo = "Ab") {
  const guardado = new Map<string, { datos: Uint8Array; borrar: string }>();
  const pedidos: Array<{ url: string; metodo: string; init?: RequestInit }> = [];
  let n = 0;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo, init });
    if (metodo === "POST") {
      const id = `${prefijo}${String(n++).padStart(6, "0")}`;
      const borrar = `permiso-${id}`;
      guardado.set(id, { datos: new Uint8Array(init?.body as Uint8Array), borrar });
      return new Response(JSON.stringify({ id, borrar }), { status: 201 });
    }
    const id = u.split("/").pop() ?? "";
    const fila = guardado.get(id);
    if (metodo === "DELETE") {
      if (!fila) return new Response("{}", { status: 404 });
      const token = new Headers(init?.headers).get("Authorization")?.replace(/^Bearer\s+/, "");
      if (token !== fila.borrar) return new Response("{}", { status: 403 });
      guardado.delete(id);
      return new Response(null, { status: 204 });
    }
    return fila ? new Response(new Uint8Array(fila.datos), { status: 200 }) : new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { f, guardado, pedidos };
}

const comprobante: Proof = {
  v: PROOF_VERSION,
  names: ["María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas"],
  round: 32254977,
  prize: "Polera",
  signature: "ab".repeat(48),
};

let largo = "";
beforeEach(async () => {
  vi.stubGlobal("localStorage", new Almacen());
  olvidarMemoria();
  largo = await proofUrl(comprobante, ORIGEN);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** El id y la clave de un enlace corto. */
const partes = (corto: string): { id: string; clave: string } => {
  const m = /\/c\/([0-9A-Za-z]{8})#([A-Za-z0-9_-]{22})$/.exec(corto);
  return { id: m?.[1] ?? "", clave: m?.[2] ?? "" };
};

describe("enlace corto: ida y vuelta", () => {
  it("acortar da <origen>/c/<id>#<clave>, y abrir devuelve la ruta y el fragmento del largo", async () => {
    const s = servicioFalso();
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(c?.corto).toMatch(/^https:\/\/tinkazo\.app\/c\/[0-9A-Za-z]{8}#[A-Za-z0-9_-]{22}$/);
    expect(c?.borrar).toBe(`permiso-${c?.id}`);
    const { id, clave } = partes(c?.corto ?? "");
    olvidarMemoria();
    const r = await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    expect(r).toMatchObject({ ruta: largo.slice(ORIGEN.length) });
  });

  it("un comprobante con los hashes de sus transacciones (stx, dtx) los conserva al acortarlo y abrirlo", async () => {
    const stx = "66f498d7b937e20209f765bc995121c9e4c85567cd70232e9890c4e2f07cae0e";
    const dtx = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const s = servicioFalso();
    const conHashes = await proofUrl({ ...comprobante, net: "testnet", contract: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", id: "1", stx, dtx }, ORIGEN);
    const c = await acortar(conHashes, { fetch: s.f, origen: ORIGEN });
    expect(c).not.toBeNull();
    const { id, clave } = partes(c?.corto ?? "");
    olvidarMemoria();
    const r = await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    if (!("ruta" in r)) throw new Error("tenía que abrir");
    // La ruta que sale es el largo, tal cual: lo que vea verificar.html trae los dos hashes.
    expect(r.ruta).toBe(conHashes.slice(ORIGEN.length));
    const abierto = await decodeProof(r.ruta.slice(r.ruta.indexOf("#")));
    expect(abierto.stx).toBe(stx);
    expect(abierto.dtx).toBe(dtx);
  });

  it("un evento entero también va y vuelve, aunque su enlace largo pese decenas de KB", async () => {
    const s = servicioFalso();
    // Letras pseudoaleatorias (fijas): con nombres en serie el enlace comprime demasiado.
    let x = 7919;
    const letra = (): string => {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      return "abcdefghijklmnopqrstuvwxyz"[(x >>> 16) % 26] as string;
    };
    const sorteos = Array.from({ length: 12 }, (_, i) => {
      const names = Array.from({ length: 150 }, () => Array.from({ length: 12 }, letra).join(""));
      return { ...comprobante, names, round: comprobante.round + i, ganadores: [names[0] as string] };
    });
    const ev = await eventoUrl("Meetup", sorteos, ORIGEN);
    expect(ev.length).toBeGreaterThan(8_000);
    const c = await acortar(ev, { fetch: s.f, origen: ORIGEN });
    expect(c).not.toBeNull();
    const { id, clave } = partes(c?.corto ?? "");
    const r = await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    expect(r).toMatchObject({ ruta: ev.slice(ORIGEN.length) });
  }, 30_000);
});

describe("enlace corto: lo que se manda", () => {
  it("es [1][IV][cifrado] por POST a /v1, sin Content-Type, y adentro va {v:1,u:ruta}", async () => {
    const s = servicioFalso();
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const post = s.pedidos.find((p) => p.metodo === "POST");
    expect(post?.url).toBe(`${SERVICIO}/v1`);
    expect(new Headers(post?.init?.headers).has("Content-Type")).toBe(false);
    const cuerpo = new Uint8Array(post?.init?.body as Uint8Array);
    expect(cuerpo[0]).toBe(1);
    const ruta = largo.slice(ORIGEN.length);
    const json = JSON.stringify({ v: 1, u: ruta });
    // Versión, IV de 12 bytes, el texto y la etiqueta de 16 bytes de AES-GCM.
    expect(cuerpo.length).toBe(1 + 12 + new TextEncoder().encode(json).length + 16);
    const { clave } = partes(c?.corto ?? "");
    const k = Uint8Array.from(atob(clave.replace(/-/g, "+").replace(/_/g, "/") + "=="), (x) => x.charCodeAt(0));
    expect(k.length).toBe(16);
    expect(await descifrar(new Uint8Array(cuerpo), k)).toBe(json);
  });

  it("el servicio no ve la ruta: los bytes no la traen en claro", async () => {
    const s = servicioFalso();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const cuerpo = new Uint8Array(s.pedidos[0]?.init?.body as Uint8Array);
    const texto = new TextDecoder("latin1").decode(cuerpo);
    expect(texto).not.toContain("verificar.html");
    expect(texto).not.toContain(largo.slice(largo.indexOf("#") + 1, largo.indexOf("#") + 30));
  });

  it("dos claves nuevas dan dos enlaces distintos, y con otra clave no se abre", async () => {
    const s = servicioFalso();
    const a = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    olvidarMemoria();
    vi.stubGlobal("localStorage", new Almacen());
    const b = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(a?.corto).not.toBe(b?.corto);
    const otra = partes(b?.corto ?? "").clave;
    expect(await abrir(partes(a?.corto ?? "").id, otra, { fetch: s.f, origen: ORIGEN })).toEqual({ error: "roto" });
  });
});

describe("enlace corto: solo lleva a un comprobante o a un evento de este sitio", () => {
  it("rutaDe acepta verificar y evento, sin el dominio ni la consulta", () => {
    expect(rutaDe("https://tinkazo.app/verificar.html#zAbC_-9")).toBe("/verificar.html#zAbC_-9");
    expect(rutaDe("https://tinkazo.app/verificar.html?lang=en#rXy")).toBe("/verificar.html#rXy");
    expect(rutaDe("http://localhost:4656/evento.html#zQQ")).toBe("/evento.html#zQQ");
    expect(rutaDe("/verificar.html#zAA")).toBe("/verificar.html#zAA");
  });

  it("rutaDe acepta la dirección corta de la página, y guarda la entera", () => {
    expect(rutaDe("https://tinkazo.app/verificar#zAbC_-9")).toBe("/verificar.html#zAbC_-9");
    expect(rutaDe("https://tinkazo.app/verificar?modo=turnos&lang=en#rXy")).toBe("/verificar.html?modo=turnos#rXy");
    expect(rutaDe("https://tinkazo.app/verificar")).toBeNull();
    expect(rutaDe("https://tinkazo.app/verificarlo#zAA")).toBeNull();
    // Lo guardado en un enlace corto sigue siendo siempre la dirección entera.
    expect(esRuta("/verificar#zAA")).toBe(false);
  });

  it("rutaDe conserva solo el modo válido de la verificación", () => {
    expect(rutaDe("https://tinkazo.app/verificar.html?modo=turnos&lang=en#rXy")).toBe("/verificar.html?modo=turnos#rXy");
    expect(rutaDe("https://tinkazo.app/verificar.html?modo=varias#rXy")).toBe("/verificar.html?modo=varias#rXy");
    expect(rutaDe("https://tinkazo.app/verificar.html?modo=otro#rXy")).toBe("/verificar.html#rXy");
    // El Amigo secreto abre la herramienta y no cambia cómo se verifica: el enlace corto sale igual, sin él.
    expect(rutaDe("https://tinkazo.app/verificar.html?modo=amigo#rXy")).toBe("/verificar.html#rXy");
    expect(esRuta("/verificar.html?modo=turnos#rXy")).toBe(true);
    expect(esRuta("/verificar.html?modo=otro#rXy")).toBe(false);
  });

  it("guarda si las tandas son de una parte del evento, solo en la verificación, y al abrirlo sigue ahí", async () => {
    expect(rutaDe("https://tinkazo.app/verificar.html?lang=en&parte=1#rXy")).toBe("/verificar.html?parte=1#rXy");
    expect(rutaDe("https://tinkazo.app/verificar.html?parte=1&modo=turnos#rXy")).toBe("/verificar.html?modo=turnos&parte=1#rXy");
    expect(rutaDe("https://tinkazo.app/verificar.html?parte=2#rXy")).toBe("/verificar.html#rXy");
    expect(rutaDe("https://tinkazo.app/evento.html?parte=1#rXy")).toBe("/evento.html#rXy");
    expect(esRuta("/verificar.html?parte=2#rXy")).toBe(false);
    const s = servicioFalso("Pt");
    const a = await acortar("https://tinkazo.app/verificar.html?parte=1#rParte", { fetch: s.f, origen: ORIGEN });
    const corto = new URL(a?.corto ?? "");
    expect(await abrir(corto.pathname.split("/").pop() ?? "", corto.hash.slice(1), { fetch: s.f, origen: ORIGEN })).toMatchObject({ ruta: "/verificar.html?parte=1#rParte" });
    // El de la misma tanda sin la marca es otro enlace.
    expect(cortoGuardado("https://tinkazo.app/verificar.html#rParte")).toBeNull();
  });

  it.each([
    "https://api.drand.sh/52db/public/32254977",
    "https://tinkazo.app/verificar.html",
    "https://tinkazo.app/lista.html#zAbC",
    "https://tinkazo.app/index.html#zAbC",
    "javascript:alert(1)//verificar.html#zA",
    "https://tinkazo.app/verificar.html#z<script>",
    "https://tinkazo.app/verificar.html#",
    "no es un enlace",
  ])("rutaDe rechaza %s", (enlace) => {
    expect(rutaDe(enlace)).toBeNull();
  });

  it.each([
    "//evil.example/verificar.html#zA",
    "https://evil.example/verificar.html#zA",
    "javascript:alert(1)",
    "/verificar.html",
    "/lista.html#zAA",
    "/verificar.html#zA b",
    "/verificar.html#zA\n",
    "/../verificar.html#zA",
    "/c/verificar.html#zA",
    42,
    null,
  ])("esRuta rechaza %s", (u) => {
    expect(esRuta(u)).toBe(false);
  });

  it.each([
    "//evil.example/verificar.html#zA",
    "https://evil.example/verificar.html#zA",
    "javascript:alert(1)",
    "/lista.html#zAAA",
  ])("abrir no lleva a %s aunque venga bien cifrado", async (u) => {
    const s = servicioFalso();
    const clave = crypto.getRandomValues(new Uint8Array(16));
    s.guardado.set("Malo0001", { datos: await cifrar(JSON.stringify({ v: 1, u }), clave), borrar: "x" });
    let b = "";
    for (const x of clave) b += String.fromCharCode(x);
    const c = btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await abrir("Malo0001", c, { fetch: s.f, origen: ORIGEN })).toEqual({ error: "roto" });
  });

  it("abrir rechaza otra versión del contenido", async () => {
    const s = servicioFalso();
    const clave = crypto.getRandomValues(new Uint8Array(16));
    s.guardado.set("Malo0002", { datos: await cifrar(JSON.stringify({ v: 2, u: "/verificar.html#zAA" }), clave), borrar: "x" });
    let b = "";
    for (const x of clave) b += String.fromCharCode(x);
    const c = btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await abrir("Malo0002", c, { fetch: s.f, origen: ORIGEN })).toEqual({ error: "roto" });
  });

  it("un id o una clave con otra forma no salen a la red", async () => {
    const s = servicioFalso();
    expect(await abrir("../v1", "a".repeat(22), { fetch: s.f })).toEqual({ error: "roto" });
    expect(await abrir("Ab000000", "corta", { fetch: s.f })).toEqual({ error: "roto" });
    expect(s.pedidos).toHaveLength(0);
  });

  it("dice si no existe, y si la red no contesta", async () => {
    const s = servicioFalso();
    expect(await abrir("Ab999999", "a".repeat(22), { fetch: s.f })).toEqual({ error: "no-existe" });
    const caido = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    expect(await abrir("Ab999999", "a".repeat(22), { fetch: caido })).toEqual({ error: "red" });
    const error500 = (async () => new Response("{}", { status: 500 })) as typeof fetch;
    expect(await abrir("Ab999999", "a".repeat(22), { fetch: error500 })).toEqual({ error: "red" });
  });
});

describe("enlace corto: la ruta del espectador", () => {
  it("rutaDe acepta la espera del espectador en la página de la herramienta", () => {
    const enlace = "https://tinkazo.app/#espectador=eyJ2IjoxfQ";
    expect(rutaDe(enlace)).toBe("/#espectador=eyJ2IjoxfQ");
    expect(esRuta("/#espectador=eyJ2IjoxfQ")).toBe(true);
  });

  it("rutaDe rechaza lo que no es el modo espectador, aunque venga en el fragmento", () => {
    expect(rutaDe("https://tinkazo.app/#sortear")).toBeNull();
    expect(rutaDe("https://tinkazo.app/#espectador=")).toBeNull();
    expect(rutaDe("https://tinkazo.app/#espectador=a b")).toBeNull();
    expect(rutaDe("https://tinkazo.app/index.html#espectador=abc")).toBeNull();
    expect(esRuta("/otra.html#espectador=abc")).toBe(false);
    expect(esRuta("/#espectador")).toBe(false);
  });

  it("ida y vuelta: el corto guarda el enlace del espectador cifrado y lo abre en la misma ruta", async () => {
    const s = servicioFalso();
    const c = await acortar("https://tinkazo.app/#espectador=eyJ2IjoxfQ", { fetch: s.f, origen: ORIGEN });
    expect(c).not.toBeNull();
    const { id, clave } = partes(c?.corto ?? "");
    olvidarMemoria();
    const r = await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    expect(r).toMatchObject({ ruta: "/#espectador=eyJ2IjoxfQ" });
  });
});

describe("enlace corto: si el servicio falla, se comparte el largo", () => {
  it("si fetch falla, acortar da null sin tirar", async () => {
    const caido = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    const raro = (async () => new Response("{}", { status: 201 })) as typeof fetch;
    for (const falla of [caido, raro]) {
      // Si nadie lo estaba esperando, no se avisa que no salió. Si alguien lo pidió, sí.
      avisos.avisarError.mockClear();
      await expect(acortar(largo, { fetch: falla, origen: ORIGEN, callado: true })).resolves.toBeNull();
      expect(avisos.avisarError).not.toHaveBeenCalled();
      await expect(acortar(largo, { fetch: falla, origen: ORIGEN })).resolves.toBeNull();
      expect(avisos.avisarError).toHaveBeenCalledTimes(1);
    }
  });

  it("si tarda más que la espera, da null a tiempo", async () => {
    const nunca = (() => new Promise<Response>(() => undefined)) as typeof fetch;
    const t0 = Date.now();
    await expect(acortar(largo, { fetch: nunca, origen: ORIGEN, espera: 80 })).resolves.toBeNull();
    expect(Date.now() - t0).toBeLessThan(2_000);
  });

  it("quien no llega a esperarlo no lo corta: la respuesta lenta queda para el que sigue, y no se crea otro", async () => {
    const s = servicioFalso();
    let contesta: () => void = () => undefined;
    const lento = (async (...a: Parameters<typeof fetch>) => {
      const r = await s.f(...a);
      await new Promise<void>((listo) => (contesta = listo));
      return r;
    }) as typeof fetch;
    avisos.avisarError.mockClear();
    await expect(acortar(largo, { fetch: lento, origen: ORIGEN, espera: 60 })).resolves.toBeNull();
    // Se avisa una sola vez, por quien lo pidió primero.
    await expect(acortar(largo, { fetch: lento, origen: ORIGEN, espera: 20 })).resolves.toBeNull();
    expect(avisos.avisarError).toHaveBeenCalledTimes(1);
    const espera = acortar(largo, { fetch: lento, origen: ORIGEN, espera: ESPERA_ALTA_MS });
    await vi.waitFor(() => expect(s.guardado.size).toBe(1));
    contesta();
    const [unico] = s.guardado.keys();
    expect((await espera)?.id).toBe(unico);
    expect((await acortar(largo, { fetch: lento, origen: ORIGEN }))?.id).toBe(unico);
    expect(s.pedidos.filter((p) => p.metodo === "POST")).toHaveLength(1);
  });

  it("vale volver a pedirlo si el servicio falló o no se llegó, y no si dijo que no: el cupo lleno o una lista enorme", async () => {
    for (const [estado, vale] of [[0, true], [503, true], [429, false], [413, false], [411, false]] as const) {
      olvidarMemoria();
      const f = (async () => {
        if (!estado) throw new TypeError("Failed to fetch");
        return new Response("{}", { status: estado });
      }) as typeof fetch;
      expect(valeInsistir(largo), String(estado)).toBe(true);
      await expect(acortar(largo, { fetch: f, origen: ORIGEN, callado: true })).resolves.toBeNull();
      expect(valeInsistir(largo), String(estado)).toBe(vale);
    }
  });

  it("una lista que no le entra al servicio no se vuelve a pedir: no sale ni un pedido", async () => {
    const s = servicioFalso(), enorme = `${ORIGEN}/evento.html#${"a".repeat(260 * 1024)}`;
    expect(valeInsistir(enorme)).toBe(true);
    await expect(acortar(enorme, { fetch: s.f, origen: ORIGEN, callado: true })).resolves.toBeNull();
    expect([valeInsistir(enorme), s.pedidos.length]).toEqual([false, 0]);
  });

  describe("si el pedido no contesta", () => {
    /** Un servicio en el que cada pedido contesta cuando la prueba lo dice, y un reloj que la prueba adelanta. */
    function sinContestar() {
      const s = servicioFalso(), contestan: (() => void)[] = [], senales: AbortSignal[] = [], fallan = new Set<number>(), hora = { ms: 1_000 };
      vi.spyOn(performance, "now").mockImplementation(() => hora.ms);
      const f = (async (...a: Parameters<typeof fetch>) => {
        const cual = senales.push(a[1]?.signal as AbortSignal), r = await s.f(...a);
        await new Promise<void>((listo) => contestan.push(listo));
        return fallan.has(cual) ? new Response("{}", { status: 503 }) : r;
      }) as typeof fetch;
      const pedir = (espera = ESPERA_ALTA_MS): Promise<Corto | null> => acortar(largo, { fetch: f, origen: ORIGEN, callado: true, espera });
      const salieron = (n: number): Promise<void> => vi.waitFor(() => expect(contestan).toHaveLength(n));
      return { ids: () => [...s.guardado.keys()], contestan, senales, fallan, hora, pedir, salieron };
    }
    /** Lo que cifra el enlace termina a su tiempo: que no haya salido otro se mira después de que uno igual haya tenido lugar de salir. */
    const unRato = async (): Promise<void> => void (await cifrar("x", new Uint8Array(16)), await new Promise((r) => setTimeout(r, 30)));
    afterEach(() => void vi.restoreAllMocks());

    it("pasado medio minuto, quien vuelve a tocar Mandar no se queda esperándolo: sale otro a la par, y el primero no se corta", async () => {
      const { ids, contestan, senales, hora, pedir, salieron } = sinContestar(), qr = pedir();
      await salieron(1);
      hora.ms += PARECE_COLGADO_MS - 1;
      await expect(pedir(20)).resolves.toBeNull();
      await unRato();
      expect(contestan).toHaveLength(1);
      hora.ms += 1;
      const mandar = pedir();
      await salieron(2);
      // Dos a la vez y no más, por muchas veces que se toque.
      hora.ms += PARECE_COLGADO_MS;
      await expect(pedir(20)).resolves.toBeNull();
      await unRato();
      expect([contestan.length, senales.map((x) => x.aborted)]).toEqual([2, [false, false]]);
      contestan[1]?.();
      // El que contesta sirve a todos los que esperaban, también al QR, que venía de antes.
      expect([(await mandar)?.id, (await qr)?.id]).toEqual([ids()[1], ids()[1]]);
      // La respuesta tardía del primero no cambia el enlace que ya se compartió.
      const oye = vi.fn(), dejar = alAcortar(oye);
      contestan[0]?.();
      await unRato();
      expect([cortoGuardado(largo)?.id, oye.mock.calls.length]).toEqual([ids()[1], 0]);
      dejar();
    });

    it("si el segundo falla, la respuesta tardía del primero igual sirve", async () => {
      const { ids, contestan, fallan, hora, pedir, salieron } = sinContestar(), qr = pedir();
      await salieron(1);
      hora.ms += PARECE_COLGADO_MS;
      const mandar = pedir();
      await salieron(2);
      fallan.add(2);
      contestan[1]?.();
      await unRato();
      contestan[0]?.();
      expect([(await mandar)?.id, (await qr)?.id]).toEqual([ids()[0], ids()[0]]);
    });

    it("cuando vuelve internet se pide otro sin esperar a que alguien toque nada, y al terminar no queda oyendo", async () => {
      const red = new EventTarget();
      vi.stubGlobal("addEventListener", red.addEventListener.bind(red));
      vi.stubGlobal("removeEventListener", red.removeEventListener.bind(red));
      const { ids, contestan, pedir, salieron } = sinContestar(), qr = pedir();
      await salieron(1);
      red.dispatchEvent(new Event("online"));
      await salieron(2);
      contestan[1]?.();
      expect((await qr)?.id).toBe(ids()[1]);
      contestan[0]?.();
      red.dispatchEvent(new Event("online"));
      await unRato();
      expect(contestan).toHaveLength(2);
    });
  });

  it.each([
    ["un cupo lleno", () => new Response(JSON.stringify({ error: "cupo-ip" }), { status: 429 })],
    ["un error del servicio", () => new Response("{}", { status: 503 })],
    ["un id con otra forma", () => new Response(JSON.stringify({ id: "../x", borrar: "a" }), { status: 201 })],
    ["sin permiso para borrar", () => new Response(JSON.stringify({ id: "Ab000001" }), { status: 201 })],
    ["algo que no es JSON", () => new Response("<html>", { status: 201 })],
  ])("con %s, null", async (_, respuesta) => {
    const f = (async () => respuesta()) as typeof fetch;
    await expect(acortar(largo, { fetch: f, origen: ORIGEN })).resolves.toBeNull();
    expect(cortoGuardado(largo)).toBeNull();
  });

  it("un enlace que no es de Tinkazo no sale a la red", async () => {
    const s = servicioFalso();
    await expect(acortar("https://api.drand.sh/x/public/1", { fetch: s.f, origen: ORIGEN })).resolves.toBeNull();
    expect(s.pedidos).toHaveLength(0);
  });
});

describe("enlace corto: este equipo se acuerda", () => {
  it("el mismo enlace largo no crea dos cortos: ni dos pedidos a la vez, ni después", async () => {
    const s = servicioFalso();
    const [a, b] = await Promise.all([acortar(largo, { fetch: s.f, origen: ORIGEN }), acortar(largo, { fetch: s.f, origen: ORIGEN })]);
    expect(a?.corto).toBe(b?.corto);
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(c?.corto).toBe(a?.corto);
    // Y después de recargar (sin memoria), sale de lo guardado.
    olvidarMemoria();
    const d = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(d).toEqual(a);
    expect(s.pedidos.filter((p) => p.metodo === "POST")).toHaveLength(1);
  });

  it("lo guardado no trae el enlace largo, solo su huella", async () => {
    const s = servicioFalso();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const guardado = (localStorage as unknown as Almacen).getItem("tinkazo.cortos") ?? "";
    expect(guardado).not.toContain(largo.slice(largo.indexOf("#") + 1));
    expect(guardado).not.toContain("verificar.html");
  });

  it("avisa a quien escucha cuando sale un corto", async () => {
    const s = servicioFalso();
    const vistos: string[] = [];
    alAcortar((ruta, c) => vistos.push(`${ruta} ${c.id}`));
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(vistos).toContain(`${largo.slice(ORIGEN.length)} ${c?.id}`);
  });

  it("quien deja de escuchar no oye el que sigue, y los demás sí", async () => {
    const s = servicioFalso(), uno = vi.fn(), otro = vi.fn(), dejar = alAcortar(uno);
    alAcortar(otro);
    dejar();
    dejar();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect([uno.mock.calls.length, otro.mock.calls.length]).toEqual([0, 1]);
  });

  it("abrir el propio enlace no le saca el permiso de borrarlo", async () => {
    const s = servicioFalso();
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const { id, clave } = partes(c?.corto ?? "");
    olvidarMemoria();
    await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    expect(puedeBorrar(largo)).toBe(true);
  });

  it("abierto desde otro equipo, se recuerda para volver a compartirlo, pero sin permiso de borrar", async () => {
    const s = servicioFalso();
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const { id, clave } = partes(c?.corto ?? "");
    vi.stubGlobal("localStorage", new Almacen());
    olvidarMemoria();
    await abrir(id, clave, { fetch: s.f, origen: ORIGEN });
    expect(cortoGuardado(largo)?.corto).toBe(c?.corto);
    expect(puedeBorrar(largo)).toBe(false);
    expect(await acortar(largo, { fetch: s.f, origen: ORIGEN })).toMatchObject({ corto: c?.corto });
    expect(s.pedidos.filter((p) => p.metodo === "POST")).toHaveLength(1);
  });
});

describe("enlace corto: borrarlo", () => {
  it("manda DELETE con el permiso, lo olvida y después ya no abre", async () => {
    const s = servicioFalso();
    const c = await acortar(largo, { fetch: s.f, origen: ORIGEN });
    expect(puedeBorrar(largo)).toBe(true);
    expect(await borrarCorto(largo, { fetch: s.f })).toBe(true);
    const del = s.pedidos.find((p) => p.metodo === "DELETE");
    expect(del?.url).toBe(`${SERVICIO}/v1/${c?.id}`);
    expect(new Headers(del?.init?.headers).get("Authorization")).toBe(`Bearer permiso-${c?.id}`);
    expect(cortoGuardado(largo)).toBeNull();
    const { id, clave } = partes(c?.corto ?? "");
    expect(await abrir(id, clave, { fetch: s.f, origen: ORIGEN })).toEqual({ error: "no-existe" });
  });

  it("si el servicio dice que no, sigue guardado; sin permiso, no sale a la red", async () => {
    const s = servicioFalso();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const prohibido = (async () => new Response("{}", { status: 403 })) as typeof fetch;
    expect(await borrarCorto(largo, { fetch: prohibido })).toBe(false);
    expect(puedeBorrar(largo)).toBe(true);
    const otro = await proofUrl({ ...comprobante, round: 1 }, ORIGEN);
    expect(await borrarCorto(otro, { fetch: s.f })).toBe(false);
    expect(s.pedidos.filter((p) => p.metodo === "DELETE")).toHaveLength(0);
  });
});

describe("enlace corto: borrar todos los de este equipo", () => {
  it("borra los que creó este equipo, también uno que ya no tiene su enlace largo a mano, y deja los abiertos de otros", async () => {
    const s = servicioFalso();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    // Un evento al que después se le cambió el nombre: su enlace largo ya es otro, pero su corto sigue guardado.
    const viejo = await proofUrl({ ...comprobante, prize: "Nombre de antes" }, ORIGEN);
    await acortar(viejo, { fetch: s.f, origen: ORIGEN });
    // Uno que llegó de otro equipo: se recuerda para volver a compartirlo, sin permiso de borrar.
    const ajeno = await proofUrl({ ...comprobante, round: 7 }, ORIGEN);
    const otro = servicioFalso("Zz");
    const c = await acortar(ajeno, { fetch: otro.f, origen: ORIGEN });
    const { id, clave } = partes(c?.corto ?? "");
    const guardado = (localStorage as unknown as Almacen).getItem("tinkazo.cortos") ?? "{}";
    const sinPermiso = Object.fromEntries(
      Object.entries(JSON.parse(guardado) as Record<string, { i: string; b: string }>).map(([k, x]) => [k, x.i === id ? { ...x, b: "" } : x]),
    );
    (localStorage as unknown as Almacen).setItem("tinkazo.cortos", JSON.stringify(sinPermiso));
    olvidarMemoria();
    expect(cortosBorrables()).toBe(2);
    expect(await borrarTodos({ fetch: s.f })).toEqual({ borrados: 2, fallaron: 0 });
    expect(cortosBorrables()).toBe(0);
    expect(s.guardado.size).toBe(0);
    expect(cortoGuardado(ajeno)?.id).toBe(id);
    expect(await abrir(id, clave, { fetch: otro.f, origen: ORIGEN })).toMatchObject({ ruta: ajeno.slice(ORIGEN.length) });
  });

  it("si la red falla, dice cuántos no se borraron y los deja guardados", async () => {
    const s = servicioFalso();
    await acortar(largo, { fetch: s.f, origen: ORIGEN });
    const caido = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    expect(await borrarTodos({ fetch: caido })).toEqual({ borrados: 0, fallaron: 1 });
    expect(puedeBorrar(largo)).toBe(true);
  });
});

describe("enlace corto: el QR del resultado en grande", () => {
  // Desde el 21 de octubre de 2026, mostrar en grande arma el enlace corto, así
  // el QR se lee desde el fondo de la sala. El final del show que arrancó desde
  // la espera en grande es mostrarlo en grande: también lo pide, sin que el QR
  // espere al servicio más que un momento.
  const CORTO = `${ORIGEN}/c/Ab000001#${"A".repeat(22)}`;
  const sale = (ms: number, corto: string | null): Promise<Corto | null> =>
    new Promise((r) => setTimeout(() => r(corto ? { corto, id: "Ab000001", borrar: "permiso" } : null), ms));

  afterEach(() => {
    vi.useRealTimers();
  });

  it("si el corto sale a tiempo, el QR sale una sola vez, ya corto", async () => {
    vi.useFakeTimers();
    const p = enlaceParaElQr(largo, sale(300, CORTO), 2_000);
    await vi.advanceTimersByTimeAsync(300);
    const r = await p;
    expect(r.ahora).toBe(CORTO);
    await expect(r.despues).resolves.toBeNull();
  });

  it("si tarda, el QR sale con el largo a los dos segundos y cambia al corto cuando sale", async () => {
    vi.useFakeTimers();
    let listo = false;
    const p = enlaceParaElQr(largo, sale(3_500, CORTO), 2_000).then((r) => {
      listo = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = await p;
    expect(r.ahora).toBe(largo);
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(r.despues).resolves.toBe(CORTO);
  });

  it("si el servicio falla, queda el largo, enseguida y sin cambiar después", async () => {
    vi.useFakeTimers();
    const p = enlaceParaElQr(largo, sale(200, null), 2_000);
    await vi.advanceTimersByTimeAsync(200);
    const r = await p;
    expect(r.ahora).toBe(largo);
    await expect(r.despues).resolves.toBeNull();
  });

  it("si el pedido tira, también queda el largo", async () => {
    const r = await enlaceParaElQr(largo, Promise.reject(new Error("x")), 2_000);
    expect(r.ahora).toBe(largo);
    await expect(r.despues).resolves.toBeNull();
  });

  it("sin pedido, como en la demo, el largo y nada más, sin esperar", async () => {
    const t0 = Date.now();
    const r = await enlaceParaElQr(largo, null, 2_000);
    expect(r.ahora).toBe(largo);
    await expect(r.despues).resolves.toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("con el servicio contestando, el corto que arma acortar", async () => {
    const s = servicioFalso();
    const r = await enlaceParaElQr(largo, acortar(largo, { fetch: s.f, origen: ORIGEN }), 2_000);
    expect(r.ahora).toMatch(/^https:\/\/tinkazo\.app\/c\/Ab000000#[A-Za-z0-9_-]{22}$/);
    expect(s.pedidos.filter((x) => x.metodo === "POST")).toHaveLength(1);
  });

  it("el final del show que arrancó desde la espera pide el corto, salvo en la demo y en el ensayo", () => {
    const draw = readFileSync("src/ui/draw.ts", "utf8");
    const resultado = /function resultadoEnGrande[\s\S]*?\n}/.exec(draw)?.[0] ?? "";
    // `sinGrabar()` es la demo o el ensayo (ensayo-modo.ts): ninguno guarda nada en ningún lado.
    expect(resultado).toMatch(/mostrarResultado\(enlace, \{ corto: !sinGrabar\(\), volverA \}\)/);
  });

  it("los términos dicen que también se arma ahí, en los dos idiomas", () => {
    expect(T.es.tmCortoB).toContain("al final de un sorteo que arrancó desde la espera en grande");
    expect(T.en.tmCortoB).toContain("at the end of a draw started from the wait on the big screen");
    expect(readFileSync("terminos.html", "utf8")).toContain("al final de un sorteo que arrancó desde la espera en grande");
  });

  it("los términos dicen que un evento con dirección deja copias solas y que no vencen, y al aceptar la dirección también se lee (#854)", () => {
    expect(T.es.tmCortoB).toContain("En un evento con dirección, cada sorteo deja sola otra copia con todas las listas, y sacar la dirección no la borra. La copia del comprobante o del evento no vence");
    // Se borra con su enlace, y con la dirección se llega solo a la última.
    expect(T.es.tmCortoB).toContain("con el enlace y la borramos. Con la dirección del evento, solo la última copia: para las anteriores hace falta el enlace de cada una.");
    expect(T.en.tmCortoB).toContain("In an event with an address, each draw leaves another copy on its own with all the lists, and removing the address doesn't delete it. The copy of the receipt or of the event doesn't expire");
    expect(T.en.tmCortoB).toContain("with the link and we delete it. With the event's address, only the latest copy: for the earlier ones we need the link of each.");
    expect([T.es.nomSabeEvento, T.en.nomSabeEvento]).toEqual([expect.stringContaining("la copia de la lista no"), expect.stringContaining("the copy of the list doesn't")]);
  });

  it("los términos dicen qué copia de la lista queda para los celulares: la de la espera y la de invitar, y no la de la lista en grande", () => {
    expect(T.es.tmCortoB).toContain("Cuando se abre la espera de un sorteo sellado, o si invitás a verlo en vivo, queda igual una copia de la lista");
    expect(T.es.tmCortoB).toContain("Sin un en vivo abierto, la lista en grande no deja ninguna copia");
    expect(T.en.tmCortoB).toContain("When the wait of a sealed draw opens, or if you invite people to watch live, a copy of the list is also kept");
    expect(T.en.tmCortoB).toContain("With no live view open, showing the list full screen keeps no copy");
    // La página trae el mismo texto que el diccionario.
    expect(readFileSync("terminos.html", "utf8")).toContain(`<p data-i="tmCortoB">${T.es.tmCortoB}</p>`);
  });
});
