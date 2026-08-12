# @geosynch/core — Columna Vertebral

**Fase 0 · Arquitectura hexagonal · Baseline `7f6a6f8`**

GEOSYNCH CORE implementa la columna vertebral de una arquitectura de nodos y motores basada en **Ports & Adapters**.

La regla fundamental del proyecto es:

> **MENOS ES MÁS.**
>
> No se agregan capas, abstracciones, contratos ni motores si el código real no los necesita.

El Core gobierna las reglas transversales y estructurales. Los motores implementan capacidades específicas sin acceder directamente a la infraestructura.

---

## Arquitectura

```text
src/
  domain/
    types.ts
    ports/
    services/
  application/
    ProjectionEngine.ts
    PluginRegistry.ts
    Runtime.ts
  infrastructure/
    postgres/
      db.ts
      PostgresNodeRepository.ts
      PostgresEventRepository.ts
      PostgresPermissionRepository.ts
      PostgresPluginRegistryRepository.ts
      PostgresEventBus.ts
  plugins/
    toy-motor/
  http/
    map-server.ts
    api-server.ts
    declare-node-server.ts
  server.ts
motores/
  src/plugins/
    motor-mapa/
    motor-api/
test/
  validate-backbone.ts
  validate-node-location.ts
  validate-nodos-mapa-bridge.ts
```

---

## Estructura por capas

### `domain/`

Contiene las reglas de negocio y contratos fundamentales del Core.

Incluye:

* identidad e invariantes de nodos;
* eventos;
* permisos;
* contratos de plugins;
* puertos de persistencia y notificación.

Principales servicios:

```text
NodeIdentityService
EventChainService
PermissionEngine
```

El dominio depende únicamente de sus propios tipos y puertos.

**No depende de `application/` ni de `infrastructure/`.**

---

### `application/`

Contiene la operación y coordinación del Core.

#### `ProjectionEngine`

Consume eventos y aplica reglas de proyección registradas para derivar el estado visible de los nodos.

Características:

* trabaja sobre `current_projection`;
* no modifica identidad estructural;
* no modifica relaciones;
* no crea nodos;
* no gobierna permisos;
* no invoca Motor Nodos;
* utiliza `expectedVersion` para concurrencia optimista;
* no depende directamente de PostgreSQL.

La proyección es:

> **estado derivado y reconstruible, no fuente de verdad estructural.**

#### `PluginRegistry`

Gestiona el ciclo de vida de los motores:

* registro;
* desregistro;
* health;
* entrega del `CoreContext`.

Los plugins no reciben repositorios ni infraestructura directamente.

#### `Runtime`

Orquesta el ciclo de vida del Core y sus componentes de aplicación.

Expone:

```text
start()
stop()
```

---

### `infrastructure/postgres/`

Es la única capa productiva que conoce PostgreSQL/PostGIS.

Implementa los puertos definidos por el dominio:

```text
NodeRepository
EventRepository
PermissionRepository
PluginRegistryRepository
EventNotifier
```

También contiene el bus de eventos basado en PostgreSQL `LISTEN/NOTIFY`.

Si en el futuro PostgreSQL fuera reemplazado por otra tecnología, los cambios deben quedar contenidos en esta frontera.

---

### `plugins/`

Contiene motores que implementan `MotorPlugin`.

Los motores:

* reciben `CoreContext`;
* utilizan únicamente las capacidades que el Core les expone;
* no acceden directamente a repositorios;
* no importan `pg`;
* no acceden a PostgreSQL;
* no gobiernan las invariantes estructurales del Core.

El `toy-motor` existe como implementación mínima de referencia y validación arquitectónica.

---

### `http/`

Contiene adaptadores HTTP del sistema.

Los adaptadores exponen capacidades existentes sin convertirse en una nueva capa de negocio.

Incluye:

```text
map-server.ts
api-server.ts
declare-node-server.ts
```

`declare-node-server.ts` es un **puente de composición Nodos → Mapa**.

No es un motor y no se registra mediante `Runtime.registerMotor()`.

Su responsabilidad es únicamente:

```text
HTTP
  ↓
MotorNodosService.declareNode()
  ↓
si existe location
  ↓
LOCATION_CREATED
  ↓
Motor Mapa
```

Motor Nodos y Motor Mapa permanecen desacoplados entre sí.

El conocimiento de su conexión vive exclusivamente en la raíz de composición y su adaptador HTTP.

---

## Regla de dependencia

La frontera arquitectónica es:

```text
domain/
    ↑
    │
application/
    ↑
    │
infrastructure/
server.ts
    │
    └── raíz de composición
        conecta dominio,
        aplicación e infraestructura
plugins/
    │
    └── reciben CoreContext
        y no acceden directamente
        a infraestructura
```

La infraestructura puede depender del dominio.

El dominio no conoce la tecnología utilizada para persistir, notificar o transportar datos.

Esto implementa la **Ley 9 — Neutralidad Tecnológica** en código.

---

# Componentes certificados

El baseline actual ha sido auditado sobre código real.

| Componente                 | Estado                                    |
| -------------------------- | ----------------------------------------- |
| Core / Backbone            | 🟢 Conforme                               |
| Motor Nodos v1.0.0         | 🟢 Conforme — congelado                   |
| Motor Mapa                 | 🟢 Conforme — congelado                   |
| Motor API                  | 🟢 Validado                               |
| Infraestructura de eventos | 🟢 Conforme — congelada                   |
| ProjectionEngine           | 🟢 Conforme — congelado                   |
| PermissionEngine           | 🟡 Conforme con observaciones — congelado |
| Motor Eventos              | ❌ No necesario                            |

Las observaciones no bloqueantes se mantienen como deuda futura y **no implican modificaciones del baseline**.

---

# Principios protegidos

## Ley 4 — Consentimiento por propósito

El `PermissionEngine` decide el acceso para las operaciones expuestas por `CoreContext` que requieren autorización.

La decisión considera:

```text
actor
+
purpose
+
data_scope
```

El sistema es **fall-closed** y registra las decisiones de autorización.

La autenticación real del actor queda fuera del alcance actual de v1.

---

## Ley 5 — Inmutabilidad

Los eventos representan hechos.

La identidad estructural y el grafo no se reconstruyen ni modifican mediante proyecciones.

El `ProjectionEngine` solamente deriva estado visible:

```text
evento
   ↓
regla de proyección
   ↓
current_projection
```

Una proyección no es autoridad estructural.

---

## Ley 9 — Neutralidad Tecnológica

Ni `domain/` ni `application/` conocen PostgreSQL directamente.

No deben importar:

```text
pg
PostgreSQL
PostGIS
```

La infraestructura implementa los puertos.

La raíz de composición conecta las implementaciones concretas.

---

# Eventos

Los eventos son infraestructura transversal del Core.

No existe un `motor-eventos` como plugin.

La cadena actual es:

```text
CanonicalEvent
      ↓
EventChainService
      ↓
EventRepository
      ↓
PostgresEventRepository
      ↓
PostgreSQL NOTIFY
      ↓
PostgresEventBus
      ↓
suscriptores
```

Los eventos sirven como hechos y señales para los componentes interesados.

**No se crea un Motor Eventos en esta fase**, porque duplicaría responsabilidades ya existentes en el Core.

---

# Motor Nodos

Motor Nodos es la autoridad contractual sobre la estructura del grafo.

Existe una separación deliberada entre:

```text
CoreContext.registerNode()
```

y:

```text
MotorNodosService.declareNode()
```

No son operaciones equivalentes.

`registerNode()` resuelve una necesidad técnica de identidad mínima.

`declareNode()` aplica las invariantes estructurales del **Contrato Público de Motor Nodos v1.0.0**.

Esta separación debe mantenerse.

El Motor Nodos se considera **congelado**. Cualquier modificación futura debe partir de una necesidad contractual explícita y ser validada antes de integrarse.

---

# Motor Mapa

Motor Mapa mantiene una proyección geográfica derivada y actualmente en memoria.

Su flujo es:

```text
LOCATION_CREATED
       ↓
parseMapLocation
       ↓
MapProjectionService
       ↓
proyección geográfica
       ↓
MAP_UPDATED
       ↓
cliente de mapa
```

