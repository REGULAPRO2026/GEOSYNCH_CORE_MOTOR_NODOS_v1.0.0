---
title: Contrato Público del Motor Nodos
version: 1.0.0
status: DEFINITIVO
date: Agosto 2026
architecture: RegulaPro CORE
document: Contrato Público
--------------------------

# CONTRATO PÚBLICO DEL MOTOR NODOS

**Versión:** v1.0.0
**Estado:** DEFINITIVO
**Arquitectura:** RegulaPro CORE

---

## 1. Propósito

El **Motor Nodos** es el componente del RegulaPro CORE responsable de representar y administrar la existencia estructural de las entidades que participan en el ecosistema.

Su responsabilidad fundamental es mantener:

* la **identidad** de los Nodos;
* su **estado existencial**;
* su **manifiesto declarativo**;
* las **relaciones semánticas** entre Nodos;
* y la **señal lógica de actividad** de los Nodos cuando corresponda.

El Motor Nodos constituye la base estructural sobre la cual otros motores pueden operar.

El Motor Nodos **no define la lógica de negocio de las entidades** ni conoce el significado específico que otros motores puedan atribuir a un Nodo.

---

# 2. Principios del Contrato

El Motor Nodos se rige por los siguientes principios:

### 2.1. Identidad

Un Nodo posee un identificador único e inmutable durante toda su existencia.

### 2.2. Neutralidad

El Motor Nodos es agnóstico respecto del dominio de negocio.

Una persona, dispositivo, lugar, sistema, grupo o entidad virtual son tratados estructuralmente como Nodos.

### 2.3. Grafo como fuente de verdad relacional

Las relaciones entre Nodos constituyen la fuente de verdad de la topología del ecosistema.

Las propiedades derivadas de dichas relaciones no pueden utilizarse como fuente independiente de verdad.

### 2.4. Invariantes antes que operaciones

Toda operación que pueda modificar el estado del sistema debe respetar los invariantes definidos por este contrato.

Una operación que viole un invariante debe ser rechazada.

### 2.5. Eventos como señal de transición

Las transiciones relevantes del Motor Nodos se comunican mediante eventos publicados a través de la infraestructura de eventos del CORE.

### 2.6. Independencia de infraestructura

Este contrato no depende de PostgreSQL, HTTP, REST, GraphQL, RPC, memoria, archivos ni ninguna otra tecnología concreta.

La implementación puede cambiar mientras preserve el comportamiento definido por este contrato.

---

# 3. Responsabilidad del Motor Nodos

El Motor Nodos es responsable de:

1. Crear y registrar Nodos.
2. Consultar Nodos.
3. Modificar su manifiesto declarativo.
4. Gestionar su ciclo de vida lógico.
5. Crear y eliminar relaciones.
6. Consultar relaciones.
7. Mantener las invariantes estructurales del grafo.
8. Mantener las propiedades derivadas que correspondan.
9. Registrar señales lógicas de actividad.
10. Publicar eventos derivados de transiciones relevantes.

---

# 4. Exclusiones

El Motor Nodos **no es responsable de**:

### 4.1. Seguridad y autorización

No decide si un actor tiene permiso para ejecutar una operación.

La autorización corresponde al **Motor Seguridad** y/o a la capa de autorización definida por el CORE.

### 4.2. Secretos y credenciales

No almacena ni administra:

* contraseñas;
* claves privadas;
* tokens;
* secretos;
* credenciales;
* material criptográfico.

Esta responsabilidad corresponde al **Motor Secretos**.

### 4.3. Evolución histórica

El Motor Nodos no constituye el sistema de historial/versionado temporal del ecosistema.

La evolución histórica corresponde al **Motor Evolución del Nodo**.

Los eventos publicados por Motor Nodos pueden servir como insumo para dicho motor.

### 4.4. Telemetría física

`heartbeat` representa una señal lógica de actividad.

No implica:

* conectividad física;
* disponibilidad de red;
* estado de hardware;
* batería;
* temperatura;
* ubicación física en tiempo real;
* salud física del dispositivo.

