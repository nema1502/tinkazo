import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESPERA_DEL_MISMO_PASO_MS, PREMIOS_DE_UN_EVENTO, TANDAS_DE_UN_EVENTO, TRANSACCIONES_DE_UN_EVENTO, leerAmpliacion, leerDeclaracion, topeDelEvento } from "./eventos-v3";
import { COBRA, type Mesa, mesa } from "./eventos-v3-prueba";
import { Planes } from "./plan";
import { roundTimeOf } from "../../../src/protocol/v3/ronda";

const DIA = 86_400_000;
const PASE = "un-pase-que-solo-conoce-la-aplicacion";
const huellaDelPase = async () => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PASE))).toString("hex");

// El día es siempre el mismo: con el de hoy, lo que cuenta por mes fallaba al terminar un mes y, desde febrero de 2027, siempre.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 15, 12) }));
afterEach(() => void vi.useRealTimers());

describe("un evento entero cuenta como uno", () => {
  it("una noche de tres tandas, con un aparato y el cierre, gasta un sorteo oficial y no deja nada guardado", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const aparato = Keypair.random();
    const n = m.noche(ana, { devices: [aparato.publicKey()] });
    expect(await n.abrir(1, 1)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING", evento: { sorteos: 1, tandas: { usadas: 1, max: 20 }, premios: { usados: 2, max: 50 } } } });
    expect(m.quedan(ana)).toBe(0);
    await m.cerrarTodo();
    expect((await n.grabar(1)).estado).toBe(200);
    // Sin sorteos, sella igual: el evento ya está pagado. Y sella el aparato, que no está en el libro.
    expect((await n.sellar(2, 6, 2, aparato)).estado).toBe(200);
    await m.cerrarTodo();
    // La tanda 3 graba la 2 con la firma que lleva.
    expect((await n.sellar(3, 1, 0, ana, { prevSignature: new Uint8Array(96).fill(5) })).estado).toBe(200);
    await m.cerrarTodo();
    expect((await n.grabar(3, aparato)).estado).toBe(200);
    expect(await n.cerrar(3)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 1, tandas: { usadas: 3 }, premios: { usados: 11 }, transacciones: { usadas: 6, max: TRANSACCIONES_DE_UN_EVENTO } } } });
    await m.cerrarTodo();
    expect(m.quedan(ana)).toBe(0);
    expect(m.sellosDelMes(ana)).toBe(1);
    expect(m.guardado()).toBe(0);
    expect(m.cupos.enElAire()).toBe(0);
    expect(m.gastado()).toBe(6 * COBRA);
    expect(m.cupos.gastoDeLaVentana(m.m.ahora)).toBe(6 * COBRA);
    // El evento siguiente ya no.
    expect(await m.noche(ana).abrir()).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos", vencieron: 0 } });
  });

  it("lo que declara más o menos de lo que dice la simulación no se paga ni gasta nada del evento", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    for (const resourceFee of [50_001, 39_199]) {
      expect(await n.abrir(1, 0, undefined, {}, { resourceFee })).toMatchObject({ estado: 400, cuerpo: { motivo: "recursos", detalle: "monto" } });
    }
    expect([m.quedan(ana), m.red.enviadas, n.lleva()]).toEqual([1, 0, null]);
    expect((await n.abrir()).estado).toBe(200);
  });

  it("en la red de prueba, donde no hay sorteos oficiales, gasta uno de los del mes", async () => {
    const m = await mesa("testnet", { MAX_SELLOS_MES: "1" });
    const ana = m.admitida();
    const n = m.noche(ana);
    expect((await n.abrir()).estado).toBe(200);
    for (const t of [2, 3, 4]) expect((await n.sellar(t)).estado).toBe(200);
    expect(m.sellosDelMes(ana)).toBe(1);
    expect(await m.noche(ana).abrir()).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sellos", max: 1 } });
  });

  it("el mismo pedido otra vez da el mismo hash y no cuenta de nuevo, en el aire y ya adentro", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    const uno = await n.abrir();
    expect(await n.abrir()).toMatchObject({ estado: 200, hash: uno.hash, cuerpo: { status: "DUPLICATE", estado: "ok" } });
    expect(m.quedan(ana)).toBe(1);
    expect(n.lleva()).toMatchObject({ transacciones: { usadas: 1 } });
  });

  it("dos aperturas a la vez del mismo evento gastan uno", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    const r = await Promise.all([n.abrir(1), n.abrir(2)]);
    // Se paga una sola: la otra iba a fallar en la red, que la cobra igual.
    expect(r.map((x) => x.estado).sort()).toEqual([200, 409]);
    expect([m.quedan(ana), m.red.enviadas]).toEqual([1, 1]);
    expect(n.lleva()).toMatchObject({ transacciones: { usadas: 1 }, tandas: { usadas: 1 } });
  });

  it("de un paso hay una sola en camino: otro grabado da el mismo hash y otro sello lo dice, sin pagar ninguno de más", async () => {
    const m = await mesa();
    const aparato = Keypair.random();
    const n = m.noche(m.admitida(1), { devices: [aparato.publicKey()] });
    await n.abrir();
    await m.cerrarTodo();
    const graba = await n.grabar(1);
    m.red.vistas.delete(graba.hash);
    expect(await n.grabar(1, aparato)).toMatchObject({ estado: 200, cuerpo: { hash: graba.hash, status: "DUPLICATE", estado: "enviado", evento: { transacciones: { usadas: 2 } } } });
    const sella = await n.sellar(2, 3);
    m.red.vistas.delete(sella.hash);
    const sale = m.m.ahora;
    expect(await n.sellar(2, 5, 0, aparato)).toEqual(expect.objectContaining({ estado: 409, cuerpo: { motivo: "en-camino", hash: sella.hash, estado: "enviado", reintentarEn: sale + ESPERA_DEL_MISMO_PASO_MS } }));
    expect(m.red.enviadas).toBe(3);
    // Otro paso no espera, y pasado el rato se paga otra aunque de la primera no se sepa nada.
    expect((await n.cerrar(1)).estado).toBe(200);
    m.m.ahora += ESPERA_DEL_MISMO_PASO_MS;
    expect((await n.sellar(2, 5, 0, aparato)).estado).toBe(200);
  });

  it("si la red ya cerró la que estaba en camino, no se espera: la que falló se reintenta en el acto, y la grabada se contesta", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    const graba = await n.grabar(1);
    expect(await n.grabar(1, undefined, 4)).toMatchObject({ estado: 200, cuerpo: { hash: graba.hash, status: "DUPLICATE", estado: "ok" } });
    m.red.cierra = "FAILED";
    expect((await n.sellar(2, 3)).estado).toBe(200);
    m.red.cierra = "SUCCESS";
    expect(await n.sellar(2, 5)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it("dos grabados que se cruzan mientras se simula pagan uno", async () => {
    const m = await mesa();
    const aparato = Keypair.random();
    const n = m.noche(m.admitida(1), { devices: [aparato.publicKey()] });
    await n.abrir();
    await m.cerrarTodo();
    const [uno, dos] = await Promise.all([n.grabar(1), n.grabar(1, aparato)]);
    expect([uno.estado, dos.estado, m.red.enviadas]).toEqual([200, 200, 2]);
    expect(uno.cuerpo.hash).toBe(dos.cuerpo.hash);
  });
});

