// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import { usarTextos } from "./idioma";
import { botonDelOtro, enlaceDelOtro, type Otro, queSeSorteo } from "./otro-sorteo";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";
import { decodeProof, type Proof } from "./protocol/proof";
import { sorteoQueDiceSer } from "./sorteo-que-dice-ser";

/** Lo que se cuenta de otro sorteo con la misma lista, y el enlace que lo abre. */
const CONTRATO = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const AHORA = 1_800_000_000;
const otro = (mas: Partial<Otro> = {}): Otro => ({ id: "6", contract: CONTRATO, prize: "Termo", count: 2, numWinners: 1, round: 30_000_006, sealedAt: AHORA - 7200, drawn: true, ...mas });
const D = { es: { ...T.es, ...TEXTOS_DE_OTRO_SORTEO.es }, en: { ...T.en, ...TEXTOS_DE_OTRO_SORTEO.en } } as Record<"es" | "en", Record<string, unknown>>;
const es = (k: string): string => D.es[k] as string, en = (k: string): string => D.en[k] as string;
const este: Pick<Proof, "names" | "net" | "contract"> = { names: ["Ana Quispe", "Beto Mamani"], net: "testnet", contract: CONTRATO };

beforeEach(() => {
  usarTextos(D);
  // El enlace sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
});

describe("qué se sorteó en el otro", () => {
  it("sus textos están en los dos idiomas, fuera del diccionario de la herramienta y con las reglas de los demás", () => {
    expect(Object.keys(TEXTOS_DE_OTRO_SORTEO.en)).toEqual(Object.keys(TEXTOS_DE_OTRO_SORTEO.es));
    for (const [k, v] of [...Object.entries(TEXTOS_DE_OTRO_SORTEO.es), ...Object.entries(TEXTOS_DE_OTRO_SORTEO.en)]) {
      expect(v, k).not.toMatch(/[;«»·—–→]|rifa|raffle|apuesta/i);
      expect(k in T.es, k).toBe(false);
    }
    for (const v of Object.values(TEXTOS_DE_OTRO_SORTEO.en)) expect(v).toMatch(/^[ -~]+$/);
  });

  it("dice el premio, para cuántos y cuándo, en los dos idiomas", () => {
    expect(queSeSorteo(otro(), es, "es")).toMatch(/^Premio: Termo, para 1 persona, el \d.* 202\d.*\.$/);
    expect(queSeSorteo(otro(), en, "en")).toMatch(/^Prize: Termo, for 1 person, on .* 202\d.*\.$/);
  });

  it("los premios van en el orden en que salieron, y la hora no deja dos puntos seguidos", () => {
    const dice = queSeSorteo(otro({ prize: "1.er premio: Bici, 2.º premio: Termo", numWinners: 2 }), es, "es");
    expect(dice).toContain("Premios: Termo y Bici, para 2 personas");
    expect(dice).not.toMatch(/\.\.$/);
  });

  it("sin premio escrito lo dice, también cuando el sello trae el texto de siempre", () => {
    for (const prize of ["", "  ", es("defaultMeta"), en("defaultMeta")]) expect(queSeSorteo(otro({ prize }), es, "es"), prize).toMatch(/^Sin premio escrito, para 1 persona/);
  });

  it("un premio que trae una marca adentro se lee tal cual", () => {
    expect(queSeSorteo(otro({ prize: "Vale {f} {n}" }), es, "es")).toContain("Premio: Vale {f} {n}, para 1 persona");
  });
});

describe("lo que un sello dice de sí mismo", () => {
  it.each([
    ["1 book (draw 2: a book for someone who did not get a place)", 2],
    ["Un libro (sorteo 13: faltaba gente)", 13],
    ["Turnos: Exposiciones (sorteo 3: cambió la lista (otra vez))", 3],
    ["2 libros (sorteo 2: faltaba gente) (gana la primera persona, la siguiente es suplente)", 2],
    ["Un libro (sorteo 1: el primero)", null],
    ["Termo", null],
    ["", null],
    ["Sorteo 2: un termo", null],
    ["Entradas (sorteo 2 del año)", null],
    ["Una bici (roja)", null],
  ])("%s", (meta, numero) => {
    expect(sorteoQueDiceSer(meta)).toBe(numero);
  });
});

