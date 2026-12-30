# Antes de conectar

En Node o con un empaquetador, importá solo `tinkazo/offline`. En una página estática usá el archivo `dist/offline.js` como módulo. No necesita red, cuenta, billetera, DOM ni motor gráfico.

```js
import { reviewDraw, listGames, recommendGames } from "tinkazo/offline"

const options = { what: "Taller", people: ["Lía", "Sol", "Milo"], winners: 1, alternates: 1 }
const review = reviewDraw(options)
const catalog = listGames()
if (review.ok) {
  const games = recommendGames({ entries: review.entries, winners: 1, alternates: 1 })
}
```

`reviewDraw` revisa la lista, el texto y los puestos con las reglas de `seal` en la red de prueba. Pasá el mismo `language` que al conectar (por defecto `"en"`). Devuelve personas (`people`), participaciones (`entries`), puestos con suplentes (`places`) y si son turnos (`order`). Con `ok: true` está todo. Con `ok: false`, `errors` dice por qué y lo que aún no puede calcular vale `null`. En `errors` y `warnings`, cada `code` trae las filas en `positions` desde 1, sin nombres. Un repetido que aceptás con `once` o `add` da un aviso. Al confirmar, `seal` vuelve a revisar los datos y todavía hacen falta autorización y una red disponible. La revisión no reserva nada.

`listGames` incluye juegos ocultos del catálogo (`hidden`). `recommendGames` ordena solo los visibles como el selector. Cuenta participaciones y suma ganadores y suplentes. Para turnos usá `{ entries: 8, order: true }` sin ganadores. Si las cantidades son inválidas lanza un error con código. No conoce la distribución por persona. El estado (`status`) distingue incompatibles (`incompatible`), poco recomendables (`discouraged`), neutrales (`neutral`) y recomendados (`recommended`), e `ideal` dice si con esa cantidad el juego luce más. El juego no decide el resultado.

Si un juego es `incompatible` o `discouraged`, `reason` dice por qué y `limit` trae su número. Si no, los dos valen `null`.

| `reason` | Qué pasa | `limit` |
| --- | --- | --- |
| `too-few-entries` | El juego necesita más participaciones | Lo mínimo que recibe |
| `too-many-entries` | No entran todas en el juego | Lo máximo que recibe |
| `too-many-winners` | No puede mostrar tantos ganadores y suplentes | Lo máximo que recibe |
| `too-many-turns` | No puede mostrar tantos turnos | Lo máximo que recibe |
| `not-for-turns` | El juego habla de premios, y en los turnos no hay | `null` |
