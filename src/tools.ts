/**
 * Los cuatro tools de la superficie MCP: uno por motor.
 *
 * Eran siete hasta el 2026-08-30. Los tres retirados devolvían dato de terceros
 * y el motivo está escrito en `registerTools`, donde vivían.
 *
 * Tres decisiones de diseño que atraviesan todo el archivo:
 *
 * 1. **No son 1:1 con los endpoints.** Se modelan para el agente, y eso incluye
 *    absorber las trampas de formato de la API, que son la causa más probable de
 *    que un agente falle: `get_signal` toma un par de trading (`BTCUSDT`) y
 *    `batch_signals` toma identificadores de moneda (`bitcoin`). Dos motores,
 *    dos formatos. Los input schemas lo dicen en el texto de cada campo.
 *
 * 2. **La descripción nombra el motor que hace falta, no «PRO»** (§5.1). Desde
 *    el entitlement por motor, una key paga abre UNO de los tres tools de quant.
 *    Decir «requiere PRO» haría que el agente intente los tres teniendo uno solo,
 *    que es exactamente el fallo que esto quiere evitar.
 *
 * 3. **La respuesta se reenvía verbatim** (§11.2). Se manda `response.raw`, el
 *    texto tal como cruzó el cable, nunca un objeto re-serializado: reformatear
 *    un float del `math_diagnostics` alcanza para que el `protocol_hash` deje de
 *    verificar, y ahí el producto incumple su única promesa.
 *
 *    Por eso tampoco hay `outputSchema` ni `structuredContent`, aunque el SDK
 *    los soporte y parezcan lo moderno. `structuredContent` viaja como objeto y
 *    el cliente lo re-serializa: un agente que calculara el sello desde ahí
 *    obtendría un hash que no verifica, y en silencio, sin un error que lo
 *    avise. No es un olvido, y un test lo fija para que nadie lo «arregle».
 */
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { CryptoCapiClient, ApiRequestError, type ApiResponse } from './http.js';
import { explainHttpError, explainRequestError } from './errors.js';

/**
 * Presupuestos de tiempo por tool (§11.4).
 *
 * No todos los endpoints cuestan lo mismo: los de cuantitativa el backend los
 * sirve en hilos con su propio límite, así que cortarlos con el presupuesto de
 * una lectura daría un timeout falso y el agente concluiría que la API está
 * caída cuando en realidad estaba trabajando.
 *
 * Un usuario que fija `CRYPTOCAPI_TIMEOUT_MS` gana sobre esto: está diciendo
 * algo sobre su propia red y no corresponde ignorarlo.
 */
const BUDGET_MS = {
  /** Lecturas de tablas ya calculadas. */
  lectura: 10_000,
  /** Un motor, un activo. */
  motor: 20_000,
  /** Varios activos, o un recorrido del mercado entero. */
  motorPesado: 45_000,
} as const;

/**
 * Las `annotations` de los cuatro tools, que son las mismas: todos leen de la
 * API y no cambian nada, ni acá ni allá.
 *
 * Sin estas señales un cliente MCP estricto no puede aprobar las llamadas solo
 * y le pregunta al usuario cada vez. No rompía nada, pero era fricción gratis
 * de sacar.
 *
 * Según la especificación, `destructiveHint` e `idempotentHint` solo significan
 * algo con `readOnlyHint` en false. Se declaran igual porque un cliente que las
 * lea sueltas caería en sus defaults, y el de `destructiveHint` es true.
 */
const SOLO_LECTURA = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const satisfies ToolAnnotations;

/**
 * Envuelve una llamada a la API en el contrato de salida del tool.
 *
 * Éxito: el cuerpo verbatim y nada más. Error: el texto traducido, nunca el
 * cuerpo crudo, porque un 403 sin explicar es lo que dispara la alucinación.
 */
async function respond(call: () => Promise<ApiResponse>): Promise<CallToolResult> {
  try {
    const response = await call();
    if (response.status >= 400) {
      return { content: [{ type: 'text', text: explainHttpError(response) }], isError: true };
    }
    return { content: [{ type: 'text', text: response.raw }] };
  } catch (error: unknown) {
    if (error instanceof ApiRequestError) {
      return { content: [{ type: 'text', text: explainRequestError(error) }], isError: true };
    }
    throw error;
  }
}

