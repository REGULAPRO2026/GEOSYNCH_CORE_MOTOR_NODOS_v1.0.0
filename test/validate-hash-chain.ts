/**
 * Prueba dirigida al defecto de la Misión Quirúrgica 1, punto 1:
 * el previous_hash del segundo evento de un mismo Motor debe coincidir
 * con el event_hash REAL del evento anterior (no con su event_id).
 *
 * No depende de Postgres: usa adaptadores en memoria de los mismos
 * puertos de dominio, igual que las demás pruebas de validación.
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
  LifeStatus,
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

// ============================================================
// Adaptadores en memoria
// ============================================================

/**
 * Implementación en memoria del puerto NodeRepository.
 *
 * IMPORTANTE:
 * Este adaptador implementa TODO el contrato actual de NodeRepository,
 * incluyendo las operaciones añadidas por Motor Nodos v1.0.0.
 *
 * No modifica el contrato real ni la infraestructura PostgreSQL.
 */
class InMemoryNodeRepository implements NodeRepository {
  private nodes = new Map<string, StoredNode>();

  async existsById(nodeId: string): Promise<boolean> {
    return this.nodes.has(nodeId);
  }

  async insert(node: StoredNode): Promise<void> {
    this.nodes.set(node.node_id, { ...node });
  }

  async findById(nodeId: string): Promise<StoredNode | null> {
    const node = this.nodes.get(nodeId);
    return node ? { ...node } : null;
  }

  async updateProjection(
    nodeId: string,
    newProjection: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const node = this.nodes.get(nodeId);

    if (!node || node.version !== expectedVersion) {
      return false;
    }

    this.nodes.set(nodeId, {
      ...node,
      current_projection: newProjection,
      version: newVersion,
    });

    return true;
  }

  /**
   * Motor Nodos: actualiza life_status con bloqueo optimista.
   */
  async updateLifeStatus(
    nodeId: string,
    lifeStatus: LifeStatus | string,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const node = this.nodes.get(nodeId);

    if (!node || node.version !== expectedVersion) {
      return false;
    }

    this.nodes.set(nodeId, {
      ...node,
      life_status: lifeStatus,
      version: newVersion,
    });

    return true;
  }

  /**
   * Motor Nodos: heartbeat lógico.
   */
  async updateLastSeenAt(
    nodeId: string,
    lastSeenAt: string
  ): Promise<void> {
    const node = this.nodes.get(nodeId);

    if (!node) {
      return;
    }

    this.nodes.set(nodeId, {
      ...node,
      last_seen_at: lastSeenAt,
    });
  }

  /**
   * Motor Nodos: sincronización de owner_id.
   */
  async updateOwnerId(
    nodeId: string,
    ownerId: string | null
  ): Promise<void> {
    const node = this.nodes.get(nodeId);

    if (!node) {
      return;
    }

    this.nodes.set(nodeId, {
      ...node,
      owner_id: ownerId,
    });
  }

  /**
   * Motor Nodos: actualización del manifiesto declarativo
   * con bloqueo optimista.
   */
  async updateManifest(
    nodeId: string,
    manifest: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const node = this.nodes.get(nodeId);

    if (!node || node.version !== expectedVersion) {
      return false;
    }

    this.nodes.set(nodeId, {
      ...node,
      manifest,
      version: newVersion,
    });

    return true;
  }

  /**
   * Motor Nodos: búsqueda de nodos cuyo heartbeat está vencido.
   *
   * Para esta prueba concreta no se necesita una implementación
   * sofisticada; se mantiene semánticamente equivalente al puerto.
   */
  async findStale(thresholdIso: string): Promise<StoredNode[]> {
    const threshold = new Date(thresholdIso).getTime();

    return Array.from(this.nodes.values())
      .filter((node) => {
        if (!node.last_seen_at) {
          return false;
        }

        if (node.life_status === 'ARCHIVED') {
          return false;
        }

        return new Date(node.last_seen_at).getTime() < threshold;
      })
      .map((node) => ({ ...node }));
  }

  /**
   * Motor Nodos: localiza el Nodo SYSTEM.
   */
  async findSystemNode(): Promise<StoredNode | null> {
    const node = Array.from(this.nodes.values()).find(
      (candidate) => candidate.structural_type === 'SYSTEM'
    );

    return node ? { ...node } : null;
  }
}

class InMemoryEventRepository implements EventRepository {
  public stored: StoredCanonicalEvent[] = [];

  async append(event: StoredCanonicalEvent): Promise<void> {
    this.stored.push(event);
  }

  async findBySourceNode(nodeId: string): Promise<StoredCanonicalEvent[]> {
    return this.stored.filter(
      (event) => event.source_node === nodeId
    );
  }
}

class InMemoryEventNotifier implements EventNotifier {
  subscribe(
    _id: string,
    _handler: (event: CanonicalEvent) => Promise<void>
  ): void {}

