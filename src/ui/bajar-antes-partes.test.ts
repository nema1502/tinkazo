// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

/**
 * Todo lo que piden aparte los archivos que sellan y que guardan un sorteo está en la lista de `bajar-antes.ts`. Si falta una parte, una
 * pestaña abierta desde antes de publicar no puede sellar, o no puede guardar, y nadie se entera hasta que pasa en un evento.
 */

const SRC = join(process.cwd(), "src");

/** Los que trabajan entre el toque de Sellar y el sorteo guardado. */
const DEL_SORTEO = ["ui/anchor", "ui/envio-sdk", "ui/sello-seguro", "ui/sorteo-seguro", "ui/grabar-sorteo", "ui/red", "ui/pantalla", "stellar/envio", "stellar/contract", "stellar/patrocinador", "stellar/acceso-oficial", "stellar/wallet-lite", "stellar/wallet-pollar", "ui/llave-sello"];

/** Lo que piden y no hace falta tener antes, con su motivo. */
const PLATA = "Manda, recibe o carga dinero: no es de sellar ni de guardar.";
const LA_NOCHE = "El QR de la noche entera: si no baja, la pantalla grande abre el de este sorteo, que sí está.";
const NO_HACE_FALTA: Readonly<Record<string, string>> = {
  "juntos/sala": LA_NOCHE,
  "juntos/invitar": LA_NOCHE,
  "ui/llave-comprado": "El cupón y la compra: si no baja, el sello sigue por el camino de siempre.",
  "stellar/pagos-regla": PLATA,
  "stellar/pago-portero": PLATA,
  "stellar/costo-vigente": PLATA,
  "stellar/rampa-pollar": PLATA,
  "stellar/rampa-regla": PLATA,
};

