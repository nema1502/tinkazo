import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { DE_LA_RED_PRINCIPAL, LLAVES_DE_GOOGLE, PERMITIDAS, RegistroDeSalidas, RetencionDeConfirmaciones, anotacion, clasificarSalida, crearFetchDeLaGuarda, esConsultaDeTransaccion, juzgarSalidas, leerSalidas } from "./salidas.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leer = (...p) => readFileSync(join(RAIZ, ...p), "utf8");

describe("la guarda de salidas clasifica cada salida", () => {
  it("la red de prueba sale, por origen exacto y, en el anfitrión compartido, por ruta exacta", () => {
    expect(clasificarSalida("https://soroban-testnet.stellar.org")).toBe("prueba");
    expect(clasificarSalida("https://soroban-testnet.stellar.org/")).toBe("prueba");
    expect(clasificarSalida("https://horizon-testnet.stellar.org/accounts/GABC?x=1")).toBe("prueba");
    expect(clasificarSalida("https://rpc.ankr.com/stellar_testnet_soroban")).toBe("prueba");
    expect(clasificarSalida(new Request("https://soroban-testnet.stellar.org/", { method: "POST" }))).toBe("prueba");
    expect(clasificarSalida(new URL("https://horizon-testnet.stellar.org/ledgers"))).toBe("prueba");
  });

  it("el mismo anfitrión con otra ruta, otro esquema o con credenciales no sale", () => {
    expect(clasificarSalida("https://rpc.ankr.com/stellar_soroban")).toBe("principal");
    expect(clasificarSalida("https://rpc.ankr.com/eth")).toBe("otra");
    expect(clasificarSalida("http://soroban-testnet.stellar.org/")).toBe("otra");
    expect(clasificarSalida(Object.assign(new URL("https://soroban-testnet.stellar.org/"), { username: "usuario", password: "clave" }).href)).toBe("otra");
    expect(clasificarSalida("https://soroban-testnet.stellar.org.otro.example/")).toBe("otra");
    expect(clasificarSalida("no es una url")).toBe("otra");
    expect(clasificarSalida(null)).toBe("otra");
  });

  it("las llaves de Google van a la imitación, solo esa dirección", () => {
    expect(clasificarSalida(LLAVES_DE_GOOGLE)).toBe("google");
    expect(clasificarSalida("https://www.googleapis.com/oauth2/v1/certs")).toBe("otra");
    expect(clasificarSalida("https://oauth2.googleapis.com/tokeninfo")).toBe("otra");
  });

  it("la red principal y producción se reconocen, también por el nombre", () => {
    for (const r of DE_LA_RED_PRINCIPAL) expect(clasificarSalida(`${r.origen}${r.ruta ?? "/"}`), r.origen).toBe("principal");
    expect(clasificarSalida("https://soroban-rpc.mainnet.stellar.gateway.fm/")).toBe("principal");
    expect(clasificarSalida("https://algo.example/pubnet/rpc")).toBe("principal");
  });

  it("se anota el destino sin la consulta", () => {
    expect(anotacion("https://horizon-testnet.stellar.org/accounts/GABC?cursor=9")).toEqual({ clase: "prueba", destino: "https://horizon-testnet.stellar.org/accounts/GABC" });
  });
});

