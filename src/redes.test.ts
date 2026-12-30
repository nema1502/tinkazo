// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";
import { roundTime } from "./protocol/quicknet";
import { encodeProof } from "./protocol/proof";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";

vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
const seals = vi.hoisted(() => ({ sealsOnChain: vi.fn(), sealsOf: vi.fn() }));
const ejemplos = vi.hoisted(() => new Set<string>());
vi.mock("./ejemplo", async (de) => ({ ...(await de<object>()), HUELLAS_DE_EJEMPLO: ejemplos }));
vi.mock("./stellar/seals", async (de) => ({ ...(await de<object>()), ...seals }));
vi.mock("./protocol/firma", async () => ({
  prepararFirma: () => undefined, verifyRoundAsync: (await import("./protocol/drand")).verifyRound,
}));

const contract = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const { round, signature, randomness } = V.quicknet;
const winners = V.cases.find(c => c.k === 3)!.winners;
const sello = { id: "4", organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY",
  listHash: V.list_hash, count: V.count, numWinners: 3, round, sealedAt: roundTime(round) - 60, meta: "Privado", drawn: true };
const resultado = { raffleId: "4", round, signature, randomness, winners, drawnAt: roundTime(round) };
const registro = { wasm: "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", siguiente: 5, sello, resultado };
const hash = "publico/testnet/" + contract + "/4";
const leer = vi.mocked(leerRegistroConRespaldo);
/** Lo que guarda el contrato: el sello de este sorteo, y los que se le sumen. */
const enElContrato = (mas: object = {}, otros: object[] = []) => ({ raffles: [{ ...sello, prize: "" }, ...otros], elsewhere: [], despues: [], cercanos: [], truncated: false, ...mas });
const conLaMisma = { ...sello, id: "3", prize: "", round: round - 100 };

beforeEach(() => {
  vi.resetModules();
  leer.mockReset().mockResolvedValue(registro);
  seals.sealsOf.mockReset().mockResolvedValue(enElContrato());
  seals.sealsOnChain.mockReset().mockResolvedValue(enElContrato());
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
});

async function abrir(fragmento: string, idioma = "es", caraNueva = false) {
  history.replaceState(null, "", "/verificar.html?lang=" + idioma + "#" + fragmento);
  const deHoy = readFileSync("verificar.html", "utf8");
  const pagina = new DOMParser().parseFromString(caraNueva ? paginaNueva("verificar.html", deHoy, {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "" : deHoy, "text/html");
  pagina.querySelectorAll("script").forEach(s => s.remove());
  document.body.className = pagina.body.className;
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } });
  document.body.replaceChildren(...Array.from(pagina.body.childNodes, n => document.importNode(n, true)), textos);
  await import("./verify");
  return document.querySelector("main")!;
}

const jugar = vi.hoisted(() => vi.fn());
vi.mock("./ui/reproducir-show", () => ({ reproducir: jugar }));

const invitado = "#espectador=" + "a".repeat(24);
const acceso = () => ({ network: "testnet", id: "4", game: "race", contract, round, listHash: sello.listHash, count: sello.count, expiresAt: Date.now() + 60_000 });
async function mirar() {
  await abrir("sorteo=4");
  history.replaceState(null, "", "/verificar.html" + invitado);
  leer.mockResolvedValue({ ...registro, sello: { ...sello, meta: "Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)" } });
  jugar.mockReset().mockResolvedValue(true);
  return (await import("./mirar-sorteo")).mirarSorteo;
}

