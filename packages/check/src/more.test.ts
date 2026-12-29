import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../../../src/protocol/canonical";
import { SAMPLE } from "../../../src/ejemplo";
import { decodeProof, encodeFragment, encodeProof, type Proof } from "../../../src/protocol/proof";
import { anclaDe } from "../../../src/protocol/verificacion";
import { sorteoReal } from "../../../src/sitio/paginas/puertas";
import { HORIZON_URLS, RPC_LISTAS } from "../../../src/stellar/config";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { QUICKNET, bytesToHex } from "../../../src/protocol/quicknet";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { Tinkazo } from "../../sdk/src/index";
import type { VerifyStatus } from "../../sdk/src/types";
import { reviewReceipt } from "../../sdk/src/verify";
import recibo from "../../../scripts/lib/noche-v3/recibo-de-una-noche.json";
import { LANGUAGES, type Language } from "./language";
import { look, tell, type Checked, type Found } from "./more";
import { BUTTON_WORDS } from "./button-words";
import * as seals from "../../../src/stellar/seals";
import { repeatedList } from "./repeated";
import { siteLink } from "./site-link";
import { STYLES } from "./styles";
import { PROBLEMS, WORDS } from "./words";

/** Los seis estados contra la red de mentira: qué se mira, qué se tilda y con qué palabras. */

let red: RedDeMentira;
beforeEach(() => {
  red = redDeMentira();
  vi.stubGlobal("fetch", red.fetch);
  vi.spyOn(Date, "now").mockImplementation(red.clock.now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PEOPLE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Nora Vega"];
const seal = async (people = PEOPLE, winners = 2) => (await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock })).seal({ what: "Taller de fotos", people, winners });
const draw = async (people = PEOPLE) => (await seal(people)).draw();
const changed = async (receipt: string, change: (p: Proof) => Proof) => `https://tinkazo.app/verificar.html#${await encodeProof(change(await decodeProof(receipt.slice(receipt.indexOf("#") + 1))))}`;
const noSeal = ({ net: _n, contract: _c, id: _i, stx: _s, dtx: _d, ...rest }: Proof): Proof => ({ ...rest, numWinners: 2 });

/** Con las esperas de verdad y sin esperarlas. */
async function withoutWaiting<T>(work: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    let done = false;
    const p = work().finally(() => (done = true));
    p.catch(() => undefined);
    while (!done) await vi.advanceTimersByTimeAsync(1_000);
    return await p;
  } finally {
    vi.useRealTimers();
  }
}

/** Uno que se pudo leer. */
type Read = Extract<Found, { checked: Checked }>;
const readable = async (receipt: string): Promise<Read> => {
  const found = await look(receipt);
  if (!("checked" in found)) throw new Error(`se tenía que leer: ${found.unreadable}`);
  return found;
};
const but = (found: Read, change: Partial<Checked>): Read => ({ ...found, checked: { ...found.checked, ...change } });

const marks = async (receipt: string): Promise<{ status: string; rows: string }> => {
  const found = await withoutWaiting(() => look(receipt));
  return { status: "checked" in found ? found.checked.status : found.unreadable, rows: tell(found, "es").rows.map((r) => r.mark).join(" ") };
};

