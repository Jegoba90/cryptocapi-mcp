# Pendientes

Lo que se encontró y **no** se arregló, con el porqué y lo suficiente para
retomarlo sin volver a investigarlo. Nada de acá bloquea una release; si alguno
lo hiciera, no estaría en este archivo.

Revisión del 2026-09-22, ampliada y barrida el 2026-09-23 y el 2026-09-28. Lo que
se arregló está en el historial: el mensaje de timeout y tres fallos de traducción
de errores salieron en la 0.2.4, la tanda de higiene vino después, y la
usabilidad para agentes cierra con la 0.2.5.

**Lo que queda abierto vive casi todo fuera de este repo.** Está al final.

---

## Preparado el 2027-01-01, para la próxima versión

| Qué era | Cómo queda |
| :--- | :--- |
| El README, `server.json`, la descripción de `get_signal`, dos mensajes de error y el aviso de arranque decían que la demo no abre Quant Pro | La abre para `BTCUSDT` y `ETHUSDT` desde el 2026-11-06. Medido de nuevo con la 1.0.5 publicada, herramienta por herramienta |
| A todo 404 se le agregaba «revisá el identificador» | Cada `code` de Quant Pro tiene su consejo. Con `NO_CURRENT_CANDLES` y `PEGGED_PAIR` el par está bien escrito, y el agente tiene que decir que no hay señal en vez de probar otros nombres |
| El `503 MARKET_DATA_UNAVAILABLE` salía como «error interno» y «reintentar ya, no» | Sale con el mensaje de la API, que pide reintentar en unos segundos. Los demás 5xx siguen sin mostrar el suyo, que puede ser interno del servidor |
| `get_insight` decía que con la demo la respuesta es siempre la alpha, aunque se pida `pulse` | Es falso si se pide `view="pulse"`: vuelve el resumen público, sin sello y para cualquier moneda. Ver «`view=pulse` no mira la key», más abajo |
| `scan_market` no nombraba `closed_day` ni `live` | Los nombra, y dice que son momentos distintos |
| El chequeo de contrato daba `get_signal` por cerrado | Verifica la respuesta con la demo: el `output_seal` contra el schema copiado, y el 403 fuera de los dos pares |
| `get_signal` y `batch_signals` figuraban como «mismo motor» | Son dos: Quant Pro y Quant Plus |

Es un parche por el criterio del README: textos y mensajes de error, mismas herramientas y mismos parámetros.

## Cerrado el 2026-10-27, con la 1.0.1

| Qué era | Cómo cerró |
| :--- | :--- |
| El README, la `homepage` de npm, el `websiteUrl` del Registry y el enlace del mensaje de error apuntaban a `https://cryptocapi.com`, que redirige a `www` | Apuntan directo a `https://www.cryptocapi.com`, la dirección canónica. Es parte del paso 4 del plan de SEO del sitio: un enlace directo le suma a Google sin pasar por la redirección |
| El README no enlazaba a ninguna guía | Enlaza a «Bot de trading con Claude, sin precios inventados», la guía del sitio que responde a las búsquedas de Claude + trading + MCP |

Es un parche por el criterio del README: textos y enlaces, mismas herramientas y mismos parámetros.

## Cerrado el 2026-10-17, con la 1.0.0

| Qué era | Cómo cerró |
| :--- | :--- |
| El README, la descripción de npm y `server.json` decían «cuatro motores» | Market Scan es una capa de ranking sobre las señales de Quant Plus, no un cuarto motor (decidido el 2026-10-03). Ahora dicen «tres motores y Market Scan». Lo encontró el usuario en mcpmarket.com, un directorio que copió el README |
| El paquete seguía en `0.x` sin que nadie lo hubiera decidido | Las cuatro herramientas no cambian desde la 0.2.0 (2026-08-30) y lo que viene se puede sumar sin romperlas. Pasa a `1.0.0` por decisión del usuario, y el README dice qué promete cada tipo de versión |

## Cerrado el 2026-10-06, con la 0.2.6

