/**
 * Prueba mínima de motor-api, EQUIVALENTE en espíritu a
 * motores/test/validate-motor-mapa.ts: usa adaptadores en memoria que
 * implementan los mismos puertos de dominio (NodeRepository,
 * EventRepository, PermissionRepository, PluginRegistryRepository,
 * EventNotifier), sin depender de Docker/Postgres.
 *
 * No modifica NINGÚN archivo existente del Core — compone
 * PluginRegistry + ProjectionEngine + Runtime (las clases reales, sin
 * tocar) con implementaciones de puertos alternativas a Postgres,
 * exactamente como server.ts hace con Postgres.
 *
 * Uso: ts-node motores/test/validate-motor-api.ts
 */

import { NodeIdentityService } from '../../src/domain/services/NodeIdentityService';
import { EventChainService } from '../../src/domain/services/EventChainService';
import { PermissionEngine } from '../../src/domain/services/PermissionEngine';
import { PluginRegistry } from '../../src/application/PluginRegistry';
import { ProjectionEngine } from '../../src/application/ProjectionEngine';
import { Runtime } from '../../src/application/Runtime';

import { NodeRepository } from '../../src/domain/ports/NodeRepository';
import { EventRepository } from '../../src/domain/ports/EventRepository';
import { EventNotifier } from '../../src/domain/ports/EventNotifier';
import { PermissionRepository } from '../../src/domain/ports/PermissionRepository';
import { PluginRegistryRepository } from '../../src/domain/ports/PluginRegistryRepository';

import {
  CanonicalEvent,
  StoredCanonicalEvent,
  StoredNode,
  MotorManifest,
  PluginStatus,
  PermissionDecision,
  PermissionRequest,
  PermissionGrant,
  LifeStatus,
} from '../../src/domain/types';

