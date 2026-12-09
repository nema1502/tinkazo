// La mirada al protocolo y a los costos de la red (issue 220), con la red simulada: nada toca una red de verdad.
// Las reglas de acá son las mismas del detector de GitHub (`scripts/lib/vigilar-red.mjs`) y hay pruebas que lo
// comprueban: lo que acá compara o suma, lo compara o suma igual el detector. Lo que cambia: la lectura pide dos
// cosas chicas (el ledger nuevo y los ajustes) y nada más, y no hay niveles de estado, que el vigilante no mira.
import { describe, expect, it } from "vitest";
import {
  NETWORKS,
  diffParams as diffParamsDelDetector,
  fingerprint as huellaDelDetector,
  makeCaller,
} from "../../../scripts/lib/vigilar-red.mjs";
import {
  ADELANTO_MAXIMO_S,
  ATRASO_MAXIMO_S,
  AJUSTES_ADELANTO_MAXIMO_LEDGERS,
  AJUSTES_ATRASO_MAXIMO_LEDGERS,
  problemaDeLosAjustes,
  problemaDelUltimoLedger,
  REDES,
  type Lectura,
  type LineaBase,
  diffParams,
  estadoDe,
  estadoVacio,
  flatten,
  huella,
  lineaBaseDe,
  leerRed,
  textoDeEstado,
  vigilarProtocolo,
  vigilarSinBase,
} from "./protocolo";

// ---------- las figuras de las pruebas ----------

/** La línea base de prueba: el protocolo con dos parámetros, en las dos redes. */
const PARAMETROS = {
  protocol_version: 29,
  contract_ledger_cost_v0: { fee_write_ledger_entry: "1250", fee_disk_read1_kb: "223" },
  state_archival: { max_entry_ttl: 3110400 },
};

/** El protocolo nuevo: lo mismo con el protocolo 30. */
const PARAMETROS_PROTOCOLO_NUEVO = { ...PARAMETROS, protocol_version: 30 };

/** Un costo que cambia, sin tocar el protocolo: el sello por entrada escrita pasa de 1250 a 2000. */
const PARAMETROS_COSTO_NUEVO = {
  ...PARAMETROS,
  contract_ledger_cost_v0: { fee_write_ledger_entry: "2000", fee_disk_read1_kb: "223" },
};

const baseDe = (testnet: unknown = PARAMETROS, mainnet: unknown = PARAMETROS): LineaBase =>
  lineaBaseDe(
    JSON.stringify({
      version: 1,
      updated: "2026-11-20T00:00:00.000Z",
      networks: { testnet: { params: testnet }, mainnet: { params: mainnet } },
    }),
  )!;

/** La hora del reloj del Worker en las pruebas, y la del cierre de los ledgers leídos: recién cerrados. */
const AHORA = Date.UTC(2026, 10, 20, 12, 0, 0);
const AHORA_S = AHORA / 1000;

const lecturaDe = (params: unknown, ledger = 900, closeTime = AHORA_S): Lectura => ({
  protocol: (params as Record<string, unknown>).protocol_version as number,
  ledger,
  closeTime,
  params: params as Record<string, unknown>,
  modified: Object.fromEntries(Object.keys(params as Record<string, unknown>).map((n) => [n, ledger - 1])),
});

const RED_S = ["testnet", "mainnet"];

// ---------- protocolo igual, protocolo nuevo, un costo que cambia, red caída ----------

