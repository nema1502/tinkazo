import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerEvento, loDeEstaTanda } from "../../../src/evento-cuenta";
import { problemaDeRespuesta } from "../../../src/llave/contrato-portero";
import { decidirAcceso } from "../../../src/stellar/acceso-oficial";
import { leerCupo } from "../../../src/stellar/patrocinador";
import { leerConfig, segunSusTablas } from "./config";
import { escena } from "./devolucion-prueba";
import { SELLOS_POR_DIA } from "./eventos";
import { limitesDeTitular } from "./llave/topes-llave";
import { atenderLlaveEnElObjeto } from "./llave/index-llave";
import { ANA, T, montarSello } from "./llave/sellar-montaje-prueba";
import { passkeyDePrueba } from "./llave/sellar-prueba";
import { emitirSesion } from "./llave/sesion";
import { preciosPublicos } from "./rutas-altas";

/**
 * El evento que cuenta como uno, por las rutas: lo que contesta el portero, lo que entiende el sitio y lo que entiende el sitio de
 * antes. El servicio y el sitio se suben por separado, así que las cuatro combinaciones tienen que andar.
 */

const PRENDIDO = { EVENTO_CUENTA_UNO: "1" };
const H = 3_600_000;

/** La escena de las devoluciones, con su reloj a mano. */
function mesa() {
  const { e, ...s } = escena();
  return { ...s, cupos: e.cupos, ahora: () => e.ahora };
}
type Mesa = ReturnType<typeof mesa>;

