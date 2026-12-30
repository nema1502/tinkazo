/**
 * Una página sin la sangría de su HTML: los espacios con que empieza cada renglón no se ven, y en la portada pesaban medio KB ya comprimida.
 * El salto de renglón queda, así que dos palabras o dos etiquetas separadas siguen separadas. Lo de adentro de un guion (la política lleva su
 * huella), de un estilo, de `pre` y de `textarea` no se toca.
 */
export function sinSangria(html) {
  return html.replace(/<(script|style|pre|textarea)\b[^]*?<\/\1>|\n[ \t]+/gi, (parte, etiqueta) => (etiqueta ? parte : "\n"));
}