describe("una ronda contra la línea base", () => {
  it("con la red igual a la línea base no avisa nada y no cambia lo avisado", async () => {
    const r = await vigilarProtocolo({ ahora: AHORA, redes: RED_S, lecturas: { testnet: lecturaDe(PARAMETROS), mainnet: lecturaDe(PARAMETROS) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(r.avisos).toEqual([]);
    expect(r.errores).toEqual([]);
    expect(r.siguiente.el).toEqual(estadoVacio().el);
  });

  it("con un protocolo nuevo avisa una sola vez: la corrida siguiente, con lo mismo, no repite el aviso", async () => {
    const primera = await vigilarProtocolo({ ahora: AHORA, redes: RED_S, lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO), mainnet: lecturaDe(PARAMETROS) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(primera.avisos).toHaveLength(1);
    expect(primera.avisos[0]!.red).toBe("testnet");
    expect(primera.avisos[0]!.asunto).toMatch(/cambió de protocolo/);
    expect(primera.avisos[0]!.texto).toContain("protocol_version");
    expect(primera.avisos[0]!.texto).toContain("29");
    expect(primera.avisos[0]!.texto).toContain("30");
    expect(primera.avisos[0]!.texto).toContain("--actualizar-base --red testnet");
    expect(primera.avisos[0]!.texto).toContain("corré node scripts/vigilar-red.mjs");
    expect(primera.avisos[0]!.texto).toContain("commiteá scripts/vigilar-red.base.json");
    expect(primera.avisos[0]!.texto).toContain("El despliegue pide la palabra de quien lleva la operación");

    const segunda = await vigilarProtocolo({ ahora: AHORA, redes: RED_S, lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO), mainnet: lecturaDe(PARAMETROS) }, fallas: {}, base: baseDe(), estado: primera.siguiente });
    expect(segunda.avisos).toEqual([]);
    // Lo avisado queda en memoria: es lo que evita el aviso repetido.
    expect(segunda.siguiente.el.testnet).toEqual(primera.siguiente.el.testnet);
  });

  it("si la red cambia otra vez desde lo avisado vuelve a avisar, y nombra qué cambió desde el último aviso", async () => {
    const primera = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    const protocolo31 = { ...PARAMETROS_PROTOCOLO_NUEVO, protocol_version: 31 };
    const segunda = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(protocolo31) }, fallas: {}, base: baseDe(), estado: primera.siguiente });
    expect(segunda.avisos).toHaveLength(1);
    expect(segunda.avisos[0]!.texto).toContain("cambió otra vez desde el último aviso");
    expect(segunda.avisos[0]!.texto).toContain("protocol_version");
    // Y lo que queda avisado es el estado nuevo.
    expect(segunda.siguiente.el.testnet!.state).toBe(await huella(protocolo31));
  });

  it("con un costo que cambia avisa una sola vez, y el aviso nombra el parámetro con el antes y el ahora", async () => {
    const primera = await vigilarProtocolo({ ahora: AHORA, redes: ["mainnet"], lecturas: { mainnet: lecturaDe(PARAMETROS_COSTO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(primera.avisos).toHaveLength(1);
    expect(primera.avisos[0]!.red).toBe("mainnet");
    expect(primera.avisos[0]!.asunto).toMatch(/cambió los costos/);
    expect(primera.avisos[0]!.texto).toContain("contract_ledger_cost_v0");
    expect(primera.avisos[0]!.texto).toContain("1250");
    expect(primera.avisos[0]!.texto).toContain("2000");
    const segunda = await vigilarProtocolo({ ahora: AHORA, redes: ["mainnet"], lecturas: { mainnet: lecturaDe(PARAMETROS_COSTO_NUEVO) }, fallas: {}, base: baseDe(), estado: primera.siguiente });
    expect(segunda.avisos).toEqual([]);
  });

  it("con una red caída dice por qué no pudo leer y no avisa ningún cambio: lo avisado se conserva", async () => {
    // Antes de caerse, mainnet ya había avisado un cambio: tiene que seguir ahí cuando la red vuelve.
    const antes = await vigilarProtocolo({ ahora: AHORA, redes: ["mainnet"], lecturas: { mainnet: lecturaDe(PARAMETROS_COSTO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    const r = await vigilarProtocolo({ ahora: AHORA, redes: RED_S, lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO), mainnet: undefined }, fallas: { mainnet: "getLatestLedger: mainnet.sorobanrpc.com: HTTP 503" }, base: baseDe(), estado: antes.siguiente });
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]!.red).toBe("testnet");
    expect(r.errores).toEqual([{ red: "mainnet", motivo: "getLatestLedger: mainnet.sorobanrpc.com: HTTP 503" }]);
    expect(r.siguiente.el.mainnet).toEqual(antes.siguiente.el.mainnet);
  });

  it("con una red sin línea base lo dice en los errores y no avisa cambio para esa red", async () => {
    const soloTestnet = lineaBaseDe(JSON.stringify({ version: 1, networks: { testnet: { params: PARAMETROS } } }))!;
    const r = await vigilarProtocolo({ ahora: AHORA, redes: RED_S, lecturas: { testnet: lecturaDe(PARAMETROS), mainnet: lecturaDe(PARAMETROS) }, fallas: {}, base: soloTestnet, estado: estadoVacio() });
    expect(r.avisos).toEqual([]);
    expect(r.errores).toEqual([{ red: "mainnet", motivo: expect.stringContaining("línea base") }]);
  });

  it("una línea base nueva comprometida borra lo avisado cuando la red ya coincide con ella", async () => {
    const baseConCostosNuevos = baseDe(PARAMETROS_COSTO_NUEVO, PARAMETROS_COSTO_NUEVO);
    const trasCambio = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_COSTO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(trasCambio.siguiente.el.testnet).toBeDefined();
    // La base nueva (con el costo ya actualizado) y la red que coincide con ella: lo viejo se olvida, para que el
    // próximo cambio vuelva a avisar desde cero.
    const limpio = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_COSTO_NUEVO) }, fallas: {}, base: baseConCostosNuevos, estado: trasCambio.siguiente });
    expect(limpio.siguiente.el.testnet).toBeUndefined();
    expect(limpio.avisos).toEqual([]);
  });

  it("una red que vuelve a coincidir con la base una sola corrida (un RPC atrasado) conserva lo avisado", async () => {
    const trasCambio = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    const atrasado = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS) }, fallas: {}, base: baseDe(), estado: trasCambio.siguiente });
    expect(atrasado.avisos).toEqual([]);
    expect(atrasado.siguiente.el.testnet).toEqual(trasCambio.siguiente.el.testnet);
  });

  it("una red que no se pudo leer conserva también lo de una ronda anterior", async () => {
    const trasCambio = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    const caida = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: undefined }, fallas: { testnet: "corte" }, base: baseDe(), estado: trasCambio.siguiente });
    expect(caida.avisos).toEqual([]);
    expect(caida.errores).toEqual([{ red: "testnet", motivo: "corte" }]);
    expect(caida.siguiente.el).toEqual(trasCambio.siguiente.el);
    expect(caida.siguiente.observadas?.testnet).toMatchObject({ sinMirar: 1 });
  });
});