it("el comprobante con juego espera el toque y distingue suplentes según el sello, no el texto del enlace", async () => {
  jugar.mockReset().mockResolvedValue(true);
  leer.mockResolvedValue({ ...registro, sello: { ...sello, meta: "Libros (the first 2 different people win, the next one is the alternate)" } });
  const enlace = await encodeProof({ v: 2, id: "4", net: "testnet", contract, names: V.list, round, signature, prize: "Otro" });
  const main = await abrir(enlace, "es&juego=wheel");
  await vi.waitFor(() => expect(main.querySelector("[data-repeticion]")).not.toBeNull());
  expect(main.querySelector(".winner-name, [data-suplentes]")).toBeNull();
  expect(main.querySelector("#v-steps")?.textContent).toBe("");
  main.querySelector<HTMLButtonElement>("[data-repeticion]")!.click();
  await vi.waitFor(() => expect(main.querySelector("[data-suplentes]")?.textContent).toContain(V.list[winners[2]!]!));
  expect([...main.querySelectorAll(".winner-name")].map(x => x.textContent)).toEqual(winners.slice(0, 2).map(i => V.list[i]));
  expect(jugar.mock.calls[0]?.[0]).toMatchObject([{ plan: [{ juego: "wheel", puestos: [0, 1] }], premio: "Libros" }]);
});


it("un plan incompatible no adelanta el resultado ni corona al suplente", async () => {
  leer.mockResolvedValue({
    ...registro,
    sello: { ...sello, meta: "Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)" },
  });
  const enlace = await encodeProof({
    v: 2, id: "4", net: "testnet", contract, names: V.list,
    round, signature, ...{ show: "1:race.0.1.2" },
  });
  const main = await abrir(enlace);
  await vi.waitFor(() => expect(main.textContent).toContain("Ver el resultado sin el juego"));
  expect(main.querySelector(".winner-name, [data-suplentes]")).toBeNull();
  const directo = [...main.querySelectorAll("button")]
    .find(b => b.textContent === "Ver el resultado sin el juego")!;
  directo.click();
  await vi.waitFor(() => expect(main.querySelectorAll(".winner-name")).toHaveLength(2));
  expect(main.querySelector("[data-suplentes]")?.textContent).toContain(V.list[winners[2]!]!);
});

it("el mismo comprobante sin consulta mantiene los roles sellados", async () => {
  leer.mockResolvedValue({
    ...registro,
    sello: { ...sello, meta: "Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)" },
  });
  const main = await abrir(await encodeProof({
    v: 2, id: "4", net: "testnet", contract, names: V.list, round, signature,
  }));
  await vi.waitFor(() => expect(main.querySelector("[data-suplentes]")).not.toBeNull());
  expect(main.querySelectorAll(".winner-name")).toHaveLength(2);
  expect(main.querySelector("[data-suplentes]")?.textContent).toContain(V.list[winners[2]!]!);
});

it("la repetición no inventa un premio predeterminado", async () => {
  jugar.mockReset().mockResolvedValue(true);
  leer.mockResolvedValue({ ...registro, sello: { ...sello, meta: String(T.es.defaultMeta) } });
  const main = await abrir(await encodeProof({
    v: 2, id: "4", net: "testnet", contract, names: V.list, round, signature,
  }), "es&juego=wheel");
  await vi.waitFor(() => expect(main.querySelector("[data-repeticion]")).not.toBeNull());
  main.querySelector<HTMLButtonElement>("[data-repeticion]")!.click();
  await vi.waitFor(() => expect(jugar).toHaveBeenCalledOnce());
  expect(jugar.mock.calls[0]?.[0][0].premio).toBe("");
});

it("no adelanta puestos, revalida y repite sin coronar al suplente", async () => {
  const mirarSorteo = await mirar(), resolver = vi.fn(async () => acceso());
  await mirarSorteo(invitado, resolver);
  expect(jugar).not.toHaveBeenCalled();
  expect(document.querySelector("[data-suplentes]")).toBeNull();
  const ver = () => document.querySelector<HTMLButtonElement>("[data-repeticion]")!.click();
  ver();
  await vi.waitFor(() => expect(document.querySelector("[data-suplentes]")?.textContent).toContain(String(winners[2]! + 1)));
  expect(document.querySelector("[data-ganan]")?.textContent).toContain(winners.slice(0, 2).map(i => i + 1).join(", "));
  ver();
  await vi.waitFor(() => expect(jugar).toHaveBeenCalledTimes(2));
  for (const [partidas] of jugar.mock.calls) expect(partidas).toMatchObject([{ premio: "Libros", r: { ronda: round, firma: signature, semilla: randomness, ganadores: winners.slice(0, 2) } }]);
  expect(resolver.mock.calls.length).toBeGreaterThanOrEqual(3);
});

