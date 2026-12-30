import { mountPanel } from "./pantalla";
import { periods, type Data } from "./calculos";

export const end = "2026-12-20";

export function mountDemo(root: HTMLElement, lang: "es" | "en" = "es") {
  mountPanel(root, example(), end, lang);
}

export function example(): Data {
  const { current, previous } = periods(end, 90);
  const days = [...previous, ...current];
  const since = days[0]!;
  const counter: NonNullable<Data["counter"]> = { since: { networkAccounts: since }, days, visitDays: [...days], rows: [] };
  const series = (now: number, before = now) => ({
    since, days: Object.fromEntries(days.map((day, i) => [day, i < 90 ? before : now])),
  });
  const network = "mainnet";
  for (const [i, dia] of days.entries()) {
    type Row = typeof counter.rows[number];
    function add(e: Row["e"], n: number, p: Row["p"], ref?: Row["ref"]) {
      counter.since[e] = since;
      counter.rows.push({ dia, e, n, p, ...(ref && { ref }) });
    }
    const wave = i % 7 - 3;
    add("visita", 35 + 4 * wave, { pagina: "portada", navegador: "nuevo" });
    add("visita", 5, { pagina: "evento", navegador: "otra" });
    add("account_connected", 8, { network, kind: "google", from: "aula" });
    add("account_connected", 2, { network, kind: "email" });
    add("account_connected", 4, { network: "testnet", kind: "test" });
    add("account_connected", 1, { kind: "google" });
    add("list_ready", 15, { source: "paste", size: "2-9" });
    add("practice_done", 4, { kind: "practice" });
    add("practice_done", 1, { kind: "demo" });
    for (const [index, paso] of ["abrio", "cupon", "activada", "protegida", "lista", "prueba"].entries()) {
      add("oficial_step", index === 5 ? 1 : 10 - index, { paso });
    }
    add("seal_confirmed", 5, { network, from: "home" });
    add("seal_failed", 2, { network, error: "offline" });
    add("draw_confirmed", 3, { network });
    add("draw_failed", 1, { network, error: "busy" });
    add("proof_open", 2, { via: "qr" }, { net: network });
    add("proof_open", 1, { via: "video" }, { net: "testnet" });
    add("proof_open", 3, { via: "short" });
  }
  return {
    demo: true,
    counter,
    gate: { mainnet: { newAccounts: series(3, 2), draws: series(2, 1) } },
    room: { mainnet: series(7, 10), testnet: series(1) },
    chain: { mainnet: series(3) },
  };
}
