import { roundTime } from "../protocol/quicknet-hora";
import type { Beacon } from "../state";

type Reference = { id: string } | { spectator: string };
type Game = "race" | "wheel";
type Seal = { network: "testnet"; id: string; round: number; game: Game };
type Verified = Seal & {
  status: "verified";
  beacon: Beacon;
  names: readonly string[];
  winners: readonly number[];
  alternates: readonly number[];
};
export type Reading = { status: "expired" | "invalid" } | (Seal & { status: "waiting" }) | Verified;
interface Options {
  language: "es" | "en";
  /** Adaptador de confianza y solo lectura. Nunca usar directamente JSON remoto. */
  read: (ref: Reference, signal: AbortSignal) => Promise<Reading>;
  check: (seal: Seal) => void;
  play?: typeof playClassic;
}

function parse(link: string): Reference | undefined {
  const id = /^\/ver#sorteo=([1-9]\d{0,19})$/.exec(link)?.[1];
  if (id) return { id };
  const spectator = /^\/ver#espectador=([A-Za-z0-9_-]{22,128})$/.exec(link)?.[1];
  if (spectator) return { spectator };
}

function consistent({ beacon, round, names, winners, alternates }: Verified): boolean {
  if (!beacon || beacon.round !== round || typeof beacon.signature !== "string" || !/^[\da-f]{96}$/i.test(beacon.signature)
    || typeof beacon.randomness !== "string" || !/^[\da-f]{64}$/i.test(beacon.randomness)) return false;
  if (!Array.isArray(names) || names.length < 2 || ![...names].every(n => typeof n === "string" && n.trim())
    || !Array.isArray(winners) || !winners.length || !Array.isArray(alternates)) return false;
  const places = [...winners, ...alternates];
  return new Set(places).size === places.length && places.every(i => Number.isInteger(i) && i >= 0 && i < names.length);
}

async function playClassic(game: Game, names: string[], winners: number[], beacon: Beacon, signal: AbortSignal): Promise<void | false> {
  if (!document.querySelector<HTMLCanvasElement>("#race-canvas")?.getContext("2d")) return false;
  const start = game === "race" ? (await import("../games/race")).stadiumRace : (await import("../games/wheel")).wheelSpin;
  if (!signal.aborted) await new Promise<void>(done => start(names, winners, beacon, done));
}

/** Optativo. Una sola partida en el estadio de la página. Al salir se descartan las lecturas tardías. */
export function watchDraw(root: HTMLElement, link: string, { language, read, check, play = playClassic }: Options): () => void {
  const ref = parse(link);
  const controller = new AbortController();
  const { signal } = controller;
  const say = (es: string, en: string) => language === "es" ? es : en;
  let seal: Seal | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  function show(message: string) {
    status.textContent = message;
    root.replaceChildren(status);
  }
  function button(label: string, action: () => void) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.onclick = () => { if (!signal.aborted && root.contains(el)) action(); };
    root.append(el);
  }
  function places(label: string, names: readonly string[], indices: readonly number[]) {
    if (!indices.length) return;
    const title = document.createElement("h3");
    title.textContent = label;
    const list = document.createElement("ol");
    for (const i of indices) {
      const item = document.createElement("li");
      item.textContent = names[i]!;
      list.append(item);
    }
    root.append(title, list);
  }
  async function present(data: Verified) {
    show(say("Empieza la partida", "The game is starting"));
    let animated = false;
    try {
      // El juego corona a todos los que recibe. Los suplentes solo aparecen en la lista final.
      animated = await play(data.game, [...data.names], [...data.winners], { ...data.beacon }, signal) !== false;
    } catch {
      // Si el motor falla, se muestran los mismos puestos que sin soporte gráfico.
    }
    if (signal.aborted) return;
    show(animated ? say("Resultado", "Result")
      : say("No se pudo mostrar la animación. Este es el resultado.", "The animation couldn't play. Here's the result."));
    places(say("Ganadores", "Winners"), data.names, data.winners);
    places(say("Suplentes", "Alternates"), data.names, data.alternates);
    button(say("Ver de nuevo", "Watch again"), () => present(data));
    button(say("Comprobar el resultado", "Check the result"), () => check({ ...seal! }));
  }
  function countdown(target: number) {
    const seconds = Math.ceil((target - Date.now()) / 1000);
    if (seconds <= 0) return void load();
    show(`${say("La partida empieza en", "Starts in")} ${seconds} s`);
    timer = setTimeout(() => countdown(target), 1000);
  }
  async function load() {
    if (!ref) return show(say("Revisá el enlace del sorteo.", "Check the draw link."));
    show(say("Buscando el sorteo…", "Looking up the draw…"));
    let data: Reading;
    try {
      data = await read({ ...ref }, signal);
    } catch {
      if (signal.aborted) return;
      show(say("Revisá tu conexión.", "Check your connection."));
      button(say("Volver a intentar", "Try again"), load);
      return;
    }
    if (signal.aborted) return;
    if (data?.status === "expired") return show(say("El enlace venció. Pedí otro.", "The link expired. Ask for a new one."));
    const invalid = () => show(say("Los datos no coinciden. Revisá el enlace.", "The details don't match. Check the link."));
    if (data?.status !== "waiting" && data?.status !== "verified") return invalid();
    const { network, id, game, round } = data;
    if (network !== "testnet" || typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id) || ("id" in ref && ref.id !== id)
      || (game !== "race" && game !== "wheel") || !Number.isSafeInteger(round) || round < 1
      || (seal && (seal.id !== id || seal.game !== game || seal.round !== round))) return invalid();
    const waited = !!seal;
    seal = { network, id, game, round };
    if (data.status === "waiting") {
      const target = roundTime(round) * 1000;
      if (target > Date.now()) return countdown(target);
      show(say("Esperando el resultado comprobado…", "Waiting for the verified result…"));
      timer = setTimeout(load, 3000);
      return;
    }
    if (!consistent(data)) return invalid();
    const snapshot: Verified = {
      ...seal, status: "verified", beacon: { ...data.beacon }, names: [...data.names],
      winners: [...data.winners], alternates: [...data.alternates],
    };
    if (waited) return present(snapshot);
    show(game === "race" ? say("Carrera", "Race") : say("Ruleta", "Wheel"));
    button(say("Ver la partida", "Watch the game"), () => present(snapshot));
  }
  void load();
  return () => {
    controller.abort();
    clearTimeout(timer);
    root.replaceChildren();
  };
}
