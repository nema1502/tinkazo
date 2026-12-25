/**
 * Lo comprado y el cupón con la llave de quien organiza (#552): el cupón, la orden y el pago a nombre de la persona de la sesión,
 * con sus sorteos del portero (cuenta NULL, pagador `portero`) y sin ninguna alta del proveedor. Las rutas se llaman en el objeto
 * (`atenderLlaveEnElObjeto`) con la puerta de las altas y los pagos de siempre sobre el mismo SQLite, sin red.
 */
import { readFileSync } from "node:fs";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { SECRETO_CUPON, codigo } from "../altas-prueba";
import { AJUSTE_VENTA_PAUSADA, ORDEN_VIVE_MS, usdcTexto } from "../cobros";
import { COBROS, IDS, montarPagos } from "../cobros-prueba";
import { AJUSTE_PAUSA, DIA_MS } from "../config";
import { TurnoDeFichas } from "../fichas-proveedor";
import { PRECIOS_DE_HOY, UNIDAD_DE_HOY, comoHorizon } from "../precio-de-hoy-prueba";
import { FALLIDOS_POR_IP_HORA, FALLIDOS_POR_USUARIO_HORA, PuertaAltas } from "../rutas-altas";
import { canjearParaLaPersona } from "./comprado";
import { anotarCuentaDeCorreo, crearTablasDeCuentasDeCorreo } from "./cuentas-de-correo";
import { FrenoDeSellar } from "./freno-por-hora";
import { type ContextoLlave, type PedidoLlave, atenderLlaveEnElObjeto } from "./index-llave";
import { ES_PERSONA_DE_LA_LLAVE, REF_DEL_REGALO_DE_LA_LLAVE } from "./mismo-correo";
import { ES_PERSONA, Personas, REF_REGALO_LLAVE, huellaDeCorreo, personaDe } from "./personas";
import { emitirSesion } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";
import { AJUSTES_LLAVE, limitesDeTitular } from "./topes-llave";

const CLAVES = { sesion: "s".repeat(32), persona: "p".repeat(32), correo: "c".repeat(40) };
const IP = "10.1.1.1";
const XLM = 10_000_000;

