/**
 * Traduce las fallas de la API a lenguaje de agente.
 *
 * Un 403 crudo hace que el agente invente una explicación, que es justo lo que
 * este producto existe para evitar. Cada caso tiene que decir qué pasó y qué
 * hacer al respecto (plan §4.4).
 *
 * Regla que manda acá: **la API key no aparece nunca** (§11.5). El lugar donde
 * siempre se escapa es el mensaje que hace eco de la request, así que ningún
 * mensaje de este archivo toca los headers.
 */
import { ApiRequestError, type ApiResponse } from './http.js';
import { ApiErrorBodySchema, KNOWN_ERROR_CODES, type ApiErrorBody } from './contract/errors.js';

const TRIAL_URL = 'https://www.cryptocapi.com';

/**
 * Lo que abre la key pública. En un solo lugar: estaba escrito dos veces, y las
 * dos siguieron diciendo «Radar y Quant Plus» cuando la demo ya abría Quant Pro
 * (desde el 2026-11-06).
 */
const SIN_REGISTRO =
  'Sin registro, la key pública demo_btc_eth_public sirve los tres motores ' +
  '(Radar, Quant Plus y Quant Pro) para bitcoin y ethereum.';

/** Los nombres comerciales, iguales a los que ve el cliente al comprar. */
const PRODUCT_LABELS: Record<string, string> = {
  pulse: 'Radar Pulse',
  alpha: 'Radar Alpha',
  quant: 'Quant Pro',
  quant_plus: 'Quant Plus',
  market_scan: 'Market Scan',
};

function label(product: string | undefined): string {
  if (!product) return 'otro motor';
  return PRODUCT_LABELS[product] ?? product;
}

/**
 * El texto humano del error, venga como `message` o como `error`.
 *
 * Dos nombres para lo mismo: el backend manda `message`, y los proxies que
 * reescriben el cuerpo suelen mandar `error`. Leer los dos evita perder la única
 * frase que el agente le puede mostrar a la persona.
 */
function messageOf(body: ApiErrorBody | undefined): string | undefined {
  return body?.message ?? body?.error;
}

/**
 * Cuánto esperar, a partir del header `Retry-After`.
 *
 * RFC 9110 admite DOS formas: segundos de espera, o una fecha HTTP. Hasta la
 * 0.2.3 acá se concatenaba el header crudo con la palabra «segundos», así que la
 * forma fecha producía «Esperá Wed, 21 Oct 2026 07:28:00 GMT segundos». El agente
 * se quedaba sin número contra el cual esperar, y sin número lo más probable es
 * que reintente: exactamente el bucle que este mensaje existe para cortar.
 *
 * La fecha es la forma que usan los gateways que suelen ir delante de una API,
 * así que no es un caso de laboratorio.
 */
function esperaLegible(retryAfter: string | undefined): string {
  const crudo = retryAfter?.trim();
  if (!crudo) return 'un momento';

  // Forma 1: segundos. Se validan como dígitos y no con `Number` a secas, que
  // acepta «0x10» y contesta 16, o «1e3» y contesta 1000: ninguno de los dos es
  // un Retry-After válido, y confundirlos manda al agente a esperar cualquier
  // cosa. El decimal se tolera porque redondear hacia arriba es más útil que
  // descartarlo, aunque el RFC pida enteros.
  if (/^\d+(\.\d+)?$/.test(crudo)) {
    const segundos = Math.ceil(Number(crudo));
    // Un 0 significa «ya podés reintentar», pero el texto que envuelve esto
    // desaconseja el bucle: «0 segundos» se contradice con esa frase. Y es el
    // mismo significado que una fecha ya pasada, así que da la misma salida:
    // dos caminos para lo mismo no pueden contestar distinto.
    return segundos > 0 ? `${segundos} segundos` : 'un momento';
  }

  // Forma 2: fecha HTTP. Se convierte a segundos para que el agente tenga el
  // mismo tipo de dato en los dos casos y no tenga que parsear una fecha.
  const instante = Date.parse(crudo);
  if (!Number.isNaN(instante)) {
    const faltan = Math.ceil((instante - Date.now()) / 1000);
    // Una fecha ya pasada no puede volverse una espera negativa.
    return faltan > 0 ? `${faltan} segundos` : 'un momento';
  }

  // Un header que no es ninguna de las dos formas: mejor vago que inventado.
  return 'un momento';
}

