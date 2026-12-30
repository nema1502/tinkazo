// La página de verdad del en vivo, con una sala de mentira: lo que dice la pizarra llega por window.__sala y nada sale a la red salvo el código.
import "../../src/juntos/mundo/vivo.css";
import "../../src/styles.css";
import "../../src/iconos.css";
import "../../src/premios-vivos/premios-vivos.css";
import "../../src/juntos/mundo/noche.css";
import { setLang } from "../../src/i18n";
import { fijarElTema } from "../../src/tema-forzado";
import { abrirJuntos } from "../../src/juntos/celular";
import { vestir } from "../../src/juntos/mundo/cara";
import { abrirVestibulo } from "../../src/juntos/mundo/vestibulo";
import { huellaDeLaLista } from "../../src/juntos/pizarra";
import { fundirPremios } from "../../src/premios-vivos/vivos";
import { precargarElShow } from "../../src/ui/show/enganche";
import { select } from "../../src/protocol/select";
import { listHash } from "../../src/protocol/canonical";
import { randomnessOf } from "../../src/protocol/quicknet";
import { lugarRecienVisto } from "../../src/ui/orden-de-premios";

const w = window as unknown as { __sala: { pizarra: Record<string, unknown>; red: boolean; n: number }; __arranca: (o: Record<string, unknown>) => Promise<string>; __beacon: { round: number; signature: string; randomness: string } };
w.__arranca = async (o) => {
  const { firma, ronda, nombres, premio, cuantos, quien, elegir, lang } = o as { firma: string; ronda: number; nombres: string[]; premio: string; cuantos: number; quien: string; elegir: string; lang: "es" | "en" };
  setLang(lang);
  fijarElTema("dark");
  fundirPremios(document);
  const L = { i: "Lista001", k: "A".repeat(22), h: huellaDeLaLista(nombres) };
  const salen = select(randomnessOf(firma), listHash(nombres), nombres.length, cuantos).map((i) => nombres[i] as string);
  const enOrden = Array.from({ length: cuantos }, (_, m) => salen[cuantos === 1 ? 0 : (lugarRecienVisto(cuantos, m + 1, premio) ?? 0)] as string);
  const yo = quien === "primera" ? enOrden[0] : quien === "ultima" ? enOrden[cuantos - 1] : quien === "nadie" ? nombres.find((n) => !salen.includes(n)) : null;
  localStorage.setItem("tinkazo.juntos.soy", JSON.stringify({ noche: "Noche001", nombre: elegir === "no" ? null : yo, t: Date.now() }));
  const d = { r: ronda, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "7" };
  const base = { q: nombres.length, w: cuantos, g: "race", p: "normal", z: premio, l: L };
  w.__sala = { pizarra: { ...base, x: "e" }, red: true, n: 1 };
  (w as unknown as { __pone: (p: Record<string, unknown>) => void }).__pone = (p) => { w.__sala = { ...w.__sala, pizarra: { ...base, ...(p.sinSello ? {} : { d, b: firma, ...(cuantos > 1 ? { o: 1 } : {}) }), ...p }, n: w.__sala.n + 1 }; };
  void precargarElShow();
  abrirJuntos({ id: "Noche001", clave: "B".repeat(22) }, lang, {
    vestido: vestir(abrirVestibulo(), { irse: () => undefined, recargar: () => undefined }),
    azar: () => 0.1, medir: async () => undefined, comprobado: () => true,
    cadena: async () => { throw new Error("sin cadena"); },
    traer: async (round: number) => ({ round, randomness: w.__beacon.randomness, signature: firma }),
    leer: async (x: { id: string }) => (!w.__sala.red ? null : x.id === L.i ? { contenido: { n: nombres }, n: 1, version: null } : { contenido: structuredClone(w.__sala.pizarra), n: w.__sala.n, version: null }),
  } as never);
  return JSON.stringify({ yo, enOrden });
};
