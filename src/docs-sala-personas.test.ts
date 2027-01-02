/**
 * Lo que dicen los documentos de la línea de persona no promete más de lo que es cierto: mientras la sala vive, quien tiene
 * acceso a su almacenamiento puede comprobar si una cuenta de Google conocida se anotó.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8").replace(/\s+/gu, " ");
const FRASE = "mientras la sala vive, quien tiene acceso a su almacenamiento puede comprobar si una cuenta de google conocida se anotó";

describe("los documentos de la línea de persona dicen quién puede comprobar una cuenta", () => {
  it("el README de la sala lo dice junto a lo que se borra a las 24 horas", () => {
    const lee = leer("../workers/sala/README.md");
    const desde = lee.indexOf("Cómo se entera quien gana");
    expect(desde).toBeGreaterThan(-1);
    expect(lee.slice(desde, desde + 2500).toLowerCase()).toContain(FRASE);
  });

  it("el párrafo de la línea de persona de premios lo dice y la frase está una sola vez", () => {
    const lee = leer("../docs/premios.md");
    const desde = lee.indexOf("**La línea de persona");
    expect(desde).toBeGreaterThan(-1);
    const hasta = lee.indexOf("**El código de entrega", desde);
    expect(lee.slice(desde, hasta).toLowerCase()).toContain(FRASE);
    expect(lee.toLowerCase().split(FRASE).length - 1).toBe(1);
  });
});

describe("los documentos dicen lo que ve quien ganó y lo que no recupera", () => {
  it("el README de la sala y la operación dicen que en otro navegador, después del sorteo, no se ve el código y decide quien organiza", () => {
    const sala = leer("../workers/sala/README.md");
    const desde = sala.indexOf("Cómo se entera quien gana");
    expect(sala.slice(desde, desde + 2500)).toContain("quien abre el enlace en otro navegador después del sorteo no ve su código");
    const operacion = leer("../docs/operacion.md");
    const limite = operacion.indexOf("Desde otro celular o desde otro navegador no sirve");
    expect(limite).toBeGreaterThan(-1);
    expect(operacion.slice(limite, limite + 900)).toContain("pregunte en el stand");
    expect(operacion.slice(limite, limite + 900)).toContain("decide quien organiza");
  });

  it("la UX dice que Ganaste no tiene botón y que No soy yo existe solo con la lista abierta", () => {
    const ux = leer("../docs/ux.md");
    const desde = ux.indexOf("Con premio en mano, la única plata de la que habla el panel");
    const parrafo = ux.slice(desde, desde + 6000);
    expect(parrafo).toContain("sin ningún botón de recibir");
    expect(parrafo).toContain("No soy yo existe solo en la pantalla de anotada con la lista abierta");
    expect(parrafo).toContain("después del cierre ninguna pantalla ofrece olvidar");
  });

  it("la operación dice el ritmo con que Ganaste pide el código y cuándo para, como lo hace el celular", () => {
    // Las esperas mismas las fija `src/campana/celular-codigo.test.ts`: 15 segundos (que el celular de personas estira a 30), 30,
    // y nueve de 60.
    const operacion = leer("../docs/operacion.md");
    const desde = operacion.indexOf("Si el código tarda, el celular lo vuelve a pedir solo");
    expect(desde).toBeGreaterThan(-1);
    const renglon = operacion.slice(desde, desde + 600);
    expect(renglon).toContain("a los 30 segundos más o menos, otra vez a los 30, a los 60 y después una vez por minuto, hasta sumar unos 10 minutos");
    expect(renglon).toContain("Después para y ofrece Probar de nuevo");
    expect(operacion).not.toContain("lo pide tres veces (a los 15, 30 y 60 segundos)");
  });

  it("la UX dice la pregunta de No soy yo con Cancelar primero, el aviso de después y el ritmo con que Ganaste pide el código", async () => {
    const { TEXTOS_CAMPANA } = await import("./campana/textos");
    const ux = leer("../docs/ux.md");
    const desde = ux.indexOf("Con premio en mano, la única plata de la que habla el panel");
    const parrafo = ux.slice(desde, desde + 6000);
    expect(parrafo).toContain("ofrece Cancelar y Usar otra cuenta, en ese orden");
    expect(parrafo).toContain("el aviso de que quien ya se anotó sigue en la lista y puede volver a entrar con su cuenta");
    expect(parrafo).toContain("El foco va a la pregunta cuando aparece y al aviso cuando vuelve la previa");
    expect(parrafo).toContain("lo sigue pidiendo, sin botones, unos 10 minutos: a los 30 segundos más o menos, otra vez a los 30, a los 60 y después una vez por minuto");
    expect(parrafo).toContain("Cuenta también la consulta que no llega a la sala, así una sala caída no deja al celular preguntando sin fin");
    expect(parrafo).toContain("Pasado ese tiempo para y ofrece Probar de nuevo, que consulta una vez por toque");
    expect(parrafo).toContain("Volver a la pestaña también consulta, sin gastar ese tiempo");
    expect(parrafo).not.toContain("Una consulta que no llega a la sala no cuenta para esas dos");
    // Lo que dicen los documentos es lo que dice la pantalla.
    expect(TEXTOS_CAMPANA.es.cpOlvidarAviso).toBe("Listo. Quien ya se anotó sigue en la lista y puede volver a entrar con su cuenta.");
  });

  it("la operación dice cuánto dura la protección de la ventana de Google y qué cambios no repintan la previa", () => {
    const operacion = leer("../docs/operacion.md");
    const desde = operacion.indexOf("**El permiso es el de la nota que la persona tenía a la vista al tocar.**");
    expect(desde).toBeGreaterThan(-1);
    const renglon = operacion.slice(desde, desde + 1800);
    expect(renglon).toContain("la previa no se vuelve a pintar por ningún cambio que llegue de la sala");
    expect(renglon).toContain("pasan tres minutos del toque (Google no avisa cuando se cierra su ventana sin entrar)");
    expect(renglon).toContain("El cambio de idioma sí pinta la previa");
    expect(renglon).toContain("el cierre de la lista cambia la pantalla igual");
  });
});

describe("los documentos dicen lo que el comprobante muestra de una lista de personas", () => {
  const operacion = leer("../docs/operacion.md");
  const desde = operacion.indexOf("El show y las tarjetas del resultado dicen el nombre");
  const renglon = operacion.slice(desde, operacion.indexOf("- La pantalla del resultado trae una sola línea", desde));

  it("la operación no dice que el comprobante muestra las líneas: dice el lugar, y con qué se recalcula la huella", () => {
    expect(desde).toBeGreaterThan(-1);
    expect(operacion).not.toContain("salvo la lista sellada del comprobante");
    expect(operacion).not.toContain("la lista pública que cualquiera recalcula");
    expect(renglon).toContain("Ninguna pantalla muestra una línea `p1:`");
    expect(renglon).toContain("La lista sellada del comprobante también dice Lugar n en cada fila");
    // La huella la recalcula la página del comprobante, y sus pasos dicen que esa lista no se baja: quien organiza no es el único que puede.
    expect(renglon).toContain("La huella la recalcula la página del comprobante con la lista sellada que trae el enlace");
    expect(renglon).toContain("dicen que esa lista no se baja desde ahí");
    expect(renglon).not.toContain("La huella se recalcula con la lista sellada que tiene quien organiza");
  });

  it("dice Lugar n donde el show y las tarjetas dicen Lugar n, y Lugar n de la lista donde se dice así", () => {
    expect(renglon).toContain("si esta pestaña no lo tiene, Lugar n (o Sin nombre, si la lista del cuadro no trae esa línea)");
    // Mis sorteos, el evento y el celular de quien mira ponen el nombre si la pestaña lo tiene: el comprobante, nunca.
    expect(renglon).toContain("Mis sorteos, el evento y el celular de quien mira dicen el nombre si esa pestaña lo tiene, y Lugar n de la lista si no");
    expect(renglon).toContain("Ese nombre queda guardado en Mis sorteos, en el navegador de quien sorteó, y viaja en el enlace del evento");
    expect(renglon).toContain("El comprobante dice siempre Lugar n de la lista");
  });

  it("dice lo que el evento comprueba y que el comprobante no ofrece buscar por nombre", () => {
    expect(renglon).toContain("En la página del evento lo comprobado es ese lugar");
    expect(renglon).toContain("no ofrece buscar por nombre");
  });

  it("los textos que cita son los del sitio", async () => {
    const { T } = await import("./i18n");
    expect(T.es.vLugar).toBe("Lugar {n}");
    expect(T.es.vLugarDeLaLista).toBe("Lugar {n} de la lista");
    expect(T.es.vPersonaAnotada).toBe("Sin nombre");
  });
});

describe("los documentos dicen lo que el panel mira antes de abrir y lo que el celular hace sin respuesta", () => {
  const operacion = leer("../docs/operacion.md");
  const ux = leer("../docs/ux.md");

  it("la operación dice que el panel pregunta antes de ofrecer abrir, con los textos del panel", async () => {
    const { TEXTOS_SALA_CAMPANA } = await import("./campana/textos-sala");
    const desde = operacion.indexOf("**El panel lo mira antes de abrir.**");
    expect(desde).toBeGreaterThan(-1);
    const renglon = operacion.slice(desde, operacion.indexOf("Prender pide publicar el sitio", desde));
    for (const clave of ["cpoFvPreguntando", "cpoPersonasNoT", "cpoPersonasNoL", "cpoReintentar"]) {
      expect(renglon, clave).toContain(String(TEXTOS_SALA_CAMPANA.es[clave]));
    }
    expect(renglon).toContain("no crea ninguna sala");
    expect(renglon).toContain("ofrece abrir como siempre");
  });

  it("la operación dice que la consulta sin respuesta se repite con tope y que Ganaste a la vista conserva su código", async () => {
    const { TEXTOS_CAMPANA } = await import("./campana/textos");
    const desde = operacion.indexOf("Quien ya se anotó y abre su página después del cierre");
    expect(desde).toBeGreaterThan(-1);
    const renglon = operacion.slice(desde, desde + 900);
    // Dos consultas en total, como `INTENTOS_POR_LA_LLAVE` en `src/campana/celular.ts`, y después la pantalla pública con su botón.
    expect(renglon).toContain("la repite una sola vez, al ritmo de las consultas de siempre (unos 30 segundos después");
    expect(renglon).toContain("son dos consultas en total antes de mostrar una pantalla final");
    expect(renglon).toContain("con el botón Probar de nuevo, que vuelve a preguntar por la llave del celular");
    expect(renglon).not.toContain("hasta cuatro veces");
    expect(renglon).not.toContain("un minuto y medio");
    expect(renglon).toContain(String(TEXTOS_CAMPANA.es.cpProbarDeNuevo));
    const rastro = operacion.indexOf("**Cuándo se pierde el rastro.**");
    expect(rastro).toBeGreaterThan(-1);
    expect(operacion.slice(rastro, rastro + 1200)).toContain("El celular que tenía Ganaste a la vista cuando la sala se borró conserva el código que ya mostraba");
  });

  it("la UX dice los estados nuevos del panel y del celular, y que dejar una campaña ya sorteada pregunta antes", async () => {
    const { TEXTOS_SALA_CAMPANA } = await import("./campana/textos-sala");
    const desde = ux.indexOf("Con premio en mano, la única plata de la que habla el panel");
    expect(desde).toBeGreaterThan(-1);
    const parrafo = ux.slice(desde, desde + 6000);
    expect(parrafo).toContain(String(TEXTOS_SALA_CAMPANA.es.cpoPersonasNoT));
    expect(parrafo).toContain(String(TEXTOS_SALA_CAMPANA.es.cpoCodigosAlDejar));
    expect(parrafo).toContain("no ofrece avisar por WhatsApp ni por correo");
    expect(parrafo).toContain("Probar de nuevo");
  });
});