// ---------- no poder mirar, números ilegibles y nodos atrasados ----------

describe("la vigilancia cuando no puede mirar", () => {
  it("sin línea base avisa recién a la sexta vuelta, una vez por racha, y avisa cuando vuelve", async () => {
    let estado = estadoVacio();
    for (let vuelta = 1; vuelta <= 5; vuelta += 1) {
      const r = await vigilarSinBase({ estado, motivo: "HTTP 503" });
      expect(r.avisos).toEqual([]);
      estado = r.siguiente;
    }
    const sexta = await vigilarSinBase({ estado, motivo: "HTTP 503" });
    expect(sexta.avisos).toHaveLength(1);
    expect(sexta.avisos[0]!.asunto).toContain("no puede mirar la red");
    expect(sexta.avisos[0]!.texto).toContain("sin línea base");
    expect(sexta.avisos[0]!.texto).toContain("HTTP 503");
    expect(sexta.avisos[0]!.texto).not.toMatch(/cambió de protocolo|cambiaron los costos/);

    const septima = await vigilarSinBase({ estado: sexta.siguiente, motivo: "HTTP 503" });
    expect(septima.avisos).toEqual([]);
    const recuperada = await vigilarProtocolo({ ahora: AHORA,
      redes: RED_S,
      lecturas: { testnet: lecturaDe(PARAMETROS), mainnet: lecturaDe(PARAMETROS) },
      fallas: {},
      base: baseDe(),
      estado: septima.siguiente,
    });
    expect(recuperada.avisos).toHaveLength(1);
    expect(recuperada.avisos[0]!.asunto).toContain("volvió a mirar la red");
    const otra = await vigilarProtocolo({ ahora: AHORA,
      redes: RED_S,
      lecturas: { testnet: lecturaDe(PARAMETROS), mainnet: lecturaDe(PARAMETROS) },
      fallas: {},
      base: baseDe(),
      estado: recuperada.siguiente,
    });
    expect(otra.avisos).toEqual([]);
  });

  it("una red caída avisa a la sexta vuelta, no repite y reinicia la racha cuando la lectura vuelve", async () => {
    let estado = estadoVacio();
    for (let vuelta = 1; vuelta <= 6; vuelta += 1) {
      const r = await vigilarProtocolo({ ahora: AHORA,
        redes: ["testnet"],
        lecturas: {},
        fallas: { testnet: "el nodo no contesta" },
        base: baseDe(),
        estado,
      });
      estado = r.siguiente;
      if (vuelta < 6) expect(r.avisos).toEqual([]);
      else {
        expect(r.avisos).toHaveLength(1);
        expect(r.avisos[0]!.texto).toContain("el nodo no contesta");
        expect(r.avisos[0]!.texto).not.toContain("cambió");
      }
    }
    const recuperada = await vigilarProtocolo({ ahora: AHORA,
      redes: ["testnet"],
      lecturas: { testnet: lecturaDe(PARAMETROS) },
      fallas: {},
      base: baseDe(),
      estado,
    });
    expect(recuperada.avisos).toHaveLength(1);
    expect(recuperada.avisos[0]!.asunto).toContain("volvió a mirar");
    expect(recuperada.siguiente.observadas).toBeUndefined();
  });

  it("un parámetro que la línea base tiene y la red ya no: avisa un cambio removed en la primera vuelta", async () => {
    const sinArchivo = { ...PARAMETROS_PROTOCOLO_NUEVO } as Record<string, unknown>;
    delete sinArchivo.state_archival;
    const r = await vigilarProtocolo({
      ahora: AHORA,
      redes: ["testnet"],
      lecturas: { testnet: lecturaDe(sinArchivo, 901) },
      fallas: {},
      base: baseDe(),
      estado: estadoVacio(),
    });
    expect(r.errores).toEqual([]);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]!.tipo).toBe("cambio");
    expect(r.avisos[0]!.texto).toContain("state_archival: ya no está en la red");
    expect(r.avisos[0]!.texto).toContain("protocol_version");
    expect(r.siguiente.observadas).toBeUndefined();
  });

  it("un parámetro quitado sin cambiar el protocolo también avisa, una sola vez", async () => {
    const sinArchivo = { ...PARAMETROS } as Record<string, unknown>;
    delete sinArchivo.state_archival;
    const primera = await vigilarProtocolo({ ahora: AHORA, redes: ["mainnet"], lecturas: { mainnet: lecturaDe(sinArchivo) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(primera.avisos).toHaveLength(1);
    expect(primera.avisos[0]!.texto).toContain("state_archival");
    const segunda = await vigilarProtocolo({ ahora: AHORA, redes: ["mainnet"], lecturas: { mainnet: lecturaDe(sinArchivo) }, fallas: {}, base: baseDe(), estado: primera.siguiente });
    expect(segunda.avisos).toEqual([]);
  });

  it("una lectura sin protocol_version se descarta y cuenta como no poder mirar", async () => {
    const sinProtocolo = lecturaDe({ ...PARAMETROS });
    delete sinProtocolo.params.protocol_version;
    const r = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: sinProtocolo }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(r.avisos).toEqual([]);
    expect(r.errores[0]!.motivo).toContain("protocolo");
    expect(r.siguiente.observadas?.testnet).toMatchObject({ sinMirar: 1 });
  });

  it("un número que no se puede leer descarta la lectura", async () => {
    const invalida = lecturaDe(PARAMETROS_PROTOCOLO_NUEVO);
    invalida.protocol = Number.NaN;
    const r = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: invalida }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect(r.avisos).toEqual([]);
    expect(r.errores[0]!.motivo).toContain("número");
  });

  it("un ledger cerrado hace 15 minutos se descarta, en las dos redes, y no reemplaza lo avisado", async () => {
    const inicial = await vigilarProtocolo({
      ahora: AHORA,
      redes: ["testnet"],
      lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO) },
      fallas: {},
      base: baseDe(),
      estado: estadoVacio(),
    });
    expect(inicial.avisos).toHaveLength(1);
    for (const red of RED_S) {
      const vieja = lecturaDe(PARAMETROS_PROTOCOLO_NUEVO, 900, AHORA_S - 15 * 60);
      const r = await vigilarProtocolo({ ahora: AHORA, redes: [red], lecturas: { [red]: vieja }, fallas: {}, base: baseDe(), estado: inicial.siguiente });
      expect(r.avisos).toEqual([]);
      expect(r.errores[0]!.motivo).toContain("hace 15 minutos");
      expect(r.siguiente.observadas?.[red]).toMatchObject({ sinMirar: 1 });
      expect(r.siguiente.el.testnet).toEqual(inicial.siguiente.el.testnet);
    }
  });

  it("el límite: 10 minutos de atraso y 2 de adelanto todavía valen, un segundo más no", async () => {
    const ronda = (closeTime: number) =>
      vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS, 900, closeTime) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    expect((await ronda(AHORA_S - ATRASO_MAXIMO_S)).errores).toEqual([]);
    expect((await ronda(AHORA_S - ATRASO_MAXIMO_S - 1)).errores).toHaveLength(1);
    expect((await ronda(AHORA_S + ADELANTO_MAXIMO_S)).errores).toEqual([]);
    const futura = await ronda(AHORA_S + ADELANTO_MAXIMO_S + 1);
    expect(futura.errores[0]!.motivo).toContain("reloj");
    expect(futura.avisos).toEqual([]);
  });

  it("una red que vuelve a empezar (ledger bajo, hora de cierre fresca) se compara y avisa si cambió el protocolo", async () => {
    const antes = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS, 5_000_000) }, fallas: {}, base: baseDe(), estado: estadoVacio() });
    const igual = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS, 120) }, fallas: {}, base: baseDe(), estado: antes.siguiente });
    expect(igual.errores).toEqual([]);
    expect(igual.avisos).toEqual([]);
    const nuevo = await vigilarProtocolo({ ahora: AHORA, redes: ["testnet"], lecturas: { testnet: lecturaDe(PARAMETROS_PROTOCOLO_NUEVO, 120) }, fallas: {}, base: baseDe(), estado: antes.siguiente });
    expect(nuevo.errores).toEqual([]);
    expect(nuevo.avisos).toHaveLength(1);
    expect(nuevo.avisos[0]!.asunto).toMatch(/cambió de protocolo/);
  });
});

