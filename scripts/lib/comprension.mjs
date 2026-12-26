/**
 * ¿Se ve quién va adelante, y cuánto tarda en leerse quién ganó? Lo que decide `scripts/audit-comprension.mjs`, puro y sin navegador. Mira lo que el
 * grabador leyó de la pantalla (`comprension-pagina.mjs`) y lo compara con lo que dice el plan del juego. Nada de esto cambia quién gana.
 */

/** La letra que se lee de cerca y la que se lee desde el fondo, en píxeles: la regla de la sala (`LEGIBLE`, `src/games/pixi/letra.ts`). */
export const LETRA = { 1080: { cerca: 28, fondo: 48 }, 390: { cerca: 16, fondo: 22 } };
/** El medio píxel que se perdona por el redondeo, como en `seLee`. */
const REDONDEO = 0.5;
/** Desde qué opacidad cuenta un texto, y cuánto más grande o más prendido que el resto tiene que estar un nombre para que se note. */
const SE_VE = 0.6, MAS_GRANDE = 1.04, MAS_PRENDIDO = 1.3;
/**
 * Con menos de media llama de ventaja van iguales: corren en carriles separados y se las mira de costado, y con un tercio (mirado en las capturas, a
 * tamaño real) no hay forma de decir cuál va primera.
 */
const IGUALES = 0.5;
/** Lo menos que la flecha se queda en un gajo para que señale a alguien, en segundos. Más rápido, la rueda gira y no señala a nadie. */
const SENALA = 0.5;

/**
 * Lo que tarda en irse alguien, en segundos de verdad: en la piñata, 1,4 desde que su dulce sale hasta que lo ataja. En ese rato se la ve saliendo, y no
 * cuenta como que está adentro ni afuera.
 */
const SALE = 1.5;

/**
 * Las metas. Se fijaron el 25 de diciembre de 2026 mirando los ocho juegos antes de escribir el número, y no se bajan para que uno pase: si no llega, se
 * arregla el juego.
 *
 * - `parte`: en tres de cada cuatro instantes se ve quién va adelante. Quien levanta la vista del celular casi siempre lo encuentra. Donde el nombre de
 *   quien sale pierde el color, se ve entre el 92 y el 100 % del juego. La carrera no puede llegar ahí, porque en la recta final esconde a propósito
 *   quién va primera (`scripts/medir-sorpresa.mjs` lo exige), y con todo pasa de esta meta.
 * - `tramo`: lo más largo que puede pasar sin que se vea, en segundos. El final a propósito de la carrera dura 3,6. Con más de cuatro, quien mira se
 *   pierde.
 * - `lee`: del golpe a poder leer el nombre, en segundos. Es lo que la sala tarda en gritar.
 * - `queda`: hasta cuándo tiene que seguir a la vista, en segundos desde que se lo anuncia. La escena fija se cierra sola a los tres.
 * - La letra es la regla de la sala (`LETRA`): el nombre de quien ganó es lo principal, y va con la de leer desde el fondo.
 */
export const METAS = { parte: 0.75, tramo: 4, lee: 1, queda: 2.5 };

const mediana = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? 0;
const legible = (n, pantalla) => n[4] >= LETRA[pantalla].cerca - REDONDEO && n[5] >= SE_VE && n[7] === 1;
/** El nombre de alguien se destaca: se lee, y es el más grande o el más prendido de los que hay a la vista, o el único en una ficha clara. `con`: quienes se destacan con él. */
function seDestaca(nombres, i, pantalla, con = []) {
  const suyo = nombres.find((n) => n[0] === i), otros = nombres.filter((n) => n[0] !== i && !con.includes(n[0]) && n[5] >= SE_VE);
  return !!suyo && legible(suyo, pantalla) && (otros.every((n) => suyo[4] >= n[4] * MAS_GRANDE || suyo[5] >= n[5] * MAS_PRENDIDO) || (!!suyo[8] && otros.every((n) => !n[8])));
}

