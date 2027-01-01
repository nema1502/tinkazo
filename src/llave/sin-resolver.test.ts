import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { esCuentaC, esNonce } from "./contrato-portero";
import { marcaPara } from "./dueno";
import { claveDe, type AlmacenLocal } from "./estado";
import { firmandoEnOtraPestana, pendienteDeLaLista, type SelloPendiente } from "./pendiente";
import {
  AHORA_NO_MS,
  MAX_SELLADOS,
  VIDA_DE_LA_MARCA_MS,
  VIDA_DE_LOS_SELLADOS_MS,
  VIDA_DEL_PENDIENTE_MS,
  ahoraNoVigente,
  anotarAhoraNo,
  anotarMisCuentas,
  anotarSelladoConLlave,
  borrarLaPerdida,
  claveDeAhoraNo,
  claveDeLaMarca,
  claveDeLaPerdida,
  llavePerdidaEnEsteAparato,
  VIDA_DE_LA_PERDIDA_MS,
  claveDeLosSellados,
  claveDeLasCuentas,
  claveDeMisSorteos,
  claveDelPendiente,
  esCuentaDeContrato,
  esNonceDeEntrada,
  hayAlgoSinResolver,
  hayCuentaGuardada,
  VIDA_DE_LO_QUE_ATIENDE_MS,
  claveDeLoQueAtiende,
  loQueAtiendeRecordado,
  misCuentas,
  olvidarLasPerdidas,
  recordarLoQueAtiende,
  seSelloConLaLlave,
  selladoConLlave,
} from "./sin-resolver";

/**
 * Lo que la llave dejó en el almacén, leído sin el módulo (paquete F, vuelta 4 de la revisión): la guarda de lo sin resolver
 * cuenta solo las filas que el módulo toma (una fila rara no traba la lista ni salta las guardas del sello), la dirección de
 * contrato se comprueba igual que con el SDK, y los sorteos sellados con la llave se recuerdan por red y por contrato.
 */

const C = StrKey.encodeContract(createHash("sha256").update("sin-resolver:c").digest());
const C2 = StrKey.encodeContract(createHash("sha256").update("sin-resolver:c2").digest());
const OTRA_C = StrKey.encodeContract(createHash("sha256").update("sin-resolver:c3").digest());
/** Dos personas que entran en el mismo navegador: la dirección de la sesión de cada una. */
const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const BETO = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const HUELLA = "ab".repeat(32);
/** Un contrato de sorteos cualquiera. */
const CONTRATO_DE_SORTEOS = StrKey.encodeContract(createHash("sha256").update("sin-resolver:sorteos").digest());
const T0 = 1_800_000_000_000;

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

const sello = (o: Partial<Record<keyof SelloPendiente, unknown>> = {}): Record<string, unknown> => ({ cuenta: C, huella: HUELLA, cantidad: 20, ganadores: 1, meta: "Premio", ronda: 100, nonce: "-5", vence: 2_000, func: "AAAA", auth: "BBBB", desde: T0, ...o });

describe("las cuentas de sellar de este aparato, sin el módulo", () => {
  it("mira la misma clave que el módulo, por red, y sin nada, con la lista vacía o sin almacén dice que no", () => {
    for (const red of ["mainnet", "testnet"] as const) expect(claveDeLasCuentas(red)).toBe(claveDe(red, "cuentas"));
    const a = almacen();
    expect(hayCuentaGuardada("testnet", a, ANA)).toBe(false);
    a.datos.set(claveDe("testnet", "cuentas"), "[]");
    expect(hayCuentaGuardada("testnet", a, ANA)).toBe(false);
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }]));
    expect(hayCuentaGuardada("testnet", a, ANA)).toBe(true);
    expect(hayCuentaGuardada("mainnet", a, ANA)).toBe(false);
    expect(hayCuentaGuardada("testnet", null, ANA)).toBe(false);
  });

  it("la de otra persona, y la de antes que no dice de quién es, son como ninguna", () => {
    const a = almacen();
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }, { cuenta: C }]));
    expect(hayCuentaGuardada("testnet", a, BETO)).toBe(false);
    expect(hayCuentaGuardada("testnet", a, null)).toBe(false);
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C }]));
    expect(hayCuentaGuardada("testnet", a, ANA)).toBe(false);
  });
});

