// El paso del protocolo y de los costos en el vigilante (issue 220), de punta a punta con la red de mentira: la línea
// base pedida al portero (sin llaves), el RPC de cada red simulado, el KV, el correo y Telegram de mentira. Nada toca
// una red de verdad, y nada cruza con la vuelta del portero: es un paso propio, al lado.
import { describe, expect, it } from "vitest";
import type { Dependencias, Entorno, Libro } from "./vuelta";
import { CLAVE_PROTOCOLO, RUTA_LINEA_BASE, pasoProtocolo } from "./vuelta-protocolo";

// ---------- las figuras: libro, correo, red ----------

const AHORA = Date.UTC(2026, 10, 20, 12, 0, 0);
const PORTERO = "https://pm.tinkazo.app";
const DESTINO = "dueno@example.org";
const BOT = "123456:token-inventado-del-bot";
const CHAT = "987654321";

class LibroFalso implements Libro {
  datos = new Map<string, string>();
  lecturas = 0;
  escrituras = 0;
  fallaLectura = false;
  fallaEscritura = false;
  async get(clave: string): Promise<string | null> {
    this.lecturas += 1;
    if (this.fallaLectura) throw new Error("kv-caido");
    return this.datos.get(clave) ?? null;
  }
  async put(clave: string, valor: string): Promise<void> {
    this.escrituras += 1;
    if (this.fallaEscritura) throw new Error("kv-caido");
    this.datos.set(clave, valor);
  }
}

class CorreoFalso {
  enviados: Array<{ subject: string; text: string; to: string[] }> = [];
  falla: string | null = null;
  async send(m: { subject: string; text: string; to: string[] }): Promise<{ messageId: string }> {
    if (this.falla) throw Object.assign(new Error(`falla del correo: ${this.falla}`), { code: this.falla });
    this.enviados.push(m);
    return { messageId: `id-${this.enviados.length}` };
  }
}

/** Los parámetros de la red de mentira: lo mismo que espera la línea base de mentira, en las dos redes. */
const PARAMETROS = {
  contract_ledger_cost_v0: { fee_write_ledger_entry: "1250", fee_disk_read1_kb: "223" },
  state_archival: { max_entry_ttl: 3110400 },
};
const lineaBaseDeMentira = (protocolo = 29) => ({
  version: 1,
  updated: "2026-11-20T00:00:00.000Z",
  networks: { testnet: { params: { protocol_version: protocolo, ...PARAMETROS } }, mainnet: { params: { protocol_version: 29, ...PARAMETROS } } },
});

interface RedDeMentira {
  protocolo?: number;
  extras?: Record<string, unknown>;
  omitir?: string;
  ledger?: number;
  /** Cuántos segundos hace que cerró el ledger que contesta el nodo. Por omisión, recién. */
  antiguedadS?: number;
  latest?: Record<string, unknown>;
  falla?: boolean;
  /** El nodo contesta 200 pero sin ningún ajuste. */
  sinAjustes?: boolean;
  /** El `latestLedger` que traen los ajustes, si es otro que el del ledger. */
  ajustesLedger?: number;
  /** Los ajustes vienen sin `latestLedger`. */
  sinLatestLedgerEnAjustes?: boolean;
}

interface Encendido {
  /** Qué contesta la ruta de la línea base. Por omisión, la de mentira. */
  base?: unknown;
  /** La ruta no contesta ("corte") o contesta con ese código. */
  fallaBase?: "corte" | number;
  /** Cómo queda cada red al leerla: su protocolo, parámetros y datos del ledger que reemplazan a los de siempre. */
  porRed?: Partial<Record<"testnet" | "mainnet", RedDeMentira>>;
  /** Lo que cambia en un nodo en particular, por una parte de su dirección (`lightsail`, `ankr`, `sorobanrpc`): pisa lo de su red. */
  porNodo?: Record<string, RedDeMentira>;
  /** El RPC no contesta ("corte"). */
  fallaRpc?: boolean;
  fallaCorreo?: string | null;
  fallaTelegram?: boolean;
  /** Sin AVISAR_A ni binding: no hay por dónde avisar. */
  sinCanales?: boolean;
  conTelegram?: boolean;
  fallaLectura?: boolean;
  fallaEscritura?: boolean;
  /** Cuántos milisegundos avanza el reloj del Worker cada vez que se mira. */
  relojAvanza?: number;
}