describe("los seis estados", () => {
  it("todo coincide: las cuatro tildes, los nombres en su orden y que es de la red de prueba", async () => {
    const result = await draw();
    const found = await look(result.receipt);
    expect(await marks(result.receipt)).toEqual({ status: "valid", rows: "yes yes yes yes" });
    for (const language of LANGUAGES) {
      const told = tell(found, language);
      expect(told.what).toBe("Taller de fotos");
      expect(told.rows[2]!.names).toEqual(result.winners.map((w) => w.name));
      expect(told.title).toMatch(language === "es" ? /de prueba/ : /test/);
    }
    // Nada de lo que se pidió fue a nosotros.
    expect(red.pedidos.map((p) => new URL(p.url).hostname.split(".").slice(-2).join("."))).not.toContain("tinkazo.app");
  });

  it("en la red principal no dice que es de prueba", async () => {
    const found = await readable((await draw()).receipt);
    for (const language of LANGUAGES) expect(JSON.stringify(tell(but(found, { network: "mainnet" }), language))).not.toMatch(/prueba|test/i);
  });

  it("los suplentes van aparte de quienes ganaron", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const result = await (await tinkazo.seal({ what: "Vales", people: PEOPLE, winners: 1, alternates: 2 })).draw();
    const told = tell(await look(result.receipt), "es");
    const row = told.rows[2]!;
    // La página del comprobante no los separa: quién es suplente lo dice el texto que se guardó, y va entero, con el comprobante a mano.
    expect(told.what).toBe(red.sorteos[0]!.meta);
    expect(told.what).toMatch(/^Vales \(.*alternates\)$/);
    expect(BUTTON_WORDS.es.alternates).toContain("según el texto del sorteo");
    expect(told.open!.href).toBe(result.receipt);
    expect(row.names).toEqual(result.winners.map((w) => w.name));
    expect(row.alternates).toEqual(result.alternates.map((w) => w.name));
  });

  it("sin resultado todavía, antes y después de que salga el número: se tilda la lista y que la red la tiene, y nada más", async () => {
    const sealed = await seal();
    expect(await marks(sealed.receipt)).toEqual({ status: "pending", rows: "yes unknown unknown yes" });
    await red.clock.sleep(sealed.drawsAt.getTime() - red.clock.now() + 5_000);
    expect(await marks(sealed.receipt)).toEqual({ status: "pending", rows: "yes unknown unknown yes" });
    expect(tell(await look(sealed.receipt), "es").again).toBe(true);
  });

  it("sin sellar: la cuenta da, y nadie guardó la lista", async () => {
    const receipt = await changed((await draw()).receipt, noSeal);
    expect(await marks(receipt)).toEqual({ status: "not-sealed", rows: "unknown yes yes unknown" });
  });

  it("la red ya no lo tiene: ninguna tilde", async () => {
    const receipt = await changed((await draw()).receipt, ({ stx: _, ...p }) => p);
    red.sorteos[0] = undefined as never;
    expect(await marks(receipt)).toEqual({ status: "not-found", rows: "unknown unknown unknown unknown" });
  });

  it("no se pudo mirar: ninguna tilde, no le echa la culpa a nadie y se puede probar de nuevo", async () => {
    const { receipt } = await draw();
    red.antes = () => 503;
    expect(await marks(receipt)).toEqual({ status: "unreachable", rows: "unknown unknown unknown unknown" });
    const told = tell(await withoutWaiting(() => look(receipt)), "es");
    expect(told.again).toBe(true);
    expect(told.text).toContain("no dice nada malo");
    red.antes = () => undefined;
    expect((await marks(receipt)).status).toBe("valid");
  });

  it("algo no coincide: falla su renglón, los demás quedan sin confirmar y no se nombra a nadie", async () => {
    const { receipt } = await draw();
    const otherList = await changed(receipt, (p) => ({ ...p, names: ["Hugo Vaca", ...p.names.slice(1)] }));
    const found = await look(otherList);
    // Con otra lista la cuenta da otros nombres: fallan los dos renglones.
    expect(await marks(otherList)).toEqual({ status: "invalid", rows: "no unknown no unknown" });
    expect(tell(found, "es").rows.flatMap((r) => r.names ?? [])).toEqual([]);

    const wrongNumber = await changed(receipt, (p) => ({ ...p, signature: "a".repeat(96) }));
    expect((await marks(wrongNumber)).rows).toBe("unknown no unknown unknown");

    const sealed = red.sorteos[0]!;
    sealed.draw = { ...sealed.draw!, winners: [...sealed.draw!.winners].reverse() };
    expect((await marks(receipt)).rows).toBe("unknown unknown no unknown");
  });
});

