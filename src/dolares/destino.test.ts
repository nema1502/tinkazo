import { Keypair, MuxedAccount, Account, xdr } from "@stellar/stellar-sdk/base";
import { beforeEach, describe, expect, it } from "vitest";
import { comunDe, contratoDe, Mundo } from "./ayuda-de-pruebas";
import { conMayusculas, contarNotas, deQuienParece, leerLoPegado, mirarDestino } from "./destino";
import type { Fuentes } from "./leer";
import { DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD } from "./redes";

const RED = DOLARES_DE_PRUEBA, CIRCLE = "https://circle.example.org";
const ANA = contratoDe("ana"), NORA = comunDe("nora"), CODIGO = "c5".repeat(32);
// Los ejemplos de la propia regla de las mayúsculas (EIP-55).
const BASE = ["0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359", "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB", "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb"];

describe("lo que pegó la persona", () => {
  it("una cuenta de Stellar, aunque venga con espacios, saltos o letras que no se ven", () => {
    for (const t of [NORA, `  ${NORA}\n`, `${NORA.slice(0, 20)} ${NORA.slice(20)}`, `\u200b${NORA}\ufeff`, NORA.toLowerCase()]) expect(leerLoPegado(t)).toEqual({ tipo: "stellar", cuenta: NORA });
    expect(leerLoPegado(ANA)).toEqual({ tipo: "stellar", cuenta: ANA });
  });

  it.each(BASE)("la de Base %s, con su control en las mayúsculas", (a) => {
    expect(conMayusculas(a.toLowerCase())).toBe(a);
    expect(leerLoPegado(a)).toEqual({ tipo: "base", direccion: a, control: true });
    // Sin control queda como vino: así la compara la persona con la de su casa de cambio.
    for (const otra of [a.toLowerCase(), `0x${a.slice(2).toUpperCase()}`]) expect(leerLoPegado(otra)).toEqual({ tipo: "base", direccion: otra, control: false });
  });

  it("una letra cambiada en la de Base no pasa", () => {
    const a = BASE[0] as string;
    let malas = 0;
    for (let i = 2; i < a.length; i++) {
      const c = a[i] as string, otra = c === "1" ? "2" : "1";
      if (leerLoPegado(a.slice(0, i) + otra + a.slice(i + 1)).tipo === "mal-copiada") malas++;
    }
    // El control es de quince bits en promedio: las cuarenta caen.
    expect(malas).toBe(40);
  });

  it.each<[string, string, string]>([
    ["nada", "  \n ", "vacio"],
    ["una de Stellar a la que le falta una letra", NORA.slice(0, -1), "mal-copiada"],
    ["una de Stellar con una letra cambiada", `${NORA.slice(0, 30)}${NORA[30] === "A" ? "B" : "A"}${NORA.slice(31)}`, "mal-copiada"],
    ["una de Base a la que le sobra una letra", `${BASE[0]}a`, "mal-copiada"],
    ["la dirección cero", `0x${"0".repeat(40)}`, "no-es"],
    ["la de una casa de cambio con el número adentro", new MuxedAccount(new Account(NORA, "0"), "482915007").accountId(), "con-numero"],
    ["una clave secreta", Keypair.random().secret(), "secreta"],
    ["una clave secreta mal copiada", `${Keypair.random().secret().slice(0, -1)}A`, "secreta"],
    ["las palabras para recuperar una cuenta", "uva casa perro luna mesa silla agua pan sol rio nube flor", "secreta"],
    ["un correo", "ana@example.org", "no-es"],
    ["una dirección de otra red", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "no-es"],
    ["un enlace con una cuenta adentro", `https://example.org/?a=${NORA}`, "no-es"],
    ["una palabra que empieza con G", "GRACIAS", "no-es"],
  ])("%s", (_, t, tipo) => expect(leerLoPegado(t).tipo).toBe(tipo));
});

/**
 * Cómo eran los últimos pagos de dos cuentas de casas de cambio en la red de verdad, el 2 de enero de 2027: páginas de Horizon de cien, del más nuevo
 * al más viejo. Va solo la forma, sin datos de nadie. Una raya es algo que no entró, un punto es un pago sin nota, la v uno con la nota vacía, y cada
 * otra letra es una nota.
 */
