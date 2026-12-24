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

function montar(): void {
  document.body.innerHTML = '<main id="raiz"></main>';
  const deps: DepsDelCreador = {
    tx: (k) => dice("es", k), dic: dice, idioma: () => "es", ahora: () => Date.UTC(2026, 11, 24, 12), zona: "America/La_Paz", almacen: null, demo: false, sufijo: () => "abcd",
    achicar, logoClaro: async () => false, leerArchivo: async () => "", validar: async () => ({ ok: false, motivo: "x" }) as never, descargar: () => undefined, compartir: null, costo: () => null,
    origen: "http://localhost", tema: null, cuadro: (f) => f(), esperar: () => () => undefined, escala: () => () => undefined,
    marca: { leer: () => marca, editar, abrir, guardar, guardarBases },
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
    await vi.waitFor(() => expect(creador.formulario()).toMatchObject({ logo: { tipo: "image/webp", datos: "BBBB" }, placa: true }));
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
    expect(guardar.mock.calls).toEqual([[{ nombre: "Café Nora y Beto" }]]);
    expect(guardar.mock.invocationCallOrder[0]).toBeLessThan(abrir.mock.invocationCallOrder[0]!);
    creador.ponerMarca("Panadería Beto", { tipo: "image/webp", datos: "DDDD" });
    creador.desmontar();
    expect(guardar.mock.calls[1]).toEqual([{ nombre: "Panadería Beto", logo: { tipo: "image/webp", datos: "DDDD" } }]);
  });

  it("lo que cambia en Tu marca entra en la campaña al cerrarla, sin volver a guardarse. La de un archivo ajeno no cambia", () => {
    montar();
    creador.tuMarca();
    marca = { ...marca!, nombre: "Panadería Beto", color: "azul", logo: { t: "image/png", b: "EEEE" } };
    abrir.mock.calls[0]![1]!();
    expect(creador.formulario()).toMatchObject({ nombre: "Panadería Beto", color: "azul", logo: { tipo: "image/png", datos: "EEEE" } });
    // Sin tocar nada, lo que se cambió solo en la campaña queda.
    creador.ponerMarca("Panadería de Nora", null, true);
    creador.tuMarca();
    abrir.mock.calls[1]![1]!();
    expect(creador.formulario().nombre).toBe("Panadería de Nora");
    // Y sacar el logo allá lo saca acá.
    creador.tuMarca();
    marca = { ...marca, logo: null };
    abrir.mock.calls[2]![1]!();
    expect(creador.formulario().logo).toBeNull();
    creador.desmontar();
    expect(guardar).not.toHaveBeenCalled();
  });

  it("borrar el nombre no se lo borra a Tu marca", () => {
    montar();
    creador.ponerMarca("", null);
    expect(creador.formulario().nombre).toBe("Café Nora");
    const nombre = $<HTMLInputElement>("ccp-nombre");
    nombre.value = "";
    nombre.dispatchEvent(new Event("input"));
    creador.desmontar();
    for (const [c] of guardar.mock.calls) expect(c).toEqual({});
  });

  it("Hacer una campaña desde Tu marca la trae puesta", () => {
    marca = null;
    montar();
    creador.tuMarca();
    marca = { ...marcaVacia(), nombre: "Panadería Beto", color: "azul" };
    abrir.mock.calls[0]![0]();
    expect(creador.formulario()).toMatchObject({ nombre: "Panadería Beto", color: "azul" });
  });
});