it("espera la ronda y abre automáticamente después de confirmar el registro", async () => {
  const mirarSorteo = await mirar();
  const ahora = vi.spyOn(Date, "now").mockReturnValue(roundTime(round) * 1000 - 500);
  try {
    leer.mockResolvedValueOnce({ ...registro, sello: { ...sello, drawn: false }, resultado: null });
    await mirarSorteo(invitado, async () => acceso());
    expect(document.querySelector("[role=timer]")?.textContent).toContain("1");
    expect(jugar).not.toHaveBeenCalled();
    ahora.mockReturnValue(roundTime(round) * 1000);
    await vi.waitFor(() => expect(jugar).toHaveBeenCalledOnce(), { timeout: 3000 });
  } finally { ahora.mockRestore(); }
});

it.each(["vencido", "corte", "huella", "puestos"])("no anuncia nada ante %s", async fallo => {
  const mirarSorteo = await mirar();
  if (fallo === "puestos") leer.mockResolvedValue({ ...registro, resultado: { ...resultado, winners: [...winners].reverse() } });
  await mirarSorteo(invitado, async () => {
    if (fallo === "corte") throw new Error();
    return { ...acceso(), ...(fallo === "vencido" ? { expiresAt: 1 } : fallo === "huella" ? { listHash: "a".repeat(64) } : {}) };
  });
  expect(document.querySelector("[data-repeticion], [data-ganan]")).toBeNull();
  expect(document.querySelector("main")?.textContent).toMatch(/venció|conexión|coinciden/i);
  expect(jugar).not.toHaveBeenCalled();
});

const enlaceSinNombres = (): string => location.origin + "/verificar.html#" + hash;
const elBoton = (main: Element): HTMLButtonElement | null => main.querySelector("button[data-sin-nombres]");