/** El portero de la red principal con la llave prendida, las altas y la venta, todo en la misma base. */
function montar(env: Record<string, string> = {}, o: { sinComprado?: boolean; porUnidad?: boolean } = {}) {
  const m = montarPagos(env, o.porUnidad ? { porUnidad: true } : {});
  const tablas = crearTablasDeLlave(m.sql);
  const cfg = { ...m.cfg, llave: { ...m.cfg.llave, activa: true } };
  const anotado: Array<[string, Record<string, string | number> | undefined]> = [];
  const contexto: ContextoLlave = {
    sql: m.sql,
    tablas,
    cfg,
    reloj: m.hora,
    cupos: m.cupos,
    claves: CLAVES,
    registrar: (e, d) => void anotado.push([e, d]),
    ...(o.sinComprado ? {} : { comprado: m.puerta.paraLaLlave() }),
  };
  const personas = new Personas(m.sql, m.cupos);
  const llamar = async (ruta: RutaLlave, sesion: string, pedido: unknown, ip = IP) => {
    const r = await atenderLlaveEnElObjeto({ ruta, pedido, sesion, anfitrion: "pm.tinkazo.app", ip } as PedidoLlave, contexto);
    expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  /** Una persona que entró con la llave, con una sesión recién emitida. */
  const entra = async (sub: string) => {
    const persona = await personaDe(`google:${sub}`, CLAVES.persona);
    personas.entrar({ persona, huella: null }, m.hora());
    const sesion = (await emitirSesion(persona, m.hora(), CLAVES.sesion)).sesion;
    return { persona, sesion };
  };
  const cupon = (p: { sesion: string }, c: string, ip = IP) => llamar("cupon", p.sesion, { cupon: c }, ip);
  const orden = (p: { sesion: string }, producto: string, cantidad?: number) => llamar("orden", p.sesion, cantidad === undefined ? { producto } : { producto, cantidad });
  const pago = (p: { sesion: string }, id: string) => llamar("pago", p.sesion, { orden: id });
  const derechosDe = (usuario: string) =>
    m.sql
      .exec("SELECT ref, origen, sorteos, cuenta, pagador, vence FROM derechos WHERE usuario = ? ORDER BY id", usuario)
      .toArray()
      .map((f) => ({ ref: String(f.ref), origen: String(f.origen), sorteos: Number(f.sorteos), cuenta: f.cuenta, pagador: f.pagador, vence: Number(f.vence) }));
  const altasDe = (usuario: string) => m.sql.exec("SELECT * FROM altas WHERE usuario = ?", usuario).toArray();
  return { m, cfg, contexto, anotado, personas, llamar, entra, cupon, orden, pago, derechosDe, altasDe };
}

describe("el cupón con la llave", () => {
  it("sus sorteos son de la persona: sin cuenta, del portero, sin alta del proveedor y a la vista en su estado", async () => {
    const e = montar();
    await e.m.lote([codigo(1)]);
    const ana = await e.entra("ana");
    const r = await e.cupon(ana, codigo(1));
    const vence = e.m.hora() + 60 * DIA_MS;
    expect(r).toEqual({ estado: 200, cuerpo: { repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: { fecha: vence, cuantos: 3 } } } });
    const [d] = e.derechosDe(ana.persona);
    expect(e.derechosDe(ana.persona)).toHaveLength(1);
    expect(d).toMatchObject({ origen: "cupon", sorteos: 3, cuenta: null, pagador: "portero", vence });
    expect(d?.ref).toMatch(new RegExp(`^cupon:[0-9a-f]{64}:${ana.persona}$`));
    expect(e.altasDe(ana.persona)).toEqual([]);
    expect(e.m.sql.exec("SELECT usuario FROM canjes").toArray()).toEqual([{ usuario: ana.persona }]);
    expect(Number(e.m.sql.exec("SELECT usos FROM cupones").toArray()[0]?.usos)).toBe(1);
    // El estado de la llave los cuenta: son los que gasta el sello con la llave.
    const estado = await e.llamar("estado", ana.sesion, null);
    expect(estado.cuerpo).toMatchObject({ sorteos: { quedan: 3, venceProximo: vence } });
    // Nada del proveedor: ni sesión, ni ficha, ni créditos.
    expect(e.m.pm.llamadas).toEqual([]);
    // Lo anotado no lleva la persona ni el código.
    expect(JSON.stringify(e.anotado)).not.toContain(ana.persona);
    expect(JSON.stringify(e.anotado)).not.toContain(codigo(1));
    expect(e.anotado).toContainEqual(["llave-cupon", { resultado: "ok", lote: "space-apps-14nov", sorteos: 3 }]);
  });

  it("el mismo cupón otra vez es repetido sin gastar otro uso, y otro del mismo lote no se canjea", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)]);
    const ana = await e.entra("ana");
    await e.cupon(ana, codigo(1));
    expect(await e.cupon(ana, codigo(1).toLowerCase())).toMatchObject({ estado: 200, cuerpo: { repetido: true, sorteosSumados: 0, sorteos: { quedan: 3 } } });
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(e.derechosDe(ana.persona)).toHaveLength(1);
    expect(e.m.sql.exec("SELECT huella, usos FROM cupones ORDER BY usos DESC").toArray().map((f) => Number(f.usos))).toEqual([1, 0]);
    // Otra persona sí puede usar el otro.
    const beto = await e.entra("beto");
    expect(await e.cupon(beto, codigo(2))).toMatchObject({ estado: 200, cuerpo: { sorteosSumados: 3 } });
  });

  it("dos canjes a la vez del mismo cupón por la misma persona: uno solo suma", async () => {
    const e = montar();
    await e.m.lote([codigo(1)], { usos: 5 });
    const ana = await e.entra("ana");
    const rs = await Promise.all([e.cupon(ana, codigo(1)), e.cupon(ana, codigo(1)), e.cupon(ana, codigo(1))]);
    expect(rs.map((r) => (r.cuerpo as { repetido: boolean }).repetido).sort()).toEqual([false, true, true]);
    expect(e.derechosDe(ana.persona)).toHaveLength(1);
    expect(Number(e.m.sql.exec("SELECT usos FROM cupones").toArray()[0]?.usos)).toBe(1);
  });

  it("los motivos del cupón son los de siempre, con los mismos estados", async () => {
    const e = montar();
    await e.m.lote([codigo(1)]);
    await e.m.lote([codigo(2)], { lote: "otro-lote", vence: e.m.hora() + 1 });
    await e.m.lote([codigo(3)], { lote: "anulado" });
    e.m.altas.anular({ lote: "anulado" });
    const ana = await e.entra("ana");
    const beto = await e.entra("beto");
    await e.cupon(ana, codigo(1));
    e.m.mover(10);
    expect(await e.cupon(beto, codigo(1))).toEqual({ estado: 409, cuerpo: { motivo: "cupon-usado" } });
    expect(await e.cupon(beto, codigo(2))).toEqual({ estado: 410, cuerpo: { motivo: "cupon-vencido", vence: e.m.hora() - 9 } });
    expect(await e.cupon(beto, codigo(3))).toEqual({ estado: 410, cuerpo: { motivo: "cupon-anulado" } });
    expect(await e.cupon(beto, codigo(9))).toEqual({ estado: 404, cuerpo: { motivo: "cupon-no-existe" } });
    expect(await e.cupon(beto, "no-es-un-cupon")).toEqual({ estado: 400, cuerpo: { motivo: "forma" } });
    expect(e.derechosDe(beto.persona)).toEqual([]);
  });

  it("conserva su freno de intentos: por persona, y por conexión compartido con el cupón de la cuenta de siempre", async () => {
    const e = montar();
    await e.m.lote([codigo(1)]);
    const ana = await e.entra("ana");
    for (let i = 0; i < FALLIDOS_POR_USUARIO_HORA; i++) expect((await e.cupon(ana, codigo(20 + i))).estado).toBe(404);
    const trabado = await e.cupon(ana, codigo(1));
    expect(trabado).toMatchObject({ estado: 429, cuerpo: { motivo: "intentos", reintentarEn: expect.any(Number) } });
    expect(e.derechosDe(ana.persona)).toEqual([]);
    // Otra persona desde otra conexión sigue.
    const beto = await e.entra("beto");
    expect((await e.cupon(beto, codigo(1), "10.9.9.9")).estado).toBe(200);
    // Los intentos de una conexión cuentan entre los dos caminos: lo que falló con la cuenta de siempre frena a la llave.
    const intentos = e.m.puerta.paraLaLlave().intentos;
    for (let i = 0; i < FALLIDOS_POR_IP_HORA; i++) intentos.fallido(`usr_${i % 30}`, "10.7.7.7");
    const carla = await e.entra("carla");
    expect((await e.cupon(carla, codigo(1), "10.7.7.7")).cuerpo).toMatchObject({ motivo: "intentos" });
  });

  it("sin sesión, con una sesión cortada o con la llave en pausa no canjea nada; sin los cupones en el portero, apagado", async () => {
    const e = montar();
    await e.m.lote([codigo(1)]);
    const ana = await e.entra("ana");
    e.personas.cortarSesiones(ana.persona, e.m.hora() + 1);
    expect(await e.cupon(ana, codigo(1))).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    const beto = await e.entra("beto");
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.pausa, "1", e.m.hora());
    expect(await e.cupon(beto, codigo(1))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.pausa, "0", e.m.hora());
    e.m.cupos.fijarAjuste(AJUSTE_PAUSA, "1", e.m.hora());
    expect(await e.cupon(beto, codigo(1))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    expect(Number(e.m.sql.exec("SELECT usos FROM cupones").toArray()[0]?.usos)).toBe(0);
    const sin = montar({}, { sinComprado: true });
    const carla = await sin.entra("carla");
    expect(await sin.cupon(carla, codigo(1))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "config" } });
    const sinSecreto = montar({ ALTAS: "0" });
    const dani = await sinSecreto.entra("dani");
    expect(await sinSecreto.cupon(dani, codigo(1))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "config" } });
  });

  it("con la llave o las altas en pausa, el mismo cupón otra vez sigue siendo repetido: no escribe ni cuesta nada", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await e.entra("ana");
    await e.cupon(ana, codigo(1));
    for (const clave of [AJUSTES_LLAVE.pausa, AJUSTE_PAUSA]) {
      e.m.cupos.fijarAjuste(clave, "1", e.m.hora());
      expect(await e.cupon(ana, codigo(1)), clave).toMatchObject({ estado: 200, cuerpo: { repetido: true, sorteosSumados: 0, sorteos: { quedan: 3 } } });
      // Uno nuevo sí frena, sin gastar un uso ni contar como intento fallido.
      const beto = await e.entra(`beto-${clave}`);
      expect(await e.cupon(beto, codigo(2)), clave).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
      e.m.cupos.fijarAjuste(clave, "0", e.m.hora());
    }
    expect(e.derechosDe(ana.persona)).toHaveLength(1);
    expect(e.m.sql.exec("SELECT usos FROM cupones ORDER BY usos DESC").toArray().map((f) => Number(f.usos))).toEqual([1, 0]);
  });

  it("el resumen del lote cuenta también a las personas de la llave que lo canjearon", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2), codigo(3)], { usos: 5 });
    const ana = await e.entra("ana");
    const beto = await e.entra("beto");
    await e.cupon(ana, codigo(1));
    await e.cupon(beto, codigo(2));
    expect(e.m.altas.estadoDelLote("space-apps-14nov")).toMatchObject({ canjeados: 2, cuentas: 2 });
  });

  it("el canje nunca hace una fila del proveedor de una persona de la llave ni una del portero con cuenta", async () => {
    const e = montar();
    await e.m.lote([codigo(1)]);
    const ana = await e.entra("ana");
    canjearParaLaPersona(e.m.sql, e.m.cupos, { huella: String(e.m.sql.exec("SELECT huella FROM cupones").toArray()[0]?.huella), persona: ana.persona }, e.m.hora());
    expect(e.m.sql.exec("SELECT COUNT(*) AS n FROM derechos WHERE usuario LIKE 'v1:%' AND (COALESCE(pagador, 'proveedor') <> 'portero' OR cuenta IS NOT NULL)").toArray()[0]?.n).toBe(0);
    expect(e.m.sql.exec("SELECT COUNT(*) AS n FROM derechos WHERE pagador = 'portero' AND usuario NOT LIKE 'v1:%'").toArray()[0]?.n).toBe(0);
  });
});

