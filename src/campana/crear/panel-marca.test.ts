// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MarcaDelCreador } from "../../marca-de-empresa/en-el-creador";
import { marcaVacia, type Marca } from "../../marca-de-empresa/marca";
import { T } from "../../i18n";
import { montarCreador, type Creador, type DepsDelCreador } from "./panel";

/** Crear campaña con Tu marca: la campaña empieza con ella, el logo se edita en el mismo editor, y hay una salida para sortear ahora. */

const LOGO = { t: "image/png" as const, b: "AAAA" };
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const dice = (idioma: "es" | "en", clave: string): string => String((T[idioma] as unknown as Record<string, unknown>)[clave] ?? clave);

let creador: Creador, marca: Marca | null, editar: ReturnType<typeof vi.fn<MarcaDelCreador["editar"]>>, abrir: ReturnType<typeof vi.fn<NonNullable<MarcaDelCreador["abrir"]>>>;
const guardarBases = vi.fn(() => true), guardar = vi.fn<NonNullable<MarcaDelCreador["guardar"]>>(), achicar = vi.fn(async () => ({ tipo: "image/webp" as const, datos: "BBBB" }));

function montar(mas: Partial<DepsDelCreador> = {}): void {
  document.body.innerHTML = '<main id="raiz"></main>';
  const deps: DepsDelCreador = {
    tx: (k) => dice("es", k), dic: dice, idioma: () => "es", ahora: () => Date.UTC(2026, 11, 24, 12), zona: "America/La_Paz", almacen: null, demo: false, sufijo: () => "abcd",
    achicar, logoClaro: async () => false, leerArchivo: async () => "", validar: async () => ({ ok: false, motivo: "x" }) as never, descargar: () => undefined, compartir: null, costo: () => null,
    origen: "http://localhost", tema: null, cuadro: (f) => f(), esperar: () => () => undefined, escala: () => () => undefined,
    marca: { leer: () => marca, editar, abrir, guardar, guardarBases },
    ...mas,
  };
  creador = montarCreador($("raiz"), deps);
}

beforeEach(() => {
  marca = { ...marcaVacia(), nombre: "Café Nora", logo: LOGO, color: "verde", redes: [{ tipo: "instagram", url: "https://www.instagram.com/cafenora" }], bases: { es: "Mis bases", en: null, moldeEs: "Las de otra campaña", moldeEn: null } };
  editar = vi.fn(async () => undefined);
  abrir = vi.fn(async () => undefined);
  guardarBases.mockClear();
  guardar.mockClear();
  achicar.mockClear();
});