// ---------- lo que se guarda entre corridas y lo que se lee ----------

describe("el estado de lo avisado", () => {
  it("un estado guardado con ultimoLedger se lee sin romperse y el campo se ignora", () => {
    const viejo = JSON.stringify({
      v: 1,
      el: {},
      observadas: { testnet: { ultimoLedger: 900, sinMirar: 2, avisoSinMirar: false } },
      miradaBase: { ultimoLedger: 0, sinMirar: 1, avisoSinMirar: true },
    });
    const estado = estadoDe(viejo);
    expect(estado.observadas?.testnet).toEqual({ sinMirar: 2, avisoSinMirar: false });
    expect(estado.miradaBase).toEqual({ sinMirar: 1, avisoSinMirar: true });
    expect(textoDeEstado(estado)).not.toContain("ultimoLedger");
  });

  it("lo que no se entiende se descarta, y una entrada con huellas raras no cuenta", () => {
    expect(estadoDe("no es json")).toEqual(estadoVacio());
    expect(estadoDe("[1,2]")).toEqual(estadoVacio());
    expect(estadoDe(JSON.stringify({ v: 1, el: { testnet: { state: 12, base: "x", params: {} } } }))).toEqual(estadoVacio());
    // Las huellas van en hex de 64: una que no, se suelta sin tirar el resto.
    const medio = JSON.stringify({
      v: 1,
      el: {
        testnet: { state: "0".repeat(64), base: "1".repeat(64), params: { protocol_version: "z" } },
        mainnet: { state: "2".repeat(64), base: "3".repeat(64) },
      },
    });
    const estado = estadoDe(medio);
    expect(estado.el.testnet).toBeDefined();
    expect(estado.el.mainnet).toEqual({ state: "2".repeat(64), base: "3".repeat(64) });
  });

  it("ida y vuelta por texto no pierde nada", () => {
    const estado = { v: 1 as const, el: { mainnet: { state: "a".repeat(64), base: "b".repeat(64), params: { protocol_version: "c".repeat(64) } } } };
    expect(estadoDe(textoDeEstado(estado))).toEqual(estado);
    const conMirada = {
      ...estado,
      observadas: { mainnet: { sinMirar: 6, avisoSinMirar: true } },
      miradaBase: { sinMirar: 2, avisoSinMirar: false },
    };
    expect(estadoDe(textoDeEstado(conMirada))).toEqual(conMirada);
  });

  it("la línea base que no se entiende vale null", () => {
    expect(lineaBaseDe("")).toBeNull();
    expect(lineaBaseDe("{}")).toBeNull();
    expect(lineaBaseDe(JSON.stringify({ networks: [] }))).toBeNull();
    expect(lineaBaseDe(JSON.stringify({ networks: { testnet: { params: [] } } }))).toBeNull();
    expect(baseDe()).toEqual({
      version: 1,
      updated: "2026-11-20T00:00:00.000Z",
      networks: { testnet: { params: PARAMETROS }, mainnet: { params: PARAMETROS } },
    });
  });
});