const MUCHAS_NOTAS_REPETIDAS = [
  "-a-v.va-.va-a-a-.v---vv-----------a-.v---va.-v------a-.-v-------ba-v----a-c---------va---a--a--a-a--",
  "va-a-a.-v----c--c---c-a---a---c--c.--v-a----a-a-.-v--------------v---va-a-a--vaca-.--v--------------",
  ".-v--v------v-a-a-----v-------a---a-a-a-a-a--a-a-a--a-a--a-a-a-a.-v-a--a--c-a---a-a-a-a-v-----------",
  "---.-v-c--a------a-a-a-a-a-a-a-a-aa---va---ac.--va------------v--.-v--a---a-a----v.a-vv-------v-----",
  ".-v----v--a-a.-v-----v.-va-------a.-v-----------------a-a-a-a-a.-v-a-c-a-a--v---c-a--a-a-a-a-a--a-c-",
  "a-a--a--a-.c-v-----------c.--va-a-a-a-a-a-a-a--a-a-a-a--a-aa--a-a-a-a-a-a-a-d-d-d-.-v--a----a-----v-",
  "-----a--a--a-v------a---a-------a--a-a-a---a-a--a--va--a-a-a-a---a-a----a.-v-------a--a--a--a-a-a-a-",
  "a-a--a-a-a-a-a-a-a-a-a-a-a-a-a-a-a-a-a--a-a-a-aa--a-a-a-a-a-a--a--c.-va-a-a-a----a--a---a-a-a--a-a-a",
];
const CASI_TODO_SALE = [
  "----------------------------------------------------------------------------------------------------",
  "--.----------------------------------.-----------a.--.--..--....--a.....-....-...----------a..a.....",
];
/** Dos cuentas comunes, del mismo día y con las mismas letras: todo lo que recibieron es polvo de XLM (0,0000001) con una nota de propaganda. */
const PROPAGANDA = ["aaaaaaaaabbbbbbcccccccddddddeefeeeffffffffggggggggggg", "ababbaaaaaaaaaaa"];

