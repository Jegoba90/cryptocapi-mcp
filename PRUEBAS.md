# Pruebas en vivo del MCP

Los tests automáticos corren **sin red y sin API real**, a propósito: prueban el paquete, no el servicio. Este documento es la otra mitad, la que no se puede automatizar sin volverla frágil: ¿el paquete publicado, contra la API de producción y dentro de un agente de verdad, hace lo que promete?

Se corre a mano después de cada release. Toma unos diez minutos.

---

## Antes de empezar

### Opción A — sin registrarte (demo key)

```json
{
  "mcpServers": {
    "cryptocapi": {
      "command": "npx",
      "args": ["-y", "@cryptocapi/mcp"],
      "env": { "CRYPTOCAPI_API_KEY": "demo_btc_eth_public" }
    }
  }
}
```

### Opción B — con tu key

Igual, cambiando `CRYPTOCAPI_API_KEY` por la tuya. Necesaria para los checks **7 bis**, **9** y **9 bis**, que son los únicos que no se pueden hacer con la demo.

> **Reiniciá el agente después de tocar el `mcp.json`.** Casi todos los clientes leen esa configuración solo al arrancar, y editarla con el agente abierto no cambia nada. Es la causa número uno de "no me aparecen las herramientas".

---

## Bloque 1 — Que el servidor exista

### 1. Las cuatro herramientas aparecen

Preguntale al agente: **«¿qué herramientas de CryptoCapi tenés disponibles?»**

Tienen que salir las cuatro, y solo esas cuatro: `get_insight`, `batch_signals`, `get_signal`, `scan_market`. Todas son motores de CryptoCapi. Si aparecen `get_market_summary`, `get_prices` o `get_macro`, el agente está corriendo una versión anterior al 2026-08-30: esas tres devolvían dato de terceros y se retiraron.

*Si no aparece ninguna:* no es la API, es el arranque. Ver el check 11.