/**
 * Un instante del juego: qué no coincide entre lo que se ve y lo que dice el plan. Vacío si se entiende, `null` si no hay nada que ver (en la carrera,
 * antes de que arranquen y después del cruce, y en la rueda, mientras gira tan rápido que no señala a nadie). `llegaron`: quienes ya se vieron adentro. A
 * quien todavía no llegó a su lugar no se lo cuenta afuera. `corren`: ya largaron. Con mucha gente, antes hay una clasificatoria por turnos, que no es carrera.
 * `saliendo`: a quienes se los ve irse en este rato, y `cuentas`: lo que el contador puede decir mientras tanto.
 * `yaSalieron`: ya se fue alguien. Desde ahí, quien sigue tiene que estar a la vista, y tiene que leerse quién sigue o cuántas quedan. Hasta ahí están
 * todas las personas, y no hay nada que distinguir.
 * `respaldo`: es el dibujo en dos dimensiones, que no dice dónde va cada persona: ahí se juzga por los nombres y el contador. En los demás, que falte la
 * gente es que no se ve. `hayFlecha`: en algún momento de la corrida se vio a quién señala la flecha.
 * Nada a la vista nunca se entiende: que no haya con qué objetar no alcanza.
 */
export function noSeEntiende(m, { forma, pantalla, cuerpo = 1.5, llegaron = null, quieta = Infinity, corren = true, saliendo = null, cuentas = null, yaSalieron = false, respaldo = false, hayFlecha = false, W = Infinity, H = Infinity }) {
  const mal = new Set();
  if (forma === "carrera") {
    if (!corren || m.paso[0] === "gano") return null;
    const lider = m.adelante[0], primera = Math.max(...(m.puestos ?? []).map((p) => p[1])), suya = m.puestos?.find((p) => p[0] === lider);
    if (!m.puestos?.length && !respaldo) mal.add("no se ve dónde va cada una");
    if (m.puestos?.length && (!suya || suya[1] < primera - IGUALES * cuerpo)) mal.add("en la pantalla va primera otra");
    if (!seDestaca(m.nombres, lider, pantalla)) mal.add("no se distingue el nombre de quien va adelante");
    return [...mal];
  }
  if (forma === "rueda") {
    if (quieta < SENALA) return null;
    if (!m.flechas?.length) return hayFlecha ? ["no se ve a quién señala la flecha"] : null;
    const senaladas = m.flechas.map((x) => x[0]);
    for (const [i, px, alfa, entera] of m.flechas) {
      if (i < 0) {
        // Con más de veinticuatro personas cada gajo es de varias, y sus nombres van en una lista.
        const lista = m.nombres.filter((n) => n[5] >= SE_VE);
        if (lista.some((n) => !m.adelante.includes(n[0]))) mal.add("bajo la flecha hay otra persona");
        if (!lista.some((n) => legible(n, pantalla))) mal.add("no se lee el nombre que señala la flecha");
        continue;
      }
      if (!m.adelante.includes(i)) mal.add("bajo la flecha hay otra persona");
      if (!(px >= LETRA[pantalla].cerca - REDONDEO && alfa >= SE_VE && entera) && !seDestaca(m.nombres, i, pantalla, senaladas)) mal.add("no se lee el nombre que señala la flecha");
    }
    return [...mal];
  }
  const siguen = new Set(m.adelante), nombres = m.nombres.filter((n) => n[5] >= SE_VE), apagado = new Set(nombres.filter((n) => n[6]).map((n) => n[0]));
  for (const [i, adentro] of m.cuerpos ?? []) {
    if (saliendo?.has(i)) continue;
    if (adentro && !siguen.has(i) && !apagado.has(i)) mal.add("quien salió todavía se ve adentro");
    if (!adentro && siguen.has(i) && (!llegaron || llegaron.has(i))) mal.add("quien sigue se ve afuera");
  }
  for (const [i, , , , , , apagada] of nombres) {
    if (saliendo?.has(i)) continue;
    if (apagada && siguen.has(i)) mal.add("el nombre de quien sigue está apagado");
    if (!apagada && !siguen.has(i)) mal.add("el nombre de quien salió se ve igual que los que siguen");
  }
  // Quien sigue y no se ve por ningún lado, ni su cuerpo ni su nombre: la sala no sabe si sigue.
  const aLaVista = ([, , x, y, alto]) => x === undefined || (x !== null && x >= 0 && x <= W && y + alto / 2 >= 0 && y + alto / 2 <= H);
  const cuerpos = (m.cuerpos ?? []).filter(aLaVista);
  if (yaSalieron) {
    const seVen = new Set([...cuerpos, ...nombres].map((x) => x[0]));
    if (!respaldo && m.adelante.some((i) => !seVen.has(i) && !saliendo?.has(i))) mal.add("hay gente que sigue y no se ve");
    if (m.quedan === undefined && !nombres.some((n) => siguen.has(n[0]) && !n[6] && legible(n, pantalla))) mal.add("no se lee quién sigue ni cuántas personas quedan");
  } else if (m.quedan === undefined && !nombres.length && !cuerpos.length) mal.add("no se ve nada");
  if (m.quedan !== undefined && !(cuentas ?? new Set([siguen.size])).has(m.quedan)) mal.add("el contador dice otra cosa");
  return [...mal];
}

