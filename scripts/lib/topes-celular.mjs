import { juegoBase } from "../../src/games/ediciones.ts";

/**
 * Los topes de trabajo de cada juego en un celular (`topes-celular.json`), contra lo que contó `probar-celular.mjs`.
 *
 * Se mira el peor 5 % de los cuadros y con la cantidad de gente que más pide. De los puntos, el cuadro del medio: se cuentan en uno de
 * cada dieciséis, y el peor cambia según cuál tocó. Lo que no está anotado también es una falla: un juego nuevo
 * entra con sus topes. Una edición no: tiene que entrar en los de su juego (`ediciones.ts`).
 */
const QUE = {
  llamadas: { nombre: "llamadas de dibujo por cuadro", de: (f) => (f.tres?.llamadas95 ?? 0) + (f.pixi?.llamadas95 ?? 0) },
  triangulos: { nombre: "triángulos por cuadro", de: (f) => (f.tres?.tri95 ?? 0) + (f.pixi?.tri95 ?? 0) },
  puntos: { nombre: "puntos pintados por cuadro", de: (f) => (f.tres?.pintados ?? 0) + (f.pixi?.pintados ?? 0) },
  programas: { nombre: "programas armados en un mismo cuadro, con el juego ya andando", de: (f) => f.programasDeGolpe ?? 0 },
};

/**
 * Lo que no es un número: un juego que se corta pide menos trabajo que uno sano, y pasaría todos los topes. De cada corrida, si llegó a
 * quien gana, si algún cuadro lanzó un error y si dibujó en sus dos etapas.
 */
export function rotos(corridas) {
  const mal = [];
  for (const { juego, n, llego, errores = [], etapas = {} } of corridas) {
    const de = `${juego} con ${n}`;
    if (!llego) mal.push(`${de}: no llegó a quien gana`);
    if (errores.length) mal.push(`${de}: errores: ${errores.length}, el primero, ${errores[0]}`);
    for (const etapa of ["juego", "final"]) if (!etapas[etapa]) mal.push(`${de}: no dibujó nada en la etapa ${etapa}`);
  }
  return mal;
}

/** La respuesta trae el número público de una ronda (`/public/123` o `/rounds/123`). */
export const esUnNumero = ({ url, status }) => status === 200 && /\/(?:public|rounds)\/\d+$/.test(new URL(url).pathname);

/**
 * Con el título arriba (`probar-celular.mjs --titulo`): los programas que la placa arma en un mismo cuadro, y los que quedan para cuando larga.
 * `sinNumero`: el servicio de números públicos no contestó, y no haber medido no es una falla del juego.
 */
export function pasadosDelTitulo(filas, topes, sinNumero = false) {
  const mal = [];
  for (const { juego, llego, errores = [], programas, titulo, larga } of filas) {
    if (!llego) mal.push(`${juego}: el juego no largó después del título`);
    if (errores.length) mal.push(`${juego}: errores: ${errores.length}, el primero, ${errores[0]}`);
    if (!programas) mal.push(`${juego}: no armó ningún programa con el título arriba`);
    const tope = topes[juegoBase(juego)];
    if (!tope) mal.push(`${juego}: faltan sus topes con el título`);
    else {
      if (titulo > tope.titulo) mal.push(`${juego}: ${titulo} programas en un mismo cuadro con el título arriba, y el tope es ${tope.titulo}`);
      if (larga > tope.larga) mal.push(`${juego}: ${larga} programas en un mismo cuadro al largar, y el tope es ${tope.larga}`);
    }
  }
  if (!filas.length && !sinNumero) mal.push("no se contó ningún juego");
  return mal;
}

/** La espera (`probar-espera.mjs`): lo que se pasa de su tope, y lo que dice que está rota o que no se midió nada. */
export function malDeLaEspera(m, topes) {
  if (!m) return ["no hubo espera para medir"];
  const mal = [];
  if (m.errores.length) mal.push(`errores: ${m.errores.length}, el primero, ${m.errores[0]}`);
  if (!m.traza) mal.push("el navegador no entregó lo que midió");
  if (!m.anda) mal.push("el viaje no está en la pantalla, o está parado");
  // El viaje se mueve y la cuenta cambia: una espera viva rehace siempre algo.
  if (m.elementos < topes.elementosMinimo) mal.push(`estilos de ${m.elementos} elementos por segundo: con la espera andando son ${topes.elementosMinimo} o más`);
  if (m.elementos > topes.elementos) mal.push(`estilos de ${m.elementos} elementos por segundo, y el tope es ${topes.elementos}`);
  if (m.largas > topes.largas) mal.push(`tareas largas ${m.largas} ms por segundo, y el tope es ${topes.largas}`);
  return mal;
}

/** El peor número de cada juego, en todas sus etapas y cantidades de gente. */
export function peores(filas) {
  const x = {};
  for (const f of filas) for (const [k, { de }] of Object.entries(QUE)) {
    const suyo = (x[f.juego] ??= {});
    suyo[k] = Math.max(suyo[k] ?? 0, Math.round(de(f)));
  }
  return x;
}

/** Lo que se pasa, dicho para quien lo lee en la CI. Vacío si todo entra. */
export function pasados(filas, topes) {
  const mal = [];
  for (const [juego, suyo] of Object.entries(peores(filas))) for (const [k, { nombre }] of Object.entries(QUE)) {
    const tope = topes[juegoBase(juego)]?.[k];
    if (tope === undefined) mal.push(`${juego}: falta anotar el tope de ${nombre} (ahora son ${suyo[k]})`);
    else if (suyo[k] > tope) mal.push(`${juego}: ${suyo[k]} ${nombre}, y el tope es ${tope}`);
  }
  if (!filas.length) mal.push("no se contó ningún juego");
  return mal;
}
