// Lo del ensayo del contrato v3 que se puede probar sin una red: que las noches se preparen sin perder nada, que lo que se lee de un
// sobre sea lo que se mandó, que un ensayo a medias no dé verde, y que el flujo de GitHub no pida de más. Lo demás se prueba en la red:
// la parte al-reves de scripts/ensayo-v3.mjs lo corre con algo mal, y tiene que dar rojo.
import { readFileSync } from "node:fs";
import { Account, Keypair, Networks, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLI_DEL_V3 } from "../huella-v3.mjs";
import { huellaDe } from "../prevuelo.mjs";
import { conUnByteCambiado } from "./al-reves.mjs";
import { leerArgumentos, llamadaDelSobre } from "./comprobar.mjs";
import { bajar } from "./despliegue.mjs";
import { VUELTA, bloqueDelSalto } from "./durable.mjs";
import { nombreDelError } from "./evento.mjs";
import { comprobarHoras } from "./horas.mjs";
import { EVENTOS, NOCHES, NO_ENTRAN_HOY, claveQueSirve, comoElArchivo, conQuienGano, leerNoches, listaDe, papelesDe, pasoDe, recorrer, rondasDe } from "./noches.mjs";
import { PARTES, loQueFalta } from "./partes.mjs";
import { FRASE, IMAGEN } from "./red.mjs";
import * as S from "./referencia.ts";
import { hastaQue } from "./util.mjs";

const noches = leerNoches();
const noche = (archivo) => noches.find((n) => n.archivo === archivo);
const copia = (x) => JSON.parse(JSON.stringify(x));
const { beacons } = JSON.parse(readFileSync("docs/vectors-v3.json", "utf8"));
/** Las firmas de verdad que hay en los casos: alcanzan para las noches que no llevan números de ensayo. */
const firmas = new Map(beacons.map((b) => [b.round, Uint8Array.from(Buffer.from(b.signature_uncompressed, "hex"))]));
const cuentasFijas = { organizadora: 11, aparato: 12, ajena: 13 };
const cuentaDe = (evento) => {
  const papeles = papelesDe(evento);
  return (g) => ({ id: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, cuentasFijas[papeles.get(g)])) });
};

describe("las noches, preparadas para una red de verdad", () => {
  it("están todas, y las que no entran a la hora de hoy existen", () => {
    expect(noches).toHaveLength(NOCHES);
    expect(noches.flatMap((n) => n.eventos)).toHaveLength(EVENTOS);
    for (const n of Object.keys(NO_ENTRAN_HOY)) expect(noche(n)).toBeDefined();
    expect(() => leerNoches({ solo: ["no-esta"] })).toThrow(/no-esta/);
  });

  it("ningún paso se pierde, y cada número de ensayo pasa a ser grabar esa tanda", () => {
    for (const evento of noches.flatMap((n) => n.eventos)) {
      const pasos = evento.steps.map(pasoDe);
      expect(pasos).toHaveLength(evento.steps.length);
      evento.steps.forEach((s, i) => {
        if (s.trial) expect([pasos[i].metodo, pasos[i].crudo]).toEqual(["draw", { batch: s.trial.batch, time: s.trial.time }]);
        expect(pasos[i].espera).toBe(s.expect);
      });
    }
  });

  it.each(["charla", "feria", "institucion", "noche-que-sale-mal", "participaciones", "nombre-corregido-tarde", "sigue-el-celular", "sin-internet", "sin-suplentes"])(
    "%s da con otras cuentas lo mismo que el archivo, menos quién gana",
    (archivo) => {
      const [evento] = noche(archivo).eventos;
      expect(rondasDe(evento).filter((r) => !firmas.has(r))).toEqual([]);
      const { da, clave } = claveQueSirve({ S, archivo, evento, cuenta: cuentaDe(evento), firmas });
      expect(da).toHaveLength(evento.steps.length);
      expect(clave).toMatch(/^[0-9a-f]{64}$/);
      if (archivo === "participaciones") expect(listaDe(evento)[da.find((r) => r.selected).selected[0]]).toBe("Nora Rojas (2/3)");
      if (archivo === "nombre-corregido-tarde") expect(da.find((r) => r.selected).selected).toEqual([0]);
    },
  );

  it("una noche que espera otra cosa no se da por buena", () => {
    const [evento] = noche("sigue-el-celular").eventos;
    const datos = { S, archivo: "sigue-el-celular", cuenta: cuentaDe(evento), firmas, clave: evento.steps[0].open.key };
    expect(recorrer({ ...datos, evento })).not.toBeNull();
    const cambios = [
      (e) => (e.steps.find((s) => s.expect.error).expect = { error: "WrongBatch", code: 13 }),
      (e) => (e.steps.find((s) => s.expect.error).expect = { ok: true, round: 1, count: 30, commitment: "", eligible: 1 }),
      (e) => e.steps[0].expect.first.eligible++,
      (e) => e.steps[0].expect.first.round++,
      (e) => (e.steps.find((s) => s.seal && s.expect.ok).expect = { error: "NotOperator", code: 11 }),
    ];
    for (const cambiar of cambios) {
      const otra = copia(evento);
      cambiar(otra);
      expect(recorrer({ ...datos, evento: otra }), String(cambiar)).toBeNull();
    }
  });

  it("un paso que falla tiene que fallar con ese error y ese número", () => {
    const paso = { metodo: "seal", espera: { error: "NotOperator", code: 11 } };
    expect(comoElArchivo(paso, { ok: false, error: "NotOperator", code: 11 })).toBe(true);
    expect(comoElArchivo(paso, { ok: false, error: "WrongBatch", code: 13 })).toBe(false);
    expect(comoElArchivo(paso, { ok: true })).toBe(false);
  });

  it("a la hora de hoy, el pedido siguiente se arma con quien ganó", () => {
    const [evento] = noche("participaciones").eventos;
    const lista = listaDe(evento);
    const paso = evento.steps.map(pasoDe).find((p) => p.metodo === "seal");
    expect(conQuienGano("participaciones", paso, 9, lista, S).crudo.retire).toEqual([7, 8]);
    expect(conQuienGano("participaciones", paso, 2, lista, S).crudo.retire).toEqual([]);
    expect(conQuienGano("nombre-corregido-tarde", paso, 4, lista, S).crudo.retire).toEqual([4]);
    expect(conQuienGano("charla", paso, 4, lista, S)).toBe(paso);
  });
});