/** Quiénes terminaron primeros según la pantalla: `cuantos`, o más si no se distingue. En la carrera van en el orden en que se las ve llegar, y ahí el orden cuenta. */
export function primerosEnLaPantalla(r, cuantos) {
  const f = r.final;
  if (r.forma === "carrera") return [...((r.cruce ?? f).puestos ?? [])].sort((a, b) => b[1] - a[1]).slice(0, cuantos).map((p) => p[0]);
  if (r.forma === "rueda") {
    if (f.flechas?.every((x) => x[0] >= 0)) return f.flechas.map((x) => x[0]);
    // En un gajo de varias personas, quien quedó se sabe por los nombres: los únicos que siguen a la vista, o el que se destaca.
    const nombres = (r.muestras.findLast((m) => m.nombres.length)?.nombres ?? []).filter((n) => n[5] >= SE_VE);
    return (nombres.length === cuantos ? nombres : nombres.filter((n) => seDestaca(nombres, n[0], r.caso.pantalla))).map((n) => n[0]);
  }
  const senal = [...new Set([...(f.senal ?? []), ...(r.despues?.senal ?? [])])];
  if (senal.length) return senal;
  // Las últimas que se vieron adentro. Con varios premios, en Bolillas cada quien levanta la suya un momento antes del golpe final.
  const ultima = new Map();
  [...r.muestras, f].forEach((m, k) => { for (const [i, adentro] of m.cuerpos ?? []) if (adentro) ultima.set(i, k); });
  const orden = [...ultima].sort((a, b) => b[1] - a[1]), corte = orden[cuantos - 1]?.[1];
  // Si empatan más de las que ganan, no se sabe quién fue: van todas, y no coincide.
  return orden.filter(([, k]) => k >= (corte ?? 0)).map(([i]) => i);
}

