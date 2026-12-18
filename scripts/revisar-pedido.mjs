/**
 * Revisa la forma de un pedido contra la guía (CONTRIBUTING.md y docs/git/workflow.md): que la rama
 * se llame <tipo>/issue-<número>-<de-qué-se-trata>, que el título tenga 72 caracteres o menos, que
 * el cuerpo enlace su issue con Closes o Refs y que no traiga líneas de coautoría ni de atribución.
 *
 * Solo avisa. Cada hallazgo sale como un aviso de la corrida (::warning) y en el resumen del
 * trabajo, con cómo se arregla, y el guion termina siempre con 0: no frena ningún pedido. Las ramas
 * de Dependabot se saltean, porque su forma no la elige nadie del equipo.
 *
 * Lo corre .github/workflows/pedido.yml en cada pedido. Lee el pedido del evento de GitHub
 * (GITHUB_EVENT_PATH) y no de variables armadas en el flujo: el título y el cuerpo los escribe
 * quien abre el pedido y no pasan nunca por una línea de comandos.
 *
 * Uso: node scripts/revisar-pedido.mjs
 */
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TIPOS_DE_RAMA = ["feature", "fix", "hotfix", "refactor", "docs", "chore"];
export const LARGO_MAXIMO_DEL_TITULO = 72;

const FORMA = "<tipo>/issue-<número>-<de-qué-se-trata>, por ejemplo fix/issue-123-cierre-de-sala";
const DESCRIPCION = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ESTE_PEDIDO = "Este pedido puede seguir con la rama que tiene: el aviso no frena nada.";

/** Un hallazgo: qué se encontró y cómo se arregla. */
const hallazgo = (clave, titulo, mensaje, arreglo) => ({ clave, titulo, mensaje, arreglo });

/** Lo que dice la guía sobre el nombre, para el arreglo de cualquier problema de la rama. */
const arregloDeRama = (extra = "") =>
  `${extra}La próxima rama nombrala como pide docs/git/workflow.md: ${FORMA}. ${ESTE_PEDIDO}`.trim();

export function revisarRama(rama) {
  const r = String(rama ?? "").trim();
  const [tipo, ...partes] = r.split("/");
  const resto = partes.join("/");
  const titulo = "Nombre de la rama";
  if (partes.length === 0 || !TIPOS_DE_RAMA.includes(tipo)) {
    return [
      hallazgo(
        "rama-tipo",
        titulo,
        `La rama "${r}" no empieza con uno de los tipos de la guía, en minúsculas: ${TIPOS_DE_RAMA.join(", ").replace(/, (?=[^,]*$)/, " o ")}.`,
        arregloDeRama(),
      ),
    ];
  }
  if (!/^issue-\d+(?:-|$)/.test(resto)) {
    return [hallazgo("rama-issue", titulo, `La rama "${r}" no lleva issue- y el número del issue después del tipo.`, arregloDeRama())];
  }
  const descripcion = resto.replace(/^issue-\d+-?/, "");
  if (descripcion === "") {
    return [hallazgo("rama-descripcion", titulo, `La rama "${r}" no dice de qué se trata después del número.`, arregloDeRama())];
  }
  if (!DESCRIPCION.test(descripcion)) {
    return [
      hallazgo(
        "rama-letras",
        titulo,
        `La rama "${r}" lleva mayúsculas, tildes, eñes, guiones bajos u otros signos después del número.`,
        arregloDeRama("Va en minúsculas, sin tildes ni eñes, con las palabras separadas por un guion. "),
      ),
    ];
  }
  return [];
}

/** Las letras como las ve una persona: una tilde compuesta o un emoji cuentan uno. */
const largo = (texto) => [...new Intl.Segmenter("es", { granularity: "grapheme" }).segment(texto)].length;