/**
 * Normaliza el cuerpo de error, porque hay **dos formas en la calle**.
 *
 * El commit `e21dc4c2` hizo que `code`, `required_product` y `your_product`
 * viajen planos, fuera de `message`. Antes iban *serializados adentro de
 * `message`*, y escribir el tool solo contra la forma nueva ya rompió una vez:
 * el caso de la moneda restringida caía al mensaje genérico y le hablaba al
 * agente de motores de cuantitativa cuando el problema era la moneda.
 *
 * **`api.cryptocapi.com` se desplegó el 2026-08-25 y ya manda la forma plana**,
 * verificado en vivo. Aun así la rama que desanida **se queda**, por dos razones
 * que no caducan: este paquete corre en la máquina de terceros y no controla
 * contra qué versión de la API lo apuntan, y `CRYPTOCAPI_API_BASE` existe justo
 * para apuntarlo a otra. Un entorno viejo o un despliegue revertido devuelven la
 * forma anidada, y entender las dos no cuesta nada.
 */
function normalizeErrorBody(data: unknown): ApiErrorBody | undefined {
  const parsed = ApiErrorBodySchema.safeParse(data);
  if (!parsed.success) return undefined;
  const body = parsed.data;

  // Forma nueva: el código ya viene plano.
  if (body.code) return body;

  // Forma vieja: `message` es el JSON del error. Un mensaje de texto normal no
  // parsea, así que intentarlo es inocuo.
  const crudo = messageOf(body);
  if (crudo !== undefined) {
    try {
      const nested: unknown = JSON.parse(crudo);
      if (nested !== null && typeof nested === 'object') {
        // Ya no se fuerza `status: 'error'` al reparsear. El schema dejó de
        // exigirlo, y forzarlo acá además pisaba el `status` que trajera el
        // anidado, que es dato del que no somos dueños.
        const reparsed = ApiErrorBodySchema.safeParse(nested);
        if (reparsed.success && reparsed.data.code) return reparsed.data;
      }
    } catch {
      // No era JSON: el mensaje ya está bien como está.
    }
  }
  return body;
}

/**
 * Convierte una respuesta de error en un texto que el agente pueda usar para
 * decidir, no para adivinar.
 *
 * El texto termina con el `code` de la API cuando lo hay. `llms.txt` le indica
 * al agente «branch on `code`, not on the prose», y hasta la 0.2.0 por este
 * camino no había ningún `code`: el cliente lo leía para elegir la explicación y
 * después lo tiraba, así que la instrucción del manifiesto no se podía cumplir
 * desde MCP. La prosa se puede reescribir; el código no cambia, y es lo único
 * que un agente puede comparar sin adivinar.
 */
export function explainHttpError(response: ApiResponse): string {
  const body = normalizeErrorBody(response.data);
  const text = describeHttpError(response, body);
  return body?.code ? `${text}\n\ncode: ${body.code}` : text;
}

/**
 * Qué hacer con un 404, según su `code`.
 *
 * Hasta la 1.0.5 todos terminaban en «revisá el identificador». Con
 * `NO_CURRENT_CANDLES` y `PEGGED_PAIR` el par está bien escrito, así que ese
 * consejo mandaba al agente a probar nombres hasta dar con otro par y contestar
 * con la señal equivocada.
 */
function consejoPara404(code: string | undefined): string {
  switch (code) {
    case KNOWN_ERROR_CODES.PAIR_NOT_FOUND:
      return (
        'El par va con las dos monedas juntas, como BTCUSDT, y no con el identificador ' +
        'de una sola (bitcoin). Repetir el mismo pedido no cambia el resultado.'
      );

    case KNOWN_ERROR_CODES.NO_CURRENT_CANDLES:
      return (
        'El par está bien escrito: lo que falta es su última vela cerrada, así que no hay ' +
        'señal. No es un fallo de la consulta: decilo así, sin probar otros nombres ni ' +
        'presentar una señal anterior como si fuera actual.'
      );

    case KNOWN_ERROR_CODES.PEGGED_PAIR:
      return (
        'El par está bien escrito: las dos monedas siguen al dólar, así que no hay tendencia ' +
        'que leer ni señal que dar. No es un fallo de la consulta: decilo así, sin probar ' +
        'otros nombres. Reintentar no lo cambia.'
      );

    default:
      return 'Revisá el identificador: puede no existir o estar escrito distinto.';
  }
}