describe("más de 50 premios", () => {
  it("60 premios en tres tandas, declarados al abrir: gasta dos, una sola vez", async () => {
    const m = await mesa();
    const ana = m.admitida(3);
    const n = m.noche(ana);
    expect(await n.abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2, premios: { usados: 20, max: 300 } } } });
    expect(m.quedan(ana)).toBe(1);
    for (const t of [2, 3]) expect((await n.sellar(t, 20)).estado).toBe(200);
    expect(m.quedan(ana)).toBe(1);
    expect(n.lleva()).toMatchObject({ sorteos: 2, premios: { usados: 60 } });
  });

  it("con uno solo no abre los 60, y lo dice antes de pagar nada", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    expect(await m.noche(ana).abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    expect(m.quedan(ana)).toBe(1);
    expect(m.red.enviadas).toBe(0);
  });

  it("se suman al armar el programa, con el pase, y otra vez no gasta de nuevo", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir(20, 0, { premios: 20, pase: await huellaDelPase() });
    expect(await m.portero.sumarPremios(n.id, 60, "otro pase")).toEqual({ estado: 403, cuerpo: { motivo: "pase" } });
    expect(m.quedan(ana)).toBe(1);
    for (let i = 0; i < 2; i++) expect(await m.portero.sumarPremios(n.id, 60, PASE)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2, premios: { max: 300 } } } });
    expect(m.quedan(ana)).toBe(0);
    for (const t of [2, 3]) expect((await n.sellar(t, 20)).estado).toBe(200);
    expect(m.sellosDelMes(ana)).toBe(2);
  });

  it("sin pase, sin evento, sin sorteos o con la noche terminada no se suma nada", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    await n.abrir(20);
    expect(await m.portero.sumarPremios(n.id, 60, PASE)).toEqual({ estado: 403, cuerpo: { motivo: "pase" } });
    expect(await m.portero.sumarPremios("ab".repeat(32), 60, PASE)).toEqual({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
    const nora = m.admitida(1);
    const otra = m.noche(nora);
    await otra.abrir(20, 0, { premios: 20, pase: await huellaDelPase() });
    expect(await m.portero.sumarPremios(otra.id, 60, PASE)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    m.m.ahora += 13 * 3_600_000;
    expect(await m.portero.sumarPremios(otra.id, 60, PASE)).toEqual({ estado: 409, cuerpo: { motivo: "fuera-de-plazo" } });
    expect(otra.lleva()).toMatchObject({ sorteos: 1 });
  });

  it("con un número inventado o con otro pase no se pregunta el plan de nadie, y los planes de todos siguen", async () => {
    const preguntas: string[] = [];
    const caida = (async (url: unknown) => (preguntas.push(new URL(String(url)).pathname), new Response("", { status: 404 }))) as unknown as typeof fetch;
    const avisos: string[] = [];
    const m = await mesa("mainnet", {}, new Planes("https://cuenta.example", caida, undefined, (e) => void avisos.push(e)));
    // Un número inventado, antes de que exista ningún evento.
    expect(await m.portero.sumarPremios("ab".repeat(32), 60, PASE)).toEqual({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
    expect([preguntas, avisos]).toEqual([[], []]);
  });

  it("y con el pase de verdad se pregunta por quien lo abrió", async () => {
    const preguntas: string[] = [];
    const sinPlan = (async (url: unknown) => (preguntas.push(new URL(String(url)).pathname), new Response('{"activo":false}'))) as unknown as typeof fetch;
    const hora = { ahora: Date.now() };
    const m = await mesa("mainnet", {}, new Planes("https://cuenta.example", sinPlan, () => hora.ahora));
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir(20, 0, { premios: 20, pase: await huellaDelPase() });
    // Pasa la hora que se recuerda cada respuesta.
    hora.ahora += DIA;
    preguntas.length = 0;
    expect(await m.portero.sumarPremios(n.id, 60, "otro pase")).toEqual({ estado: 403, cuerpo: { motivo: "pase" } });
    expect(preguntas).toEqual([]);
    expect((await m.portero.sumarPremios(n.id, 60, PASE)).estado).toBe(200);
    expect(preguntas).toEqual([`/v1/cuenta/${ana.publicKey()}/plan`]);
  });

  it("si nadie lo dijo, los toma el sello que pasa de 50, y sin sorteos no pasa", async () => {
    const m = await mesa();
    const [ana, nora] = [m.admitida(2), m.admitida(1)];
    for (const [k, estado, sorteos] of [[ana, 200, 2], [nora, 402, 1]] as const) {
      const n = m.noche(k);
      await n.abrir(30);
      expect((await n.sellar(2, 20)).estado).toBe(200);
      expect(n.lleva()).toMatchObject({ sorteos: 1 });
      expect((await n.sellar(3, 1)).estado).toBe(estado);
      expect(n.lleva()).toMatchObject({ sorteos });
      expect(m.quedan(k)).toBe(0);
    }
  });
});

describe("el segundo sorteo", () => {
  /** Un sello que se mandó y nunca apareció en la red: vuelve con la alarma. */
  const sePierde = async (m: Mesa, hash: string) => {
    m.red.vistas.delete(hash);
    m.m.ahora += 20 * 60_000;
    await m.cerrarTodo();
  };

  it("vuelve si el sello que lo tomó no entró, en el acto o con la alarma, y el evento sigue con uno", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir(30);
    await m.cerrarTodo();
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect((await n.sellar(2, 21)).estado).toBe(502);
    expect([m.quedan(ana), m.sellosDelMes(ana), n.lleva()?.sorteos]).toEqual([1, 1, 1]);
    m.red.envio = { status: "PENDING" };
    const perdido = await n.sellar(2, 21);
    expect([m.quedan(ana), m.sellosDelMes(ana), n.lleva()?.sorteos]).toEqual([0, 2, 2]);
    await sePierde(m, perdido.hash);
    expect([m.quedan(ana), m.sellosDelMes(ana), n.lleva()?.sorteos]).toEqual([1, 1, 1]);
    expect(m.numero("SELECT SUM(cuantos) AS n FROM consumos")).toBe(1);
    // Y el que entra lo vuelve a tomar.
    expect((await n.sellar(2, 21)).estado).toBe(200);
    expect([m.quedan(ana), n.lleva()?.sorteos]).toEqual([0, 2]);
  });

  it("no vuelve si se declaró al abrir, si se sumó con el pase, o si otro que lo pedía entró y falló", async () => {
    for (const como of ["declarado", "sumado", "fallado"] as const) {
      const m = await mesa();
      const ana = m.admitida(2);
      const n = m.noche(ana);
      await n.abrir(30, 0, { premios: como === "declarado" ? 60 : 30, pase: await huellaDelPase() });
      if (como === "sumado") await m.portero.sumarPremios(n.id, 60, PASE);
      if (como === "fallado") {
        m.red.cierra = "FAILED";
        await n.sellar(2, 21);
        m.red.cierra = "SUCCESS";
      }
      await m.cerrarTodo();
      await sePierde(m, (await n.sellar(2, 21)).hash);
      expect([m.quedan(ana), n.lleva()?.sorteos], como).toEqual([0, 2]);
    }
  });

  it("sumar premios lo deja fijo aunque ya lo hubiera tomado un sello que después se pierde, y con pocos premios no", async () => {
    for (const [premios, quedan, sorteos] of [[60, 0, 2], [40, 1, 1]] as const) {
      const m = await mesa();
      const ana = m.admitida(2);
      const n = m.noche(ana);
      await n.abrir(30, 0, { premios: 30, pase: await huellaDelPase() });
      await m.cerrarTodo();
      const perdido = await n.sellar(2, 21);
      expect(await m.portero.sumarPremios(n.id, premios, PASE)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2 } } });
      expect([m.quedan(ana), m.sellosDelMes(ana)]).toEqual([0, 2]);
      await sePierde(m, perdido.hash);
      expect([m.quedan(ana), n.lleva()?.sorteos], String(premios)).toEqual([quedan, sorteos]);
    }
  });

  it("un sello no lo toma por lo que se declare al lado: cuentan sus premios, y sumar va con el pase", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const aparato = Keypair.random();
    const n = m.noche(ana, { devices: [aparato.publicKey()] });
    await n.abrir(1);
    const args = { ...n.tanda(1), by: aparato.publicKey(), batch: 2, validUntil: BigInt(Math.floor(m.m.ahora / 1000) + 240), prevSignature: null };
    expect(await m.llamar(aparato, { metodo: "seal", id: n.id, args }, { premios: PREMIOS_DE_UN_EVENTO, pase: null })).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 1, premios: { usados: 2, max: 50 } } } });
    expect([m.quedan(ana), m.sellosDelMes(ana)]).toEqual([1, 1]);
  });

  it("no vuelve si lo que ya se gastó en el evento no entra en uno: el tope de XLM es el de los sorteos que gastó", async () => {
    const m = await mesa("mainnet", { TOPE_TX_STROOPS: "200000" });
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir(30);
    await n.grabar(1);
    await m.cerrarTodo();
    const perdido = await n.sellar(2, 21);
    // Dos cierres que fallan caros: con la apertura y el grabado, 500.000. En uno entran 400.000.
    m.red.simulacion = { ok: true, minResourceFee: 80_000 };
    m.red.cobra = 190_000;
    for (let i = 0; i < 2; i++) {
      m.red.cierra = "FAILED";
      await n.cerrar(1 + i);
      m.red.cierra = "SUCCESS";
      m.m.ahora += ESPERA_DEL_MISMO_PASO_MS;
    }
    expect(m.numero("SELECT COUNT(*) AS n FROM uso WHERE metodo = 'v3-close'")).toBe(2);
    await sePierde(m, perdido.hash);
    expect([m.quedan(ana), n.lleva()?.sorteos]).toEqual([0, 2]);
  });

  it("vuelve primero el que vence más tarde, y al del mes que terminó se le da uno nuevo, una vez por cada sello", async () => {
    const m = await mesa();
    const ana = m.admitida(1, 60);
    const cuenta = ana.publicKey();
    m.cupos.otorgar({ usuario: `u-${cuenta}`, cuenta, origen: "gratis", ref: `mes:2026-12:u-${cuenta}`, sorteos: 1, dias: 1 }, m.m.ahora);
    const n = m.noche(ana);
    const abrio = await n.abrir(30);
    const sello = await n.sellar(2, 21);
    const usados = () => m.sql.exec("SELECT origen, usados FROM derechos ORDER BY id").toArray();
    expect(usados()).toEqual([{ origen: "cupon", usados: 1 }, { origen: "gratis", usados: 1 }]);
    m.cupos.devolver(sello.hash, m.m.ahora);
    expect(usados()).toEqual([{ origen: "cupon", usados: 0 }, { origen: "gratis", usados: 1 }]);
    m.m.ahora += 25 * 3_600_000;
    m.cupos.devolver(abrio.hash, m.m.ahora);
    expect(m.quedan(ana)).toBe(2);
    expect(m.numero("SELECT COUNT(*) AS n FROM consumos")).toBe(0);
  });

  it("cuenta en el mes en que se abrió, y se frena con el cupo de ese mes aunque ya sea otro", async () => {
    const m = await mesa("testnet", { MAX_SELLOS_MES: "1" });
    m.m.ahora = Date.UTC(2027, 0, 31, 23, 30);
    const n = m.noche(m.admitida());
    expect((await n.abrir(30, 0, { premios: 30, pase: await huellaDelPase() })).estado).toBe(200);
    m.m.ahora = Date.UTC(2027, 1, 1, 0, 30);
    expect(await m.portero.sumarPremios(n.id, 60, PASE)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sellos", max: 1 } });
    expect(await n.sellar(2, 21)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta" } });
    expect(m.sql.exec("SELECT mes, sellos FROM cuentas").toArray()).toEqual([{ mes: "2027-01", sellos: 1 }]);
  });
});

