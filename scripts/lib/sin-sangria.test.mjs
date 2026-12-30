import { expect, it } from "vitest";
import { sinSangria } from "./sin-sangria.mjs";

it("saca los espacios del comienzo de cada renglón y deja el salto, que separa", () => {
  expect(sinSangria("<ul>\n    <li>Ana</li>\n\t<li>Beto</li>\n</ul>\n  <b>dos</b>\n  <i>palabras</i>")).toBe("<ul>\n<li>Ana</li>\n<li>Beto</li>\n</ul>\n<b>dos</b>\n<i>palabras</i>");
});
it("no toca guiones, estilos ni textos con su propia forma", () => {
  for (const igual of ["<script data-x>\n  if (a) {\n    b();\n  }\n</script>", "<style>\n  a { b: c }\n</style>", "<pre class=\"x\">\n  uno\n    dos\n</pre>", "<TEXTAREA>\n  Ana\n</TEXTAREA>"]) {
    expect(sinSangria(`<p>\n  ${igual}\n  </p>`)).toBe(`<p>\n${igual}\n</p>`);
  }
});
it("una etiqueta que empieza igual no se confunde con un guion", () => {
  expect(sinSangria("<preview>\n  <p>hola</p>\n</preview>\n  <p>chau</p>")).toBe("<preview>\n<p>hola</p>\n</preview>\n<p>chau</p>");
});
