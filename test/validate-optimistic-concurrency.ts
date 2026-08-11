/**
 * Prueba dirigida a la Misión Quirúrgica 1, punto 4:
 * bloqueo optimista en updateProjection().
 *
 * Simula un caso de "lost update":
 * dos escrituras parten de la misma versión 1.
 * La primera avanza a versión 2.
 * La segunda, usando todavía expectedVersion=1,
 * debe ser rechazada y no sobrescribir la primera.
 *
 * Requiere Postgres real (usa bootstrap(), igual que validate-backbone.ts).
 * Uso: ts-node test/validate-optimistic-concurrency.ts
 */

import { bootstrap } from '../src/server';
import { PostgresNodeRepository } from '../src/infrastructure/postgres/PostgresNodeRepository';

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail?: string) {
  if (ok) {
    passed++;
    console.log(`✅ ${label}`);
  } else {
    failed++;
    console.log(`❌ ${label}${detail ? ' — ' + detail : ''}`);
  }
}

async function main() {
  const { runtime, pool } = await bootstrap();

  const nodeRepository = new PostgresNodeRepository(pool);

  const pluginRegistry = (runtime as any).pluginRegistry;

  // Usamos el actor que ya posee permisos en el entorno de validación.
  const context = pluginRegistry['buildContextFor']('motor_contador');

  const nodeId = `NODE-CONCURRENCY-TEST-${Date.now()}`;

  await context.registerNode(
    {
      node_id: nodeId,
      node_type: 'COUNTER',
      owner: 'test',
      provenance: {
        source: 'test',
        confidence: 1.0,
      },
    },
    'motor_contador'
  );

  // Ambas escrituras fueron calculadas originalmente
  // sobre la versión 1.
  const expectedVersion = 1;

  // Escritura A:
  // versión 1 -> versión 2.
  const appliedA = await nodeRepository.updateProjection(
    nodeId,
    { writer: 'A' },
    2,
    expectedVersion
  );

  check(
    'Escritura A (primera, con versión vigente) se aplica',
    appliedA === true
  );

  // Escritura B:
  // sigue creyendo que la versión actual es 1.
  // Debe ser rechazada porque A ya avanzó el nodo a versión 2.
  const appliedB = await nodeRepository.updateProjection(
    nodeId,
    { writer: 'B' },
    2,
    expectedVersion
  );

  check(
    'Escritura B (versión ya obsoleta) NO se aplica',
    appliedB === false
  );

  // Verificación directa en Postgres.
  const finalRow = await pool.query(
    'SELECT version, current_projection FROM nodes WHERE node_id = $1',
    [nodeId]
  );

  const finalProjection = finalRow.rows[0]?.current_projection;

  check(
    'El estado final conserva la escritura de A, no fue sobrescrito por B',
    finalProjection?.writer === 'A',
    `current_projection=${JSON.stringify(finalProjection)}`
  );

  check(
    'La versión final es 2 (un solo avance aplicado, no dos)',
    finalRow.rows[0]?.version === 2
  );

  console.log(`\n${passed} pasadas, ${failed} fallidas.`);

  await runtime.stop();
  await pool.end();

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\nError ejecutando validación:', err);
  process.exit(1);
});