describe("solo los eventos que abrió el servicio, y solo quien está anotado", () => {
  it("un evento que nadie abrió por acá no recibe tandas, grabados ni cierres, y no se simula ni se manda nada", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(5));
    for (const r of [await n.sellar(2), await n.grabar(1), await n.cerrar(1)]) expect(r).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
    expect([m.red.simuladas, m.red.enviadas]).toEqual([0, 0]);
    expect(m.gastado()).toBe(0);
  });

  it("otra cuenta no sella, no graba y no cierra, aunque tenga sorteos", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    const nora = m.admitida(5);
    for (const r of [await n.sellar(2, 1, 0, nora), await n.grabar(1, nora), await n.cerrar(1, nora)]) expect(r).toMatchObject({ estado: 403, cuerpo: { motivo: "cuenta-sin-anotar" } });
    expect(m.red.enviadas).toBe(1);
  });

  it("una tanda que se selló por afuera no se graba", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    expect(await n.grabar(2)).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
  });

  it("abre solo una cuenta que entró por la app", async () => {
    for (const red of ["testnet", "mainnet"] as const) {
      const m = await mesa(red);
      expect(await m.noche(Keypair.random()).abrir()).toMatchObject({ estado: 403, cuerpo: { motivo: "cuenta-ajena" } });
    }
  });

  it("un evento abierto no se abre de nuevo, y uno con la apertura fallada no recibe tandas", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    await n.abrir();
    await m.cerrarTodo();
    expect(await n.abrir(3)).toMatchObject({ estado: 409, cuerpo: { motivo: "evento-abierto" } });
    m.red.cierra = "FAILED";
    const otra = m.noche(ana);
    await otra.abrir();
    expect((await otra.sellar(2)).estado).toBe(200);
    await m.cerrarTodo();
    expect(await otra.sellar(3)).toMatchObject({ estado: 403, cuerpo: { motivo: "evento-ajeno" } });
  });

  it("una ronda escrita para después de que termine el evento no se paga: alargaría su renta", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    const en = (horas: number) => (BigInt(Math.floor(m.m.ahora / 1000) + horas * 3_600) - roundTimeOf(1n)) / 3n;
    expect(await n.sellar(2, 1, 0, undefined, { when: { at: en(24 * 40) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "fuera-de-plazo" } });
    expect((await n.sellar(2, 1, 0, undefined, { when: { at: en(2) } })).estado).toBe(200);
  });
});