Motor Mapa no modifica nodos, relaciones ni infraestructura.

La integración actual con Motor Nodos se realiza mediante un puente de composición, no mediante dependencia directa entre ambos motores.

---

# Motor API

Motor API expone capacidades HTTP del Core relacionadas con nodos.

Su contrato de respuesta sigue una estructura uniforme:

```text
Éxito:
{
  status: "success",
  data: ...
}
Error:
{
  status: "error",
  error: {
    code: "...",
    message: "..."
  }
}
```

El contrato HTTP debe mantenerse consistente con el `ApiGateway` del Motor API.

---

# Puente Nodos → Mapa

Existe una validación de integración mediante HTTP real:

```text
POST /api/v1/nodos/declare
        ↓
Motor Nodos
        ↓
declareNode()
        ↓
LOCATION_CREATED
        ↓
Motor Mapa
        ↓
GET /api/map
```

El puente cumple tres condiciones:

1. un nodo declarado correctamente con `location` genera `LOCATION_CREATED`;
2. un nodo declarado sin `location` no genera ubicación;
3. una declaración rechazada por el Core no genera `LOCATION_CREATED`.

La validación actual comprueba estos escenarios mediante HTTP real y Postgres/PostGIS.

---

# Validación

Instalar dependencias:

```bash
npm install
```

Levantar PostgreSQL/PostGIS:

```bash
npm run db:up
```

Ejecutar validación principal:

```bash
npm run validate
```

Ejecutar validación específica del puente:

```bash
npx ts-node test/validate-nodos-mapa-bridge.ts
```

La validación principal comprueba las invariantes del Core, incluyendo:

| Check                                  | Qué demuestra                    |
| -------------------------------------- | -------------------------------- |
| Rechazo de nodo sin owner/provenance   | Directiva Cero Datos Huérfanos   |
| Evento + proyección derivada           | Ley 5                            |
| Rechazo de lectura sin permiso         | Ley 4                            |
| Ausencia de `pg` en domain/application | Ley 9                            |
| Aislamiento ante fallo de un motor     | Bulkhead / aislamiento de fallos |

La validación del puente comprueba:

| Check                 | Resultado esperado        |
| --------------------- | ------------------------- |
| Nodo con `location`   | Se proyecta en Motor Mapa |
| Nodo sin `location`   | No aparece en Motor Mapa  |
| Declaración rechazada | No crea nodo ni ubicación |

---

# Estado del proyecto

La columna vertebral actual se considera suficientemente estable para comenzar a construir nuevas capacidades sobre ella.

El criterio para cualquier nuevo componente es:

```text
¿Existe una necesidad real?
        ↓
¿El Core ya resuelve esa responsabilidad?
        ↓
¿Existe una violación contractual?
        ↓
solo entonces modificar
```

No se introducen anticipadamente:

* Kafka;
* Redis;
* CQRS completo;
* Event Sourcing;
* OAuth/JWT/RBAC;
* nuevos motores transversales;
* capas de abstracción innecesarias.

Las necesidades futuras se incorporarán cuando exista una razón concreta de producto o arquitectura.

---

# Próximo paso

No existe todavía una decisión obligatoria de roadmap.

El siguiente motor o capacidad debe seleccionarse según una necesidad real del sistema.

Cualquier nuevo motor deberá:

1. implementar `MotorPlugin`;
2. recibir únicamente `CoreContext`;
3. respetar las invariantes del Core;
4. utilizar eventos como hechos/señales cuando corresponda;
5. mantener sus propias proyecciones derivadas;
6. no acceder directamente a infraestructura;
7. no convertirse en un segundo Core.

> **GEOSYNCH no se construye como una arquitectura teórica.**
>
> Se certifica y evoluciona sobre una arquitectura real que ya funciona.

---

## Norte arquitectónico

GEOSYNCH debe crecer manteniendo una regla sencilla:

> **Primero necesidad. Después contrato. Después implementación. Después certificación.**

No construir por anticipación.

No duplicar responsabilidades.

No agregar complejidad para resolver problemas que todavía no existen.

**MENOS ES MÁS.**
