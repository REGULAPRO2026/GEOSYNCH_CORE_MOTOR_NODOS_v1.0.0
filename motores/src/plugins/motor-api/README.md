# Motor API

Frontera HTTP entre el exterior y GEOSYNCH CORE. Traduce solicitudes
externas en llamadas directas a `CoreContext` y normaliza la
respuesta. No contiene lógica de negocio, no es dueño de ningún tipo
de Nodo, y no reacciona a eventos del CORE.

```
exterior (HTTP) → Motor API → CoreContext.registerNode / getNode → CORE
```

## Contrato mínimo (lo único que este motor hace)

| Operación HTTP | CoreContext invocado | Motivo |
|---|---|---|
| `POST /api/v1/nodes` | `registerNode(input, requestedBy)` | única forma de crear un Nodo que expone el CORE |
| `GET /api/v1/nodes/:id?requestedBy=&purpose=` | `getNode(nodeId, requestedBy, purpose)` | única forma de leer un Nodo que expone el CORE |

Eso es todo. `CoreContext` no expone nada más (no hay "listar
nodos", no hay "actualizar nodo", no hay motor-a-motor) y por lo
tanto Motor API tampoco lo expone. Añadir esas operaciones sin que
existan en el CORE sería inventar un segundo CORE dentro del Motor
API — exactamente lo que se pidió evitar.

### `emitEvent` queda fuera de v1 (deliberado)

`CoreContext.emitEvent` también existe, pero **no se expone por
HTTP**. Motor API no tiene forma de decidir qué evento de negocio
corresponde a una solicitud externa arbitraria sin inventar lógica de
negocio (eso es responsabilidad de cada motor especializado, p. ej.
Motor Mapa emite `MAP_UPDATED` porque *sabe* cuándo corresponde).
Exponer un passthrough genérico de `emitEvent` permitiría a
cualquier cliente externo inyectar eventos arbitrarios en la cadena
canónica — una decisión de negocio y seguridad que no le corresponde
a una frontera. Se deja fuera hasta que exista un caso de uso
concreto que lo requiera.

## Estructura (misma forma que Motor Mapa)

```
motor-api/
  MotorApi.ts            MotorPlugin real (manifest, onRegister, onEvent no-op, healthCheck, onUnregister)
  domain/ApiRequest.ts    validación ESTRUCTURAL pura de payloads (no I/O, no CoreContext)
  application/ApiGateway.ts  orquesta validar → invocar CoreContext → normalizar respuesta
  index.ts                barrel export
  manifest.json            informativo, no leído en runtime (ver nota dentro del archivo)
```

`src/http/api-server.ts` (fuera de esta carpeta, junto a
`src/http/map-server.ts`) es el adaptador HTTP real: traduce
`http.IncomingMessage`/`ServerResponse` a llamadas sobre
`MotorApi.handleRegisterNode` / `handleGetNode`. Se mantiene fuera
del plugin por la misma razón que `map-server.ts` está fuera de
`motor-mapa/`: el plugin no debe conocer el transporte concreto.

## Decisiones

1. **Motor API no autentica.** No existe ningún motor de identidad ni
   de seguridad en el código real (solo documentación aspiracional en
   `docs/04-motores/API/`, no implementada). `requestedBy` llega tal
   cual lo declara el llamador — es una afirmación no verificada.
   `PermissionEngine`, ya embebido en `CoreContext`, sigue siendo la
   única autoridad real sobre si esa afirmación tiene permiso para
   hacer lo que pide. Motor API no relaja ni refuerza esa decisión.

2. **Errores del CORE nunca se importan por clase.** `ApiGateway`
   captura cualquier error con `err instanceof Error ? err.message :
   String(err)` y lo normaliza bajo el código genérico
   `CORE_REJECTED` — igual que `toy-motor.ts` en sus pruebas de
   invariantes. Importar `OrphanNodeError`, `DuplicateNodeError` o
   `PermissionDeniedError` desde `PluginRegistry.ts` acoplaría este
   motor a la implementación interna de otro módulo del CORE. El
   mensaje del error sí se conserva porque el CORE ya lo redacta
   pensando en el consumidor.

3. **`GET /nodes/:id` inexistente no es una excepción del CORE.**
   `CoreContext.getNode` devuelve `null` legítimamente cuando el Nodo
   no existe — no es un rechazo. `ApiGateway` lo traduce a
   `NodeNotFoundError` (clase local del propio Motor API, no del
   CORE) solo para reutilizar el mismo camino de normalización de
   respuesta de error.

4. **`onEvent` es un no-op documentado, no un placeholder.** Motor
   API no reacciona a eventos del CORE porque no tiene lógica de
   negocio que reaccione a nada. `manifest.events_subscribed = []` lo
   refleja explícitamente en el contrato.

5. **`docs/04-motores/API/` es referencia histórica, no la fuente de
   verdad.** Ese documento describe un ecosistema mucho más amplio
   (autenticación, rate limiting, Motor Seguridad, Motor
   Configuración, códigos de error extensos, etc.) que no existe en
   código. Esta implementación se diseñó contra el `CoreContext` real,
   no contra ese documento. Donde coinciden (forma de la respuesta
   `status/data/meta` y `status/error/...`), es coincidencia
   razonable, no herencia deliberada del documento.

## Qué NO hace este motor

- No lista, actualiza ni elimina Nodos (el CORE no lo permite).
- No autentica ni autoriza — delega 100% en `PermissionEngine`.
- No emite eventos de dominio ni técnicos en v1.
- No conoce Motor Nodos ni Motor Mapa, ni los invoca directamente.
