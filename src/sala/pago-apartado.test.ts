import { readFileSync } from "node:fs";
import { Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USDC_MAINNET, USDC_TESTNET } from "../stellar/pagos";
import { costosDelPortero } from "../stellar/costos-config";
import { VIDA_DEL_PAGO_S } from "../stellar/pagos-regla";
import { leerElCosto } from "../stellar/retiro-config";
import { armarEnvio } from "../ui/mandar-usdc";
import { USDC_DE_LA_RED, leerPagoArmado } from "../../workers/sala/src/pago-armado";
import { CAMBIOS_POR_HORA, CAMBIOS_POR_MINUTO, VIDA_DE_UN_PAGO_MS } from "../../workers/sala/src/premios";
import { miPremio } from "../campana/cuenta-del-premio";
import type { PagoDePrueba } from "./cadena-de-prueba";
import { apartarPremio, comprobarPremio, descartarCuenta, premioMandado } from "./campana-premios";
import { SERVICIO, llaveDe, montarPremios } from "./mundo-premios";
import { AHORA, GANO, ORGANIZA, OTRO_PREMIO, PREMIO, S, V1, montarEnLaRed } from "./mundo-premios-red";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));
const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

const COSTO = 5_000_000n;
type Costos = Record<"COSTO_RETIRO" | "COSTO_PREMIO" | "COSTO_RETIRO_ANTES", string>;
/**
 * ¿El portero acepta, en cada forma, el costo que tiene la sala? Con los tres bien escritos en los dos, y el de antes de la sala es el
 * mismo del portero: con otro, la sala abriría eventos pagados de menos o pediría de más, y el portero no tomaría esos pagos.
 */