describe("los topes de un evento", () => {
  it("cien sellos que entran y fallan se frenan en el tope de transacciones", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    m.red.cierra = "FAILED";
    let pagadas = 1;
    let ultima: unknown;
    for (let i = 0; i < 100; i++) {
      const r = await n.sellar(2, 1 + (i % 40));
      if (r.estado === 200) pagadas++;
      else ultima = r.cuerpo;
      await m.cerrarTodo();
    }
    expect(ultima).toEqual({ motivo: "tope-evento", que: "transacciones", max: TRANSACCIONES_DE_UN_EVENTO });
    // El último lugar queda para grabar lo sellado.
    expect(pagadas).toBe(TRANSACCIONES_DE_UN_EVENTO - 1);
    m.red.cierra = "SUCCESS";
    // Un cierre no se lo lleva.
    expect(await n.cerrar(1)).toMatchObject({ estado: 429, cuerpo: { que: "transacciones" } });
    expect((await n.grabar(1)).estado).toBe(200);
    expect(await n.cerrar(1)).toMatchObject({ estado: 429, cuerpo: { que: "transacciones" } });
    expect(m.guardado()).toBe(0);
  });

  it("el último lugar es de la tanda que falta grabar: ni un cierre ni otro grabado lo usan, y ella sí, también si su primero falló", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await n.grabar(1);
    await n.sellar(2);
    await m.cerrarTodo();
    m.red.cierra = "FAILED";
    for (let i = 0; n.lleva()!.transacciones.usadas < TRANSACCIONES_DE_UN_EVENTO - 2; i++) {
      expect((await n.sellar(3, 1 + (i % 40))).estado).toBe(200);
      await m.cerrarTodo();
    }
    expect((await n.grabar(2)).estado).toBe(200);
    await m.cerrarTodo();
    m.red.cierra = "SUCCESS";
    for (const r of [await n.cerrar(2), await n.grabar(1, undefined, 4)]) expect(r).toEqual(expect.objectContaining({ estado: 429, cuerpo: { motivo: "tope-evento", que: "transacciones", max: TRANSACCIONES_DE_UN_EVENTO } }));
    expect((await n.grabar(2, undefined, 5)).estado).toBe(200);
    expect(n.lleva()).toMatchObject({ transacciones: { usadas: TRANSACCIONES_DE_UN_EVENTO } });
  });

  it("los que fallan caros se frenan antes, en el tope de XLM, y nunca se pasa de lo que costaban sueltos", async () => {
    const m = await mesa();
    const topeTx = 10_000_000;
    m.red.simulacion = { ok: true, minResourceFee: 600_000 };
    m.red.cobra = 900_000;
    m.red.cierra = "FAILED";
    const ana = m.admitida(1);
    const n = m.noche(ana);
    let ultima: unknown;
    for (let i = 0; i < 40; i++) {
      const r = await n.abrir(1 + i);
      if (r.estado !== 200) ultima = r.cuerpo;
      await m.cerrarTodo();
    }
    const max = topeDelEvento(1, topeTx);
    expect(max).toBe(20_000_000);
    expect(ultima).toEqual({ motivo: "tope-evento", que: "xlm", max });
    expect(m.gastado()).toBeLessThanOrEqual(max);
    expect(m.gastado()).toBeGreaterThan(max - 3_000_000);
    expect(m.quedan(ana)).toBe(0);
  });

  it("20 tandas y ninguna más, y siempre queda lugar para grabarlas y cerrar", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    for (let t = 2; t <= TANDAS_DE_UN_EVENTO; t++) {
      expect((await n.grabar(t - 1)).estado).toBe(200);
      expect((await n.sellar(t)).estado).toBe(200);
    }
    expect(await n.sellar(TANDAS_DE_UN_EVENTO + 1)).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-evento", que: "tandas", max: 20 } });
    expect((await n.grabar(TANDAS_DE_UN_EVENTO)).estado).toBe(200);
    expect((await n.cerrar(TANDAS_DE_UN_EVENTO)).estado).toBe(200);
  });

  it("300 premios y ninguno más, contando los suplentes", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(9));
    await n.abrir(200, 50);
    expect(await n.sellar(2, 50, 1)).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-evento", que: "premios", max: PREMIOS_DE_UN_EVENTO } });
    expect((await n.sellar(2, 49, 1)).estado).toBe(200);
    expect(n.lleva()).toMatchObject({ sorteos: 2 });
  });

  it("lo sellado siempre se puede grabar, aunque los fallos se hayan comido el resto", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    m.red.simulacion = { ok: true, minResourceFee: 600_000 };
    m.red.cobra = 1_000_000;
    m.red.cierra = "FAILED";
    for (let i = 0; i < 45; i++) {
      await n.sellar(2, 1 + i);
      await m.cerrarTodo();
    }
    expect(await n.sellar(2, 49)).toMatchObject({ cuerpo: { que: "xlm" } });
    m.red.simulacion = { ok: true, minResourceFee: 20_000 };
    expect((await n.grabar(1)).estado).toBe(200);
  });

  it("y cuenta en el tope del día, con lo guardado para grabar", async () => {
    const m = await mesa("mainnet", { TOPE_GENERAL_STROOPS: "300000" });
    const n = m.noche(m.admitida(1));
    // Abrir: 130.000 de estimado y 82.000 para grabar.
    expect((await n.abrir()).estado).toBe(200);
    expect(await n.sellar(2)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect((await n.grabar(1)).estado).toBe(200);
  });

  it("lo guardado para grabar dura lo que el evento: cuenta en el día mientras se sella, y después sigue valiendo para esa tanda", async () => {
    const m = await mesa("mainnet", { TOPE_GENERAL_STROOPS: "400000" });
    const n = m.noche(m.admitida(1));
    await n.abrir();
    await m.cerrarTodo();
    const HORA = 3_600_000;
    m.m.ahora += 7 * HORA;
    expect(m.cupos.reservadoParaSorteos(m.m.ahora)).toBe(82_000);
    // El día está cargado: un sorteo de la v2 se llevó casi todo.
    const lleno = (hash: string) => m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, 'G', 'seal', '2026-12', ?, 'ok', 390000, 390000, 0)", hash, m.m.ahora);
    lleno("a");
    expect(await m.noche(m.admitida(1)).abrir()).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect((await n.grabar(1)).estado).toBe(200);
    await m.cerrarTodo();
    // La tanda 2, dos días después: ya no le quita lugar a nadie, y se graba igual.
    m.m.ahora += 3 * HORA;
    m.sql.exec("DELETE FROM uso WHERE hash = 'a'");
    expect((await n.sellar(2)).estado).toBe(200);
    await m.cerrarTodo();
    m.m.ahora += 48 * HORA;
    expect(m.cupos.reservadoParaSorteos(m.m.ahora)).toBe(0);
    lleno("b");
    expect((await n.grabar(2)).estado).toBe(200);
  });
});