| Qué era | Cómo cerró |
| :--- | :--- |
| `get_insight` decía que el `z_score` mide «el MOVIMIENTO de hoy» | Desde la v2.3.0 de los motores es el del último día cerrado (UTC), y desde la v2.4.0 el régimen lee ese mismo día. La descripción ahora lo dice, con el ejemplo corregido («un nivel alto después de un día que cerró con una caída fuerte»), y suma que las stablecoins se leen por la distancia de su último cierre al dólar y no por el `z_score` |
| `get_insight` decía que la vista `pulse` es libre, y con la demo no lo es | La restricción de la demo es por moneda, no por vista, y el backend le responde siempre alpha. Corregidos la descripción de `get_insight`, el `.describe` de `view`, las dos celdas del README y dos comentarios de `src/tools.ts`, que decían que `pulse` responde sin credencial (sin key la ruta da 401) |
| Las advisories de `hono` y `qs`, y el release de la 0.2.6 frenado por el audit | El tag `v0.2.6` frenó en `npm run check`, antes de publicar: el árbol del SDK sumó `proxy-addr` 2.0.7 (critical) y `fast-uri` 3.1.6 (high), publicadas después de la 0.2.5. `npm audit fix` sin `--force` sube cinco paquetes de producción dentro de su rango, sin agregar ni quitar ninguno: `fast-uri` 3.1.8, `proxy-addr` 2.0.8, `hono` 4.13.13, `ip-address` 10.7.3 y `qs` 6.16.0. El audit queda en 0, así que también cierran las dos moderate de `hono` y `qs` que se esperaba que arreglara el SDK. Regenerado y verificado en `node:24` (`npm ci` y `npm run check` completo). El lockfile no viaja en el tarball: quien instala el paquete ya resolvía estas versiones por rango |

## Cerrado el 2026-09-28

| Qué era | Cómo cerró |
| :--- | :--- |
| Ningún tool declara `annotations` | Los cuatro declaran solo lectura (`SOLO_LECTURA` en `src/tools.ts`), con un test que compara el objeto entero. Suma ~410 bytes a `tools/list`, unos 100 tokens por sesión |
| No estaba dicho por qué no hay `structuredContent` | Dicho en la cabecera de `src/tools.ts`, y un test falla si alguien agrega `outputSchema` |
| SDK un patch atrás | `1.30.0` → `1.31.0`. El rango `^1.30.0` ya se la instalaba a los usuarios: ahora los tests corren contra lo mismo |
| El MCP Registry anunciaba la 0.2.3 | La 0.2.4 se publicó a mano, y desde `440f617` el tag publica en el Registry desde `release.yml` |
| La descripción del Registry decía «PRO» | Cambiada en `server.json`; llega al Registry con la 0.2.5 |
| El `llms.txt` del sitio decía que `/v1/quant/*` pide key PRO, y `batch` no | Corregido en el repo del sitio (`38f83131`), junto con el recuadro de `/docs/agentes` que decía lo mismo en castellano. Desplegado y verificado en producción: el `llms.txt` publicado es el del repo y el espejo `.md` de la guía nombra `batch_signals`. La guía de timeout de 15 s quedó como estaba: es más floja que la del paquete, no la contradice |

## Cerrado el 2026-09-23

Se deja la constancia en vez de borrar las entradas: quien lea el historial de
estas ramas va a ver los ítems y merece saber cómo terminaron.

| Qué era | Cómo cerró |
| :--- | :--- |
| Falta el archivo `LICENSE` | Ya no falta: lo agregó `1fcd7b9` en `main` mientras la revisión corría sobre un clon desactualizado |
| `get_insight` no normaliza `coin_id` | **No era un bug.** Medido contra producción: la API es case-insensitive, `bitcoin`, `Bitcoin` y `BITCOIN` dan 200. Sin acción |
| El `setTimeout` desborda 32 bits | Clamp en `config.ts` a `2_147_483_647`, con test |
| `stdio.test.ts` simula una ruta retirada | Ahora apunta a `/v1/market/insights/bitcoin`, la que el handshake realmente pide |
| `server.json` sin reja de versión | `release.yml` valida el tag contra sus **dos** declaraciones de versión |
| `contract/audit-trail.ts` es código muerto | Dejó de serlo: es el schema con el que el chequeo de contrato valida los sellos reales |
| No existe el chequeo automático del contrato | `npm run contrato` + workflow diario. Era la deuda abierta desde F3 |
| Actions sobre Node 20 deprecado | `checkout@v5` y `setup-node@v5` |
| `ubuntu-latest` migra a Ubuntu 26 | Imagen fija en `ubuntu-24.04` |
| `zod` desactualizada | 4.4.3 → 4.6.5 |

