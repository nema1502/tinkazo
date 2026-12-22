/** Las partes del ensayo (scripts/ensayo-v3.mjs). Cada una arma su red, hace lo suyo, la apaga y devuelve su resumen. */
import { alReves } from "./al-reves.mjs";
import { crearCadena } from "./cadena.mjs";
import { CUANTOS_CASOS, correrCasos } from "./casos.mjs";
import { cargarReferencia } from "./cargar.mjs";
import { aLaHoraDeHoy, aLaHoraDeLosArchivos } from "./correr.mjs";
import { crearDrand } from "./drand.mjs";
import { desplegar } from "./despliegue.mjs";
import { VIDAS_CORTAS, durable, sacada } from "./durable.mjs";
import { EVENTOS, NOCHES, NO_ENTRAN_HOY, leerNoches } from "./noches.mjs";
import { comprobarHoras, textoDeLasHoras } from "./horas.mjs";
import { QUE_NO_ES_EL_ALQUILER, crearNumeros, enTablaDeTexto, entero, medio, segundos } from "./numeros.mjs";
import { FRASE, IMAGEN, levantarRed } from "./red.mjs";

/** Arma una red con el contrato subido, y la apaga pase lo que pase. */
export async function conLaRed({ decir, hora = null, cambios = null }, hacer) {
  const S = await cargarReferencia();
  decir("Armando la red");
  const red = await levantarRed({ hora, cambios, decir });
  let puesto = null;
  try {
    decir("La red contesta. Subiendo el contrato con scripts/deploy-v3.mjs");
    puesto = await desplegar({ red, decir });
    decir(`El contrato es ${puesto.contrato}`);
    const cadena = crearCadena({ S, raiz: red.raiz, passphrase: FRASE, contrato: puesto.contrato });
    cadena.sha256 = puesto.sha256;
    const caja = await cadena.delGrifo();
    return await hacer({ S, red, cadena, caja, puesto, drand: crearDrand(S), numeros: crearNumeros(S) });
  } finally {
    await red.apagar();
    puesto?.borrar();
  }
}

/** Lo del despliegue que va al archivo de los números. */
const soloDatos = ({ contrato, sha256, primeraSala, segundos, cobrado }) => ({ contrato, sha256, primeraSala, segundos, cobrado });

/** Las noches de un ensayo, una por renglón. Un archivo con varios eventos va junto. */
export function tablaDeNoches(noches, resultados) {
  const renglones = noches.map(({ archivo, eventos }) => {
    const suyos = resultados.filter((r) => r.archivo === archivo);
    const suma = (campo) => suyos.reduce((n, r) => n + r[campo], 0);
    const rojos = suyos.flatMap((r) => r.problemas.map((p) => `${r.nombre}: ${p}`));
    return [archivo, String(eventos.length), String(suma("pasos")), String(suma("fallaron")), String(suma("tandas")), rojos.length ? `**en rojo**: ${rojos.slice(0, 3).join(". ").replace(/\|/g, "/").slice(0, 600)}` : "las tres cuentas dan lo mismo"];
  });
  return enTablaDeTexto(["Noche", "Eventos", "Pasos", "Tenían que fallar y fallaron", "Tandas", "Cómo dio"], renglones);
}

/** El número de sala sale del resultado que guarda el historial (comprobar.mjs): se dice solo si dio en todas. */
const textoDeLasSalas = (resultados) => {
  const bien = resultados.filter((r) => !r.problemas.length).length;
  return `En ${bien} de ${resultados.length} aperturas, el resultado que guarda el historial de la red prueba su número de sala, y con otro número no da.`;
};

/** Que no falte nada: una noche que no corrió no se cuenta como pasada. */
export function loQueFalta(noches, resultados) {
  const mal = [];
  const eventos = noches.reduce((n, x) => n + x.eventos.length, 0);
  if (resultados.length !== eventos) mal.push(`corrieron ${resultados.length} eventos de ${eventos}`);
  for (const { archivo, eventos: suyos } of noches) {
    const pasos = suyos.reduce((n, e) => n + e.steps.length, 0);
    const fallan = suyos.reduce((n, e) => n + e.steps.filter((s) => !s.expect.ok).length, 0);
    const de = resultados.filter((r) => r.archivo === archivo);
    const suma = (campo) => de.reduce((n, r) => n + r[campo], 0);
    if (suma("pasos") !== pasos) mal.push(`${archivo}: se hicieron ${suma("pasos")} pasos de ${pasos}`);
    if (suma("fallaron") !== fallan) mal.push(`${archivo}: fallaron como tenían que fallar ${suma("fallaron")} pasos de ${fallan}`);
  }
  return mal;
}

