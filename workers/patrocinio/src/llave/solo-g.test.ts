import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { leerPedidoDeOrganizadora } from "../acceso-organizadora";
import { SECRETO_CUPON, montarAltas, tokenDe } from "../altas-prueba";
import { AltasPorPremio } from "../altas-premio";
import { armar } from "../armar";
import { leerPagos } from "../cobros";
import { montarPagos } from "../cobros-prueba";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import { esCuenta, evaluar } from "../lista-blanca";
import { Pollar } from "../pollar";
import type { Red } from "../red";
import { PuertaAltas } from "../rutas-altas";
import { Portero, firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import deployments from "../../../../src/stellar/deployments.json";
import { Networks } from "@stellar/stellar-sdk/base";
import { esLlave } from "./personas";

/**
 * Ninguna de las validaciones de hoy que solo aceptan una cuenta G se afloja con la llave: una cuenta de contrato (C, la de la
 * llave) sigue dando 400 o 403 en cada ruta, o lanzando en cada función, que pide una G. Solo las rutas nuevas aceptan una C,
 * con `esLlave`. Sin esto, abrir una de esas validaciones dejaría entrar a una C al libro, a los cupones o a los pagos.
 */

const C = StrKey.encodeContract(Buffer.alloc(32, 77));
const T = Date.UTC(2026, 11, 8, 12, 0, 0);

describe("una cuenta de la llave no pasa donde se pide una G", () => {
  it("es una C con su suma de control: la ruta nueva la acepta, la de hoy no", () => {
    expect(esLlave(C)).toBe(true);
    expect(esCuenta(C)).toBe(false);
  });

  it("GET /v1/patrocinio/cupo con una C: 400 cuenta", async () => {
    const cupos = new Cupos(sqlDePrueba());
    const p = new Portero(leerConfig({ RED: "mainnet" }), cupos, {} as Red, await firmanteDe(Keypair.random().secret()), Keypair.random().publicKey());
    expect(await p.cupoDe(C)).toEqual({ estado: 400, cuerpo: { motivo: "cuenta" } });
  });

  it("POST /v1/patrocinio con un sello cuya organizadora es una C: 400 no-permitida organizador", async () => {
    const contrato = deployments.testnet.contractId;
    const r = await evaluar(armar({ firmante: Keypair.random(), contrato, organizador: C }).xdr, {
      passphrase: Networks.TESTNET,
      contractId: contrato,
      ahoraS: Math.floor(Date.now() / 1000),
      topeTx: 10_000_000,
      ventanaMaxS: 300,
    });
    expect(r).toMatchObject({ ok: false, motivo: "no-permitida", detalle: "organizador" });
  });

  it("el acceso de quien organiza una campaña con una C: no se lee (400)", () => {
    expect(leerPedidoDeOrganizadora({ cuenta: C, evento: "evento-1" })).toBeNull();
    expect(leerPedidoDeOrganizadora({ cuenta: Keypair.random().publicKey(), evento: "evento-1" })).not.toBeNull();
  });

  it("la administración: altas a mano, sorteos a mano, devolver una campaña y el piloto, con una C: 400 cuerpo", async () => {
    const m = montarPagos();
    for (const [accion, datos] of [
      ["altas-admitir", { cuenta: C, sorteos: 3, dias: 30, ref: "prueba" }],
      ["derechos-dar", { cuenta: C, sorteos: 3, dias: 30, ref: "prueba" }],
      ["campanas-devolver", { cuenta: C, evento: "evento-1", ref: "prueba" }],
      ["piloto-cambiar", { cuenta: C, accion: "sumar" }],
    ] as const) {
      expect(await m.admin.atender(accion, datos), accion).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    }
    expect(m.compras.sumarPiloto(C, T)).toEqual({ ok: false, motivo: "cuenta" });
  });

  it("los cupones, la bienvenida, las altas a mano, las campañas y los derechos, con una C: lanzan sin escribir", () => {
    const m = montarAltas();
    const base = { usuario: "usr_c" };
    expect(() => m.altas.canjear({ huella: "a".repeat(64), ...base, cuenta: C }, T)).toThrow("canje-cuenta");
    expect(() => m.altas.darBienvenida({ ...base, cuenta: C, sorteos: 3, dias: 60, pausada: false, activar: () => true, regalar: () => null }, T)).toThrow("bienvenida-cuenta");
    expect(() => m.altas.admitirAMano({ cuenta: C, sorteos: 1, dias: 1, ref: "x", abierta: false, techoAltas: 10, techoSorteos: 10 }, T)).toThrow("alta-cuenta");
    expect(() => m.altas.admitirOrganizadora({ cuenta: C, evento: "evento-1", sorteos: 1, dias: 1, topeDia: 10, abierta: false }, T)).toThrow("organizadora-cuenta");
    expect(() => m.altas.devolverOrganizadora({ cuenta: C, evento: "evento-1", ref: "x" }, T)).toThrow("devolver-cuenta");
    expect(() => m.altas.darAMano({ cuenta: C, sorteos: 1, dias: 1, ref: "x", techoSorteos: 10 }, T)).toThrow("dar-cuenta");
    expect(() => m.cupos.otorgar({ usuario: "usr_c", cuenta: C, origen: "admin", ref: "admin:x", sorteos: 1, dias: 1 }, T)).toThrow("derecho-cuenta");
    expect(() => m.cupos.atar("usr_c", C, T)).toThrow("atar-forma");
    for (const t of ["altas", "derechos", "canjes", "cuenta_app"]) expect(m.sql.exec(`SELECT COUNT(*) AS n FROM ${t}`).toArray(), t).toEqual([{ n: 0 }]);
  });

  it("el alta de quien ganó con una C: 400 forma cuenta, y su registro lanza", async () => {
    const m = montarAltas({ ALTAS_PREMIO: "1" });
    const altasPremio = new AltasPorPremio(m.sql, m.cupos);
    const puerta = new PuertaAltas({
      cfg: m.cfg,
      cupos: m.cupos,
      altas: m.altas,
      pollar: m.pollar,
      cuponSecreto: SECRETO_CUPON,
      red: m.red,
      reloj: m.hora,
      altasPremio,
      cuentaPatrocinadora: Keypair.random().publicKey(),
      leerSorteo: async () => null,
    });
    expect(await puerta.atender("premio", { token: tokenDe("usr_org"), ip: "190.129.1.1", cuerpo: { sorteo: "5", puesto: 1, cuenta: C } })).toEqual({ estado: 400, cuerpo: { motivo: "forma", detalle: "cuenta" } });
    const g = Keypair.random().publicKey();
    expect(() =>
      altasPremio.admitir({ contrato: "CX", sorteo: "5", puesto: 1, cuenta: C, organizador: g, sello: "s".repeat(64), ganadores: 3 } as never, T, { altasPremioDia: 10 }, () => null),
    ).toThrow("alta-premio-forma");
  });

  it("la lectura de los pagos de una C no se hace, y la configuración no toma una C por cuenta del piloto ni por sorteadora", async () => {
    let pedidos = 0;
    expect(await leerPagos(async () => (pedidos++, new Response("{}")), C, null)).toEqual({ ok: false });
    expect(pedidos).toBe(0);
    const cfg = leerConfig({ RED: "mainnet", ALTAS: "1", COMPRAS_QR: "1", COMPRAS_QR_PILOTO: C, CUENTA_SORTEADORA: C, SORTEO_SERVIDOR: "1" });
    expect(cfg.comprasQrPiloto.has(C)).toBe(false);
    expect(cfg.faltaAltas).toContain("compras-qr-piloto");
    expect(cfg.cuentaSorteadora).toBeNull();
    expect(cfg.sorteoServidor).toBe(false);
  });

  it("una billetera del proveedor que fuera una C no se toma como la cuenta de la persona", async () => {
    const fetch = async () =>
      new Response(
        JSON.stringify({ code: "SERVER_TOKEN_VERIFIED", success: true, content: { userId: "usr_c", applicationId: "app", expiresAt: new Date(T + 3_600_000).toISOString(), network: "mainnet", wallet: { publicKey: C } } }),
        { status: 200 },
      );
    const pollar = new Pollar({ secreto: "sec_mainnet_prueba_inventada_0000000000", appId: "app", fetch, reloj: () => T });
    expect(await pollar.verificar(`tok_${"x".repeat(30)}`)).toMatchObject({ ok: true, usuario: "usr_c", cuenta: null });
  });
});