// ---------- la lectura de la red, con dos pedidos chicos ----------

const RPC_TESTNET = "https://soroban-testnet.stellar.org";

/** El RPC de mentira: contesta con lo pedido, o se corta las `fallas` primeras veces. Anota cada método pedido. */
function rpcFalso(params: unknown, { fallas = 0 } = {}) {
  const metodos: string[] = [];
  let faltan = fallas;
  const fetchFalso = async (url: string | URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    if (faltan > 0) {
      faltan -= 1;
      throw new Error("corte de red de mentira");
    }
    const pedido = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
    metodos.push(pedido.method);
    if (pedido.method === "getLatestLedger") {
      const p = params as Record<string, unknown>;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { sequence: 900, protocolVersion: p.protocol_version, closeTime: AHORA_S } }), { status: 200 });
    }
    if (pedido.method === "getLedgerEntries") {
      const p = params as Record<string, unknown>;
      const entradas = Object.entries(p)
        .filter(([nombre]) => nombre !== "protocol_version")
        .map(([nombre, valor]) => ({
          keyJson: { config_setting: { config_setting_id: nombre } },
          dataJson: { config_setting: { [nombre]: valor } },
          lastModifiedLedgerSeq: 899,
        }));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries: entradas, latestLedger: 900 } }), { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "método desconocido" } }), { status: 200 });
  };
  return { fetchFalso, metodos };
}