describe("la cuenta de este aparato marcada perdida, al leer el estado (#608)", () => {
  it("saca solo la de quien está adentro que el estado dice perdida, y deja la de otra persona", () => {
    const a = almacen();
    // Cada marca lleva su propia sal: se guardan una vez y se comparan esas mismas.
    const deAna = marcaPara(ANA);
    const otraDeAna = marcaPara(ANA);
    const deBeto = marcaPara(BETO);
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: deAna }, { cuenta: C2, dueno: otraDeAna }, { cuenta: C, dueno: deBeto }]));
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }, { cuenta: C2, estado: "activa" }], a)).toBe(true);
    expect(JSON.parse(a.datos.get(claveDe("testnet", "cuentas")) ?? "[]")).toEqual([{ cuenta: C2, dueno: otraDeAna }, { cuenta: C, dueno: deBeto }]);
    expect(hayCuentaGuardada("testnet", a, BETO)).toBe(true);
  });

  it("con la única cuenta perdida, este aparato queda sin cuenta, y la tecla ya no la cuenta", () => {
    const a = almacen();
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }]));
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }], a)).toBe(true);
    expect(a.datos.has(claveDe("testnet", "cuentas"))).toBe(false);
    expect(hayCuentaGuardada("testnet", a, ANA)).toBe(false);
  });

  it("sin ninguna perdida, con una que el estado también da por activa, sin persona o sin almacén, no toca nada", () => {
    const a = almacen();
    const guardadas = JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }]);
    a.datos.set(claveDe("testnet", "cuentas"), guardadas);
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "activa" }, { cuenta: OTRA_C, estado: "perdida" }], a)).toBe(false);
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }, { cuenta: C, estado: "activa" }], a)).toBe(false);
    expect(olvidarLasPerdidas("testnet", null, [{ cuenta: C, estado: "perdida" }], a)).toBe(false);
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }], null)).toBe(false);
    expect(a.datos.get(claveDe("testnet", "cuentas"))).toBe(guardadas);
    expect(llavePerdidaEnEsteAparato("testnet", ANA, Date.now(), a)).toBe(false);
  });

  it("al recuperar el aparato se borra solo la pérdida de esa persona en esa red", () => {
    const a = almacen();
    const marcas = JSON.stringify([ANA, BETO].map((p) => ({ dueno: marcaPara(p), desde: T0 })));
    for (const red of ["testnet", "mainnet"]) a.datos.set(claveDeLaPerdida(red), marcas);
    borrarLaPerdida("testnet", ANA, a);
    expect(llavePerdidaEnEsteAparato("testnet", ANA, T0, a)).toBe(false);
    expect(llavePerdidaEnEsteAparato("testnet", BETO, T0, a)).toBe(true);
    expect(llavePerdidaEnEsteAparato("mainnet", ANA, T0, a)).toBe(true);
  });

  it("después de olvidarla se sigue sabiendo por qué este aparato no sella, solo para esa persona, hasta que tenga otra cuenta", () => {
    const a = almacen();
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }]));
    expect(llavePerdidaEnEsteAparato("testnet", ANA, Date.now(), a)).toBe(false);
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }], a)).toBe(true);
    // Otra lectura ya no tiene nada que olvidar, pero la marca dice que se perdió.
    expect(olvidarLasPerdidas("testnet", ANA, [{ cuenta: C, estado: "perdida" }], a)).toBe(false);
    expect(llavePerdidaEnEsteAparato("testnet", ANA, Date.now(), a)).toBe(true);
    expect(llavePerdidaEnEsteAparato("testnet", BETO, Date.now(), a)).toBe(false);
    expect(llavePerdidaEnEsteAparato("mainnet", ANA, Date.now(), a)).toBe(false);
    expect(llavePerdidaEnEsteAparato("testnet", ANA, Date.now() + VIDA_DE_LA_PERDIDA_MS + 1, a)).toBe(false);
    // Con el aparato preparado otra vez, ya no.
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C2, dueno: marcaPara(ANA) }]));
    expect(llavePerdidaEnEsteAparato("testnet", ANA, Date.now(), a)).toBe(false);
    // Lo guardado no lleva la dirección de nadie.
    expect(a.datos.get(claveDeLaPerdida("testnet"))).not.toContain(ANA);
  });
});

