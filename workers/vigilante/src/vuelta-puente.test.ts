// Los avisos del puente a Stellar (issue 486), con el estado que arma el puente de verdad, un KV, un correo y un reloj de mentira.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MundoFalso as MundoDelPuente, CLAVE_LEER, DOLARES, entornoDePrueba } from "../../puente/src/mundo-falso";
import type { EntornoDelPuente } from "../../puente/src/config";
import { Servicio } from "../../puente/src/servicio";
import worker from "./index";
import { urlDelPuente } from "./config";
import { HORA, MINUTO, mundoFalso } from "./mundo-falso";
import { FICHAS, mensajeDeArregloDelPuente, mensajeDelPuente } from "./puente-mensaje";
import { CLAVE_PUENTE, pasoPuente, problemasDelPuente } from "./vuelta-puente";

const PUENTE = "https://puente.tinkazo.app";
/** Un estado del puente de verdad, prendido y sin nada que avisar. */
const estadoDe = async (cambios: Partial<EntornoDelPuente> = {}, preparar: (w: MundoDelPuente) => void = () => undefined, ahora?: number) => {
  const w = new MundoDelPuente();
  if (ahora) w.ahora = ahora;
  w.saldo = DOLARES(12) + w.red.resto;
  preparar(w);
  const s = new Servicio(entornoDePrueba(cambios), w.sql, { puertos: w.puertos(), ahora: () => w.ahora });
  await s.vuelta();
  return JSON.parse(JSON.stringify(s.estado())) as Record<string, unknown>;
};

async function mundo(extra: Record<string, unknown> = {}) {
  const puente = { estado: {} as Record<string, unknown>, falla: null as number | "red" | null, pedidos: [] as Array<{ url: string; clave: string | null; redirect?: string }> };
  const m = mundoFalso({ env: { PUENTE_URL: PUENTE, PUENTE_CLAVE_LEER: CLAVE_LEER, ...extra } });
  const base = await estadoDe({}, undefined, m.reloj.ahora);
  puente.estado = base;
  const otro = m.dep.fetch;
  m.dep.fetch = (async (url: string, init?: RequestInit) => {
    if (new URL(url).origin !== PUENTE) return otro(url, init);
    puente.pedidos.push({ url, clave: new Headers(init?.headers).get("Authorization"), redirect: init?.redirect });
    if (puente.falla === "red") throw new TypeError("fetch failed");
    return puente.falla ? new Response("{}", { status: puente.falla }) : Response.json(puente.estado);
  }) as typeof fetch;
  const ponerAtencion = (...atencion: object[]) => void (puente.estado = { ...base, atencion });
  return {
    ...m,
    puente,
    base,
    ponerAtencion,
    paso: async (ms = 10 * MINUTO) => {
      m.reloj.ahora += ms;
      if (puente.estado.ultimaVuelta !== null && puente.estado.ultimaVuelta !== "vieja") puente.estado = { ...puente.estado, ultimaVuelta: new Date(m.reloj.ahora - MINUTO).toISOString() };
      await pasoPuente(m.env, m.dep);
    },
  };
}

