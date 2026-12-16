/** El texto de docs/errores.md, armado desde el catálogo de errores. Sin red ni archivos. */

const CLASE = {
  grave: "Grave",
  nuestro: "Nuestro",
  pasajero: "Pasajero",
  prueba: "Prueba",
};

/** Una celda: sin barras que rompan la tabla. */
const celda = (t) => String(t).replace(/\|/g, "/").replace(/\s+/g, " ").trim();

export function documentoDeErrores(codigos, catalogo) {
  const zonas = new Map();
  for (const c of Object.keys(codigos)) {
    const zona = c.split("-")[0];
    zonas.set(zona, [...(zonas.get(zona) ?? []), c]);
  }
  const renglones = [
    "# Los códigos de error",
    "",
    "> Este documento se genera con `node scripts/errores-tabla.mjs` desde `workers/enlaces/src/errores-catalogo.ts`. No se edita a mano: una prueba lo compara.",
    "",
    "Cuando algo falla, la persona ve un código corto junto al mensaje, por ejemplo `Código RED 01`, y la página nos avisa sola. Acá está qué quiere decir cada uno, qué se puede hacer en el momento y dónde se arregla. Cómo viaja el aviso y qué no lleva nunca está en [workers/enlaces/README.md](../workers/enlaces/README.md).",
    "",
    "## Las reglas",
    "",
    "- Un código por causa, no por pantalla. El paso en que pasó va aparte.",
    "- Nunca se cambian de número ni se vuelven a usar.",
    "- Lo que es de la persona o del negocio (canceló, el cupón ya se usó, falta un nombre) no lleva código ni avisa. Esas claves están, con su motivo, en `src/errores/sin-codigo.ts`.",
    "",
    "## Las clases",
    "",
    "| Clase | Qué es | Cuándo manda un correo |",
    "|---|---|---|",
    "| Grave | Rompe el producto o la promesa | En la vuelta de diez minutos en que pasó, con un solo caso |",
    "| Nuestro | Lo tenemos que arreglar | Si es nuevo o se repite mucho. Lo que toca dinero, con un solo caso |",
    "| Pasajero | La red o un servicio de otro | Solo si se repite mucho |",
    "| Prueba | Lo mandamos nosotros | Como mucho uno por hora |",
    "",
    "Cualquiera de ellos, si pasa en pleno sorteo oficial (al sellar, en la espera, al sortear, en el show o con el resultado), avisa con un solo caso. Lo demás va en el resumen de cada día.",
  ];
  for (const [zona, lista] of zonas) {
    renglones.push("", `## ${zona}`, "", "| Código | Clase | Qué falla | Qué ve la persona | Qué lo causa | Qué hacer ahora | Dónde se arregla |", "|---|---|---|---|---|---|---|");
    for (const c of lista) {
      const f = catalogo[c];
      const clase = `${CLASE[codigos[c].clase]}${codigos[c].plata ? ", dinero" : ""}`;
      renglones.push(`| \`${c}\` | ${clase} | ${celda(f.titulo)} | ${celda(f.ve)} | ${celda(f.causa)} | ${celda(f.ahora)} | ${celda(f.despues)} Nace en \`${f.archivo}\`. |`);
    }
  }
  return `${renglones.join("\n")}\n`;
}