describe("otro sorteo con la misma lista", () => {
  const again = (change: object = {}) => red.sorteos.push({ ...red.sorteos[0]!, id: red.sorteos.length + 1, draw: undefined, ...change } as never);
  const status = async (receipt: string) => {
    const found = await withoutWaiting(() => readable(receipt));
    return { found, repeated: found.checked.repeated, title: tell(found, "es").title, rows: tell(found, "es").rows.map((r) => r.mark).join(" ") };
  };

  it("de la misma cuenta, antes o después: no dice que todo coincide ni pone las cuatro tildes", async () => {
    const { receipt, winners } = await draw();
    expect((await status(receipt)).repeated).toBe("no");
    again();
    const { found, repeated, title, rows } = await status(receipt);
    expect({ repeated, title, rows }).toEqual({ repeated: "yes", title: "Coincide, y con esta lista hay otro sorteo", rows: "unknown yes yes yes" });
    for (const language of LANGUAGES) {
      const told = tell(found, language);
      expect(told.title).not.toBe(WORDS[language].validTest.title);
      expect(told.rows[0]!.text).toContain(WORDS[language].otherDraw);
      expect(told.rows[2]!.names).toEqual(winners.map((w) => w.name));
      expect(told.rows[3]!.text).toMatch(/prueba|test/);
      expect(told.open!.href).toBe(receipt);
    }
  });

  it("de otra cuenta cuenta el de antes. El de después lo puede hacer cualquiera con la lista a la vista", async () => {
    const other = { count: PEOPLE.length, numWinners: 1, meta: "Otro" };
    const sealed = bytesToHex(listHash(PEOPLE));
    red.sellarAfuera({ ...other, listHash: sealed });
    const second = await draw();
    expect((await status(second.receipt)).repeated).toBe("yes");
    red.sorteos.shift();
    red.sorteos.unshift({ ...red.sorteos[0]!, id: 1, listHash: "0".repeat(64) });
    red.sellarAfuera({ ...other, listHash: sealed });
    expect((await status(second.receipt)).repeated).toBe("no");
  });

  it("también cuando el contrato ya no guarda el sorteo y lo respalda el historial", async () => {
    const { receipt } = await draw();
    // De otro momento: la transacción no trae el número, y dos iguales en todo son el mismo.
    again({ sealedAt: red.sorteos[0]!.sealedAt + 60 });
    red.sorteos[0] = undefined as never;
    const { repeated, rows } = await status(receipt);
    expect({ repeated, rows }).toEqual({ repeated: "yes", rows: "unknown yes yes yes" });
  });

  it("si no se pudo mirar lo dice, no pone las cuatro tildes y se puede probar de nuevo", async () => {
    const { receipt } = await draw();
    // El sorteo se lee, y la búsqueda no contesta: ni el servicio de siempre ni el otro.
    let asked = 0;
    red.antes = (p) => (p.metodo === "getLedgerEntries" && ++asked > 1 ? 503 : undefined);
    const { found, repeated, title, rows } = await status(receipt);
    expect({ repeated, title, rows }).toEqual({ repeated: "not-looked", title: "Coincide, y falta mirar una cosa", rows: "unknown yes yes yes" });
    expect(tell(found, "es").again).toBe(true);
    red.antes = () => undefined;
    expect((await status(receipt)).repeated).toBe("no");
  });

  it("una búsqueda que se queda colgada termina en que no se pudo mirar", async () => {
    const { proof, revision } = await reviewReceipt((await draw()).receipt);
    expect(revision.veredicto).toBe("verde");
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    expect(await repeatedList(proof, revision, 20)).toEqual({ repeated: "not-looked", onlyLatest: false });
  });

  it("con la red lenta la espera, y no pide quién ganó los otros, que no le sirve", async () => {
    const { proof, revision } = await reviewReceipt((await draw()).receipt);
    red.pedidos.length = 0;
    vi.stubGlobal("fetch", async (...a: Parameters<typeof fetch>) => {
      await new Promise((r) => setTimeout(r, 10_000));
      return red.fetch(...a);
    });
    expect(await withoutWaiting(() => repeatedList(proof, revision))).toEqual({ repeated: "no", onlyLatest: false });
    // El lugar y los sorteos.
    expect(red.pedidos).toHaveLength(2);
  });

  it("una respuesta sin nada adentro no es que no haya otro: dice que no se pudo mirar", async () => {
    const { receipt } = await draw();
    // El contrato ya no lo guarda y lo respalda el historial: que no aparezca es lo normal, y por eso el vacío pasaba por un no.
    red.sorteos[0] = undefined as never;
    expect((await status(receipt)).repeated).toBe("no");
    for (const empty of [{}, { result: null }, { result: { entries: [] } }]) {
      let asked = 0;
      vi.stubGlobal("fetch", async (...a: Parameters<typeof fetch>) => {
        const body = String(a[1]?.body ?? "");
        // El registro y el lugar contestan. Los sorteos, no.
        return body.includes("getLedgerEntries") && ++asked > 2 ? Response.json({ jsonrpc: "2.0", id: 1, ...empty }) : red.fetch(...a);
      });
      expect(await status(receipt), JSON.stringify(empty)).toMatchObject({ repeated: "not-looked", rows: "unknown yes yes yes" });
      expect(asked).toBeGreaterThan(2);
    }
  });

  it("si la lectura vino sin el mismo sorteo que se comprobó, falta algo y no dice que no hay otro", async () => {
    const { receipt } = await draw();
    const whole = red.sorteos[0];
    let asked = 0;
    red.antes = (p) => {
      if (p.metodo === "getLedgerEntries" && ++asked > 1) red.sorteos[0] = undefined as never;
    };
    expect((await status(receipt)).repeated).toBe("not-looked");
    red.sorteos[0] = whole!;
  });

  it("con códigos en vez de nombres no se sabe si la misma gente estuvo en otro: no lo da por bueno, y no ofrece probar de nuevo", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const pedido = { what: "Una taza", people: PEOPLE, winners: 1, codes: true };
    await (await tinkazo.seal(pedido)).draw();
    const { receipt, winners } = await (await tinkazo.seal(pedido)).draw();
    const { found, repeated, title, rows } = await status(receipt);
    expect({ repeated, title, rows }).toEqual({ repeated: "coded", title: "Coincide, y hay algo que no se puede saber", rows: "unknown yes yes yes" });
    for (const language of LANGUAGES) {
      const told = tell(found, language);
      expect(told.again).toBe(false);
      expect(told.rows[0]!.text).toContain(WORDS[language].otherCoded);
      expect(told.rows[2]!.names).toEqual(winners.map((w) => w.name));
    }
    // La misma lista de códigos sellada otra vez sí se ve. Y si no se pudo mirar, se puede probar de nuevo.
    red.sorteos.push({ ...red.sorteos[1]!, id: 3, draw: undefined } as never);
    expect((await status(receipt)).repeated).toBe("yes");
    red.sorteos.pop();
    let asked = 0;
    red.antes = (p) => (p.metodo === "getLedgerEntries" && ++asked > 1 ? 503 : undefined);
    expect((await status(receipt)).repeated).toBe("not-looked");
  });

  it("un nombre suelto entre los códigos no alcanza para darlo por bueno", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const { tickets } = await tinkazo.seal({ what: "Una taza", people: PEOPLE, winners: 1, codes: true });
    const { receipt } = await (await tinkazo.seal({ what: "Otra", people: [...tickets!.map((t) => t.code), "Ana Quispe"], winners: 1 })).draw();
    expect(await status(receipt)).toMatchObject({ repeated: "coded", rows: "unknown yes yes yes" });
  });

  it("si lo que se guardó dice que no es el primero, no pone las cuatro tildes aunque no encuentre el otro, igual que la página", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    for (const [what, codes, winners] of [["1 book (draw 3: a book for someone else)", false, { winners: 1 }], ["Un libro (sorteo 3: faltaba gente)", true, { winners: 1, alternates: 1 }]] as const) {
      const { receipt } = await (await tinkazo.seal({ what, people: PEOPLE, codes, ...winners })).draw();
      const { found, repeated, rows } = await status(receipt);
      expect([repeated, rows], what).toEqual(["not-first", "unknown yes yes yes"]);
      for (const language of LANGUAGES) {
        const told = tell(found, language);
        expect([told.title, told.text]).toEqual([WORDS[language].notFirst.title, WORDS[language].notFirst.text(3)]);
        expect(told.rows[0]!.text).toContain(WORDS[language].otherSaid);
      }
    }
    // Si el otro se encuentra, se dice eso. Y si es el primero, nada cambia.
    const { receipt } = await (await tinkazo.seal({ what: "Un termo (sorteo 2: otro premio)", people: PEOPLE.slice(1), winners: 1 })).draw();
    red.sorteos.push({ ...red.sorteos.at(-1)!, id: red.sorteos.length + 1, draw: undefined } as never);
    expect((await status(receipt)).repeated).toBe("yes");
    const primero = await (await tinkazo.seal({ what: "Un vaso (sorteo 1: el primero)", people: ["Eva", "Luz", "Hugo"], winners: 1 })).draw();
    expect((await status(primero.receipt)).repeated).toBe("no");
  });

  it("si no se pudo buscar y lo que se guardó dice que no es el primero, dice las dos cosas y se puede probar de nuevo", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const { receipt } = await (await tinkazo.seal({ what: "Un libro (sorteo 3: faltaba gente)", people: PEOPLE, winners: 1 })).draw();
    let asked = 0;
    red.antes = (p) => (p.metodo === "getLedgerEntries" && ++asked > 1 ? 503 : undefined);
    const { found, repeated, rows } = await status(receipt);
    expect([repeated, rows]).toEqual(["not-looked", "unknown yes yes yes"]);
    for (const language of LANGUAGES) {
      const told = tell(found, language);
      const t = WORDS[language];
      expect([told.title, told.text, told.again]).toEqual([t.repeatedNotLooked.title, `${t.notFirst.text(3)} ${t.repeatedNotLooked.text}`, true]);
      expect(told.rows[0]!.text).toContain(`${t.otherSaid} ${t.otherNotLooked}`);
    }
  });

  it("con el nombre de otra persona en el enlace, o mal escrito, no lo muestra, no pone esa tilde y dice por qué", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const { receipt, winners } = await (await tinkazo.seal({ what: "Una taza", people: PEOPLE, winners: 1, codes: true })).draw();
    for (const [code, opened] of [["name-does-not-match", (o: object[]) => [{ ...o[0], name: "Zoe Otra" }]], ["bad-names", () => "x"]] as const) {
      const otro = await changed(receipt, (p) => ({ ...p, opened: opened(p.opened as object[]) }) as never);
      const { found, rows } = await status(otro);
      expect(rows, code).toBe("unknown yes unknown yes");
      for (const language of LANGUAGES) {
        const told = tell(found, language);
        expect(told.rows[2]!.text).toContain(`${PROBLEMS[code]![language]} ${WORDS[language].asSaved}`);
        expect(told.rows[2]!.names).toEqual([winners[0]!.code]);
        // Sin el enlace, que es texto al azar: esas tres letras pueden salir seguidas.
        expect(JSON.stringify({ ...told, open: told.open?.text })).not.toContain("Zoe");
      }
    }
  });

  it("si hay más de los que se leen, dice hasta dónde miró", async () => {
    const whole = await readable((await draw()).receipt);
    expect(whole.checked.onlyLatest).toBe(false);
    expect(tell(whole, "es").text).not.toContain("más nuevos");
    // Con códigos, o si lo que se guardó dice que no es el primero, también: que no se encontró otro vale solo para esos.
    for (const repeated of ["not-in-latest", "coded", "not-first"] as const) {
      const found = but(whole, { repeated, onlyLatest: true });
      expect(tell(found, "es").text, repeated).toContain("entre los 2000 más nuevos");
      expect(tell(found, "en").text, repeated).toContain("among the latest 2000");
    }
  });

  it("con la lectura cortada lo dice la búsqueda, con nombres, con códigos y si no es el primero", async () => {
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const base = { people: PEOPLE, winners: 1 };
    const casos = [[{ ...base, what: "Una taza" }, "not-in-latest"], [{ ...base, what: "Una taza", codes: true }, "coded"], [{ ...base, what: "Un libro (sorteo 3: faltaba gente)", people: PEOPLE.slice(1) }, "not-first"]] as const;
    for (const [pedido, repeated] of casos) {
      const { receipt } = await (await tinkazo.seal(pedido)).draw();
      const leido = await readable(receipt);
      expect(leido.checked.onlyLatest).toBe(false);
      vi.spyOn(seals, "sealsOf").mockResolvedValueOnce({ raffles: [], truncated: true });
      expect((await readable(receipt)).checked).toMatchObject({ status: "valid", repeated, onlyLatest: true });
    }
  });

  it("la lista de ejemplo del sitio la guarda cualquiera: que se repita no dice nada", async () => {
    const listed = SAMPLE;
    const id = red.sellarAfuera({ listHash: bytesToHex(listHash(listed)), count: listed.length, numWinners: 1, meta: "Demo" });
    red.grabarAfuera(id);
    again();
    const receipt = await linkTo(id, listed);
    const { repeated, rows } = await status(receipt);
    expect({ repeated, rows }).toEqual({ repeated: "sample", rows: "yes yes yes yes" });
  });
});

