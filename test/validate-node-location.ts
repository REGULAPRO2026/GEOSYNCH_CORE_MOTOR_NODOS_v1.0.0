/**
 * Prueba dirigida a la Misión Quirúrgica 1, puntos 2 y 3:
 *
 * - los valores de location viajan parametrizados (no interpolados) al insertar;
 * - location se conserva íntegra entre insert() y lectura desde Postgres.
 *
 * Requiere Postgres real (usa bootstrap(), igual que validate-backbone.ts).
 * Uso: ts-node test/validate-node-location.ts
 */

import { bootstrap } from '../src/server';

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

  const pluginRegistry = (runtime as any).pluginRegistry;
  const context = pluginRegistry['buildContextFor']('motor_contador');

  const nodeId = `NODE-LOCATION-TEST-${Date.now()}`;
  const expected = { lat: -33.4489, lng: -70.6693 }; // Santiago, CL

  await context.registerNode(
    {
      node_id: nodeId,
      node_type: 'COUNTER',
      owner: 'test',
      provenance: {
        source: 'test',
        confidence: 1.0,
      },
      location: expected,
    },
    'motor_contador'
  );

  // Verificación directa en Postgres.
  // Se usa location::geometry porque la columna location
  // está almacenada como geography.
  const row = await pool.query(
    `
    SELECT
      node_id,
      location,
      ST_Y(location::geometry) AS lat,
      ST_X(location::geometry) AS lng
    FROM nodes
    WHERE node_id = $1
    `,
    [nodeId]
  );

  check(
    'El nodo se insertó correctamente (sin errores de SQL/tipos)',
    row.rowCount === 1
  );

  const storedLocation = row.rows[0]?.location;
  const storedLat = row.rows[0]?.lat;
  const storedLng = row.rows[0]?.lng;

  check(
    'location está presente después de la lectura desde Postgres',
    storedLocation !== null && storedLocation !== undefined
  );

  check(
    'lat/lng coinciden exactamente con lo insertado',
    Number(storedLat) === expected.lat &&
      Number(storedLng) === expected.lng,
    `esperado=${JSON.stringify(expected)} obtenido=${JSON.stringify({
      lat: storedLat,
      lng: storedLng,
    })}`
  );

  // Nodo sin location: debe insertarse correctamente
  // y mantener location NULL.
  const nodeIdSinUbicacion = `NODE-NO-LOCATION-TEST-${Date.now()}`;

  await context.registerNode(
    {
      node_id: nodeIdSinUbicacion,
      node_type: 'COUNTER',
      owner: 'test',
      provenance: {
        source: 'test',
        confidence: 1.0,
      },
    },
    'motor_contador'
  );

  const rowSinUbicacion = await pool.query(
    'SELECT node_id, location FROM nodes WHERE node_id = $1',
    [nodeIdSinUbicacion]
  );

  check(
    'Nodo sin location se insertó correctamente',
    rowSinUbicacion.rowCount === 1
  );

  check(
    'Nodo sin location conserva location NULL',
    rowSinUbicacion.rows[0]?.location === null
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