describe("un ensayo a medias no da verde", () => {
  const completo = () => noches.flatMap(({ archivo, eventos }) => eventos.map((e) => ({ archivo, pasos: e.steps.length, fallaron: e.steps.filter((s) => !s.expect.ok).length })));

  it("con todo hecho no falta nada", () => expect(loQueFalta(noches, completo())).toEqual([]));

  it("se nota un evento de menos, un paso de menos y uno que no falló", () => {
    expect(loQueFalta(noches, completo().slice(1)).join()).toMatch(/44 eventos de 45/);
    const [primero, ...demas] = completo();
    expect(loQueFalta(noches, [{ ...primero, pasos: primero.pasos - 1 }, ...demas])).toHaveLength(1);
    const todos = completo();
    todos.find((r) => r.fallaron > 0).fallaron--;
    expect(loQueFalta(noches, todos)).toHaveLength(1);
  });
});

describe("lo que se lee de un sobre es lo que se mandó", () => {
  const par = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 7));
  const contrato = StrKey.encodeContract(Buffer.alloc(32, 9));
  const id = "ab".repeat(32);
  const sobreDe = (op) => new TransactionBuilder(new Account(par.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(0).build().toXDR();
  const tanda = { addCount: 12, addHash: id, retire: [1, 5], absent: [0], prizes: 2, alternates: 1, pool: "everyone", when: { now: 30 }, program: "cd".repeat(32), meta: "Ñandú" };
  const llamadas = {
    open: { organizer: par.publicKey(), key: id, devices: [par.publicKey()], flags: 3, maxBatches: 0, notBefore: 5n, endsAt: 9_007_199_254_740_993n, tailDays: 7, listLock: { hash: id, count: 12 }, terms: "00".repeat(32), meta: "", first: tanda, validUntil: 10n },
    seal: { by: par.publicKey(), batch: 2, ...tanda, when: { at: 32_254_977n }, validUntil: 10n, prevSignature: firmas.values().next().value },
    draw: { batch: 1, signature: firmas.values().next().value },
    close: { by: par.publicKey(), openedAt: 7n, batches: 2, absent: [1] },
  };

  it.each(Object.keys(llamadas))("%s", (metodo) => {
    const args = llamadas[metodo];
    const op = Operation.invokeContractFunction({ contract: contrato, function: metodo, args: S.argumentosDe({ metodo, id, args }) });
    const leida = llamadaDelSobre(sobreDe(op), Networks.TESTNET);
    expect(leida.metodo).toBe(metodo);
    expect(S.leer("cuenta", leida.contrato)).toBe(contrato);
    const { id: suyo, ...demas } = leerArgumentos(S, metodo, leida.args);
    expect(demas).toEqual(args);
    if (metodo !== "open") expect(suyo).toBe(id);
  });

  it("un sobre que no llama a un contrato corta, y un argumento que no se entiende también", () => {
    expect(() => llamadaDelSobre(sobreDe(Operation.bumpSequence({ bumpTo: "9" })), Networks.TESTNET)).toThrow(/no es una llamada/);
    const args = S.argumentosDe({ metodo: "draw", id, args: llamadas.draw });
    expect(() => leerArgumentos(S, "draw", [args[1], args[0], args[2]])).toThrow(/no se entiende/);
    expect(() => leerArgumentos(S, "otra", args)).toThrow(/no es de un evento/);
  });
});