export function registerTools(server: McpServer, client: CryptoCapiClient): void {
  // ---------------------------------------------------------------------------
  // Acá vivían `get_market_summary`, `get_prices` y `get_macro`, retirados el
  // 2026-08-30. Devolvían dato de terceros: capitalización y miedo y codicia,
  // precios de CoinGecko, y series macro de FRED. CryptoCapi no es un agregador:
  // sus motores firman inteligencia derivada y el dato ajeno es insumo interno.
  // Con siete herramientas, un agente que preguntaba «¿cómo está el mercado?»
  // agarraba `get_market_summary` y se iba con dato de terceros sin tocar un
  // motor. Con cuatro, todas llevan a lo que el producto vende.
  //
  // El argumento para tenerlos era que la primera sesión sin API key no fuera
  // una pared. Ese argumento sigue cubierto sin ellos: `get_insight` responde
  // con la key de demostración, que el paquete usa si no se configura otra, y
  // es una puerta mejor, porque lo que devuelve es un motor propio y no el
  // precio de CoinGecko.
  //
  // Los endpoints siguen existiendo en la API REST para el front y para quien
  // los integre; lo que se retira es que el agente los vea como herramientas.
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Radar: la vista pulse no exige pase con una key free; alpha trae el sello y
  // exige pase. Con la demo y sin `view`, el backend responde alpha. Con
  // `view=pulse` en la URL ni mira la key: responde el resumen público, sin
  // sello y para cualquier moneda. Quant Plus no tiene esa vista, y el mismo
  // pedido da 403. Medido el 2027-01-01 (PENDIENTES).
  // ---------------------------------------------------------------------------

  server.registerTool(
    'get_insight',
    {
      title: 'Análisis de un activo',
      description:
        'Análisis de un activo con un motor de CryptoCapi: Radar (por defecto) o Quant Plus. La vista "pulse" ' +
        'no exige pase con una key del plan free. La vista "alpha" trae el análisis profundo ' +
        'con el audit_trail y su protocol_hash, que es el sello del cálculo, y requiere el pase ' +
        'Radar Alpha (o Quant Plus si se pide engine="quant_plus", que no tiene vista "pulse": ' +
        'pedirla da 403). Con la key pública de demostración, que es la que se usa si no se ' +
        'configura otra, no pongas `view`: bitcoin y ethereum responden la alpha, con su sello, ' +
        'y otra moneda da 403. Con "pulse" vuelve solo el resumen público, sin sello. ' +
        'Al leer la respuesta: `z_score` mide el MOVIMIENTO del último día cerrado (UTC), no el ' +
        'del día en curso, contra los movimientos pasados, y la posición en Bandas de Bollinger ' +
        '(`band_position`) mide el NIVEL de precio contra su rango. Son ejes distintos: precio en ' +
        'el tercio superior con z_score negativo no es una contradicción, es un nivel alto después ' +
        'de un día que cerró con una caída fuerte. No las mezcles en una sola frase. ' +
        '`market_regime` lee ese mismo día: BULLISH_TREND y BEARISH_TREND dicen que subió o bajó ' +
        'más de 2 % o cerró fuera de sus bandas, no que haya una tendencia de varios días. ' +
        '`volatility_momentum` dice si las bandas se abren (EXPANDING) o se cierran (COMPRESSING): ' +
        'contrastá el texto del análisis contra ese campo y contra `band_position`. ' +
        '`last_close_date` es el día UTC que miden todos los números: dos lecturas del mismo día ' +
        'dan los mismos valores, y eso no es un dato viejo. Las lecturas anteriores pueden no ' +
        'traer estos campos. ' +
        'En Radar, `analysis.detailed_report` lo escribe Python: primero la matemática del último ' +
        'día cerrado y después, por cada nota de prensa de las últimas 48 horas, «<medio> informa ' +
        'que…» (una línea de un modelo de lenguaje que pasó la verificación contra la nota: cada ' +
        'cifra, con su unidad, y cada nombre propio están en ella, un movimiento va en el mismo ' +
        'sentido que en la nota, y la línea no da el precio del activo ni una causa propia; la ' +
        'verificación es léxica, lee palabras y cifras, no el sentido) o «<medio> titula: «…»» ' +
        '(la línea no pasó y sale ' +
        'el titular tal cual). Cada nota trae su enlace en `sources_verified`. El sentimiento lo da ' +
        'el z_score, no el modelo. No le atribuyas a un medio más de lo que dice su línea. ' +
        'Las stablecoins se leen por la distancia de su último cierre al dólar, no por el z_score. ' +
        'Si la moneda todavía no tiene análisis, la respuesta es ' +
        '`{"status":"success","data":null}`: no es un error ni un fallo de la ' +
        'consulta, es que ningún motor calculó nada para ese activo. Decilo así, ' +
        '«no hay análisis disponible», y no completes el hueco por tu cuenta.',
      inputSchema: {
        coin_id: z
          .string()
          .min(1)
          .describe('Identificador de la moneda, en minúsculas: "bitcoin", "ethereum", "solana".'),
        view: z
          .enum(['pulse', 'alpha'])
          .optional()
          .describe(
            '"pulse" es el resumen público, sin sello; "alpha" trae el sello y requiere pase. ' +
              'Por defecto "pulse", salvo con la key de demostración, que sin `view` responde ' +
              'alpha. Con engine="quant_plus" no pidas "pulse": da 403.'
          ),
        engine: z
          .enum(['radar', 'quant_plus'])
          .optional()
          .describe('Motor que firma el análisis. Por defecto "radar".'),
      },
      annotations: SOLO_LECTURA,
    },
    async ({ coin_id, view, engine }) =>
      respond(() => client.get(`/market/insights/${encodeURIComponent(coin_id)}`, { view, engine }, BUDGET_MS.motor))
  );

  // ---------------------------------------------------------------------------
  // Cuantitativa: cada ruta exige SU motor. Tener uno no habilita los otros.
  // ---------------------------------------------------------------------------

  server.registerTool(
    'get_signal',
    {
      title: 'Señal de Quant Pro',
      description:
        'Señal cuantitativa para un par de trading, calculada sobre sus últimas velas cerradas ' +
        'en Binance. Requiere el pase Quant Pro, que ningún otro motor incluye. La excepción es ' +
        'la key pública de demostración, que abre BTCUSDT y ETHUSDT. Ojo con el formato, que no ' +
        'es el mismo que en las otras herramientas: acá va el par ("BTCUSDT"), no el ' +
        'identificador de moneda ("bitcoin"). Un par que Binance ya no opera, o de dos ' +
        'stablecoins, no tiene señal: vuelve un error que dice por qué, con su `code`, y esa es ' +
        'la respuesta correcta. Decilo así y no completes el hueco por tu cuenta.',
      inputSchema: {
        symbol: z
          .string()
          .min(2)
          .max(20)
          .describe('Par de trading, por ejemplo "BTCUSDT" o "ETHUSDT". No "bitcoin".'),
      },
      annotations: SOLO_LECTURA,
    },
    async ({ symbol }) =>
      respond(() => client.get(`/quant/${encodeURIComponent(symbol.toUpperCase())}/signal`, undefined, BUDGET_MS.motor))
  );

  server.registerTool(
    'batch_signals',
    {
      title: 'Señales de Quant Plus en lote',
      description:
        'Señales de Quant Plus para varios activos en una sola llamada. Requiere el pase ' +
        'Quant Plus, con una excepción: con la key pública de demostración funciona para ' +
        'bitcoin y ethereum, igual que get_insight. Ojo con el formato: acá van ' +
        'identificadores de moneda ("bitcoin"), ' +
        'no pares de trading, al revés que en get_signal. Solo un universo curado tiene ' +
        'señal, bastante más chico que el conjunto de activos que CryptoCapi sigue: un ' +
        'activo fuera de él vuelve con `available: false`, y eso es la respuesta ' +
        'correcta, no un error.',
      inputSchema: {
        symbols: z
          .array(z.string().min(1).max(20))
          .min(1)
          .max(50)
          .describe(
            'Identificadores de moneda, de 1 a 50: ["bitcoin", "ethereum"]. El tope de 50 ' +
              'es del pedido, no de las señales disponibles.'
          ),
      },
      annotations: SOLO_LECTURA,
    },
    async ({ symbols }) => respond(() => client.post('/quant/batch', { symbols }, BUDGET_MS.motorPesado))
  );

  server.registerTool(
    'scan_market',
    {
      title: 'Ranking de Market Scan',
      description:
        'Ordena el universo curado de Quant Plus por cuánto se movió cada activo el último día ' +
        'cerrado, medido contra su propio umbral de anomalía (`threshold_proximity`: 1.0 o más ' +
        'es un día anómalo). No es un camino hacia una señal: el z del día siguiente se mide de ' +
        'nuevo, y en la mayoría de los días el primero queda lejos de su umbral. ' +
        'Cada fila trae `last_close_date` (el día UTC que miden sus números) y el ' +
        '`protocol_hash` y la `engine_version` de la lectura de Quant Plus que ordena. ' +
        '`closed_day` tiene el cambio de ese día y `live`, el precio de ahora: son momentos ' +
        'distintos, así que una fila puede salir `bullish` con el precio en baja. Las ' +
        'stablecoins entran solo con la paridad rota (PEG_BROKEN), medidas por su distancia ' +
        'al dólar. ' +
        'Requiere el pase Market Scan, que se vende aparte de Quant Plus aunque el ranking ' +
        'se arme sobre sus señales. El ranking cubre el universo curado de Quant Plus, ' +
        'bastante más chico que el conjunto de activos que CryptoCapi sigue, así que ' +
        'pedir 50 puede devolver bastante menos. Eso no es un fallo.',
      inputSchema: {
        strategy: z
          .enum(['balanced', 'aggressive', 'conservative'])
          .optional()
          .describe(
            'Por defecto "balanced". Hoy las tres devuelven el mismo orden: cada activo tiene la ' +
              'muestra completa, así que el eje de la evidencia vale 1 para todos. Ninguna filtra.'
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe(
            'Cuántos activos devolver, de 1 a 50. Por defecto 10. Es un techo del pedido: ' +
              'si el universo rankeado es menor, vuelven menos. `universe_count` dice cuántos ' +
              'activos pasaron los filtros.'
          ),
      },
      annotations: SOLO_LECTURA,
    },
    async ({ strategy, limit }) =>
      respond(() => client.get('/quant/market-scan', { strategy, limit }, BUDGET_MS.motorPesado))
  );
}
