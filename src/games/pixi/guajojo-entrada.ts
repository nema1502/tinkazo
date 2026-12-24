import { NADIE, albaTras, festejaTras, suave, velaTras, type EntradaGuajojo } from "../tres/guajojo-3d-mapa";
import { hash } from "../tres/ids";
import { T_AMANECER, T_LLAMADA, faseDe, miradaDe, plumaDe, type Ciclo, type Datos } from "./guajojo-plan";
import { SOPLO, alasEn, alivioEn, cabeceaALaVista, clavadaEn, miradaALaVista, paseaCon, rayosEn, sustoEn } from "./guajojo-salida";

/**
 * Lo que el plan de la noche en vela le cuenta al 3D en cada cuadro: en qué momento va, a quién se le apagó la vela y hace cuánto, a
 * quién mira el ave. Puro: se prueba en Node que nada de esto adelanta quién gana.
 */

/** Lo que le falta a la pluma del primer premio cuando llega el golpe, en segundos. */
const ESPERA = 0.25;

/** Cuánto amaneció, de 0 a 1. La noche entera es el reloj del juego: en la segunda mitad el cielo ya clarea un poco. */
export function albaDe(d: Datos, t: number, tau: number): number {
  const antes = 0.17 * suave((t / d.tAmanecer0 - 0.5) / 0.5);
  if (tau >= 0) return albaTras(tau);
  return antes + (0.5 - antes) * suave((t - d.tAmanecer0) / T_AMANECER);
}
/** Cuánto se oscurece el monte cuando calla el ave: quedan sus ojos y las velas. */
export function oscuroDe(ciclo: Ciclo | null, fase: string, t: number): number {
  if (!ciclo || (fase !== "silencio" && fase !== "crac")) return 0;
  return suave((t - ciclo.tSil0) / 0.35) * (1 - suave((t - (ciclo.t1 - 0.5)) / 0.5)) * (ciclo.ultimo ? 0.5 : 0.36);
}
/** Cuánto abre los ojos el ave. En la llamada los abre un instante: enseña la regla antes de que empiece el canto. */
export function ojosDe(d: Datos, t: number): number {
  return miradaDe(d, t)?.abierto ?? (t > 0.8 && t < 2.1 ? Math.sin((Math.PI * (t - 0.8)) / 1.3) * 0.9 : 0);
}
/** Cuánto arde la vela de cada quien. Al llegar se prenden una por una, y cuando amanece se vuelven a prender todas. */
function velaDe(d: Datos, i: number, t: number, tau: number): number {
  const se = d.sienta[i] as number;
  if (t >= se) return tau >= 0 ? velaTras(i, tau) : 1 - suave((t - se) / 0.14);
  return suave((t - 0.25 - 1.35 * hash(i, 901)) / 0.3);
}

/**
 * Con la tapada, el plan pone a quien gana en el medio del grupo. En las hojas eso se nota: el medio es un lugar. Por eso ahí la ronda
 * se corre unos lugares, que salen del orden sorteado, y quien gana puede caer en cualquier hoja.
 */
export const corridaDe = (d: Pick<Datos, "arco" | "orden" | "n">): number => (d.arco === "tapada" ? Math.floor(hash((d.orden[0] ?? 0) * 211 + (d.orden[d.orden.length - 1] ?? 0), 907) * d.n) : 0);