describe("el juicio del corredor", () => {
  const resumen = (salidas, desbordado = false) => ({ salidas, desbordado, sinGuardar: 0, arranque: "a1" });
  const PRUEBA = { clase: "prueba", destino: "https://soroban-testnet.stellar.org/" };

  it("pasa solo con la red de prueba y las llaves de mentira", () => {
    expect(juzgarSalidas(resumen([PRUEBA, { clase: "google", destino: "b" }])).ok).toBe(true);
    expect(juzgarSalidas(resumen([PRUEBA])).ok).toBe(true);
  });

  it("falla con una sola salida a la red principal, y la nombra", () => {
    const j = juzgarSalidas(resumen([PRUEBA, { clase: "principal", destino: "https://mainnet.sorobanrpc.com/" }]));
    expect(j.ok).toBe(false);
    expect(j.principal).toEqual(["https://mainnet.sorobanrpc.com/"]);
  });

  it("falla también con cualquier otra salida rechazada", () => {
    const j = juzgarSalidas(resumen([PRUEBA, { clase: "otra", destino: "https://api.drand.sh/" }]));
    expect(j.ok).toBe(false);
    expect(j.principal).toEqual([]);
    expect(j.rechazadas).toEqual(["https://api.drand.sh/"]);
  });

  it("falla con un registro vacío o sin ninguna salida a la red de prueba: es uno que se perdió", () => {
    expect(juzgarSalidas(resumen([]))).toMatchObject({ ok: false, sinPrueba: true, formaMala: false });
    expect(juzgarSalidas(resumen([{ clase: "google", destino: "b" }]))).toMatchObject({ ok: false, sinPrueba: true });
  });

  it.each([
    ["null", null],
    ["un 404 en JSON", { motivo: "no-existe" }],
    ["la lista sola, sin el resto", [PRUEBA]],
    ["salidas que no son una lista", { salidas: "x", desbordado: false }],
    ["sin decir si se desbordó", { salidas: [PRUEBA] }],
    ["con el desborde que no es verdadero ni falso", { salidas: [PRUEBA], desbordado: "no" }],
    ["un texto", "hola"],
  ])("falla con una respuesta sin forma: %s", (_, r) => {
    expect(juzgarSalidas(r)).toMatchObject({ ok: false, formaMala: true });
  });
});

describe("lo anotado nunca pierde una salida sin que se note", () => {
  it("cuenta las veces por destino", () => {
    const r = new RegistroDeSalidas();
    r.anotar("https://soroban-testnet.stellar.org/");
    r.anotar("https://soroban-testnet.stellar.org/");
    expect(r.resumen()).toEqual({ salidas: [{ clase: "prueba", destino: "https://soroban-testnet.stellar.org/", veces: 2 }], desbordado: false, sinGuardar: 0, arranque: expect.any(String) });
    // Cada arranque tiene su nombre: un registro que nació de nuevo (el Worker se recargó) se nota.
    expect(new RegistroDeSalidas().resumen().arranque).not.toBe(r.resumen().arranque);
  });

  it("crearlo no genera nada al azar (la entrada lo crea al cargar el módulo, donde el Worker no lo deja), y el nombre no cambia", () => {
    const azar = vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => {
      throw new Error("Disallowed operation called within global scope");
    });
    let r;
    try {
      expect(() => (r = new RegistroDeSalidas())).not.toThrow();
    } finally {
      azar.mockRestore();
    }
    r.anotar("https://soroban-testnet.stellar.org/");
    const nombre = r.resumen().arranque;
    expect(nombre).toEqual(expect.any(String));
    r.anotar("https://horizon-testnet.stellar.org/ledgers");
    expect(r.resumen().arranque).toBe(nombre);
  });

  it("pasado el tope, un destino nuevo de la red de prueba marca desborde y la corrida falla", () => {
    const r = new RegistroDeSalidas({ max: 2, maxRechazados: 1 });
    for (const c of ["A", "B", "C"]) r.anotar(`https://horizon-testnet.stellar.org/accounts/${c}`);
    const s = r.resumen();
    expect(s.salidas).toHaveLength(2);
    expect(s.desbordado).toBe(true);
    expect(s.sinGuardar).toBe(1);
    expect(juzgarSalidas(s).ok).toBe(false);
    expect(juzgarSalidas(s).desbordado).toBe(true);
  });

  it("pasado el tope, una salida rechazada se guarda igual, y después del segundo tope también hay desborde", () => {
    const r = new RegistroDeSalidas({ max: 1, maxRechazados: 1 });
    r.anotar("https://soroban-testnet.stellar.org/");
    r.anotar("https://mainnet.sorobanrpc.com/");
    let s = r.resumen();
    expect(s.desbordado).toBe(false);
    expect(juzgarSalidas(s).principal).toEqual(["https://mainnet.sorobanrpc.com/"]);
    r.anotar("https://otro.example/");
    s = r.resumen();
    expect(s.desbordado).toBe(true);
    expect(juzgarSalidas(s).ok).toBe(false);
  });
});

