/**
 * Corre las noches en la red propia, de las dos maneras:
 *
 * - `aLaHoraDeLosArchivos`: el reloj de los bloques lo pone el ensayo (reloj.c), y cada llamada entra en un bloque de la hora exacta que
 *   dice el archivo. Corren las catorce enteras, con sus días en el medio, y la ronda de cada tanda es la del archivo.
 * - `aLaHoraDeHoy`: la red va con la hora de verdad y cada número se espera a que nazca, como en una sala.
 */
import { Evento, Rojo } from "./evento.mjs";
import { comprobarEvento } from "./comprobar.mjs";
import { argumentosDelPaso, claveQueSirve, comoElArchivo, conQuienGano, listaDe, papelesDe, pasoDe, rondasDe } from "./noches.mjs";
import { deA, hastaQue, primerRenglon } from "./util.mjs";

/**
 * Los milisegundos de cada hora: la mitad, de 500 o más. La hora que lee el contrato es la del bloque truncada, y redondearla daría otra
 * ronda solo en algunos de esos (docs/protocolo-v3.md §3).
 */
const MILISEGUNDOS = [0, 620, 250, 880, 499, 500, 130, 750];

const PAPELES = ["organizadora", "aparato", "ajena"];

/** Las cuentas de una noche: una por papel, y una más que solo graba. */
async function cuentasDe(cadena, caja, cuantas) {
  const total = cuantas * (PAPELES.length + 1);
  // El grifo da 10.000 por cuenta: se reparten, y quedan unos cuantos para las comisiones de la caja.
  const todas = await cadena.crearCuentas(caja, total, Math.min(150, Math.floor(9_000 / total)));
  return Array.from({ length: cuantas }, (_, i) => {
    const [organizadora, aparato, ajena, graba] = todas.slice(i * 4, i * 4 + 4);
    return { organizadora, aparato, ajena, graba };
  });
}

function preparar({ cadena, archivo, evento, cuentas, clave, anotar }) {
  const papeles = papelesDe(evento);
  const cuenta = (g) => {
    const papel = papeles.get(g);
    if (!papel) throw new Error(`${evento.name}: una cuenta sin papel`);
    return cuentas[papel];
  };
  const lista = listaDe(evento);
  const durable = (evento.steps.find((s) => s.open).open.flags & 2) !== 0;
  const vivo = new Evento({ cadena, nombre: evento.name === archivo ? archivo : `${archivo}, ${evento.name}`, organizadora: cuentas.organizadora, clave, durable, personas: lista.length, anotar });
  return { archivo, evento, vivo, cuenta, cuentas, lista, pasos: evento.steps.map(pasoDe), rojo: null };
}

/** Hace un paso y comprueba que haya dado lo mismo que el archivo. */
async function hacerPaso(n, paso, args, firma) {
  const { vivo, cuenta, cuentas } = n;
  const opciones = { falla: paso.espera.ok ? null : paso.espera.error };
  if (paso.metodo === "open") return vivo.abrir(args, opciones);
  if (paso.metodo === "seal") return vivo.sellar(cuenta(paso.crudo.by), args, opciones);
  if (paso.metodo === "close") return vivo.cerrar(cuenta(paso.crudo.by), args, opciones);
  return vivo.grabar(cuentas.graba, paso.crudo.batch, firma, opciones);
}

/** Lo que se mira cuando la noche terminó: rehecha desde la red, y cuántas tandas tenía que haber. */
async function alTerminar(cadena, n, trampa) {
  const { vivo, lista, pasos } = n;
  const tandas = pasos.filter((p) => p.espera.ok && (p.metodo === "seal" || (p.metodo === "open" && p.crudo.first))).length;
  const fin = await comprobarEvento({ cadena, id: vivo.id, lista: listaSellada(lista, vivo), desde: vivo.primerBloque, tandas, trampa });
  return { nombre: vivo.nombre, archivo: n.archivo, pasos: vivo.pasos, fallaron: vivo.fallaron, tandas, sala: vivo.sala, elegidos: fin.elegidos, problemas: fin.problemas };
}
/** La lista hasta la última tanda sellada: una noche puede terminar sin sellar ninguna. */
const listaSellada = (lista, vivo) => lista.slice(0, vivo.referencia.batches.at(-1)?.count ?? 0);

const enRojo = (n, e) => {
  if (!(e instanceof Rojo) && process.env.ENSAYO_TRAZA) console.error(e);
  n.rojo = e instanceof Rojo ? e.message : `${n.vivo.nombre}, paso ${n.vivo.pasos}: ${primerRenglon(e)}`;
};
const resultadoDe = (n, fin) => fin ?? { nombre: n.vivo.nombre, archivo: n.archivo, pasos: n.vivo.pasos, fallaron: n.vivo.fallaron, tandas: 0, elegidos: [], problemas: [n.rojo] };

/**
 * Todas las noches a la hora exacta de los archivos. `ponerHora(segundos)` mueve el reloj de los bloques. Las de un mismo segundo van
 * juntas, y las de una misma noche, en orden.
 */
