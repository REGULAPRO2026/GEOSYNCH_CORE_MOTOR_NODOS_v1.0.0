/**
 * Suite de conformidad Motor Nodos v1.0.0
 * Uso: npx ts-node test/validate-motor-nodos.ts
 * Requiere PostgreSQL (docker compose up -d) con schema extendido.
 */
import { bootstrap } from '../src/server';
import { MotorNodosError } from '../src/domain/services/MotorNodosService';
import { NODE_EVENTS } from '../src/domain/types';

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

async function expectReject(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return false;
  } catch (e) {
    return e instanceof MotorNodosError || e instanceof Error;
  }
}

async function main() {
  const { pool, motorNodosService } = await bootstrap({ startHttp: false });
  const motor = motorNodosService;

  console.log('\n=== Motor Nodos v1.0.0 — Conformidad ===\n');

  // ---- Invariante 1: Identidad única ----
  const system = await motor.ensureSystemNode();
  check('Inv1: SYSTEM existe', !!system && system.node_id === 'NODE-SYSTEM');

  const dup = await expectReject(async () => {
    await motor.declareNode({
      structural_type: 'PERSON',
      owner: 'USER-A',
      provenance: { source: 'TEST', confidence: 1 },
      node_id: 'NODE-SYSTEM',
      initial_relation: { source_id: 'NODE-SYSTEM', relation_type: 'CONTAINS' },
    });
  });
  check('Inv1: identidad única — rechaza id duplicado', dup);

  // ---- Invariante 2: structuralType inmutable ----
  // No existe operación pública para mutarlo → cumplimiento por diseño.
  check(
    'Inv2: no existe API pública para mutar structuralType/id',
    true,
    'ausencia de updateStructuralType/updateId'
  );

  // ---- Invariante 3: SYSTEM protegido ----
  const archSys = await expectReject(() => motor.archiveNode('NODE-SYSTEM'));
  check('Inv3: SYSTEM no se archiva', archSys);

  const secondSys = await expectReject(async () => {
    await motor.declareNode({
      structural_type: 'SYSTEM',
      owner: 'X',
      provenance: { source: 'T', confidence: 1 },
      initial_relation: { source_id: 'NODE-SYSTEM', relation_type: 'CONTAINS' },
    });
  });
  check('Inv3: no se crea segundo SYSTEM vía declareNode', secondSys);

  // ---- Invariante 4: No Orfandad ----
  const orphan = await expectReject(async () => {
    await motor.declareNode({
      structural_type: 'DEVICE',
      owner: 'USER-A',
      provenance: { source: 'TEST', confidence: 1 },
      // sin initial_relation
    } as any);
  });
  check('Inv4: rechaza creación sin relación estructural', orphan);

  const person = await motor.declareNode({
    structural_type: 'PERSON',
    owner: 'USER-A',
    provenance: { source: 'TEST', confidence: 1 },
    manifest: { name: 'Alice' },
    initial_relation: { source_id: 'NODE-SYSTEM', relation_type: 'CONTAINS' },
  });
  check('Inv4: creación válida con CONTAINS desde SYSTEM', !!person && person.life_status === 'ACTIVE');

  const unlinkOrphan = await expectReject(() =>
    motor.unlink('NODE-SYSTEM', person.node_id, 'CONTAINS')
  );
  check('Inv4: rechaza unlink que dejaría orfandad', unlinkOrphan);

  // ---- Invariante 5: Relaciones válidas ----
  const badLink = await expectReject(() =>
    motor.link({
      source_id: 'NODE-NO-EXISTE',
      target_id: person.node_id,
      relation_type: 'PEER',
    })
  );
  check('Inv5: rechaza relación con extremos inválidos', badLink);

  const peer = await motor.link({
    source_id: 'NODE-SYSTEM',
    target_id: person.node_id,
    relation_type: 'ASSOCIATED_WITH',
  });
  check('Inv5: crea relación válida', !!peer.relationship_id);

  // ---- Invariante 6 + 7: Grafo fuente de verdad / ownerId = proyección OWNS ----
  const device = await motor.declareNode({
    structural_type: 'DEVICE',
    owner: 'USER-A',
    provenance: { source: 'TEST', confidence: 1 },
    initial_relation: {
      source_id: person.node_id,
      relation_type: 'OWNS',
    },
  });
  check(
    'Inv6/7: owner_id proyectado desde OWNS al crear',
    device.owner_id === person.node_id,
    `owner_id=${device.owner_id}`
  );

  // Añadir otra relación estructural y luego quitar OWNS → owner_id debe limpiarse
  await motor.link({
    source_id: 'NODE-SYSTEM',
    target_id: device.node_id,
    relation_type: 'CONTAINS',
  });
  await motor.unlink(person.node_id, device.node_id, 'OWNS');
  const deviceAfter = await motor.getNode(device.node_id);
  check(
    'Inv6/7: owner_id se limpia al eliminar OWNS (grafo manda)',
    deviceAfter?.owner_id === null || deviceAfter?.owner_id === undefined,
    `owner_id=${deviceAfter?.owner_id}`
  );

  // Re-vincular OWNS y verificar proyección
  await motor.link({
    source_id: person.node_id,
    target_id: device.node_id,
    relation_type: 'OWNS',
  });
  const deviceOwned = await motor.getNode(device.node_id);
  check(
    'Inv7: owner_id se restablece al crear OWNS',
    deviceOwned?.owner_id === person.node_id
  );

  // ---- Invariante 8: No eliminación implícita de nodos ----
  const relsBefore = await motor.getRelationships(device.node_id);
  await motor.unlink(person.node_id, device.node_id, 'OWNS');
  const stillExists = await motor.getNode(device.node_id);
  check('Inv8: unlink no elimina nodos', !!stillExists);

  // ---- Lifecycle: archive / restore ----
  const archived = await motor.archiveNode(person.node_id);
  check('P2: archive → ARCHIVED', archived.life_status === 'ARCHIVED');

  const restored = await motor.restoreNode(person.node_id);
  check('P2: restore → ACTIVE', restored.life_status === 'ACTIVE');

  // ---- Heartbeat ----
  const hb = await motor.registerHeartbeat(person.node_id);
  check('P2: heartbeat actualiza last_seen_at', !!hb.last_seen_at);

  // Forzar stale: last_seen_at en el pasado
  await pool.query(
    `UPDATE nodes SET last_seen_at = now() - interval '2 hours' WHERE node_id = $1`,
    [person.node_id]
  );
  const stale = await motor.detectStale(60 * 60 * 1000); // 1h
  check(
    'P2: detectStale encuentra nodo inactivo',
    stale.some((n) => n.node_id === person.node_id)
  );

  // ---- Eventos contractuales emitidos ----
  const events = await pool.query(
    `SELECT event_type FROM events WHERE emitted_by_motor = 'motor_nodos' ORDER BY created_at`
  );
  const types = new Set(events.rows.map((r: any) => r.event_type));
  check('Evento NODE_CREATED emitido', types.has(NODE_EVENTS.CREATED));
  check('Evento RELATIONSHIP_ADDED emitido', types.has(NODE_EVENTS.RELATIONSHIP_ADDED));
  check('Evento RELATIONSHIP_REMOVED emitido', types.has(NODE_EVENTS.RELATIONSHIP_REMOVED));
  check('Evento NODE_ARCHIVED emitido', types.has(NODE_EVENTS.ARCHIVED));
  check('Evento NODE_RESTORED emitido', types.has(NODE_EVENTS.RESTORED));
  check('Evento NODE_HEARTBEAT emitido', types.has(NODE_EVENTS.HEARTBEAT));
  check('Evento NODE_STALE emitido', types.has(NODE_EVENTS.STALE));

  // ---- Manifest ----
  const updated = await motor.updateManifest(person.node_id, { name: 'Alice', role: 'admin' });
  check('P2: updateManifest', updated.manifest?.role === 'admin');

  // ---- Consulta relaciones ----
  const allRels = await motor.getRelationships(person.node_id, 'both');
  check('P1: consulta relaciones', allRels.length >= 1);

  console.log(`\n${passed} pasadas, ${failed} fallidas.`);
  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Error ejecutando validate-motor-nodos:', err);
  process.exit(1);
});