describe("el fetch de la guarda", () => {
  const armar = (respuesta) => {
    const llamadas = [];
    const registro = new RegistroDeSalidas();
    const f = crearFetchDeLaGuarda({
      registro,
      deVerdad: async (entrada, init) => {
        llamadas.push({ url: typeof entrada === "string" ? entrada : entrada.url, init });
        return respuesta();
      },
      llavesDeGoogle: async () => new Response('{"keys":[]}', { status: 200 }),
    });
    return { f, llamadas, registro };
  };

  it("sale a la red de prueba sin seguir redirecciones por su cuenta", async () => {
    const { f, llamadas } = armar(() => new Response("{}", { status: 200 }));
    const r = await f("https://soroban-testnet.stellar.org/", { method: "POST", body: "{}" });
    expect(r.status).toBe(200);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].init).toMatchObject({ method: "POST", body: "{}", redirect: "manual" });
  });

  it("una redirección a la red principal no se sigue: se rechaza y se anota como red principal", async () => {
    const { f, llamadas, registro } = armar(() => new Response(null, { status: 302, headers: { Location: "https://mainnet.sorobanrpc.com/" } }));
    const r = await f(new Request("https://soroban-testnet.stellar.org/", { method: "POST", body: "{}" }));
    expect(r.status).toBe(599);
    expect(llamadas).toHaveLength(1);
    const j = juzgarSalidas(registro.resumen());
    expect(j.ok).toBe(false);
    expect(j.principal).toEqual(["https://mainnet.sorobanrpc.com/"]);
  });

  it("tampoco se sigue una redirección dentro de la red de prueba ni una relativa: se rechaza y la corrida falla", async () => {
    for (const destino of ["https://horizon-testnet.stellar.org/otra", "/otra-ruta"]) {
      const { f, llamadas, registro } = armar(() => new Response(null, { status: 307, headers: { Location: destino } }));
      expect((await f("https://horizon-testnet.stellar.org/accounts/G")).status).toBe(599);
      expect(llamadas).toHaveLength(1);
      const s = registro.resumen();
      expect(s.salidas.some((x) => x.clase === "redireccion")).toBe(true);
      expect(juzgarSalidas(s).ok).toBe(false);
    }
  });

  it("las llaves de Google las contesta la imitación y lo demás no sale", async () => {
    const { f, llamadas } = armar(() => new Response("{}", { status: 200 }));
    expect((await f(LLAVES_DE_GOOGLE)).status).toBe(200);
    expect((await f("https://mainnet.sorobanrpc.com/", { method: "POST" })).status).toBe(599);
    expect((await f("https://api.drand.sh/public/latest")).status).toBe(599);
    expect(llamadas).toHaveLength(0);
  });
});