function describeHttpError(response: ApiResponse, body: ApiErrorBody | undefined): string {
  const apiMessage = messageOf(body) ?? 'La API respondió un error.';

  switch (response.status) {
    case 401:
      return (
        `${apiMessage}\n\n` +
        'Falta una API key válida. Se configura en la variable de entorno ' +
        `CRYPTOCAPI_API_KEY de la configuración MCP del agente. Prueba gratuita de 14 días en ${TRIAL_URL}. ` +
        SIN_REGISTRO
      );

    case 403:
      // El caso con más información: la API dice qué motor falta y cuál sí
      // incluye la key, planos y fuera de `message`.
      if (body?.code === KNOWN_ERROR_CODES.PRODUCT_NOT_INCLUDED) {
        const need = label(body.required_product);
        const have = body.your_product ? label(body.your_product) : undefined;
        return (
          `Esta herramienta necesita el pase ${need}, y la API key configurada ` +
          (have ? `incluye ${have}.` : 'no lo incluye.') +
          '\n\nCada motor de CryptoCapi se compra por separado, así que tener uno no ' +
          `habilita los otros. No reintentes esta herramienta con la misma key. ` +
          `Para sumar ${need}: ${TRIAL_URL}`
        );
      }

      // Compró este motor y el pase dejó de estar activo. Separado de
      // PRODUCT_NOT_INCLUDED porque la salida del usuario es la contraria:
      // renovar lo que ya tiene, no comprarlo de nuevo. Decirle "no lo incluye"
      // a quien lo pagó es falso y lo manda a la página equivocada.
      if (body?.code === KNOWN_ERROR_CODES.PRODUCT_NOT_ACTIVE) {
        const need = label(body.required_product);
        return (
          `El pase ${need} de esta API key ya no está activo: venció o se dio de baja. ` +
          'La key sigue siendo válida, y los motores que tenga vigentes siguen respondiendo.' +
          '\n\nNo es un problema de los argumentos y reintentar no lo cambia. Lo que ' +
          `corresponde es renovar ${need}, no comprarlo otra vez: ${TRIAL_URL}`
        );
      }

      if (body?.code === KNOWN_ERROR_CODES.DEMO_COIN_RESTRICTED) {
        return (
          `${apiMessage}\n\n` +
          'La key pública de demostración sirve análisis solo para bitcoin y ethereum. ' +
          // Sin esta línea, quien pide get_signal("bitcoin") lee que bitcoin sí
          // está permitido y no entiende por qué falló.
          'En get_signal esos dos se piden como par: BTCUSDT y ETHUSDT. ' +
          'Para cualquier otro activo hace falta una key propia, con prueba de 14 días en ' +
          `${TRIAL_URL}. Reintentar con otra moneda va a fallar igual.`
        );
      }

      // 403 sin código máquina. Hasta el 2026-08-28 las tres rutas de quant
      // caían acá con un texto único, y por eso este fallback hablaba de
      // motores de cuantitativa: era el caso que más lo pisaba. Desde que el
      // backend emite PRODUCT_NOT_INCLUDED y PRODUCT_NOT_ACTIVE ya no llegan,
      // y lo que queda son los 403 en que el problema es LA KEY: inválida, mal
      // copiada o revocada. A ese usuario el texto viejo lo mandaba a comprar
      // un plan que no le iba a arreglar nada.
      //
      // Acá no hay `code` que mirar, así que la detección va por texto. Es
      // frágil y está asumido: si no acierta, el mensaje neutro de más abajo
      // sigue siendo cierto, que es lo que no se puede perder.
      //
      // El orden de estas dos ramas importa, y la palabra que lo decide es
      // «inactive». A secas es ambigua, y lo más común es que hable del PASE y no
      // de la credencial. Atribuirla a la key le dice a alguien que pagó que copió
      // mal la credencial: el error exacto que `PRODUCT_NOT_ACTIVE` existe para no
      // cometer, colado de nuevo por la puerta de atrás del fallback. Así que
      // primero se descarta el pase, y recién después se habla de la key.
      if (
        /(pass|plan|subscription)/i.test(apiMessage) &&
        /(inactive|expired|no longer active)/i.test(apiMessage)
      ) {
        return (
          `${apiMessage}\n\n` +
          'Por el texto, parece un pase vencido o dado de baja y no un problema de ' +
          'la API key: la key sigue siendo válida, y los motores que tenga vigentes ' +
          'siguen respondiendo. Reintentar no lo cambia. Lo que corresponde es ' +
          `renovar ese pase, no comprarlo otra vez: ${TRIAL_URL}`
        );
      }

      if (/invalid api key|revoked/i.test(apiMessage)) {
        return (
          `${apiMessage}\n\n` +
          'El problema es la API key en sí, no el plan: puede estar mal copiada, ' +
          'revocada o dada de baja. Se configura en la variable CRYPTOCAPI_API_KEY ' +
          `de la configuración MCP del agente. Para sacar una nueva: ${TRIAL_URL}. ` +
          SIN_REGISTRO
        );
      }

      return (
        `${apiMessage}\n\n` +
        'La API rechazó esta herramienta para la key configurada. No es un problema de ' +
        `los argumentos, así que reintentar tal cual no cambia el resultado: ${TRIAL_URL}`
      );

    case 429: {
      const wait = esperaLegible(response.headers?.['retry-after']);
      return (
        `Se alcanzó el límite de peticiones de la API key. Esperá ${wait} antes de ` +
        'volver a intentar. No reintentes en bucle: cada intento fallido cuenta igual.'
      );
    }

    case 404:
      return `${apiMessage}\n\n${consejoPara404(body?.code)}`;

    default:
      if (response.status >= 500) {
        // El único 5xx que dice qué pasó: Binance no le contestó a Quant Pro, y
        // la API pide reintentar en unos segundos. Hasta la 1.0.5 caía en el
        // texto de abajo, que dice lo contrario. Sin este `code`, el mensaje de
        // un 5xx puede ser interno del servidor, así que no se muestra.
        if (body?.code === KNOWN_ERROR_CODES.MARKET_DATA_UNAVAILABLE) {
          return (
            `${apiMessage}\n\n` +
            'No es un problema de la key ni del par. Reintentá una vez, dentro de unos ' +
            'segundos. Si vuelve a fallar, decí que ahora no hay señal, sin completarla por tu cuenta.'
          );
        }
        return (
          'La API de CryptoCapi devolvió un error interno. No es un problema de la key ' +
          'ni de los argumentos. Reintentar más tarde es razonable; reintentar ya, no.'
        );
      }
      return apiMessage;
  }
}

/** Fallas que no llegaron a tener respuesta HTTP. */
export function explainRequestError(error: ApiRequestError): string {
  if (error.kind === 'timeout') {
    // Decir que REEMPLAZA no es un detalle de implementación: es lo que evita que
    // el consejo se vuelva en contra. La variable pisa el presupuesto de las cuatro
    // herramientas en vez de sumarse, así que un número menor al que acaba de cortar
    // lo recorta.
    //
    // El mensaje de arriba trae ese número, y desde la 0.2.4 es el de verdad: hasta
    // la 0.2.3 era siempre el default de 15 000 ms aunque hubiera cortado el
    // presupuesto del tool, así que la cuenta le daba mal a quien seguía el consejo.
    return (
      `${error.message}\n\n` +
      'Se puede ampliar el presupuesto con la variable CRYPTOCAPI_TIMEOUT_MS de la configuración MCP. ' +
      'Ojo: esa variable REEMPLAZA el presupuesto de todas las herramientas, no se suma, ' +
      'así que hay que fijarla por encima del número de arriba o lo vas a recortar.'
    );
  }
  return (
    `${error.message}\n\n` +
    'Puede ser falta de conexión o que la API esté caída. No es un problema de la API key.'
  );
}