function mundo(o: Encendido = {}) {
  const libro = new LibroFalso();
  libro.fallaLectura = o.fallaLectura === true;
  libro.fallaEscritura = o.fallaEscritura === true;
  const correo = new CorreoFalso();
  correo.falla = o.fallaCorreo ?? null;
  const pedidos: Array<{ url: string; init?: RequestInit }> = [];
  const telegram: string[] = [];

  const fetchFalso = async (url: string | URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    pedidos.push({ url: String(url), init });
    const laUrl = String(url);
    if (laUrl.includes("api.telegram.org/bot")) {
      if (o.fallaTelegram) return new Response("no", { status: 500 });
      const cuerpo = (await new Response(init?.body).json()) as { text: string };
      telegram.push(cuerpo.text);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (laUrl.includes(RUTA_LINEA_BASE)) {
      if (o.fallaBase === "corte") throw new Error("corte con la línea base");
      if (typeof o.fallaBase === "number") return new Response("no", { status: o.fallaBase });
      return new Response(JSON.stringify(o.base ?? lineaBaseDeMentira()), { status: 200 });
    }
    // El RPC: JSON-RPC para las dos redes, con los parámetros de la red que toca.
    const pedido = JSON.parse(String(init?.body)) as { method: string };
    const redPedido = laUrl.includes("soroban-testnet") ? "testnet" : "mainnet";
    const nodo = Object.entries(o.porNodo ?? {}).find(([parte]) => laUrl.includes(parte))?.[1] ?? {};
    const conf: RedDeMentira = { ...(o.porRed?.[redPedido as "testnet" | "mainnet"] ?? {}), ...nodo };
    if (o.fallaRpc || conf.falla) throw new Error("corte de red de mentira");
    const protocolo = conf.protocolo ?? 29;
    const valores = { ...PARAMETROS, ...(conf.extras ?? {}) } as Record<string, unknown>;
    if (conf.omitir) delete valores[conf.omitir];
    if (pedido.method === "getLatestLedger") {
      const latest = { sequence: conf.ledger ?? 900, protocolVersion: protocolo, closeTime: Math.floor(corriendo / 1000) - (conf.antiguedadS ?? 0), ...(conf.latest ?? {}) };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: latest }), { status: 200 });
    }
    if (pedido.method === "getLedgerEntries") {
      if (conf.sinAjustes) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries: [], latestLedger: conf.ledger ?? 900 } }), { status: 200 });
      const entradas = Object.entries(valores).map(([nombre, valor]) => ({
        keyJson: { config_setting: { config_setting_id: nombre } },
        dataJson: { config_setting: { [nombre]: valor } },
        lastModifiedLedgerSeq: 899,
      }));
      const latestLedger = conf.sinLatestLedgerEnAjustes ? undefined : (conf.ajustesLedger ?? conf.ledger ?? 900);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries: entradas, latestLedger } }), { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "método desconocido" } }), { status: 200 });
  };

  const registros: string[] = [];
  let corriendo = AHORA;
  const env: Entorno = {
    MEMORIA: libro,
    PORTERO_URL: PORTERO,
    ...(o.sinCanales ? {} : { CORREO: correo, AVISAR_A: DESTINO }),
    ...(o.conTelegram ? { TELEGRAM_BOT_TOKEN: BOT, TELEGRAM_CHAT_ID: CHAT } : {}),
  };
  const dep: Dependencias = {
    fetch: fetchFalso,
    ahora: () => {
      const ahoraMs = corriendo;
      corriendo += o.relojAvanza ?? 0;
      return ahoraMs;
    },
    registrar: (evento, datos) => registros.push(`${evento} ${JSON.stringify(datos ?? {})}`),
  };
  const rpcLlamados = () => pedidos.filter((p) => !p.url.includes(RUTA_LINEA_BASE) && new URL(p.url).host !== "api.telegram.org").length;
  const avisadoEn = () => JSON.parse(libro.datos.get(CLAVE_PROTOCOLO) ?? '{"v":1,"el":{}}');
  return {
    env,
    dep,
    libro,
    correo,
    pedidos,
    registros,
    telegram,
    rpcLlamados,
    avisadoEn,
    avanzar: (ms: number) => {
      corriendo += ms;
    },
    paso: () => pasoProtocolo(env, dep, { dormir: () => Promise.resolve() }),
  };
}

// ---------- el paso completo ----------