export async function aLaHoraDeLosArchivos({ cadena, drand, caja, noches, ponerHora, anotar, decir, trampa = null }) {
  const { S } = cadena;
  const juegos = await cuentasDe(cadena, caja, noches.length);
  const todas = [];
  for (const [i, { archivo, eventos }] of noches.entries()) {
    const papeles = new Map(eventos.flatMap((e) => [...papelesDe(e)]));
    const cuenta = (g) => juegos[i][papeles.get(g)];
    for (const evento of eventos) {
      const firmas = new Map(await deA(8, [...new Set(rondasDe(evento))], async (r) => [r, await drand.firma(r)]));
      const { clave, da, vueltas } = claveQueSirve({ S, archivo, evento, cuenta, firmas });
      if (vueltas) decir(`  ${evento.name}: con estas cuentas la historia es la misma con la clave ${vueltas}`);
      todas.push({ ...preparar({ cadena, archivo, evento, cuentas: juegos[i], clave, anotar }), da, firmas });
    }
  }

  const agenda = new Map();
  for (const n of todas) {
    n.pasos.forEach((paso, i) => {
      const hora = paso.crudo.time;
      if (!agenda.has(hora)) agenda.set(hora, new Map());
      const deEsa = agenda.get(hora);
      deEsa.set(n, [...(deEsa.get(n) ?? []), i]);
    });
  }
  const horas = [...agenda.keys()].sort((a, b) => a - b);
  const fines = new Map();
  for (const [k, hora] of horas.entries()) {
    ponerHora(hora, MILISEGUNDOS[k % MILISEGUNDOS.length]);
    await hastaQue(`un bloque de la hora ${hora}`, async () => (await cadena.ultimo()).hora === hora, { pausa: 60 });
    await Promise.all(
      [...agenda.get(hora)].map(async ([n, cuales]) => {
        if (n.rojo) return;
        try {
          for (const i of cuales) {
            const paso = n.pasos[i];
            const firma = paso.metodo === "draw" ? n.firmas.get(Number(n.vivo.referencia.batches[paso.crudo.batch - 1].round)) : paso.crudo.prev_round ? n.firmas.get(paso.crudo.prev_round) : null;
            const args = argumentosDelPaso(paso, { cuenta: n.cuenta, hora: (_, valor) => valor, firma });
            const { r, da } = await hacerPaso(n, paso, args, firma);
            if (r.hora !== hora) throw new Rojo(`${n.vivo.nombre}, paso ${i + 1}: entró a la hora ${r.hora} y el archivo dice ${hora}`);
            if (da && !comoElArchivo(paso, da)) throw new Rojo(`${n.vivo.nombre}, paso ${i + 1}: no da lo que dice el archivo`);
            if (paso.metodo === "draw" && da && String(da.selected) !== String(n.da[i].selected)) throw new Rojo(`${n.vivo.nombre}, paso ${i + 1}: salieron ${da.selected} y se había calculado ${n.da[i].selected}`);
          }
          if (cuales.at(-1) === n.pasos.length - 1) fines.set(n, await alTerminar(cadena, n, trampa));
        } catch (e) {
          enRojo(n, e);
        }
      }),
    );
    if ((k + 1) % 40 === 0) decir(`  ${k + 1} de ${horas.length} horas, bloque ${(await cadena.ultimo()).bloque}`);
  }
  return todas.map((n) => resultadoDe(n, fines.get(n)));
}

/** Una noche a la hora de hoy: cada paso espera lo que de verdad hace falta esperar. */
async function hoy({ cadena, drand, n, decir, trampa, torcer }) {
  const { vivo } = n;
  /** Las horas del archivo pasadas a hoy. El mismo pedido repetido lleva la misma: una hora se traduce una sola vez. */
  const pasadas = new Map();
  let ultima = 0;
  const horaDeLaRed = async () => (ultima = (await cadena.ultimo()).hora);
  const aHoy = (campo, valor, crudo) => {
    const llave = `${campo} ${valor}`;
    if (!pasadas.has(llave)) pasadas.set(llave, ultima + (valor - crudo.time));
    return pasadas.get(llave);
  };
  for (const [i, original] of n.pasos.entries()) {
    const ganadora = vivo.referencia.batches[0]?.selected?.[0];
    let paso = conQuienGano(n.archivo, original, ganadora, n.lista, cadena.S);
    if (torcer) paso = torcer(n, paso, i);
    let firma = null;
    if (paso.metodo === "draw") {
      const ronda = vivo.referencia.batches[paso.crudo.batch - 1].round;
      firma = await drand.firma(ronda);
      await hastaQue(`un bloque posterior a la ronda ${ronda}`, async () => (await horaDeLaRed()) >= Number(cadena.S.roundTimeOf(ronda)));
    }
    await horaDeLaRed();
    // Un pedido que el archivo manda otra vez cuando ya venció espera de verdad a que venza.
    const vence = paso.crudo.valid_until;
    if (vence && vence < paso.crudo.time && pasadas.has(`valid_until ${vence}`)) await hastaQue("que venciera el pedido", async () => (await horaDeLaRed()) > pasadas.get(`valid_until ${vence}`), { tope: 300_000, pausa: 1_000 });
    const args = argumentosDelPaso(paso, { cuenta: n.cuenta, hora: aHoy, firma });
    await hacerPaso(n, paso, args, firma);
  }
  decir(`  ${vivo.nombre}: ${vivo.pasos} pasos`);
  return alTerminar(cadena, n, trampa);
}

/** Las noches que entran a la hora de hoy, todas a la vez y cada evento con sus cuentas. */
export async function aLaHoraDeHoy({ cadena, drand, caja, noches, anotar, decir, trampa = null, torcer = null }) {
  const eventos = noches.flatMap(({ archivo, eventos: suyos }) => suyos.map((evento) => ({ archivo, evento })));
  const juegos = await cuentasDe(cadena, caja, eventos.length);
  return Promise.all(
    eventos.map(async ({ archivo, evento }, i) => {
      const n = preparar({ cadena, archivo, evento, cuentas: juegos[i], clave: evento.steps[0].open.key, anotar });
      try {
        return resultadoDe(n, await hoy({ cadena, drand, n, decir, trampa, torcer }));
      } catch (e) {
        enRojo(n, e);
        return resultadoDe(n, null);
      }
    }),
  );
}