### 4.5. Lógica de negocio

El Motor Nodos no implementa reglas específicas de:

* regulación;
* arquitectura;
* comercio;
* pagos;
* trámites;
* workflows;
* inteligencia artificial;
* u otros dominios particulares.

### 4.6. Transporte y protocolo externo

El Motor Nodos no define directamente HTTP, REST, GraphQL u otro protocolo de comunicación externo.

La exposición hacia consumidores externos corresponde al **Motor API**.

---

# 5. Modelo Público

## 5.1. Nodo

Un Nodo representa una entidad estructural dentro del ecosistema.

| Campo            | Tipo conceptual   | Inmutable | Descripción                                            |
| ---------------- | ----------------- | :-------: | ------------------------------------------------------ |
| `id`             | Identifier opaco  |     Sí    | Identificador único del Nodo.                          |
| `structuralType` | StructuralType    |     Sí    | Naturaleza estructural del Nodo.                       |
| `lifeStatus`     | LifeStatus        |     No    | Estado lógico del ciclo de vida.                       |
| `manifest`       | Map / Dictionary  |     No    | Información declarativa del Nodo.                      |
| `ownerId`        | Identifier / null |  Derivado | Proyección de una relación `OWNS`, cuando corresponda. |
| `createdAt`      | Timestamp         |     Sí    | Momento de creación.                                   |
| `updatedAt`      | Timestamp         |     No    | Momento de la última modificación relevante.           |
| `lastSeenAt`     | Timestamp / null  |     No    | Última señal lógica de actividad registrada.           |

### 5.1.1. `id`

El identificador:

* es único;
* es opaco para consumidores;
* es inmutable;
* no debe reutilizarse para representar otro Nodo dentro de la misma instancia.

El formato físico del identificador no forma parte de este contrato mientras conserve estas garantías.

---

## 5.2. StructuralType

El `structuralType` representa la naturaleza estructural del Nodo.

Los tipos definidos inicialmente son:

* `SYSTEM`
* `PERSON`
* `DEVICE`
* `VIRTUAL`
* `PLACE`
* `GROUP`

El contrato permite la evolución futura de esta enumeración.

Los consumidores deben tolerar valores desconocidos cuando reciban tipos estructurales que no existían al momento de su implementación.

El `structuralType` es **inmutable** después de la creación del Nodo.

---

## 5.3. LifeStatus

El `lifeStatus` representa el estado lógico del Nodo.

Los estados definidos inicialmente son:

* `BOOTING`
* `ACTIVE`
* `SLEEP`
* `ARCHIVED`
* `ERROR`

Las transiciones válidas son responsabilidad de las reglas de ciclo de vida implementadas por el Motor Nodos.

Un consumidor no debe asumir que la existencia de un valor enum implica que cualquier transición entre estados sea válida.

---

## 5.4. Manifest

El `manifest` contiene información declarativa del Nodo.

Puede contener información como:

* descripción;
* clasificación;
* taxonomía;
* metadatos estructurales;
* información declarativa necesaria para identificar su naturaleza.

El `manifest`:

* no modifica la identidad del Nodo;
* no modifica su `structuralType`;
* no constituye por sí mismo una relación del grafo;
* no debe utilizarse para sustituir información que corresponde al dominio de otros motores.

La política exacta de reemplazo, actualización parcial o eliminación de propiedades pertenece a la interfaz concreta de operación, siempre que preserve este contrato.

---

## 5.5. OwnerId

`ownerId` **no es una relación independiente**.

Es una **proyección derivada** de la relación:

`OWNS`

Por tanto:

> **La relación `OWNS` es la fuente de verdad.**

Si existe una divergencia entre `ownerId` y el grafo, prevalece el grafo.

El Motor Nodos debe mantener esta proyección consistente con la relación que la origina.

Los consumidores no deben tratar `ownerId` como una segunda fuente de verdad.

---

# 6. Modelo de Relaciones

## 6.1. Relationship

Una relación representa un vínculo semántico dirigido entre dos Nodos.