/** El comprobante de un sorteo que ya está en la red de mentira. */
const linkTo = async (id: number, names: string[]) => {
  const s = red.sorteos[id - 1]!;
  const contract = contratosOficiales("testnet").find((c) => c.vigente)!.contractId;
  return `https://tinkazo.app/verificar.html#${await encodeProof({ v: 2, names, round: s.round, net: "testnet", contract, id: String(id), signature: s.draw!.signature })}`;
};

it("a quien está en la lista con un código en vez de su nombre lo nombra por su lugar", async () => {
  const code = (c: string) => `p1:${c.repeat(25)}a`;
  const names = [code("b"), "Beto Rojas", code("c"), code("d")];
  const id = red.sellarAfuera({ listHash: bytesToHex(listHash(names)), count: 4, numWinners: 4, meta: "Vales" });
  red.grabarAfuera(id);
  const found = await readable(await linkTo(id, names));
  expect(found.checked.status).toBe("valid");
  for (const language of LANGUAGES) {
    const told = tell(found, language);
    expect(JSON.stringify(told.rows)).not.toContain("p1:");
    expect(told.rows[2]!.names).toEqual(red.sorteos[0]!.draw!.winners.map((i) => (i === 1 ? "Beto Rojas" : language === "es" ? `Lugar ${i + 1} de la lista` : `Place ${i + 1} on the list`)));
    expect(told.rows[2]!.text).toContain(WORDS[language].byPlace);
  }
});