describe("lo que no entró", () => {
  it("una apertura que la red no tomó devuelve su sorteo en el acto, y el evento se abre de nuevo", async () => {
    const m = await mesa();
    const ana = m.admitida(2);
    const n = m.noche(ana);
    m.red.envio = { status: "ERROR", codigo: "txBadSeq" };
    expect(await n.abrir(20, 0, { premios: 60, pase: null })).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada" } });
    expect([m.quedan(ana), m.sellosDelMes(ana), m.guardado()]).toEqual([2, 0, 0]);
    expect(n.lleva()).toBeNull();
    m.red.envio = { status: "PENDING" };
    expect((await n.abrir(20, 0, { premios: 60, pase: null })).estado).toBe(200);
    expect([m.quedan(ana), m.sellosDelMes(ana)]).toEqual([0, 2]);
  });

  it("una que nunca apareció en la red vuelve con la alarma, y una que entró y falló no: se reintenta sin gastar otro", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    const perdida = await n.abrir();
    m.red.vistas.delete(perdida.hash);
    m.m.ahora += 20 * 60_000;
    await m.cerrarTodo();
    expect([m.quedan(ana), m.guardado(), m.numero("SELECT COUNT(*) AS n FROM consumos")]).toEqual([1, 0, 0]);

    m.red.cierra = "FAILED";
    expect((await n.abrir()).estado).toBe(200);
    await m.cerrarTodo();
    expect([m.quedan(ana), m.guardado()]).toEqual([0, 0]);
    m.red.cierra = "SUCCESS";
    expect((await n.abrir(2)).estado).toBe(200);
    await m.cerrarTodo();
    expect((await n.sellar(2)).estado).toBe(200);
    expect(m.quedan(ana)).toBe(0);
    expect(m.sellosDelMes(ana)).toBe(1);
  });

  it("al abrir de nuevo una que falló vale el pase del último intento, y sin pase nuevo, el de antes", async () => {
    for (const pase of [await huellaDelPase(), null]) {
      const m = await mesa();
      const n = m.noche(m.admitida(2));
      m.red.cierra = "FAILED";
      await n.abrir(20, 0, { premios: 20, pase: pase ? "ab".repeat(32) : await huellaDelPase() });
      await m.cerrarTodo();
      m.red.cierra = "SUCCESS";
      expect((await n.abrir(20, 0, { premios: 20, pase })).estado).toBe(200);
      await m.cerrarTodo();
      expect(await m.portero.sumarPremios(n.id, 60, PASE)).toMatchObject({ estado: 200, cuerpo: { evento: { sorteos: 2 } } });
    }
  });

  it("un grabado que no entró devuelve su lugar, y se graba después", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await n.grabar(1)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(m.guardado()).toBe(1);
    m.red.envio = { status: "PENDING" };
    expect((await n.grabar(1)).estado).toBe(200);
    expect(m.guardado()).toBe(0);
  });

  it("un sorteo del regalo de un mes que ya terminó vuelve en uno que se puede usar", async () => {
    const m = await mesa();
    const ana = m.admitida(0);
    const cuenta = ana.publicKey();
    m.cupos.otorgar({ usuario: `u-${cuenta}`, cuenta, origen: "gratis", ref: `mes:2026-12:u-${cuenta}`, sorteos: 1, dias: 1 }, m.m.ahora);
    const perdida = await m.noche(ana).abrir();
    expect(m.quedan(ana)).toBe(0);
    m.red.vistas.delete(perdida.hash);
    m.m.ahora += 25 * 3_600_000;
    await m.cerrarTodo();
    expect(m.quedan(ana)).toBe(1);
  });
});

