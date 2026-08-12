\# GEOSYNCH — REGLAS DE EVOLUCIÓN



\*\*Versión:\*\* 1.0.0

\*\*Estado:\*\* Vigente

\*\*Aplicación:\*\* Todo desarrollo futuro de GEOSYNCH

\*\*Prioridad:\*\* Obligatoria



\---



\## 1. PROPÓSITO



Este documento establece las reglas que deben respetarse al evolucionar GEOSYNCH.



Su objetivo es evitar:



\- refactorizaciones innecesarias;

\- duplicación de capacidades;

\- creación arbitraria de nuevos motores;

\- modificación accidental de componentes certificados;

\- incorporación de lógica de dominio fuera del Core;

\- soluciones más complejas que el problema que resuelven.



GEOSYNCH debe evolucionar mediante cambios:



\- mínimos;

\- controlados;

\- reversibles;

\- verificables.



\---



\## 2. AUTORIDAD



Ante cualquier contradicción, respetar el siguiente orden:



1\. Código real del repositorio.

2\. Contratos públicos vigentes.

3\. Tests de conformidad existentes.

4\. Documentación técnica vigente.

5\. Propuestas, prompts, auditorías o recomendaciones externas.



Una IA NO puede asumir que una recomendación externa tiene autoridad sobre el código.



\---



\## 3. PRINCIPIO FUNDAMENTAL



> \*\*MENOS ES MÁS.\*\*



Antes de crear una nueva pieza:



1\. verificar si la capacidad ya existe;

2\. verificar si puede reutilizarse una capacidad existente;

3\. verificar si puede resolverse mediante composición;

4\. verificar si realmente requiere código nuevo.



No crear código nuevo simplemente porque hacerlo sea conveniente.



\---



\## 4. NO CREAR MOTORES POR CAPACIDAD



Una nueva funcionalidad NO implica automáticamente un nuevo motor.



Ejemplos:



```text

Búsqueda       ≠ Motor Búsqueda

Explorer       ≠ Motor Explorer

UI             ≠ Motor UI

Eventos        ≠ Motor Eventos

Ventanas       ≠ Motor Ventanas

Filtros        ≠ Motor Filtros

```



Antes de crear un motor debe demostrarse que:



\- existe una responsabilidad autónoma;

\- existe una frontera arquitectónica real;

\- la responsabilidad no pertenece a un componente existente;

\- la composición no resuelve el problema.



Si no se cumple lo anterior:



\*\*NO crear un motor.\*\*



\---



\## 5. COMPONENTES CONGELADOS



Los siguientes componentes son considerados congelados mientras no exista autorización explícita:



\- Motor Nodos v1.0.0

\- Contrato Público Motor Nodos v1.0.0

\- Especificación Arquitectónica Motor Nodos v1.0.0

\- MotorNodosService

\- NodeIdentityService

\- PermissionEngine

\- EventChainService

\- ProjectionEngine

\- PluginRegistry

\- Runtime

\- CoreContext

\- Puertos de dominio

\- Repositorios PostgreSQL/PostGIS

\- Schema existente

\- Motor Mapa v1.0.0

\- Motor API v1.0.0

\- Tests de conformidad existentes



Una IA puede:



\- inspeccionarlos;

\- auditarlos;

\- documentar observaciones;

\- proponer mejoras.



Pero NO puede modificarlos automáticamente.



\---



\## 6. REGLA DE DETENCIÓN



Si una solución requiere modificar un componente congelado:



\*\*DETENERSE.\*\*



La IA debe informar:



\- qué archivo/componente necesita modificar;

\- qué cambio propone;

\- por qué considera necesario el cambio;

\- qué alternativa mínima existe;

\- qué riesgo tiene;

\- si el cambio es bloqueante o solamente conveniente.



Debe esperar autorización explícita antes de modificarlo.



\---



\## 7. OBSERVACIÓN ≠ AUTORIZACIÓN



Una IA puede detectar:



\- contradicciones;

\- deuda técnica;

\- riesgos;

\- bugs potenciales;

\- mejoras posibles;

\- divergencias documentación/código.



Eso NO significa que deba corregirlos.



Debe distinguir explícitamente:



\- HECHO OBSERVADO

\- RIESGO

\- RECOMENDACIÓN

\- CAMBIO NECESARIO

\- CAMBIO AUTORIZADO



Una recomendación nunca debe interpretarse como autorización.



\---