describe("la retención de las confirmaciones (para dejar una creación en el aire)", () => {
  const pedidoRpc = (metodo) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params: {} }) });
  const armar = () => {
    const llamadas = [];
    const registro = new RegistroDeSalidas();
    const retencion = new RetencionDeConfirmaciones();
    const f = crearFetchDeLaGuarda({
      registro,
      retencion,
      deVerdad: async (entrada, init) => {
        llamadas.push({ url: typeof entrada === "string" ? entrada : entrada.url, init });
        return new Response('{"jsonrpc":"2.0","id":1,"result":{}}', { status: 200 });
      },
      llavesDeGoogle: async () => new Response('{"keys":[]}', { status: 200 }),
    });
    return { f, llamadas, registro, retencion };
  };
  const RPC = ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com/stellar_testnet_soroban"];

  it("nace sin poner: la consulta de una transacción sale como siempre", async () => {
    const { f, llamadas, retencion } = armar();
    expect(retencion.resumen()).toEqual({ confirmaciones: false, retenidas: 0 });
    for (const url of RPC) expect((await f(url, pedidoRpc("getTransaction"))).status).toBe(200);
    expect(llamadas).toHaveLength(2);
  });

  it("puesta, la consulta de una transacción a un RPC de la red de prueba no sale: 503 como un RPC caído, y se cuenta", async () => {
    const { f, llamadas, registro, retencion } = armar();
    retencion.poner(true);
    for (const url of RPC) {
      const r = await f(url, pedidoRpc("getTransaction"));
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: "retenida-en-la-prueba" });
    }
    expect(llamadas).toHaveLength(0);
    expect(retencion.resumen()).toEqual({ confirmaciones: true, retenidas: 2 });
    // Lo retenido se anota como un intento a la red de prueba: la corrida no falla por eso.
    expect(juzgarSalidas(registro.resumen()).ok).toBe(true);
  });

  it("puesta, todo lo demás sale: el envío, la simulación, la lectura de entradas y Horizon", async () => {
    const { f, llamadas, retencion } = armar();
    retencion.poner(true);
    for (const metodo of ["sendTransaction", "simulateTransaction", "getLedgerEntries", "getLatestLedger"]) expect((await f(RPC[0], pedidoRpc(metodo))).status).toBe(200);
    expect((await f("https://horizon-testnet.stellar.org/transactions/abc")).status).toBe(200);
    expect(llamadas).toHaveLength(5);
    expect(retencion.resumen().retenidas).toBe(0);
  });

  it("puesta, nunca deja salir lo que sin ella no sale: la red principal sigue rechazada con 599", async () => {
    const { f, llamadas, registro, retencion } = armar();
    retencion.poner(true);
    expect((await f("https://mainnet.sorobanrpc.com/", pedidoRpc("getTransaction"))).status).toBe(599);
    expect((await f("https://rpc.ankr.com/stellar_soroban", pedidoRpc("getTransaction"))).status).toBe(599);
    expect(llamadas).toHaveLength(0);
    expect(retencion.resumen().retenidas).toBe(0);
    expect(juzgarSalidas(registro.resumen()).principal).toEqual(["https://mainnet.sorobanrpc.com/", "https://rpc.ankr.com/stellar_soroban"]);
  });

  it("solo retiene lo que puede leer: un POST con el cuerpo en texto JSON que pide getTransaction", async () => {
    const { f, llamadas, retencion } = armar();
    retencion.poner(true);
    await f(RPC[0], { method: "GET" });
    await f(RPC[0], { method: "POST", body: "no es json" });
    await f(RPC[0], { method: "POST", body: JSON.stringify({ method: "getTransactions" }) });
    await f(new Request(RPC[0], { method: "POST", body: JSON.stringify({ method: "getTransaction" }) }));
    expect(llamadas).toHaveLength(4);
    expect(retencion.resumen().retenidas).toBe(0);
  });

  it("se pone solo con verdadero, y al sacarla la consulta vuelve a salir; la cuenta de lo retenido queda", async () => {
    const { f, llamadas, retencion } = armar();
    for (const x of [1, "true", "si", null, undefined, {}]) {
      retencion.poner(x);
      expect(retencion.resumen().confirmaciones, String(x)).toBe(false);
    }
    retencion.poner(true);
    expect((await f(RPC[0], pedidoRpc("getTransaction"))).status).toBe(503);
    retencion.poner(false);
    expect((await f(RPC[0], pedidoRpc("getTransaction"))).status).toBe(200);
    expect(llamadas).toHaveLength(1);
    expect(retencion.resumen()).toEqual({ confirmaciones: false, retenidas: 1 });
  });

  it("reconoce la consulta de una transacción por su método, sin mirar nada más", () => {
    expect(esConsultaDeTransaccion(RPC[0], pedidoRpc("getTransaction"))).toBe(true);
    expect(esConsultaDeTransaccion(`${RPC[0]}/`, { ...pedidoRpc("getTransaction"), method: "post" })).toBe(true);
    expect(esConsultaDeTransaccion("https://horizon-testnet.stellar.org/", pedidoRpc("getTransaction"))).toBe(false);
    expect(esConsultaDeTransaccion("https://rpc.ankr.com/stellar_testnet_soroban/otra", pedidoRpc("getTransaction"))).toBe(false);
    expect(esConsultaDeTransaccion(RPC[0], pedidoRpc("sendTransaction"))).toBe(false);
    expect(esConsultaDeTransaccion(RPC[0], undefined)).toBe(false);
  });
});

