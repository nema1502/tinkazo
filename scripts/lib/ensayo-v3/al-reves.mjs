/**
 * El ensayo puesto a prueba: con algo mal, tiene que dar rojo y decir qué. Cada trampa es una sola cosa cambiada, y vale solo si el rojo
 * es por esa cosa. Un ensayo que da verde sin mirar es peor que no tenerlo.
 */
import { aLaHoraDeHoy } from "./correr.mjs";
import { EL_V3, bajar } from "./despliegue.mjs";
import { leerNoches } from "./noches.mjs";
import { primerRenglon } from "./util.mjs";

/** El mismo archivo con un bit de un byte cambiado. */
export const conUnByteCambiado = (b) => {
  const otro = Buffer.from(b);
  otro[Math.floor(otro.length / 2)] ^= 1;
  return otro;
};
/** Los elegidos con otra persona en el primer lugar. */
const otraGanadora = (elegidos) => [elegidos[0] === 0 ? 1 : 0, ...elegidos.slice(1)].map((x, i, todos) => (i > 0 && x === todos[0] ? elegidos[0] : x));

/** Las que se corren en una noche: qué noche, qué se cambia y qué tiene que decir el rojo. */
export const TRAMPAS = {
  "un ganador cambiado en los avisos de la red": {
    noche: "charla",
    trampa: ({ avisos }) => {
      const a = avisos.find((x) => x.name === "drawn");
      a.selected = otraGanadora(a.selected);
    },
    dice: /la red eligió .* y la referencia/,
  },
  "un ganador cambiado en el estado de la red": {
    noche: "sigue-el-celular",
    trampa: ({ tandas }) => {
      tandas[0].selected = otraGanadora(tandas[0].selected);
    },
    dice: /el estado dice .* y la referencia/,
  },
  "un aviso que falta": {
    noche: "sin-suplentes",
    trampa: ({ avisos }) => {
      avisos.splice(avisos.findIndex((x) => x.name === "closed"), 1);
    },
    dice: /avisos y la referencia publica|abierto|cerrado/,
  },
  "un paso que tenía que fallar y no falla": {
    noche: "sigue-el-celular",
    // Sella quien quedó anotado, y no la cuenta ajena.
    torcer: (n, paso, i) => (paso.espera.error === "NotOperator" ? { ...paso, crudo: { ...paso.crudo, by: n.pasos[i + 1].crudo.by } } : paso),
    dice: /tenía que fallar con NotOperator y la simulación pasa/,
  },
  "un paso que falla con otro error": {
    noche: "sin-suplentes",
    // En lugar de una ausencia que no vale, una hora límite vencida.
    torcer: (_, paso) => (paso.espera.error === "BadDeclaration" ? { ...paso, crudo: { ...paso.crudo, valid_until: paso.crudo.time - 5 } } : paso),
    dice: /tenía que fallar con BadDeclaration y la simulación da RequestExpired/,
  },
};

export async function alReves({ red, cadena, drand, puesto, decir }) {
  const dio = [];
  const anota = (nombre, texto, dice) => {
    const bien = texto !== null && dice.test(texto);
    dio.push({ nombre, bien, texto: texto ?? "dio verde" });
    decir(`  ${nombre}: ${bien ? "en rojo, como tenía que ser" : `MAL, ${texto ?? "dio verde"}`}`);
  };
  const loQueDice = async (hacer) => {
    try {
      return await hacer();
    } catch (e) {
      return primerRenglon(e);
    }
  };

  anota("el archivo del release con un byte cambiado", await loQueDice(async () => (await bajar(EL_V3, { alBajar: conUnByteCambiado }), null)), /no es el escrito en el repositorio/);
  anota("el guion del despliegue con ese archivo", await puesto.conOtroArchivo(conUnByteCambiado), /La huella del \.wasm no es la esperada/);

  await Promise.all(
    Object.entries(TRAMPAS).map(async ([nombre, { noche, trampa, torcer, dice }]) => {
      const caja = await cadena.delGrifo();
      const [r] = await aLaHoraDeHoy({ cadena, drand, caja, noches: leerNoches({ solo: [noche] }), anotar: () => {}, decir: () => {}, trampa, torcer });
      anota(nombre, r.problemas.length ? r.problemas.join(". ") : null, dice);
    }),
  );

  // Sin tocar nada, esa misma noche da verde: el rojo de arriba era por la trampa. Y con la red apagada, no.
  const caja = await cadena.delGrifo();
  const charla = () => aLaHoraDeHoy({ cadena, drand, caja, noches: leerNoches({ solo: ["charla"] }), anotar: () => {}, decir: () => {} });
  const [limpia] = await charla();
  dio.push({ nombre: "la misma noche sin ninguna trampa", bien: !limpia.problemas.length, texto: limpia.problemas.join(". ") || "da verde" });
  await red.apagar();
  anota("la red apagada", await loQueDice(async () => (await charla())[0].problemas.join(". ") || null), /la red no contesta/);
  return dio;
}
