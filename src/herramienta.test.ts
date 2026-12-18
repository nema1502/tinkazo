import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * La hoja de la herramienta (`herramienta.css`): superficies tranquilas y un color por significado, solo en la pestaña
 * Sortear. Lo que se cuida acá es lo que no se ve fallar: que no se escape a las otras páginas, que los tres bloques de tema
 * traigan los mismos colores y que nadie vuelva a traer el amarillo o la sombra dura a lo que es trabajo.
 */
const raiz = new URL("../", import.meta.url);
const leer = (ruta: string): string => readFileSync(new URL(ruta, raiz), "utf8");
const css = leer("src/herramienta.css").replace(/\/\*[\s\S]*?\*\//g, "");
const reglas = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] ?? "").trim(), cuerpo: (m[2] ?? "").trim() }));

/** El contraste de WCAG 2.x entre dos colores escritos `#rrggbb`. */
function contraste(a: string, b: string): number {
  const luz = (hex: string): number => {
    const canal = (i: number): number => {
      const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  };
  const [x, y] = [luz(a), luz(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const color = (texto: string, nombre: string): string => new RegExp(`--${nombre}:\\s*(#[0-9a-f]{6})`).exec(texto)?.[1] ?? "";

/** Los selectores de una regla, partidos por sus comas de afuera (las de adentro de `:is()` y `:not()` no cuentan). */
function selectores(lista: string): string[] {
  let hondo = 0;
  return [...lista]
    .map((c) => {
      hondo += c === "(" ? 1 : c === ")" ? -1 : 0;
      return c === "," && hondo === 0 ? "\n\n" : c;
    })
    .join("")
    .split("\n\n")
    .map((s) => s.trim());
}

describe("la hoja de la herramienta", () => {
  it("cierra todos sus bloques y la carga solo la herramienta", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
    // La pide la herramienta al abrirse (`herramienta-carga.ts`): la portada y el celular de quien mira no la bajan.
    expect(leer("src/herramienta-estilos.ts")).toContain('import "./herramienta.css";');
    for (const otra of ["src/pagina.ts", "src/participar.ts", "src/verify.ts", "src/evento.ts"]) expect(leer(otra), otra).not.toContain("herramienta.css");
  });

  it("toda regla cuelga de la vista de la herramienta: nada se escapa a la portada, al estadio ni a la sala", () => {
    const sueltas = reglas.filter((r) => !r.selector.startsWith(":root") && !selectores(r.selector).every((s) => s.startsWith('body[data-vista="app"]')));
    expect(sueltas.map((r) => r.selector)).toEqual([]);
  });

  it("los tres temas traen los mismos tonos nuevos, y el oscuro elegido y el del aparato son iguales", () => {
    const temas = reglas.filter((r) => r.selector.startsWith(":root"));
    expect(temas.map((r) => r.selector)).toEqual([":root", ':root:not([data-theme="light"])', ':root[data-theme="dark"]']);
    expect(temas[1]?.cuerpo).toBe(temas[2]?.cuerpo);
    for (const t of temas) for (const n of ["t-borde", "t-elegido", "t-canto"]) expect(color(t.cuerpo, n), `${t.selector} ${n}`).not.toBe("");
  });

  it("los contrastes: el borde de los campos pasa 3 a 1 contra la tarjeta y el campo, y la letra sobre lo elegido pasa 7", () => {
    const hoja = leer("src/styles.css");
    const claro = hoja.slice(0, hoja.indexOf("@media (prefers-color-scheme: dark)"));
    const oscuro = /:root\[data-theme="dark"\] \{([^}]*)\}/.exec(hoja)?.[1] ?? "";
    const [tClaro, , tOscuro] = reglas.filter((r) => r.selector.startsWith(":root")).map((r) => r.cuerpo);
    for (const [base, nuevo] of [[claro, tClaro ?? ""], [oscuro, tOscuro ?? ""]] as const) {
      for (const fondo of ["card", "field"]) expect(contraste(color(nuevo, "t-borde"), color(base, fondo)), fondo).toBeGreaterThanOrEqual(3);
      expect(contraste(color(base, "ink"), color(nuevo, "t-elegido"))).toBeGreaterThanOrEqual(7);
      expect(contraste(color(base, "purple"), color(nuevo, "t-elegido"))).toBeGreaterThanOrEqual(3);
      // La tecla apagada sigue leyéndose: su letra sobre el fondo del campo.
      expect(contraste(color(base, "ink2"), color(base, "field"))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("el amarillo es de quien ganó: la herramienta no lo usa en ningún otro lado", () => {
    expect(reglas.filter((r) => r.cuerpo.includes("--yellow")).map((r) => r.selector)).toEqual([]);
  });
});

describe("la franja de cinco colores salió", () => {
  it("ninguna página la lleva", () => {
    const paginas = readdirSync(raiz).filter((f) => f.endsWith(".html"));
    expect(paginas.length).toBeGreaterThan(15);
    expect(paginas.filter((p) => leer(p).includes('class="stripe"'))).toEqual([]);
  });

  it("la pantalla del stand tampoco: sin su regla quedaba una tira vacía arriba", () => {
    const stand = leer("src/ui/pantalla-stand.ts");
    expect(stand).not.toMatch(/class="[^"]*\bstripe\b/);
    expect(stand).not.toContain("stp-franja");
    expect(leer("src/equipos/equipos.css")).not.toContain(".stp-franja");
  });
});
