// Lo que queda por encima del piso y se sabe que no rompe nada (#1006), con su motivo. Es de librerías: lo nuestro se
// arregla. No sumar una huella para que pase una regresión: primero mirar si ese camino corre.
export const known = [
  {
    // `feaxios`, el cliente HTTP de adentro del SDK de Stellar, con y sin AbortSignal.any. Llama al método solo si el
    // pedido trae `timeout`, y eso pasa al mandar por Horizon o con la federación. Tinkazo no usa ninguna de las dos.
    feature: "AbortSignal.timeout",
    fingerprints: ["28931b8bc86041b3", "9fe15669a4581992"],
    // Lo que dice y lo que mira esa función de `feaxios`, y ninguna nuestra: un plazo nuevo escrito igual en otro lado frena.
    marks: ["Request failed with status code", "validateStatus"],
  },
];