describe("lo que quedó sin resolver es de quien lo dejó", () => {
  it("el sello guardado y la marca de otra persona no traban a quien está adentro; los de antes, sin marca, sí", () => {
    const a = almacen();
    a.datos.set(claveDelPendiente("testnet"), JSON.stringify([sello({ dueno: marcaPara(ANA) })]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, null, ANA)).toBe(true);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, null, BETO)).toBe(false);
    a.datos.set(claveDelPendiente("testnet"), JSON.stringify([sello()]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, null, BETO)).toBe(true);
    a.datos.delete(claveDelPendiente("testnet"));
    a.datos.set(claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C, huella: HUELLA, desde: T0, pestana: "otra-pestana", dueno: marcaPara(ANA) }]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, null, ANA)).toBe(true);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, null, BETO)).toBe(false);
  });
});

describe("las cuentas de sellar de cada persona", () => {
  it("suma las de este aparato y las que dijo el servicio, cada persona las suyas, sin guardar su dirección", () => {
    const a = almacen();
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C, dueno: marcaPara(ANA) }]));
    expect(misCuentas("testnet", ANA, a)).toEqual({ cuentas: [C], confirmadas: null });
    anotarMisCuentas("testnet", ANA, [C2, "no-es-una-cuenta"], a, T0);
    anotarMisCuentas("testnet", BETO, [OTRA_C], a);
    expect(misCuentas("testnet", ANA, a).cuentas.sort()).toEqual([C, C2].sort());
    expect(misCuentas("testnet", ANA, a).confirmadas).toBe(T0);
    expect(misCuentas("testnet", BETO, a)).toEqual({ cuentas: [OTRA_C], confirmadas: null });
    // Otra cuenta que se suma sin el servicio no cambia cuándo se confirmó.
    anotarMisCuentas("testnet", ANA, [OTRA_C], a);
    expect(misCuentas("testnet", ANA, a).confirmadas).toBe(T0);
    expect([...a.datos.values()].join(" ")).not.toContain(ANA);
    expect(misCuentas("testnet", null, a)).toEqual({ cuentas: [], confirmadas: null });
    expect(misCuentas("mainnet", ANA, a)).toEqual({ cuentas: [], confirmadas: null });
  });
});

describe("un sorteo de la llave se reconoce también por su fila de Mis sorteos", () => {
  const fila = (o: Record<string, unknown>): string => JSON.stringify([{ id: "42", contract: CONTRATO_DE_SORTEOS, organizer: ANA, ...o }]);

  it("por la cuenta de sellar que anotó el sello, o porque quien organiza es una cuenta de contrato", () => {
    const a = almacen();
    expect(seSelloConLaLlave("mainnet", CONTRATO_DE_SORTEOS, "42", T0, a)).toBe(false);
    a.datos.set(claveDeMisSorteos("mainnet"), fila({}));
    expect(seSelloConLaLlave("mainnet", CONTRATO_DE_SORTEOS, "42", T0, a)).toBe(false);
    for (const suya of [{ llave: C }, { organizer: C }]) {
      a.datos.set(claveDeMisSorteos("mainnet"), fila(suya));
      expect(seSelloConLaLlave("mainnet", CONTRATO_DE_SORTEOS, "42", T0, a), JSON.stringify(suya)).toBe(true);
      expect(seSelloConLaLlave("mainnet", CONTRATO_DE_SORTEOS, "43", T0, a)).toBe(false);
      expect(seSelloConLaLlave("mainnet", C, "42", T0, a)).toBe(false);
      expect(seSelloConLaLlave("testnet", CONTRATO_DE_SORTEOS, "42", T0, a)).toBe(false);
    }
  });

  it("y por lo que anotó la llave al sellar, sin ninguna fila", () => {
    const a = almacen();
    anotarSelladoConLlave("mainnet", CONTRATO_DE_SORTEOS, "42", T0, a);
    expect(seSelloConLaLlave("mainnet", CONTRATO_DE_SORTEOS, "42", T0, a)).toBe(true);
  });

  it("la clave de Mis sorteos es la de history.ts", () => {
    expect(readFileSync("src/ui/history.ts", "utf8")).toContain("`tinkazo.history.${network.name}`");
    expect(claveDeMisSorteos("mainnet")).toBe("tinkazo.history.mainnet");
  });
});