---

## La 0.2.5 salió el 2026-09-28

La revisión de ese día se resolvió publicando, no corriendo la fecha: las
`annotations` viajan en el tarball, que era la condición que había quedado
escrita. La versión lleva las `annotations` de los cuatro tools, el clamp del
`setTimeout` que esperaba desde el 2026-09-23, el piso del SDK en `^1.31.0`, el
README con el logo y la descripción nueva del Registry. Salió a npm con
procedencia, atada al commit `8154167`, y al Registry por primera vez desde
`release.yml`.

**El job del Registry falló en el primer intento.** npm aceptó el publish
avisando que el paquete «may take a few minutes to become available», y tardó
unos cuatro minutos y medio en servirlo: los tres reintentos de 20 s se agotaron
mucho antes. Se relanzó solo ese job, como estaba previsto, y publicó. El arreglo
de fondo es que el job espere a que npm sirva la versión antes de publicar.

### Decidido: en el modo oscuro de npm el logo se ve gris, y se deja así

Visto con la 0.2.5 ya publicada. En GitHub el logo cambia bien de variante; en
npm sale siempre la gris `#333333`, y con el modo oscuro de la página apenas se
ve sobre el fondo `#1a1a1a`.

**No tiene arreglo con el `<picture>`, y vale saberlo antes de intentarlo.** El
renderer de npm lo desarma: deja el `<source>` solo, dentro de un `<picture>`
vacío, y saca el `<img>` afuera, envuelto en un link a GitHub. La variante
oscura no se usa nunca, con ningún tema. Pasar el `srcset` a URL absoluta no
cambia nada, porque el `<source>` ya no tiene `<img>` al que aplicarse. Además,
el modo oscuro de npm es un botón de la página y no sigue el tema del sistema,
que es lo único que puede mirar un `<picture>`.

Lo único que funciona en npm es una imagen que se vea sobre cualquier fondo, como
el logo blanco sobre una tarjeta oscura propia. Se probó y se descartó el
2026-09-28: el autor prefiere la portada actual en GitHub, que es donde se ve el
repo, a cambiar su aspecto por el modo oscuro de npm.

### Qué dispara una versión

Cualquiera de estas tres, sin esperar a una revisión:

1. **El chequeo diario de contrato se pone rojo.** Si el backend mueve el
   contrato, el arreglo cae en `src/` y ahí sí hay que publicar. El workflow abre
   un issue solo, así que no hace falta vigilarlo.
2. **Alguien reporta un bug real** en cualquiera de los motores o en Market Scan.
3. **Cualquier otro cambio de comportamiento** que amerite llegar al usuario.

Lo que no viaja en el tarball —workflows, tests, esta documentación— no dispara
nada. Que `main` vaya adelante de npm por eso no es un olvido.

---

## Sigue abierto, dentro del repo

### Lo que el chequeo de contrato no alcanza

`npm run contrato` corre con la demo key, así que `scan_market` solo se verifica
en su forma 403. Tampoco se ven los códigos de un par sin señal
(`PAIR_NOT_FOUND`, `NO_CURRENT_CANDLES`, `PEGGED_PAIR`): la demo frena antes, en
su lista de dos pares. Los tres sellos sí se ven, desde que la demo abre Quant
Pro.

Cubrir lo que falta requiere pasarle una key paga en `CRYPTOCAPI_API_KEY`. Se
puede, con un secret del repo y una rama del workflow, pero mete una credencial
de pago en CI para verificar un camino que hoy nadie reportó roto. **La decisión
queda escrita, no tomada.**