| Campo          | Tipo conceptual  | Descripción                      |
| -------------- | ---------------- | --------------------------------- |
| `sourceId`     | Identifier       | Nodo origen.                     |
| `targetId`     | Identifier       | Nodo destino.                    |
| `relationType` | RelationType     | Naturaleza del vínculo.          |
| `context`      | Map / Dictionary | Información contextual opcional. |
| `createdAt`    | Timestamp        | Momento de creación.             |

---

## 6.2. RelationType

Los tipos inicialmente definidos son:

* `CONTAINS`
* `OWNS`
* `CONTROLS`
* `PEER`
* `LOCATED_IN`
* `ASSOCIATED_WITH`

El catálogo puede evolucionar.

Los consumidores deben tolerar tipos desconocidos de acuerdo con las reglas de compatibilidad del contrato.

---

## 6.3. Dirección

Toda relación posee:

* un `sourceId`;
* un `targetId`.

Por tanto, las relaciones son conceptualmente dirigidas.

Una relación inversa no se presume automáticamente.

Por ejemplo:

`A OWNS B`

no implica que exista físicamente otra relación:

`B OWNED_BY A`

salvo que el modelo futuro defina explícitamente dicha relación.

---

## 6.4. Ciclos

El Motor Nodos no prohíbe ciclos en el grafo salvo que una regla específica del tipo de relación o un invariante posterior establezca lo contrario.

La existencia de un ciclo no constituye por sí misma una inconsistencia.

---

# 7. Operaciones Públicas Conceptuales

Las siguientes capacidades forman parte del contrato.

Los nombres concretos de funciones, endpoints, comandos o mensajes pueden variar en la implementación o en el Motor API.

---

## 7.1. Declarar Nodo

### Propósito

Incorporar un nuevo Nodo al ecosistema.

### Entrada conceptual

* `structuralType`
* `manifest` opcional
* información relacional inicial cuando sea necesaria

### Garantías

La operación:

* genera un identificador único;
* establece el `structuralType`;
* establece el estado inicial definido por el ciclo de vida;
* registra `createdAt`;
* respeta todos los invariantes del contrato;
* publica `NODE_CREATED` tras una creación exitosa.

### Restricción

No puede crearse un Nodo que deje al sistema en un estado que viole los invariantes estructurales.

---

# 7.2. Consultar Nodo

### Propósito

Obtener la representación pública de un Nodo.

### Entrada conceptual

`id`

### Garantías

La operación no modifica el Nodo.

La consulta de Nodos archivados deberá respetar la política de consulta definida por la interfaz concreta.

---

# 7.3. Actualizar Manifest

### Propósito

Modificar información declarativa del Nodo.

### Garantías

La operación:

* conserva `id`;
* conserva `structuralType`;
* actualiza `updatedAt`;
* respeta los invariantes;
* publica `NODE_UPDATED` cuando la modificación constituya una transición observable del Nodo.

---

# 7.4. Archivar Nodo

### Propósito

Retirar lógicamente un Nodo de la actividad ordinaria sin destruir su identidad.

### Garantías

* El Nodo conserva su `id`.
* El Nodo conserva su identidad histórica.
* `lifeStatus` pasa a `ARCHIVED`.
* Se publica `NODE_ARCHIVED`.

El archivado no equivale a eliminación física.

---

# 7.5. Restaurar Nodo

### Propósito

Reincorporar un Nodo archivado al ciclo de vida operativo.

### Garantías

* El `id` permanece inmutable.
* El `structuralType` permanece inmutable.
* El Nodo abandona `ARCHIVED`.
* Se establece el estado operativo correspondiente.
* Se publica `NODE_RESTORED`.

---

# 7.6. Vincular Nodos

### Propósito

Crear una relación semántica entre dos Nodos.

### Validaciones mínimas

* `sourceId` debe corresponder a un Nodo existente.
* `targetId` debe corresponder a un Nodo existente.
* La relación debe utilizar un `relationType` válido o tolerado.
* La operación no puede violar ningún invariante.

### Garantías

Una relación creada correctamente:

* queda registrada;
* forma parte del grafo;
* puede ser consultada;
* genera `RELATIONSHIP_ADDED`.

---

# 7.7. Desvincular Nodos

### Propósito

Eliminar una relación existente.

### Garantías

La eliminación:

* debe identificar inequívocamente la relación afectada;
* no puede violar los invariantes;
* actualiza las proyecciones derivadas correspondientes;
* publica `RELATIONSHIP_REMOVED`.

La eliminación de una relación no elimina automáticamente los Nodos que participaban en ella.

---

# 7.8. Consultar Relaciones

### Propósito

Obtener las relaciones asociadas a un Nodo.

La consulta puede considerar:

* relaciones salientes;
* relaciones entrantes;
* ambas direcciones;
* filtrado por tipo;
* paginación cuando sea necesaria.

Esta operación no modifica el grafo.

---

# 7.9. Registrar Heartbeat

### Propósito

Registrar una señal lógica de actividad de un Nodo.

### Efecto

Actualiza:

`lastSeenAt`

con la marca temporal correspondiente.

### Garantías

La operación no representa telemetría física.

Cuando corresponda, publica:

`NODE_HEARTBEAT`

---

# 7.10. Consultar Inactividad

### Propósito

Identificar Nodos cuya última señal lógica de actividad exceda un umbral determinado.

### Resultado conceptual

Para cada Nodo detectado puede informarse:

* `id`;
* `lastSeenAt`;
* estado actual;
* umbral utilizado.

Esta consulta no modifica el Nodo por sí misma.

La detección automática y eventual publicación de `NODE_STALE` constituye una capacidad del motor, pero no convierte la consulta en una mutación del Nodo.

---

# 8. Eventos Públicos

Los eventos constituyen la señal pública de las transiciones relevantes del Motor Nodos.

## 8.1. NODE_CREATED

Indica que un Nodo fue creado exitosamente.

Debe permitir identificar el Nodo creado y conocer su estado resultante.

---

## 8.2. NODE_UPDATED

Indica que se produjo una modificación observable del Nodo.

Debe permitir identificar el Nodo y conocer su estado resultante.

---

## 8.3. NODE_ARCHIVED

Indica que un Nodo fue archivado exitosamente.

El estado resultante debe reflejar:

`lifeStatus = ARCHIVED`

---

## 8.4. NODE_RESTORED

Indica que un Nodo archivado fue restaurado.

El evento debe identificar el Nodo y su estado resultante.

---

## 8.5. RELATIONSHIP_ADDED

Indica que una relación fue creada exitosamente.

Debe identificar:

* `sourceId`;
* `targetId`;
* `relationType`;
* y el contexto de la relación cuando corresponda.

---

## 8.6. RELATIONSHIP_REMOVED

Indica que una relación fue eliminada exitosamente.

Debe identificar suficientemente la relación afectada para que los consumidores puedan reconocer la transición.

---

## 8.7. NODE_HEARTBEAT

Indica que se registró una señal lógica de actividad.

Debe identificar:

* el Nodo;
* el nuevo `lastSeenAt`.

---

## 8.8. NODE_STALE

Indica que un Nodo fue identificado como inactivo respecto de un umbral determinado.

Debe identificar como mínimo:

* `id`;
* `lastSeenAt`;
* umbral utilizado.

La política de repetición, deduplicación y frecuencia de este evento pertenece a la implementación del mecanismo de detección, siempre que preserve la semántica del evento.

---

# 9. Invariantes Fundamentales

Estas reglas constituyen el núcleo del contrato.

Una implementación que no pueda garantizar estas condiciones **no es conforme con el Motor Nodos v1.0.0**.

---

## Invariante 1 — Identidad Única

Cada Nodo posee un `id` único.

No pueden coexistir dos Nodos distintos con el mismo identificador dentro de la misma instancia del CORE.

---

## Invariante 2 — Identidad Inmutable

Una vez creado un Nodo:

* `id` no cambia;
* `structuralType` no cambia.

Ninguna operación pública puede mutarlos.

