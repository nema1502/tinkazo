import { describe, expect, it, vi } from "vitest";
import { type Diagnostico, conElTopeDelPortero, costoAltoDelPortero, esCostoAlto, nivelDelCosto, rojoDelPatrocinio, topeDelPorteroXlm } from "./chequeo-red";
import { ESPERA_SI_PAGO_MS, conElEventoPagado, loSalvaUnEventoPagado, pagaUnEventoDeEmpresa, siLoPago } from "./evento-pagado";
import { ErrorPortero, type EstadoDelPatrocinio, errorDeRespuesta, estadoDelPatrocinio, olvidarElEstado } from "./patrocinador";

/**
 * La red de prueba llena (#716). Cuando el estado de la red pasa su objetivo, sellar en Prueba sube de unos centavos a más
 * de 1 XLM en pocas horas. El portero de Prueba paga hasta 1 XLM por transacción, y la página creía que el rojo era el de
 * Pollar (33 XLM): quien entraba con Google tocaba Sellar, el portero decía que no y la página contaba "ocupado", sin salida.
 *
 * Acá, la lógica pura: con el portero, en Prueba, el rojo es su tope con margen. En Oficial no cambia nada.
 */

const diag = (o: Partial<Diagnostico> = {}): Diagnostico => ({
  nivel: "verde",
  caso: null,
  casos: [],
  red: "testnet",
  rpc: null,
  pagador: "patrocinado",
  costoXlm: 0.05,
  rojoXlm: 33,
  ms: 300,
  ledger: 1,
  protocolo: 30,
  inclusionP90: 100,
  saldoXlm: null,
  restaurar: false,
  sinInternet: false,
  sinChequeo: false,
  motivo: "ok",
  hora: 0,
  ...o,
});

describe("el tope del portero, solo en Prueba", () => {
  it("Prueba tiene el tope del portero con margen, y Oficial no tiene ninguno propio", () => {
    expect(topeDelPorteroXlm("testnet")).toBe(0.9);
    expect(topeDelPorteroXlm("mainnet")).toBeNull();
  });

  it("en Prueba con el portero: por debajo de 0,9 verde, por encima rojo, en las tres franjas", () => {
    expect(nivelDelCosto(0.05, "patrocinado", "testnet", true)).toBe("verde");
    expect(nivelDelCosto(0.9, "patrocinado", "testnet", true)).toBe("verde");
    expect(nivelDelCosto(0.91, "patrocinado", "testnet", true)).toBe("rojo");
    expect(nivelDelCosto(5, "patrocinado", "testnet", true)).toBe("rojo");
    expect(nivelDelCosto(20, "patrocinado", "testnet", true)).toBe("rojo");
    expect(nivelDelCosto(40, "patrocinado", "testnet", true)).toBe("rojo");
  });

  it("en Prueba con Pollar, como siempre: el rojo recién por encima de 33", () => {
    expect(nivelDelCosto(0.91, "patrocinado", "testnet")).toBe("verde");
    expect(nivelDelCosto(20, "patrocinado", "testnet")).toBe("amarillo");
    expect(nivelDelCosto(40, "patrocinado", "testnet")).toBe("rojo");
  });

  it("quien paga con su cuenta no tiene tope que se corte, con o sin portero", () => {
    expect(nivelDelCosto(0.91, "propio", "testnet", true)).toBe("verde");
    expect(nivelDelCosto(20, "propio", "testnet", true)).toBe("amarillo");
  });

  it("en Oficial, con o sin portero, los mismos umbrales de siempre", () => {
    for (const conPortero of [false, true]) {
      expect(nivelDelCosto(0.25, "patrocinado", "mainnet", conPortero)).toBe("verde");
      expect(nivelDelCosto(0.3, "patrocinado", "mainnet", conPortero)).toBe("amarillo");
      expect(nivelDelCosto(0.34, "patrocinado", "mainnet", conPortero)).toBe("rojo");
    }
  });
});

