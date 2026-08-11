/**
 * Prueba dirigida al defecto de la Misión Quirúrgica 1, punto 1:
 * el previous_hash del segundo evento de un mismo Motor debe coincidir
 * con el event_hash REAL del evento anterior (no con su event_id).
 *
 * No depende de Postgres: usa adaptadores en memoria de los mismos
 * puertos de dominio, igual que test/validate-motor-mapa.ts.
 *
 * Uso: ts-node test/validate-hash-chain.ts
 */
import { EventChainService } from '../src/domain/services/EventChainService';
import { NodeIdentityService } from '../src/domain/services/NodeIdentityService';
import { PermissionEngine } from '../src/domain/services/PermissionEngine';
import { PluginRegistry } from '../src/application/PluginRegistry';
import { NodeRepository } from '../src/domain/ports/NodeRepository';
import { EventRepository } from '../src/domain/ports/EventRepository';
import { EventNotifier } from '../src/domain/ports/EventNotifier';
import { PermissionRepository } from '../src/domain/ports/PermissionRepository';
import { PluginRegistryRepository } from '../src/domain/ports/PluginRegistryRepository';
import {
  CanonicalEvent,
  StoredCanonicalEvent,
  StoredNode,
  MotorManifest,
  PluginStatus,
  PermissionDecision,
  PermissionRequest,
  PermissionGrant,
  CoreContext,
  MotorPlugin,
} from '../src/domain/types';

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

// ---------- Adaptadores en memoria ----------

class InMemoryNodeRepository implements NodeRepository {
  private nodes = new Map<string, StoredNode>();
  async existsById(nodeId: string) { return this.nodes.has(nodeId); }
  async insert(node: StoredNode) { this.nodes.set(node.node_id, node); }
  async findById(nodeId: string) { return this.nodes.get(nodeId) ?? null; }
  async updateProjection(nodeId: string, newProjection: Record<string, unknown>, newVersion: number, expectedVersion: number) {
    const node = this.nodes.get(nodeId);
    if (!node || node.version !== expectedVersion) return false;
    this.nodes.set(nodeId, { ...node, current_projection: newProjection, version: newVersion });
    return true;
  }
}

class InMemoryEventRepository implements EventRepository {
  public stored: StoredCanonicalEvent[] = [];
  async append(event: StoredCanonicalEvent) { this.stored.push(event); }
  async findBySourceNode(nodeId: string) { return this.stored.filter(e => e.source_node === nodeId); }
}

class InMemoryEventNotifier implements EventNotifier {
  subscribe(_id: string, _handler: (event: CanonicalEvent) => Promise<void>) {}
  unsubscribe(_id: string) {}
}

class InMemoryPermissionRepository implements PermissionRepository {
  async findActiveGrant(_req: PermissionRequest): Promise<PermissionGrant | null> {
    return { permission_id: 'PERM-TEST-ALL-GRANTED' }; // todo permitido para esta prueba puntual
  }
  async logDecision(_req: PermissionRequest, _decision: PermissionDecision) {}
}

class InMemoryPluginRegistryRepository implements PluginRegistryRepository {
  async upsertRegistration(_manifest: MotorManifest) {}
  async setStatus(_motorId: string, _status: PluginStatus) {}
  async markUnregistered(_motorId: string) {}
}

// ---------- Motor mínimo solo para poder llamar CoreContext.emitEvent dos veces ----------

class MotorPruebaCadena implements MotorPlugin {
  manifest: MotorManifest = {
    motor_id: 'motor-prueba-cadena',
    version: '1.0.0',
    nodes_recognized: ['TEST'],
    events_emitted: ['TEST_EVENT'],
    events_subscribed: [],
  };
  private core: CoreContext | null = null;
  async onRegister(core: CoreContext) { this.core = core; }
  async onEvent(_event: CanonicalEvent) {}
  async healthCheck(): Promise<{ status: PluginStatus; detail?: string }> {
    return { status: 'ACTIVE' };
  }
  async onUnregister() {}

  async emitTestEvent(sourceNode: string): Promise<CanonicalEvent> {
    if (!this.core) throw new Error('Motor no registrado');
    return this.core.emitEvent({
      type: 'TEST_EVENT',
      source_node: sourceNode,
      payload: {},
      provenance: { source: 'motor-prueba-cadena', confidence: 1.0 },
      emitted_by_motor: this.manifest.motor_id,
    });
  }
}

async function main() {
  console.log('\n=== VALIDACIÓN: cadena de hash de eventos (Ley 5) ===\n');

  const nodeRepository = new InMemoryNodeRepository();
  const eventRepository = new InMemoryEventRepository();
  const eventNotifier = new InMemoryEventNotifier();

  const nodeIdentityService = new NodeIdentityService(nodeRepository);
  const eventChainService = new EventChainService(eventRepository);
  const permissionEngine = new PermissionEngine(new InMemoryPermissionRepository());

  const pluginRegistry = new PluginRegistry(
    nodeIdentityService,
    eventChainService,
    permissionEngine,
    new InMemoryPluginRegistryRepository(),
    eventNotifier
  );

  const motor = new MotorPruebaCadena();
  await pluginRegistry.register(motor);

  const context = (pluginRegistry as any)['buildContextFor']('motor-prueba-cadena') as CoreContext;
  await context.registerNode(
    { node_id: 'NODE-CADENA-1', node_type: 'TEST', owner: 'test', provenance: { source: 'test', confidence: 1.0 } },
    'motor-prueba-cadena'
  );

  // 1. Emitir primer evento y obtener su event_hash real (leído del repositorio,
  //    porque CoreContext.emitEvent devuelve deliberadamente la forma pública sin hash).
  await motor.emitTestEvent('NODE-CADENA-1');
  const stored = eventRepository.stored;
  check('Se registró el primer evento', stored.length === 1);
  const firstEventHash = stored[0]?.event_hash;
  check('El primer evento tiene event_hash', typeof firstEventHash === 'string' && firstEventHash.length > 0);

  // 2. Emitir un segundo evento del MISMO motor.
  await motor.emitTestEvent('NODE-CADENA-1');
  check('Se registró el segundo evento', stored.length === 2);
  const secondEventPreviousHash = stored[1]?.previous_hash;

  // 3. El previous_hash del segundo debe ser EXACTAMENTE el event_hash del primero,
  //    no su event_id.
  check(
    'previous_hash del evento 2 == event_hash real del evento 1',
    secondEventPreviousHash === firstEventHash,
    `previous_hash=${secondEventPreviousHash} vs event_hash real=${firstEventHash} vs event_id=${stored[0]?.event_id}`
  );
  check(
    'previous_hash del evento 2 NO es el event_id del evento 1 (defecto original)',
    secondEventPreviousHash !== stored[0]?.event_id
  );

  console.log(`\n${passed} pasadas, ${failed} fallidas.`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\nError ejecutando validación:', err);
  process.exit(1);
});