function deAcuerdo(portero: Costos, sala: Costos): boolean {
  const mal = [portero, sala].some((c) => Object.values(c).some((v) => v !== "" && leerElCosto(v).tipo !== "valido"));
  const acepta = costosDelPortero(portero);
  const tiene = costosDelPortero({ ...sala, COSTO_RETIRO_ANTES: "" });
  const [suAntes, elDeLaSala] = [portero, sala].map((c) => enStroops(c.COSTO_RETIRO_ANTES));
  if (elDeLaSala !== null && elDeLaSala !== suAntes) return false;
  return !mal && (["retiro", "premio"] as const).every((f) => tiene[f].length === 1 && acepta[f].includes(tiene[f][0] as bigint));
}
const enStroops = (x: string): bigint | null => {
  const l = leerElCosto(x);
  return l.tipo === "valido" ? l.stroops : null;
};
const nueva = (): string => Keypair.random().publicKey();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("el pago que se le manda a la sala al apartar un premio (issue 804)", () => {
  it("lee el que arma la ventana de Mandar, con su costo y su nota", async () => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    const c = await montarEnLaRed(lectura);
    const costo = { stroops: 5_000_000n, destino: nueva() };
    // La ventana arma con el reloj del aparato, que acá es el de la prueba.
    const sobre = await armarEnvio({ red: "mainnet", origen: ORGANIZA, destino: GANO, monto: PREMIO + costo.stroops, nota: { tipo: "ninguna" }, costo }, "700");
    const tx = Buffer.from(TransactionBuilder.fromXDR(sobre, Networks.PUBLIC).hash()).toString("hex");
    expect(await apartarPremio(c.delPanel, 0, { destino: GANO, tx, quien: V1, cuenta: null, sobre }, c.dep)).toBe("ok");
    c.bloqueA(400);
    expect(await comprobarPremio(c.delPanel, 0, tx, c.dep)).toEqual({ como: "no-salio" });
  });

  it("uno que no es el pago de ese premio no se aparta", async () => {
    const c = await montarEnLaRed(lectura);
    const bueno = c.armar();
    const otro = nueva();
    const malos: Record<string, PagoDePrueba> = {
      "otra huella": { ...bueno, tx: "ab".repeat(32) },
      "otro destino": c.armar({ destino: otro }),
      "otro monto": c.armar({ llega: OTRO_PREMIO }),
      "dos pagos al destino": c.armar({ costo: GANO }),
      "otro premio en el lugar del costo": c.armar({ costo: otro, cuesta: OTRO_PREMIO }),
      "un costo de más": c.armar({ cuesta: 5_000_001n }),
      "de la cuenta que recibe": c.armar({ origen: GANO }),
      "otra moneda": c.armar({ emisor: otro }),
      "otra red": c.armar({ passphrase: Networks.TESTNET }),
      "sin hora límite": c.armar({ vence: 0 }),
      "tres pagos": c.armar({ demas: (b, activo) => void b.addOperation(Operation.payment({ destination: otro, asset: activo, amount: "1.0000000" })) }),
      "otra operación": c.armar({ costo: null, demas: (b) => void b.addOperation(Operation.bumpSequence({ bumpTo: "900" })) }),
      "un pago desde otra cuenta": c.armar({
        costo: null,
        demas: (b, activo) => void b.addOperation(Operation.payment({ destination: otro, asset: activo, amount: "1.0000000", source: otro })),
      }),
      "un pago en otra cosa": c.armar({ costo: null, demas: (b) => void b.addOperation(Operation.payment({ destination: otro, asset: Asset.native(), amount: "1.0000000" })) }),
      "no se lee": { ...bueno, sobre: "AAAA" },
    };
    for (const [nombre, p] of Object.entries(malos)) {
      expect(await c.apartar(p), nombre).toBe("sobre");
      expect(await c.estado(), nombre).toBe("libre");
    }
    expect(await c.apartar(bueno)).toBe("ok");
    // El del segundo puesto es por otro monto.
    await premioMandado(c.delPanel, 0, bueno.tx, c.dep);
    expect(await c.apartar(c.armar({ vence: S + 241 }), { puesto: 1 })).toBe("sobre");
    expect(await c.apartar(c.armar({ llega: OTRO_PREMIO }), { puesto: 1 })).toBe("ok");
  });

  it("el monto se compara como número: el archivo de la campaña puede traerlo con ceros adelante", async () => {
    const c = await montarEnLaRed(lectura);
    const p = c.armar();
    expect(leerPagoArmado(p.sobre, "mainnet", GANO, `00${PREMIO}`, COSTO)?.tx).toBe(p.tx);
    expect(leerPagoArmado(p.sobre, "mainnet", GANO, `${PREMIO}0`, COSTO)).toBeNull();
    expect(leerPagoArmado(p.sobre, "mainnet", GANO, "", COSTO)).toBeNull();
  });

  it("el costo que la sala acepta es el que cobra el portero: con otro número no se podría mandar ningún premio", () => {
    const leer = (cual: string): Costos => {
      const toml = readFileSync(`workers/${cual}/wrangler.toml`, "utf8");
      const [retiro, premio, antes] = ["COSTO_RETIRO", "COSTO_PREMIO", "COSTO_RETIRO_ANTES"].map((v) => {
        const valores = [...toml.matchAll(new RegExp(`^${v} = "([^"]*)"`, "gm"))].map((m) => m[1] ?? "");
        expect(valores, `${cual} ${v}`).toHaveLength(1);
        return valores[0] ?? "";
      });
      return { COSTO_RETIRO: retiro ?? "", COSTO_PREMIO: premio ?? "", COSTO_RETIRO_ANTES: antes ?? "" };
    };
    expect(deAcuerdo(leer("patrocinio"), leer("sala"))).toBe(true);
  });

  it("mientras dura un cambio la sala puede tener el costo de antes o el nuevo, y sin el de antes vuelve a valer uno solo", () => {
    const de = (COSTO_RETIRO: string, COSTO_PREMIO = "", COSTO_RETIRO_ANTES = ""): Costos => ({ COSTO_RETIRO, COSTO_PREMIO, COSTO_RETIRO_ANTES });
    const cambio = de("0.30", "1.20", "0.50");
    expect(deAcuerdo(de("0.50"), de("0.50"))).toBe(true);
    expect(deAcuerdo(cambio, de("0.50"))).toBe(true);
    expect(deAcuerdo(cambio, cambio)).toBe(true);
    expect(deAcuerdo(cambio, de("0.40", "1.20", "0.50"))).toBe(false);
    expect(deAcuerdo(cambio, de("0.30", "0.80", "0.50"))).toBe(false);
    // Al terminar, la sala saca el de antes primero y el portero último: nunca queda escrito solo en la sala.
    expect(deAcuerdo(cambio, de("0.30", "1.20"))).toBe(true);
    expect(deAcuerdo(de("0.30", "1.20"), cambio)).toBe(false);
    // Un número bien escrito pero equivocado, en cualquiera de los dos, no pasa.
    for (const otro of ["0.05", "5.0"]) {
      expect(deAcuerdo(de("0.30", "1.20", otro), cambio), otro).toBe(false);
      expect(deAcuerdo(cambio, de("0.30", "1.20", otro)), otro).toBe(false);
    }
    expect(deAcuerdo(cambio, de("0.30", "1.20", "0.5"))).toBe(true);
    expect(deAcuerdo(de("0.30", "1.20"), de("0.50"))).toBe(false);
    // Uno mal escrito no pasa en ninguno de los dos.
    expect(deAcuerdo(de("0.30", "1.20", "0,50"), de("0.30", "1.20"))).toBe(false);
    expect(deAcuerdo(de("0.30", "1.20"), de("0.30", "1.20", "9"))).toBe(false);
  });

  it("se aparta un premio con lo que cuesta mandarlo, exacto, y mientras dura un cambio también con el costo de antes", async () => {
    const DEL_CAMBIO = { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "0.50" };
    const c = await montarEnLaRed(lectura, DEL_CAMBIO);
    // El costo de mandar no abre lugar para otro premio: ni uno del medio, ni un decimal de más.
    for (const cuesta of [5_000_001n, 11_999_999n, 12_000_001n]) expect(await c.apartar(c.armar({ cuesta })), String(cuesta)).toBe("sobre");
    expect(await c.apartar(c.armar({ cuesta: 12_000_000n }))).toBe("ok");
    const antes = await montarEnLaRed(lectura, DEL_CAMBIO);
    expect(await antes.apartar(antes.armar({ cuesta: 5_000_000n }))).toBe("ok");
    const queda = await montarEnLaRed(lectura, { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20" });
    expect(await queda.apartar(queda.armar({ cuesta: 12_000_000n }))).toBe("ok");
    // Una sala que todavía no cambió no conoce el nuevo: la ventana de Mandar pasa sola al de antes.
    const vieja = await montarEnLaRed(lectura);
    expect(await vieja.apartar(vieja.armar({ cuesta: 12_000_000n }))).toBe("sobre");
    expect(await vieja.apartar(vieja.armar({ cuesta: 5_000_000n }))).toBe("ok");
    const d = await montarEnLaRed(lectura, { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20" });
    expect(await d.apartar(d.armar({ cuesta: 5_000_000n }))).toBe("sobre");
    expect(await d.apartar(d.armar({ cuesta: 3_000_000n }))).toBe("ok");
  });

  it("si la sala no tiene escrito el costo, un premio con el de siempre se aparta igual", async () => {
    const c = await montarEnLaRed(lectura, { COSTO_RETIRO: "" });
    expect(await c.apartar(c.armar({ cuesta: 50_000_001n }))).toBe("sobre");
    expect(await c.apartar(c.armar())).toBe("ok");
  });

  it("con el reloj del aparato corrido lo dice y no se aparta: el pago nacería vencido, o viviría de más", async () => {
    const c = await montarEnLaRed(lectura);
    for (const vence of [S - 360, S, S + VIDA_DE_UN_PAGO_MS / 1000 + 1]) {
      expect(await c.apartar(c.armar({ vence })), String(vence)).toBe("reloj");
      expect(await c.estado()).toBe("libre");
    }
    // Un minuto de diferencia se acepta.
    expect(await c.apartar(c.armar({ vence: S + 300 }))).toBe("ok");
  });

  it("el aparato puede estar adelantado hasta dos minutos, o atrasado hasta casi cuatro (docs/operacion.md)", async () => {
    const c = await montarEnLaRed(lectura);
    for (const [corrido, dice] of [[121, "reloj"], [-VIDA_DEL_PAGO_S, "reloj"], [120, "ok"]] as const) {
      expect(await c.apartar(c.armar({ vence: S + VIDA_DEL_PAGO_S + corrido })), String(corrido)).toBe(dice);
    }
    const d = await montarEnLaRed(lectura);
    expect(await d.apartar(d.armar({ vence: S + VIDA_DEL_PAGO_S - 239 }))).toBe("ok");
  });

  it("la moneda de cada red es la del sitio, y en la de prueba también se lee", async () => {
    expect(USDC_DE_LA_RED).toEqual({ mainnet: USDC_MAINNET.issuer, testnet: USDC_TESTNET.issuer });
    const c = await montarEnLaRed(lectura, {}, "testnet");
    expect(await c.apartar(c.armar({ emisor: USDC_TESTNET.issuer, passphrase: Networks.TESTNET }))).toBe("ok");
  });
});

describe("cuántas veces se puede cambiar la cuenta donde llega el premio (issue 804)", () => {
  it("pocas por minuto: la que sigue contesta cuánto esperar, y la última que se guardó sigue valiendo", async () => {
    const c = await montarPremios(AHORA, lectura);
    const [una, otra] = (await c.sortear()) as [string, string];
    let ultima = "";
    for (let i = 0; i < CAMBIOS_POR_MINUTO; i++) {
      ultima = nueva();
      vi.setSystemTime(AHORA + i * 1000);
      expect(await c.dejar(una, ultima)).toBe("ok");
    }
    const r = await c.pedir("/campana/cuenta", { llave: llaveDe(c.lineas.indexOf(una) + 1), cuenta: nueva() }, {});
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "muchos-cambios" });
    // La primera de las que cuentan deja de contar al minuto.
    const espera = 60 - (CAMBIOS_POR_MINUTO - 1);
    expect(r.headers.get("Retry-After")).toBe(String(espera));
    expect(await c.mirar(una, nueva())).toEqual({ esperaS: espera });
    // Mirar, o dejar la misma, no es un cambio. Y a la otra persona no la toca.
    expect(await c.mirar(una)).toMatchObject({ cuenta: ultima });
    expect(await c.dejar(una, ultima)).toBe("ok");
    expect(await c.dejar(otra, nueva())).toBe("ok");
    vi.setSystemTime(AHORA + 60_000);
    expect(await c.dejar(una, nueva())).toBe("ok");
  });

  it("pocas por hora, aunque se hagan despacio", async () => {
    const c = await montarPremios(AHORA, lectura);
    const [una] = (await c.sortear()) as [string];
    for (let i = 0; i < CAMBIOS_POR_HORA; i++) {
      vi.setSystemTime(AHORA + i * 61_000);
      expect(await c.dejar(una, nueva()), String(i)).toBe("ok");
    }
    vi.setSystemTime(AHORA + CAMBIOS_POR_HORA * 61_000);
    expect(await c.mirar(una, nueva())).toEqual({ esperaS: 3600 - CAMBIOS_POR_HORA * 61 });
    vi.setSystemTime(AHORA + 3_600_000);
    expect(await c.dejar(una, nueva())).toBe("ok");
  });

  it("si quien organiza descarta la cuenta, quien ganó deja otra enseguida, y a los demás no les cambia nada", async () => {
    const c = await montarPremios(AHORA, lectura);
    const [una, otra] = (await c.sortear()) as [string, string];
    let mala = "";
    for (let i = 0; i < CAMBIOS_POR_MINUTO; i++) {
      mala = nueva();
      expect(await c.dejar(una, mala)).toBe("ok");
      expect(await c.dejar(otra, nueva())).toBe("ok");
    }
    // Descartar una que ya no es no reinicia nada.
    expect(await descartarCuenta(c.delPanel, 0, nueva(), c.dep)).toBe("cambio");
    expect(await c.dejar(una, nueva())).toBe("espera");
    expect(await descartarCuenta(c.delPanel, 0, mala, c.dep)).toBe("ok");
    expect(await c.dejar(una, nueva())).toBe("ok");
    expect(await c.dejar(otra, nueva())).toBe("espera");
  });

  it("con el premio en camino dice eso, y no que espere", async () => {
    const c = await montarPremios(AHORA, lectura);
    const [una] = (await c.sortear()) as [string];
    let ultima = "";
    for (let i = 0; i < CAMBIOS_POR_MINUTO; i++) {
      ultima = nueva();
      await c.dejar(una, ultima);
    }
    expect(await apartarPremio(c.delPanel, 0, { destino: ultima, tx: "a1".repeat(32), quien: V1, cuenta: ultima }, c.dep)).toBe("ok");
    expect(await c.dejar(una, nueva())).toBe("en-camino");
  });

  it("si no se puede leer cuánto esperar, es un minuto", async () => {
    const r = await miPremio(SERVICIO, "AbCd1234", llaveDe(1), nueva(), async () => Response.json({ error: "muchos-cambios" }, { status: 429 }));
    expect(r).toEqual({ esperaS: 60 });
  });
});
