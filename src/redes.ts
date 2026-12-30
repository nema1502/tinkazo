import { isSecretSanta } from "./modos/amigo";
import { getLang, onLangChange } from "./idioma";
import { anclaDe, MIN_LEAD_SECS, type Ancla } from "./protocol/verificacion";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "./protocol/quicknet";
import { verifyRoundAsync } from "./protocol/firma";
import { MAX_WINNERS, select } from "./protocol/select";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { copiarTexto, dejarElegido } from "./ui/copiar-texto";

type Oficial = Extract<Ancla, { tipo: "oficial" }>;
const decir = (es: string, en: string): string => getLang() === "en" ? en : es;

export function ofrecerRedes(alLado: HTMLElement, { contrato, id }: Oficial): void {
  // Nunca partir de la URL del comprobante: lleva los nombres y puede traer otros datos.
  const enlace = location.origin + "/verificar.html#publico/" + contrato.red + "/" + contrato.contractId + "/" + id;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "ghost s-boton";
  const estado = document.createElement("span");
  estado.setAttribute("role", "status");
  const pintar = (): void => {
    boton.textContent = decir("Copiar enlace para redes sin la lista", "Copy social link without the list");
    estado.textContent = "";
  };
  pintar();
  onLangChange(pintar);
  alLado.after(boton, estado);
  let campo: HTMLInputElement | undefined;
  boton.onclick = async () => {
    campo?.remove();
    if (await copiarTexto(enlace)) estado.textContent = decir("Enlace copiado", "Link copied");
    else {
      estado.textContent = decir("Copiá este enlace", "Copy this link");
      campo = dejarElegido(enlace, boton.textContent ?? "", estado);
    }
  };
}

// No es un comprobante: solo se pueden contrastar los puestos contra la huella registrada.
async function puestos({ contrato, id }: Oficial) {
  if (contrato.ultimoId !== undefined && BigInt(id) > BigInt(contrato.ultimoId)) return null;
  const { wasm, sello: s, resultado: r } = await leerRegistroConRespaldo(contrato, id);
  if (wasm !== contrato.wasmSha256 || !s?.drawn || !r || s.id !== id || r.raffleId !== id ||
      s.round !== r.round || s.round < 1 || roundTime(s.round) < s.sealedAt + MIN_LEAD_SECS ||
      s.count < 2 || s.numWinners < 1 || s.numWinners > Math.min(s.count, MAX_WINNERS) ||
      isSecretSanta(s.count, s.numWinners, s.meta) || r.winners.length !== s.numWinners || !await verifyRoundAsync(s.round, r.signature)) return null;
  const semilla = randomnessOf(r.signature);
  if (bytesToHex(semilla) !== r.randomness) return null;
  const indices = select(semilla, hexToBytes(s.listHash), s.count, s.numWinners);
  if (indices.some((n, i) => n !== r.winners[i])) return null;
  return { sello: s, lugares: indices.map(i => i + 1).join(", ") };
}

export async function abrirRedes(fragmento: string): Promise<void> {
  const [, net, contract, id, ...resto] = fragmento.split("/");
  const ancla = anclaDe({ net, contract, id });
  const principal = document.querySelector("main")!;
  const caja = document.createElement("section");
  caja.className = "panel s-bloque";
  caja.style.overflowWrap = "anywhere";
  const titulo = document.createElement("h1");
  const aviso = document.createElement("p");
  const datos = document.createElement("div");
  datos.setAttribute("role", "status");
  caja.append(titulo, aviso, datos);
  principal.replaceChildren(caja);
  let resultado: Awaited<ReturnType<typeof puestos>> | undefined;
  const pintar = (): void => {
    titulo.textContent = decir("Sorteo sin la lista", "Draw without the list");
    aviso.textContent = decir("Los nombres no se comprueban. Para eso hace falta la lista.", "Names are not verified. That requires the list.");
    if (!resultado) {
      datos.textContent = resultado === undefined
        ? decir("Consultando el sorteo…", "Looking up the draw…")
        : decir("No se pudo confirmar el resultado. Pedí el comprobante completo.", "Could not confirm the result. Ask for the full receipt.");
      return;
    }
    const { sello, lugares } = resultado;
    titulo.textContent = decir("Sorteo", "Draw") + " #" + sello.id + " · " + net;
    datos.replaceChildren();
    for (const linea of [
      decir("Puestos ganadores", "Winning positions") + ": " + lugares,
      decir("Participaciones", "Entries") + ": " + sello.count,
      decir("Ronda", "Round") + ": " + sello.round,
      decir("Huella de la lista", "List fingerprint") + ": " + sello.listHash,
      decir("Contrato", "Contract") + ": " + contract,
    ]) {
      const p = document.createElement("p");
      p.textContent = linea;
      datos.append(p);
    }
  };
  pintar();
  onLangChange(pintar);
  resultado = ancla.tipo === "oficial" && !resto.length ? await puestos(ancla).catch(() => null) : null;
  pintar();
}