---

## Invariante 3 — Integridad del Nodo SYSTEM

Cuando exista un Nodo `SYSTEM`, este representa la raíz estructural protegida de la instancia correspondiente.

No puede:

* archivarse mediante operaciones ordinarias;
* eliminarse;
* cambiar de `structuralType`;
* quedar en un estado que viole la estructura fundamental del CORE.

La cardinalidad y reglas exactas del Nodo `SYSTEM` deben mantenerse coherentes con la configuración de instancia del CORE.

---

## Invariante 4 — No Orfandad

Todo Nodo que esté sujeto a la regla de pertenencia estructural debe mantener una relación válida que lo conecte al subgrafo correspondiente.

La creación, modificación o eliminación de relaciones no puede dejar deliberadamente un Nodo en una condición de orfandad prohibida por el modelo.

Esta regla no obliga a que todos los Nodos posean un propietario.

**Pertenencia estructural y propiedad son conceptos diferentes.**

---

## Invariante 5 — Consistencia Referencial

Una relación no puede crearse si sus extremos no corresponden a Nodos válidos para dicha relación.

Por tanto:

`sourceId` → Nodo válido

`targetId` → Nodo válido

deben verificarse antes de aceptar la relación.

---

## Invariante 6 — Grafo como Fuente de Verdad

Las relaciones constituyen la fuente de verdad de la topología.

Toda propiedad derivada de una relación debe poder reconstruirse desde dicha relación.

En particular:

`ownerId`

es una proyección de:

`OWNS`

y nunca una fuente independiente de propiedad.

---

## Invariante 7 — Integridad de Proyecciones

Cuando una operación modifica una relación que genera una propiedad derivada, la proyección correspondiente debe quedar consistente con el grafo resultante.

No se admite una divergencia permanente entre:

**fuente de verdad → proyección**

---

## Invariante 8 — No Eliminación Implícita

Eliminar una relación no implica eliminar automáticamente los Nodos relacionados.

Eliminar o archivar un Nodo tampoco debe producir efectos relacionales implícitos que no estén definidos por el contrato.

Las consecuencias de una operación deben ser explícitas y previsibles.

---

## Invariante 9 — Neutralidad de Dominio

El Motor Nodos no puede imponer reglas de negocio pertenecientes a otros motores.

Su validación debe limitarse a:

* identidad;
* estructura;
* ciclo de vida;
* relaciones;
* invariantes del grafo;
* y responsabilidades explícitamente asignadas a Motor Nodos.

---

## Invariante 10 — Consistencia Transaccional

Una operación que modifique el estado del Motor Nodos debe considerarse exitosa únicamente cuando su transición haya quedado aplicada de forma consistente.

No debe publicarse un evento que indique una transición como exitosa cuando dicha transición no haya sido efectivamente aceptada por el Motor Nodos.

---

# 10. Errores y Rechazo de Operaciones

El contrato no obliga a un formato específico de error.

Sin embargo, toda operación rechazada debe:

1. no producir una mutación inválida;
2. no violar los invariantes;
3. proporcionar suficiente información para que el consumidor pueda comprender la causa del rechazo;
4. no publicar un evento que represente una transición que nunca ocurrió.

Las categorías concretas de error serán definidas por la interfaz pública correspondiente.

---

# 11. Eventos y Consistencia

Los eventos representan hechos ocurridos, no intenciones.

Por ejemplo:

`NODE_CREATED`

significa que el Nodo **fue creado**, no que se intentó crearlo.

Del mismo modo:

`RELATIONSHIP_ADDED`

significa que la relación **fue aceptada y registrada**.

La implementación debe evitar publicar eventos de éxito para operaciones rechazadas.

El mecanismo exacto de entrega, persistencia, reintento y consumo pertenece al **Motor Eventos** y a la infraestructura del CORE.

---

# 12. Compatibilidad y Evolución

Este contrato utiliza Versionado Semántico.

## MAJOR

Incremento de versión cuando exista un cambio incompatible en:

* operaciones;
* modelos públicos;
* invariantes;
* semántica de eventos;
* garantías fundamentales.