it("desde el comprobante con lista se manda, con el mensaje escrito y exclusivamente red, contrato y número", async () => {
  const abierta = { opener: {} as unknown }, open = vi.fn(() => abierta), copiado: string[] = [];
  vi.stubGlobal("open", open);
  Object.defineProperty(document, "execCommand", { configurable: true, value: () => (copiado.push((document.activeElement as HTMLTextAreaElement).value), true) });
  const main = await abrir(await encodeProof({ v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4" }));
  await vi.waitFor(() => expect(elBoton(main)).not.toBeNull(), { timeout: 5000 });
  expect(elBoton(main)!.textContent).toBe("Enlace sin nombres");
  expect(main.querySelectorAll("#v-winners .winner-card")).toHaveLength(3);
  elBoton(main)!.click();
  await vi.waitFor(() => expect(main.querySelector(".s-demas-dice")?.textContent).toBe("También quedó copiado"));
  const [a, b, c] = winners.map(i => i + 1), mensaje = `Salieron los lugares ${a}, ${b} y ${c} de ${V.count}. Miralo acá, sin los nombres: ${enlaceSinNombres()}`;
  expect(new URL(String((open.mock.calls as unknown[][])[0]?.[0])).searchParams.get("text")).toBe(mensaje);
  expect(copiado).toEqual([mensaje]);
  for (const n of V.list) expect(mensaje).not.toContain(n);
});

it("con la cara nueva, Ver el show va donde iba el video, y el enlace sin nombres debajo de la escena", async () => {
  const comprobante = { v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4", show: "1:race.2:race.1:race.0" };
  jugar.mockReset().mockResolvedValue(true);
  const main = await abrir(await encodeProof(comprobante), "es", true);
  await vi.waitFor(() => expect(main.querySelector("[data-repeticion]")).not.toBeNull());
  expect(main.querySelector(".winner-name")).toBeNull();
  main.querySelector<HTMLButtonElement>("[data-repeticion]")!.click();
  await vi.waitFor(() => expect(elBoton(main)).not.toBeNull(), { timeout: 5000 });
  expect(elBoton(main)!.matches("#s-escena + #v-demas > button")).toBe(true);
  expect([...main.querySelectorAll(".s-acciones .vd-lugar > button")].map(b => b.textContent)).toEqual(["Ver el show"]);
  expect([...main.querySelectorAll(".s-acciones > :not(.vd-lugar)")].map(b => b.id)).toEqual(["btn-compartir", "s-rehacer", "btn-comprobar"]);
});

const [uno, dos, tres] = winners.map(i => i + 1);
it.each([
  ["es", `Salieron los lugares ${uno}, ${dos} y ${tres} de ${V.count}`, "Son los números en la lista. Preguntá los nombres a quien organizó.", "Sortear con Tinkazo", "Prueba"],
  ["en", `Numbers ${uno}, ${dos} and ${tres} of ${V.count} came out`, "They are the numbers on the list. Ask the organizer for the names.", "Draw with Tinkazo", "Test"],
])("la página del enlace dice qué lugares salieron, sin nombres ni verde (%s)", async (lang, titulo, aviso, accion, modo) => {
  const main = await abrir(hash, lang, true);
  await vi.waitFor(() => expect(main.textContent).toContain(V.list_hash));
  expect(main.querySelector("h1")?.textContent?.replaceAll("\u00a0", " ")).toBe(titulo);
  expect(main.querySelector(".verdict .lead")?.textContent).toBe(aviso);
  // El modo se dice con su nombre, como en Comprobar, y no con el de la red.
  expect(main.querySelector(".verdict .kicker.marca-prueba")?.textContent).toBe(modo);
  // Una sola acción, y lo técnico plegado.
  expect([...main.querySelectorAll("button, a")].map(x => x.textContent)).toEqual([accion]);
  expect(main.querySelector("details")?.open).toBe(false);
  expect(main.querySelector("details")?.contains(main.querySelector("dl"))).toBe(true);
  expect(main.textContent).not.toContain("Privado");
  for (const n of V.list) expect(main.textContent).not.toContain(n);
  expect(main.querySelector(".ok, #verdict, #v-names")).toBeNull();
});

it("con un solo lugar no se lee como cuántas personas ganaron, y con muchos van todos en su orden", async () => {
  await abrir(hash);
  const { queSalio } = await import("./redes"), { setLang } = await import("./idioma");
  expect(queSalio([7], 18)).toBe("Salió el lugar 7 de 18");
  expect(queSalio([7, 3], 18)).toBe("Salieron los lugares 7 y 3 de 18");
  expect(queSalio([9, 8, 7, 6, 5, 4, 3], 18)).toBe("Salieron 7 lugares de 18");
  setLang("en");
  expect(queSalio([7], 18)).toBe("Number 7 of 18 came out");
  setLang("es");
});

it.each([null, { ...registro, resultado: { ...resultado, winners: [...winners].reverse() } },
  { ...registro, resultado: { ...resultado, signature: "0".repeat(96) } }])("sin datos o si no coinciden no publica puestos (%#)", async r => {
  leer.mockResolvedValue(r ?? { ...registro, sello: null });
  const main = await abrir(hash);
  await vi.waitFor(() => expect(main.textContent).toContain("No se pudo confirmar"));
  expect(main.textContent).not.toContain(V.list_hash);
  expect(main.querySelector(".ok")).toBeNull();
});

it("no consulta números posteriores al retiro del contrato", async () => {
  const anterior = "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH";
  const main = await abrir("publico/testnet/" + anterior + "/937");
  await vi.waitFor(() => expect(main.textContent).toContain("Este enlace no es de un sorteo de Tinkazo"));
  expect(leer).not.toHaveBeenCalled();
});

it.each([["Amigo secreto", "lista"], ["Amigo secreto", "redes"], ["Turnos de limpieza", "lista"], ["Turnos de limpieza", "redes"]])("en %s salen todos los lugares: no hay enlace sin nombres (%s)", async (meta, modo) => {
  const { hexToBytes } = await import("./protocol/quicknet");
  const { select } = await import("./protocol/select");
  leer.mockResolvedValue({
    ...registro,
    sello: { ...sello, meta, numWinners: V.count },
    resultado: { ...resultado, winners: select(hexToBytes(randomness), hexToBytes(V.list_hash), V.count, V.count) },
  });
  const main = await abrir(modo === "redes" ? hash : await encodeProof({
    v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4", prize: meta,
  }));
  if (modo === "redes") {
    await vi.waitFor(() => expect(main.textContent).toContain("No se pudo confirmar"));
    expect(main.textContent).not.toContain("lugares");
  } else {
    await vi.waitFor(() => expect(main.querySelector("#verdict")?.className).toBe("verdict ok"), { timeout: 5000 });
    await import("./redes");
    await new Promise((r) => setTimeout(r, 50));
    expect(elBoton(main)).toBeNull();
  }
});

it("con otro sorteo de la misma lista, Comprobar no ofrece el enlace sin nombres", async () => {
  let llega = (_: object): void => undefined;
  seals.sealsOf.mockReturnValue(new Promise((r) => (llega = r)));
  const main = await abrir(await encodeProof({ v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4" }));
  await vi.waitFor(() => expect(main.querySelectorAll("#v-winners .winner-card")).toHaveLength(3), { timeout: 5000 });
  // Mientras se mira todavía no se sabe.
  await import("./redes");
  expect(elBoton(main)).toBeNull();
  llega(enElContrato({}, [conLaMisma]));
  await vi.waitFor(() => expect(main.querySelector("#verdict")?.className).toContain("partial"));
  await new Promise((r) => setTimeout(r, 50));
  expect(elBoton(main)).toBeNull();
});

it.each([
  ["de la misma cuenta", enElContrato({}, [conLaMisma])],
  ["anterior, de otra cuenta", enElContrato({ elsewhere: [conLaMisma] })],
])("con otro sorteo de la misma lista (%s), la página del enlace lo dice y no festeja", async (_, hay) => {
  seals.sealsOnChain.mockResolvedValue(hay);
  const main = await abrir(hash, "es", true);
  await vi.waitFor(() => expect(main.querySelector(".verdict .lead")?.textContent).toBe("Con esta lista hay otro sorteo. Preguntá cuál vale a quien organizó."));
  expect(main.querySelector<HTMLElement>(".s-redes")?.dataset.estado).toBe("partial");
  expect(main.querySelector(".s-ganadores")).toBeNull();
  expect(main.querySelector("dl")?.textContent).toContain("Hay otro");
});

it("si no se pudieron mirar los otros sorteos lo dice a la vista, no festeja y deja mirar de nuevo", async () => {
  seals.sealsOnChain.mockResolvedValue(null);
  const main = await abrir(hash, "es", true);
  await vi.waitFor(() => expect(main.querySelector("dl")?.textContent).toContain("No se pudo mirar"));
  expect(main.querySelector(".verdict .lead")?.textContent).toBe("No pudimos mirar si hay otro sorteo con esta lista.");
  expect(main.querySelector<HTMLElement>(".s-redes")?.dataset.estado).toBe("partial");
  expect(main.querySelector(".s-ganadores")).toBeNull();
  expect([...main.querySelectorAll("button, a")].map((x) => x.textContent)).toEqual(["Probar de nuevo"]);
});

it.each([
  ["ninguno", enElContrato(), "Ninguno con esta misma huella"],
  ["de la misma cuenta, con la misma cantidad de gente", enElContrato({}, [{ ...conLaMisma, listHash: "ab".repeat(32) }]), "Hay otro con la misma cantidad de personas"],
  ["de otra cuenta, casi a la misma hora", enElContrato({ cercanos: [{ ...conLaMisma, count: 30, listHash: "ab".repeat(32) }] }), "Hay otro con la misma cantidad de personas"],
])("lo que se comprobó dice lo mismo que Comprobar de los otros sorteos (%s), sin sacar la fiesta", async (_, hay, dice) => {
  seals.sealsOnChain.mockResolvedValue(hay);
  const main = await abrir(hash, "es", true);
  await vi.waitFor(() => expect(main.querySelector("dl dd:last-child")?.textContent).toBe(dice));
  expect(main.querySelector<HTMLElement>(".s-redes")?.dataset.estado).toBe("ok");
});

it("de la lista de ejemplo no se busca nada: la sella cualquiera que prueba", async () => {
  ejemplos.add(V.list_hash);
  try {
    const main = await abrir(hash, "es", true);
    await vi.waitFor(() => expect(main.querySelector("dl")?.textContent).toContain("Es la lista de ejemplo"));
    expect(seals.sealsOnChain).not.toHaveBeenCalled();
  } finally {
    ejemplos.clear();
  }
});

it("si lo que se selló dice que no es el primer sorteo del grupo, no festeja", async () => {
  leer.mockResolvedValue({ ...registro, sello: { ...sello, meta: "Bici (sorteo 2: no estaba)" } });
  const main = await abrir(hash, "es", true);
  await vi.waitFor(() => expect(main.querySelector(".verdict .lead")?.textContent).toContain("No es el primer sorteo de este grupo."));
  expect(main.querySelector<HTMLElement>(".s-redes")?.dataset.estado).toBe("partial");
});

it.each([
  ["sin conexión", () => void leer.mockRejectedValue(new Error("sin red")), "No pudimos mirar el sorteo", "Probar de nuevo"],
  ["cerrado y sin sortear", () => void leer.mockResolvedValue({ ...registro, sello: { ...sello, drawn: false }, resultado: null }), "Este sorteo todavía no salió", "Probar de nuevo"],
  ["un número que no existe", () => void leer.mockResolvedValue({ ...registro, siguiente: 4, sello: null, resultado: null }), "No encontramos un sorteo con este número", "Sortear con Tinkazo"],
  ["uno que el contrato ya no guarda", () => void leer.mockResolvedValue({ ...registro, sello: null, resultado: null }), "No se pudo confirmar el resultado", "Sortear con Tinkazo"],
])("%s: dice qué pasó, y la tecla es lo que sirve ahí", async (_, antes, titulo, tecla) => {
  antes();
  const main = await abrir(hash, "es", true);
  await vi.waitFor(() => expect(main.querySelector("h1")?.textContent).toBe(titulo));
  expect([...main.querySelectorAll("button, a")].map((x) => x.textContent)).toEqual([tecla]);
  expect(main.textContent).not.toContain(V.list_hash);
});

it.each([
  ["otro contrato", "publico/testnet/C" + "A".repeat(55) + "/4"],
  ["otra red", "publico/mainnet/" + contract + "/4"],
  ["un número mal escrito", "publico/testnet/" + contract + "/04"],
])("con %s dice que el enlace no es de Tinkazo, y no que falta confirmar un resultado", async (_, fragmento) => {
  const main = await abrir(fragmento, "es", true);
  await vi.waitFor(() => expect(main.querySelector("h1")?.textContent).toBe("Este enlace no es de un sorteo de Tinkazo"));
  expect(leer).not.toHaveBeenCalled();
});

it.each([["es", true, "Probar de nuevo"], ["en", false, "Try again"]] as const)("si la página del enlace no baja, lo dice y deja probar de nuevo (%s, cara nueva: %s)", async (lang, nueva, tecla) => {
  vi.doMock("./redes", () => { throw new Error("sin red"); });
  try {
    const main = await abrir(hash, lang, nueva);
    await vi.waitFor(() => expect(main.querySelector("#verdict button:last-child")?.textContent).toBe(tecla));
    expect(main.querySelector("#verdict-title")?.textContent).toBe(T[lang].vCannotFinish);
    expect(main.querySelector("#verdict")?.className).toBe("verdict partial");
  } finally {
    vi.doUnmock("./redes");
  }
});

it("la tarjeta del chat vale para el comprobante y para el enlace sin nombres: no pone en duda a quien ganó", () => {
  const pagina = new DOMParser().parseFromString(readFileSync("verificar.html", "utf8"), "text/html");
  const dice = pagina.querySelector('meta[property="og:description"]')?.getAttribute("content");
  expect(dice).toBe("Rehacé el sorteo desde tu celular. Tiene que dar lo mismo.");
});