/** Las cuatro medidas de una corrida. */
export function medir(r) {
  const { pantalla } = r.caso, ganan = r.pose.winners, respaldo = r.caso.motor === "2d", hayFlecha = r.muestras.some((m) => m.flechas?.length);
  const hasta = (k) => r.muestras[k + 1]?.v ?? r.final.v, llegaron = new Set(), cuerpo = mediana(r.muestras.flatMap((m) => m.cuerpo ?? [])) || undefined;
  /** Cuánto se queda la flecha en el gajo de la muestra `k`. */
  const quieta = (k) => {
    const gajo = (j) => r.muestras[j]?.flechas?.[0]?.[5];
    let a = k, b = k;
    while (a > 0 && gajo(a - 1) === gajo(k)) a--;
    while (b < r.muestras.length - 1 && gajo(b + 1) === gajo(k)) b++;
    return hasta(b) - r.muestras[a].v;
  };
  // La carrera empieza cuando largan, y la rueda, cuando se mueve. Si no se ve la flecha, cuando el plan dice que ya va en otra persona.
  const [una] = r.muestras, seMueve = (m) => (m.flechas?.length && una.flechas?.length ? m.flechas[0][5] !== una.flechas[0][5] : m.adelante.join() !== una.adelante.join());
  const primero = r.muestras.findIndex((m) => (r.forma === "carrera" ? m.paso[0] === "empezo" && m.paso[2] > 0 : r.forma !== "rueda" || seMueve(m)));
  // Cuándo dice el plan que se fue cada quien.
  const seFue = new Map();
  if (r.forma === "de-pie") r.muestras.forEach((m, k) => { for (const i of r.muestras[k - 1]?.adelante ?? []) if (!m.adelante.includes(i)) seFue.set(i, m.v); });
  const mirados = r.muestras.map((m, k) => {
    for (const [i, adentro] of m.cuerpos ?? []) if (adentro) llegaron.add(i);
    const saliendo = new Set([...seFue].filter(([, v]) => Math.abs(m.v - v) <= SALE).map(([i]) => i)), cerca = r.muestras.filter((x) => Math.abs(x.v - m.v) <= SALE);
    return { m, dura: hasta(k) - m.v, mal: noSeEntiende(m, { forma: r.forma, pantalla, cuerpo, llegaron, quieta: r.forma !== "rueda" ? Infinity : k < primero ? 0 : quieta(k), corren: primero >= 0 && k >= primero, saliendo, cuentas: new Set(cerca.map((x) => x.adelante.length)), yaSalieron: m.v >= Math.min(...seFue.values()), respaldo, hayFlecha, W: r.W, H: r.H }) };
  }).filter((x) => x.mal);
  const total = mirados.reduce((s, x) => s + x.dura, 0);
  let bien = 0, van = 0, desde = 0, peor = { dura: 0, desde: 0, hasta: 0, t: 0, porque: [] }, porque = new Set();
  const motivos = {};
  for (const { m, dura, mal } of mirados) {
    for (const q of mal) motivos[q] = (motivos[q] ?? 0) + dura;
    if (!mal.length) {
      bien += dura;
      van = 0;
      porque = new Set();
      continue;
    }
    if (!van) desde = m.t;
    van += dura;
    for (const q of mal) porque.add(q);
    if (van > peor.dura) peor = { dura: van, desde, hasta: m.t, t: (desde + m.t) / 2, porque: [...porque] };
  }
  const vistos = primerosEnLaPantalla(r, ganan.length), estan = vistos.length === ganan.length && vistos.every((x) => ganan.includes(x));
  // Con varios premios, en la carrera la primera en llegar es la del primero. En los demás juegos no hay un orden que se vea.
  const enOrden = r.forma !== "carrera" || vistos.every((x, k) => x === ganan[k]);
  const tardo = r.corona - r.golpe, { cerca } = LETRA[pantalla];
  // El anuncio, hasta donde tiene que seguir a la vista: después la escena fija se cierra sola.
  const anuncio = r.anuncio.filter((a) => a[0] <= METAS.queda), seAnuncia = (x) => !!x && x[1] >= SE_VE;
  // Alguien que no ganó, en el anuncio y tan grande como quien ganó: la sala lee ese nombre.
  const chico = new Map(anuncio.map((a) => [a[0], Math.min(...a.slice(1).filter(seAnuncia).map((x) => x[0]))]));
  const colado = (r.colados ?? []).find(([t, , px, alfa]) => alfa >= SE_VE && chico.has(t) && (px >= chico.get(t) || chico.get(t) === Infinity))?.[1] ?? null;
  // Desde cuándo se lee cada nombre, y sin volver a perderse.
  const leidos = ganan.map((_, k) => {
    let desdeCuando = null;
    for (const a of anuncio) {
      const x = a[k + 1];
      desdeCuando = seAnuncia(x) && x[0] >= cerca - REDONDEO ? desdeCuando ?? a[0] : null;
    }
    return desdeCuando;
  });
  // La letra, de los cuadros en que el nombre está: cuánto tarda en salir es la otra medida.
  const letras = ganan.map((_, k) => mediana(anuncio.filter((a) => a[0] >= 1 && seAnuncia(a[k + 1])).map((a) => a[k + 1][0])));
  return {
    parte: total ? bien / total : null, tramo: peor, motivos, mirado: total,
    vistos, gano: estan && enOrden && colado === null, enContra: colado !== null ? `en el anuncio se lee también a la persona ${colado}` : estan ? `llegan en otro orden: ${vistos.join(", ")}` : `se ve ${vistos.join(", ") || "a nadie"}`,
    lee: leidos.some((x) => x === null) ? null : Math.max(...leidos) + tardo,
    letra: Math.min(...letras),
  };
}