describe("Crear campaña con Tu marca", () => {
  it("empieza con el nombre, el logo y el color, y las salidas siguen ahí", () => {
    montar();
    expect(creador.formulario()).toMatchObject({ nombre: "Café Nora", color: "verde", logo: { tipo: "image/png", datos: "AAAA" } });
    $("ccp-sortear-marca").click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("sin marca empieza en blanco", () => {
    marca = null;
    montar();
    expect(creador.formulario()).toMatchObject({ nombre: "", logo: null, color: null });
    expect($("ccp-logo-subir")).not.toBeNull();
  });

  it("el logo se edita en el editor, con un solo botón, y Quitar lo saca", async () => {
    editar.mockImplementation(async (o) => o.listo({ tipo: "image/webp", datos: "CCCC" }));
    montar();
    expect($("ccp-logo-otro")).toBeNull();
    expect($("ccp-logo-blanco")).toBeNull();
    $("ccp-logo-editar").click();
    await vi.waitFor(() => expect(creador.formulario().logo).toEqual({ tipo: "image/webp", datos: "CCCC" }));
    expect(editar.mock.calls[0]![0].logo).toEqual({ tipo: "image/png", datos: "AAAA" });
    expect(achicar).not.toHaveBeenCalled();
    $("ccp-logo-quitar").click();
    expect(creador.formulario().logo).toBeNull();
  });

  it("al cerrar el editor, el foco va al botón del logo que quedó a la vista", async () => {
    let cerrar = (): void => undefined;
    editar.mockImplementation(async (o) => {
      cerrar = () => {
        o.listo({ tipo: "image/webp", datos: "CCCC" });
        o.cerrado?.();
      };
    });
    montar();
    $("ccp-logo-editar").focus();
    $("ccp-logo-editar").click();
    await vi.waitFor(() => expect(document.querySelector(".ccp-logo-estado")?.textContent).toBe(""));
    (document.activeElement as HTMLElement | null)?.blur();
    cerrar();
    expect(creador.formulario().logo?.datos).toBe("CCCC");
    expect(document.activeElement).toBe($("ccp-logo-editar"));
  });

  it("si el editor no baja, la imagen elegida se achica sola y no se pierde", async () => {
    editar.mockRejectedValue(new Error("sin red"));
    montar();
    const archivo = $<HTMLInputElement>("ccp-logo-archivo");
    Object.defineProperty(archivo, "files", { value: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })] });
    archivo.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(creador.formulario().logo).toEqual({ tipo: "image/webp", datos: "BBBB" }));
  });

  it("la red guardada viene escrita al sumarla, y las bases guardadas se ponen con un toque y avisan que son de otra campaña", () => {
    montar();
    for (const n of [2, 3, 4]) { creador.formulario().visitado = 6; creador.pintar(); $(`ccp-ir-${n}`).click(); }
    $("ccp-sumar-instagram").click();
    expect(creador.formulario().pasos[0]!.url).toBe("https://www.instagram.com/cafenora");
    $("ccp-ir-5").click();
    $("ccp-bases-mias").click();
    // El inglés que nadie escribió se sigue escribiendo solo, con lo de esta campaña.
    expect(creador.formulario().bases).toEqual({ es: "Mis bases", en: null, moldeEs: "Las de otra campaña", moldeEn: null });
    expect($("ccp-bases-guardar").textContent).toBe("Guardadas");
    expect(document.body.textContent).toContain(dice("es", "ccBasesCambiaron"));
    $("ccp-dejarlas").click();
    expect($("ccp-rehacer")).toBeNull();
    expect(creador.formulario().bases.es).toBe("Mis bases");
  });

  it("guardar las bases guarda solo lo escrito a mano, con lo que se escribía solo en esta campaña", () => {
    marca = { ...marca!, bases: null };
    montar();
    creador.formulario().visitado = 6;
    creador.pintar();
    $("ccp-ir-5").click();
    const area = $<HTMLTextAreaElement>("ccp-bases"), automatica = area.value;
    area.value = "Mis bases nuevas";
    area.dispatchEvent(new Event("input"));
    creador.pintar();
    $("ccp-bases-guardar").click();
    expect(guardarBases).toHaveBeenCalledWith({ es: "Mis bases nuevas", en: null, moldeEs: automatica, moldeEn: null });
  });

  it("un logo de la marca que pesa de más se achica solo: la campaña nunca guarda uno que después no se puede leer", async () => {
    marca = { ...marca!, logo: { t: "image/png", b: "A".repeat(61_440) } };
    montar();
    expect(creador.formulario()).toMatchObject({ nombre: "Café Nora", logo: null });
    await vi.waitFor(() => expect(creador.formulario()).toMatchObject({ logo: { tipo: "image/webp", datos: "BBBB" } }));
    // Se achicó, pero no es claro: no lleva placa.
    expect(creador.formulario().placa).toBeUndefined();
    // Sigue siendo la campaña recién empezada: las otras salidas quedan a la vista.
    expect($("ccp-sortear-marca")).not.toBeNull();
    // Lo mismo con el que se probó en el mapa.
    creador.ponerMarca("Café Nora", { tipo: "image/png", datos: "C".repeat(61_440) });
    await vi.waitFor(() => expect(achicar).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(creador.formulario().logo?.datos).toBe("BBBB"));
  });

  it("si ese logo no se puede achicar, la campaña sigue sin él y lo dice", async () => {
    achicar.mockResolvedValueOnce(null as never);
    marca = { ...marca!, logo: { t: "image/png", b: "A".repeat(61_440) } };
    montar();
    await vi.waitFor(() => expect(document.body.textContent).toContain(dice("es", "ccLogoNo")));
    expect(creador.formulario()).toMatchObject({ nombre: "Café Nora", logo: null });
  });

  it("lo que se cambia de la marca en la campaña queda en Tu marca", () => {
    montar();
    const nombre = $<HTMLInputElement>("ccp-nombre");
    nombre.value = "Café Nora y Beto";
    nombre.dispatchEvent(new Event("input"));
    // Tu marca abre con lo recién escrito, sin esperar.
    creador.tuMarca();
    expect(guardar.mock.calls).toEqual([[{ nombre: "Café Nora y Beto" }, "abcd"]]);
    expect(guardar.mock.invocationCallOrder[0]).toBeLessThan(abrir.mock.invocationCallOrder[0]!);
    creador.ponerMarca("Panadería Beto", { tipo: "image/webp", datos: "DDDD" });
    creador.desmontar();
    expect(guardar.mock.calls[1]).toEqual([{ nombre: "Panadería Beto", logo: { tipo: "image/webp", datos: "DDDD" } }, "abcd"]);
  });

  it("lo que cambia en Tu marca entra en la campaña al cerrarla, sin volver a guardarse. La de un archivo ajeno no cambia", () => {
    montar();
    creador.tuMarca();
    marca = { ...marca!, nombre: "Panadería Beto", color: "azul", logo: { t: "image/png", b: "EEEE" } };
    abrir.mock.calls[0]![1]!();
    expect(creador.formulario()).toMatchObject({ nombre: "Panadería Beto", color: "azul", logo: { tipo: "image/png", datos: "EEEE" } });
    // Cerrar la prueba del mapa no reemplaza lo que ya estaba.
    creador.ponerMarca("Panadería de Nora", { tipo: "image/png", datos: "DDDD" }, true);
    expect(creador.formulario()).toMatchObject({ nombre: "Panadería Beto", logo: { datos: "EEEE" } });
    // Si allá no se tocó nada, la campaña queda como estaba aunque no digan lo mismo.
    marca = { ...marca, nombre: "Panadería de Nora" };
    creador.tuMarca();
    abrir.mock.calls[1]![1]!();
    expect(creador.formulario().nombre).toBe("Panadería Beto");
    // Y sacar el logo allá lo saca acá.
    creador.tuMarca();
    marca = { ...marca, logo: null };
    abrir.mock.calls[2]![1]!();
    expect(creador.formulario().logo).toBeNull();
    creador.desmontar();
    expect(guardar).not.toHaveBeenCalled();
  });

  it("quitar el logo lo saca solo de esta campaña, también uno que se puso recién", () => {
    montar();
    $("ccp-logo-quitar").click();
    expect(creador.formulario().logo).toBeNull();
    creador.ponerMarca("", { tipo: "image/png", datos: "DDDD" });
    $("ccp-logo-quitar").click();
    creador.desmontar();
    for (const [c] of guardar.mock.calls) expect(c).toEqual({});
    expect(marca?.logo).toEqual(LOGO);
  });

  it("un logo que es solo de esta campaña no lo cambian Tu marca ni Hacer una campaña", () => {
    montar();
    creador.ponerMarca("", { tipo: "image/png", datos: "DDDD" });
    for (const logo of [{ t: "image/png" as const, b: "EEEE" }, null]) {
      creador.tuMarca();
      marca = { ...marca!, color: "azul", logo };
      const [hacerCampana, alCerrar] = abrir.mock.calls.at(-1)!;
      alCerrar!();
      hacerCampana!();
      expect(creador.formulario()).toMatchObject({ color: "azul", logo: { datos: "DDDD" } });
    }
  });

  it("borrar el nombre no se lo borra a Tu marca", () => {
    montar();
    creador.ponerMarca("", { tipo: "image/png", datos: "AAAA" });
    expect(creador.formulario().nombre).toBe("Café Nora");
    const nombre = $<HTMLInputElement>("ccp-nombre");
    nombre.value = "";
    nombre.dispatchEvent(new Event("input"));
    creador.desmontar();
    for (const [c] of guardar.mock.calls) expect(c).not.toHaveProperty("nombre");
  });

  it("Hacer una campaña desde Tu marca la trae puesta", () => {
    marca = null;
    montar();
    creador.tuMarca();
    marca = { ...marcaVacia(), nombre: "Panadería Beto", color: "azul" };
    abrir.mock.calls[0]![0]!();
    expect(creador.formulario()).toMatchObject({ nombre: "Panadería Beto", color: "azul" });
  });
});