const leer = (m: string): string => readFileSync(join(SRC, `${m}.ts`), "utf8");
/** El módulo que nombra `de`, desde `src` y sin extensión. `null` si no es de acá o no es TypeScript. */
const resolver = (de: string, que: string): string | null => {
  const base = resolve(dirname(join(SRC, de)), que);
  for (const f of [base, join(base, "index")]) if (f.startsWith(SRC) && existsSync(`${f}.ts`)) return f.slice(SRC.length + 1).split("\\").join("/");
  return null;
};
const modulos = (de: string, que: RegExp): string[] => [...leer(de).matchAll(que)].flatMap((m) => resolver(de, m[1] as string) ?? []);
/** Lo que viaja en el mismo archivo. Los tipos no viajan. */
const FIJOS = /^(?:import|export)\s+(?!type\b)(?:[^;"]*?\bfrom\s+)?"(\.[^"]+)"/gm;
/** Lo que se pide aparte. `typeof import("./x")` es un tipo y no pide nada. */
const APARTE = /(?<!typeof )\bimport\("(\.[^"]+)"\)/g;

/** Un módulo y todo lo que viaja con él. */
function conLoSuyo(desde: readonly string[]): Set<string> {
  const van = new Set<string>(), faltan = [...desde];
  for (let m = faltan.pop(); m !== undefined; m = faltan.pop()) {
    if (van.has(m)) continue;
    van.add(m);
    faltan.push(...modulos(m, FIJOS));
  }
  return van;
}

it("lo que hace falta para sellar y para guardar baja antes del toque", () => {
  const partes = modulos("ui/bajar-antes", APARTE);
  expect(partes.length).toBeGreaterThan(25);
  const estan = conLoSuyo(["main", ...partes]);
  const faltan = DEL_SORTEO.flatMap((de) => modulos(de, APARTE).filter((m) => !estan.has(m) && !(m in NO_HACE_FALTA)).map((m) => `${m} (lo pide ${de})`));
  expect([...new Set(faltan)]).toEqual([]);
});

it("una parte que no baja cuenta como que no bajó: ninguna se traga el error", () => {
  // Con el error callado se daba por bajada, no se volvía a pedir ni se ofrecía recargar, y el resultado salía sin su QR.
  const lista = ["PARTES", "DE_ADORNO"].map((n) => new RegExp(`const ${n}: .* = \\[\\r?\\n([\\s\\S]*?)\\n\\];`).exec(leer("ui/bajar-antes"))?.[1] ?? "").join("\n");
  const partes = lista.split(/\r?\n/).filter((l) => l.trim().startsWith("() =>"));
  expect(partes.length).toBeGreaterThan(25);
  expect(partes.filter((l) => !/\b(?:import\("[^"]+"\)|conTodosSusEstilos\(import\("[^"]+"\)\))(?: : null\))?,$/.test(l)).map((l) => l.trim()).filter((l) => !l.includes(".then((m) => m.moduloDeLaCuentaPropia()) : null),"))).toEqual(["() => bajarElVideo(false),"]);
  expect(lista).toContain('import("qrcode-generator")');
});

it("las partes que traen su hoja de estilos la esperan: sin ella no se dan por bajadas", () => {
  // A la hoja que falló el cargador no la vuelve a pedir: la parte llegaba al segundo intento sin sus estilos y nadie lo decía.
  const hojas = (ms: Iterable<string>): string[] => [...ms].flatMap((m) => [...leer(m).matchAll(/^import "([^"]+\.css)";/gm)].map((x) => join(dirname(m), x[1] as string)));
  const deEntrada = new Set(hojas(conLoSuyo(["main"]))), codigo = leer("ui/bajar-antes");
  const conHoja = modulos("ui/bajar-antes", APARTE).filter((m) => m !== "ui/wallet-ui" && hojas(conLoSuyo([m])).some((c) => !deEntrada.has(c)));
  const esperan = modulos("ui/bajar-antes", /conTodosSusEstilos\(import\("(\.[^"]+)"\)/g);
  expect(codigo).toContain("conTodosSusEstilos");
  expect(conHoja).toContain("ui/compartir");
  expect(conHoja.filter((m) => !esperan.includes(m))).toEqual([]);
});

/** Lo que baja con la pancarta, que pide lo demás de la marca desde su propio archivo. */
const CON_LA_PANCARTA = (): string[] => modulos("ui/show/pancarta", APARTE);

it("la foto de quien ganó tiene sus personajes y su placa antes de que haga falta", () => {
  // Se piden recién al compartir y su falta se calla: en una pestaña de antes de publicar, la foto salía pelada.
  expect([...modulos("ui/bajar-antes", APARTE), ...CON_LA_PANCARTA()]).toEqual(expect.arrayContaining(modulos("ui/foto", APARTE)));
});

it("lo que se pide con el resultado, hasta compartirlo, también bajó antes", () => {
  const YA_ESTAN: Readonly<Record<string, string>> = {
    "ui/cuenta-lista-flujo": "Lo baja `freeze.ts` con la lista armada, en Oficial.",
    "ui/campana-resultado-real": "Lo baja la sala de la campaña al abrirse.",
  };
  const estan = conLoSuyo(["main", ...modulos("ui/bajar-antes", APARTE)]), piden = modulos("ui/draw", APARTE);
  // Los juegos bajan por su lado: `games/engine.ts` y `games/bajar-los-de-los-premios.ts`.
  expect([...new Set(piden)].filter((m) => !m.startsWith("games/") && !estan.has(m) && !(m in YA_ESTAN))).toEqual([]);
  expect(Object.keys(YA_ESTAN).filter((m) => !piden.includes(m))).toEqual([]);
});

it("los motivos de lo que queda afuera siguen siendo de algo que se pide aparte", () => {
  const pedidos = new Set(DEL_SORTEO.flatMap((de) => modulos(de, APARTE)));
  expect(Object.keys(NO_HACE_FALTA).filter((m) => !pedidos.has(m))).toEqual([]);
});

it("con un logo puesto, la marca de quien pone los premios baja entera apenas se sabe la lista: la de la pantalla, la de la foto y su tela en 3D", () => {
  expect(modulos("ui/show/show", APARTE)).toContain("ui/show/pancarta");
  expect(leer("ui/show/show")).toMatch(/gente\(nombres\) \{[\s\S]{0,400}if \(logoDelSorteo\(\) \?\? logoActual\(\)\) void cargaOpcional\(import\("\.\/pancarta"\)\.then\(\(m\) => m\.bajarLoDemas\(\)\)\);/);
  expect(leer("ui/show/pancarta")).toMatch(/bajarLoDemas = .*Promise\.all\(\[import\("[^"]*fiesta\/pancarta"\), import\("[^"]*foto\/pancarta"\)\]\)/);
  for (const m of ["games/tres/fiesta/pancarta", "foto/pancarta"]) expect(CON_LA_PANCARTA()).toContain(m);
});
