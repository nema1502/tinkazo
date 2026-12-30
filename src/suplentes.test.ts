import { expect, it } from "vitest";
import { repartir } from "./suplentes";

it.each([
  ["Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)", { ganan: [5, 1], suplentes: [9], que: "Libros" }],
  ["Books (the first person wins, the next 2 are alternates)", { ganan: [5], suplentes: [1, 9], que: "Books" }],
])("separa a los suplentes con la regla sellada: %s", (sellado, sale) => {
  expect(repartir(sellado, [5, 1, 9])).toEqual(sale);
});

it.each([
  "Libros",
  "",
  // Dice cuántas personas ganan, sin suplentes: ganan todas y el texto queda como se selló.
  "Libros (ganan las primeras 3 personas distintas)",
  // No reparte justo lo que se sorteó: lo escribió una persona.
  "Libros (gana la primera persona, la siguiente es suplente)",
])("sin suplentes en lo sellado gana cada lugar y el texto no cambia: %s", (sellado) => {
  expect(repartir(sellado, [5, 1, 9])).toEqual({ ganan: [5, 1, 9], suplentes: [], que: sellado });
});