describe("quien entra con un código: un lote, un canje por buzón", () => {
  const BUZON = `c1:${"b".repeat(64)}`;
  /** Una persona que nació con un código: su dirección (con etiqueta o sin ella) y su buzón. */
  const conCodigo = async (e: ReturnType<typeof montar>, quien: string, huella: string, buzon = BUZON) => {
    const p = await e.entra(quien);
    e.personas.entrar({ persona: p.persona, huella }, e.m.hora());
    anotarCuentaDeCorreo(e.m.sql, p.persona, { buzon, dominio: null }, e.m.hora());
    return p;
  };

  it("otra etiqueta del mismo buzón no canjea otra vez, tampoco con el Google o la cuenta de antes de ese correo. Otro buzón sí", async () => {
    const e = montar();
    crearTablasDeCuentasDeCorreo(e.m.sql);
    await e.m.lote([codigo(1)], { usos: 20 });
    const google = async (quien: string, huella: string) => {
      const p = await e.entra(quien);
      e.personas.entrar({ persona: p.persona, huella }, e.m.hora());
      return p;
    };
    expect((await e.cupon(await conCodigo(e, "uno", `c1:${"1".repeat(64)}`), codigo(1))).estado).toBe(200);
    const usado = { estado: 409, cuerpo: { motivo: "lote-usado" } };
    expect(await e.cupon(await conCodigo(e, "dos", `c1:${"2".repeat(64)}`), codigo(1), "10.1.1.2")).toEqual(usado);
    expect(await e.cupon(await google("de-google", BUZON), codigo(1), "10.1.1.3")).toEqual(usado);
    expect((await e.cupon(await conCodigo(e, "otra", `c1:${"3".repeat(64)}`, `c1:${"3".repeat(64)}`), codigo(1), "10.1.1.4")).estado).toBe(200);
    // Al revés: primero el Google de ese correo, y después el código con una etiqueta.
    const H = `c1:${"4".repeat(64)}`;
    expect((await e.cupon(await google("g2", H), codigo(1), "10.1.1.5")).estado).toBe(200);
    expect(await e.cupon(await conCodigo(e, "g2-mas", `c1:${"5".repeat(64)}`, H), codigo(1), "10.1.1.6")).toEqual(usado);
    // Y la cuenta del proveedor con ese correo.
    const V = `c1:${"6".repeat(64)}`;
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'prov-1', 'gratis:prov-1', 1)", V);
    e.m.sql.exec("INSERT INTO canjes (huella, usuario, lote, creado) VALUES ('otro', 'prov-1', 'space-apps-14nov', 1)");
    expect(await e.cupon(await conCodigo(e, "v-mas", `c1:${"7".repeat(64)}`, V), codigo(1), "10.1.1.7")).toEqual(usado);
  });

  it("dos cuentas de Google con el mismo correo siguen siendo dos, haya o no cuentas de código", async () => {
    for (const conTablas of [false, true]) {
      const e = montar();
      if (conTablas) crearTablasDeCuentasDeCorreo(e.m.sql);
      await e.m.lote([codigo(1)], { usos: 5 });
      for (const quien of ["una", "otra"]) {
        const p = await e.entra(quien);
        e.personas.entrar({ persona: p.persona, huella: BUZON }, e.m.hora());
        expect((await e.cupon(p, codigo(1))).estado, quien).toBe(200);
      }
    }
  });
});