  unsubscribe(_id: string): void {}
}

class InMemoryPermissionRepository implements PermissionRepository {
  async findActiveGrant(
    _req: PermissionRequest
  ): Promise<PermissionGrant | null> {
    return {
      permission_id: 'PERM-TEST-ALL-GRANTED',
    };
  }

  async logDecision(
    _req: PermissionRequest,
    _decision: PermissionDecision
  ): Promise<void> {}
}

class InMemoryPluginRegistryRepository
  implements PluginRegistryRepository
{
  async upsertRegistration(
    _manifest: MotorManifest
  ): Promise<void> {}

  async setStatus(
    _motorId: string,
    _status: PluginStatus
  ): Promise<void> {}

  async markUnregistered(
    _motorId: string
  ): Promise<void> {}
}

// ============================================================
// Motor mínimo para probar la cadena de hashes
// ============================================================

class MotorPruebaCadena implements MotorPlugin {
  manifest: MotorManifest = {
    motor_id: 'motor-prueba-cadena',
    version: '1.0.0',
    nodes_recognized: ['TEST'],
    events_emitted: ['TEST_EVENT'],
    events_subscribed: [],
  };

  private core: CoreContext | null = null;

  async onRegister(core: CoreContext): Promise<void> {
    this.core = core;
  }

  async onEvent(_event: CanonicalEvent): Promise<void> {}

  async healthCheck(): Promise<{
    status: PluginStatus;
    detail?: string;
  }> {
    return {
      status: 'ACTIVE',
    };
  }

  async onUnregister(): Promise<void> {}

  async emitTestEvent(
    sourceNode: string
  ): Promise<CanonicalEvent> {
    if (!this.core) {
      throw new Error('Motor no registrado');
    }

    return this.core.emitEvent({
      type: 'TEST_EVENT',
      source_node: sourceNode,
      payload: {},
      provenance: {
        source: 'motor-prueba-cadena',
        confidence: 1.0,
      },
      emitted_by_motor: this.manifest.motor_id,
    });
  }
}

// ============================================================
// Validación
// ============================================================

async function main() {
  console.log(
    '\n=== VALIDACIÓN: cadena de hash de eventos (Ley 5) ===\n'
  );

  const nodeRepository = new InMemoryNodeRepository();
  const eventRepository = new InMemoryEventRepository();
  const eventNotifier = new InMemoryEventNotifier();

  const nodeIdentityService =
    new NodeIdentityService(nodeRepository);

  const eventChainService =
    new EventChainService(eventRepository);

  const permissionEngine =
    new PermissionEngine(
      new InMemoryPermissionRepository()
    );

  const pluginRegistry = new PluginRegistry(
    nodeIdentityService,
    eventChainService,
    permissionEngine,
    new InMemoryPluginRegistryRepository(),
    eventNotifier
  );

  const motor = new MotorPruebaCadena();

  await pluginRegistry.register(motor);

  const context = (
    pluginRegistry as any
  )['buildContextFor'](
    'motor-prueba-cadena'
  ) as CoreContext;

  await context.registerNode(
    {
      node_id: 'NODE-CADENA-1',
      node_type: 'TEST',
      owner: 'test',
      provenance: {
        source: 'test',
        confidence: 1.0,
      },
    },
    'motor-prueba-cadena'
  );

  // ==========================================================
  // 1. Primer evento
  // ==========================================================

  await motor.emitTestEvent('NODE-CADENA-1');

  const stored = eventRepository.stored;

  check(
    'Se registró el primer evento',
    stored.length === 1
  );

  const firstEventHash =
    stored[0]?.event_hash;

  check(
    'El primer evento tiene event_hash',
    typeof firstEventHash === 'string' &&
      firstEventHash.length > 0
  );

  // ==========================================================
  // 2. Segundo evento del mismo Motor
  // ==========================================================

  await motor.emitTestEvent('NODE-CADENA-1');

  check(
    'Se registró el segundo evento',
    stored.length === 2
  );

  const secondEventPreviousHash =
    stored[1]?.previous_hash;

  // ==========================================================
  // 3. Verificación de integridad de la cadena
  // ==========================================================

  check(
    'previous_hash del evento 2 == event_hash real del evento 1',
    secondEventPreviousHash === firstEventHash,
    `previous_hash=${secondEventPreviousHash} vs event_hash real=${firstEventHash} vs event_id=${stored[0]?.event_id}`
  );

  check(
    'previous_hash del evento 2 NO es el event_id del evento 1 (defecto original)',
    secondEventPreviousHash !== stored[0]?.event_id
  );

  console.log(
    `\n${passed} pasadas, ${failed} fallidas.`
  );

  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error(
    '\nError ejecutando validación:',
    err
  );

  process.exitCode = 1;
});