---

## Fuera de este repo: cryptocapi.com

Lo más valioso que quedó abierto, y no se arregla acá.

### Dos promesas de la API que el backend no cumple

Encontradas el 2026-09-28 y anotadas donde se arreglan, en
`docs/CORRECCIONES_ABIERTAS.md` del repo del sitio. Acá, lo que tocan del MCP:

- **§3.24: el 403 de alpha para el plan free sale sin `code`.** Es muy
  probablemente lo que recibe una key de trial vencida. El paquete no inventa
  un código cuando falta, así que el agente recibe la frase sin la línea
  `code:` de la que se le pide ramificar. Se arregla en el backend; acá no hay
  nada que tocar.
- **§3.25: un límite global de 1.000 pedidos cada 15 minutos por IP.** Corta a
  4.000 por hora a un integrador PRO al que se le prometen 10.000. El MCP ya
  traduce bien el 429; lo que falta es que el límite exista en la documentación
  o deje de aplicarse a las keys autenticadas.

### `view=pulse` no mira la key

Medido el 2027-01-01. Con `view=pulse` en la URL, la API responde antes de leer
la key: trata el pedido como público. Dos efectos en este paquete:

- Con la demo, `get_insight(view="pulse")` da el resumen sin sello para
  cualquier moneda, también fuera de bitcoin y ethereum.
- Con `engine="quant_plus"`, que no tiene vista pulse, da
  `403 Deep Alpha view requires a PRO plan.`, sin `code`. Por cómo está escrito
  el middleware le pasa también a una key que pagó Quant Plus, y el mensaje que
  le llega al agente («no es un problema de los argumentos») es justo lo
  contrario de lo que pasa.

La descripción del tool ya avisa de las dos cosas. Que la API no valide la key en
esa vista está anotado en el GO/NO-GO del repo principal (§14) como decisión de
producto sin tomar. Si se resuelve ahí, hay que volver a esta descripción.

### La portada nombra el MCP, pero no trae el JSON para instalarlo

Decisión de producto, no defecto. Queda anotada porque el argumento es concreto.

Esta nota decía antes que el front no ofrecía el MCP, sin haberlo podido
verificar: la SPA devuelve el mismo HTML en todas las rutas. **Era falso en
parte.** Leído en `frontend/src/features/home/home.html` del repo del sitio el
2026-09-28, la portada hoy:

- dice en el hero «REST y MCP nativo, gratis para empezar»;
- explica el MCP nativo en la sección «Conectalo vos, o que lo haga tu agente»,
  con un chip «MCP nativo» que lleva a `/docs/agentes#mcp`;
- trae un bloque para pegarle a un agente de código, que le pide leer el
  `llms.txt` y usar la demo key.

**Lo que falta es el JSON.** Para instalar el MCP hay que ir hasta la guía, así
que la decisión que queda es chica: si vale ahorrar ese clic con el bloque de
configuración en la portada.

A favor: el MCP es **el único camino al producto que funciona sin registro**.
Seis líneas de JSON y el visitante tiene un análisis firmado de Bitcoin dentro de
su agente; verificado de punta a punta el 2026-09-23 contra la 0.2.4, con hash
idéntico al de la API. La documentación la lee quien ya decidió integrar, y la
portada quien todavía está decidiendo. El sello cuesta explicarlo en prosa y se
entiende al verlo funcionar.

En contra: si el cliente ideal es el integrador que compra REST, el MCP es un
canal lateral, y las portadas se mueren por exceso de llamadas a la acción. La
portada ya tiene dos rampas para agentes, el chip y el bloque del prompt; una
tercera compite con ellas.

Propuesta mínima, si se decide hacerlo: no una sección nueva sino el JSON
**dentro** de la sección de integración que ya existe, junto al chip, con una
línea del estilo «Pegá esto en tu agente y pedile el análisis de Bitcoin. Sin
cuenta.»

Y un motivo más para cuidar el `llms.txt`: el bloque del prompt de la portada
manda a leerlo, así que lo que diga mal la portada lo multiplica.