describe("una noche cara, con un evento de empresa pagado", () => {
  const caro = (o: Partial<Diagnostico> = {}) => diag({ red: "mainnet", rojoXlm: 0.33, costoXlm: 0.6, nivel: "rojo", caso: "costo-alto", casos: [{ caso: "costo-alto", nivel: "rojo" }], ...o });

  it("con el portero llega hasta 0,9 y no más, y lo gratis se corta donde siempre", () => {
    expect([rojoDelPatrocinio("mainnet", true, true), rojoDelPatrocinio("mainnet", true), rojoDelPatrocinio("mainnet")]).toEqual([0.9, 0.33, 0.33]);
    expect(nivelDelCosto(0.9, "patrocinado", "mainnet", true, true)).toBe("amarillo");
    expect(nivelDelCosto(0.91, "patrocinado", "mainnet", true, true)).toBe("rojo");
    expect(nivelDelCosto(0.34, "patrocinado", "mainnet", true, false)).toBe("rojo");
    // Si paga Pollar, manda su tope: haber pagado no lo mueve. Y en Prueba no hay eventos pagados.
    expect(nivelDelCosto(0.34, "patrocinado", "mainnet", false, true)).toBe("rojo");
    expect(rojoDelPatrocinio("testnet", true, true)).toBe(0.9);
  });

  it("la caja roja pasa a aviso y deja sellar, y con otro problema a la vista no", () => {
    expect(conElEventoPagado(caro(), true)).toMatchObject({ nivel: "amarillo", caso: "costo-alto", rojoXlm: 0.9 });
    for (const d of [caro({ costoXlm: 0.95 }), caro({ restaurar: true }), caro({ pagador: "propio" }), caro({ caso: "rpc-caido", casos: [{ caso: "rpc-caido", nivel: "rojo" }] })]) {
      expect(loSalvaUnEventoPagado(d)).toBe(false);
      expect(conElEventoPagado(d, true)).toBe(d);
    }
    const d = caro();
    expect(conElEventoPagado(d, false)).toBe(d);
  });

  it("al sellar vale lo que se supo antes del toque, aunque el portero ya no conteste: a quien pagó no se le corta por una pregunta de más", async () => {
    const cuenta = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
    const evento = { prendida: true, horas: 12, tandas: 4, premios: 50, abierto: null, usa: [{ hasta: 300, usa: 1 }], cortesia: 0, lugar: true, tope: { quedan: 9, max: 12, faltaMs: null }, empresa: { cierres: 4 } };
    const cupo = { prendido: true, rige: "portero", mes: "2026-12", sellos: { usados: 0, max: 20, quedan: 1 }, sorteos: { usados: 0, max: 40, quedan: 40 }, liberaEn: Date.UTC(2027, 0, 1), oficial: { acceso: true, sorteos: { quedan: 1, proximoVence: null }, evento } };
    const caido = vi.fn(async () => Promise.reject(new Error("corte")));
    vi.stubGlobal("fetch", caido);
    const rige = async (saber: (g: string) => Promise<EstadoDelPatrocinio>) => (await saber(cuenta)).rige === "portero";
    try {
      olvidarElEstado();
      // Hace una hora: ya pasó lo que vale una respuesta para no preguntar de nuevo.
      const antes = await estadoDelPatrocinio(cuenta, { url: "https://pm.example.org", ahora: () => Date.now() - 3_600_000, fetch: async () => new Response(JSON.stringify(cupo), { status: 200 }) });
      expect(antes.rige).toBe("portero");
      expect(await pagaUnEventoDeEmpresa(rige)).toBe(true);
      expect(caido).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      olvidarElEstado();
    }
  });

  it("la caja no espera la respuesta del servicio: vale lo último que se supo y, sin saber nada, hay un tope corto", async () => {
    const cuenta = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
    const evento = { prendida: true, horas: 12, tandas: 4, premios: 50, abierto: null, usa: [{ hasta: 300, usa: 1 }], cortesia: 0, lugar: true, tope: { quedan: 9, max: 12, faltaMs: null }, empresa: { cierres: 4 } };
    const cupo = { prendido: true, rige: "portero", mes: "2026-12", sellos: { usados: 0, max: 20, quedan: 1 }, sorteos: { usados: 0, max: 40, quedan: 40 }, liberaEn: Date.UTC(2027, 0, 1), oficial: { acceso: true, sorteos: { quedan: 1, proximoVence: null }, evento } };
    const colgado = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", "https://pm.example.org");
    vi.stubGlobal("fetch", colgado);
    vi.useFakeTimers();
    try {
      olvidarElEstado();
      await estadoDelPatrocinio(cuenta, { url: "https://pm.example.org", ahora: () => Date.now() - 3_600_000, fetch: async () => new Response(JSON.stringify(cupo), { status: 200 }) });
      // En el toque no pregunta nada.
      expect(await siLoPago(caro(), cuenta)).toMatchObject({ nivel: "amarillo" });
      expect(colgado).not.toHaveBeenCalled();
      // Con la página quieta tampoco espera, y se pone al día de fondo.
      expect(await siLoPago(caro(), cuenta, () => undefined)).toMatchObject({ nivel: "amarillo" });
      expect(colgado).toHaveBeenCalledTimes(1);
      olvidarElEstado();
      const d = caro();
      const espera = siLoPago(d, cuenta);
      await vi.advanceTimersByTimeAsync(ESPERA_SI_PAGO_MS);
      expect(await espera).toBe(d);
      // Lo que se sabía cambió: contesta de fondo que ahora sí lo pagó, y avisa una vez. Con otra cuenta: la pregunta de antes sigue colgada.
      const otra = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
      const gratis = { ...cupo, oficial: { ...cupo.oficial, evento: { ...evento, empresa: undefined } } };
      olvidarElEstado();
      await estadoDelPatrocinio(otra, { url: "https://pm.example.org", ahora: () => Date.now() - 3_600_000, fetch: async () => new Response(JSON.stringify(gratis), { status: 200 }) });
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify(cupo), { status: 200 }));
      const alSaberse = vi.fn();
      expect((await siLoPago(caro(), otra, alSaberse)).nivel).toBe("rojo");
      await vi.waitFor(() => expect(alSaberse).toHaveBeenCalledTimes(1));
      expect((await siLoPago(caro(), otra, alSaberse)).nivel).toBe("amarillo");
      expect(alSaberse).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      olvidarElEstado();
    }
  });
});

