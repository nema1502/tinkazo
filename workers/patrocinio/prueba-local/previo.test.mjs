import { Address, Keypair, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { correrPrevio, leerParaElPrevio, revisarPrevio } from "./previo.mjs";
import { crearRedactor } from "./redactar.mjs";
import { CODIGO_CUENTA, CODIGO_DEL_VERIFICADOR, CONTRATO_DE_PRUEBA, VERIFICADOR_DE_PRUEBA, claveDeCodigo, claveDeInstancia } from "./testnet-llave.mjs";

const RESERVA = 5_000_000n;
const ULTIMO = 6_000_000;
const DIA = 17_280;

const kp = () => Keypair.random();
const P = kp();
const F = kp();
const W = kp();
const D = kp();
const DF = kp();
const S1 = kp();
const S2 = kp();
const WS = kp();
const R = kp();
/** La cuenta propia de la renta. */
const RE = kp();
const prueba = {
  patrocinadora: P.publicKey(),
  fria: F.secret(),
  worker: W.secret(),
  llave: {
    estado: "lista",
    desplegador: { cuenta: D.publicKey(), clave: D.secret(), fria: DF.secret() },
    selladoras: { cuentas: [S1.publicKey(), S2.publicKey()], maestras: [S1.secret(), S2.secret()], clave: WS.secret() },
    sorteadora: { cuenta: R.publicKey(), clave: R.secret() },
    renta: { cuenta: RE.publicKey(), clave: RE.secret(), estado: "lista" },
    referencia: { cuenta: "CA54T2CC533MRCLBWGRGSSGEZIRVPUJBB3BJ75TZZBCI2KULOHHJZXJK", creada: new Date(Date.now() - 86_400_000).toISOString() },
    archivar: { cuenta: "CBPUUKHBI6UZAUC5BNK7BEEJCS54NBPUSIFVC6HTCKPHYZOSOVPFJXVO", creada: new Date().toISOString() },
  },
};

/** Una cuenta como la da Horizon. */
const cuenta = (g, firmantes, [bajo, medio, alto], xlm) => ({
  account_id: g,
  signers: Object.entries(firmantes).map(([key, weight]) => ({ key, weight, type: "ed25519_public_key" })),
  thresholds: { low_threshold: bajo, med_threshold: medio, high_threshold: alto },
  balances: [{ asset_type: "native", balance: xlm }],
  // Cada firmante que no es la llave propia de la cuenta es una subentrada, como lo cuenta Horizon.
  subentry_count: Object.keys(firmantes).filter((k) => k !== g).length,
});
/** Una instancia de contrato con su código, como la da getLedgerEntries. */
const instancia = (contrato, codigo, dias = 30) => ({
  datos: xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: new Address(contrato).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
      val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(codigo, "hex")), storage: null })),
    }),
  ).toXDR("base64"),
  vivaHasta: ULTIMO + Math.round(dias * DIA),
});

function bien() {
  return {
    reserva: RESERVA,
    ultimo: ULTIMO,
    cuentas: {
      patrocinadora: cuenta(P.publicKey(), { [P.publicKey()]: 0, [F.publicKey()]: 2, [W.publicKey()]: 1 }, [1, 2, 2], "9000.0000000"),
      desplegador: cuenta(D.publicKey(), { [D.publicKey()]: 1, [DF.publicKey()]: 2 }, [1, 1, 2], "1.5000000"),
      selladoras: [S1, S2].map((s) => cuenta(s.publicKey(), { [s.publicKey()]: 2, [WS.publicKey()]: 1 }, [1, 1, 2], "1.5000000")),
      sorteadora: cuenta(R.publicKey(), { [R.publicKey()]: 1 }, [0, 0, 0], "2.0000000"),
      renta: cuenta(RE.publicKey(), { [RE.publicKey()]: 1 }, [0, 0, 0], "1.0000000"),
    },
    entradas: {
      codigo: { datos: "AAAABw==", vivaHasta: ULTIMO + 100 * DIA },
      verificador: instancia(VERIFICADOR_DE_PRUEBA, CODIGO_DEL_VERIFICADOR, 120),
      contrato: instancia(CONTRATO_DE_PRUEBA, "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", 60),
      referencia: instancia(prueba.llave.referencia.cuenta, CODIGO_CUENTA, 6),
      archivar: instancia(prueba.llave.archivar.cuenta, CODIGO_CUENTA, 7),
    },
  };
}

