export { readRule } from "../packages/sdk/src/rule";
import { readRule } from "../packages/sdk/src/rule";
import { getLang } from "./idioma";
import { anclaDe, MIN_LEAD_SECS } from "./protocol/verificacion";
import { roundTime } from "./protocol/quicknet";
import { leerLosPuestos } from "./redes";
import { playableGame } from "./state";
import { escenas } from "./ui/repeticion-enlace";
import { ponerVerElShow } from "./ui/ofrecer-repeticion";
import type { SorteoAVer } from "./ui/reproducir-show";

const decir = (es: string, en: string): string => getLang() === "en" ? en : es;
const distinto = () => decir("Los datos no coinciden. Pedí el comprobante completo.", "The details don't match. Ask for the full receipt.");
const corte = () => decir("Revisá la conexión y volvé a abrir el enlace.", "Check your connection and reopen the link.");
const vencido = () => decir("El enlace venció o ya no está disponible. Pedí otro.", "The link expired or is no longer available. Ask for another one.");

// El servicio de #954 autoriza la cuenta o la referencia en cada consulta.
// Sin ese servicio no se puede deducir el permiso ni el juego a partir del número.
type Acceso = {
  network: string; contract: string; id: string; game: string;
  round: number; count: number; listHash: string; expiresAt: number;
};
type Resolver = (pedido: { id: string } | { reference: string }) => Promise<Acceso | null>;

export function esperarRonda(lugar: HTMLElement, ronda: number, sigue: () => boolean): Promise<void> {
  const reloj = document.createElement("span");
  reloj.setAttribute("role", "timer");
  lugar.append(reloj);
  return new Promise(fin => {
    const tic = () => {
      const segundos = Math.ceil(roundTime(ronda) - Date.now() / 1000);
      if (!sigue() || segundos <= 0) {
        reloj.remove();
        fin();
        return;
      }
      reloj.textContent = decir("Faltan ", "Starts in ") + segundos + " s";
      setTimeout(tic, 500);
    };
    tic();
  });
}