\## 8. NO REFACTORIZAR POR ESTÉTICA



No modificar código únicamente para:



\- hacerlo "más limpio";

\- cambiar nombres;

\- reorganizar carpetas;

\- introducir patrones;

\- adoptar una arquitectura de moda;

\- reemplazar una implementación funcional;

\- reducir supuesta deuda técnica no relacionada con la tarea.



Si funciona y cumple el contrato:



\*\*dejarlo quieto.\*\*



\---



\## 9. REUTILIZAR ANTES DE EXTENDER



Orden obligatorio para resolver una necesidad:



1\. Reutilizar

2\. Componer

3\. Adaptar

4\. Extender

5\. Crear algo nuevo



Crear una nueva pieza es la última opción.



\---



\## 10. NO DUPLICAR AUTORIDAD



GEOSYNCH debe mantener una única fuente de verdad para cada responsabilidad.



No crear:



\- segunda base de datos;

\- segunda identidad;

\- segundo EventBus;

\- segundo sistema de permisos;

\- segunda cadena de eventos;

\- segunda implementación de invariantes;

\- segunda fuente de nodos.



Si una capacidad ya pertenece al Core:



los componentes externos deben consumirla.



No reproducirla.



\---



\## 11. LA LÓGICA DE DOMINIO PERTENECE AL CORE



Las capas externas pueden:



\- presentar información;

\- solicitar operaciones;

\- adaptar protocolos;

\- traducir HTTP;

\- gestionar estado visual;

\- componer capacidades existentes.



No pueden apropiarse de reglas del dominio.



Por ejemplo, una UI no debe implementar:



\- No-Orfandad;

\- ownership;

\- provenance;

\- lifecycle;

\- permisos;

\- Event Sourcing;

\- hash chain;

\- reglas de relaciones.



Debe solicitar la operación al Core y aceptar su decisión.



\---



\## 12. FRONTEND Y CAPAS DE EXPERIENCIA



Una capa de experiencia:



```text

PRESENTA

&#x20;  ↓

SOLICITA

&#x20;  ↓

CORE

```



No:



```text

PRESENTA

&#x20;  ↓

REIMPLEMENTA

&#x20;  ↓

CORE

```



El frontend no debe:



\- acceder directamente a PostgreSQL;

\- acceder directamente a PostGIS;

\- duplicar repositorios;

\- duplicar reglas de dominio;

\- crear persistencia paralela para datos que pertenecen al Core.



\---



\## 13. NO INVENTAR CAPACIDADES



Una IA no debe asumir que existe:



\- un endpoint;

\- un método;

\- un tipo;

\- un evento;

\- un repositorio;

\- una capacidad;

\- un contrato.



Debe inspeccionar primero.



Regla:



\*\*Código real antes que memoria, suposición o patrón conocido.\*\*



\---



\## 14. INSPECCIÓN ANTES DE IMPLEMENTACIÓN



Antes de modificar código:



\- inspeccionar estructura del repositorio;

\- localizar componentes relacionados;

\- leer sus interfaces reales;

\- verificar contratos;

\- verificar tests;

\- determinar la modificación mínima.



No comenzar implementando basándose únicamente en una descripción textual.



\---



\## 15. NO CREAR DATOS FALSOS



Los experimentos y UIs deben distinguir entre:



\- DATOS REALES

\- DATOS DE PRUEBA

\- DATOS SIMULADOS



Nunca presentar datos simulados como datos reales.



Si una capacidad no existe:



\*\*CAPACIDAD NO DISPONIBLE\*\*



es preferible a inventar una implementación.



\---



\## 16. CAMBIOS MÍNIMOS



Toda tarea debe buscar:



\- mínimo número de archivos

\- mínimo número de líneas

\- mínimo número de dependencias

\- mínimo número de conceptos nuevos



No realizar reorganizaciones globales para resolver problemas locales.



\---



\## 17. COMPATIBILIDAD



Una nueva funcionalidad no debe romper capacidades existentes.



Antes de finalizar:



```text

tests existentes

&#x20;     ↓

DEBEN CONTINUAR PASANDO

```



Si un test falla:



\- no modificar el test para hacerlo pasar;

\- investigar la causa;

\- determinar si el cambio realmente requiere modificar el comportamiento existente.



\---



\## 18. TESTS COMO PROTECCIÓN



Los tests existentes representan comportamiento que ya funciona.



Por lo tanto:



Un test que pasa es una protección contra regresiones, no un obstáculo para la nueva funcionalidad.



