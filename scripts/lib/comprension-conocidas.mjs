const PODIO = "con tres premios los carteles son angostos y un nombre largo se achica";
const letra = (pantalla, px, juegos) => juegos.map((juego) => ({ juego, pantalla, medida: "letra", letra: px, porque: PODIO }));
const adelante = (juego, pantalla, parte, tramo, porque) => ({ juego, pantalla, medida: "adelante", parte, tramo, porque });

/**
 * Lo que hoy no llega a las metas de `scripts/audit-comprension.mjs`, con su número. Está dicho en `docs/juegos.md`, en «El auditor de comprensión», con
 * el arreglo de cada una. Se informan y no ponen la batería en rojo, así una falla nueva no se pierde entre las viejas. Si una empeora, sí. Las metas no
 * se tocan: cuando el juego se arregla, su renglón se saca de acá.
 *
 * Los números son los peores entre dos y ocho semillas, y solo valen para el juego como lo ve la gente (sin `--motor` ni `--calidad`).
 */
export const CONOCIDAS = [
  ...letra(390, 18.9, ["race", "sapo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"]),
  ...letra(390, 20, ["trompo"]),
  ...letra(1080, 43, ["toborochi", "bolillas"]),
  adelante("pinata", 390, 0.264, 26, "con sesenta personas se dibujan dieciocho, y muchas de las que siguen no se ven"),
  adelante("wheel", 390, 0.545, 8.6, "con dieciocho personas y tres premios, un nombre señalado se achica un píxel de más"),
  ...[1080, 390].map((p) => adelante("toborochi", p, 0.861, 9.02, "cuando quedan dos flores no se lee el nombre de ninguna ni el contador")),
  ...[1080, 390].map((p) => adelante("bolillas", p, 0.527, 5.88, "el nombre de quien salió se ve igual que el de quien sigue")),
];

/** Cuánto puede moverse un número sin que cuente como peor: un punto de la parte, una muestra del tramo y el redondeo de la letra. */
const IGUAL = { parte: 0.01, tramo: 0.13, letra: 0.5 };

/** La falla conocida que explica una comprobación en rojo, o `null` si es nueva o empeoró. `j`: lo que devuelve `juntar`. */
export function conocida(juego, pantalla, c, j, lista = CONOCIDAS) {
  if (c.ok) return null;
  const x = lista.find((y) => y.juego === juego && y.pantalla === pantalla && y.medida === c.medida);
  if (!x) return null;
  if (c.medida === "letra") return j.letra.letra >= x.letra - IGUAL.letra ? x : null;
  if (c.medida === "adelante") return j.parte.parte !== null && j.parte.parte >= x.parte - IGUAL.parte && j.tramo.tramo.dura <= x.tramo + IGUAL.tramo ? x : null;
  return null;
}