describe("un lugar que esta copia no conoce", () => {
  const ELSEWHERE = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";

  it("no confirma nada, no acusa y tampoco tranquiliza: puede ser uno nuevo, o inventado", async () => {
    const receipt = await changed((await draw()).receipt, (p) => ({ ...p, contract: ELSEWHERE }));
    expect(await marks(receipt)).toEqual({ status: "invalid", rows: "unknown unknown unknown unknown" });
    const found = await look(receipt);
    const told = tell(found, "es");
    expect(told.title).toBe("No conozco el lugar donde se guardó");
    expect(told.text).toBe("No pude confirmar este sorteo. No te guíes por esos nombres. Abrilo en tinkazo.app y mirá qué dice.");
    expect(tell(found, "en").text).toMatch(/could not confirm.*Do not go by those names.*tinkazo\.app/);
    expect(told.open!.href).toBe(receipt);
    expect(told.rows.flatMap((r) => r.names ?? [])).toEqual([]);
  });

  it("uno de Tinkazo con la red cambiada no coincide, y lo dice", async () => {
    const { receipt } = await draw();
    const other = contratosOficiales("mainnet")[0]!.contractId;
    for (const change of [{ net: "mainnet" }, { contract: other }]) {
      const moved = await changed(receipt, (p) => ({ ...p, ...change }) as Proof);
      expect(await marks(moved)).toEqual({ status: "invalid", rows: "unknown unknown unknown no" });
      const found = await look(moved);
      for (const language of LANGUAGES) {
        expect(tell(found, language).title).toBe(WORDS[language].invalid.title);
        expect(tell(found, language).rows[3]!.text).toBe(WORDS[language].otherNetwork);
      }
    }
  });

  it("si además algo no da, eso sí se dice", async () => {
    const receipt = await changed((await draw()).receipt, (p) => ({ ...p, contract: ELSEWHERE, signature: "a".repeat(96) }));
    expect((await marks(receipt)).rows).toBe("unknown no unknown no");
    expect(tell(await look(receipt), "es").title).toBe("Algo no coincide");
  });
});

