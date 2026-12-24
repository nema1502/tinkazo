// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import { usarTextos } from "./idioma";
import { botonDelOtro, enlaceDelOtro, type Otro, queSeSorteo } from "./otro-sorteo";
import { decodeProof, type Proof } from "./protocol/proof";

/** Lo que se cuenta de otro sorteo con la misma lista, y el enlace que lo abre. */
const CONTRATO = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const AHORA = 1_800_000_000;
const otro = (mas: Partial<Otro> = {}): Otro => ({ id: "6", contract: CONTRATO, prize: "Termo", numWinners: 1, round: 30_000_006, sealedAt: AHORA - 7200, drawn: true, ...mas });
const es = (k: string): string => T.es[k as keyof typeof T.es] as string, en = (k: string): string => T.en[k as keyof typeof T.en] as string;
const este: Pick<Proof, "names" | "net" | "contract"> = { names: ["Ana Quispe", "Beto Mamani"], net: "testnet", contract: CONTRATO };

beforeEach(() => {
  usarTextos({ es: T.es as never, en: T.en as never });
  // El enlace sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
});

describe("qué se sorteó en el otro", () => {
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

describe("el enlace del otro", () => {
  it("lleva a comprobar ese sorteo, con esta misma lista y lo que guardó su sello", async () => {
    const enlace = new URL((await enlaceDelOtro(este, otro(), AHORA)) as string);
    expect(enlace.origin).toBe(location.origin);
    expect(await decodeProof(enlace.hash)).toMatchObject({ names: este.names, id: "6", net: "testnet", contract: CONTRATO, round: 30_000_006, prize: "Termo", sealedAt: AHORA - 7200 });
  });

  it("uno que puede estar por salir no se ofrece: nadie se adelanta a ver quién gana", async () => {
    expect(await enlaceDelOtro(este, otro({ drawn: false, sealedAt: AHORA - 60 }), AHORA)).toBeNull();
    expect(await enlaceDelOtro(este, otro({ drawn: false }), AHORA)).not.toBeNull();
    expect(await enlaceDelOtro({ names: este.names }, otro(), AHORA)).toBeNull();
  });

  it("el botón se abre en otra pestaña y dice lo suyo sin leerlo como código", () => {
    const a = botonDelOtro("https://tinkazo.app/verificar.html#x", "Ver <b>6</b>");
    expect([a.className, a.target, a.rel, a.textContent, a.children.length]).toEqual(["ghost", "_blank", "noopener", "Ver <b>6</b>", 0]);
  });
});