export function revisarTitulo(titulo) {
  const t = String(titulo ?? "").trim();
  if (t === "") {
    return [hallazgo("titulo-vacio", "Título", "El pedido no tiene título.", "Escribí con el botón Edit qué cambia para quien lo usa, en 72 caracteres o menos.")];
  }
  const n = largo(t);
  if (n <= LARGO_MAXIMO_DEL_TITULO) return [];
  return [
    hallazgo(
      "titulo-largo",
      "Título",
      `El título tiene ${n} caracteres y el tope es ${LARGO_MAXIMO_DEL_TITULO}.`,
      "Acortalo con el botón Edit, al lado del título, y que diga qué cambia para quien lo usa. Al unirse queda como la primera línea del commit en main.",
    ),
  ];
}

/**
 * El cuerpo sin lo que no se publica como texto: los comentarios de la plantilla, los bloques de
 * código y el código en línea. Lo que está ahí se cita, no se dice.
 */
const sinCitas = (cuerpo) =>
  String(cuerpo ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm, "")
    .replace(/(`+)[\s\S]*?\1/g, "");

const ISSUE = String.raw`(?:#|nema1502/tinkazo#|https://github\.com/nema1502/tinkazo/issues/)(\d+)\b`;
// GitHub acepta la palabra con dos puntos o sin ellos: Closes #12 y Closes: #12.
const PALABRAS_DE_LA_GUIA = new RegExp(String.raw`\b(?:closes|refs):?\s+${ISSUE}`, "gi");
const OTRAS_PALABRAS = new RegExp(String.raw`\b(?:close|closed|fix|fixes|fixed|resolve|resolves|resolved):?\s+${ISSUE}`, "i");

/** Un número de issue sin ceros adelante: issue-012 es el 12. */
const numero = (texto) => String(Number(texto));

/** El número del issue que dice la rama, si lo dice. */
const issueDeLaRama = (rama) => {
  const n = /^[a-z]+\/issue-(\d+)(?:-|$)/.exec(String(rama ?? "").trim())?.[1];
  return n === undefined ? undefined : numero(n);
};

export function revisarEnlace(cuerpo, rama) {
  const texto = sinCitas(cuerpo);
  const enlazados = [...texto.matchAll(PALABRAS_DE_LA_GUIA)].map((m) => numero(m[1]));
  const deLaRama = issueDeLaRama(rama);
  const titulo = "Enlace al issue";
  if (enlazados.length === 0) {
    const otra = OTRAS_PALABRAS.exec(texto);
    if (otra) {
      const n = numero(otra[1]);
      return [
        hallazgo(
          "enlace-palabra",
          titulo,
          `El cuerpo enlaza el issue ${n} con otra palabra. La guía usa solo Closes y Refs.`,
          `Cambiala con el botón Edit: Closes #${n} si el pedido deja el issue hecho entero, o Refs #${n} si queda algo.`,
        ),
      ];
    }
    const n = deLaRama ?? "N";
    return [
      hallazgo(
        "enlace-falta",
        titulo,
        "El cuerpo no enlaza su issue.",
        `Agregalo con el botón Edit, en la sección Issue: Closes #${n} si el pedido deja el issue hecho entero, o Refs #${n} si queda algo.`,
      ),
    ];
  }
  if (deLaRama && !enlazados.includes(deLaRama)) {
    const lista = [...new Set(enlazados)].map((n) => `#${n}`).join(", ");
    return [
      hallazgo(
        "enlace-otro-issue",
        titulo,
        `La rama es del issue ${deLaRama}, pero el cuerpo enlaza ${lista}.`,
        `Si el pedido es del issue ${deLaRama}, sumá Refs #${deLaRama} o Closes #${deLaRama} con el botón Edit.`,
      ),
    ];
  }
  return [];
}

const COAUTORIA = /^\s*co-?authored-?by\s*:/i;
const GENERADO = /^\s*(?:\p{Extended_Pictographic}️?\s*)?generated\s+(?:with|by)\b/iu;
const ROBOT = /\u{1F916}/u;
const LARGO_DE_UNA_CITA = 120;

export function revisarAtribuciones(cuerpo) {
  const lineas = sinCitas(cuerpo)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => COAUTORIA.test(l) || GENERADO.test(l) || ROBOT.test(l));
  if (lineas.length === 0) return [];
  const citas = [...new Set(lineas)].map((l) => `"${l.length > LARGO_DE_UNA_CITA ? `${l.slice(0, LARGO_DE_UNA_CITA)}...` : l}"`);
  return [
    hallazgo(
      "atribucion",
      "Líneas de atribución",
      `El cuerpo trae ${citas.length === 1 ? "una línea" : "líneas"} de coautoría o de atribución: ${citas.join(", ")}.`,
      `${citas.length === 1 ? "Borrala" : "Borralas"} con el botón Edit. Al unirse, el cuerpo pasa a ser el mensaje del commit en main, y ahí no van líneas de coautoría ni de atribución.`,
    ),
  ];
}

export function revisarPedido({ rama, titulo, cuerpo }) {
  if (/^dependabot\//.test(String(rama ?? "").trim())) return { salteado: true, motivo: "Dependabot", hallazgos: [] };
  return {
    salteado: false,
    hallazgos: [...revisarRama(rama), ...revisarTitulo(titulo), ...revisarEnlace(cuerpo, rama), ...revisarAtribuciones(cuerpo)],
  };
}

/** El texto de un comando de la corrida, en una sola línea: un salto del pedido no abre otro comando. */
const escaparDato = (texto) => String(texto).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escaparPropiedad = (texto) => escaparDato(texto).replace(/:/g, "%3A").replace(/,/g, "%2C");

export function comandoDeAviso({ titulo, mensaje, arreglo }) {
  return `::warning title=${escaparPropiedad(titulo)}::${escaparDato(`${mensaje} ${arreglo}`)}`;
}

/** Lo que viene del pedido, para que en el resumen se lea como texto y no como marcado. */
const comoTexto = (texto) =>
  String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_[\]|#])/g, "\\$1");

export function resumen({ salteado, motivo, hallazgos }) {
  const partes = ["## Revisión del pedido", "", "Esta revisión solo avisa: no frena el pedido ni su unión.", ""];
  if (salteado) {
    partes.push(`Pedido de ${comoTexto(motivo)}: su forma no se revisa.`);
  } else if (hallazgos.length === 0) {
    partes.push("Todo en orden. La rama, el título, el enlace al issue y el cuerpo siguen la guía.");
  } else {
    partes.push(`${hallazgos.length === 1 ? "Hay una cosa" : `Hay ${hallazgos.length} cosas`} para mirar:`, "");
    for (const h of hallazgos) partes.push(`- **${comoTexto(h.titulo)}.** ${comoTexto(h.mensaje)} ${comoTexto(h.arreglo)}`);
    partes.push("", "La guía entera está en CONTRIBUTING.md y en docs/git/workflow.md.");
  }
  return `${partes.join("\n")}\n`;
}

/** Lee el evento, avisa y escribe el resumen. Devuelve siempre 0. */
export function correr({ env = process.env, escribir = (linea) => console.log(linea) } = {}) {
  let resultado;
  try {
    if (!env.GITHUB_EVENT_PATH) throw new Error("falta GITHUB_EVENT_PATH");
    const evento = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    const pedido = evento?.pull_request;
    if (!pedido || typeof pedido !== "object") throw new Error("el evento no trae un pedido");
    resultado = revisarPedido({ rama: pedido.head?.ref, titulo: pedido.title, cuerpo: pedido.body });
  } catch (e) {
    escribir(
      comandoDeAviso({
        titulo: "Revisión del pedido",
        mensaje: `La revisión no se pudo hacer (${e instanceof Error ? e.message : String(e)}).`,
        arreglo: "No frena el pedido. Si se repite, avisá en el pedido.",
      }),
    );
    return 0;
  }
  for (const h of resultado.hallazgos) escribir(comandoDeAviso(h));
  if (resultado.salteado) escribir(`Pedido de ${resultado.motivo}: su forma no se revisa.`);
  else if (resultado.hallazgos.length === 0) escribir("La rama, el título, el enlace al issue y el cuerpo siguen la guía.");
  if (env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(env.GITHUB_STEP_SUMMARY, resumen(resultado));
    } catch {
      // Sin resumen quedan los avisos, que ya salieron.
    }
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = correr();
}