describe("el previo de la corrida local", () => {
  it("con todo como lo dejó preparar-testnet.mjs, pasa sin avisos", () => {
    expect(revisarPrevio(bien(), prueba)).toEqual({ ok: true, fallas: [], avisos: [] });
  });

  it.each([
    ["la patrocinadora con la llave del Worker de peso 2", (d) => (d.cuentas.patrocinadora.signers.find((s) => s.key === W.publicKey()).weight = 2), /patrocinadora/],
    ["la patrocinadora con su propia llave prendida", (d) => (d.cuentas.patrocinadora.signers.find((s) => s.key === P.publicKey()).weight = 1), /patrocinadora: firmante de más/],
    ["una selladora con umbrales 0", (d) => (d.cuentas.selladoras[0].thresholds = { low_threshold: 0, med_threshold: 0, high_threshold: 0 }), /selladora 1: umbrales/],
    ["una selladora sin la llave del Worker", (d) => (d.cuentas.selladoras[1].signers = d.cuentas.selladoras[1].signers.filter((s) => s.key !== WS.publicKey())), /selladora 2/],
    ["una selladora con un firmante de más", (d) => d.cuentas.selladoras[0].signers.push({ key: kp().publicKey(), weight: 1 }), /firmante de más/],
    ["el desplegador con otro firmante", (d) => d.cuentas.desplegador.signers.push({ key: kp().publicKey(), weight: 1 }), /desplegador/],
    ["el desplegador sin su firmante frío en la red", (d) => (d.cuentas.desplegador.signers = d.cuentas.desplegador.signers.filter((s) => s.key !== DF.publicKey())), /el desplegador: el firmante/],
    ["el desplegador con la maestra (la llave del Worker) de peso 2", (d) => (d.cuentas.desplegador.signers.find((s) => s.key === D.publicKey()).weight = 2), /el desplegador: el firmante/],
    ["el desplegador con los umbrales de antes", (d) => (d.cuentas.desplegador.thresholds = { low_threshold: 0, med_threshold: 0, high_threshold: 0 }), /el desplegador: umbrales/],
    ["la sorteadora que no existe", (d) => (d.cuentas.sorteadora = null), /sorteadora: no existe/],
    ["sin el código de la cuenta de sellar", (d) => (d.entradas.codigo = null), /código de la cuenta/],
    ["el verificador con otro código", (d) => (d.entradas.verificador = instancia(VERIFICADOR_DE_PRUEBA, "00".repeat(32))), /verificador WebAuthn corre otro código/],
    ["sin el contrato del sorteo", (d) => (d.entradas.contrato = null), /contrato del sorteo/],
    ["la cuenta de referencia con otro código", (d) => (d.entradas.referencia = instancia(prueba.llave.referencia.cuenta, "11".repeat(32))), /referencia corre otro código/],
  ])("falla con %s", (_, cambiar, motivo) => {
    const d = bien();
    cambiar(d);
    const r = revisarPrevio(d, prueba);
    expect(r.ok).toBe(false);
    expect(r.fallas.join(" | ")).toMatch(motivo);
  });

  it("sin las semillas que necesita no se cae: falla diciendo cómo rehacerlo", () => {
    for (const falta of ["worker", "fria"]) {
      const r = revisarPrevio(bien(), { ...prueba, [falta]: undefined });
      expect(r.ok, falta).toBe(false);
      expect(r.fallas.join(), falta).toMatch(/le falta la llave del Worker.*preparar-testnet\.mjs --rehacer/);
    }
    const sinFrio = revisarPrevio(bien(), { ...prueba, llave: { ...prueba.llave, desplegador: { cuenta: D.publicKey(), clave: D.secret() } } });
    expect(sinFrio.fallas.join()).toMatch(/no tiene su firmante frío.*--llave se lo suma/);
    const sinSelladoras = revisarPrevio(bien(), { ...prueba, llave: { ...prueba.llave, selladoras: { ...prueba.llave.selladoras, clave: "no" } } });
    expect(sinSelladoras.fallas.join()).toMatch(/selladoras.*--rehacer-llave/);
  });

  it("lo de la llave a medio crear hace fallar, y la corrida de hoy no lo mira", () => {
    const aMedias = { ...prueba, llave: { ...prueba.llave, estado: "creando" } };
    expect(revisarPrevio(bien(), aMedias).fallas.join()).toMatch(/--llave/);
    expect(revisarPrevio(bien(), aMedias, { conLlave: false }).ok).toBe(true);
  });

  it("avisa sin fallar: saldos por encima de la reserva, vidas cortas y una cuenta de referencia archivada", () => {
    const d = bien();
    d.cuentas.desplegador.balances[0].balance = "5.0000000";
    d.cuentas.selladoras[0].balances[0].balance = "1.5000001";
    d.entradas.referencia = instancia(prueba.llave.referencia.cuenta, CODIGO_CUENTA, 1);
    d.entradas.archivar = null;
    const r = revisarPrevio(d, prueba);
    expect(r.ok).toBe(true);
    const avisos = r.avisos.join(" | ");
    expect(avisos).toMatch(/desplegador tiene 5 XLM, más que su reserva \(1\.5\)/);
    expect(avisos).toMatch(/selladora 1 tiene 1.5000001 XLM/);
    expect(avisos).toMatch(/referencia \(1\.0 días\) vive 1\.0 días más/);
    expect(avisos).toMatch(/archivar.*ya no está viva/);
  });

  it("--hoy mira la patrocinadora y el contrato del sorteo: ni el código de la cuenta ni el verificador", () => {
    const d = bien();
    d.entradas.codigo = null;
    d.entradas.verificador = null;
    expect(revisarPrevio(d, prueba, { conLlave: false })).toEqual({ ok: true, fallas: [], avisos: [] });
    // El contrato del sorteo sí: probar.mjs de hoy sella y sortea en él.
    d.entradas.contrato = null;
    expect(revisarPrevio(d, prueba, { conLlave: false }).fallas.join()).toMatch(/contrato del sorteo/);
  });

  it("--hoy no le pide a la red el código de la cuenta ni el verificador", async () => {
    const pedidas = [];
    const fetchFn = async (url, init) => {
      if (String(url).includes("/accounts/")) return Response.json(bien().cuentas.patrocinadora);
      if (String(url).includes("/ledgers")) return Response.json({ _embedded: { records: [{ base_reserve_in_stroops: 5_000_000 }] } });
      const { params } = JSON.parse(init.body);
      pedidas.push(...params.keys);
      return Response.json({ result: { latestLedger: ULTIMO, entries: [] } });
    };
    await leerParaElPrevio(prueba, { conLlave: false, fetchFn });
    expect(pedidas).toHaveLength(1);
    await leerParaElPrevio(prueba, { conLlave: true, fetchFn });
    expect(pedidas).toHaveLength(1 + 5);
  });

  it("una entrada cuya vida terminó antes del último ledger no está viva, aunque la red todavía la dé", () => {
    for (const k of ["codigo", "verificador", "contrato"]) {
      const d = bien();
      d.entradas[k] = { ...d.entradas[k], vivaHasta: ULTIMO - 1 };
      const r = revisarPrevio(d, prueba);
      expect(r.ok, k).toBe(false);
      expect(r.fallas.join(), k).toMatch(/ya no está viva en la red de prueba: su vida terminó en el ledger/);
      expect(r.avisos.join(), k).not.toMatch(/vive -/);
    }
    // Viva hasta el último ledger todavía es viva (con su aviso de vida corta).
    const d = bien();
    d.entradas.contrato = { ...d.entradas.contrato, vivaHasta: ULTIMO };
    expect(revisarPrevio(d, prueba).ok).toBe(true);
    // Las cuentas de referencia vencidas: el aviso de archivada, nunca una vida negativa.
    const v = bien();
    v.entradas.referencia = { ...v.entradas.referencia, vivaHasta: ULTIMO - DIA };
    const r = revisarPrevio(v, prueba);
    expect(r.ok).toBe(true);
    expect(r.avisos.join(" | ")).toMatch(/la cuenta de referencia \([\d.]+ días\) ya no está viva/);
    expect(r.avisos.join(" | ")).not.toMatch(/vive -/);
  });

  it("falla si la patrocinadora no tiene disponible, sobre su reserva, lo más que puede costar la creación de la corrida", () => {
    // Tres firmantes: dos subentradas, así que su reserva es de cuatro reservas base (2 XLM). El tope de una creación, 0,22 XLM.
    const justo = bien();
    justo.cuentas.patrocinadora.balances[0].balance = "2.2200000";
    expect(revisarPrevio(justo, prueba).ok).toBe(true);
    const corta = bien();
    corta.cuentas.patrocinadora.balances[0].balance = "2.2199999";
    const r = revisarPrevio(corta, prueba);
    expect(r.ok).toBe(false);
    expect(r.fallas.join(" | ")).toMatch(/la patrocinadora tiene 0\.2199999 XLM disponibles sobre su reserva \(2 XLM\), y la creación de la corrida puede costar hasta 0\.22 XLM/);
    // La corrida de hoy no crea nada: no lo mira.
    expect(revisarPrevio(corta, prueba, { conLlave: false }).fallas).toEqual([]);
  });

  it("avisa también un saldo por debajo de la reserva, sin frenar: lo que firman lo paga la patrocinadora", () => {
    const d = bien();
    d.cuentas.desplegador.balances[0].balance = "1.4000000";
    d.cuentas.selladoras[1].balances[0].balance = "1.4999999";
    const r = revisarPrevio(d, prueba);
    expect(r.ok).toBe(true);
    const avisos = r.avisos.join(" | ");
    expect(avisos).toMatch(/el desplegador tiene 1\.4 XLM, menos que su reserva \(1\.5\)/);
    expect(avisos).toMatch(/la selladora 2 tiene 1\.4999999 XLM, menos que su reserva/);
    // Exactamente la reserva: ni de más ni de menos.
    expect(revisarPrevio(bien(), prueba).avisos).toEqual([]);
  });

  it("sin la cuenta propia de la renta, avisa sin frenar (crear y sellar no la necesitan); con otros firmantes, frena", () => {
    const sinRenta = { ...prueba, llave: { ...prueba.llave, renta: undefined } };
    const r = revisarPrevio(bien(), sinRenta);
    expect(r.ok).toBe(true);
    expect(r.avisos).toEqual(["no hay cuenta de la renta: node workers/patrocinio/preparar-testnet.mjs --llave la crea"]);
    const d = bien();
    d.cuentas.renta = cuenta(RE.publicKey(), { [RE.publicKey()]: 1, [kp().publicKey()]: 1 }, [0, 0, 0], "1.5000000");
    const otra = revisarPrevio(d, prueba);
    expect(otra.ok).toBe(false);
    expect(otra.fallas.join(" | ")).toMatch(/la cuenta de la renta/);
  });
});

