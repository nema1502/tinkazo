import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Activar la cuenta en modo Oficial es un voto, y cada voto cuesta: sale solo de un toque de la persona en «Activar mi
 * cuenta» o «Probar de nuevo», en la pantalla del paso (`src/ui/cuenta-lista.ts`). Ningún aviso, temporizador ni
 * suscripción lo llama. Esta prueba busca `activarCuenta` (con o sin paréntesis: una referencia guardada cuenta) en todo
 * `src` (sin las pruebas) y exige que aparezca solo en su definición y en esa pantalla. En la pantalla, esa llamada vive
 * en `votarLaActivacion`, y a esa función la llaman solo `activar` (Activar mi cuenta y Activar con mi cupón) y
 * `seguirCadena` (lo que sigue al canje y su Probar de nuevo), cada una una vez: ni desde un temporizador ni desde una
 * lectura. La referencia a `activarCuenta` y las llamadas a `votarLaActivacion` no caen en un temporizador ni en un oyente de eventos.
 */

const SRC = resolve(process.cwd(), "src");

/** La pantalla sin sus comentarios: un comentario que nombre la función no cuenta como un uso. */
function pantallaSinComentarios(): string {
  return readFileSync(join(SRC, "ui", "cuenta-lista.ts"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/**
 * El cuerpo de una función de la pantalla, sin analizar el código: desde su firma hasta la declaración siguiente del
 * mismo nivel (el primer renglón que empieza con dos espacios y una letra) o el final de la función que la contiene (un
 * renglón sin sangría). Adentro de una función, todo renglón tiene más sangría, salvo la llave que la cierra.
 */
function cuerpo(texto: string, firma: string): string {
  const desde = texto.indexOf(`\n  ${firma}`);
  expect(desde, firma).toBeGreaterThan(-1);
  const siguiente = /\n(?: {2}(?=[A-Za-z_$])|(?=[A-Za-z_$}]))/g;
  siguiente.lastIndex = desde + 1;
  const fin = siguiente.exec(texto);
  return texto.slice(desde, fin ? fin.index : texto.length);
}

/** Los que nunca deben rodear a la activación: vota solo un toque, no un temporizador ni un oyente de eventos. */
const TEMPORIZADORES = ["setTimeout", "setInterval", "addEventListener", "requestAnimationFrame", "queueMicrotask"];

/** La posición del `)` que cierra el paréntesis abierto en `desde`, o null si no cierra en el texto. */
function cierreDelParentesis(texto: string, desde: number): number | null {
  let profundidad = 0;
  for (let i = desde; i < texto.length; i++) {
    if (texto[i] === "(") profundidad++;
    else if (texto[i] === ")") {
      profundidad--;
      if (profundidad === 0) return i;
    }
  }
  return null;
}

/** Si la posición `en` (una referencia a la activación o a quien la vota) queda dentro de un temporizador o de un oyente de eventos. */
function dentroDeTemporizador(texto: string, en: number): boolean {
  for (const nombre of TEMPORIZADORES) {
    const re = new RegExp(`\\b${nombre}\\s*\\(`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(texto))) {
      if (m.index >= en) break;
      const abierto = m.index + m[0].lastIndexOf("(");
      const fin = cierreDelParentesis(texto, abierto);
      if (fin !== null && fin >= en) return true;
    }
  }
  return false;
}

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.(ts|tsx|js|mjs)$/.test(n) && !/\.test\.(ts|tsx|js|mjs)$/.test(n) ? [ruta] : [];
  });
}

describe("activarCuenta se llama solo desde el paso «Dejá tu cuenta lista»", () => {
  it("aparece solo en su definición y en src/ui/cuenta-lista.ts", () => {
    const usos: Record<string, number> = {};
    for (const f of archivos(SRC)) {
      const n = (readFileSync(f, "utf8").match(/activarCuenta\(/g) ?? []).length;
      if (n > 0) usos[relative(SRC, f).replaceAll("\\", "/")] = n;
    }
    // La definición: una sola vez en la billetera.
    expect(usos["stellar/wallet-pollar.ts"]).toBe(1);
    const otros = Object.keys(usos).filter((f) => f !== "stellar/wallet-pollar.ts" && f !== "ui/cuenta-lista.ts");
    expect(otros).toEqual([]);
  });

  it("en la pantalla hay una sola aparición de activarCuenta, y el nombre no aparece en ningún otro archivo", () => {
    const pantalla = readFileSync(join(SRC, "ui", "cuenta-lista.ts"), "utf8");
    expect((pantalla.match(/\.activarCuenta\b/g) ?? []).length).toBe(1);
    const fuera: string[] = [];
    for (const f of archivos(SRC)) {
      const ruta = relative(SRC, f).replaceAll("\\", "/");
      if (ruta === "stellar/wallet-pollar.ts" || ruta === "ui/cuenta-lista.ts") continue;
      if (/\bactivarCuenta\b/.test(readFileSync(f, "utf8"))) fuera.push(ruta);
    }
    // Ni pasado como función (`const f = w.activarCuenta`) ni como texto en otra pieza.
    expect(fuera).toEqual([]);
  });

  it("en la pantalla, la llamada a activarCuenta vive en votarLaActivacion, y a esa la llaman activar y la cadena que sigue al canje, una vez cada una", () => {
    const pantalla = pantallaSinComentarios();
    const llamadas = (texto: string): number => (texto.match(/(?<!function )\bvotarLaActivacion\(/g) ?? []).length;
    const pideElVoto = (texto: string): number => (texto.match(/\.activarCuenta\b/g) ?? []).length;
    expect(pideElVoto(pantalla)).toBe(1);
    expect(pideElVoto(cuerpo(pantalla, "function votarLaActivacion("))).toBe(1);
    expect((pantalla.match(/\bfunction votarLaActivacion\(/g) ?? []).length).toBe(1);
    expect(llamadas(pantalla)).toBe(2);
    expect(llamadas(cuerpo(pantalla, "async function activar("))).toBe(1);
    expect(llamadas(cuerpo(pantalla, "async function seguirCadena("))).toBe(1);
    // Tampoco pasada como valor (a un temporizador, a un aviso): el nombre aparece solo en su definición y en esas dos.
    expect((pantalla.match(/\bvotarLaActivacion\b/g) ?? []).length).toBe(3);
  });

  it("la referencia a activarCuenta en votarLaActivacion, y las llamadas a votarLaActivacion en activar y seguirCadena, no caen en un temporizador ni en un oyente de eventos", () => {
    const pantalla = pantallaSinComentarios();
    // Cada lugar mirado tiene que tener material: una prueba que no encuentra nada no comprueba nada.
    const miradas: Array<[string, string, RegExp]> = [
      ["function votarLaActivacion(", "la referencia a activarCuenta", /\.activarCuenta\b/g],
      ["async function activar(", "la llamada a votarLaActivacion", /(?<!function )\bvotarLaActivacion\(/g],
      ["async function seguirCadena(", "la llamada a votarLaActivacion", /(?<!function )\bvotarLaActivacion\(/g],
    ];
    for (const [firma, que, re] of miradas) {
      const c = cuerpo(pantalla, firma);
      let n = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(c))) {
        n++;
        expect(dentroDeTemporizador(c, m.index), `${que} en ${firma} no debe votar desde un temporizador ni desde un oyente`).toBe(false);
      }
      expect(n, `${que} en ${firma}`).toBeGreaterThan(0);
    }
  });
});