async function archivos({ decir, solo }) {
  const noches = leerNoches({ solo });
  if (!solo && (noches.length !== NOCHES || noches.flatMap((n) => n.eventos).length !== EVENTOS)) throw new Error(`se esperaban ${NOCHES} noches y ${EVENTOS} eventos`);
  const primera = Math.min(...noches.flatMap((n) => n.eventos.map((e) => e.steps[0].open.time)));
  // Un rato antes de la primera hora: ahí se arma la red y se sube el contrato.
  return conLaRed({ decir, hora: primera - 3_600 }, async ({ S, red, cadena, caja, puesto, drand, numeros }) => {
    decir("Corriendo las noches a la hora de los archivos");
    const resultados = await aLaHoraDeLosArchivos({ cadena, drand, caja, noches, ponerHora: red.ponerHora, anotar: numeros.anotar, decir });
    const horas = await comprobarHoras({ S, cadena, filas: numeros.filas });
    const falta = [...loQueFalta(noches, resultados), ...horas.problemas];
    if (!solo && !horas.dariaOtra) falta.push("ninguna tanda cayó en un bloque donde redondear la hora diera otra ronda");
    const bien = !falta.length && resultados.every((r) => !r.problemas.length);
    const texto = [
      `Las ${noches.length} noches enteras, cada llamada en un bloque de la hora exacta que dice su archivo, con los números de drand de esas rondas. El archivo desplegado es \`${puesto.sha256}\`, en \`${IMAGEN}\`.`,
      tablaDeNoches(noches, resultados),
      textoDeLasSalas(resultados),
      ...falta.map((f) => `**Falta:** ${f}`),
      textoDeLasHoras(horas),
      "### Los números",
      numeros.tabla({ conTiempos: false }),
      QUE_NO_ES_EL_ALQUILER,
    ].join("\n\n");
    return { titulo: "Las 14 noches a la hora de los archivos", bien, texto, datos: { puesto: soloDatos(puesto), resultados, horas, falta, filas: numeros.filas } };
  });
}

async function hoy({ decir, solo }) {
  const noches = leerNoches({ solo }).filter((n) => !(n.archivo in NO_ENTRAN_HOY));
  return conLaRed({ decir }, async ({ S, cadena, caja, puesto, drand, numeros }) => {
    decir("Corriendo las noches a la hora de hoy, y lo que sale mal");
    const cajaDeLosCasos = await cadena.delGrifo();
    const [resultados, casos] = await Promise.all([
      aLaHoraDeHoy({ cadena, drand, caja, noches, anotar: numeros.anotar, decir }),
      correrCasos({ cadena, caja: cajaDeLosCasos, drand, numeros, decir }),
    ]);
    const horas = await comprobarHoras({ S, cadena, filas: numeros.filas });
    const falta = [...loQueFalta(noches, resultados), ...(casos.length === CUANTOS_CASOS ? [] : [`corrieron ${casos.length} casos de ${CUANTOS_CASOS}`]), ...horas.problemas];
    const bien = !falta.length && resultados.every((r) => !r.problemas.length) && casos.every((c) => c.rojo === null);
    const texto = [
      `El contrato se subió con \`scripts/deploy-v3.mjs\` en ${puesto.segundos} segundos, con todos sus frenos. El archivo es \`${puesto.sha256}\`, en \`${IMAGEN}\`.`,
      "### Las noches, con la hora de verdad",
      tablaDeNoches(noches, resultados),
      textoDeLasSalas(resultados),
      ...falta.map((f) => `**Falta:** ${f}`),
      "### Lo que sale mal en la vida real",
      enTablaDeTexto(["Qué pasa", "Cómo dio"], casos.map((c) => [c.nombre, c.rojo === null ? c.dio : `**en rojo**: ${c.rojo.replace(/\|/g, "/")}`])),
      "### La hora de los bloques",
      textoDeLasHoras(horas),
      `Estas corren solo a la hora de los archivos: ${Object.entries(NO_ENTRAN_HOY).map(([n, por]) => `${n} (${por})`).join(", ")}.`,
      `drand publicó cada número ${segundos(medio(drand.demoras))} s después de que nació, de medio, en ${drand.demoras.length} rondas esperadas.`,
      "### Los números",
      numeros.tabla({ conTiempos: true }),
      QUE_NO_ES_EL_ALQUILER,
    ].join("\n\n");
    return { titulo: "El despliegue, las noches de hoy y lo que sale mal", bien, texto, datos: { puesto: soloDatos(puesto), resultados, casos, horas, falta, demoras: drand.demoras, filas: numeros.filas } };
  });
}

/** Una hora de hace meses, con lugar por delante para los días que la marca tarda en archivarse. */
const HACE_MESES = 1_780_000_000;

async function laDurable({ decir }) {
  const vencida = await conLaRed({ decir, hora: HACE_MESES }, (ctx) => durable({ ...ctx, decir }));
  const fuera = await conLaRed({ decir, cambios: VIDAS_CORTAS }, (ctx) => sacada({ ...ctx, decir }));
  const tabla = ({ pasos }) => enTablaDeTexto(["Qué", "Qué dio"], pasos);
  const texto = [
    "### Vencida y todavía en el estado",
    `Con las vidas de la red de prueba: la marca nace con ${entero(vencida.minima)} bloques. Se saltó del bloque ${entero(vencida.antes.bloque)} al ${entero(vencida.despues.bloque)} con el modo de pruebas de stellar-core.`,
    tabla(vencida),
    "### Ya sacada del estado",
    `En otra red, sin saltos. De los límites de la red de prueba cambian dos: ${Object.entries(VIDAS_CORTAS).map(([k, v]) => `\`${k}\` en ${v}`).join(" y ")}.`,
    tabla(fuera),
  ].join("\n\n");
  return { titulo: "La clave durable, con su marca archivada", bien: true, texto, datos: { vencida, fuera } };
}

async function elReves({ decir }) {
  return conLaRed({ decir }, async (ctx) => {
    const dio = await alReves({ ...ctx, decir });
    const texto = enTablaDeTexto(["Qué se cambió", "Dio rojo", "Qué dijo"], dio.map((d) => [d.nombre, d.nombre.includes("sin ninguna") ? "no, y está bien" : d.bien ? "sí" : "**NO**", d.texto.replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 260)]));
    return { titulo: "El ensayo puesto a prueba: con algo mal, da rojo", bien: dio.every((d) => d.bien), texto, datos: { dio } };
  });
}

export const PARTES = Object.freeze({ hoy, archivos, durable: laDurable, "al-reves": elReves });
