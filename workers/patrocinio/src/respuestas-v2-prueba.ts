/**
 * El servicio entero contado como texto: una lista fija de pedidos, con llaves, reloj y red de mentira siempre iguales, y lo que
 * contesta a cada uno, byte por byte, con lo que anota y lo que guarda. Lo usa `respuestas-v2.test.ts` para demostrar que lo de los
 * eventos del contrato v3 no le cambia nada a la v2. No entra en el Worker.
 */
import { Keypair, Networks, nativeToScVal } from "@stellar/stellar-sdk/base";
import { vi } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { armar, recursosDe } from "./armar";
import type { default as Trabajador, Patrocinio } from "./index";
import { sqlDePrueba } from "./sqlite-prueba";

const T0 = Date.UTC(2026, 11, 20, 23, 0, 0);
const deSemilla = (n: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n));
const PATROCINADORA = deSemilla(1);
const LLAVE = deSemilla(2);
const ANA = deSemilla(3);
const NORA = deSemilla(4);
/** Un contrato que no es el de los sorteos de hoy, y un evento cualquiera. */
export const OTRO_CONTRATO = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";
const EVENTO = "ab".repeat(32);
const CLAVE = "o".repeat(40);

export type RedDeLaPrueba = "testnet" | "mainnet";
type Modulo = { default: typeof Trabajador; Patrocinio: typeof Patrocinio };

/**
 * Hace los pedidos y devuelve lo que pasó. `deHoy` es lo de la v2: tiene que dar igual con los eventos prendidos o apagados.
 * `alPreguntar` es lo que pregunta por ellos, y el estado y el exporte: con los eventos apagados, igual que antes de que existieran.
 */