describe("cuándo mira", () => {
  it("sin la dirección o sin la clave no pide, no avisa y no escribe nada: queda igual que antes", async () => {
    for (const extra of [{ PUENTE_URL: undefined }, { PUENTE_URL: "" }, { PUENTE_CLAVE_LEER: undefined }, { PUENTE_CLAVE_LEER: " " }, { PUENTE_URL: "https://otro.example.org" }, { PUENTE_URL: "http://puente.tinkazo.app" }]) {
      const m = await mundo(extra);
      m.puente.falla = 500;
      for (let i = 0; i < 3; i++) await m.paso();
      expect(m.puente.pedidos, JSON.stringify(extra)).toEqual([]);
      expect([m.correo.enviados.length, m.libro.escrituras]).toEqual([0, 0]);
    }
  });

  it("la clave viaja solo a un servicio de tinkazo.app, por https, y el pedido no sigue redirecciones", async () => {
    const m = await mundo({ PUENTE_CLAVE_LEER: `${CLAVE_LEER}\n` });
    await m.paso();
    expect(m.puente.pedidos).toEqual([{ url: `${PUENTE}/v1/estado`, clave: `Bearer ${CLAVE_LEER}`, redirect: "manual" }]);
    for (const mala of [undefined, "", "puente.tinkazo.app", "https://tinkazo.app.example.org", "https://x@puente.tinkazo.app", "https://puente.tinkazo.app:8443"]) expect(urlDelPuente(mala)).toBeNull();
  });

  it("todo en orden: ni un correo ni una escritura, tampoco apagado o recién desplegado", async () => {
    const m = await mundo();
    for (const estado of [m.base, await estadoDe({ PUENTE: "0" }), await estadoDe({ PUENTE: "0", PUENTE_LLAVE_ORIGEN: "", PUENTE_PAGADORA: "" }), await estadoDe({ PUENTE_ENSAYO: "1" })]) {
      m.puente.estado = estado;
      await m.paso();
      await m.paso();
    }
    expect([m.correo.enviados.length, m.libro.escrituras]).toEqual([0, 0]);
  });
});