describe("lo que imprime el previo, tapado", () => {
  it("también sus fallas y sus avisos, no solo los errores de lectura", async () => {
    const d = bien();
    // Una falla que trae un valor (el código que corre el verificador) y un aviso que trae otro (el saldo).
    const otroCodigo = "cd".repeat(32);
    d.entradas.verificador = instancia(VERIFICADOR_DE_PRUEBA, otroCodigo, 120);
    d.cuentas.patrocinadora.balances[0].balance = "12.3456789";
    const porCuenta = new Map([
      [P.publicKey(), d.cuentas.patrocinadora],
      [D.publicKey(), d.cuentas.desplegador],
      [S1.publicKey(), d.cuentas.selladoras[0]],
      [S2.publicKey(), d.cuentas.selladoras[1]],
      [R.publicKey(), d.cuentas.sorteadora],
      [RE.publicKey(), d.cuentas.renta],
    ]);
    const porClave = new Map([
      [claveDeCodigo(CODIGO_CUENTA), d.entradas.codigo],
      [claveDeInstancia(VERIFICADOR_DE_PRUEBA), d.entradas.verificador],
      [claveDeInstancia(CONTRATO_DE_PRUEBA), d.entradas.contrato],
      [claveDeInstancia(prueba.llave.referencia.cuenta), d.entradas.referencia],
      [claveDeInstancia(prueba.llave.archivar.cuenta), d.entradas.archivar],
    ]);
    const fetchFn = async (url, init) => {
      const u = String(url);
      if (u.includes("/accounts/")) return Response.json(porCuenta.get(u.split("/accounts/")[1]));
      if (u.includes("/ledgers")) return Response.json({ _embedded: { records: [{ base_reserve_in_stroops: Number(RESERVA) }] } });
      const { params } = JSON.parse(init.body);
      const entries = params.keys.filter((k) => porClave.get(k)).map((k) => ({ key: k, xdr: porClave.get(k).datos, liveUntilLedgerSeq: porClave.get(k).vivaHasta }));
      return Response.json({ result: { latestLedger: ULTIMO, entries } });
    };
    const lineas = [];
    const codigo = await correrPrevio(prueba, { conLlave: true, fetchFn, escribir: (t) => lineas.push(t), redactor: crearRedactor([otroCodigo, "12.3456789"]) });
    const texto = lineas.join("\n");
    expect(codigo).toBe(2);
    expect(texto).toMatch(/previo FALLA  el verificador WebAuthn corre otro código: \[secreto\]/);
    expect(texto).toMatch(/previo aviso  la patrocinadora tiene \[secreto\] XLM/);
    expect(texto).not.toContain(otroCodigo);
    expect(texto).not.toContain("12.3456789");
  });
});