describe("la lectura del protocolo y de los parámetros", () => {
  it("pide dos cosas y no más: el ledger nuevo y los ajustes, y arma la lectura", async () => {
    const { fetchFalso, metodos } = rpcFalso(PARAMETROS);
    const call = makeCaller([RPC_TESTNET], { fetchImpl: fetchFalso, sleep: () => Promise.resolve() });
    const r = await leerRed(call, AHORA);
    expect(metodos).toEqual(["getLatestLedger", "getLedgerEntries"]);
    expect(r.protocol).toBe(29);
    expect(r.ledger).toBe(900);
    expect(r.params).toEqual({ protocol_version: 29, contract_ledger_cost_v0: PARAMETROS.contract_ledger_cost_v0, state_archival: PARAMETROS.state_archival });
    expect(r.modified.contract_ledger_cost_v0).toBe(899);
    // El pedido de los ajustes va completo, con todos los ids que el protocolo vigente usa.
  });

  it("un RPC que rechaza los ids que no conoce vuelve a pedir solo hasta el que tiene", async () => {
    const tamanosPedidos: number[] = [];
    const detalle = rpcFalso(PARAMETROS);
    const fetchFalso = async (url: string | URL | RequestInfo, init?: RequestInit): Promise<Response> => {
      const pedido = JSON.parse(String(init?.body)) as { method: string; params: { keys: unknown[] } };
      if (pedido.method === "getLedgerEntries") {
        tamanosPedidos.push(pedido.params.keys.length);
        if (pedido.params.keys.length > 18) {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "cannot unmarshal key value: unknown variant: at index 18" } }), { status: 200 });
        }
      }
      return detalle.fetchFalso(url, init);
    };
    const call = makeCaller([RPC_TESTNET], { fetchImpl: fetchFalso, sleep: () => Promise.resolve() });
    const r = await leerRed(call, AHORA);
    expect(r.params).toEqual({ protocol_version: 29, contract_ledger_cost_v0: PARAMETROS.contract_ledger_cost_v0, state_archival: PARAMETROS.state_archival });
    expect(tamanosPedidos).toEqual([21, 18]);
  });

  it("una respuesta sin los ajustes se rechaza diciendo por qué", async () => {
    const call = makeCaller([RPC_TESTNET], { fetchImpl: rpcFalso({}).fetchFalso, sleep: () => Promise.resolve() });
    await expect(leerRed(call, AHORA)).rejects.toThrow(/no trae los parámetros/);
  });

  it("un número ilegible en la respuesta del ledger se rechaza", async () => {
    const detalle = rpcFalso(PARAMETROS);
    const fetchFalso = async (url: string | URL | RequestInfo, init?: RequestInit): Promise<Response> => {
      const respuesta = await detalle.fetchFalso(url, init);
      const cuerpo = (await respuesta.json()) as { result?: Record<string, unknown> };
      const pedido = JSON.parse(String(init?.body)) as { method: string };
      if (pedido.method === "getLatestLedger" && cuerpo.result) cuerpo.result.protocolVersion = "no se sabe";
      return new Response(JSON.stringify(cuerpo), { status: 200 });
    };
    const call = makeCaller([RPC_TESTNET], { fetchImpl: fetchFalso, sleep: () => Promise.resolve() });
    await expect(leerRed(call, AHORA)).rejects.toThrow(/número/);
  });

  it("una red cortada falla con el motivo del corte, sin colgarse: con reintentos y la falla de siempre", async () => {
    const { fetchFalso } = rpcFalso(PARAMETROS, { fallas: Infinity });
    const call = makeCaller([RPC_TESTNET], { fetchImpl: fetchFalso, sleep: () => Promise.resolve() });
    await expect(leerRed(call, AHORA)).rejects.toThrow("getLatestLedger: corte de red de mentira");
  });
});

