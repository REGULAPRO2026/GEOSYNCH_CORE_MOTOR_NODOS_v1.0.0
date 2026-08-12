/**
 * Prueba de integración HTTP REAL del puente de composición Nodos → Mapa.
 *
 * No copia la lógica del puente: ejercita el código real levantado por
 * bootstrap({ startHttp: true }), hablando por HTTP contra:
 *   POST /api/v1/nodos/declare
 *   GET  /api/map
 *
 * Requiere Postgres/PostGIS real y dependencias instaladas (pg, ts-node).
 * Uso: ts-node test/validate-nodos-mapa-bridge.ts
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

const DECLARE_URL = 'http://localhost:3002/api/v1/nodos/declare';
const MAP_URL = 'http://localhost:3000/api/map';

interface MapLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

interface MapProjection {
  locations: MapLocation[];
}

async function postDeclareNode(body: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(DECLARE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function getMap(): Promise<MapProjection> {
  const res = await fetch(MAP_URL);
  return (await res.json()) as MapProjection;
}

/** Espera hasta que la proyección del mapa contenga (o no) el id dado. */
async function waitForMapState(
  nodeId: string,
  shouldExist: boolean,
  timeoutMs = 3000
): Promise<MapProjection> {
  const start = Date.now();
  let projection = await getMap();

  while (Date.now() - start < timeoutMs) {
    const exists = projection.locations.some((loc) => loc.id === nodeId);
    if (exists === shouldExist) return projection;
    await new Promise((resolve) => setTimeout(resolve, 100));
    projection = await getMap();
  }

  return projection;
}

async function main() {
  console.log('\n=== VALIDACIÓN PUENTE NODOS → MAPA (HTTP real) ===\n');

  const { runtime, pool, mapServer, apiServer, declareNodeServer, motorNodosService } =
    await bootstrap({ startHttp: true });

  try {
    // ---------- Caso 1: nodo con location ----------
    console.log('\n[Caso 1] Nodo con location\n');

    const nodeId1 = `NODE-BRIDGE-TEST-${Date.now()}`;
    const expectedName1 = 'Casa Puente TEST';
    const expectedLat1 = -33.4372;
    const expectedLng1 = -70.6506;

    const before1 = await getMap();

    const { status: status1, json: body1 } = await postDeclareNode({
      node_id: nodeId1,
      structural_type: 'PLACE',
      owner: 'test',
      provenance: { source: 'test', confidence: 1.0 },
      manifest: { name: expectedName1 },
      initial_relation: {
        source_id: 'NODE-SYSTEM',
        relation_type: 'CONTAINS',
      },
      location: { lat: expectedLat1, lng: expectedLng1 },
    });

    check('Caso 1: HTTP 200', status1 === 200, `status=${status1} body=${JSON.stringify(body1)}`);
    check(
      'Caso 1: el nodo fue creado en la respuesta',
      body1?.data?.node_id === nodeId1
    );
    check(
      'Caso 1: location persistida en la respuesta',
      body1?.data?.location?.lat === expectedLat1 &&
      body1?.data?.location?.lng === expectedLng1
    );

    const projection1 = await waitForMapState(nodeId1, true);
    const loc1 = projection1.locations.find((loc) => loc.id === nodeId1);

    check('Caso 1: LOCATION_CREATED procesado por Motor Mapa (aparece en /api/map)', !!loc1);
    check('Caso 1: id correcto en el mapa', loc1?.id === nodeId1);
    check('Caso 1: name correcto en el mapa', loc1?.name === expectedName1);
    check('Caso 1: latitude correcta en el mapa', loc1?.latitude === expectedLat1);
    check('Caso 1: longitude correcta en el mapa', loc1?.longitude === expectedLng1);
    check(
      'Caso 1: el conteo de ubicaciones aumentó en exactamente 1',
      projection1.locations.length === before1.locations.length + 1
    );

    // ---------- Caso 2: nodo sin location ----------
    console.log('\n[Caso 2] Nodo sin location\n');

    const nodeId2 = `NODE-BRIDGE-TEST-NOLOC-${Date.now()}`;
    const before2 = await getMap();

    const { status: status2, json: body2 } = await postDeclareNode({
      node_id: nodeId2,
      structural_type: 'PLACE',
      owner: 'test',
      provenance: { source: 'test', confidence: 1.0 },
      initial_relation: {
        source_id: 'NODE-SYSTEM',
        relation_type: 'CONTAINS',
      },
    });

    check('Caso 2: HTTP 200', status2 === 200, `status=${status2} body=${JSON.stringify(body2)}`);
    check(
      'Caso 2: el nodo fue creado en la respuesta',
      body2?.data?.node_id === nodeId2
    );

    // No hay evento que esperar (no debería emitirse LOCATION_CREATED);
    // se da un margen breve y se confirma que el id nunca aparece.
    await new Promise((resolve) => setTimeout(resolve, 400));
    const projection2 = await getMap();

    check(
      'Caso 2: el nodo NO aparece como ubicación nueva en el mapa',
      !projection2.locations.some((loc) => loc.id === nodeId2)
    );
    check(
      'Caso 2: el conteo de ubicaciones no cambió',
      projection2.locations.length === before2.locations.length
    );

    // ---------- Caso 3: declaración rechazada por el Core ----------
    console.log('\n[Caso 3] Declaración rechazada por el Core\n');

    const nodeId3 = `NODE-BRIDGE-TEST-REJECTED-${Date.now()}`;
    const before3 = await getMap();

    // Viola una regla real de MotorNodosService: no-SYSTEM requiere
    // initial_relation estructural (CONTAINS|OWNS) para evitar orfandad.
    const { status: status3, json: body3 } = await postDeclareNode({
      node_id: nodeId3,
      structural_type: 'PLACE',
      owner: 'test',
      provenance: { source: 'test', confidence: 1.0 },
      location: { lat: -33.0, lng: -70.0 },
    });

    check('Caso 3: HTTP de error', status3 >= 400, `status=${status3} body=${JSON.stringify(body3)}`);
    check('Caso 3: la respuesta indica error', body3?.status === 'error');

    const nodeAfterReject = await motorNodosService.getNode(nodeId3);
    check('Caso 3: el nodo NO fue creado', nodeAfterReject === null);

    await new Promise((resolve) => setTimeout(resolve, 400));
    const projection3 = await getMap();

    check(
      'Caso 3: no se emitió LOCATION_CREATED (el nodo no aparece en el mapa)',
      !projection3.locations.some((loc) => loc.id === nodeId3)
    );
    check(
      'Caso 3: el número de ubicaciones del mapa no aumentó',
      projection3.locations.length === before3.locations.length
    );

    console.log(`\n${passed} pasadas, ${failed} fallidas.`);
  } finally {
    await new Promise<void>((resolve) => (declareNodeServer ? declareNodeServer.close(() => resolve()) : resolve()));
    await new Promise<void>((resolve) => (mapServer ? mapServer.close(() => resolve()) : resolve()));
    await new Promise<void>((resolve) => (apiServer ? apiServer.close(() => resolve()) : resolve()));
    await runtime.stop();
    await pool.end();
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\n[Test] FALLÓ:', err);
  process.exit(1);
});