describe("la hora de los bloques", () => {
  const T = 1_789_568_265n;
  const mirar = (ms, ronda, hora = Number(T)) =>
    comprobarHoras({ S, cadena: { milisegundos: async () => ({ segundos: T, ms }) }, filas: [{ evento: "una", ronda, margen: 30, bloque: 5, hora }, { evento: "un cierre", ronda: null, margen: null }] });

  it("cuenta cuándo redondear habría dado otra ronda, y nota una que no es", async () => {
    const buena = Number(S.onDemandRound(T, 30));
    expect(await mirar(T * 1000n + 999n, buena)).toMatchObject({ tandas: 1, desde500: 1, problemas: [] });
    expect(await mirar(T * 1000n + 499n, buena)).toMatchObject({ desde500: 0, dariaOtra: 0, problemas: [] });
    expect((await mirar(T * 1000n, buena + 1)).problemas).toHaveLength(1);
    expect((await mirar(T * 1000n + 1000n, buena)).problemas.length).toBeGreaterThan(0);
  });
});

describe("el salto de la clave durable", () => {
  it.each([[45, 120_996], [64, 131_136], [130, 262_274], [500, 501]])("del bloque %i pasa el %i, y queda en el mismo lugar de la vuelta", (quieto, pasar) => {
    const bloque = bloqueDelSalto(quieto, pasar);
    expect(bloque).toBeGreaterThan(pasar);
    expect((bloque - quieto - 1) % VUELTA).toBe(0);
  });
});

describe("el archivo y los errores", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("un archivo del release con un bit cambiado no se usa", async () => {
    const bueno = Buffer.from("un archivo cualquiera");
    vi.stubGlobal("fetch", async () => new Response(bueno));
    const pedido = { url: "https://example.org/a.wasm", sha256: huellaDe(bueno), bytes: bueno.length };
    expect(await bajar(pedido)).toEqual(bueno);
    await expect(bajar(pedido, { alBajar: conUnByteCambiado })).rejects.toThrow(/no es el escrito en el repositorio/);
  });

  it("nombra el error del contrato, el del permiso repetido y el que no es suyo", () => {
    expect(nombreDelError(S, "HostError: Error(Contract, #13)\n\nEvent log")).toBe("WrongBatch");
    expect(nombreDelError(S, "HostError: Error(Auth, ExistingValue)")).toBe("AutorizacionRepetida");
    expect(nombreDelError(S, "HostError: Error(Storage, ExceededLimit)")).toBe("Error(Storage, ExceededLimit)");
  });

  it("una espera que no llega dice qué esperaba, y una que no tiene arreglo no espera", async () => {
    await expect(hastaQue("que pasara algo", async () => null, { tope: 5, pausa: 1 })).rejects.toThrow(/que pasara algo/);
    let veces = 0;
    const definitivo = async () => {
      veces++;
      throw Object.assign(new Error("se acabó"), { definitivo: true });
    };
    await expect(hastaQue("algo", definitivo, { tope: 60_000, pausa: 1 })).rejects.toThrow("se acabó");
    expect(veces).toBe(1);
  });
});

describe("la red y su flujo", () => {
  const flujo = readFileSync(".github/workflows/ensayo-v3.yml", "utf8").replace(/\r/g, "");

  it("la imagen va por su huella, con la frase de la red de prueba", () => {
    expect(IMAGEN).toMatch(/^stellar\/quickstart@sha256:[0-9a-f]{64}$/);
    expect(FRASE).toBe(Networks.TESTNET);
  });

  it("corre todas las partes, con la herramienta de la versión del despliegue y las acciones por su SHA", () => {
    expect(/parte: \[([^\]]+)\]/.exec(flujo)[1].split(", ").sort()).toEqual(Object.keys(PARTES).sort());
    expect(flujo).toContain(`version: v${CLI_DEL_V3}`);
    const acciones = [...flujo.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(acciones.length).toBeGreaterThan(3);
    expect(acciones.filter((a) => !/@[0-9a-f]{40}$/.test(a))).toEqual([]);
  });

  it("no pide secretos ni permisos de escritura", () => {
    const codigo = flujo.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    expect(codigo).not.toMatch(/secrets\.|: write|pull_request_target/);
    expect(codigo).toMatch(/\npermissions:\n {2}contents: read\n {2}attestations: read\n\n/);
  });
});