describe("la forma de lo guardado, sin el SDK", () => {
  it("una dirección de contrato se comprueba igual que con el SDK: la letra, el largo, la versión y la suma de control", () => {
    const casos: unknown[] = [C, "", "C", 42, null, undefined, C.toLowerCase(), `${C}A`, C.slice(0, 55)];
    for (let i = 0; i < 40; i++) {
      const buena = StrKey.encodeContract(createHash("sha256").update(`c-${i}`).digest());
      casos.push(buena);
      // Una letra cambiada en cada lugar posible (la suma de control ya no da), y la versión de otra cosa.
      const lugar = (i * 7) % 56;
      const otra = buena[lugar] === "A" ? "B" : "A";
      casos.push(`${buena.slice(0, lugar)}${otra}${buena.slice(lugar + 1)}`);
      casos.push(StrKey.encodeEd25519PublicKey(createHash("sha256").update(`g-${i}`).digest()));
      casos.push(`C${StrKey.encodeEd25519PublicKey(createHash("sha256").update(`x-${i}`).digest()).slice(1)}`);
    }
    for (const c of casos) expect(esCuentaDeContrato(c), String(c)).toBe(esCuentaC(c));
    // Y de verdad acepta y rechaza.
    expect(casos.filter((c) => esCuentaDeContrato(c)).length).toBe(41);
  });

  it("el nonce de una entrada, igual que el del contrato con el portero", () => {
    for (const n of ["0", "1", "-1", "9223372036854775807", "-9223372036854775808", "9223372036854775808", "-9223372036854775809", "01", "-0", "1.5", " 1", "", 7, null]) {
      expect(esNonceDeEntrada(n), String(n)).toBe(esNonce(n));
    }
  });
});

describe("lo que quedó sin resolver de una lista", () => {
  it("una fila del sello guardado que el módulo no toma no traba la lista: la guarda y el módulo dicen lo mismo", () => {
    const malas: Array<Record<string, unknown>> = [
      sello({ cuenta: "C" }),
      sello({ cuenta: StrKey.encodeEd25519PublicKey(createHash("sha256").update("g").digest()) }),
      sello({ nonce: "1.5" }),
      sello({ nonce: 5 }),
      sello({ func: undefined }),
      sello({ auth: 7 }),
      sello({ meta: null }),
      sello({ cantidad: -1 }),
      sello({ ganadores: 1.5 }),
      sello({ ronda: "100" }),
      sello({ vence: undefined }),
      sello({ desde: String(T0) }),
      sello({ premio: "x".repeat(2001) }),
      sello({ huella: "AB".repeat(32) }),
      // Lo que dejaban las pruebas de antes: solo la cuenta, la huella, el nonce y la hora.
      { cuenta: "C", huella: HUELLA, nonce: "1", desde: T0 },
    ];
    for (const mala of malas) {
      const a = almacen();
      a.datos.set(claveDelPendiente("testnet"), JSON.stringify([mala]));
      expect(hayAlgoSinResolver("testnet", HUELLA, T0, a), JSON.stringify(mala).slice(0, 80)).toBe(false);
      expect(pendienteDeLaLista("testnet", HUELLA, T0, a)).toBeNull();
    }
    // La buena, sí, en los dos: viva hasta su vida y no después.
    const a = almacen();
    a.datos.set(claveDelPendiente("testnet"), JSON.stringify([sello({ premio: "" })]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS - 1, a)).toBe(true);
    expect(pendienteDeLaLista("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS - 1, a)).not.toBeNull();
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS, a)).toBe(false);
  });

  it("una marca de firmando que el módulo no toma no traba la lista; la de otra pestaña sí, y la propia no", () => {
    const malas = [{ cuenta: "C", huella: HUELLA, desde: T0, pestana: "otra-pestana-1" }, { cuenta: C, huella: 5, desde: T0, pestana: "otra-pestana-1" }, { cuenta: C, huella: HUELLA, desde: -1, pestana: "otra-pestana-1" }];
    for (const mala of malas) {
      const a = almacen();
      a.datos.set(claveDeLaMarca("testnet"), JSON.stringify([mala]));
      expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, "esta-pestana-1"), JSON.stringify(mala)).toBe(false);
      expect(firmandoEnOtraPestana("testnet", null, HUELLA, T0, a, "esta-pestana-1")).toBe(false);
    }
    const a = almacen();
    a.datos.set(claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C, huella: HUELLA, desde: T0, pestana: "otra-pestana-1" }]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DE_LA_MARCA_MS - 1, a, "esta-pestana-1")).toBe(true);
    expect(firmandoEnOtraPestana("testnet", null, HUELLA, T0 + VIDA_DE_LA_MARCA_MS - 1, a, "esta-pestana-1")).toBe(true);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, "otra-pestana-1")).toBe(false);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DE_LA_MARCA_MS, a, "esta-pestana-1")).toBe(false);
  });
});

