import type { Muneco, Vestuario } from "./a-medida";
import { TINTA } from "./cosas";
import { flor, lugar } from "./flores";
import { GORROS } from "./gorros";
import { bulto, girada, LADOS, parejo, TAU, type Forma, type Taller } from "./malla";
import { DE_LA_ROPA } from "./pelos";

/**
 * La ropa de una noche de frío: todos con poncho y con un gorro de orejeras, cada quien en sus colores. La cara, los lentes y el largo del pelo
 * siguen siendo los suyos, así que Ana sigue siendo Ana.
 *
 * Los auriculares y los lentes de sol se quedan en casa, y lo que alguien lleva colgado va debajo del poncho.
 */

/** Un lugar en la vuelta del gorro: los grados desde el frente, la altura y cuánto sale. La copa mide lo que dice `chulo` (`gorros.ts`). */
const enElGorro = (grados: number, y: number, sale: number, sube = 10): ((f: Forma) => Forma) => {
  const a = (grados * Math.PI) / 180, r = (1 - ((y - 5) / 12.2) ** 2.05) ** (1 / 2.05);
  return lugar((15 * r + sale) * Math.sin(a), y, (14.3 * r + sale) * Math.cos(a) - 0.5, grados, sube);
};

/** Lo que cada muñeco hecho a medida lleva siempre en la cabeza, puesto encima del gorro: es por lo que se lo reconoce. Quien no está en la lista va con el gorro solo. */
const ENCIMA: Readonly<Record<string, (t: Taller) => void>> = {
  "ondas hebilla": (t) => {
    const en = [enElGorro(42, 9.2, 1.3), enElGorro(60, 6.8, 1.2, 4)] as const;
    if (!t.fino) {
      // De lejos los pétalos no se distinguen: una flor redonda con su centro.
      t.tinta = TINTA.blanco;
      t.superficie(en[0](bulto([0, 0, 0], [3.4, 3.4, 0.9])), parejo(7), parejo(3));
      t.tinta = TINTA.cosa;
      return t.superficie(en[0](bulto([0, 0, 0.6], [1.4, 1.4, 1.2])), parejo(5), parejo(3));
    }
    flor(t, en[0], { petalos: 6, radio: 2.1, ancho: 1.4, largo: 1.75, centro: 1.2, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
    flor(t, en[1], { petalos: 6, radio: 1.5, ancho: 1, largo: 1.25, centro: 0.9, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
  },
  // Los dos rodetes asoman por arriba, uno a cada lado del pompón, cada uno con su colet.
  "trenzas rodetes": (t) => {
    for (const l of LADOS) {
      const en = (f: Forma): Forma => { const g = girada(f, 2, -26 * l); return (u, v) => { const p = g(u, v); return [p[0] + 9.6 * l, p[1] + 13.2, p[2] - 0.6]; }; };
      t.tinta = TINTA.ropa3;
      t.superficie(en(bulto([0, 1.2, 0], [4.5, 1.7, 4.5], 0.8)), t.fino ? 22 : parejo(8), t.fino ? 7 : parejo(3));
      t.tinta = TINTA.pelo;
      const bola = bulto([0, 4.9, 0], [4.4, 3.9, 4.4]);
      // El pelo va enroscado.
      t.superficie(en((u, v) => { const [x, y, z] = bola(u, v), k = t.fino ? 1 + 0.05 * Math.cos(TAU * (3 * v + u) * 2) * Math.sin(Math.PI * v) : 1; return [x * k, y, z * k]; }), t.fino ? 24 : parejo(8), t.fino ? 12 : parejo(4));
    }
  },
  "ondas flequillo": (t) => {
    const en = enElGorro(-44, 8.8, 1.4);
    t.tinta = TINTA.ropa3;
    if (t.fino) for (const g of [70, 195]) t.superficie(en(girada(bulto([0, 5.2, -0.4], [1.3, 2.7, 0.4]), 2, g)), 8, 5);
    flor(t, en, { petalos: 5, radio: 2.8, ancho: 2.3, largo: 2.8, centro: 1.15, tinta: TINTA.gorro2, tintaCentro: TINTA.cosa, funde: t.fino ? [TINTA.cosa, TINTA.gorro, TINTA.gorro, TINTA.gorro, TINTA.gorro2, TINTA.gorro2] : [TINTA.gorro, TINTA.gorro, TINTA.gorro2] });
  },
};
const conSuAdorno = (pelo: string): string => (ENCIMA[pelo] ? `chulo con ${pelo}` : "chulo de su ropa");
for (const [pelo, adorno] of Object.entries(ENCIMA)) DE_LA_ROPA[conSuAdorno(pelo)] = (t, s) => { GORROS["chulo de su ropa"]!(t, s); adorno(t); };

export const abrigado: Vestuario = (p: Muneco): Muneco => ({
  ...p,
  // A quien va hecho a medida el color del gorro no le sale de la lista: el suyo va con su ropa, y encima lo que lleva siempre.
  pelo: p.hecho ? conSuAdorno(p.pelo) : "chulo de frio",
  // A quien eligió sus lentes en el vestidor le queda su gesto: la cara es el gesto y, después, los lentes.
  cara: p.cara === "sol" ? "carcajada" : p.cara.replace(/ (?:sol|aviador)$/, ""),
  cuerpo: "poncho",
  detalle: "nada",
  // Las dos trenzas quedan debajo del gorro y el pelo largo asoma igual. Un peinado recogido sigue recogido.
  suelto: p.suelto === "nada" && p.pelo === "trenzas" ? "largo" : p.suelto,
  suma: p.suma.split(" ").filter((x) => x !== "cadenita").join(" "),
});