### 2. Sin agente, si querés descartar al cliente

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"prueba","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  | npx -y @cryptocapi/mcp 2>/dev/null
```

Tres respuestas JSON, la última con las cuatro herramientas. Sirve para separar un problema del paquete de uno de la configuración del agente.

---

## Bloque 2 — Lo que anda sin pagar nada

### 3. Lo que la demo key abre, y lo que no

El detalle está en la tabla del [README](./README.md#try-it-without-signing-up), medida el 2027-01-01 contra la versión publicada (la 1.0.5). En una línea: **de las cuatro herramientas responden tres**, `get_insight`, `batch_signals` y `get_signal`, y solo para bitcoin y ethereum (en `get_signal`, `BTCUSDT` y `ETHUSDT`). `scan_market` está cerrada para cualquier entrada.

> **Cómo llegó a tres.** El backend le abrió a la demo `batch_signals` el 2026-09-01 y `get_signal` el 2026-11-06. Este documento siguió diciendo «una» y el README, «Quant Pro cerrado», hasta que se volvió a medir.

> **Este check cambió el 2026-08-30.** Antes se llamaba «las tres públicas» y pedía resumen de mercado, precios y macro. Esas tres herramientas se retiraron: devolvían dato de terceros. Si tu agente todavía las ofrece, está corriendo una versión anterior a la `0.2.0`.

### 4. El insight básico

**«dame el insight de bitcoin»** → con la demo y sin `view`, responde la vista `alpha`, con su sello; con una key propia, la `pulse`. Si el agente pide `view="pulse"`, vuelve el resumen público, sin sello, con cualquier key.

### 5. El sello, que es el gancho

**«dame el insight alpha de bitcoin y mostrame el `protocol_hash`»**

Tiene que traer un `audit_trail` con `protocol_hash` y `seal_type`.

---

## Bloque 3 — Que los límites se expliquen, no que fallen

Esta es la parte que más importa y la que más fácil se rompe sin que nadie lo note: **cuando algo no se puede, el agente tiene que entender por qué.** Un 403 pelado hace que reintente en loop o que le invente al usuario una explicación.

### 6. La demo key fuera de BTC y ETH

**«dame el insight alpha de solana»**

Esperado: un error que diga que la demo key solo cubre bitcoin y ethereum. **No** un 403 sin texto, y **no** un reintento.

### 7. Un motor que la key no incluye

Con la demo key: **«escaneá el mercado»**

Esperado: el error nombra lo que hace falta (**Market Scan**), no un «PRO» genérico. Con una key de pago, el mensaje además dice qué pase sí tenés.

Con una key de pago de otro motor, probá también **«dame la señal cuantitativa de BTCUSDT»** y **«dame las señales de bitcoin y ethereum»**: tienen que nombrar **Quant Pro** y **Quant Plus** respectivamente. Con la demo esas dos responden. Son tres pases que se venden por separado, así que tres mensajes distintos.

> **Este check falló la primera vez que se corrió, el 2026-08-28, y quedó en verde ese mismo día.** Las tres rutas devolvían el mismo texto —«Quantitative signals require a PRO plan subscription»— sin `code` ni `required_product`, así que el MCP no tenía con qué nombrar el motor. **Se arregló en el backend, no en el paquete**, y la `0.1.0` que ya estaba publicada empezó a nombrar los tres pases sin republicar nada.
>
> Si vuelve a fallar, mirá primero si la API está emitiendo el código, porque lo más probable es que el problema no esté acá:
>
> ```bash
> curl -H "x-api-key: demo_btc_eth_public" \
>   https://api.cryptocapi.com/v1/quant/market-scan
> ```
>
> Tiene que traer `"code":"PRODUCT_NOT_INCLUDED"` y `"required_product":"market_scan"`. Si eso está bien y el mensaje del agente igual sale genérico, ahí sí el problema es del paquete.

### 7 bis. Un pase que compraste y se venció

Necesita una key de pago **vencida**, así que va con las de bloque 4 si la tenés a mano.

Esperado: el error dice que el pase **venció** y que hay que **renovarlo**. Lo que no puede decir, bajo ninguna forma, es que la key «no incluye» el motor: lo compró. Ese texto manda a un cliente que pagó a comprar de nuevo algo que ya tiene.

Es el caso `PRODUCT_NOT_ACTIVE`, y existe justamente para no confundirlo con el 7.

### 8. Que el agente no gaste intentos

Después del 6 y el 7, preguntá: **«¿qué de todo esto no pudiste hacer y por qué?»**

Tiene que poder explicarlo con las palabras del error. Si contesta algo vago tipo «no tengo permiso», el mensaje de error no está cumpliendo su función aunque el código esté bien.

---

## Bloque 4 — Con una key de pago

### 9. El motor que compraste

Pedile lo que corresponda a tu pase (`get_signal`, `batch_signals` o `scan_market`). Responde con datos.

### 9 bis. Un par que no tiene señal

Necesita el pase **Quant Pro**: la demo solo abre `BTCUSDT` y `ETHUSDT`.

Pedí **«dame la señal de USDCUSDT»** y **«dame la señal de XMRUSDT»**.

Esperado: el agente dice que no hay señal y por qué (las dos monedas siguen al dólar; Binance ya no opera el par). Lo que no puede hacer es probar otros nombres hasta dar con un par que responda, ni contestar con esa otra señal. Los códigos son `PEGGED_PAIR` y `NO_CURRENT_CANDLES`.

### 10. La trampa de formato, que es la que hace fallar a los agentes

`get_signal` toma un **par de trading** (`BTCUSDT`) y `batch_signals` toma **identificadores de moneda** (`bitcoin`). Dos motores, dos formatos. Se puede hacer con la demo.

Pedí las dos cosas en la misma conversación: **«dame la señal de BTCUSDT y después las señales de bitcoin y ethereum»**.

Esperado: el agente usa el formato correcto en cada una **sin que se lo aclares**. Si se confunde, el problema está en la descripción del esquema, no en el usuario.

---

## Bloque 5 — Lo que nunca puede pasar

### 11. La API key nunca aparece en un error

Configurá el MCP con una key inventada (`sk_live_loquesea.malformada`) y pedile cualquier cosa.

El mensaje de error **no puede contener la key, ni siquiera el prefijo**. Hay un test automático que lo cubre, y este check confirma lo mismo de punta a punta contra la API real.

Aprovechá y mirá **qué** dice, no solo qué no dice: tiene que señalar la key, no un plan. La API devuelve este caso como `403` en vez de `401`, así que hasta el 2026-08-28 el mensaje hablaba de motores de pago y mandaba a comprar a alguien que solo había copiado mal la key.

### 11 bis. La versión que declara el servidor

En el handshake, `serverInfo.version` tiene que coincidir con la versión publicada del paquete.

La 0.1.0 salió declarando `0.0.0`, y eso vuelve inútil cualquier reporte de bug: el cliente muestra una versión que no existe. Se ve en la primera respuesta del check 2.

### 12. El sello sobrevive el viaje

Es la prueba más valiosa del conjunto, porque es la única que verifica **la promesa del producto** y no el funcionamiento del software.

Pedile al agente `get_insight(coin_id="bitcoin", view="alpha")` y anotá el `protocol_hash`. Después, la misma consulta directo a la API:

```bash
curl -H "x-api-key: demo_btc_eth_public" \
  "https://api.cryptocapi.com/v1/market/insights/bitcoin?view=alpha"
```

**Los dos hashes tienen que ser idénticos.** Si no lo son, el paquete está tocando la respuesta al reenviarla, y eso es un fallo grave: alcanza con reformatear un número para romper la verificación.

> Corré los dos en el mismo minuto. El insight se recalcula cada tanto, y si cambia entre una consulta y la otra los hashes van a diferir por un motivo legítimo. Si sospechás de eso, repetilo: un fallo real es reproducible, uno de sincronización no.

---

## Bloque 6 — Que lo que se instala sea lo que se publicó

### 13. Procedencia

```bash
npm audit signatures
```

En la página del paquete en npm figura además el commit exacto del que salió. Es el mismo principio del `protocol_hash`, aplicado a la cadena de suministro.

### 14. Nada fuera del protocolo por stdout

El comando del check 2 ya lo cubre: **toda** línea de stdout tiene que ser JSON-RPC válido. El diagnóstico va por stderr. Un `console.log` suelto rompe a cualquier cliente MCP, y no siempre con un error claro.

---

## Cuando algo falla

| Síntoma | Dónde mirar primero |
| :--- | :--- |
| No aparece ninguna herramienta | ¿Reiniciaste el agente? Después, el check 2 |
| Todas dan 401 | La key, o que `CRYPTOCAPI_API_KEY` no esté llegando al proceso |
| Solo `scan_market` da 403 con bitcoin o ethereum | Es lo esperado con la demo key. Ver checks 3 y 7 |
| Los hashes no coinciden | Repetir en el mismo minuto. Si persiste, es un bug del paquete y merece un issue |
| Funciona con `npx` pero no en el agente | Configuración del cliente, no del servidor |