/**
 * Las roturas de mentira, para comprobar que el auditor se da cuenta: cada una tiene que poner en rojo su medida y ninguna otra. `tarde`, `ilegible` y
 * `colado` (se anuncia también a alguien que no ganó) rompen la página de verdad (`comprension-pagina.mjs`). Las otras cambian lo que se leyó: `ganador`
 * (quien termina primero en la pantalla no es quien ganó), `adelante` (quien va adelante se ve igual que los demás) y `vacia` (no se dibuja nada).
 */
export const ROTURAS = { ganador: "gano", colado: "gano", adelante: "adelante", vacia: "adelante", tarde: "lee", ilegible: "letra" };
export function romperLectura(r, cual) {
  const c = structuredClone(r);
  if (cual === "ganador") {
    const gana = c.pose.winners[0], otra = c.pose.names.findIndex((_, i) => !c.pose.winners.includes(i)), cambia = (i) => (i === gana ? otra : i === otra ? gana : i);
    for (const m of [c.cruce, c.final, c.despues]) {
      for (const lista of [m?.puestos, m?.flechas, m?.cuerpos]) for (const x of lista ?? []) x[0] = cambia(x[0]);
      if (m?.senal) m.senal = m.senal.map(cambia);
    }
    // En un gajo de varias personas, quien ganó se lee en los últimos nombres.
    if (c.forma === "rueda" && r.final.flechas?.some((x) => x[0] < 0)) for (const m of c.muestras.slice(-4)) for (const x of m.nombres) x[0] = cambia(x[0]);
  }
  // Los últimos tres segundos quedan como estaban: de ahí se lee quién terminó primero, que es otra medida.
  if (cual === "vacia") for (const m of c.muestras.slice(0, -24)) {
    m.nombres = [];
    for (const x of ["cuerpos", "puestos", "flechas", "quedan"]) delete m[x];
  }
  if (cual === "adelante") {
    for (const m of c.muestras.slice(0, -24)) {
      for (const x of m.nombres) [x[4], x[5], x[6], x[8]] = [c.forma === "rueda" ? 0 : 20, 1, 0, 0];
      for (const x of m.cuerpos ?? []) x[1] = 1;
      for (const x of m.flechas ?? []) x[1] = 0;
    }
  }
  return c;
}

/**
 * Lo que tiene que pasar con el juego roto, por medida: la suya falla en todas las corridas que sanas la pasaban, y las otras tres dicen lo mismo que
 * sin romper. Si ninguna la pasaba, el rojo ya estaba y no prueba nada: eso también falla. `rotas` y `sanas` van en el mismo orden.
 */
export function comprobarRotura(cual, rotas, sanas, pantalla) {
  const roto = comprobar(juntar(rotas), pantalla), sano = comprobar(juntar(sanas), pantalla);
  return roto.map((c, k) => {
    if (c.medida !== ROTURAS[cual]) return { ...c, nombre: `sigue igual: ${c.nombre}`, ok: c.ok === sano[k].ok };
    const pasa = (m) => comprobar(juntar([m]), pantalla)[k].ok, servian = rotas.filter((_, i) => pasa(sanas[i])), caen = servian.filter((m) => !pasa(m)).length;
    return { ...c, nombre: `falla: ${c.nombre}`, ok: servian.length > 0 && caen === servian.length, detalle: servian.length ? `falla en ${caen} de las ${servian.length} corridas que la pasaban. ${c.detalle}` : `no se puede probar acá: sin romper nada ya fallaba en todas. ${c.detalle}` };
  });
}