describe("la misma persona por los dos caminos: un lote, un canje", () => {
  /** La huella del correo de Ana, la misma en los dos caminos. */
  const CORREO = `c1:${"a".repeat(64)}`;
  /** Ana con la llave, con la huella de su correo, como la deja entrar con Google. */
  const anaConLaLlave = async (e: ReturnType<typeof montar>) => {
    const ana = await e.entra("ana");
    e.personas.entrar({ persona: ana.persona, huella: CORREO }, e.m.hora());
    return ana;
  };
  /** La fila del regalo de bienvenida de un usuario del proveedor con ese correo, como la deja la bienvenida o el conciliador. */
  const regaloDelProveedor = (e: ReturnType<typeof montar>, usuario: string, huella = CORREO) =>
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', ?, ?, ?)", huella, usuario, `gratis:${usuario}`, e.m.hora());
  /** La puerta de las altas como queda con la llave prendida y sus tablas (con la huella del correo). */
  const puertaConLaLlave = (e: ReturnType<typeof montar>) =>
    new PuertaAltas({ cfg: e.m.cfg, cupos: e.m.cupos, altas: e.m.altas, pollar: e.m.pollar, cuponSecreto: SECRETO_CUPON, red: e.m.red, reloj: e.m.hora, huellaDeCorreo: async () => null });
  const usos = (e: ReturnType<typeof montar>) => e.m.sql.exec("SELECT usos FROM cupones ORDER BY huella").toArray().map((f) => Number(f.usos));

  it("lo canjeado con la cuenta de Google no se vuelve a canjear con la llave: ni el mismo cupón ni otro del lote, sin gastar usos", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    expect((await e.m.cupon(google.token, codigo(1))).estado).toBe(200);
    regaloDelProveedor(e, "usr_ana");
    const ana = await anaConLaLlave(e);
    const antes = usos(e);
    expect(await e.cupon(ana, codigo(1))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.derechosDe(ana.persona)).toEqual([]);
    // Otra persona con la llave, con otro correo, sí lo canjea.
    const beto = await e.entra("beto");
    expect((await e.cupon(beto, codigo(1))).estado).toBe(200);
  });

  it("también si su correo le llegó al proveedor repetido (otra cuenta del proveedor con el mismo correo)", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana2");
    expect((await e.m.cupon(google.token, codigo(1))).estado).toBe(200);
    regaloDelProveedor(e, "usr_otra");
    regaloDelProveedor(e, "usr_ana2", `${CORREO}|gratis:usr_ana2`);
    e.m.sql.exec("UPDATE regalos_unicos SET camino = 'proveedor-repetido' WHERE quien = 'usr_ana2'");
    const ana = await anaConLaLlave(e);
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
  });

  it("lo que canjeó una cuenta que nació con un código y una etiqueta no lo canjea después la cuenta de Google de ese buzón", async () => {
    const e = montar();
    crearTablasDeCuentasDeCorreo(e.m.sql);
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    // Su dirección tiene una etiqueta, así que su huella es otra: lo que la ata es el buzón.
    const conEtiqueta = await e.entra("ana-mas-uno");
    e.personas.entrar({ persona: conEtiqueta.persona, huella: `c1:${"9".repeat(64)}` }, e.m.hora());
    anotarCuentaDeCorreo(e.m.sql, conEtiqueta.persona, { buzon: CORREO, dominio: null }, e.m.hora());
    expect((await e.cupon(conEtiqueta, codigo(1))).estado).toBe(200);
    const antes = usos(e);
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const puerta = puertaQueLeeLaFicha(e);
    for (const n of [1, 2]) expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(n) } }), String(n)).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    // Otro buzón, sí.
    const beto = e.m.persona("usr_beto");
    e.m.pm.fichas.set("usr_beto", { email: "beto@example.org" });
    expect((await puerta.cupon({ token: beto.token, ip: IP, cuerpo: { cupon: codigo(2) } })).estado).toBe(200);
  });

  it("lo canjeado con la llave no se vuelve a canjear con la cuenta de Google, con la llave prendida en el portero", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await anaConLaLlave(e);
    expect((await e.cupon(ana, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    regaloDelProveedor(e, "usr_ana");
    const puerta = puertaConLaLlave(e);
    const antes = usos(e);
    expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(1) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
    // Otra cuenta del proveedor, con otro correo, sí.
    const beto = e.m.persona("usr_beto");
    expect((await puerta.cupon({ token: beto.token, ip: IP, cuerpo: { cupon: codigo(2) } })).estado).toBe(200);
  });

  /** La puerta con la llave que lee la ficha de verdad: el correo de Ana da la huella de Ana, cualquier otro otra. */
  const puertaQueLeeLaFicha = (e: ReturnType<typeof montar>, o: { turno?: TurnoDeFichas; registrar?: (ev: string) => void } = {}) =>
    new PuertaAltas({
      cfg: e.m.cfg,
      cupos: e.m.cupos,
      altas: e.m.altas,
      pollar: e.m.pollar,
      cuponSecreto: SECRETO_CUPON,
      red: e.m.red,
      reloj: e.m.hora,
      huellaDeCorreo: async (correo) => (correo === "ana@example.org" ? CORREO : `c1:${"b".repeat(64)}`),
      ...(o.turno ? { turnoDeFichas: o.turno } : {}),
      ...(o.registrar ? { registrar: o.registrar } : {}),
    });
  /** Las fichas del proveedor quedan esperando hasta `soltar`. */
  const fichasQueTardan = (e: ReturnType<typeof montar>) => {
    const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
    const leer = pollar.fichaDelRegalo.bind(pollar);
    let soltar = (): void => undefined;
    const tarda = new Promise<void>((r) => {
      soltar = r;
    });
    const fichas = vi.spyOn(pollar, "fichaDelRegalo").mockImplementation(async (u, ev) => {
      await tarda;
      return leer(u, ev);
    });
    return { fichas, soltar: () => soltar() };
  };
  /** Lo que tarda más de un momento en contestar: el canje no puede quedar esperando la ficha. */
  const antesDeUnMomento = <T>(p: Promise<T>) => Promise.race([p, new Promise<"espero">((r) => setTimeout(() => r("espero"), 300))]);

  it("quien canjeó con la cuenta de Google sin pedir nunca el regalo tampoco vuelve a canjear el lote con la llave", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const puerta = puertaQueLeeLaFicha(e);
    expect((await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(1) } })).estado).toBe(200);
    // La ficha se lee de fondo, después del canje, y su correo queda anotado con el lote.
    await vi.waitFor(() => expect(e.m.sql.exec("SELECT usuario FROM canjes_correo").toArray()).toEqual([{ usuario: "usr_ana" }]));
    // Ninguna fila del regalo: lo único que la ata es el canje.
    expect(e.m.sql.exec("SELECT 1 FROM regalos_unicos").toArray()).toEqual([]);
    const ana = await anaConLaLlave(e);
    const antes = usos(e);
    expect(await e.cupon(ana, codigo(1))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.derechosDe(ana.persona)).toEqual([]);
    // Otra persona del proveedor, con otro correo, no ata a Ana con nadie más.
    const beto = await e.entra("beto");
    expect((await e.cupon(beto, codigo(2))).estado).toBe(200);
  });

  it("y quien canjeó con la llave no vuelve a canjear el lote con la cuenta de Google, aunque esa cuenta nunca pidió el regalo", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await anaConLaLlave(e);
    expect((await e.cupon(ana, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const puerta = puertaQueLeeLaFicha(e);
    const antes = usos(e);
    expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
  });

  it("el canje con la cuenta de Google no espera la ficha, y no la pide con un código que no sirve ni con uno repetido", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const beto = e.m.persona("usr_beto");
    // Beto canjeó antes, con la llave apagada en el portero.
    expect((await e.m.cupon(beto.token, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const { fichas, soltar } = fichasQueTardan(e);
    const puerta = puertaQueLeeLaFicha(e);
    expect((await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(9) } })).estado).toBe(404);
    expect((await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: "NO" } })).estado).toBe(400);
    expect(await puerta.cupon({ token: beto.token, ip: IP, cuerpo: { cupon: codigo(1) } })).toMatchObject({ estado: 200, cuerpo: { repetido: true } });
    expect(fichas).not.toHaveBeenCalled();
    // El bueno contesta sin esperar la ficha, que sale después.
    expect(await antesDeUnMomento(puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } }))).toMatchObject({ estado: 200, cuerpo: { repetido: false } });
    expect(fichas).toHaveBeenCalledTimes(1);
    soltar();
    await vi.waitFor(() => expect(e.m.sql.exec("SELECT usuario, huella_correo FROM canjes_correo").toArray()).toEqual([{ usuario: "usr_ana", huella_correo: CORREO }]));
    // Otro canje de Ana ya sabe su correo: no vuelve a leer la ficha.
    expect((await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).estado).toBe(200);
    expect(fichas).toHaveBeenCalledTimes(1);
  });

  it("la ficha del canje es de fondo: los canjes de un evento nunca dejan sin lugar a unir ni al regalo", async () => {
    const e = montar();
    const cods = Array.from({ length: 12 }, (_, i) => codigo(i + 1));
    await e.m.lote(cods, { usos: 1 });
    const turno = new TurnoDeFichas(e.m.hora);
    const puerta = puertaQueLeeLaFicha(e, { turno });
    for (const [i, c] of cods.entries()) {
      const u = e.m.persona(`usr_${i}`);
      e.m.pm.fichas.set(`usr_${i}`, { email: `p${i}@example.org` });
      expect((await puerta.cupon({ token: u.token, ip: `10.1.2.${i}`, cuerpo: { cupon: c } })).estado).toBe(200);
    }
    expect(turno.hayLugar("alta")).toBe(true);
    // Sin lugar de fondo, el canje sale igual, sin pedir la ficha, y queda anotado.
    const e2 = montar();
    await e2.m.lote([codigo(1)], { usos: 5 });
    const g = e2.m.persona("usr_ana");
    e2.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const anotado: string[] = [];
    const { fichas } = fichasQueTardan(e2);
    const sinFondo = puertaQueLeeLaFicha(e2, { turno: new TurnoDeFichas(e2.m.hora, { fondoEnVuelo: 0 }), registrar: (ev) => void anotado.push(ev) });
    expect((await sinFondo.cupon({ token: g.token, ip: IP, cuerpo: { cupon: codigo(1) } })).estado).toBe(200);
    await vi.waitFor(() => expect(anotado).toContain("canje-sin-huella"));
    expect(fichas).not.toHaveBeenCalled();
  });

  it("si una persona de la llave ya canjeó ese lote y no se sabe quién es, la ficha se lee antes de canjear", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const beto = await e.entra("beto");
    expect((await e.cupon(beto, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const { fichas, soltar } = fichasQueTardan(e);
    const puerta = puertaQueLeeLaFicha(e);
    const canje = puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } });
    expect(await antesDeUnMomento(canje)).toBe("espero");
    expect(fichas).toHaveBeenCalledTimes(1);
    soltar();
    // Ana no es Beto: canjea.
    expect((await canje).estado).toBe(200);
  });

  it("si hace falta su correo para saber si el lote ya se usó con la llave y la ficha no se lee ahora, no se canjea a ciegas (#570)", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await anaConLaLlave(e);
    expect((await e.cupon(ana, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
    const fichas = vi.spyOn(pollar, "fichaDelRegalo").mockResolvedValue({ ok: false, falla: "pasajera" });
    const antes = usos(e);
    expect(await puertaQueLeeLaFicha(e).cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 502, cuerpo: { motivo: "pollar" } });
    expect(fichas).toHaveBeenCalledTimes(1);
    expect(usos(e)).toEqual(antes);
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
    // Cuando la ficha se lee: es Ana, y el lote ya lo usó con la llave.
    fichas.mockRestore();
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    expect(await puertaQueLeeLaFicha(e).cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
  });

  it("si el canje con la llave llega mientras el de la cuenta de Google espera el saldo, se decide otra vez antes de canjear (#570)", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await anaConLaLlave(e);
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
    const leerSaldo = pollar.creditos.bind(pollar);
    let soltar = (): void => undefined;
    const tarda = new Promise<void>((r) => {
      soltar = r;
    });
    const saldo = vi.spyOn(pollar, "creditos").mockImplementationOnce(async () => {
      await tarda;
      return leerSaldo();
    });
    const fichas = vi.spyOn(pollar, "fichaDelRegalo");
    // Al empezar, nadie de la llave canjeó el lote: no hace falta la ficha, y el canje espera el saldo.
    const canje = puertaQueLeeLaFicha(e).cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } });
    await vi.waitFor(() => expect(saldo).toHaveBeenCalled());
    // Mientras tanto, Ana canjea el mismo lote con la llave.
    expect((await e.cupon(ana, codigo(1))).estado).toBe(200);
    const antes = usos(e);
    soltar();
    // Ahora sí haría falta saber si es Ana, y no se leyó: no se canjea a ciegas.
    expect(await canje).toMatchObject({ estado: 502, cuerpo: { motivo: "pollar" } });
    expect(fichas).not.toHaveBeenCalled();
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
    expect(usos(e)).toEqual(antes);
    // Otra vez: la ficha se lee, es Ana, y el lote ya lo usó con la llave.
    expect(await puertaQueLeeLaFicha(e).cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
  });

  it("si la ficha no da un correo, el canje con la cuenta de Google sale como antes y queda anotado", async () => {
    const e = montar();
    await e.m.lote([codigo(1)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "sin-forma-de-correo" });
    const anotado: string[] = [];
    const puerta = new PuertaAltas({
      cfg: e.m.cfg,
      cupos: e.m.cupos,
      altas: e.m.altas,
      pollar: e.m.pollar,
      cuponSecreto: SECRETO_CUPON,
      red: e.m.red,
      reloj: e.m.hora,
      registrar: (ev) => void anotado.push(ev),
      huellaDeCorreo: async () => CORREO,
    });
    expect((await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(1) } })).estado).toBe(200);
    await vi.waitFor(() => expect(anotado).toContain("canje-sin-huella"));
    expect(e.m.sql.exec("SELECT 1 FROM canjes_correo").toArray()).toEqual([]);
  });

  it("canjear con la cuenta de Google y unir esa cuenta a la llave, a la vez: un solo turno de fichas, una sola ficha, y salen los dos", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    e.m.pm.fichas.set("usr_ana", { email: "ana@example.org" });
    const correo = await huellaDeCorreo("ana@example.org", CLAVES.correo);
    const ana = await e.entra("ana");
    e.personas.entrar({ persona: ana.persona, huella: correo }, e.m.hora());
    // Como en el objeto: la puerta de las altas y unir con el mismo turno de las fichas del proveedor.
    const turno = new TurnoDeFichas(e.m.hora);
    const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
    const puerta = new PuertaAltas({
      cfg: e.m.cfg,
      cupos: e.m.cupos,
      altas: e.m.altas,
      pollar,
      cuponSecreto: SECRETO_CUPON,
      red: e.m.red,
      reloj: e.m.hora,
      huellaDeCorreo: (c) => huellaDeCorreo(c, CLAVES.correo),
      turnoDeFichas: turno,
    });
    e.contexto.unir = { verificar: (tk) => pollar.verificar(tk), ficha: (u) => pollar.fichaDelRegalo(u, "llave-unir"), turno, freno: new FrenoDeSellar() };
    // La ficha tarda: el segundo pedido llega con la del primero en vuelo.
    const leer = pollar.fichaDelRegalo.bind(pollar);
    let soltar = (): void => undefined;
    const tarda = new Promise<void>((r) => {
      soltar = r;
    });
    const fichas = vi.spyOn(pollar, "fichaDelRegalo").mockImplementation(async (u, ev) => {
      await tarda;
      return leer(u, ev);
    });
    const canje = puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(1) } });
    const union = e.llamar("unir", ana.sesion, { pollar: google.token });
    await vi.waitFor(() => expect(fichas).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    soltar();
    const [rc, ru] = await Promise.all([canje, union]);
    expect(rc.estado).toBe(200);
    expect(ru.estado).toBe(200);
    expect(fichas).toHaveBeenCalledTimes(1);
    // El canje anotó el correo con el lote, y la unión quedó hecha con las dos sesiones: ninguno pisó al otro.
    await vi.waitFor(() => expect(e.m.sql.exec("SELECT usuario, huella_correo FROM canjes_correo").toArray()).toEqual([{ usuario: "usr_ana", huella_correo: correo }]));
    expect(e.m.sql.exec("SELECT usuario, persona, via FROM uniones").toArray()).toEqual([{ usuario: "usr_ana", persona: ana.persona, via: "dos-sesiones" }]);
    // Y con la llave, ese lote ya es de ella: no lo canjea otra vez.
    const antes = usos(e);
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
  });

  /** Una unión de una cuenta de antes con la persona, como la dejan unir, la unión sola o la de a mano. */
  const unida = (e: ReturnType<typeof montar>, usuario: string, persona: string, via = "a-mano") =>
    e.m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, NULL, ?, ?)", usuario, persona, via, e.m.hora());
  /** La huella del correo de un usuario del libro, como la deja el relleno del libro. */
  const enElLibro = (e: ReturnType<typeof montar>, usuario: string, huella = CORREO) =>
    e.m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", huella, usuario, e.m.hora());

  it("la cuenta de Google unida a la persona ata el lote, sin regalo ni correo anotado con el canje: con la llave no lo canjea otra vez", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    // Canjeó con la llave apagada en el portero: ni regalo, ni correo anotado con el canje.
    expect((await e.m.cupon(google.token, codigo(1))).estado).toBe(200);
    expect(e.m.sql.exec("SELECT 1 FROM regalos_unicos UNION ALL SELECT 1 FROM canjes_correo").toArray()).toEqual([]);
    // Unida a mano, con otro correo: lo único que las ata es la unión.
    const ana = await e.entra("ana");
    e.personas.entrar({ persona: ana.persona, huella: `c1:${"d".repeat(64)}` }, e.m.hora());
    unida(e, "usr_ana", ana.persona);
    const antes = usos(e);
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.derechosDe(ana.persona)).toEqual([]);
  });

  it("y al revés: lo canjeado con la llave no se canjea con la cuenta de Google unida a esa persona, aunque su ficha no se lea", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const ana = await anaConLaLlave(e);
    expect((await e.cupon(ana, codigo(1))).estado).toBe(200);
    const google = e.m.persona("usr_ana");
    unida(e, "usr_ana", ana.persona, "dos-sesiones");
    const puerta = puertaConLaLlave(e);
    const antes = usos(e);
    expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(2) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    expect(usos(e)).toEqual(antes);
    expect(e.m.derechosDe("usr_ana")).toEqual([]);
  });

  it("la huella del correo en el índice del libro también ata el lote, en los dos caminos", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2), codigo(3)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    expect((await e.m.cupon(google.token, codigo(1))).estado).toBe(200);
    enElLibro(e, "usr_ana");
    const ana = await anaConLaLlave(e);
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    // Al revés, con otro lote: Ana lo canjea con la llave y la cuenta del libro con su correo ya no.
    await e.m.lote([codigo(4), codigo(5)], { usos: 5, lote: "otro-evento" });
    expect((await e.cupon(ana, codigo(4))).estado).toBe(200);
    const puerta = puertaConLaLlave(e);
    expect(await puerta.cupon({ token: google.token, ip: IP, cuerpo: { cupon: codigo(5) } })).toMatchObject({ estado: 409, cuerpo: { motivo: "lote-usado" } });
    // La marca de quien no tiene correo no ata a nadie: otra persona de la llave lo canjea igual.
    const beto = e.m.persona("usr_beto");
    expect((await e.m.cupon(beto.token, codigo(3))).estado).toBe(200);
    enElLibro(e, "usr_beto", "sin-correo");
    const nora = await e.entra("nora");
    expect((await e.cupon(nora, codigo(2))).estado).toBe(200);
  });

  it("sin las tablas de las cuentas de antes, los otros lazos siguen atando", async () => {
    const e = montar();
    await e.m.lote([codigo(1), codigo(2)], { usos: 5 });
    const google = e.m.persona("usr_ana");
    expect((await e.m.cupon(google.token, codigo(1))).estado).toBe(200);
    regaloDelProveedor(e, "usr_ana");
    e.m.sql.exec("DROP TABLE uniones");
    e.m.sql.exec("DROP TABLE huellas_del_libro");
    const ana = await anaConLaLlave(e);
    expect(await e.cupon(ana, codigo(2))).toEqual({ estado: 409, cuerpo: { motivo: "lote-usado" } });
  });

  it("en el objeto, la puerta de las altas y unir reciben el mismo turno de las fichas, y hay uno solo", () => {
    const objeto = readFileSync(new URL("../index.ts", import.meta.url), "utf8");
    expect(objeto.match(/new TurnoDeFichas\(/g)).toHaveLength(1);
    expect(objeto).toContain("turnoDeFichas: this.turnoDeFichas,");
    expect(objeto).toContain('ficha: (u) => pollar.fichaDelRegalo(u, "llave-unir"), turno: this.turnoDeFichas,');
  });

  it("los prefijos que atan a los dos caminos son los de las personas de la llave", () => {
    expect(ES_PERSONA_DE_LA_LLAVE.source).toBe(ES_PERSONA.source);
    expect(REF_DEL_REGALO_DE_LA_LLAVE).toBe(REF_REGALO_LLAVE);
  });
});