// ---------- las reglas son las del detector: compara uno por uno ----------

describe("tal como las hace el detector", () => {
  const casos: Array<[unknown, unknown]> = [
    [{ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [1, 3] } }],
    [PARAMETROS, PARAMETROS_PROTOCOLO_NUEVO],
    [PARAMETROS, PARAMETROS_COSTO_NUEVO],
    [PARAMETROS, { ...PARAMETROS, param_nuevo: { x: 1 } }],
    [{ ...PARAMETROS, state_archival: undefined }, PARAMETROS],
  ];
  for (const [i, [antes, despues]] of casos.entries()) {
    it(`diffParams del caso ${i} da exactamente lo que da la del detector`, () => {
      expect(diffParams(antes as Record<string, unknown>, despues as Record<string, unknown>)).toEqual(
        diffParamsDelDetector(antes as Record<string, unknown>, despues as Record<string, unknown>),
      );
      // Y con el orden cambiado también.
      expect(diffParams(despues as Record<string, unknown>, antes as Record<string, unknown>)).toEqual(
        diffParamsDelDetector(despues as Record<string, unknown>, antes as Record<string, unknown>),
      );
    });
  }

  it("flatten achata igual que el del detector, con índices en las listas", () => {
    expect(flatten({ b: { c: [1, 2] } })).toEqual({ "b.c[0]": 1, "b.c[1]": 2 });
  });

  it("la huella es el sha256 del JSON canónico, la misma que estampa el detector", async () => {
    for (const valor of [PARAMETROS, PARAMETROS_PROTOCOLO_NUEVO, PARAMETROS_COSTO_NUEVO, { x: [{ a: 1 }, { b: "s" }] }]) {
      expect(await huella(valor)).toBe(huellaDelDetector(valor));
    }
    // El orden de las llaves no cambia la huella: es canónico.
    expect(await huella({ a: 1, b: 2 })).toBe(await huella({ b: 2, a: 1 }));
  });

  it("los RPC de cada red son los del detector", () => {
    expect(REDES.testnet.rpcUrls).toEqual(NETWORKS.testnet.rpcUrls);
    expect(REDES.mainnet.rpcUrls).toEqual(NETWORKS.mainnet.rpcUrls);
  });
});

// ---------- una lectura buena a mitad de racha la reinicia ----------

describe("una lectura buena a mitad de racha", () => {
  it("de una red: cinco fallas, una lectura buena y cinco fallas no dan ningún aviso", async () => {
    let estado = estadoVacio();
    const vuelta = async (buena: boolean) => {
      const r = await vigilarProtocolo({
        ahora: AHORA,
        redes: ["testnet"],
        lecturas: buena ? { testnet: lecturaDe(PARAMETROS) } : {},
        fallas: buena ? {} : { testnet: "el nodo no contesta" },
        base: baseDe(),
        estado,
      });
      estado = r.siguiente;
      return r;
    };
    for (let i = 0; i < 5; i += 1) expect((await vuelta(false)).avisos).toEqual([]);
    expect((await vuelta(true)).avisos).toEqual([]);
    expect(estado.observadas).toBeUndefined();
    for (let i = 0; i < 5; i += 1) expect((await vuelta(false)).avisos).toEqual([]);
    expect(estado.observadas?.testnet).toMatchObject({ sinMirar: 5, avisoSinMirar: false });
  });

  it("de la línea base: cinco vueltas sin ella, una con ella y cinco sin ella no dan ningún aviso", async () => {
    let estado = estadoVacio();
    for (let i = 0; i < 5; i += 1) {
      const r = await vigilarSinBase({ estado, motivo: "HTTP 503" });
      expect(r.avisos).toEqual([]);
      estado = r.siguiente;
    }
    const buena = await vigilarProtocolo({
      ahora: AHORA,
      redes: RED_S,
      lecturas: { testnet: lecturaDe(PARAMETROS), mainnet: lecturaDe(PARAMETROS) },
      fallas: {},
      base: baseDe(),
      estado,
    });
    expect(buena.avisos).toEqual([]);
    expect(buena.siguiente.miradaBase).toBeUndefined();
    estado = buena.siguiente;
    for (let i = 0; i < 5; i += 1) {
      const r = await vigilarSinBase({ estado, motivo: "HTTP 503" });
      expect(r.avisos).toEqual([]);
      estado = r.siguiente;
    }
    expect(estado.miradaBase).toEqual({ sinMirar: 5, avisoSinMirar: false });
  });
});