describe("abrirlo en el sitio", () => {
  const ORIGIN = "https://tinkazo.app";

  it("va siempre al sitio, aunque el enlace diga otra dirección, y guarda cómo se cuenta", async () => {
    const code = (await draw()).receipt.split("#")[1]!;
    for (const start of ["", "#", "https://otra.example.org/verificar.html#", "javascript:alert(1)//#", `${ORIGIN}/verificar.html?otra=1&modo=nada#`]) expect(siteLink(`${start}${code}`), start).toBe(`${ORIGIN}/verificar.html#${code}`);
    expect(siteLink(`${ORIGIN}/verificar.html?modo=turnos#${code}`)).toBe(`${ORIGIN}/verificar.html?modo=turnos#${code}`);
  });

  it("el corto se abre con su clave, y lo que no es un comprobante no lleva a ningún lado", () => {
    const key = "A".repeat(22);
    expect(siteLink(`${ORIGIN}/c/AbCd1234#${key}`)).toBe(`${ORIGIN}/c/AbCd1234#${key}`);
    expect(siteLink(`${ORIGIN}/c/AbCd1234#"><img>`)).toBe(`${ORIGIN}/c/AbCd1234`);
    for (const receipt of ["", "nada", "javascript:alert(1)", "https://otra.example.org/#hola que tal"]) expect(siteLink(receipt), receipt).toBeUndefined();
    expect(tell({ open: undefined, unreadable: "cut" }, "es").open).toBeUndefined();
  });

  it("está también cuando no se pudo leer, no se encontró o algo no coincide", async () => {
    const { receipt } = await draw();
    const broken = receipt.slice(0, -40);
    expect(tell(await look(broken), "es").open).toEqual({ text: "Abrir en tinkazo.app", href: broken });
    const wrong = await changed(receipt, (p) => ({ ...p, signature: "a".repeat(96) }));
    expect(tell(await look(wrong), "en").open).toEqual({ text: "Open at tinkazo.app", href: wrong });
  });
});