describe("las listas siguen al código del portero", () => {
  const config = leer("workers", "patrocinio", "src", "config.ts");
  const porDefecto = (red) => {
    const m = new RegExp(`${red}:\\s*\\[([^\\]]+)\\]`).exec(config.slice(config.indexOf("RPC_POR_DEFECTO")));
    return [...(m?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  };

  it("los RPC de la red de prueba que el portero usa por defecto salen todos", () => {
    const urls = porDefecto("testnet");
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(clasificarSalida(u), u).toBe("prueba");
  });

  it("los RPC de la red principal del portero, el de deployments.json, Horizon y el proveedor son de la red principal", () => {
    const urls = porDefecto("mainnet");
    expect(urls.length).toBeGreaterThan(0);
    const despliegues = JSON.parse(leer("src", "stellar", "deployments.json"));
    const servidores = leer("workers", "patrocinio", "src", "servidores.ts");
    const fijos = [...servidores.matchAll(/export const \w+ = "(https:\/\/[^"]+)"/g)].map((m) => m[1]);
    expect(fijos.length).toBeGreaterThanOrEqual(2);
    for (const u of [...urls, despliegues.mainnet.rpcUrl, ...fijos]) expect(clasificarSalida(u), u).toBe("principal");
  });

  it("los dominios del portero y de la sala en sus wrangler.toml son de producción", () => {
    const tomls = [leer("workers", "patrocinio", "wrangler.toml"), leer("workers", "sala", "wrangler.toml")].join("\n");
    const dominios = [...tomls.matchAll(/pattern\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
    const portero = [...tomls.matchAll(/PORTERO_URL\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(dominios.length).toBeGreaterThanOrEqual(2);
    for (const d of dominios) expect(clasificarSalida(`https://${d}/`), d).toBe("principal");
    for (const u of portero) expect(clasificarSalida(u), u).toBe("principal");
  });

  it("ninguna salida permitida es de la red principal", () => {
    for (const r of PERMITIDAS) expect(DE_LA_RED_PRINCIPAL.some((p) => p.origen === r.origen && p.ruta === r.ruta)).toBe(false);
  });
});

describe("el corredor lee lo anotado con tope", () => {
  /** Un portero de mentira en 127.0.0.1 que contesta con `atender`. */
  async function conServidor(atender, prueba) {
    const s = createServer(atender);
    await new Promise((listo) => s.listen(0, "127.0.0.1", listo));
    try {
      return await prueba(`http://127.0.0.1:${s.address().port}`);
    } finally {
      s.closeAllConnections?.();
      await new Promise((listo) => s.close(listo));
    }
  }

  it("un portero que acepta la conexión y no contesta no lo deja esperando: null al tope", async () => {
    await conServidor(
      () => {},
      async (base) => {
        const antes = Date.now();
        expect(await leerSalidas(base, { topeMs: 300 })).toBeNull();
        expect(Date.now() - antes).toBeLessThan(5_000);
      },
    );
  });

  it("lo anotado cuando contesta 200, y null con otro estado o sin JSON", async () => {
    const resumen = { salidas: [], desbordado: false, sinGuardar: 0, arranque: "a" };
    await conServidor(
      (req, res) => {
        if (req.url === "/__prueba/salidas") res.end(JSON.stringify(resumen));
        else res.writeHead(404).end("{}");
      },
      async (base) => {
        expect(await leerSalidas(base)).toEqual(resumen);
        expect(await leerSalidas(`${base}/otra`)).toBeNull();
      },
    );
    await conServidor(
      (_, res) => res.end("no es json"),
      async (base) => expect(await leerSalidas(base)).toBeNull(),
    );
  });
});