describe("por el proveedor", () => {
  const sellar = async (e: Mesa, p: Awaited<ReturnType<Mesa["portero"]>>, k: Keypair, ganadores = 1) => {
    const t = e.sello(k, { ganadores });
    const r = await p.procesar(t.xdr);
    return { ...r, ...t };
  };

  it("en 0, /cupo contesta los mismos campos que siempre y cada sello gasta uno", async () => {
    const e = mesa();
    const p = await e.portero({ EVENTO_CUENTA_UNO: "0" });
    const k = e.admitida(3);
    for (let i = 0; i < 2; i++) expect((await sellar(e, p, k)).estado).toBe(200);
    const r = await p.cupoDe(k.publicKey());
    expect(Object.keys(r.cuerpo.oficial as object)).toEqual(["acceso", "sorteos"]);
    expect(r.cuerpo.oficial).toMatchObject({ sorteos: { quedan: 1 } });
    expect(r.cuerpo.sellos).toEqual({ usados: 2, max: 100, quedan: 1 });
    expect((await p.estado()).cuerpo).not.toHaveProperty("eventos");
  });

  it("con el último evento ya abierto, el sitio nuevo sabe que la segunda entra y la tercera no", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(1);
    const leer = async () => leerCupo(200, (await p.cupoDe(k.publicKey())).cuerpo, "mainnet");
    expect(decidirAcceso(await leer(), "sello", 1)).toEqual({ que: "sigue" });
    expect((await sellar(e, p, k)).estado).toBe(200);
    expect(e.quedan(k)).toBe(0);
    expect(decidirAcceso(await leer(), "sello", 1)).toEqual({ que: "sigue" });
    expect(decidirAcceso(await leer(), "sello", 60)).toEqual({ que: "sin-sorteos", quedan: 0, hacenFalta: 1 });
    expect((await sellar(e, p, k)).estado).toBe(200);
    expect(decidirAcceso(await leer(), "sello", 1)).toEqual({ que: "sin-sorteos", quedan: 0, hacenFalta: 1 });
    expect(await sellar(e, p, k)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos", vencieron: 0 } });
  });

  it("el sitio de antes no mira el evento: con sorteos sella, y sin sorteos lo dice como hoy", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(2);
    await sellar(e, p, k);
    const { oficial, ...resto } = (await p.cupoDe(k.publicKey())).cuerpo as { oficial: { evento?: unknown } };
    const { evento: _e, ...deAntes } = oficial;
    const estado = leerCupo(200, { ...resto, oficial: deAntes }, "mainnet");
    expect(decidirAcceso(estado, "sello", 1)).toEqual({ que: "sigue" });
  });

  it("dos sellos a la vez con un solo evento: se pagan los dos y gastan uno", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(1);
    const res = await Promise.all([sellar(e, p, k), sellar(e, p, k)]);
    expect(res.map((r) => r.estado)).toEqual([200, 200]);
    expect(e.quedan(k)).toBe(0);
    expect((await p.estado()).cuerpo.eventos).toMatchObject({ listo: true, abiertos: 1 });
  });

  it("el sello que entra tarde devuelve su evento, y con otro sello en el mismo no lo devuelve de más", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(1);
    const uno = await sellar(e, p, k);
    e.entroTarde(uno);
    e.pasaLaEspera();
    const r = await p.cupoDe(k.publicKey(), uno.hash);
    expect(r.cuerpo).toMatchObject({ devuelto: true, oficial: { sorteos: { quedan: 1 }, evento: { abierto: null } } });
    // El reintento abre el evento, y otro sello entra en él.
    const dos = await sellar(e, p, k);
    await sellar(e, p, k);
    expect(e.quedan(k)).toBe(0);
    e.cupos.cerrar(dos.hash, "fallo", 6_000);
    e.cupos.devolver(dos.hash, e.ahora());
    expect(e.quedan(k)).toBe(0);
  });

  it("la tanda que entró sin gastar y llegó tarde no dice que volvió algo: dice que no había nada que devolver", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(1);
    await sellar(e, p, k);
    const dos = await sellar(e, p, k);
    e.entroTarde(dos);
    e.pasaLaEspera();
    expect((await p.cupoDe(k.publicKey(), dos.hash)).cuerpo).toMatchObject({ devuelto: false, sinNadaQueDevolver: true, oficial: { sorteos: { quedan: 0 } } });
    expect((await p.cupoDe(k.publicKey(), "a".repeat(64))).cuerpo).not.toHaveProperty("sinNadaQueDevolver");
  });

  it("con el tope del día lleno, /cupo dice cuándo vuelve también al sitio de antes, y el sello da 429", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(20);
    const primero = e.ahora();
    for (let i = 0; i < SELLOS_POR_DIA; i++) expect((await sellar(e, p, k)).estado).toBe(200);
    const r = await p.cupoDe(k.publicKey());
    // Al minuto, como lo dice el sitio: el segundo del primer sello no se ve.
    const vuelve = Math.ceil((primero + 24 * H) / 60_000) * 60_000;
    expect(r.cuerpo).toMatchObject({ sellos: { usados: 12, max: 12, quedan: 0 }, liberaEn: vuelve });
    expect(decidirAcceso(leerCupo(200, r.cuerpo, "mainnet"), "sello", 1)).toMatchObject({ que: "tope-mes", max: 12 });
    const { evento: _e, ...deAntes } = r.cuerpo.oficial as { evento?: unknown };
    expect(decidirAcceso(leerCupo(200, { ...r.cuerpo, oficial: deAntes }, "mainnet"), "sello", 1)).toEqual({ que: "tope-mes", liberaEn: vuelve, max: 12 });
    expect(await sellar(e, p, k)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sellos", max: 12 } });
  });

  it("quien solo tiene regalo lee en /cupo que llegó a sus 8 y cuándo vuelve, el sitio lo frena antes de la firma y el sello dice lo mismo", async () => {
    const e = mesa();
    // Entran 12 sellos en la bolsa general del día: con 8 usados, los que siguen son para los demás.
    const uno = 130_000 + leerConfig({ RED: "mainnet", ALTAS: "1" }).reservaSorteo;
    const p = await e.portero({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(12 * uno) });
    const k = Keypair.random();
    const g = k.publicKey();
    e.cupos.admitir(g, "cupon", e.ahora());
    e.cupos.otorgar({ usuario: `u-${g}`, cuenta: g, origen: "gratis", ref: `gratis:${g}`, sorteos: 9, dias: 60 }, e.ahora());
    const vuelve = Math.ceil((e.ahora() + 24 * H) / 60_000) * 60_000;
    // El primero llena su evento de premios y los demás van de a dos: el octavo deja el suyo a medias.
    for (let i = 0; i < 8; i++) expect((await sellar(e, p, k, i === 0 ? 50 : 1)).estado, `sello ${i + 1}`).toBe(200);
    const cuerpo = (await p.cupoDe(g)).cuerpo;
    expect(cuerpo).toMatchObject({ sellos: { usados: 8, max: 8, quedan: 0 }, liberaEn: vuelve, oficial: { evento: { lugar: true, tope: { quedan: 0, max: 8, deRegalo: true } } } });
    expect(decidirAcceso(leerCupo(200, cuerpo, "mainnet"), "sello", 1)).toMatchObject({ que: "tope-mes", max: 8 });
    expect(await sellar(e, p, k)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sellos", max: 8 } });
    expect((await p.estado()).cuerpo).toMatchObject({ eventos: { listo: true, esperanCuentas: 1, esperanLlave: 0 } });
    // Con el ajuste en 100, sin desplegar, vuelve a entrar. Más de su techo no se guarda, y 0 lo saca.
    for (const v of [101, -1, 1.5]) expect(p.ajustar("regalo_parte_bolsa", v)).toBe(false);
    expect(p.ajustar("regalo_parte_bolsa", 100)).toBe(true);
    expect(decidirAcceso(leerCupo(200, (await p.cupoDe(g)).cuerpo, "mainnet"), "sello", 1)).toEqual({ que: "sigue" });
    expect((await p.estado()).cuerpo).toMatchObject({ eventos: { esperanCuentas: 0 } });
    expect(p.ajustar("regalo_parte_bolsa", 0)).toBe(true);
    expect((await sellar(e, p, k)).estado).toBe(429);
  });

  it("/cupo no dice el segundo del primer sello: el final va al cuarto de hora, y el sitio sigue diciendo que entra", async () => {
    const e = mesa();
    const p = await e.portero(PRENDIDO);
    const k = e.admitida(2);
    const inicio = e.ahora();
    await sellar(e, p, k);
    const leido = leerCupo(200, (await p.cupoDe(k.publicKey())).cuerpo, "mainnet");
    const abierto = leido.rige === "portero" ? leido.oficial?.evento?.abierto : null;
    const final = ((await p.cupoDe(k.publicKey())).cuerpo.oficial as { evento: { abierto: { faltaMs: number } } }).evento.abierto.faltaMs + e.ahora();
    expect(final % (15 * 60_000)).toBe(0);
    expect(inicio + 12 * H - final).toBeGreaterThanOrEqual(0);
    expect(inicio + 12 * H - final).toBeLessThan(15 * 60_000);
    expect(abierto).toMatchObject({ lleva: 1, quedan: 1 });
  });

  it("una cuenta verificada sigue con sus topes, y lo sellado de más en el mes siempre se puede sortear", async () => {
    const cfg = leerConfig({ RED: "mainnet", ALTAS: "1", MAX_SELLOS_MES: "100", ...PRENDIDO });
    expect(limitesDeTitular(cfg, () => undefined)).toMatchObject({ maxSellos: 60, maxSorteos: 100, evento: { porDia: 12 } });
    expect(limitesDeTitular({ ...cfg, eventoCuentaUno: false }, () => undefined)).not.toHaveProperty("evento");
    const e = mesa();
    const k = e.admitida(3);
    const p = await e.portero({ ...PRENDIDO, CUENTAS_VERIFICADAS: k.publicKey(), MAX_SELLOS_VERIFICADA: "200" });
    expect((await p.cupoDe(k.publicKey())).cuerpo).toMatchObject({ sellos: { max: 200 }, oficial: { evento: { tope: { max: 200 } } } });
  });

  it("solo un 1 la prende, y solo en la red principal con las altas", () => {
    const prende = (env: Parameters<typeof leerConfig>[0]) => leerConfig(env).eventoCuentaUno;
    expect(prende({ RED: "mainnet", ALTAS: "1", ...PRENDIDO })).toBe(true);
    for (const v of ["0", "", "true", " 1", undefined]) expect(prende({ RED: "mainnet", ALTAS: "1", ...(v === undefined ? {} : { EVENTO_CUENTA_UNO: v }) }), String(v)).toBe(false);
    expect(prende({ RED: "mainnet", ALTAS: "0", ...PRENDIDO })).toBe(false);
    expect(prende({ RED: "testnet", ALTAS: "1", ...PRENDIDO })).toBe(false);
  });

  it("si sus tablas no se pudieron crear, la regla no existe para nadie: ni en Precios ni en los topes", async () => {
    const cfg = leerConfig({ RED: "mainnet", ALTAS: "1", MAX_SELLOS_MES: "100", ...PRENDIDO });
    const sin = segunSusTablas(cfg, false);
    expect(segunSusTablas(cfg, true)).toBe(cfg);
    expect(preciosPublicos(sin)).not.toHaveProperty("evento");
    expect(limitesDeTitular(sin, () => undefined)).toMatchObject({ maxSellos: 100 });
    expect(limitesDeTitular(sin, () => undefined)).not.toHaveProperty("evento");
    // Apagada, no hay nada que avisar.
    expect(segunSusTablas({ ...cfg, eventoCuentaUno: false }, false)).not.toHaveProperty("eventoSinTablas");
  });

  it("los precios dicen la regla solo prendida", () => {
    const base = { RED: "mainnet", ALTAS: "1" };
    expect(preciosPublicos(leerConfig(base))).not.toHaveProperty("evento");
    expect(preciosPublicos(leerConfig({ ...base, ...PRENDIDO }))).toMatchObject({ evento: { horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 } });
  });
});