describe("la orden y el pago con la llave", () => {
  it("la orden es de la persona, y lo pagado le da los sorteos del portero, sin cuenta y sin alta del proveedor", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    const r = await e.orden(ana, "p10");
    const id = IDS[0] as string;
    expect(r).toEqual({
      estado: 200,
      cuerpo: { orden: { id, producto: "p10", usdc: "5", sorteos: 10, destino: COBROS, nota: `tk:o:${id}`, memoId: expect.any(String), enlace: expect.any(String), vence: e.m.hora() + ORDEN_VIVE_MS } },
    });
    expect(e.m.cobros.orden(id)?.usuario).toBe(ana.persona);
    // Pedirla otra vez da la misma.
    expect(await e.orden(ana, "p10")).toMatchObject({ cuerpo: { orden: { id } } });
    expect(await e.pago(ana, id)).toEqual({ estado: 200, cuerpo: { pagada: false, recibido: "0", total: "5", minimo: "4.75" } });
    e.m.h.sumar({ monto: "5.0000000", nota: `tk:o:${id}` });
    const pagada = await e.pago(ana, id);
    expect(pagada).toEqual({ estado: 200, cuerpo: { pagada: true, sorteos: { quedan: 10, proximoVence: { fecha: e.m.hora() + 365 * DIA_MS, cuantos: 10 } } } });
    expect(e.derechosDe(ana.persona)).toEqual([{ ref: `orden:${id}`, origen: "paquete", sorteos: 10, cuenta: null, pagador: "portero", vence: e.m.hora() + 365 * DIA_MS }]);
    expect(e.altasDe(ana.persona)).toEqual([]);
    // El sello con la llave los ve.
    expect((await e.llamar("estado", ana.sesion, null)).cuerpo).toMatchObject({ sorteos: { quedan: 10 } });
    // Lo anotado no lleva la persona ni la orden.
    expect(JSON.stringify(e.anotado)).not.toContain(ana.persona);
    expect(JSON.stringify(e.anotado)).not.toContain(id);
  });

  it("no gasta créditos del proveedor ni lo frena su piso: con el proveedor sin saldo, la orden sale igual", async () => {
    const e = montar();
    e.m.pm.creditos = 0;
    const ana = await e.entra("ana");
    expect((await e.orden(ana, "p10")).estado).toBe(200);
    expect(e.m.pm.llamadas).toEqual([]);
    // Y no aparta créditos en la reserva de la venta del proveedor.
    expect(e.m.cobros.sorteosEnOrdenesVivas(e.m.hora())).toBe(0);
    // Una orden del proveedor sí sigue contando.
    const beto = e.m.persona("usr_beto");
    e.m.pm.creditos = 100_000;
    expect((await e.m.orden(beto.token, "p10")).estado).toBe(200);
    expect(e.m.cobros.sorteosEnOrdenesVivas(e.m.hora())).toBe(10);
  });

  it("frena por la llave: su pausa, la de las altas y la bolsa de sellos llena; la orden ya abierta se devuelve igual", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    const abierta = await e.orden(ana, "p10");
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.pausa, "1", e.m.hora());
    expect(await e.orden(ana, "p50")).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    expect(await e.orden(ana, "p10")).toEqual(abierta);
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.pausa, "0", e.m.hora());
    e.m.cupos.fijarAjuste(AJUSTE_PAUSA, "1", e.m.hora());
    expect(await e.orden(ana, "p50")).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    e.m.cupos.fijarAjuste(AJUSTE_PAUSA, "0", e.m.hora());
    // La bolsa de sellos de 24 horas, llena: con su tope bajado en caliente a lo que ya se gastó con la llave.
    const beto = await e.entra("beto");
    e.m.cupos.otorgar({ usuario: beto.persona, cuenta: null, origen: "gratis", ref: "llave-gratis:beto", sorteos: 3, dias: 30, pagador: "portero" }, e.m.hora());
    const c = StrKey.encodeContract(Buffer.alloc(32, 7));
    const lim = { maxSellos: 5, maxSorteos: 10, topeGeneral: 8 * XLM, reservaSorteo: 82_000, porSorteos: false };
    expect(e.m.cupos.reservar({ hash: "a".repeat(64), cuenta: c, metodo: "seal", estimado: XLM, vence: Math.floor(e.m.hora() / 1000) + 240, ganadores: 1, titular: beto.persona }, e.m.hora(), lim)).toMatchObject({ ok: true });
    expect(await e.orden(ana, "p50")).toMatchObject({ estado: 200 });
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.bolsaSello, String(XLM), e.m.hora());
    // Una orden nueva, ahora sí frenada (la de Ana ya está abierta y se le devolvería igual).
    expect(await e.orden(beto, "p10")).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    // La venta pausada, como siempre (con la bolsa de vuelta a su tope de siempre).
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.bolsaSello, "0", e.m.hora());
    e.m.cupos.fijarAjuste(AJUSTE_VENTA_PAUSADA, "1", e.m.hora());
    expect(await e.orden(beto, "p10")).toEqual({ estado: 503, cuerpo: { motivo: "venta-pausada" } });
    expect(e.anotado.filter(([ev]) => ev === "llave-orden").map(([, d]) => d?.resultado)).toEqual(["nueva", "pausa", "pausa", "nueva", "bolsa", "venta-pausada"]);
  });

  it("con el evento contado como uno, tampoco vende si lo apartado llenó la bolsa: ni la oferta, ni una orden, ni lo que llegó de más", async () => {
    const e = montar({ PRECIOS: PRECIOS_DE_HOY, EVENTO_CUENTA_UNO: "1" }, { porUnidad: true });
    expect(e.cfg.eventoCuentaUno).toBe(true);
    const [ana, beto, caro] = [await e.entra("ana"), await e.entra("beto"), await e.entra("caro")];
    const id = ((await e.orden(caro, "sorteo", 2)).cuerpo as { orden: { id: string } }).orden.id;
    e.m.cupos.otorgar({ usuario: ana.persona, cuenta: null, origen: "gratis", ref: "llave-gratis:ana", sorteos: 3, dias: 30, pagador: "portero" }, e.m.hora());
    const lim = limitesDeTitular(e.cfg, (k) => e.m.cupos.ajuste(k));
    const c = StrKey.encodeContract(Buffer.alloc(32, 7));
    expect(e.m.cupos.reservar({ hash: "a".repeat(64), cuenta: c, metodo: "seal", estimado: XLM, vence: Math.floor(e.m.hora() / 1000) + 240, ganadores: 1, titular: ana.persona }, e.m.hora(), lim)).toMatchObject({ ok: true });
    expect((await e.llamar("comprado", "", null)).cuerpo).toMatchObject({ venta: true });
    // Lo gastado deja lugar para otro sello igual: lo que llena la bolsa es lo que quedó apartado para la tanda que sigue.
    e.m.cupos.fijarAjuste(AJUSTES_LLAVE.bolsaSello, String(3 * XLM), e.m.hora());
    expect(e.m.cupos.gastoDeBolsa("sello", e.m.hora())).toBeLessThanOrEqual(1.5 * XLM);
    expect((await e.llamar("comprado", "", null)).cuerpo).toMatchObject({ venta: false });
    expect(await e.orden(beto, "sorteo", 1)).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    e.m.h.sumar({ monto: comoHorizon(UNIDAD_DE_HOY.monto * 6), nota: `tk:o:${id}` });
    expect(await e.pago(caro, id)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 2 } } });
    expect(e.derechosDe(caro.persona).filter((d) => d.ref.startsWith("conv:"))).toEqual([]);
    // A quien tiene su lugar apartado sí se le vende: lo puede usar.
    expect(await e.orden(ana, "sorteo", 1)).toMatchObject({ estado: 200 });
  });

  it("el primer paquete no es para la llave; un producto que no se vende tampoco; la cantidad solo va con el de por unidad", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    expect(await e.orden(ana, "alta")).toEqual({ estado: 400, cuerpo: { motivo: "producto" } });
    expect(await e.orden(ana, "p20")).toEqual({ estado: 400, cuerpo: { motivo: "producto" } });
    expect(await e.orden(ana, "p10", 3)).toEqual({ estado: 400, cuerpo: { motivo: "forma" } });
  });

  it("por unidad: la cantidad arma el monto en el portero", async () => {
    const e = montar({ PRECIOS: PRECIOS_DE_HOY });
    const ana = await e.entra("ana");
    expect(await e.orden(ana, "sorteo", 4)).toMatchObject({ estado: 200, cuerpo: { orden: { producto: "sorteo", usdc: usdcTexto(UNIDAD_DE_HOY.monto * 4), sorteos: 4 } } });
    expect(await e.orden(ana, "sorteo", 0)).toEqual({ estado: 400, cuerpo: { motivo: "forma" } });
  });

  it("la orden de otra persona, o la de una cuenta del proveedor, no existe para la llave; y la de la llave no existe para el proveedor", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    const beto = await e.entra("beto");
    const id = ((await e.orden(ana, "p10")).cuerpo as { orden: { id: string } }).orden.id;
    expect(await e.pago(beto, id)).toEqual({ estado: 404, cuerpo: { motivo: "orden" } });
    const carla = e.m.persona("usr_carla");
    expect(await e.m.pago(carla.token, id)).toEqual({ estado: 404, cuerpo: { motivo: "orden" } });
    const deCarla = ((await e.m.orden(carla.token, "p10")).cuerpo as { orden: { id: string } }).orden.id;
    expect(await e.pago(ana, deCarla)).toEqual({ estado: 404, cuerpo: { motivo: "orden" } });
    expect(await e.pago(ana, "no")).toEqual({ estado: 400, cuerpo: { motivo: "forma" } });
  });

  it("sin poder leer los pagos dice red; una orden cerrada para devolver, orden-cerrada", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    const id = ((await e.orden(ana, "p10")).cuerpo as { orden: { id: string } }).orden.id;
    e.m.h.estado.caido = true;
    e.m.mover(10_000);
    expect(await e.pago(ana, id)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "horizon" } });
    e.m.h.estado.caido = false;
    e.m.h.sumar({ monto: "1.0000000", nota: `tk:o:${id}` });
    e.m.mover(10_000);
    await e.pago(ana, id);
    expect(e.m.cobros.cerrar({ orden: id, ref: "a-mano-1" })).toMatchObject({ ok: true });
    e.m.mover(10_000);
    expect(await e.pago(ana, id)).toEqual({ estado: 410, cuerpo: { motivo: "orden-cerrada" } });
  });

  it("pagada a mano por administración: da a la persona, sin alta, y no cuenta como alta nueva del día", async () => {
    const e = montar();
    const ana = await e.entra("ana");
    const id = ((await e.orden(ana, "p10")).cuerpo as { orden: { id: string } }).orden.id;
    expect(e.m.cobros.marcarPagadaAMano({ orden: id, metodo: "qr-bs", ref: "r1", techoAltas: 0, techoSorteos: 100 }, e.m.hora())).toEqual({ ok: true, repetido: false });
    expect(e.derechosDe(ana.persona)).toEqual([{ ref: `orden:${id}`, origen: "paquete", sorteos: 10, cuenta: null, pagador: "portero", vence: e.m.hora() + 365 * DIA_MS }]);
    expect(e.altasDe(ana.persona)).toEqual([]);
    expect(await e.pago(ana, id)).toMatchObject({ estado: 200, cuerpo: { pagada: true, sorteos: { quedan: 10 } } });
  });

  it("lo que llega de más a una orden de la llave se suma como sorteos de la persona, sin mirar los créditos del proveedor", async () => {
    const e = montar({ PRECIOS: PRECIOS_DE_HOY }, { porUnidad: true });
    e.m.pm.creditos = 0;
    const ana = await e.entra("ana");
    const id = ((await e.orden(ana, "sorteo", 2)).cuerpo as { orden: { id: string } }).orden.id;
    e.m.h.sumar({ monto: comoHorizon(UNIDAD_DE_HOY.monto * 6 + 2_000_000), nota: `tk:o:${id}` });
    expect(await e.pago(ana, id)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 6 } } });
    const dados = e.derechosDe(ana.persona);
    expect(dados.every((d) => d.pagador === "portero" && d.cuenta === null)).toBe(true);
    expect(dados.filter((d) => d.ref.startsWith("conv:"))).toEqual([expect.objectContaining({ origen: "paquete", sorteos: 4, vence: e.m.hora() + 365 * DIA_MS })]);
    expect(e.altasDe(ana.persona)).toEqual([]);
    // Lo que no alcanza para un sorteo queda suelto, para devolverlo a mano.
    expect(e.m.sueltos()).toEqual([expect.objectContaining({ motivo: "sobrante", estado: "suelto", orden: id })]);
    // Un pago repetido a la orden ya pagada, igual.
    e.m.h.sumar({ monto: comoHorizon(UNIDAD_DE_HOY.monto * 2), nota: `tk:o:${id}` });
    e.m.mover(10_000);
    expect(await e.pago(ana, id)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 8 } } });
  });

  it("lo que llega de más con la llave en pausa, la venta pausada o la bolsa llena queda suelto, como una orden nueva", async () => {
    for (const [clave, valor] of [[AJUSTES_LLAVE.pausa, "1"], [AJUSTE_PAUSA, "1"], [AJUSTE_VENTA_PAUSADA, "1"]] as const) {
      const e = montar({ PRECIOS: PRECIOS_DE_HOY }, { porUnidad: true });
      const ana = await e.entra("ana");
      const id = ((await e.orden(ana, "sorteo", 2)).cuerpo as { orden: { id: string } }).orden.id;
      e.m.cupos.fijarAjuste(clave, valor, e.m.hora());
      e.m.h.sumar({ monto: comoHorizon(UNIDAD_DE_HOY.monto * 6), nota: `tk:o:${id}` });
      expect(await e.pago(ana, id), clave).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 2 } } });
      expect(e.derechosDe(ana.persona).filter((d) => d.ref.startsWith("conv:")), clave).toEqual([]);
      expect(e.m.sueltos(), clave).toEqual([expect.objectContaining({ motivo: "sobrante", estado: "suelto", orden: id })]);
    }
  });
});