// ---------- lo que se le pide a la respuesta de cada nodo ----------

describe("la validación de la respuesta de un nodo", () => {
  const bueno = { sequence: 900, protocolVersion: 29, closeTime: String(AHORA_S) };

  it("una respuesta fresca y legible no tiene problema", () => {
    expect(problemaDelUltimoLedger(bueno, AHORA)).toBeNull();
  });

  it("dice qué campo falta, cuál no se lee y cuál es viejo", () => {
    expect(problemaDelUltimoLedger({ ...bueno, closeTime: undefined }, AHORA)).toBe("no trae closeTime");
    expect(problemaDelUltimoLedger({ ...bueno, closeTime: "ayer" }, AHORA)).toBe("trae un closeTime que no se puede leer");
    expect(problemaDelUltimoLedger({ ...bueno, protocolVersion: undefined, sequence: "x" }, AHORA)).toBe(
      "trae un sequence que no se puede leer, no trae protocolVersion",
    );
    expect(problemaDelUltimoLedger({ ...bueno, closeTime: String(AHORA_S - 15 * 60) }, AHORA)).toBe(
      "ledger cerrado hace 15 minutos, más viejo que el límite de 10",
    );
    expect(problemaDelUltimoLedger({ ...bueno, closeTime: String(AHORA_S + 600) }, AHORA)).toContain("reloj");
    expect(problemaDelUltimoLedger(null, AHORA)).toContain("no trae un ledger");
  });

  it("los ajustes sin parámetros, con un ledger de cambio ilegible o sin latestLedger no sirven", () => {
    const entrada = (modificado: unknown) => ({
      keyJson: { config_setting: { config_setting_id: "state_archival" } },
      dataJson: { config_setting: { state_archival: { max_entry_ttl: 1 } } },
      lastModifiedLedgerSeq: modificado,
    });
    expect(problemaDeLosAjustes({ entries: [entrada(899)], latestLedger: 900 }, 900)).toBeNull();
    expect(problemaDeLosAjustes({ entries: [], latestLedger: 900 }, 900)).toContain("no trae los parámetros");
    expect(problemaDeLosAjustes({ entries: [entrada("x")], latestLedger: 900 }, 900)).toContain("lastModifiedLedgerSeq");
    expect(problemaDeLosAjustes({ entries: [entrada(899)] }, 900)).toBe("no trae latestLedger");
    expect(problemaDeLosAjustes({ entries: [entrada(899)], latestLedger: "x" }, 900)).toContain("no se puede leer");
  });

  it("los ajustes de un nodo atrasado (latestLedger a más de 12 ledgers) no sirven, uno apenas atrás sí", () => {
    const resultado = (latestLedger: number) => ({
      entries: [
        {
          keyJson: { config_setting: { config_setting_id: "state_archival" } },
          dataJson: { config_setting: { state_archival: { max_entry_ttl: 1 } } },
          lastModifiedLedgerSeq: 1,
        },
      ],
      latestLedger,
    });
    expect(problemaDeLosAjustes(resultado(900 - AJUSTES_ATRASO_MAXIMO_LEDGERS), 900)).toBeNull();
    expect(problemaDeLosAjustes(resultado(900 - AJUSTES_ATRASO_MAXIMO_LEDGERS - 1), 900)).toBe(
      "latestLedger 887 está 13 ledgers atrás del ledger 900 ya leído (el límite es 12)",
    );
    expect(problemaDeLosAjustes(resultado(900 + AJUSTES_ADELANTO_MAXIMO_LEDGERS), 900)).toBeNull();
    expect(problemaDeLosAjustes(resultado(900 + AJUSTES_ADELANTO_MAXIMO_LEDGERS + 1), 900)).toContain("adelante");
  });
});