export async function contar(modulo: Modulo, red: RedDeLaPrueba, extra: Record<string, unknown> = {}): Promise<{ deHoy: string; alPreguntar: string }> {
  const { default: trabajador, Patrocinio: Objeto } = modulo;
  const lineas: string[] = [];
  const entraron = new Map<string, "SUCCESS" | "FAILED">();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  const anotar = (...x: unknown[]) => void lineas.push(`  anota ${x.map(String).join(" ")}`);
  vi.spyOn(console, "log").mockImplementation(anotar);
  vi.spyOn(console, "error").mockImplementation(anotar);
  vi.stubGlobal("fetch", async (_url: string | URL, init?: RequestInit) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: { hash?: string; transaction?: string } };
    const contesta: Record<string, unknown> = {
      getLedgerEntries: { entries: null },
      ...(method === "simulateTransaction" ? { simulateTransaction: { minResourceFee: "40000", transactionData: recursosDe(params.transaction as string) } } : {}),
      sendTransaction: { status: "PENDING" },
      getTransaction: { status: entraron.get(params.hash ?? "") ?? "NOT_FOUND" },
    };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: contesta[method] }));
  });

  const sql = sqlDePrueba();
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async () => {},
    },
  };
  const cuentas = [ANA, NORA].map((k) => k.publicKey());
  const env: Record<string, unknown> = {
    RED: red,
    ...(red === "mainnet" ? { ALTAS: "1", POLLAR_APP_ID: "app_x" } : { CUENTAS_PRUEBA: cuentas.join(",") }),
    CUENTA_PATROCINADORA: PATROCINADORA.publicKey(),
    CLAVE_PATROCINADOR: LLAVE.secret(),
    ADMIN_TOKEN: CLAVE,
    MAX_SELLOS_MES: "3",
    ...extra,
  };
  const objeto = new Objeto(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (nombre: string) => nombre, get: () => objeto };
  if (red === "mainnet") {
    const { cupos } = objeto as unknown as { cupos: import("./cupos").Cupos };
    for (const cuenta of cuentas) {
      cupos.admitir(cuenta, "cupon", T0);
      cupos.otorgar({ usuario: `u-${cuenta}`, cuenta, origen: "cupon", ref: `cupon:h:${cuenta}`, sorteos: 3, dias: 60 }, T0);
    }
  }

  const pedir = async (que: string, metodo: string, ruta: string, cuerpo?: unknown, admin = false) => {
    const headers = { Origin: "https://tinkazo.app", "Content-Type": "application/json", "CF-Connecting-IP": `10.0.${red === "mainnet" ? 1 : 0}.7`, ...(admin ? { Authorization: `Bearer ${CLAVE}` } : {}) };
    const r = await trabajador.fetch(new Request(`https://p.tinkazo.app${ruta}`, { method: metodo, headers, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) }), env as never);
    lineas.push(`${que}: ${r.status} ${JSON.stringify([...r.headers].sort())} ${await r.text()}`);
    // Lo que el objeto lanzó sin esperar (la alarma que pide al reservar).
    await new Promise<void>((listo) => setTimeout(listo, 0));
  };
  const contractId = deployments[red].contractId;
  const passphrase = red === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  let lista = 0;
  const tx = (firmante: Keypair, v: Partial<Parameters<typeof armar>[0]> = {}) => armar({ contrato: contractId, firmante, passphrase, hashLista: new Uint8Array(32).fill(++lista), ...v });
  const cupo = (k: Keypair, mas = "") => `/v1/patrocinio/cupo?cuenta=${k.publicKey()}${mas}`;

  await pedir("el cupo", "GET", cupo(ANA));
  await pedir("el cupo sin cuenta", "GET", "/v1/patrocinio/cupo");
  const uno = tx(ANA, { ganadores: 3 });
  await pedir("un sello", "POST", "/v1/patrocinio", { xdr: uno.xdr });
  await pedir("el mismo sello", "POST", "/v1/patrocinio", { xdr: uno.xdr });
  entraron.set(uno.hash, "SUCCESS");
  await pedir("el mismo, ya adentro", "POST", "/v1/patrocinio", { xdr: uno.xdr });
  await pedir("un grabado", "POST", "/v1/patrocinio", { xdr: tx(ANA, { metodo: "draw" }).xdr });
  const muchos = tx(ANA, { ganadores: 60 });
  await pedir("un sello de 60 premios", "POST", "/v1/patrocinio", { xdr: muchos.xdr });
  await pedir("un sello de más", "POST", "/v1/patrocinio", { xdr: tx(ANA).xdr });
  await pedir("otro de más", "POST", "/v1/patrocinio", { xdr: tx(ANA).xdr });
  await pedir("el cupo después", "GET", cupo(ANA, `&hash=${uno.hash}`));
  await pedir("un sello que no entra", "POST", "/v1/patrocinio", { xdr: tx(NORA).xdr });
  await pedir("una cuenta que nadie abrió", "POST", "/v1/patrocinio", { xdr: tx(deSemilla(5)).xdr });
  await pedir("algo que no se entiende", "POST", "/v1/patrocinio", { xdr: "nada" });
  await pedir("sin nada", "POST", "/v1/patrocinio", {});
  await pedir("un método que no va", "POST", "/v1/patrocinio", { xdr: tx(ANA, { metodo: "extend", args: [] }).xdr });
  await pedir("la firma de otra cuenta", "POST", "/v1/patrocinio", { xdr: tx(ANA, { firmaDe: NORA }).xdr });
  await pedir("un pago", "POST", "/v1/patrocinio", { xdr: tx(ANA, { operacion: "pago" }).xdr });
  entraron.set(muchos.hash, "FAILED");
  vi.setSystemTime(new Date(T0 + 20_000));
  await objeto.alarm();
  vi.setSystemTime(new Date(T0 + 3_600_000));
  await objeto.alarm();
  await pedir("el cupo una hora después", "GET", cupo(NORA));
  const deHoy = lineas.splice(0).join("\n");

  await pedir("el cupo, con lo del evento", "GET", cupo(NORA, `&v3=1&evento=${EVENTO}`));
  const abrir = tx(NORA, { contrato: OTRO_CONTRATO, metodo: "open", args: [nativeToScVal(1, { type: "u32" })] });
  await pedir("abrir en otro contrato", "POST", "/v1/patrocinio", { xdr: abrir.xdr });
  await pedir("abrir, con lo que se declara", "POST", "/v1/patrocinio", { xdr: abrir.xdr, evento: { premios: 60, pase: EVENTO } });
  await pedir("un sello de hoy, con lo que se declara", "POST", "/v1/patrocinio", { xdr: tx(NORA).xdr, evento: { premios: 60, pase: EVENTO } });
  await pedir("sumar premios a un evento", "POST", "/v1/patrocinio/evento", { evento: EVENTO, premios: 60, pase: EVENTO });
  await pedir("el estado", "GET", "/v1/patrocinio/estado", undefined, true);
  await pedir("el exporte", "GET", "/v1/patrocinio/exportar", undefined, true);
  return { deHoy, alPreguntar: lineas.join("\n") };
}