describe("los sorteos sellados con la llave", () => {
  const CONTRATO = StrKey.encodeContract(createHash("sha256").update("contrato").digest());

  it("se recuerdan por red y por contrato, durante su vida", () => {
    const a = almacen();
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0, a)).toBe(false);
    expect(anotarSelladoConLlave("mainnet", CONTRATO, "42", T0, a)).toBe(true);
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0 + VIDA_DE_LOS_SELLADOS_MS - 1, a)).toBe(true);
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0 + VIDA_DE_LOS_SELLADOS_MS, a)).toBe(false);
    // Otro número, otro contrato u otra red: no.
    expect(selladoConLlave("mainnet", CONTRATO, "43", T0, a)).toBe(false);
    expect(selladoConLlave("mainnet", C, "42", T0, a)).toBe(false);
    expect(selladoConLlave("testnet", CONTRATO, "42", T0, a)).toBe(false);
    expect(a.datos.has(claveDeLosSellados("mainnet"))).toBe(true);
  });

  it("guarda solo los más nuevos, no repite, y sin almacén o con un número raro no anota nada", () => {
    const a = almacen();
    for (let i = 1; i <= MAX_SELLADOS + 5; i++) anotarSelladoConLlave("testnet", CONTRATO, String(i), T0 + i, a);
    anotarSelladoConLlave("testnet", CONTRATO, String(MAX_SELLADOS + 5), T0 + 100, a);
    const lista = JSON.parse(a.datos.get(claveDeLosSellados("testnet")) ?? "[]") as Array<{ id: string }>;
    expect(lista).toHaveLength(MAX_SELLADOS);
    expect(new Set(lista.map((x) => x.id)).size).toBe(MAX_SELLADOS);
    expect(selladoConLlave("testnet", CONTRATO, "1", T0 + 200, a)).toBe(false);
    expect(selladoConLlave("testnet", CONTRATO, String(MAX_SELLADOS + 5), T0 + 200, a)).toBe(true);
    expect(anotarSelladoConLlave("testnet", CONTRATO, "42", T0, null)).toBe(false);
    expect(anotarSelladoConLlave("testnet", CONTRATO, "0", T0, a)).toBe(false);
    expect(anotarSelladoConLlave("testnet", "", "42", T0, a)).toBe(false);
    a.datos.set(claveDeLosSellados("testnet"), "{roto");
    expect(selladoConLlave("testnet", CONTRATO, "42", T0, a)).toBe(false);
  });
});