Ejemplo:

`1.x.x → 2.0.0`

---

## MINOR

Incremento de versión cuando se agreguen capacidades compatibles.

Ejemplos:

* nuevo tipo de relación;
* nuevo tipo estructural;
* nueva operación;
* nuevo evento compatible.

Ejemplo:

`1.0.0 → 1.1.0`

Los consumidores deben diseñarse para tolerar extensiones compatibles.

---

## PATCH

Correcciones que no modifican el comportamiento contractual.

Ejemplos:

* aclaraciones;
* correcciones de documentación;
* precisión terminológica;
* correcciones editoriales.

Ejemplo:

`1.0.0 → 1.0.1`

---

# 13. Compatibilidad hacia Adelante

Los consumidores no deben romperse ante extensiones compatibles del contrato.

En particular:

* tipos estructurales desconocidos deben poder tolerarse;
* tipos de relación desconocidos deben poder tolerarse;
* nuevos campos no deben interpretarse automáticamente como errores;
* nuevos eventos no deben provocar el fallo del consumidor si este no los conoce.

La compatibilidad concreta de serialización será responsabilidad del Motor API.

---

# 14. Separación entre Contrato, API e Implementación

Este documento define el **comportamiento público y las garantías del Motor Nodos**.

No define:

* nombres obligatorios de clases;
* nombres obligatorios de funciones TypeScript;
* estructura interna de carpetas;
* ORM;
* base de datos;
* consultas SQL;
* transporte HTTP;
* formato interno de persistencia;
* mecanismo de generación de identificadores.

El **Motor API** define cómo este contrato es expuesto externamente.

La **implementación del Motor Nodos** debe cumplir este contrato.

La infraestructura debe permanecer reemplazable mientras preserve las garantías públicas.

---

# 15. Regla de Conformidad

Una implementación se considera conforme con `Motor Nodos v1.0.0` cuando:

1. implementa las capacidades públicas definidas;
2. respeta los modelos y semántica establecidos;
3. preserva todos los invariantes fundamentales;
4. publica los eventos correspondientes a las transiciones exitosas;
5. no introduce responsabilidades pertenecientes a otros motores;
6. mantiene la independencia respecto de una tecnología de infraestructura concreta.

Las pruebas de conformidad deben validar **comportamiento observable**, no detalles internos de implementación.

---

# 16. Regla de Precedencia

En caso de discrepancia entre:

* documentación histórica;
* implementación accidental;
* pruebas incompletas;
* o comportamiento no intencional;

y este contrato aprobado,

**el contrato aprobado constituye la referencia normativa del comportamiento esperado.**

Una implementación que diverja del contrato debe ser considerada:

> **NO CONFORME**

hasta que:

1. se corrija la implementación, o
2. se apruebe formalmente una modificación del contrato.

No se considera válido modificar silenciosamente el contrato para justificar una implementación incorrecta.

---

# 17. Límites de esta Versión

La versión `v1.0.0` no define todavía:

* federación entre instancias;
* namespaces globales;
* Nodos remotos reflejados;
* resolución de identidad entre COREs;
* replicación distribuida;
* políticas avanzadas de ownership;
* semántica de negocio de las relaciones;
* versionado histórico interno;
* autorización;
* credenciales;
* telemetría física.

Estas capacidades podrán incorporarse mediante futuras extensiones del contrato sin alterar el núcleo mientras mantengan compatibilidad.

---

# 18. Cierre

El Motor Nodos constituye la **capa estructural de existencia y relaciones del RegulaPro CORE**.

Su función no es saber qué significa un Nodo para cada negocio.

Su función es garantizar que, dentro del CORE:

> **un Nodo pueda existir, ser identificado, relacionarse, cambiar de estado y emitir señales de actividad sin perder su identidad ni romper las invariantes estructurales del sistema.**

El resto del ecosistema se construye sobre estas garantías.

---

**Contrato Público del Motor Nodos**
**Versión 1.0.0 — DEFINITIVO**

**Fin del documento.**