import { MotorMapa } from '../src/plugins/motor-mapa';
import { MotorApi } from '../src/plugins/motor-api';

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

  async existsById(nodeId: string) {
    return this.nodes.has(nodeId);
  }

  async insert(node: StoredNode) {
    this.nodes.set(node.node_id, node);
  }

  async findById(nodeId: string) {
    return this.nodes.get(nodeId) ?? null;
  }

  async updateProjection(
    nodeId: string,
    newProjection: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ) {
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

  async updateLifeStatus(
    nodeId: string,
    lifeStatus: LifeStatus | string,
    newVersion: number,
    expectedVersion: number
  ) {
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

  async updateLastSeenAt(nodeId: string, lastSeenAt: string) {
    const node = this.nodes.get(nodeId);

    if (!node) {
      return;
    }

    this.nodes.set(nodeId, {
      ...node,
      last_seen_at: lastSeenAt,
    });
  }

  async updateOwnerId(nodeId: string, ownerId: string | null) {
    const node = this.nodes.get(nodeId);

    if (!node) {
      return;
    }

    this.nodes.set(nodeId, {
      ...node,
      owner_id: ownerId,
    });
  }

  async updateManifest(
    nodeId: string,
    manifest: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ) {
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

  async findStale(thresholdIso: string) {
    const threshold = new Date(thresholdIso).getTime();

    return Array.from(this.nodes.values()).filter((node) => {
      if (!node.last_seen_at) {
        return false;
      }

      if (node.life_status === 'ARCHIVED') {
        return false;
      }

      return new Date(node.last_seen_at).getTime() < threshold;
    });
  }

  async findSystemNode() {
    return (
      Array.from(this.nodes.values()).find(
        (node) => node.structural_type === 'SYSTEM'
      ) ?? null
    );
  }
}

class InMemoryPermissionRepository implements PermissionRepository {
  constructor(private readonly grants: Set<string>) {}

  private key(req: PermissionRequest): string {
    return `${req.actor}|${req.purpose}|${req.data_scope}`;
  }

  async findActiveGrant(
    req: PermissionRequest
  ): Promise<PermissionGrant | null> {
    if (this.grants.has(this.key(req))) {
      return {
        permission_id: `PERM-${this.key(req)}`,
      };
    }

    return null;
  }

  async logDecision(
    req: PermissionRequest,
    decision: PermissionDecision
  ) {
    console.log(
      `[permisos] actor=${req.actor} purpose=${req.purpose} scope=${req.data_scope} -> granted=${decision.granted}`
    );
  }
}

class InMemoryPluginRegistryRepository
  implements PluginRegistryRepository
{
  private statuses = new Map<string, PluginStatus>();

  async upsertRegistration(manifest: MotorManifest) {
    this.statuses.set(manifest.motor_id, 'REGISTERED');
  }

  async setStatus(motorId: string, status: PluginStatus) {
    this.statuses.set(motorId, status);
  }

  async markUnregistered(motorId: string) {
    this.statuses.set(motorId, 'UNREGISTERED');
  }
}

class InMemoryEventBus implements EventRepository, EventNotifier {
  private events: StoredCanonicalEvent[] = [];

  private subscribers: {
    id: string;
    handler: (event: CanonicalEvent) => Promise<void>;
  }[] = [];

  async append(event: StoredCanonicalEvent) {
    this.events.push(event);
    await this.routeToSubscribers(event);
  }

  async findBySourceNode(nodeId: string) {
    return this.events.filter((e) => e.source_node === nodeId);
  }

  subscribe(
    subscriberId: string,
    handler: (event: CanonicalEvent) => Promise<void>
  ) {
    this.subscribers.push({
      id: subscriberId,
      handler,
    });
  }

  unsubscribe(subscriberId: string) {
    this.subscribers = this.subscribers.filter(
      (s) => s.id !== subscriberId
    );
  }

  private async routeToSubscribers(event: CanonicalEvent) {
    for (const sub of this.subscribers) {
      try {
        await sub.handler(event);
      } catch (err) {
        console.error(
          `[bus] Suscriptor "${sub.id}" falló procesando ${event.event_id}. Aislado.`,
          err
        );
      }
    }
  }

  all() {
    return this.events;
  }
}

// ---------- Bootstrap en memoria ----------

async function main() {
  console.log(
    'GEOSYNCH CORE STARTING (adaptadores en memoria) — validando motor-api\n'
  );

  const nodeRepository = new InMemoryNodeRepository();
  const eventBus = new InMemoryEventBus();

  const grants = new Set<string>([
    'cliente-externo-autorizado|REGISTER_NODE|NODE_TYPE:PROPERTY',
    'cliente-externo-autorizado|CONSULTA_EXTERNA|NODE:NODE-API-001',
    'cliente-externo-autorizado|CONSULTA_EXTERNA|NODE:NODE-API-INEXISTENTE',
  ]);

  const permissionRepository = new InMemoryPermissionRepository(grants);
  const pluginRegistryRepository =
    new InMemoryPluginRegistryRepository();

  const nodeIdentityService =
    new NodeIdentityService(nodeRepository);

  const eventChainService =
    new EventChainService(eventBus);

  const permissionEngine =
    new PermissionEngine(permissionRepository);

  const pluginRegistry = new PluginRegistry(
    nodeIdentityService,
    eventChainService,
    permissionEngine,
    pluginRegistryRepository,
    eventBus
  );

  const projectionEngine =
    new ProjectionEngine(nodeRepository, eventBus);

  const runtime =
    new Runtime(pluginRegistry, projectionEngine);

  await runtime.start();

  const motorMapa = new MotorMapa();
  const motorApi = new MotorApi();

  await runtime.registerMotor(motorMapa);
  await runtime.registerMotor(motorApi);

  console.log('\nPlugin Discovery (simulado):');
  console.log(
    'Plugins activos:',
    runtime.listActiveMotors()
  );

  check(
    'motor-api se registra correctamente en el Runtime',
    runtime.listActiveMotors().includes('motor-api')
  );

  check(
    'motor-mapa sigue registrado junto a motor-api (no hay conflicto de composición)',
    runtime.listActiveMotors().includes('motor-mapa')
  );

  // ---------- Caso 1 ----------

  console.log(
    '\n--- Caso 1: POST /api/v1/nodes — actor autorizado, payload válido ---'
  );

  const registerOk =
    await motorApi.handleRegisterNode({
      requestedBy: 'cliente-externo-autorizado',
      node: {
        node_id: 'NODE-API-001',
        node_type: 'PROPERTY',
        owner: 'owner-001',
        provenance: {
          source: 'motor-api-test',
          confidence: 0.9,
        },
      },
    });

  console.log(
    'Respuesta:',
    JSON.stringify(registerOk)
  );

  check(
    'registro válido responde status=success',
    registerOk.status === 'success'
  );

  check(
    'la respuesta trae el Nodo realmente insertado en el CORE (mismo node_id)',
    registerOk.status === 'success' &&
      registerOk.data.node_id === 'NODE-API-001'
  );

  check(
    'el Nodo quedó realmente persistido en NodeRepository (vía CoreContext, no un espejo del Motor API)',
    await nodeRepository.existsById('NODE-API-001')
  );

  // ---------- Caso 2 ----------

  console.log(
    '\n--- Caso 2: POST /api/v1/nodes — payload estructuralmente inválido (sin node.owner) ---'
  );

  const registerInvalid =
    await motorApi.handleRegisterNode({
      requestedBy: 'cliente-externo-autorizado',
      node: {
        node_id: 'NODE-API-002',
        node_type: 'PROPERTY',
        provenance: {
          source: 'motor-api-test',
          confidence: 0.9,
        },
      },
    });

  console.log(
    'Respuesta:',
    JSON.stringify(registerInvalid)
  );

  check(
    'payload inválido responde status=error con code=INVALID_REQUEST',
    registerInvalid.status === 'error' &&
      registerInvalid.error.code === 'INVALID_REQUEST'
  );

  check(
    'el Nodo NO llegó a crearse (la validación estructural detuvo la solicitud antes del CORE)',
    !(await nodeRepository.existsById('NODE-API-002'))
  );

  // ---------- Caso 3 ----------

  console.log(
    '\n--- Caso 3: POST /api/v1/nodes — actor sin concesión vigente ---'
  );

  const registerDenied =
    await motorApi.handleRegisterNode({
      requestedBy: 'actor-sin-permiso',
      node: {
        node_id: 'NODE-API-003',
        node_type: 'PROPERTY',
        owner: 'owner-003',
        provenance: {
          source: 'motor-api-test',
          confidence: 0.9,
        },
      },
    });

  console.log(
    'Respuesta:',
    JSON.stringify(registerDenied)
  );

  check(
    'actor sin permiso responde status=error con code=CORE_REJECTED (PermissionEngine, Ley 4, no relajada por el Motor API)',
    registerDenied.status === 'error' &&
      registerDenied.error.code === 'CORE_REJECTED'
  );

  check(
    'el Nodo NO se creó tras el rechazo de permisos',
    !(await nodeRepository.existsById('NODE-API-003'))
  );

  // ---------- Caso 4 ----------

  console.log(
    '\n--- Caso 4: GET /api/v1/nodes/:id — Nodo existente, actor autorizado ---'
  );

  const getOk =
    await motorApi.handleGetNode(
      'NODE-API-001',
      {
        requestedBy: 'cliente-externo-autorizado',
        purpose: 'CONSULTA_EXTERNA',
      }
    );

  console.log(
    'Respuesta:',
    JSON.stringify(getOk)
  );

  check(
    'consulta de Nodo existente responde status=success',
    getOk.status === 'success'
  );

  check(
    'la respuesta trae el mismo Nodo registrado en el Caso 1',
    getOk.status === 'success' &&
      getOk.data.node_id === 'NODE-API-001'
  );

  // ---------- Caso 5 ----------

  console.log(
    '\n--- Caso 5: GET /api/v1/nodes/:id — Nodo inexistente ---'
  );

  const getMissing =
    await motorApi.handleGetNode(
      'NODE-API-INEXISTENTE',
      {
        requestedBy: 'cliente-externo-autorizado',
        purpose: 'CONSULTA_EXTERNA',
      }
    );

  console.log(
    'Respuesta:',
    JSON.stringify(getMissing)
  );

  check(
    'Nodo inexistente responde status=error con code=NODE_NOT_FOUND (null del CORE, no una excepción)',
    getMissing.status === 'error' &&
      getMissing.error.code === 'NODE_NOT_FOUND'
  );

  // ---------- Caso 6 ----------

  console.log(
    '\n--- Caso 6: GET /api/v1/nodes/:id — sin query param "purpose" ---'
  );

  const getInvalid =
    await motorApi.handleGetNode(
      'NODE-API-001',
      {
        requestedBy: 'cliente-externo-autorizado',
      }
    );

  console.log(
    'Respuesta:',
    JSON.stringify(getInvalid)
  );

  check(
    'falta de "purpose" responde status=error con code=INVALID_REQUEST (Ley 4: propósito es obligatorio, no inventado por el Motor API)',
    getInvalid.status === 'error' &&
      getInvalid.error.code === 'INVALID_REQUEST'
  );

  // ---------- healthCheck ----------

  console.log('\n--- healthCheck ---');

  const health = await motorApi.healthCheck();

  console.log(
    'Estado motor-api:',
    health
  );

  check(
    'healthCheck reporta ACTIVE',
    health.status === 'ACTIVE'
  );

  check(
    'healthCheck refleja las 6 solicitudes procesadas',
    !!health.detail &&
      health.detail.includes('6 solicitudes procesadas')
  );

  check(
    'healthCheck refleja los 4 errores (casos 2, 3, 5 y 6)',
    !!health.detail &&
      health.detail.includes('4 errores')
  );

  // ---------- motor-api no contaminó motor-mapa ----------

  const mapSnapshot =
    motorMapa.getProjectionSnapshot();

  check(
    'motor-mapa permanece intacto (0 ubicaciones — motor-api no emitió ningún evento LOCATION_CREATED)',
    mapSnapshot.locations.length === 0
  );

  console.log(
    `\n${passed} pasadas, ${failed} fallidas.`
  );

  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error(
    'Error ejecutando validación de motor-api:',
    err
  );

  process.exitCode = 1;
});