describe("Ahora no, sin el módulo", () => {
  it("vale 30 días, en su red y solo para quien lo eligió: a las demás personas del navegador se les sigue ofreciendo", () => {
    const a = almacen();
    for (const red of ["mainnet", "testnet"] as const) expect(claveDeAhoraNo(red)).toBe(claveDe(red, "ahora-no"));
    anotarAhoraNo("testnet", T0, ANA, a);
    expect(ahoraNoVigente("testnet", T0 + 1, ANA, a)).toBe(true);
    expect(ahoraNoVigente("testnet", T0 + AHORA_NO_MS - 1, ANA, a)).toBe(true);
    expect(ahoraNoVigente("testnet", T0 + AHORA_NO_MS, ANA, a)).toBe(false);
    expect(ahoraNoVigente("mainnet", T0 + 1, ANA, a)).toBe(false);
    expect(ahoraNoVigente("testnet", T0 + 1, BETO, a)).toBe(false);
    expect(ahoraNoVigente("testnet", T0 + 1, null, a)).toBe(false);
    // Una fecha del futuro (otro reloj) no vale.
    expect(ahoraNoVigente("testnet", T0 - 1000, ANA, a)).toBe(false);
    // La de otra persona no borra la suya, y elegirlo de nuevo cuenta desde ahí.
    anotarAhoraNo("testnet", T0 + 5, BETO, a);
    anotarAhoraNo("testnet", T0 + 10, BETO, a);
    expect(ahoraNoVigente("testnet", T0 + 20, ANA, a)).toBe(true);
    expect(ahoraNoVigente("testnet", T0 + 20, BETO, a)).toBe(true);
    expect(JSON.parse(a.datos.get(claveDeAhoraNo("testnet")) ?? "[]")).toHaveLength(2);
    // Sin la dirección de nadie a la vista, y sin nadie adentro o sin almacén no se anota ni se rompe nada.
    for (const quien of [ANA, BETO]) expect(a.datos.get(claveDeAhoraNo("testnet"))).not.toContain(quien);
    const b = almacen();
    anotarAhoraNo("testnet", T0, null, b);
    expect(b.datos.size).toBe(0);
    expect(() => anotarAhoraNo("testnet", T0, ANA, null)).not.toThrow();
  });
});

describe("lo que el portero atiende con la llave, recordado en la pestaña", () => {
  it("vale 10 minutos y en su red; una fila rara, del futuro o sin almacén no vale", () => {
    const a = almacen();
    recordarLoQueAtiende("mainnet", { cupon: true, venta: false }, T0, a);
    expect(loQueAtiendeRecordado("mainnet", T0 + 1, a)).toEqual({ cupon: true, venta: false });
    expect(loQueAtiendeRecordado("mainnet", T0 + VIDA_DE_LO_QUE_ATIENDE_MS - 1, a)).toEqual({ cupon: true, venta: false });
    expect(loQueAtiendeRecordado("mainnet", T0 + VIDA_DE_LO_QUE_ATIENDE_MS, a)).toBeNull();
    expect(loQueAtiendeRecordado("testnet", T0 + 1, a)).toBeNull();
    expect(loQueAtiendeRecordado("mainnet", T0 - VIDA_DE_LO_QUE_ATIENDE_MS, a)).toBeNull();
    // Solo lo que dijo el portero: ni personas ni cuentas.
    expect(JSON.parse(a.datos.get(claveDeLoQueAtiende("mainnet")) ?? "null")).toEqual({ cupon: true, venta: false, desde: T0 });
    for (const rara of ["{", "[]", JSON.stringify({ cupon: "si", venta: false, desde: T0 }), JSON.stringify({ cupon: true, desde: T0 })]) {
      a.datos.set(claveDeLoQueAtiende("mainnet"), rara);
      expect(loQueAtiendeRecordado("mainnet", T0 + 1, a), rara).toBeNull();
    }
    expect(loQueAtiendeRecordado("mainnet", T0, null)).toBeNull();
    expect(() => recordarLoQueAtiende("mainnet", { cupon: true, venta: true }, T0, null)).not.toThrow();
  });
});