describe("lo que se guarda", () => {
  it("si la primera reserva se deshace, las tablas también, y el servicio sigue: la v2, la alarma y el próximo evento", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const exec = m.sql.exec;
    // Falla lo último que escribe una reserva, con las tablas ya creadas adentro de la misma transacción.
    m.sql.exec = (q, ...x) => {
      if (/^INSERT OR REPLACE INTO reserva/.test(q)) throw new Error("SQLITE_FULL");
      return exec(q, ...x);
    };
    await expect(m.noche(ana).abrir()).rejects.toThrow("SQLITE_FULL");
    m.sql.exec = exec;
    expect(m.numero("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'eventos_v3%'")).toBe(0);
    expect(() => m.cupos.purgar(m.m.ahora)).not.toThrow();
    expect(m.cupos.exportar(true)).not.toHaveProperty("eventos_v3");
    expect((await m.portero.estado()).cuerpo.eventosV3).toMatchObject({ eventos24h: 0 });
    expect(m.quedan(ana)).toBe(1);
    expect((await m.noche(ana).abrir()).estado).toBe(200);
  });

  it("una limpieza de los eventos que falla no frena nada", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    await n.abrir();
    const exec = m.sql.exec;
    m.sql.exec = (q, ...x) => {
      if (/^DELETE FROM eventos_v3/.test(q)) throw new Error("SQLITE_FULL");
      return exec(q, ...x);
    };
    expect(() => m.cupos.purgar(m.m.ahora)).not.toThrow();
    expect((await n.grabar(1)).estado).toBe(200);
  });

  it("nada de los eventos existe hasta que se abre uno, y a los 35 días no queda nada", async () => {
    const m = await mesa();
    const tablas = () => m.numero("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name LIKE 'eventos_v3%'");
    expect(tablas()).toBe(0);
    expect(m.cupos.exportar(true)).not.toHaveProperty("eventos_v3");
    const n = m.noche(m.admitida(1));
    await n.abrir();
    expect(tablas()).toBe(2);
    expect(m.cupos.exportar(true)).toMatchObject({ eventos_v3: [{ evento: n.id, sorteos: 1 }], eventos_v3_tandas: [{ que: "open", tanda: 1 }], consumos: [{ hash: n.id, cuantos: 1 }] });
    await m.cerrarTodo();
    m.cupos.purgar(m.m.ahora + 36 * 86_400_000);
    expect(m.cupos.exportar(true)).not.toHaveProperty("eventos_v3");
    expect(m.numero("SELECT COUNT(*) AS n FROM eventos_v3_tandas")).toBe(0);
  });

  it("uno que se abrió de nuevo semanas después no se borra mientras se usa, y después sí", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    m.red.cierra = "FAILED";
    await n.abrir();
    await m.cerrarTodo();
    m.red.cierra = "SUCCESS";
    m.m.ahora += 34 * 86_400_000;
    expect((await n.abrir()).estado).toBe(200);
    await m.cerrarTodo();
    m.m.ahora += 26 * 3_600_000;
    m.cupos.purgar(m.m.ahora);
    expect((await n.grabar(1)).estado).toBe(200);
    await m.cerrarTodo();
    m.cupos.purgar(m.m.ahora + 36 * 86_400_000);
    expect([m.numero("SELECT COUNT(*) AS n FROM eventos_v3"), m.numero("SELECT COUNT(*) AS n FROM eventos_v3_tandas")]).toEqual([0, 0]);
  });

  it("con el evento guardado siguen todas sus transacciones: a los 36 días no se abre otra noche con el mismo sorteo ni se cuenta de cero", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    await n.abrir(20);
    await m.cerrarTodo();
    m.m.ahora += 7 * DIA;
    expect((await n.grabar(1)).estado).toBe(200);
    await m.cerrarTodo();
    m.m.ahora += 29 * DIA;
    m.cupos.purgar(m.m.ahora);
    expect(m.numero("SELECT COUNT(*) AS n FROM eventos_v3")).toBe(1);
    expect(m.numero("SELECT COUNT(*) AS n FROM uso")).toBe(2);
    expect(n.lleva()).toMatchObject({ premios: { usados: 20 }, transacciones: { usadas: 2 }, xlm: { usado: 2 * COBRA } });
    const enviadas = m.red.enviadas;
    expect(await n.abrir(20)).toMatchObject({ estado: 409, cuerpo: { motivo: "evento-abierto" } });
    expect(m.red.enviadas).toBe(enviadas);
    // Cuando ya no queda nada de esa noche, la clave sirve para otra, y gasta su sorteo.
    m.m.ahora += 7 * DIA;
    m.cupos.purgar(m.m.ahora);
    expect([m.numero("SELECT COUNT(*) AS n FROM eventos_v3"), m.numero("SELECT COUNT(*) AS n FROM uso")]).toEqual([0, 0]);
    expect(await n.abrir(20)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
  });

  it("un evento que ya se abrió no se abre de nuevo aunque falte la fila de su apertura", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(1));
    const abrio = await n.abrir();
    await m.cerrarTodo();
    m.sql.exec("DELETE FROM uso WHERE hash = ?", abrio.hash);
    expect(await n.abrir(2)).toMatchObject({ estado: 409, cuerpo: { motivo: "evento-abierto" } });
  });

  it("si la limpieza de los eventos falla por la mitad, no borra ninguna de las dos partes", async () => {
    const m = await mesa();
    await m.noche(m.admitida(1)).abrir();
    await m.cerrarTodo();
    const exec = m.sql.exec;
    m.sql.exec = (q, ...x) => {
      if (/^DELETE FROM eventos_v3 /.test(q)) throw new Error("SQLITE_FULL");
      return exec(q, ...x);
    };
    m.cupos.purgar(m.m.ahora + 36 * DIA);
    m.sql.exec = exec;
    expect(["eventos_v3", "eventos_v3_tandas", "uso"].map((t) => m.numero(`SELECT COUNT(*) AS n FROM ${t}`))).toEqual([1, 1, 1]);
  });

  it("lo de la v2 se limpia a los 35 días igual que siempre, también con un evento guardado", async () => {
    const m = await mesa();
    const vieja = "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES ('viejo', 'G', 'seal', '2026-01', ?, 'ok', 1, 1, 1)";
    m.sql.exec(vieja, m.m.ahora - 36 * DIA);
    await m.noche(m.admitida(1)).abrir();
    expect(m.numero("SELECT COUNT(*) AS n FROM uso WHERE hash = 'viejo'")).toBe(0);
    expect(m.numero("SELECT COUNT(*) AS n FROM uso")).toBe(1);
  });

  it("apagarlos con un evento en curso no paga nada más, y la alarma cierra lo que quedó en el aire", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    const abrio = await n.abrir();
    const { portero } = await mesa("mainnet", { CONTRATO_V3: "0" });
    expect((await portero.estado()).cuerpo).not.toHaveProperty("eventosV3");
    m.red.vistas.delete(abrio.hash);
    m.m.ahora += 20 * 60_000;
    // Otra instancia, con las mismas tablas: como al desplegar de nuevo.
    const { Cupos } = await import("./cupos");
    const cupos = new Cupos(m.sql);
    cupos.devolver(abrio.hash, m.m.ahora);
    expect(m.quedan(ana)).toBe(1);
  });

  it("el estado dice cuántos, sin ninguna cuenta", async () => {
    const m = await mesa();
    expect((await m.portero.estado()).cuerpo.eventosV3).toEqual({ prendido: true, eventos24h: 0, transacciones24h: 0, fallidas24h: 0 });
    m.red.cierra = "FAILED";
    await m.noche(m.admitida(1)).abrir();
    await m.cerrarTodo();
    expect((await m.portero.estado()).cuerpo.eventosV3).toEqual({ prendido: true, eventos24h: 1, transacciones24h: 1, fallidas24h: 1 });
  });
});