describe("si los puede recibir", () => {
  let mundo: Mundo, f: Fuentes;
  const mirar = (a: string, monto = 200_000_000n) => mirarDestino(f, { desde: ANA, a, monto, codigo: CODIGO });
  const USDC = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: RED.emisor };
  const XLM = { asset_type: "native", asset_code: undefined, asset_issuer: undefined };
  const pago = (memo: string | null, mas: Record<string, unknown> = {}) => ({ type: "payment", to: NORA, from: comunDe("otra"), ...USDC, amount: "5.0000000", transaction: memo === null ? { memo_type: "none" } : { memo_type: "text", memo }, ...mas });

  const deForma = (forma: string, mas: Record<string, unknown> = {}) => Array.from(forma, (c) => (c === "-" ? { type: "payment", to: comunDe("otra"), from: NORA } : pago(c === "." ? null : c === "v" ? "" : `nota-${c}`, mas)));

  beforeEach(() => {
    mundo = new Mundo(RED, CIRCLE);
    mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n } });
    // Una persona: le llegaron algunos pagos, y ninguno con nota.
    mundo.pagos.set(NORA, Array.from({ length: 6 }, () => pago(null)));
    f = { red: RED, circle: CIRCLE, fetch: mundo.fetch, topeMs: 40, pausaMs: 1, pacienciaMs: 1 };
  });

  it("una cuenta que acepta dólares, sirve", async () => expect(await mirar(NORA)).toEqual({ estado: "sirve" }));

  it("una que no existe, no", async () => expect(await mirar(comunDe("nadie"))).toEqual({ estado: "no-existe" }));

  it.each([
    ["no acepta dólares", undefined],
    ["los tiene trabados", { saldo: 0n, limite: 1n << 62n, autorizada: false }],
    ["ya no le entran", { saldo: 900_000_000n, limite: 1_000_000_000n }],
    ["ya no le entran, por lo que prometió comprar", { saldo: 0n, limite: 1_000_000_000n, prometido: 900_000_000n }],
  ])("una que %s, tampoco", async (_, linea) => {
    mundo.comunes.set(NORA, { numero: 1n, ...(linea ? { linea } : {}) });
    expect(await mirar(NORA)).toEqual({ estado: "no-los-recibe" });
  });

  it("si avisa que pide nota, es de una casa", async () => {
    mundo.comunes.set(NORA, { numero: 1n, linea: { saldo: 0n, limite: 1n << 62n }, avisaNota: true });
    expect(await mirar(NORA)).toEqual({ estado: "de-una-casa" });
  });

  it("si no avisa y recibe con varias notas, lo parece, aunque se repitan", async () => {
    for (const notas of [["101", "102", "103", null, null], ["101", "101", "101", null, null, null]]) {
      for (const moneda of [{}, { ...XLM, amount: "0.0100000" }]) {
        mundo.pagos.set(NORA, notas.map((n) => pago(n, moneda)));
        expect(await mirar(NORA)).toEqual({ estado: "parece-de-una-casa" });
      }
    }
  });

  it("la propaganda no la hace una casa, y tampoco deja decir que es de una persona", async () => {
    expect(PROPAGANDA.map((p) => p.length)).toEqual([53, 16]);
    for (const forma of PROPAGANDA) {
      const polvo = deForma(forma, { ...XLM, amount: "0.0000001" });
      mundo.pagos.set(NORA, polvo);
      expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
      // Con pagos de verdad en el medio, lo mismo: una casa también recibe propaganda.
      mundo.pagos.set(NORA, [...polvo, ...Array.from({ length: 9 }, () => pago(null))]);
      expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
    }
  });

  it.each<[string, Record<string, unknown>]>([
    ["polvo de dólares", { amount: "0.0099999" }],
    ["otra moneda", { asset_code: "PREMIO", amount: "500.0000000" }],
    ["un USDC que no es de quien lo emite", { asset_issuer: comunDe("trucho") }],
    ["algo sin monto", { amount: undefined }],
  ])("%s no cuenta: ni con nota hace una casa, ni sin nota hace una persona", async (_, mas) => {
    mundo.pagos.set(NORA, Array.from({ length: 8 }, () => pago("gratis", mas)));
    expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
    mundo.pagos.set(NORA, Array.from({ length: 8 }, () => pago(null, mas)));
    expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
  });

  it("una casa de verdad se reconoce en cada una de sus páginas", async () => {
    expect(MUCHAS_NOTAS_REPETIDAS.map((p) => p.length)).toEqual(Array(8).fill(100));
    for (const pagina of MUCHAS_NOTAS_REPETIDAS) {
      mundo.pagos.set(NORA, deForma(pagina));
      expect(await mirar(NORA)).toEqual({ estado: "parece-de-una-casa" });
    }
  });

  it("otra que casi no recibe a la vista no pasa por una persona: se mira más atrás y, si no alcanza, se dice que no se sabe", async () => {
    mundo.pagos.set(NORA, deForma(CASI_TODO_SALE.join("")));
    expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
    expect(mundo.pedidos.filter((p) => p.includes("/payments?"))).toHaveLength(3);
    // Más atrás sí se ve: la segunda página la delata.
    mundo.pagos.set(NORA, deForma(`${"-".repeat(100)}${MUCHAS_NOTAS_REPETIDAS[1]}`));
    expect(await mirar(NORA)).toEqual({ estado: "parece-de-una-casa" });
  });

  it("con pocos pagos a la vista, o con alguna nota, no se dice que es de una persona", async () => {
    for (const notas of [[], [null, null, null, null], [...Array<null>(20).fill(null), "101"]]) {
      mundo.pagos.set(NORA, notas.map((n) => pago(n)));
      expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
    }
  });

  it("una casa conocida se frena sin preguntarle a nadie", async () => {
    const { casas } = DOLARES_DE_VERDAD;
    expect(casas.length).toBeGreaterThan(40);
    expect(new Set(casas).size).toBe(casas.length);
    for (const a of casas) {
      expect(leerLoPegado(a), a).toEqual({ tipo: "stellar", cuenta: a });
      expect(await mirarDestino({ ...f, red: DOLARES_DE_VERDAD }, { desde: ANA, a, monto: 1n, codigo: CODIGO })).toEqual({ estado: "de-una-casa" });
    }
    expect(mundo.pedidos).toEqual([]);
  });

  it("los premios de Tinkazo llevan nota y no la hacen una casa", async () => {
    mundo.pagos.set(NORA, Array.from({ length: 9 }, (_, i) => pago(`tk:premio:${i}:0`)));
    expect(await mirar(NORA)).toEqual({ estado: "sirve" });
  });

  it("sin Horizon no se sabe de quién es, y se dice", async () => {
    mundo.sinHorizon = true;
    expect(await mirar(NORA)).toEqual({ estado: "sirve-sin-saber-de-quien" });
  });

  it("nunca a la misma cuenta, a quien emite el dólar ni a los contratos", async () => {
    for (const a of [ANA, RED.emisor, RED.dolar, RED.puente]) expect(await mirar(a)).toEqual({ estado: "no-vale" });
    expect(mundo.pedidos).toEqual([]);
  });

  it("a otra cuenta que se abre con la huella, sí. A un contrato cualquiera, no", async () => {
    const [beto, rara] = [contratoDe("beto"), contratoDe("rara")];
    mundo.cuentas.set(beto, { codigo: CODIGO, reglas: new Map([[0, [xdr.ScVal.scvVoid()]]]) });
    mundo.cuentas.set(rara, { codigo: "ab".repeat(32), reglas: new Map() });
    expect(await mirar(beto)).toEqual({ estado: "sirve" });
    expect(await mirar(rara)).toEqual({ estado: "no-vale" });
    expect(await mirar(contratoDe("nadie"))).toEqual({ estado: "no-existe" });
  });

  it("con un servidor caído alcanza el otro, y con los dos no se sabe", async () => {
    mundo.servidores = [{ caido: true }, {}];
    expect(await mirar(NORA)).toEqual({ estado: "sirve" });
    mundo.servidores = [{ caido: true }, { caido: true }];
    expect(await mirar(NORA)).toEqual({ estado: "no-se-sabe" });
    expect(await mirar(contratoDe("beto"))).toEqual({ estado: "no-se-sabe" });
  });

  it("un no de uno solo, con el otro callado, es no saber", async () => {
    mundo.servidores = [{ caido: true }, {}];
    expect(await mirar(comunDe("nadie"))).toEqual({ estado: "no-se-sabe" });
    expect(await mirar(contratoDe("nadie"))).toEqual({ estado: "no-se-sabe" });
    delete mundo.comunes.get(NORA)?.linea;
    expect(await mirar(NORA)).toEqual({ estado: "no-se-sabe" });
  });

  it("si uno dice que una dirección pegada es de las nuestras y el otro ve otra cosa, no pasa", async () => {
    const rara = contratoDe("rara");
    mundo.cuentas.set(rara, { codigo: "ab".repeat(32), reglas: new Map() });
    mundo.servidores = [{ cuentas: new Map([[rara, { codigo: CODIGO, reglas: new Map() }]]) }, {}];
    expect(await mirar(rara)).toEqual({ estado: "no-se-sabe" });
    mundo.servidores = [{ caido: true }, {}];
    expect(await mirar(rara)).toEqual({ estado: "no-se-sabe" });
  });

  it("contar las notas mira solo los pagos que entraron", () => {
    const pagina = { _embedded: { records: [pago("1"), pago("2"), pago("2"), pago("3", { to: comunDe("otra") }), pago("4", { from: NORA }), pago("5", { type: "invoke_host_function" }), pago(""), pago("6", { ...XLM, amount: "0.0000001" }), pago(null, { asset_code: "PREMIO" })] } };
    expect(contarNotas(pagina, NORA, RED.emisor)).toEqual({ recibio: 4, conNota: 3, otrasNotas: 1 });
    for (const mala of [null, {}, { _embedded: {} }, []]) expect(contarNotas(mala, NORA, RED.emisor)).toBeNull();
  });

  it.each<[number, number, string, number?]>([
    [5, 3, "casa"],
    [35, 17, "casa"],
    [12, 3, "casa"],
    [13, 3, "no-se-sabe"],
    [2, 2, "no-se-sabe"],
    [33, 4, "no-se-sabe"],
    [0, 0, "no-se-sabe"],
    [4, 0, "no-se-sabe"],
    [5, 0, "persona"],
    [5, 0, "no-se-sabe", 1],
    [0, 0, "no-se-sabe", 53],
    [12, 3, "casa", 90],
  ])("de %i pagos, %i con nota: %s", (recibio, conNota, quien, otrasNotas = 0) => expect(deQuienParece({ recibio, conNota, otrasNotas })).toBe(quien));
});