describe("el diagnóstico con lo que dijo el portero", () => {
  it("rige el portero y el sello cuesta más que su tope: costo alto en rojo, antes del toque", () => {
    for (const costoXlm of [1, 5, 20]) {
      const d = conElTopeDelPortero(diag({ costoXlm }), true);
      expect(d).toMatchObject({ nivel: "rojo", caso: "costo-alto", rojoXlm: 0.9 });
      expect(d.casos).toContainEqual({ caso: "costo-alto", nivel: "rojo" });
    }
  });

  it("la caja que sale del tope del portero queda marcada: es de la revisión, no de un sello que no entró", () => {
    expect(conElTopeDelPortero(diag({ costoXlm: 1.2 }), true).porElTopeDelPortero).toBe(true);
    expect(diag({ costoXlm: 1.2 }).porElTopeDelPortero).toBeUndefined();
  });

  it("con otro aviso amarillo, el rojo del costo manda y el aviso queda anotado", () => {
    const d = conElTopeDelPortero(diag({ nivel: "amarillo", caso: "saturada", casos: [{ caso: "saturada", nivel: "amarillo" }], costoXlm: 2 }), true);
    expect(d).toMatchObject({ nivel: "rojo", caso: "costo-alto" });
    expect(d.casos).toContainEqual({ caso: "saturada", nivel: "amarillo" });
  });

  it("por debajo del tope, con Pollar, con la cuenta propia o sin costo medido: no cambia nada", () => {
    const barato = diag({ costoXlm: 0.5 });
    expect(conElTopeDelPortero(barato, true)).toBe(barato);
    const conPollar = diag({ costoXlm: 2 });
    expect(conElTopeDelPortero(conPollar, false)).toBe(conPollar);
    const propio = diag({ costoXlm: 2, pagador: "propio" });
    expect(conElTopeDelPortero(propio, true)).toBe(propio);
    const sinCosto = diag({ costoXlm: null });
    expect(conElTopeDelPortero(sinCosto, true)).toBe(sinCosto);
  });

  it("en Oficial no cambia nada", () => {
    const d = diag({ red: "mainnet", costoXlm: 0.3, rojoXlm: 0.33, nivel: "amarillo", caso: "costo-alto", casos: [{ caso: "costo-alto", nivel: "amarillo" }] });
    expect(conElTopeDelPortero(d, true)).toBe(d);
  });
});

describe("el no del portero porque cuesta demasiado", () => {
  const caros = [
    ["su simulación pasa el tope (sello)", errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" })],
    ["los recursos declarados pasan el tope", errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "recursos" })],
    ["su simulación pasa el tope (sorteo del servicio)", errorDeRespuesta(400, { motivo: "fee-alta", detalle: "simulacion" })],
  ] as const;

  it.each(caros)("en Prueba es costo alto, con su salida: %s", (_n, e) => {
    const c = costoAltoDelPortero(e, "testnet", 0.5);
    expect(esCostoAlto(c)).toBe(true);
    expect(c?.costoXlm).toBeGreaterThanOrEqual(0.9);
    expect(costoAltoDelPortero(e, "testnet", 1.4)?.costoXlm).toBe(1.4);
  });

  it.each(caros)("en Oficial no cambia: %s", (_n, e) => {
    expect(costoAltoDelPortero(e, "mainnet", 0.5)).toBeNull();
  });

  it("el total declarado es costo alto solo si lo que se midió pasa el tope: si no, es la transacción mal armada", () => {
    // El portero dice `total` cuando lo declarado pasa su tope, y también cuando declara menos que los recursos (armado).
    const total = errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "total" });
    expect(costoAltoDelPortero(total, "testnet", 1.4)?.costoXlm).toBe(1.4);
    expect(costoAltoDelPortero(total, "testnet", 0.5)).toBeNull();
    expect(costoAltoDelPortero(total, "testnet")).toBeNull();
    expect(costoAltoDelPortero(total, "mainnet", 1.4)).toBeNull();
  });

  it("un fee-alta sin detalle no se toma por costo alto", () => {
    expect(costoAltoDelPortero(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta" }), "testnet", 0.5)).toBeNull();
    expect(costoAltoDelPortero(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "otra" }), "testnet", 0.5)).toBeNull();
    expect(costoAltoDelPortero(errorDeRespuesta(400, { motivo: "fee-alta" }), "testnet", 0.5)).toBeNull();
  });

  it("lo que se arregla armando de nuevo, u otro no del portero, no es costo alto", () => {
    const otros = [
      errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "inclusion" }),
      errorDeRespuesta(400, { motivo: "fee-alta", detalle: "recursos" }),
      errorDeRespuesta(400, { motivo: "no-permitida", razon: "ventana" }),
      new ErrorPortero("cupo-cuenta", 429, { que: "sellos" }),
      new ErrorPortero("cerrado", 0),
      new Error("portero-no-permitida/fee-alta"),
      null,
    ];
    for (const e of otros) expect(costoAltoDelPortero(e, "testnet", 0.5)).toBeNull();
  });
});