describe("el cupo", () => {
  it("dice el contrato, los topes y lo que lleva el evento solo a quien pregunta", async () => {
    const m = await mesa();
    const ana = m.admitida(1);
    const n = m.noche(ana);
    await n.abrir(3);
    const cupo = async (...x: [string?, { evento: string | null }?]) => (await m.portero.cupoDe(ana.publicKey(), ...x)).cuerpo;
    expect(await cupo()).not.toHaveProperty("v3");
    expect((await cupo(undefined, { evento: null })).v3).toMatchObject({ horas: 12, dias: 7, tandas: 20, premios: { porSorteo: 50, max: 300 }, evento: null });
    expect((await cupo(undefined, { evento: n.id })).v3).toMatchObject({ evento: { sorteos: 1, premios: { usados: 3, max: 50 }, termina: expect.any(Number) } });
    expect((await cupo(undefined, { evento: "ab".repeat(32) })).v3).toMatchObject({ evento: null });
  });
});

describe("lo que lleva gastado un evento", () => {
  it("se dice con lo que falta para grabar, así el tope se ve antes de sellar", async () => {
    const m = await mesa();
    const n = m.noche(m.admitida(2));
    // En el aire: 130.000 de estimado y dos veces 82.000 para grabar la tanda.
    expect((await n.abrir(30)).cuerpo).toMatchObject({ evento: { xlm: { usado: 294_000, max: topeDelEvento(1, 10_000_000) } } });
    await n.grabar(1);
    await m.cerrarTodo();
    expect(n.lleva()?.xlm).toEqual({ usado: 2 * COBRA, max: 20_000_000 });
    await n.sellar(2, 21);
    expect(n.lleva()?.xlm.max).toBe(40_000_000);
  });
});

describe("lo que se declara", () => {
  const pase = "ab".repeat(32);
  it("se lee con su forma exacta", () => {
    expect(leerDeclaracion({ premios: 60, pase })).toEqual({ premios: 60, pase });
    expect(leerDeclaracion({ premios: 1 })).toEqual({ premios: 1, pase: null });
    for (const mal of [null, 3, "60", {}, { premios: 0 }, { premios: 301 }, { premios: 1.5 }, { premios: "60" }, { premios: 60, pase: "corto" }, { premios: 60, pase: 7 }]) expect(leerDeclaracion(mal)).toBeNull();
  });
  it("y sumar premios también", () => {
    expect(leerAmpliacion(JSON.stringify({ evento: pase, premios: 60, pase }))).toEqual({ evento: pase, premios: 60, pase });
    for (const mal of [null, "", "{", "null", "[]", JSON.stringify({ evento: pase, premios: 60 }), JSON.stringify({ evento: "x", premios: 60, pase }), JSON.stringify({ evento: pase, premios: 301, pase }), JSON.stringify({ evento: pase, premios: 60, pase: "corto" })]) {
      expect(leerAmpliacion(mal)).toBeNull();
    }
  });
});