it("toma el tamaño de la letra de alrededor, y se escribe de izquierda a derecha en cualquier página", () => {
  const box = /\.box\{([^}]*)\}/.exec(STYLES)![1]!.split(";");
  expect(box[0]).toBe("all:initial");
  expect(box).toContain("direction:ltr");
  expect(box).toContain("font-size:max(16px,1em)");
});

it("un nombre largo se corta donde haga falta, y Comprobalo no se aprieta de a una letra", () => {
  expect(STYLES).toContain("button>span{min-width:0;overflow-wrap:break-word}");
  const button = /button,\.open\{([^}]*)\}/.exec(STYLES)![1]!.split(";");
  // Un porcentaje no cuenta en el ancho mínimo, y el botón quedaba más angosto que su palabra.
  expect(button.find((rule) => rule.startsWith("padding"))).not.toContain("%");
});

describe("un enlace que no se puede leer", () => {
  it("el de un evento con varios sorteos no está cortado: dice qué es y dónde abrirlo", async () => {
    const receipt = `https://tinkazo.app/verificar.html#${recibo.enlace}`;
    const found = await look(receipt);
    expect(found).toEqual({ unreadable: "event", open: receipt });
    expect(tell(found, "es")).toMatchObject({ title: "Es de un evento con varios sorteos", rows: [], open: { href: receipt } });
  });

  it.each([3, 4])("no consulta la red por un formato no admitido (v%s), aunque traiga nombres y ronda", async (v) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const data of [{ v }, { v, names: ["Ana", "Luis"], round: 123 }]) {
      const code = await encodeFragment(data);
      const receipt = `https://example.invalid/#${code}`;
      const open = `https://tinkazo.app/verificar.html#${code}`;
      await expect(Tinkazo.verify(receipt)).rejects.toMatchObject({
        code: "receipt-unreadable",
        details: { reason: v === 3 ? "event" : "newer-version" },
        fix: expect.stringContaining("tinkazo.app"),
      });
      const found = await look(receipt);
      expect(found).toEqual({ unreadable: v === 3 ? "event" : "newer", open });
      for (const lang of ["es", "en"] as const) {
        const view = tell(found, lang);
        expect(view).toMatchObject({ rows: [], again: false, open: { href: open } });
        if (v === 4) expect(view.title).toBe(lang === "es" ? "Es de una versión más nueva" : "This receipt uses a newer version");
      }
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("el corto lo dice, y no es lo mismo que uno cortado", async () => {
    expect(await look("https://tinkazo.app/c/AbCd1234#clave")).toMatchObject({ unreadable: "short" });
    for (const receipt of ["", "nada", (await draw()).receipt.slice(0, -40)]) expect(await look(receipt)).toMatchObject({ unreadable: "cut" });
    const short = { unreadable: "short", open: undefined } as const;
    expect(tell(short, "es").text).toContain("enlace entero");
    expect(tell(short, "es").rows).toEqual([]);
  });

  it("un navegador que no sabe abrirlo no le echa la culpa al enlace", async () => {
    // Con muchos nombres el comprobante va comprimido.
    const { receipt } = await draw(Array.from({ length: 60 }, (_, i) => `Persona número ${i + 1}`));
    vi.stubGlobal("DecompressionStream", undefined);
    expect(await look(receipt)).toEqual({ unreadable: "old", open: receipt });
  });
});

describe("las palabras", () => {
  it("cada estado tiene las suyas, distintas de las demás", async () => {
    const valid = await readable((await draw()).receipt);
    const statuses: VerifyStatus[] = ["valid", "pending", "not-sealed", "not-found", "unreachable", "invalid"];
    for (const language of LANGUAGES) {
      const told = statuses.map((status) => tell(but(valid, { status, winners: [], alternates: [] }), language));
      expect(new Set(told.map((t) => t.title)).size).toBe(statuses.length);
      expect(new Set(told.map((t) => t.text)).size).toBe(statuses.length);
    }
  });

  it("todo problema que puede dar la comprobación tiene su renglón y su frase", () => {
    const source = readFileSync(fileURLToPath(new URL("../../sdk/src/verify.ts", import.meta.url)), "utf8");
    const table = source.slice(source.indexOf("const PROBLEMS"), source.indexOf("export interface Reviewed"));
    const codes = [...table.matchAll(/: \["([a-z-]+)", /g)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(15);
    expect(Object.keys(PROBLEMS).sort()).toEqual([...codes].sort());
  });

  it("uno que todavía no existe se cuenta igual", async () => {
    const valid = await readable((await draw()).receipt);
    const told = tell(but(valid, { status: "invalid", winners: [], problems: [{ code: "something-new", message: "New." }] }), "es");
    expect(told.rows.map((r) => r.mark)).toEqual(["unknown", "unknown", "unknown", "no"]);
  });

  it("se escriben como se escribe acá, y no prometen de más", () => {
    const flat = (x: unknown): string[] => (typeof x === "string" ? [x] : typeof x === "function" ? [String(x("20"))] : Object.values(x as object).flatMap(flat));
    const texts = (l: Language): string[] => [...flat(WORDS[l]), ...flat(BUTTON_WORDS[l]), ...Object.values(PROBLEMS).map((p) => p[l])];
    for (const language of LANGUAGES) {
      expect(texts(language).length).toBeGreaterThan(40);
      for (const text of texts(language)) {
        expect(text).not.toMatch(/[;«»·—–→]/);
        expect(text).not.toMatch(/certific|garanti|guarante|imposible|impossible|tamper|manipul|rifa|raffle|loter|lotter|boleto|ticket|apuesta|\bbet\b|hash|drand|\bfirma|signature|contrato|contract|transac/i);
      }
    }
    for (const text of texts("en")) expect(text).toMatch(/^[\x20-\x7e]*$/);
  });
});

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

it("el README dice qué direcciones hay que permitir, y son todas", () => {
  const asked = [...contratosOficiales().map((c) => c.rpcUrl), ...Object.values(RPC_LISTAS).flat(), ...Object.values(HORIZON_URLS), ...QUICKNET.relays].map((u) => new URL(u).origin);
  for (const readme of ["../README.md", "../README.es.md"]) {
    const policy = /connect-src ([^;`\n]+)/.exec(read(readme))?.[1] ?? "";
    expect(policy.trim().split(/\s+/).sort(), readme).toEqual([...new Set(asked)].sort());
  }
});

it("el ejemplo trae el sorteo real que muestra el sitio y el mismo con un nombre cambiado", async () => {
  const receipts = [...read("../examples/index.html").matchAll(/<tinkazo-check receipt="([^"]+)"/g)].map((m) => m[1]!);
  expect(receipts).toHaveLength(2);
  const [good, broken] = await Promise.all(receipts.map((r) => decodeProof(r.slice(r.indexOf("#") + 1))));
  const real = sorteoReal(read("../../../index.html"));
  expect(good).toEqual(await decodeProof(real.slice(real.indexOf("#") + 1)));
  const anchor = anclaDe(good!);
  expect(anchor.tipo === "oficial" && anchor.contrato.red).toBe("mainnet");
  expect({ ...broken, names: [] }).toEqual({ ...good, names: [] });
  expect(broken!.names.filter((n, i) => n !== good!.names[i])).toHaveLength(1);
});