describe("con la llave de quien organiza", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: T }));
  afterEach(() => void vi.useRealTimers());
  const PASSKEY = passkeyDePrueba("ana");

  async function conEvento(sorteos: number, prendida = true) {
    const m = await montarSello();
    m.contexto.cfg = { ...m.cfg, eventoCuentaUno: prendida };
    const cuenta = m.cuentaDe(PASSKEY, ANA);
    m.darSorteos(ANA, sorteos);
    let i = 0;
    const sellar = async (ganadores = 1) => {
      i++;
      const r = await m.llamar(m.cuerpo(m.pedido(PASSKEY, cuenta, { nonce: BigInt(1000 + i), datos: { ganadores, cantidad: 300, huella: new Uint8Array(32).fill(i) as never } })));
      await m.libres();
      return r;
    };
    const estado = async (evento: boolean) => {
      const { sesion } = await emitirSesion(ANA, m.ahora(), m.contexto.claves.sesion);
      const r = await atenderLlaveEnElObjeto({ ruta: "estado", pedido: null, sesion, anfitrion: "127.0.0.1", ip: "10.0.0.1", ...(evento ? { evento: true as const } : {}) }, m.contexto);
      // La cuenta de la prueba no nació en la red: lo demás cumple el contrato que mira el sitio.
      expect(problemaDeRespuesta("estado", r.estado, { ...r.cuerpo, llaves: [] })).toBeNull();
      return r.cuerpo;
    };
    return { m, sellar, estado };
  }

  it("con un solo evento sella 8 tandas y dos de más, y la siguiente da 402 sin pagar nada", async () => {
    const { m, sellar } = await conEvento(1);
    for (let i = 0; i < 10; i++) expect(await sellar(), `tanda ${i + 1}`).toMatchObject({ estado: 200 });
    expect(m.quedan(ANA)).toBe(0);
    const enviados = m.red.enviados.length;
    expect(await sellar()).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    expect(m.red.enviados).toHaveLength(enviados);
  });

  it("lo que apartaron los demás frena antes de llamar a la red, y el estado lo decía desde antes", async () => {
    const { m, sellar, estado } = await conEvento(3);
    // Otra persona abrió su evento: su sello y lo de la tanda que sigue ocupan la bolsa entera.
    const otra = `v1:${"b".repeat(64)}`;
    m.darSorteos(otra, 1);
    const lim = limitesDeTitular(m.contexto.cfg, () => undefined);
    const uno = Math.floor(lim.topeGeneral / 2) - lim.reservaSorteo;
    expect(m.contexto.cupos.reservar({ hash: "d".repeat(64), cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado: uno, vence: 1, ganadores: 1, titular: otra }, T, lim).ok).toBe(true);
    expect((await estado(true)).evento).toMatchObject({ lugar: false });
    const enviados = m.red.enviados.length;
    expect(await sellar()).toMatchObject({ cuerpo: { motivo: "bolsa" } });
    expect(m.red.enviados).toHaveLength(enviados);
  });

  it("quien solo tiene regalo espera al llegar a 8 antes de llamar a la red, con su hora, y el estado lo decía desde antes", async () => {
    const { m, sellar, estado } = await conEvento(5);
    m.contexto.cupos.fijarAjuste("regalo_parte_bolsa", "1", T);
    // El primero llena su evento de premios: el que sigue abre otro, y no espera.
    expect(await sellar(50)).toMatchObject({ estado: 200 });
    expect((await estado(true)).evento).toMatchObject({ lugar: true, tope: { quedan: 7, max: 8 }, abierto: { faltaMs: 12 * H } });
    for (let i = 0; i < 7; i++) expect(await sellar(), `lista ${i + 2}`).toMatchObject({ estado: 200 });
    expect((await estado(true)).evento).toMatchObject({ tope: { quedan: 0, max: 8, faltaMs: 24 * H } });
    const enviados = m.red.enviados.length;
    expect(await sellar()).toEqual({ estado: 429, cuerpo: { motivo: "cupo-mes", liberaEn: T + 24 * H, max: 8 } });
    expect(m.red.enviados).toHaveLength(enviados);
  });

  it("apagada, con un solo sorteo sella uno", async () => {
    const { sellar } = await conEvento(1, false);
    expect((await sellar()).estado).toBe(200);
    expect(await sellar()).toMatchObject({ estado: 402 });
  });

  it("con el tope del día lleno contesta el tope con su hora, que el sitio de antes también entiende", async () => {
    const { sellar } = await conEvento(9);
    for (let i = 0; i < SELLOS_POR_DIA; i++) expect((await sellar()).estado).toBe(200);
    expect(await sellar()).toEqual({ estado: 429, cuerpo: { motivo: "cupo-mes", liberaEn: T + 24 * H, max: 12 } });
  });

  it("el estado trae el evento solo a quien lo pide: el sitio de antes no acepta un campo que no conoce", async () => {
    const { sellar, estado } = await conEvento(2);
    await sellar(10);
    const deAntes = await estado(false);
    expect(Object.keys(deAntes)).toEqual(["llaves", "sorteos", "cupoMes", "regalo", "topes"]);
    const nuevo = await estado(true);
    expect(nuevo).toMatchObject({ ...deAntes, evento: { abierto: { lleva: 1, quedan: 7, faltaMs: 12 * H } } });
    const leido = leerEvento(nuevo.evento, T);
    if (!leido) throw new Error("el sitio no lo leyó");
    expect(loDeEstaTanda(leido, 1, 40, T)).toEqual({ que: "entra", usa: 0 });
    expect(loDeEstaTanda(leido, 1, 41, T)).toEqual({ que: "gasta", usa: 1 });
  });

  it("apagada, el estado es el de siempre también para quien lo pide", async () => {
    const { sellar, estado } = await conEvento(2, false);
    await sellar();
    expect(await estado(true)).toEqual(await estado(false));
  });
});