describe("lo que el portero atiende hoy con la llave", () => {
  /** Unir con el proveedor, como en el objeto (`c.unir`): sin eso no hay bolsa única que avisar. */
  const conUnir = (e: ReturnType<typeof montar>): ReturnType<typeof montar> => {
    const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
    e.contexto.unir ??= { verificar: (tk) => pollar.verificar(tk), ficha: (u) => pollar.fichaDelRegalo(u, "llave-unir"), turno: new TurnoDeFichas(e.m.hora), freno: new FrenoDeSellar() };
    return e;
  };
  const atiende = async (e: ReturnType<typeof montar>) => (await conUnir(e).llamar("comprado", "", null)).cuerpo;

  it("el cupón y la venta, sin sesión y sin escribir nada", async () => {
    const e = montar();
    const antes = e.m.sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()[0]?.n;
    const r = await atenderLlaveEnElObjeto({ ruta: "comprado", pedido: null, sesion: null, anfitrion: "pm.tinkazo.app", ip: IP } as PedidoLlave, conUnir(e).contexto);
    expect(r).toEqual({ estado: 200, cuerpo: { cupon: true, venta: true, bolsa: true } });
    expect(e.m.sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()[0]?.n).toBe(antes);
    expect(e.m.pm.llamadas).toEqual([]);
  });

  it("nada con la llave o las altas en pausa, ni sin los cupones y los pagos en el portero", async () => {
    const e = montar();
    for (const clave of [AJUSTES_LLAVE.pausa, AJUSTE_PAUSA]) {
      e.m.cupos.fijarAjuste(clave, "1", e.m.hora());
      expect(await atiende(e), clave).toEqual({ cupon: false, venta: false });
      e.m.cupos.fijarAjuste(clave, "0", e.m.hora());
    }
    expect(await atiende(montar({}, { sinComprado: true }))).toEqual({ cupon: false, venta: false, bolsa: true });
    expect(await atiende(montar({ ALTAS: "0" }))).toEqual({ cupon: false, venta: false, bolsa: true });
  });

  it("dice que tiene la bolsa única solo con las tablas de las cuentas de antes, y un sitio de antes lo entiende igual (#570)", async () => {
    const e = montar();
    expect(await atiende(e)).toEqual({ cupon: true, venta: true, bolsa: true });
    const sin = montar();
    sin.contexto.tablas = { ...sin.contexto.tablas, faltan: [...sin.contexto.tablas.faltan, "uniones"] };
    expect(await atiende(sin)).toEqual({ cupon: true, venta: true });
    // El contrato del sitio acepta las dos respuestas, y nada que no conozca.
    expect(problemaDeRespuesta("comprado", 200, { cupon: true, venta: false })).toBeNull();
    expect(problemaDeRespuesta("comprado", 200, { cupon: true, venta: false, bolsa: true })).toBeNull();
    expect(problemaDeRespuesta("comprado", 200, { cupon: true, venta: false, bolsa: "si" })).not.toBeNull();
  });

  it("dice que tiene la bolsa única solo si unir puede salir: sin pausa de las uniones ni de la llave, con el proveedor y con el pagador (#570)", async () => {
    const pausaDeUniones = conUnir(montar());
    pausaDeUniones.m.cupos.fijarAjuste(AJUSTES_LLAVE.union, "1", pausaDeUniones.m.hora());
    expect(await atiende(pausaDeUniones)).toEqual({ cupon: true, venta: true });
    const sinProveedor = montar();
    expect(await (await sinProveedor.llamar("comprado", "", null)).cuerpo).toEqual({ cupon: true, venta: true });
    const sinPagador = conUnir(montar());
    Object.defineProperty(sinPagador.m.cupos, "hayPagador", { get: () => false });
    expect(await atiende(sinPagador)).toEqual({ cupon: true, venta: true });
    for (const clave of [AJUSTES_LLAVE.pausa, AJUSTE_PAUSA]) {
      const pausada = conUnir(montar());
      pausada.m.cupos.fijarAjuste(clave, "1", pausada.m.hora());
      expect(await atiende(pausada), clave).not.toHaveProperty("bolsa");
    }
    // Y unir contesta lo mismo: apagado por la misma razón.
    const ana = await pausaDeUniones.entra("ana");
    expect(await pausaDeUniones.llamar("unir", ana.sesion, { pollar: "pollar-token-de-prueba-1234567890" })).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    const beto = await sinProveedor.entra("beto");
    expect(await sinProveedor.llamar("unir", beto.sesion, { pollar: "pollar-token-de-prueba-1234567890" })).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pollar" } });
  });

  it("si lo de lo comprado no se pudo armar por una falla del objeto, no se sabe: 503 apagado, no que no atiende nada", async () => {
    const e = montar({}, { sinComprado: true });
    e.contexto.compradoConFalla = true;
    expect(await e.llamar("comprado", "", null)).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "config" } });
  });

  it("el cupón sin la venta si el portero no tiene nada que la llave pueda comprar: solo el primer paquete", async () => {
    const soloAlta = montar({ PRECIOS: "alta:2:3:365" });
    expect(await atiende(soloAlta)).toEqual({ cupon: true, venta: false, bolsa: true });
    const ana = await soloAlta.entra("ana");
    expect(await soloAlta.orden(ana, "alta")).toEqual({ estado: 400, cuerpo: { motivo: "producto" } });
    expect(await atiende(montar({ PRECIOS: "alta:2:3:365,p10:5:10:365" }))).toEqual({ cupon: true, venta: true, bolsa: true });
  });

  it("el cupón sin la venta cuando la orden de la llave se rechazaría: venta pausada, fuera del piloto o bolsa llena", async () => {
    const pausada = montar();
    pausada.m.cupos.fijarAjuste(AJUSTE_VENTA_PAUSADA, "1", pausada.m.hora());
    expect(await atiende(pausada)).toEqual({ cupon: true, venta: false, bolsa: true });
    // Con una lista del piloto puesta, la persona de la llave (sin cuenta G) queda afuera: el portero no le crearía la orden.
    const lista = montar({ ORDEN_USDC_PILOTO: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 9)) });
    expect(await atiende(lista)).toEqual({ cupon: true, venta: false, bolsa: true });
    const ana = await lista.entra("ana");
    expect(await lista.orden(ana, "p10")).toEqual({ estado: 503, cuerpo: { motivo: "fuera-del-piloto" } });
    const llena = montar();
    llena.m.cupos.fijarAjuste(AJUSTES_LLAVE.bolsaSello, String(XLM), llena.m.hora());
    const beto = await llena.entra("beto");
    llena.m.cupos.otorgar({ usuario: beto.persona, cuenta: null, origen: "gratis", ref: "llave-gratis:beto", sorteos: 3, dias: 30, pagador: "portero" }, llena.m.hora());
    const c = StrKey.encodeContract(Buffer.alloc(32, 7));
    const lim = { maxSellos: 5, maxSorteos: 10, topeGeneral: 8 * XLM, reservaSorteo: 82_000, porSorteos: false };
    expect(llena.m.cupos.reservar({ hash: "a".repeat(64), cuenta: c, metodo: "seal", estimado: XLM, vence: Math.floor(llena.m.hora() / 1000) + 240, ganadores: 1, titular: beto.persona }, llena.m.hora(), lim)).toMatchObject({ ok: true });
    expect(await atiende(llena)).toEqual({ cupon: true, venta: false, bolsa: true });
    expect(await llena.orden(beto, "p10")).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
  });
});