/** Llena `e` con lo que pasa en la hora `t`. `tau` son los segundos desde el golpe, o negativo si todavía no cayó. */
export function llenarEntrada(e: EntradaGuajojo, d: Datos, t: number, tau: number, xDe: (i: number) => number): void {
  const { fase, ciclo } = faseDe(d, t), mirada = miradaALaVista(d, t), amanece = t - d.tAmanecer0, golpe = d.tAmanecer0 + T_AMANECER, juntos = d.enVela.length > 1, ultimo = d.ciclos[d.ciclos.length - 1] as Ciclo;
  const ant = d.ciclos.filter((c) => c.t0 <= t).at(-1) ?? null, sabe = ant ? Math.min(ant.c, d.ciclos.length - 2) : -1;
  for (let i = 0; i < d.n; i++) {
    const p = e.gente[i]!, se = d.sienta[i] as number;
    p.x = xDe(i);
    p.vela = velaDe(d, i, t, tau);
    p.hace = t >= se ? t - se : -1;
    p.salio = t >= se ? (d.cicloDe[i] as number) : -1;
    // Hasta el silencio de este canto. Del último no se cuenta nada: ahí se sabría quién gana.
    e.duermeEn[i] = (d.cicloDe[i] as number) <= sabe ? (d.cicloDe[i] as number) : -1;
    p.cabecea = cabeceaALaVista(d, i, t);
    p.clavada = amanece < 0 ? clavadaEn(d, i, t) : 0;
    p.susto = amanece < 0 ? sustoEn(d, i, t) : 0;
    p.alivio = amanece < 0 ? alivioEn(d, i, t) : 0;
    p.aro = 0;
    p.festeja = tau >= 0 && t >= se ? festejaTras(i, tau) : 0;
    p.pluma = NADIE;
    p.baja = 0;
  }
  // De la pluma se sabe recién cuando ya no queda en vela nadie que no gane.
  if (amanece >= 0) d.enVela.forEach((i, j) => {
    const cae = plumaDe(d, j);
    // La del primer premio cae con el golpe: hasta ahí nadie levanta los brazos ni se pone de oro. Se la ve venir y espera flotando. Con
    // varios caen del último lugar al segundo, y recién cuando ese tiene la suya, que ya dice de quién es la que falta, sale la del primero.
    if (cae !== null) return void (e.gente[i]!.pluma = t - cae);
    const p = e.gente[i]!, sale = juntos ? (plumaDe(d, 1) as number) : -1;
    if (juntos && t < sale && tau < 0) return;
    p.baja = juntos ? golpe - sale : 0;
    p.pluma = tau >= 0 ? tau - ESPERA : Math.min(-ESPERA, t - golpe);
  });
  e.t = t;
  e.llegada = d.x0;
  e.corrida = corridaDe(d);
  e.cantos = d.ciclos.length;
  e.canto.cual = ant ? ant.c : 0;
  e.canto.va = ant ? Math.max(0, Math.min(1, (t - ant.t0) / (ant.tSil0 - ant.t0))) : 0;
  e.alba = albaDe(d, t, tau);
  e.oscuro = oscuroDe(ciclo, fase, t);
  e.ganador = juntos ? (tau >= 0 ? d.ganador : -1) : amanece >= 0 ? d.ganador : -1;
  e.alMedio = e.ganador < 0 ? 0 : Math.max(0, Math.min(1, juntos ? tau / 1.1 : tau >= 0 ? 1 : amanece / T_AMANECER));
  e.ojos = amanece >= 0 ? 0 : ojosDe(d, t);
  e.pupila = mirada ? mirada.x : 0;
  e.mira = mirada && amanece < 0 ? mirada.x : null;
  // Canta nota por nota, y cierra el pico de golpe al callar.
  e.canta = ciclo && fase === "canto" ? suave((t - ciclo.t0) / 0.25) * (1 - suave((t - ciclo.tSil0 + 0.12) / 0.12)) * (0.3 + 0.7 * Math.abs(Math.cos(((t - ciclo.t0) / Math.max(0.1, ciclo.tSil0 - ciclo.t0)) * Math.PI * ciclo.notas))) : 0;
  // Para soplar abre el pico, y con el aletazo lo cierra.
  const cae = ciclo?.tCae[0];
  if (ciclo && cae !== undefined && fase !== "canto") e.canta = 0.42 * suave((t - cae + SOPLO + 0.12) / 0.14) * (1 - suave((t - cae - 0.12) / 0.2));
  const alas = alasEn(d, t);
  e.alas = amanece < 0 ? alas.abre : 0;
  e.bate = alas.bate;
  e.cuantosRayos = amanece < 0 ? rayosEn(d, t, e.rayos) : 0;
  e.pasea = paseaCon(e.rayos, e.cuantosRayos);
  const m = e.momento, calla = ciclo && fase !== "canto" ? suave((t - ciclo.tSil0) / 0.7) * (1 - suave((t - ciclo.t1 + 0.3) / 0.9)) : 0;
  m.t = t;
  m.entra = t / (T_LLAMADA + 0.7);
  m.canto = ciclo && fase === "canto" && !ciclo.ultimo ? suave((t - ciclo.t0) / 0.9) * (1 - suave((t - ciclo.tSil0 + 0.25) / 0.6)) : 0;
  m.calla = calla;
  m.casi = suave((t - ultimo.t0 - 0.5) / 1.6);
  m.va = Math.min(1, t / d.tAmanecer0);
  m.alba = amanece >= 0 ? amanece : -1;
  m.tau = tau;
}