const peor = (xs, mejor) => xs.reduce((a, b) => (mejor(a, b) ? b : a));
/**
 * Junta las corridas de un juego en una pantalla. `medidas`: `[{ caso, ...medir(r) }]`. La parte que se entiende es la del grupo (misma cantidad de
 * personas y de premios) al que peor le va, en promedio de sus semillas. Lo demás, la peor corrida.
 */
export function juntar(medidas) {
  const grupos = new Map();
  for (const m of medidas) {
    const g = `${m.caso.n} personas, ${m.caso.nw} ${m.caso.nw === 1 ? "premio" : "premios"}`;
    grupos.set(g, [...(grupos.get(g) ?? []), m]);
  }
  const partes = [...grupos].map(([g, ms]) => ({ g, parte: ms.some((m) => m.parte === null) ? null : ms.reduce((s, m) => s + m.parte, 0) / ms.length }));
  const motivos = {}, mirado = medidas.reduce((s, m) => s + m.mirado, 0);
  for (const m of medidas) for (const [q, v] of Object.entries(m.motivos)) motivos[q] = (motivos[q] ?? 0) + v;
  return {
    corridas: medidas.length,
    parte: peor(partes, (a, b) => a.parte !== null && (b.parte === null || b.parte < a.parte)),
    tramo: peor(medidas, (a, b) => b.tramo.dura > a.tramo.dura),
    gano: medidas.filter((m) => m.gano).length, noGano: medidas.find((m) => !m.gano) ?? null,
    lee: peor(medidas, (a, b) => a.lee !== null && (b.lee === null || b.lee > a.lee)),
    letra: peor(medidas, (a, b) => b.letra < a.letra),
    motivos: Object.entries(motivos).map(([q, v]) => [q, mirado ? v / mirado : 0]).sort((a, b) => b[1] - a[1]),
  };
}

const coma = (v, d = 1) => v.toFixed(d).replace(".", ",");
const decir = (c) => `${c.n} personas, ${c.nw} ${c.nw === 1 ? "premio" : "premios"}, semilla ${c.semilla}`;
/** Las cuatro comprobaciones de un juego en una pantalla: la clave de su medida, si pasa y con qué números. */
export function comprobar(j, pantalla) {
  const { cerca, fondo } = LETRA[pantalla], [motivo, cuanto] = j.motivos[0] ?? [], { tramo } = j.tramo;
  const seEntiende = j.parte.parte !== null && j.parte.parte >= METAS.parte && j.tramo.tramo.dura <= METAS.tramo;
  return [
    { medida: "adelante", nombre: "se ve quién va adelante", ok: seEntiende, detalle: j.parte.parte === null ? "no hay con qué medirlo" : `${Math.round(j.parte.parte * 100)} % del juego (${j.parte.g}), lo más largo sin verse ${coma(j.tramo.tramo.dura)} s (${decir(j.tramo.caso)}, desde el segundo ${coma(tramo.desde)})${tramo.dura ? `: ${tramo.porque.join(" y ")}` : ""}${motivo ? `. Lo que más pasa, el ${Math.round(cuanto * 100)} % del tiempo: ${motivo}` : ""}` },
    { medida: "gano", nombre: "quien termina primero en la pantalla es quien ganó", ok: j.gano === j.corridas, detalle: `${j.gano} de ${j.corridas}${j.noGano ? `. No: ${decir(j.noGano.caso)}, ${j.noGano.enContra}` : ""}` },
    { medida: "lee", nombre: `el nombre de quien ganó se lee antes de ${coma(METAS.lee, 0)} s`, ok: j.lee.lee !== null && j.lee.lee <= METAS.lee, detalle: j.lee.lee === null ? `no se llegó a leer con ${cerca} px, o se fue antes de ${coma(METAS.queda)} s (${decir(j.lee.caso)})` : `${coma(j.lee.lee, 2)} s desde el golpe` },
    { medida: "letra", nombre: "ese nombre se lee desde el fondo", ok: j.letra.letra >= fondo - REDONDEO, detalle: `letra de ${coma(j.letra.letra, 0)} px, hacen falta ${fondo}` },
  ];
}