No eliminar ni debilitar tests para facilitar una implementación.



\---



\## 19. DOCUMENTACIÓN



No crear documentación duplicada.



Antes de crear un documento:



\- buscar documentación existente;

\- determinar si puede actualizarse;

\- evitar crear otra fuente de verdad.



La documentación debe reflejar el código real.



Si existe contradicción:



```text

CÓDIGO REAL

&#x20;   ↓

se reporta la divergencia

&#x20;   ↓

se decide posteriormente si corregir

```



No modificar código únicamente para hacer coincidir documentación sin autorización.



\---



\## 20. EXPERIMENTOS



Los experimentos deben ser:



\- aislados;

\- reversibles;

\- pequeños;

\- claramente identificados.



Un experimento no debe contaminar el Core con:



\- dependencias innecesarias;

\- tablas temporales;

\- APIs paralelas;

\- lógica duplicada;

\- motores experimentales.



Cuando sea posible:



```text

EXPERIMENTO

&#x20;    ↓

&#x20; consume

&#x20;    ↓

CORE EXISTENTE

```



y no al revés.



\---



\## 21. CONTROL DE CAMBIOS



Cada tarea debe producir:



\*\*Archivos creados\*\*



Lista exacta.



\*\*Archivos modificados\*\*



Lista exacta.



\*\*Componentes congelados modificados\*\*



Debe indicarse explícitamente.



\*\*Tests ejecutados\*\*



Lista + resultado.



\*\*Capacidades implementadas\*\*



Solo las realmente implementadas.



\*\*Capacidades pendientes\*\*



Solo las realmente pendientes.



\*\*Riesgos\*\*



Solo riesgos reales identificados.



\---



\## 22. GIT



No trabajar acumulando cambios indefinidamente.



Después de alcanzar un estado:



\- funcional;

\- probado;

\- coherente;



crear un commit.



El commit debe representar una unidad lógica de trabajo.



Preferir:



```text

cambios pequeños

&#x20;    ↓

&#x20;   test

&#x20;    ↓

&#x20;  commit

```



sobre:



```text

cambios enormes

&#x20;    ↓

difícil diagnóstico

```



\---



\## 23. IA COMO COLABORADOR



Las IAs que trabajen sobre GEOSYNCH deben comportarse como:



\- AUDITOR

\- ARQUITECTO ASISTENTE

\- IMPLEMENTADOR CONTROLADO



No como:



\- DUEÑO DE LA ARQUITECTURA



La IA propone.



El proyecto decide.



\---



\## 24. ORDEN DE PRIORIDAD



Cuando una tarea tenga varias soluciones posibles, priorizar:



1\. solución existente;

2\. solución más pequeña;

3\. solución más reversible;

4\. solución con menos dependencias;

5\. solución que modifique menos componentes;

6\. solución más fácil de probar;

7\. solución más fácil de eliminar.



La sofisticación NO es un objetivo.



\---



\## 25. REGLA DE ORO



Antes de agregar algo, responder:



\*\*¿Realmente necesitamos esto para resolver la tarea actual?\*\*



Si la respuesta es:



\- \*\*NO\*\* → no se construye.

\- \*\*QUIZÁS\*\* → no se construye todavía.

\- \*\*SÍ\*\* → demostrar por qué y construir la solución mínima.



\---



\## 26. PRINCIPIO FINAL



GEOSYNCH debe crecer como una columna vertebral, no como una acumulación de funcionalidades.



Cada nueva capacidad debe:



```text

respetar

&#x20;   ↓

reutilizar

&#x20;   ↓

componer

&#x20;   ↓

extender cuando sea necesario

```



y solo excepcionalmente:



crear algo nuevo



La arquitectura existente no es un punto de partida para que cada IA diseñe su propia versión.



Es el sistema sobre el cual debe trabajar.



\---



\## REGLA FINAL



NO CAMBIES LO QUE NO NECESITAS CAMBIAR.



NO CREES LO QUE NO NECESITAS CREAR.



NO CORRIJAS LO QUE NO TE HAN PEDIDO CORREGIR.



NO ROMPAS LO QUE YA FUNCIONA.



Y SI PARA AVANZAR NECESITAS TOCAR UNA PIEZA CONGELADA: DETENTE Y PREGUNTA.



\*\*GEOSYNCH — Evolución controlada.\*\*



\*\*MENOS ES MÁS.\*\*