describe("qué avisa", () => {
  const casos: Array<[string, Record<string, unknown>, string, string]> = [
    ["un pase que lleva más de una hora", { motivo: "pase-lento" }, "Un pase del puente lleva más de una hora", "scripts/puente.mjs ver"],
    ["uno que quedó a mano", { motivo: "comprobante-distinto" }, "El comprobante de Circle no es el del pase", "reintentar"],
    ["comisión para menos de cinco pases en Polygon", { motivo: "poca-comision-origen" }, "Al puente le queda poca comisión en Polygon", "Mandá POL"],
    ["y en Stellar", { motivo: "poca-comision-stellar" }, "Al puente le quedan pocos XLM", "Mandá XLM"],
  ];
  it.each(casos)("%s: una vez, el recordatorio a las 23 horas y el arreglo", async (_, aviso, asunto, hacer) => {
    const m = await mundo();
    m.ponerAtencion({ desde: "2026-11-14T09:00:00.000Z", ...aviso });
    await m.paso();
    await m.paso();
    expect(m.asuntos()).toEqual([asunto]);
    expect(m.correo.enviados[0]?.text).toContain(hacer);
    expect(m.correo.enviados[0]?.text).toContain("docs/operacion.md");
    await m.paso(23 * HORA);
    expect(m.asuntos().slice(1)).toEqual([`Sigue: ${asunto}`]);
    m.ponerAtencion();
    await m.paso();
    await m.paso();
    expect(m.asuntos().slice(2)).toEqual([`Arreglado: ${asunto}`]);
  });

  it("una salida de afuera dice qué hacer en orden y lleva el número, y otra salida vuelve a avisar", async () => {
    const m = await mundo();
    const [uno, dos] = [`0x${"a".repeat(64)}`, `0x${"b".repeat(64)}`];
    m.ponerAtencion({ motivo: "salida-de-afuera", numero: uno, cuantas: 1 });
    await m.paso();
    await m.paso();
    m.ponerAtencion({ motivo: "salida-de-afuera", numero: dos, cuantas: 2 });
    await m.paso();
    await m.paso();
    expect(m.asuntos()).toEqual(Array(2).fill("Salió plata de la cuenta de paso y no la sacó el puente"));
    expect(m.correo.enviados[0]?.text).toContain(uno);
    const t = m.correo.enviados[1]?.text ?? "";
    expect(t).toContain(dos);
    const pasos = ["cerrá el cobro con QR", "pasar ahora, una sola vez", "no insistas y cambiá la cuenta"].map((p) => t.indexOf(p));
    expect(pasos.every((p) => p > 0) && [...pasos].sort((a, b) => a - b).join() === pasos.join()).toBe(true);
  });

  it("con una variable mal puesta en el medio de un robo no da nada por arreglado, y al corregirla no repite el aviso", async () => {
    const m = await mundo();
    const w = new MundoDelPuente();
    w.ahora = m.reloj.ahora;
    w.saldo = DOLARES(12) + w.red.resto;
    const s = (cambios: Partial<EntornoDelPuente> = {}) => new Servicio(entornoDePrueba(cambios), w.sql, { puertos: w.puertos(), ahora: () => w.ahora });
    const leer = async (x: Servicio) => {
      await x.vuelta();
      m.puente.estado = JSON.parse(JSON.stringify(x.estado())) as Record<string, unknown>;
      await m.paso();
    };
    await s().vuelta();
    w.avanzar(5 * MINUTO);
    w.robar(DOLARES(7));
    w.avanzar(5 * MINUTO);
    await leer(s());
    // Como en la guía: la llave nueva ya está cargada y la cuenta nueva todavía no se desplegó.
    for (let i = 0; i < 2; i++) await leer(s({ PUENTE_LLAVE_ORIGEN: "0b".repeat(32) }));
    await leer(s());
    const salio = "Salió plata de la cuenta de paso y no la sacó el puente";
    expect(m.asuntos()).toEqual([salio, "El puente está apagado: algo mal escrito", "Arreglado: El puente está apagado: algo mal escrito"]);
    // Darla por vista no es un arreglo: el correo dice que alguien lo hizo.
    await s().operar("visto");
    await leer(s());
    expect(m.asuntos().at(-1)).toBe("Dieron por vista la plata que salió de la cuenta");
    expect(m.correo.enviados.at(-1)?.text).toContain("Si no fue nadie del equipo, cambiá esa clave");
  });

  /** El puente de verdad y el vigilante, cada uno con su vuelta. */
  async function juntos(cambios: Partial<EntornoDelPuente> = {}, dolares = 12) {
    const m = await mundo();
    const w = new MundoDelPuente();
    w.ahora = m.reloj.ahora;
    w.saldo = DOLARES(dolares) + w.red.resto;
    const s = new Servicio(entornoDePrueba(cambios), w.sql, { puertos: w.puertos(), ahora: () => w.ahora });
    const leer = async (ms = 10 * MINUTO) => {
      await s.vuelta();
      m.puente.estado = JSON.parse(JSON.stringify(s.estado())) as Record<string, unknown>;
      await m.paso(ms);
    };
    /** Da vueltas al puente hasta que quede quieto. */
    const andar = async () => {
      for (let i = 0; i < 80; i++) {
        const { enMs } = await s.vuelta();
        if (!s.libro.vivo() && enMs >= MINUTO) return;
        w.avanzar(Math.max(1, enMs));
      }
    };
    return { m, w, s, leer, andar };
  }

  it("una salida que dieron por vista entre dos vueltas igual manda su correo, una sola vez", async () => {
    const { m, w, s, leer } = await juntos();
    await leer();
    w.avanzar(MINUTO);
    const numero = w.robar(DOLARES(3));
    w.avanzar(MINUTO);
    await s.vuelta();
    expect(await s.operar("visto")).toMatchObject({ ok: true });
    expect((s.estado().atencion as unknown[]).length).toBe(0);
    m.correo.falla = "E_TEMPORAL";
    await leer();
    m.correo.falla = null;
    for (let i = 0; i < 3; i++) await leer();
    expect(m.asuntos()).toEqual(["Salió plata de la cuenta de paso y ya la dieron por vista"]);
    expect(m.correo.enviados[0]?.text).toContain(numero);
    expect(m.correo.enviados[0]?.text).toContain("cambiá la clave de operar");
    // Otra más, con la primera ya avisada.
    w.avanzar(MINUTO);
    w.robar(DOLARES(3));
    w.avanzar(MINUTO);
    await s.vuelta();
    await s.operar("visto");
    await leer();
    expect(m.asuntos()).toHaveLength(2);
  });

  it("dar por vista una salida ya avisada se dice aunque en la misma vuelta aparezca otra cosa", async () => {
    const m = await mundo();
    m.ponerAtencion({ motivo: "salida-de-afuera", numero: `0x${"a".repeat(64)}`, cuantas: 1 });
    await m.paso();
    m.ponerAtencion({ motivo: "sin-pagadora" });
    await m.paso();
    expect(m.asuntos().slice(1)).toEqual(["La cuenta que paga las llegadas no existe", "Dieron por vista la plata que salió de la cuenta"]);
  });

  it("otra salida sin saber en qué transacción fue vuelve a avisar aunque la anterior siga sin verse", async () => {
    const m = await mundo();
    const salida = { motivo: "salida-de-afuera", numero: null, cuantas: 1 };
    for (const cuantas of [1, 1, 2, 2]) {
      m.puente.estado = { ...m.base, atencion: [salida], salidas: { cuantas, ultima: null } };
      await m.paso();
    }
    expect(m.asuntos()).toEqual(Array(2).fill("Salió plata de la cuenta de paso y no la sacó el puente"));
  });

  it.each(["pausar", "cortar"] as const)("%s como pide el correo no da nada por arreglado, y al seguir no lo repite ni lo olvida", async (accion) => {
    const { m, w, s, leer, andar } = await juntos({}, 60);
    w.deshace = 3;
    for (let i = 0; i < 12 && s.libro.falladosSeguidos() < 3; i++) {
      await andar();
      w.avanzar(40 * MINUTO);
    }
    await leer();
    const asunto = "Polygon deshace los pases del puente";
    expect(m.asuntos()).toEqual([asunto]);
    await s.operar(accion);
    for (let i = 0; i < 3; i++) await leer();
    expect(m.asuntos()).toEqual([asunto]);
    await s.operar("seguir");
    await leer();
    expect(m.asuntos()).toEqual([asunto]);
    // Recién cuando uno llega está arreglado.
    for (let i = 0; i < 12 && !w.entregas.length; i++) {
      await andar();
      w.avanzar(40 * MINUTO);
    }
    await leer();
    expect(m.asuntos()).toEqual([asunto, `Arreglado: ${asunto}`]);
  });

  it("en pausa sigue diciendo lo que sí se sabe: que el pase terminó, que dieron por vista una salida y que hay plata quieta", async () => {
    const m = await mundo();
    const pausa = (...atencion: object[]) => void (m.puente.estado = { ...m.base, como: "en-pausa", atencion });
    pausa({ motivo: "pase-lento" }, { motivo: "sin-comision-stellar" });
    await m.paso();
    pausa({ motivo: "plata-parada" });
    await m.paso();
    pausa();
    await m.paso();
    expect(m.asuntos().slice(1)).toEqual(["Hay plata quieta en la cuenta de paso", "Arreglado: Hay plata quieta en la cuenta de paso"]);
    expect(m.correo.enviados[1]?.text).toContain("El puente está en pausa: no empieza pases hasta que le pidas seguir.");
    // Lo de la comisión se sabe al seguir.
    m.puente.estado = m.base;
    await m.paso();
    expect(m.asuntos().at(-1)).toBe("Arreglado: El puente se quedó sin XLM");
  });

  it("olvidado en pausa, el correo de la plata quieta sale solo", async () => {
    const { m, w, s, leer } = await juntos({}, 60);
    await s.operar("pausar");
    for (let i = 0; i < 40; i++) {
      await leer();
      w.avanzar(10 * MINUTO);
    }
    expect(m.asuntos()).toEqual(["Hay plata quieta en la cuenta de paso"]);
  });

  it("lo que ya se avisó no se da por arreglado mientras el puente no puede mirar", async () => {
    const m = await mundo();
    m.ponerAtencion({ motivo: "pase-lento" });
    await m.paso();
    m.puente.estado = { ...m.base, como: "mal-configurado", mal: ["PUENTE_TOPE"], atencion: [] };
    await m.paso();
    await m.paso();
    expect(m.asuntos().filter((a) => a.startsWith("Arreglado"))).toEqual([]);
    m.puente.estado = m.base;
    await m.paso();
    expect(m.asuntos().at(-1)).toMatch(/^Arreglado: .* y 1 más$/);
  });

  it("una variable mal escrita, o prendido sin terminar de configurar, con el nombre y nunca el valor", async () => {
    const m = await mundo();
    m.puente.estado = await estadoDe({ PUENTE: "0", PUENTE_TOPE: "cien", PUENTE_LLAVE_ORIGEN: "valor-secreto-mal-pegado" });
    await m.paso();
    expect(m.asuntos()).toEqual(["El puente está apagado: algo mal escrito"]);
    expect(m.correo.enviados[0]?.text).toContain("Cuál: PUENTE_TOPE.");
    m.puente.estado = await estadoDe({ PUENTE_LLAVE_LLEGADA: "" });
    await m.paso();
    expect(m.asuntos()[1]).toBe("El puente está prendido y le falta algo");
    expect(JSON.stringify(m.correo.enviados)).not.toMatch(/valor-secreto|cien"/);
  });

  it("que no conteste dos vueltas seguidas, y con una sola nada. Lo que ya se avisó no se repite al volver", async () => {
    const m = await mundo();
    m.ponerAtencion({ motivo: "pase-lento" });
    await m.paso();
    m.puente.falla = "red";
    await m.paso();
    m.puente.falla = null;
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
    m.puente.falla = 500;
    for (let i = 0; i < 4; i++) await m.paso();
    expect(m.asuntos().slice(1)).toEqual(["El puente no contesta"]);
    m.puente.falla = null;
    await m.paso();
    await m.paso();
    expect(m.asuntos().slice(2)).toEqual(["Arreglado: El puente no contesta"]);
    expect(m.correo.enviados.at(-1)?.text).toContain("Sigue: Un pase del puente lleva más de una hora.");
  });

  it("que conteste sin trabajar: media hora sin una vuelta, o ninguna en dos lecturas", async () => {
    const m = await mundo();
    m.puente.estado = { ...m.base, ultimaVuelta: null };
    await m.paso();
    expect(m.asuntos()).toEqual([]);
    await m.paso();
    expect(m.asuntos()).toEqual(["El puente contesta pero no está trabajando"]);
    const ahora = Date.parse("2027-01-01T12:00:00Z");
    const hace = (min: number) => problemasDelPuente({ ...m.base, ultimaVuelta: new Date(ahora - min * MINUTO).toISOString() }, ahora, 0);
    expect([hace(30), hace(31)]).toEqual([[], ["sin-vueltas"]]);
  });

  it("que no acepte la clave, o conteste algo que no se entiende, y ninguna de las dos da algo por arreglado", async () => {
    const m = await mundo();
    m.ponerAtencion({ motivo: "pase-lento" });
    await m.paso();
    m.puente.falla = 401;
    await m.paso();
    m.puente.falla = null;
    m.puente.estado = { servicio: "otro" };
    await m.paso();
    expect(m.asuntos().slice(1)).toEqual(["El puente no acepta la clave del vigilante", "No se entiende lo que contesta el puente"]);
    for (const raro of [null, [], {}, { ...m.base, atencion: null }, { ...m.base, atencion: [{}] }, { ...m.base, atencion: [{ motivo: "<b>hola</b>" }] }, { ...m.base, mal: [5] }]) expect(problemasDelPuente(raro, 0, 0)).toBeNull();
  });

  it("si el correo no sale, no se da por avisado y la vuelta que sigue lo reintenta", async () => {
    const m = await mundo();
    m.ponerAtencion({ motivo: "pase-lento" });
    m.correo.falla = "E_TEMPORAL";
    await m.paso();
    m.correo.falla = null;
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
    // Con el KV caído no se sabe qué se avisó: no manda nada.
    m.libro.fallaLectura = true;
    m.ponerAtencion({ motivo: "sin-pagadora" });
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
  });

  it("con un robo de verdad en el mundo de mentira del puente, el correo sale con sus cifras", async () => {
    const m = await mundo();
    const w = new MundoDelPuente();
    w.ahora = m.reloj.ahora;
    w.saldo = DOLARES(12) + w.red.resto;
    const s = new Servicio(entornoDePrueba(), w.sql, { puertos: w.puertos(), ahora: () => w.ahora });
    await s.vuelta();
    w.avanzar(5 * MINUTO);
    const numero = w.robar(DOLARES(7));
    w.avanzar(5 * MINUTO);
    await s.vuelta();
    m.puente.estado = JSON.parse(JSON.stringify(s.estado())) as Record<string, unknown>;
    await m.paso();
    expect(m.correo.enviados[0]?.text).toContain(numero);
    expect(m.correo.enviados[0]?.text).toMatch(/En la cuenta de paso hay 5,50 dólares\.\nLa comisión alcanza para \d+ pases en Polygon y 380 llegadas en Stellar\./);
  });
});

describe("lo que quedó de la cuenta anterior", () => {
  it("si quedó a mano, el correo dice el motivo, el número y que se pida reintentar", async () => {
    const m = await mundo();
    const numero = `0x${"c".repeat(64)}`;
    m.ponerAtencion({ motivo: "cuenta-anterior", numero }, { motivo: "llegada-falla", numero });
    await m.paso();
    const texto = m.correo.enviados[0]?.text ?? "";
    for (const x of ["Quedó un pase a la mitad con la cuenta de paso anterior.", "La llegada de un pase falla en Stellar.", numero, "a-mano", "reintentar"]) expect(texto).toContain(x);
    expect(FICHAS["cuenta-anterior"].pasa).not.toMatch(/lo termina solo\.$/);
  });

  it("donde hay que terminar un envío con el guion, dice todo lo que hace falta para que lo mande", () => {
    for (const [clave, f] of Object.entries(FICHAS)) {
      if (f.hacer.includes("puente.mjs terminar")) for (const x of ["--si", "PUENTE_LLAVE_LLEGADA"]) expect(f.hacer, clave).toContain(x);
    }
    expect(FICHAS["comprobante-vence"].hacer).toContain("puente.mjs terminar");
  });

  it("después de pases deshechos dice que se pida pasar, que es lo que saltea la espera", () => {
    expect(FICHAS["pases-deshechos"].hacer).toContain("pasar");
  });
});

describe("cómo está escrito", () => {
  const ahora = new Date(0);
  it("cada aviso entra en la pantalla bloqueada, dice qué hacer y cumple las reglas de escritura", () => {
    for (const [clave, f] of Object.entries(FICHAS)) {
      const m = mensajeDelPuente([clave], false, { dolares: "5,50", pasesOrigen: 1, pasesStellar: 2, envio: null, anterior: null, como: "cortado" }, ahora);
      expect(f.asunto.length, clave).toBeLessThanOrEqual(64);
      expect(m.texto).toContain(`Qué hacer: ${f.hacer}`);
      for (const t of [f.asunto, f.pasa, f.hacer, m.texto, mensajeDeArregloDelPuente([clave], [], null, ahora).texto]) {
        expect(t, clave).not.toMatch(/[;\u00ab\u00bb\u2013\u2014\u00b7\u2192]/);
        expect(t, clave).not.toMatch(/nonce|hash|gas\b|RPC|endpoint|token|trustline/i);
      }
      expect(f.pasa.endsWith(".") && f.hacer.endsWith("."), clave).toBe(true);
    }
  });

  it("la hoja de operación tiene una fila por cada asunto, con las mismas palabras que el correo", () => {
    const hoja = readFileSync(new URL("../../../docs/operacion.md", import.meta.url), "utf8");
    for (const f of Object.values(FICHAS)) expect(hoja).toContain(`| **${f.asunto}** | ${f.pasa} | ${f.hacer} |`);
  });
});

it("el reloj del vigilante corre el paso del puente, y una falla suya no tumba la vuelta", async () => {
  const m = await mundo();
  const vistos: string[] = [];
  const antes = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => (vistos.push(new URL(String(url)).origin), m.dep.fetch(url, init))) as typeof fetch;
  try {
    m.puente.falla = 500;
    await worker.scheduled({ scheduledTime: 0, cron: "" }, m.env, { waitUntil: () => undefined });
  } finally {
    globalThis.fetch = antes;
  }
  expect(vistos).toContain(PUENTE);
  expect(JSON.parse(m.libro.datos.get(CLAVE_PUENTE) ?? "{}")).toMatchObject({ sinRespuesta: 1, claves: [] });
});