describe("el paso del protocolo con todo en orden", () => {
  it("le pide la línea base al portero sin ninguna llave, mira las dos redes y no avisa nada", async () => {
    const m = mundo();
    await m.paso();
    const base = m.pedidos.find((p) => p.url.includes(RUTA_LINEA_BASE))!;
    const cabeceras = (base.init?.headers ?? {}) as Record<string, unknown>;
    expect(Object.keys(cabeceras).some((h) => h.toLowerCase() === "authorization")).toBe(false);
    // El RPC: dos redes, dos pedidos chicos cada una (el ledger nuevo y los ajustes).
    expect(m.rpcLlamados()).toBe(4);
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().el).toEqual({});
    expect(m.avisadoEn().observadas).toBeUndefined();
    // Y la ronda queda anotada, con lo que se miró.
    expect(m.registros).toContain(`protocolo ${JSON.stringify({ avisos: 0, errores: 0 })}`);
  });

  it("la línea base no responde: no se pide nada a la red y no se marca nada por avisado", async () => {
    const m = mundo({ fallaBase: 500, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).toContain("protocolo-sin-base");
    expect(m.rpcLlamados()).toBe(0);
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().el).toEqual({});
    expect(m.avisadoEn().miradaBase).toMatchObject({ sinMirar: 1, avisoSinMirar: false });
    // Cambia lo dado de la base por un corte: lo mismo.
    const m2 = mundo({ fallaBase: "corte" });
    await m2.paso();
    expect(m2.registros.join("\n")).toContain("protocolo-sin-base");
    expect(m2.rpcLlamados()).toBe(0);
  });

  it("sin canales para avisar, el paso no pide nada y termina", async () => {
    const m = mundo({ sinCanales: true, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).toContain("protocolo");
    expect(m.pedidos).toEqual([]);
    expect(m.correo.enviados).toEqual([]);
    expect(m.libro.datos.has(CLAVE_PROTOCOLO)).toBe(false);
  });

  it("el KV no se puede leer: no se sabe qué ya se avisó, así que no se pide nada y no se avisa nada", async () => {
    const m = mundo({ fallaLectura: true, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).toContain("error-kv");
    expect(m.rpcLlamados()).toBe(0);
    expect(m.correo.enviados).toEqual([]);
    expect(m.libro.escrituras).toBe(0);
  });
});

describe("los cambios de la red", () => {
  it("un protocolo nuevo avisa por correo una sola vez: la vuelta siguiente, con lo mismo, no repite", async () => {
    const m = mundo({ porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    const aviso = m.correo.enviados[0]!;
    expect(aviso.to).toEqual([DESTINO]);
    expect(aviso.subject).toMatch(/cambió de protocolo/);
    expect(aviso.subject).toContain("testnet");
    expect(aviso.text).toContain("protocol_version");
    expect(aviso.text).toContain("29");
    expect(aviso.text).toContain("30");
    expect(aviso.text).toContain("--actualizar-base --red testnet");
    // Lo avisado queda anotado en su propia entrada del KV, sin tocar la memoria de la vuelta.
    expect(m.libro.datos.has("memoria")).toBe(false);
    expect(m.avisadoEn().el.testnet).toBeDefined();
    // La misma red, el mismo protocolo: nada.
    await m.avanzar(600_000);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("un costo que cambia avisa por correo una sola vez, con el nombre del parámetro y el antes y el ahora", async () => {
    const m = mundo({ porRed: { mainnet: { extras: { contract_ledger_cost_v0: { fee_write_ledger_entry: "2000", fee_disk_read1_kb: "223" } } } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    const aviso = m.correo.enviados[0]!;
    expect(aviso.subject).toMatch(/cambió los costos/);
    expect(aviso.subject).toContain("mainnet");
    expect(aviso.text).toContain("contract_ledger_cost_v0");
    expect(aviso.text).toContain("1250");
    expect(aviso.text).toContain("2000");
    await m.avanzar(600_000);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("el aviso sale también por Telegram, una vez por red que cambió", async () => {
    const m = mundo({ conTelegram: true, porRed: { testnet: { protocolo: 30 }, mainnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(2);
    expect(m.correo.enviados.map((a) => a.subject).map((a) => (a.includes("testnet") ? "testnet" : "mainnet")).sort()).toEqual(["mainnet", "testnet"]);
    expect(m.telegram).toHaveLength(2);
    expect(m.telegram[0]).toContain("protocol_version");
  });

  it("con la red caída dice por qué no pudo leer, no avisa cambio, y la vuelta siguiente (regresada la red) avisa", async () => {
    const m = mundo({ fallaRpc: true, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    const fallado = m.registros.join("\n");
    expect(fallado).toContain("protocolo-sin-red");
    expect(fallado).toContain("testnet");
    expect(fallado).toContain("corte de red de mentira");
    expect(fallado).toContain("getLatestLedger");
    expect(m.avisadoEn().el).toEqual({});
    // La red vuelve y esta vez cambiada: el aviso sale como nuevo, porque nada se avisó.
    const m2 = mundo({ porRed: { testnet: { protocolo: 30 } } });
    m2.libro.datos.set(CLAVE_PROTOCOLO, m.libro.datos.get(CLAVE_PROTOCOLO) ?? "{}");
    await m2.paso();
    expect(m2.correo.enviados).toHaveLength(1);
  });

  it("con el correo caído, el aviso no se da por avisado y sale de vuelta en la corrida siguiente", async () => {
    const m = mundo({ fallaCorreo: "SIN_TELEGRAM", porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.registros.join("\n")).toContain("error-envio");
    expect(m.avisadoEn().el.testnet).toBeUndefined();
    m.correo.falla = null;
    await m.avanzar(600_000);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo/);
  });

  it("con telegram caído y el correo bien, el aviso queda avisado y no se repite cada diez minutos", async () => {
    const m = mundo({ conTelegram: true, fallaTelegram: true, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.registros.join("\n")).toContain("error-envio");
    expect(m.libro.datos.has(CLAVE_PROTOCOLO)).toBe(true);
    // Un canal que no anda nunca vuelve a llenar el correo: la vuelta siguiente no repite el aviso.
    await m.avanzar(600_000);
    await m.paso();
    await m.avanzar(600_000);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("con el correo caído y telegram bien, el aviso queda avisado: llegó por un canal", async () => {
    const m = mundo({ conTelegram: true, fallaCorreo: "SIN_CORREO", porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.telegram).toHaveLength(1);
    expect(m.libro.datos.has(CLAVE_PROTOCOLO)).toBe(true);
    await m.avanzar(600_000);
    await m.paso();
    expect(m.telegram).toHaveLength(1);
  });

  it("con los dos canales caídos el aviso no se da por avisado y se reintenta en la vuelta siguiente", async () => {
    const m = mundo({ conTelegram: true, fallaTelegram: true, fallaCorreo: "SIN_CORREO", porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().el.testnet).toBeUndefined();
    m.correo.falla = null;
    await m.avanzar(600_000);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.libro.datos.has(CLAVE_PROTOCOLO)).toBe(true);
  });

  it("la red vuelve a lo que ya se avisó y no se repite nada: una vez por cambio", async () => {
    const cambia = mundo({ porRed: { testnet: { protocolo: 30 } } });
    await cambia.paso();
    expect(cambia.correo.enviados).toHaveLength(1);
    // El RPC se atrasa y contesta lo viejo (protocolo 29, igual a la base): sin aviso, y lo avisado queda.
    const atrasado = mundo({ porRed: { testnet: { antiguedadS: 15 * 60 } } });
    atrasado.libro.datos.set(CLAVE_PROTOCOLO, cambia.libro.datos.get(CLAVE_PROTOCOLO) ?? "{}");
    await atrasado.paso();
    expect(atrasado.correo.enviados).toEqual([]);
    expect(atrasado.registros.join("\n")).toContain("hace 15 minutos");
    expect(atrasado.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 1 });
    expect(atrasado.avisadoEn().el.testnet).toEqual(cambia.avisadoEn().el.testnet);
  });

  it("el KV no se puede escribir donde se marca lo avisado: queda anotado y el aviso se repite", async () => {
    const m = mundo({ fallaEscritura: true, porRed: { testnet: { protocolo: 30 } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.registros.join("\n")).toContain("error-kv");
    await m.avanzar(600_000);
    await m.paso();
    // Mejor un aviso repetido que uno perdido: sale otra vez.
    expect(m.correo.enviados).toHaveLength(2);
  });
});

describe("cuando el vigilante no puede mirar", () => {
  it("sin línea base durante seis vueltas avisa una vez con el motivo y avisa al recuperarla", async () => {
    const m = mundo({ fallaBase: 503 });
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) {
      await m.paso();
      expect(m.correo.enviados).toEqual([]);
    }
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toContain("no puede mirar la red");
    expect(m.correo.enviados[0]!.text).toContain("sin línea base");
    expect(m.correo.enviados[0]!.text).toContain("HTTP 503");
    expect(m.correo.enviados[0]!.text).not.toMatch(/cambió de protocolo|cambiaron los costos/);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);

    const recuperado = mundo();
    recuperado.libro.datos.set(CLAVE_PROTOCOLO, m.libro.datos.get(CLAVE_PROTOCOLO)!);
    await recuperado.paso();
    expect(recuperado.correo.enviados).toHaveLength(1);
    expect(recuperado.correo.enviados[0]!.subject).toContain("volvió a mirar la red");
  });

  it("una red caída seis vueltas da un solo aviso por racha y reinicia la racha al volver", async () => {
    const m = mundo({ porRed: { testnet: { falla: true } } });
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toContain("no puede mirar la red (testnet)");
    expect(m.correo.enviados[0]!.text).toContain("corte de red de mentira");
    expect(m.correo.enviados[0]!.text).not.toContain("cambió");
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);

    const recuperado = mundo({ porRed: { testnet: { protocolo: 30 } } });
    recuperado.libro.datos.set(CLAVE_PROTOCOLO, m.libro.datos.get(CLAVE_PROTOCOLO)!);
    await recuperado.paso();
    expect(recuperado.correo.enviados).toHaveLength(2);
    expect(recuperado.correo.enviados.some((a) => a.subject.includes("volvió a mirar la red (testnet)"))).toBe(true);
    expect(recuperado.correo.enviados.some((a) => a.subject.includes("cambió de protocolo"))).toBe(true);
    await recuperado.paso();
    expect(recuperado.correo.enviados).toHaveLength(2);
  });

  it("si el aviso de que no puede mirar no sale, lo reintenta sin repetirlo después", async () => {
    const m = mundo({ porRed: { testnet: { falla: true } }, fallaCorreo: "SIN_CORREO" });
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 6, avisoSinMirar: false });
    m.correo.falla = null;
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("una lectura con un número ilegible no da aviso de cambio y cuenta como vuelta sin mirar", async () => {
    const m = mundo({ porRed: { testnet: { protocolo: 30, latest: { closeTime: "ayer" } } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.registros.join("\n")).toContain("protocolo-sin-red");
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 1, avisoSinMirar: false });
    expect(m.avisadoEn().el.testnet).toBeUndefined();

    const bueno = mundo({ porRed: { testnet: { protocolo: 30 } } });
    bueno.libro.datos.set(CLAVE_PROTOCOLO, m.libro.datos.get(CLAVE_PROTOCOLO)!);
    await bueno.paso();
    expect(bueno.correo.enviados).toHaveLength(1);
    expect(bueno.correo.enviados[0]!.subject).toContain("cambió de protocolo");
  });
});

describe("la hora de cierre y lo que se escribe, en el paso completo", () => {
  it("un ledger cerrado hace 15 minutos se descarta en las dos redes y cuenta como no poder mirar", async () => {
    const m = mundo({ porRed: { testnet: { protocolo: 30, antiguedadS: 15 * 60 }, mainnet: { protocolo: 30, antiguedadS: 15 * 60 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    const registro = m.registros.join("\n");
    expect(registro).toContain("protocolo-sin-red");
    expect(registro).toMatch(/"red":"testnet".*hace 15 minutos/);
    expect(registro).toMatch(/"red":"mainnet".*hace 15 minutos/);
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 1 });
    expect(m.avisadoEn().observadas.mainnet).toMatchObject({ sinMirar: 1 });
    expect(m.avisadoEn().el).toEqual({});
  });

  it("un nodo que cada vez contesta viejo da el aviso de que no puede mirar a la sexta vuelta", async () => {
    const m = mundo({ porRed: { mainnet: { antiguedadS: 15 * 60 } } });
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toContain("no puede mirar la red (mainnet)");
    expect(m.correo.enviados[0]!.text).toContain("hace 15 minutos");
  });

  it("testnet que vuelve a empezar (ledger bajo, hora de cierre fresca) se compara y avisa si cambió el protocolo", async () => {
    const antes = mundo({ porRed: { testnet: { ledger: 5_000_000 }, mainnet: { ledger: 5_000_000 } } });
    await antes.paso();
    expect(antes.correo.enviados).toEqual([]);
    const despues = mundo({ porRed: { testnet: { ledger: 120, protocolo: 30 }, mainnet: { ledger: 120 } } });
    despues.libro.datos.set(CLAVE_PROTOCOLO, antes.libro.datos.get(CLAVE_PROTOCOLO) ?? "{}");
    await despues.paso();
    expect(despues.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(despues.correo.enviados).toHaveLength(1);
    expect(despues.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(testnet\)/);
  });

  it("un parámetro quitado avisa un cambio removed en la primera vuelta", async () => {
    const m = mundo({ porRed: { testnet: { protocolo: 30, omitir: "state_archival" } } });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(testnet\)/);
    expect(m.correo.enviados[0]!.text).toContain("state_archival: ya no está en la red");
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
  });

  it("una lectura sin protocol_version se descarta y cuenta como no poder mirar", async () => {
    const m = mundo({ porRed: { testnet: { latest: { protocolVersion: undefined } } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.registros.join("\n")).toContain("protocolo-sin-red");
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 1 });
  });

  it("varias vueltas sanas seguidas no escriben el KV, aunque los ledgers avancen", async () => {
    const porRed = { testnet: { ledger: 1000 }, mainnet: { ledger: 1000 } };
    const m = mundo({ porRed });
    await m.paso();
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) {
      porRed.testnet.ledger += 120;
      porRed.mainnet.ledger += 120;
      m.avanzar(600_000);
      await m.paso();
    }
    expect(m.libro.escrituras).toBe(0);
    expect(m.libro.datos.has(CLAVE_PROTOCOLO)).toBe(false);
  });

  it("una racha sin mirar sí se escribe, y también cuando termina", async () => {
    const porRed = { testnet: { falla: false } };
    const m = mundo({ porRed });
    await m.paso();
    expect(m.libro.escrituras).toBe(0);
    porRed.testnet.falla = true;
    await m.paso();
    expect(m.libro.escrituras).toBe(1);
    porRed.testnet.falla = false;
    await m.paso();
    expect(m.libro.escrituras).toBe(2);
    expect(m.avisadoEn().observadas).toBeUndefined();
    await m.paso();
    expect(m.libro.escrituras).toBe(2);
  });

  it("un estado viejo con ultimoLedger se lee, se limpia en una escritura y después no se reescribe", async () => {
    const m = mundo();
    m.libro.datos.set(CLAVE_PROTOCOLO, JSON.stringify({ v: 1, el: {}, observadas: { testnet: { ultimoLedger: 99999, sinMirar: 0, avisoSinMirar: false } } }));
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.libro.escrituras).toBe(1);
    expect(m.libro.datos.get(CLAVE_PROTOCOLO)).not.toContain("ultimoLedger");
    await m.paso();
    await m.paso();
    expect(m.libro.escrituras).toBe(1);
  });
});

describe("si un aviso de la salud del vigilante no sale por ningún canal", () => {
  it("sin línea base: el aviso se reintenta en la vuelta siguiente y no se duplica", async () => {
    const m = mundo({ fallaBase: 503, fallaCorreo: "SIN_CORREO" });
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().miradaBase).toEqual({ sinMirar: 6, avisoSinMirar: false });
    m.correo.falla = null;
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toContain("no puede mirar la red");
    expect(m.avisadoEn().miradaBase).toMatchObject({ sinMirar: 7, avisoSinMirar: true });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("al recuperar la línea base: el aviso de que volvió se reintenta y no se duplica", async () => {
    const o: Encendido = { fallaBase: 503 };
    const m = mundo(o);
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    // La línea base vuelve, pero el correo se cae justo ahora.
    o.fallaBase = undefined;
    m.correo.falla = "SIN_CORREO";
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.avisadoEn().miradaBase).toMatchObject({ avisoSinMirar: true });
    m.correo.falla = null;
    await m.paso();
    expect(m.correo.enviados).toHaveLength(2);
    expect(m.correo.enviados[1]!.subject).toContain("volvió a mirar la red");
    expect(m.avisadoEn().miradaBase).toBeUndefined();
    await m.paso();
    expect(m.correo.enviados).toHaveLength(2);
  });

  it("al recuperar una red: el aviso de que volvió se reintenta y no se duplica", async () => {
    const porRed = { testnet: { falla: true } };
    const m = mundo({ porRed });
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    porRed.testnet.falla = false;
    m.correo.falla = "SIN_CORREO";
    await m.paso();
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ avisoSinMirar: true });
    m.correo.falla = null;
    await m.paso();
    expect(m.correo.enviados).toHaveLength(2);
    expect(m.correo.enviados[1]!.subject).toContain("volvió a mirar la red (testnet)");
    expect(m.avisadoEn().observadas).toBeUndefined();
    await m.paso();
    expect(m.correo.enviados).toHaveLength(2);
  });
});

describe("una lectura buena a mitad de racha, en el paso completo", () => {
  it("de una red: cinco fallas, una buena y cinco fallas no avisan nada", async () => {
    const porRed = { testnet: { falla: true } };
    const m = mundo({ porRed });
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) await m.paso();
    porRed.testnet.falla = false;
    await m.paso();
    porRed.testnet.falla = true;
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().observadas.testnet).toMatchObject({ sinMirar: 5, avisoSinMirar: false });
  });

  it("de la línea base: cinco vueltas sin ella, una con ella y cinco sin ella no avisan nada", async () => {
    const o: Encendido = { fallaBase: 503 };
    const m = mundo(o);
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) await m.paso();
    o.fallaBase = undefined;
    await m.paso();
    o.fallaBase = 503;
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(m.avisadoEn().miradaBase).toMatchObject({ sinMirar: 5, avisoSinMirar: false });
  });
});

describe("cuando el primer RPC de la lista contesta algo que no sirve", () => {
  const hostsPedidos = (m: ReturnType<typeof mundo>, red: string) =>
    m.pedidos
      .filter((p) => p.url.includes(red))
      .map((p) => new URL(p.url).host)
      .filter((h, i, todos) => todos.indexOf(h) === i);

  it("un primer RPC con el ledger viejo y un segundo fresco: se compara con el segundo", async () => {
    const m = mundo({ porNodo: { sorobanrpc: { protocolo: 30, antiguedadS: 15 * 60 }, lightsail: { protocolo: 30 } } });
    await m.paso();
    expect(hostsPedidos(m, "mainnet.sorobanrpc.com")).toHaveLength(1);
    expect(hostsPedidos(m, "lightsail")).toHaveLength(1);
    expect(hostsPedidos(m, "ankr")).toHaveLength(0);
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(mainnet\)/);
    expect(m.avisadoEn().observadas).toBeUndefined();
  });

  it("un primer RPC sin closeTime pasa al segundo", async () => {
    const m = mundo({ porNodo: { sorobanrpc: { latest: { closeTime: undefined } }, lightsail: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(mainnet\)/);
  });

  it("un primer RPC con un número ilegible pasa al segundo", async () => {
    const m = mundo({ porNodo: { sorobanrpc: { latest: { sequence: "x" } }, lightsail: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.correo.enviados).toHaveLength(1);
  });

  it("un primer RPC que contesta 200 sin ajustes pasa al segundo", async () => {
    const costoNuevo = { contract_ledger_cost_v0: { fee_write_ledger_entry: "2000", fee_disk_read1_kb: "223" } };
    const m = mundo({ porNodo: { sorobanrpc: { sinAjustes: true }, lightsail: { extras: costoNuevo } } });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió los costos \(mainnet\)/);
  });

  it("los tres con el ledger viejo: cuenta como no poder mirar y el motivo dice qué pasó en cada nodo", async () => {
    const m = mundo({ porRed: { mainnet: { protocolo: 30, antiguedadS: 15 * 60 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    expect(hostsPedidos(m, "mainnet.sorobanrpc.com")).toHaveLength(1);
    expect(hostsPedidos(m, "lightsail")).toHaveLength(1);
    expect(hostsPedidos(m, "ankr")).toHaveLength(1);
    const linea = m.registros.find((r) => r.startsWith("protocolo-sin-red") && r.includes("mainnet"))!;
    expect(linea).toContain("mainnet.sorobanrpc.com: ledger cerrado hace 15 minutos");
    expect(linea).toContain("rpc.lightsail.network: ledger cerrado hace 15 minutos");
    expect(linea).toContain("rpc.ankr.com: ledger cerrado hace 15 minutos");
    expect(m.avisadoEn().observadas.mainnet).toMatchObject({ sinMirar: 1 });
  });

  it("los tres sin closeTime: el motivo nombra el campo", async () => {
    const m = mundo({ porRed: { mainnet: { latest: { closeTime: undefined } } } });
    await m.paso();
    const linea = m.registros.find((r) => r.startsWith("protocolo-sin-red") && r.includes("mainnet"))!;
    expect(linea).toContain("getLatestLedger: mainnet.sorobanrpc.com: no trae closeTime");
    expect(linea).toContain("rpc.ankr.com: no trae closeTime");
  });

  it("testnet tiene un solo RPC: ledger viejo cuenta como no poder mirar con el motivo del campo", async () => {
    const m = mundo({ porRed: { testnet: { antiguedadS: 15 * 60 } } });
    await m.paso();
    const linea = m.registros.find((r) => r.startsWith("protocolo-sin-red") && r.includes("testnet"))!;
    expect(linea).toContain("getLatestLedger: ledger cerrado hace 15 minutos");
  });
});

describe("los ajustes y el reloj", () => {
  const llamadasA = (m: ReturnType<typeof mundo>, host: string, metodo: string) =>
    m.pedidos.filter((p) => p.url.includes(host) && String(p.init?.body).includes(`"${metodo}"`)).length;

  it("ajustes de un nodo atrasado (latestLedger 100 ledgers atrás): se prueba el siguiente y se rehace el ledger con ese", async () => {
    const m = mundo({ porNodo: { sorobanrpc: { ajustesLedger: 800 }, lightsail: { protocolo: 30 } } });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    // El primer nodo dio el ledger, el segundo los ajustes y, como cayó a otro, el ledger se le pidió al segundo también.
    expect(llamadasA(m, "sorobanrpc", "getLatestLedger")).toBe(1);
    expect(llamadasA(m, "lightsail", "getLedgerEntries")).toBe(1);
    expect(llamadasA(m, "lightsail", "getLatestLedger")).toBe(1);
    // El protocolo que cuenta es el del ledger del segundo nodo.
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(mainnet\)/);
  });

  it("si los ajustes salen del mismo nodo del ledger no se vuelve a pedir el ledger", async () => {
    const m = mundo();
    await m.paso();
    expect(llamadasA(m, "sorobanrpc", "getLatestLedger")).toBe(1);
    expect(llamadasA(m, "sorobanrpc", "getLedgerEntries")).toBe(1);
    expect(llamadasA(m, "lightsail", "getLatestLedger")).toBe(0);
  });

  it("ajustes atrasados en los tres nodos: cuenta como no poder mirar y el motivo dice cuánto", async () => {
    const m = mundo({ porRed: { mainnet: { ajustesLedger: 800 } } });
    await m.paso();
    expect(m.correo.enviados).toEqual([]);
    const linea = m.registros.find((r) => r.startsWith("protocolo-sin-red") && r.includes("mainnet"))!;
    expect(linea).toContain("getLedgerEntries: mainnet.sorobanrpc.com: latestLedger 800 está 100 ledgers atrás del ledger 900");
    expect(linea).toContain("rpc.ankr.com: latestLedger 800");
    expect(m.avisadoEn().observadas.mainnet).toMatchObject({ sinMirar: 1 });
  });

  it("ajustes sin latestLedger en el primer nodo: pasa al segundo", async () => {
    const m = mundo({ porNodo: { sorobanrpc: { sinLatestLedgerEnAjustes: true } } });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(llamadasA(m, "lightsail", "getLedgerEntries")).toBe(1);
  });

  it("el reloj se mira una vez por vuelta: un nodo en el límite no se tira aunque el reloj avance entre pedidos", async () => {
    // El ledger cerró hace 10 minutos justos contra el primer reloj. Cada vez que se mire el reloj avanza 30 s: con un
    // reloj por pedido el segundo pedido y la comparación lo verían de 10,5 y 11 minutos y lo tirarían.
    const cierre = Math.floor(AHORA / 1000) - 600;
    const m = mundo({
      relojAvanza: 30_000,
      porRed: { testnet: { protocolo: 30, latest: { closeTime: cierre } }, mainnet: { latest: { closeTime: cierre } } },
    });
    await m.paso();
    expect(m.registros.join("\n")).not.toContain("protocolo-sin-red");
    expect(m.correo.enviados).toHaveLength(1);
    expect(m.correo.enviados[0]!.subject).toMatch(/cambió de protocolo \(testnet\)/);
  });

  it("y un segundo más viejo que el límite contra ese reloj sí se tira", async () => {
    const cierre = Math.floor(AHORA / 1000) - 601;
    const m = mundo({ relojAvanza: 30_000, porRed: { testnet: { latest: { closeTime: cierre } } } });
    await m.paso();
    expect(m.registros.join("\n")).toMatch(/protocolo-sin-red.*testnet.*hace 10 minutos/);
  });
});