export async function mirarSorteo(hash: string, resolver?: Resolver): Promise<void> {
  const personal = /^#sorteo=([1-9]\d{0,19})$/.exec(hash)?.[1];
  const invitado = /^#espectador=([\w-]{22,128})$/.exec(hash)?.[1];
  const main = document.querySelector("main")!;
  const caja = document.createElement("section"), estado = document.createElement("h1");
  caja.className = "verdict";
  estado.setAttribute("role", "status");
  caja.append(estado);
  main.replaceChildren(caja);
  const sigue = () => caja.isConnected && location.hash === hash;
  const salir = (mensaje: string): false => {
    if (sigue()) {
      estado.textContent = mensaje;
      caja.replaceChildren(estado);
    }
    return false;
  };
  if (!resolver || (!personal && !invitado)) {
    salir(decir("No se pudo abrir este enlace. Pedí el comprobante a quien organizó.", "Can't open this link. Ask the organizer for the receipt."));
    return;
  }
  const pedir = () => resolver(personal ? { id: personal } : { reference: invitado! });
  estado.textContent = decir("Consultando el sorteo…", "Checking the draw…");
  const acceso = await pedir().catch(() => undefined);
  if (!acceso) { salir(acceso === null ? vencido() : corte()); return; }
  const { network, contract, id, round, listHash, count, game } = acceso;
  const ancla = anclaDe({ net: network, contract, id });
  if (network !== "testnet" || ancla.tipo !== "oficial" || (personal && personal !== id) ||
      !Number.isSafeInteger(count) || count < 2 || count > 5000 || !Number.isSafeInteger(round) || round < 1 ||
      !/^[a-f0-9]{64}$/.test(listHash) || !/^[a-z]+$/.test(game)) {
    salir(distinto());
    return;
  }
  const vigente = async (dato = pedir()): Promise<boolean> => {
    const actual = await dato.catch(() => undefined);
    if (!sigue()) return false;
    if (actual === undefined) return salir(corte());
    if (!actual || !Number.isFinite(actual.expiresAt) || actual.expiresAt <= Date.now()) return salir(vencido());
    return actual.network === network && actual.contract === contract && actual.id === id && actual.round === round &&
      actual.count === count && actual.game === game && actual.listHash === listHash || salir(distinto());
  };
  if (!await vigente(Promise.resolve(acceso))) return;
  const reloj = document.createElement("p");
  reloj.setAttribute("role", "timer");
  caja.append(reloj);
  let esperando = false, intentos = 0;
  const leer = async (): Promise<void> => {
    const dato = await leerLosPuestos(ancla);
    if (!sigue()) return;
    if (dato.que !== "sin-resultado" && dato.que !== "salio") {
      salir(dato.que === "sin-red" ? corte() : distinto());
      return;
    }
    const { sello } = dato;
    if (sello.listHash !== listHash || sello.count !== count || sello.round !== round || roundTime(round) < sello.sealedAt + MIN_LEAD_SECS) {
      salir(distinto());
      return;
    }
    if (dato.que === "sin-resultado") {
      esperando = true;
      const tic = (): void => {
        if (!sigue()) return;
        if (Date.now() >= acceso.expiresAt) { salir(vencido()); return; }
        const segundos = Math.ceil(roundTime(round) - Date.now() / 1000);
        if (segundos > 0) {
          estado.textContent = decir("Esperando la ronda", "Waiting for the round");
          reloj.textContent = segundos + " s";
          setTimeout(tic, 500);
          return;
        }
        reloj.textContent = "";
        estado.textContent = decir("Confirmando el resultado…", "Confirming the result…");
        if (++intentos > 15) {
          salir(decir("Todavía no se registró. Volvé a abrir el enlace en un rato.", "Not recorded yet. Reopen this link later."));
          return;
        }
        setTimeout(async () => { if (sigue() && await vigente()) await leer(); }, intentos === 1 ? 0 : 2000);
      };
      tic();
      return;
    }
    if (!await vigente()) return;
    reloj.remove();
    const regla = readRule(sello.meta, sello.numWinners);
    const ganan = dato.lugares.slice(0, regla.winners), suplentes = dato.lugares.slice(regla.winners);
    const puestos = ganan.map((_, i) => i);
    const plan = escenas("1:" + [game, ...puestos].join("."), puestos.length);
    const resultado = document.createElement("div");
    const revelar = async () => {
      if (!await vigente()) return;
      const lista = (es: string, en: string, numeros: number[]) => {
        const p = document.createElement("p");
        p.textContent = decir(es, en) + ": " + numeros.join(", ");
        return p;
      };
      const premios = lista("Ganan", "Winners", ganan);
      premios.dataset.ganan = "";
      resultado.replaceChildren(premios);
      if (suplentes.length) {
        const reservas = lista("Suplentes", "Alternates", suplentes);
        reservas.dataset.suplentes = "";
        resultado.append(reservas);
      }
      const comprobar = document.createElement("a");
      comprobar.href = "#publico/testnet/" + contract + "/" + id;
      comprobar.textContent = decir("Comprobar los puestos", "Check the places");
      resultado.append(comprobar);
      estado.textContent = decir("Lugares de la lista", "Places on the list");
    };
    ofrecer(caja, estado, plan[0] && playableGame(plan[0].juego, count, undefined, puestos) === game ? {
      premio: regla.what, plan,
      r: { nombres: Array.from({ length: count }, (_, i) => String(i + 1)), ganadores: ganan.map(n => n - 1),
        ronda: round, firma: dato.firma, semilla: dato.semilla, huella: listHash },
    } : null, esperando, vigente, () => void revelar());
    caja.append(resultado);
  };
  await leer();
}

export function ofrecer(caja: HTMLElement, estado: HTMLElement, show: SorteoAVer | null, automatico: boolean, vigente: () => Promise<boolean>, revelar: () => void): void {
  const sinJuego = () => { estado.textContent = decir("No se pudo mostrar el juego. Podés ver los puestos.", "Can't show the game. You can view the places."); };
  estado.textContent = decir("¿Querés ver el show?", "Watch the show?");
  const directo = document.createElement("button");
  directo.type = "button";
  directo.className = "ghost s-boton";
  directo.textContent = decir("Ver el resultado sin el juego", "View the result without the game");
  directo.onclick = revelar;
  caja.append(directo);
  if (!show) return sinJuego();
  const lugar = document.createElement("div");
  directo.before(lugar);
  ponerVerElShow(lugar, [show], { vigente, alTerminar: revelar, sinJuego });
  if (automatico) lugar.querySelector("button")?.click();
}