/** Un logo claro sobre transparente desaparece en las placas blancas del cartel y del celular de la gente: en la campaña lleva su placa de noche. */
describe("un logo blanco, venga de donde venga", () => {
  const CLAROS = ["AAAA", "EEEE", "CCCC", "DDDD"];
  /** Los claros salen con su placa: el mismo nombre y NN. */
  const vestir = vi.fn(async (archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => {
    // El Blob de esta página de mentira no sabe leerse solo.
    const suyo = await new Promise<string>((r) => {
      const l = new FileReader();
      l.onload = () => r(String(l.result).split(",")[1] ?? "");
      l.readAsDataURL(archivo);
    });
    return { tipo: "image/webp" as const, datos: o.oscuro ? `${suyo.slice(0, 2)}NN` : suyo.slice(0, 4) };
  });
  const claro: Partial<DepsDelCreador> = { achicar: vestir, logoClaro: async (l) => CLAROS.includes(l.datos), logoConPlaca: async (l) => l.datos.endsWith("NN") };
  const conPlaca = (datos: string): Promise<void> => vi.waitFor(() => expect(creador.formulario()).toMatchObject({ logo: { datos }, placa: true }));

  it("el de Tu marca, el que se cambia ahí y el que se probó en el mapa quedan con su placa, y a Tu marca va el de verdad", async () => {
    montar(claro);
    await conPlaca("AANN");
    // Nadie tocó nada: sigue siendo el de la marca.
    expect($("ccp-sortear-marca")).not.toBeNull();
    creador.tuMarca();
    marca = { ...marca!, logo: { t: "image/png", b: "EEEE" } };
    abrir.mock.calls[0]![1]!();
    await conPlaca("EENN");
    creador.ponerMarca("", { tipo: "image/png", datos: "DDDD" });
    await conPlaca("DDNN");
    creador.desmontar();
    expect(guardar.mock.calls.map(([c]) => c)).toEqual([{ logo: { tipo: "image/png", datos: "DDDD" } }]);
  });

  it("el que sale del editor también, y al volver a abrirlo se edita el de verdad, sin la placa", async () => {
    editar.mockImplementation(async (o) => o.listo({ tipo: "image/webp", datos: "CCCC" }));
    montar(claro);
    $("ccp-logo-editar").click();
    await conPlaca("CCNN");
    editar.mockImplementation(async () => undefined);
    $("ccp-logo-editar").click();
    await vi.waitFor(() => expect(editar).toHaveBeenCalledTimes(2));
    expect(editar.mock.calls[1]![0]).toMatchObject({ logo: { datos: "CCCC" }, propia: true, campana: "abcd" });
  });

  it("abrir el editor y cerrarlo sin Listo mientras se hacía su placa no la deja a medias", async () => {
    let soltar = (): void => undefined;
    const lento = vi.fn(async (archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => {
      if (lento.mock.calls.length === 1) await new Promise<void>((r) => (soltar = r));
      return vestir(archivo, o);
    });
    montar({ ...claro, achicar: lento });
    await vi.waitFor(() => expect(lento).toHaveBeenCalledTimes(1));
    $("ccp-logo-editar").click();
    soltar();
    await conPlaca("AANN");
  });

  it("uno que pesa de más se achica con su placa puesta", async () => {
    marca = { ...marca!, logo: { t: "image/png", b: "A".repeat(61_440) } };
    montar(claro);
    await conPlaca("AANN");
  });

  it("al volver a la campaña guardada se reconoce que es el de la marca: lo que se cambia en Tu marca entra, y el editor abre el de verdad", async () => {
    localStorage.clear();
    montar({ ...claro, almacen: localStorage, esperar: (f) => { f(); return () => undefined; } });
    await conPlaca("AANN");
    $("ccp-color-azul").click();
    creador.desmontar();
    montar({ ...claro, almacen: localStorage });
    expect(creador.formulario()).toMatchObject({ logo: { datos: "AANN" }, color: "azul" });
    $("ccp-logo-editar").click();
    expect(editar.mock.calls[0]![0].logo?.datos).toBe("AAAA");
    creador.tuMarca();
    marca = { ...marca!, logo: { t: "image/png", b: "EEEE" } };
    abrir.mock.calls[0]![1]!();
    await conPlaca("EENN");
    localStorage.clear();
  });

  it("al volver a la campaña guardada, el de un cliente también se edita sin la placa. Empezar de nuevo lo olvida", async () => {
    localStorage.clear();
    const guardado: Partial<DepsDelCreador> = { ...claro, almacen: localStorage, esperar: (f) => { f(); return () => undefined; } };
    editar.mockImplementation(async (o) => o.listo({ tipo: "image/webp", datos: "CCCC" }));
    montar(guardado);
    await conPlaca("AANN");
    $("ccp-logo-editar").click();
    await conPlaca("CCNN");
    creador.desmontar();
    editar.mockReset().mockResolvedValue(undefined);
    montar({ ...claro, almacen: localStorage });
    $("ccp-logo-editar").click();
    expect(editar.mock.calls[0]![0].logo?.datos).toBe("CCCC");
    expect(localStorage.getItem("tinkazo.crear-campana.logo")).toContain("CCCC");
    creador.empezarOtra(creador.formulario().sufijo);
    creador.desmontar();
    expect(localStorage.getItem("tinkazo.crear-campana.logo") ?? "").not.toContain("CCCC");
    localStorage.clear();
  });

  it("sin el editor, el primero que se sube se reconoce como el de Tu marca después de recargar", async () => {
    localStorage.clear();
    marca = null;
    editar.mockRejectedValue(new Error("sin red"));
    // La placa sale de la foto original y Tu marca guarda la achicada: vestir de nuevo la achicada no da lo mismo.
    const guardado: Partial<DepsDelCreador> = {
      almacen: localStorage, esperar: (f) => { f(); return () => undefined; }, logoClaro: async (l) => l.datos === "CCCC", logoConPlaca: async (l) => l.datos.endsWith("NN"),
      achicar: async (archivo, o) => ({ tipo: "image/webp", datos: o.oscuro ? (archivo.type === "image/jpeg" ? "FFNN" : "GGNN") : "CCCC" }),
    };
    montar(guardado);
    const archivo = $<HTMLInputElement>("ccp-logo-archivo");
    Object.defineProperty(archivo, "files", { value: [new File([new Uint8Array([1])], "foto.jpg", { type: "image/jpeg" })] });
    archivo.dispatchEvent(new Event("change"));
    await conPlaca("FFNN");
    expect(guardar.mock.calls.at(-1)![0]).toEqual({ logo: { tipo: "image/webp", datos: "CCCC" } });
    marca = { ...marcaVacia(), logo: { t: "image/webp", b: "CCCC" } };
    creador.desmontar();
    montar(guardado);
    creador.tuMarca();
    marca = { ...marca, logo: { t: "image/png", b: "OOOO" } };
    abrir.mock.calls[0]![1]!();
    await vi.waitFor(() => expect(creador.formulario().logo?.datos).toBe("OOOO"));
    localStorage.clear();
  });

  it("en una campaña ya firmada, el logo que vino en el archivo no se toca, y uno blanco que se elige después toma su placa", async () => {
    localStorage.clear();
    montar();
    const suyo = { ...creador.formulario(), nombre: "Cliente", logo: { tipo: "image/png", datos: "AAAA" } };
    creador.desmontar();
    const texto = JSON.stringify({ empresa: { nombre: "Cliente", logo: { tipo: "image/png", datos: "AAAA" } } });
    localStorage.setItem("tinkazo.crear-campana.v1", JSON.stringify({ ...suyo, origen: { texto, firma: "FIRMA", evento: "cliente-abcd", nombre: "Cliente", fecha: "2026-12-26", abre: "10:00" } }));
    editar.mockImplementation(async (o) => o.listo({ tipo: "image/webp", datos: "CCCC" }));
    montar({ ...claro, almacen: localStorage });
    await new Promise((r) => setTimeout(r, 10));
    expect(creador.formulario()).toMatchObject({ origen: { firma: "FIRMA" }, logo: { datos: "AAAA" } });
    $("ccp-logo-editar").click();
    await conPlaca("CCNN");
    localStorage.clear();
  });

  it("uno oscuro queda como está", async () => {
    marca = { ...marca!, logo: { t: "image/png", b: "OOOO" } };
    vestir.mockClear();
    montar(claro);
    await new Promise((r) => setTimeout(r, 10));
    expect(creador.formulario().logo?.datos).toBe("OOOO");
    expect(creador.formulario().placa).toBeUndefined();
    expect(vestir).not.toHaveBeenCalled();
  });
});