describe("uno que se cerró y no se sorteó", () => {
  it("dice eso y cuándo se cerró, sin premio ni ganadores: no le dio nada a nadie", () => {
    for (const x of [otro({ drawn: false }), otro({ drawn: false, prize: "Amigo secreto", count: 12, numWinners: 12 })]) for (const ajeno of [false, true]) {
      expect(queSeSorteo(x, es, "es", ajeno)).toMatch(/^Todavía no se sorteó\. Su lista se cerró el \d.*\.$/);
      expect(queSeSorteo(x, en, "en", ajeno)).toMatch(/^It hasn't been drawn yet\. Its list was closed on .*\.$/);
      expect(queSeSorteo(x, es, "es", ajeno)).not.toMatch(/Termo|persona|Amigo/);
    }
  });
});

describe("los dos que no se muestran", () => {
  it("de un Amigo secreto se dice que lo fue, y su comprobante no se ofrece: es el reparto entero", async () => {
    for (const prize of ["Amigo secreto", "Amigo secreto: Navidad", "Secret Santa 2026"]) {
      const x = otro({ prize, count: 12, numWinners: 12 });
      expect(queSeSorteo(x, es, "es"), prize).toMatch(/^Fue un Amigo secreto, el \d.*\.$/);
      expect(queSeSorteo(x, en, "en"), prize).toMatch(/^It was a Secret Santa, on .*\.$/);
      expect(await enlaceDelOtro(este, x, false, AHORA), prize).toBeNull();
    }
    // Uno que solo se llama así y no reparte a todos es un sorteo común.
    expect(await enlaceDelOtro(este, otro({ prize: "Amigo secreto", count: 12, numWinners: 1 }), false, AHORA)).not.toBeNull();
  });

  it("de uno que selló otra cuenta no se copia lo que escribió ni se ofrece su comprobante", async () => {
    const x = otro({ prize: "Entrá a premios.example.org y cobrá" });
    expect(queSeSorteo(x, es, "es", true)).toMatch(/^Fue para 1 persona, el \d.*\.$/);
    expect(queSeSorteo({ ...x, numWinners: 2 }, en, "en", true)).toMatch(/^It was for 2 people, on .*\.$/);
    expect(await enlaceDelOtro(este, x, true, AHORA)).toBeNull();
  });
});

describe("el enlace del otro", () => {
  it("lleva a comprobar ese sorteo, con esta misma lista y lo que guardó su sello", async () => {
    const enlace = new URL((await enlaceDelOtro(este, otro(), false, AHORA)) as string);
    expect(enlace.origin).toBe(location.origin);
    expect(await decodeProof(enlace.hash)).toMatchObject({ names: este.names, id: "6", net: "testnet", contract: CONTRATO, round: 30_000_006, prize: "Termo", sealedAt: AHORA - 7200 });
  });

  it("uno que puede estar por salir no se ofrece: nadie se adelanta a ver quién gana", async () => {
    expect(await enlaceDelOtro(este, otro({ drawn: false, sealedAt: AHORA - 60 }), false, AHORA)).toBeNull();
    expect(await enlaceDelOtro(este, otro({ drawn: false }), false, AHORA)).not.toBeNull();
    expect(await enlaceDelOtro({ names: este.names }, otro(), false, AHORA)).toBeNull();
  });

  it("el botón se abre en otra pestaña y dice lo suyo sin leerlo como código", () => {
    const a = botonDelOtro("https://tinkazo.app/verificar.html#x", "Ver <b>6</b>");
    expect([a.className, a.target, a.rel, a.textContent, a.children.length]).toEqual(["ghost", "_blank", "noopener", "Ver <b>6</b>", 0]);
  });
});
