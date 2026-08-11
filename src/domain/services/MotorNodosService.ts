import { NodeRepository } from '../ports/NodeRepository';
import { RelationshipRepository } from '../ports/RelationshipRepository';
import { EventChainService } from './EventChainService';
import {
  DeclareNodeInput,
  StoredNode,
  Relationship,
  RelationshipInput,
  LifeStatus,
  StructuralType,
  STRUCTURAL_RELATION_TYPES,
  NODE_EVENTS,
  MOTOR_NODOS_ID,
} from '../types';

export class MotorNodosError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MotorNodosError';
  }
}

/** Transiciones de lifeStatus permitidas (conservadoras). */
const VALID_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  BOOTING: new Set(['ACTIVE', 'ERROR', 'ARCHIVED']),
  ACTIVE: new Set(['SLEEP', 'ARCHIVED', 'ERROR']),
  SLEEP: new Set(['ACTIVE', 'ARCHIVED', 'ERROR']),
  ERROR: new Set(['ACTIVE', 'ARCHIVED', 'BOOTING']),
  ARCHIVED: new Set(['ACTIVE', 'BOOTING']), // restore
};

/**
 * Motor Nodos v1.0.0 — servicios de dominio.
 * Implementa invariantes y operaciones del Contrato Público.
 * No conoce Postgres; depende solo de puertos y EventChainService.
 */
export class MotorNodosService {
  constructor(
    private readonly nodeRepository: NodeRepository,
    private readonly relationshipRepository: RelationshipRepository,
    private readonly eventChainService: EventChainService
  ) {}

  // ---------- P0: Bootstrap SYSTEM ----------

  /**
   * Garantiza la existencia del Nodo SYSTEM (raíz protegida).
   * Idempotente. No emite NODE_CREATED si ya existía.
   */
  async ensureSystemNode(): Promise<StoredNode> {
    const existing = await this.nodeRepository.findSystemNode();
    if (existing) return existing;

    const now = new Date().toISOString();
    const system: StoredNode = {
      node_id: 'NODE-SYSTEM',
      node_type: 'SYSTEM',
      structural_type: 'SYSTEM',
      life_status: 'ACTIVE',
      owner: 'SYSTEM',
      owner_id: null,
      provenance: { source: 'CORE_BOOTSTRAP', confidence: 1.0 },
      current_projection: {},
      manifest: { role: 'instance_root' },
      last_seen_at: now,
      version: 1,
      created_at: now,
      updated_at: now,
    };
    await this.nodeRepository.insert(system);
    await this.emit(NODE_EVENTS.CREATED, system.node_id, {
      structural_type: 'SYSTEM',
      life_status: 'ACTIVE',
    });
    return system;
  }

  // ---------- P0/P2: Declarar Nodo ----------

  async declareNode(input: DeclareNodeInput): Promise<StoredNode> {
    if (!input.structural_type) {
      throw new MotorNodosError('structuralType es obligatorio');
    }
    if (input.structural_type === 'SYSTEM') {
      throw new MotorNodosError(
        'No se puede crear un segundo Nodo SYSTEM mediante declareNode. Use ensureSystemNode.'
      );
    }

    // Cero Datos Huérfanos del Core (no reinterpretar): owner + provenance obligatorios.
    if (!input.owner || input.owner === '') {
      throw new MotorNodosError('owner (Cero Datos Huérfanos) es obligatorio');
    }
    if (!input.provenance?.source) {
      throw new MotorNodosError('provenance.source es obligatorio');
    }

    // No Orfandad estructural: no-SYSTEM requiere relación estructural inicial.
    if (!input.initial_relation) {
      throw new MotorNodosError(
        'Nodo no-SYSTEM requiere initial_relation estructural (CONTAINS u OWNS) para evitar orfandad'
      );
    }
    if (!STRUCTURAL_RELATION_TYPES.has(input.initial_relation.relation_type)) {
      throw new MotorNodosError(
        `initial_relation.relation_type debe ser estructural (CONTAINS|OWNS). Recibido: ${input.initial_relation.relation_type}`
      );
    }
    const parentExists = await this.nodeRepository.existsById(input.initial_relation.source_id);
    if (!parentExists) {
      throw new MotorNodosError(
        `source_id de initial_relation no existe: ${input.initial_relation.source_id}`
      );
    }

    const nodeId =
      input.node_id ??
      `NODE-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    if (await this.nodeRepository.existsById(nodeId)) {
      throw new MotorNodosError(`El nodo ${nodeId} ya existe (identidad única)`);
    }

    const now = new Date().toISOString();
    const ownerIdProjection =
      input.initial_relation.relation_type === 'OWNS'
        ? input.initial_relation.source_id
        : null;

    const stored: StoredNode = {
      node_id: nodeId,
      node_type: input.node_type ?? String(input.structural_type),
      structural_type: input.structural_type,
      life_status: 'BOOTING',
      owner: input.owner,
      owner_id: ownerIdProjection,
      provenance: input.provenance,
      current_projection: {},
      manifest: input.manifest ?? {},
      last_seen_at: null,
      location: input.location,
      version: 1,
      created_at: now,
      updated_at: now,
    };

    await this.nodeRepository.insert(stored);

    // Crear relación estructural inicial (grafo = fuente de verdad).
    const rel = await this.createRelationshipInternal({
      source_id: input.initial_relation.source_id,
      target_id: nodeId,
      relation_type: input.initial_relation.relation_type,
      context: input.initial_relation.context,
    });

    // Sincronizar owner_id si es OWNS.
    if (rel.relation_type === 'OWNS') {
      await this.nodeRepository.updateOwnerId(nodeId, rel.source_id);
    }

    // Transición BOOTING → ACTIVE
    await this.nodeRepository.updateLifeStatus(nodeId, 'ACTIVE', 2, 1);
    stored.life_status = 'ACTIVE';
    stored.version = 2;

    await this.emit(NODE_EVENTS.CREATED, nodeId, {
      structural_type: stored.structural_type,
      life_status: 'ACTIVE',
      manifest: stored.manifest,
      owner_id: stored.owner_id,
    });

    return (await this.nodeRepository.findById(nodeId))!;
  }

  // ---------- Consultar ----------

  async getNode(nodeId: string): Promise<StoredNode | null> {
    return this.nodeRepository.findById(nodeId);
  }

  // ---------- Manifest ----------

  async updateManifest(
    nodeId: string,
    manifest: Record<string, unknown>
  ): Promise<StoredNode> {
    const node = await this.requireNode(nodeId);
    this.assertNotSystemMutation(node, 'updateManifest');
    this.assertNotArchived(node, 'updateManifest');

    const applied = await this.nodeRepository.updateManifest(
      nodeId,
      manifest,
      node.version + 1,
      node.version
    );
    if (!applied) {
      throw new MotorNodosError(`Conflicto de versión al actualizar manifest de ${nodeId}`);
    }

    await this.emit(NODE_EVENTS.UPDATED, nodeId, { manifest });
    return (await this.nodeRepository.findById(nodeId))!;
  }

  // ---------- Lifecycle ----------

  async archiveNode(nodeId: string): Promise<StoredNode> {
    const node = await this.requireNode(nodeId);
    if (node.structural_type === 'SYSTEM') {
      throw new MotorNodosError('El Nodo SYSTEM no puede archivarse');
    }
    this.assertTransition(node.life_status ?? 'ACTIVE', 'ARCHIVED');

    const applied = await this.nodeRepository.updateLifeStatus(
      nodeId,
      'ARCHIVED',
      node.version + 1,
      node.version
    );
    if (!applied) {
      throw new MotorNodosError(`Conflicto de versión al archivar ${nodeId}`);
    }

    await this.emit(NODE_EVENTS.ARCHIVED, nodeId, { life_status: 'ARCHIVED' });
    return (await this.nodeRepository.findById(nodeId))!;
  }

  async restoreNode(nodeId: string): Promise<StoredNode> {
    const node = await this.requireNode(nodeId);
    if (node.structural_type === 'SYSTEM') {
      throw new MotorNodosError('El Nodo SYSTEM no requiere restore');
    }
    if ((node.life_status ?? '') !== 'ARCHIVED') {
      throw new MotorNodosError(`Solo se puede restaurar un Nodo ARCHIVED. Estado actual: ${node.life_status}`);
    }
    this.assertTransition('ARCHIVED', 'ACTIVE');

    const applied = await this.nodeRepository.updateLifeStatus(
      nodeId,
      'ACTIVE',
      node.version + 1,
      node.version
    );
    if (!applied) {
      throw new MotorNodosError(`Conflicto de versión al restaurar ${nodeId}`);
    }

    await this.emit(NODE_EVENTS.RESTORED, nodeId, { life_status: 'ACTIVE' });
    return (await this.nodeRepository.findById(nodeId))!;
  }

  // ---------- Heartbeat / Stale ----------

  async registerHeartbeat(nodeId: string): Promise<StoredNode> {
    const node = await this.requireNode(nodeId);
    if ((node.life_status ?? '') === 'ARCHIVED') {
      throw new MotorNodosError('No se puede registrar heartbeat de un Nodo ARCHIVED');
    }
    const now = new Date().toISOString();
    await this.nodeRepository.updateLastSeenAt(nodeId, now);
    await this.emit(NODE_EVENTS.HEARTBEAT, nodeId, { last_seen_at: now });
    return (await this.nodeRepository.findById(nodeId))!;
  }

  async detectStale(thresholdMs: number): Promise<StoredNode[]> {
    const threshold = new Date(Date.now() - thresholdMs).toISOString();
    const stale = await this.nodeRepository.findStale(threshold);
    for (const n of stale) {
      await this.emit(NODE_EVENTS.STALE, n.node_id, {
        last_seen_at: n.last_seen_at,
        threshold_ms: thresholdMs,
        threshold_at: threshold,
      });
    }
    return stale;
  }

  // ---------- Grafo ----------

  async link(input: RelationshipInput): Promise<Relationship> {
    if (!(await this.nodeRepository.existsById(input.source_id))) {
      throw new MotorNodosError(`sourceId no existe: ${input.source_id}`);
    }
    if (!(await this.nodeRepository.existsById(input.target_id))) {
      throw new MotorNodosError(`targetId no existe: ${input.target_id}`);
    }
    if (input.source_id === input.target_id) {
      throw new MotorNodosError('No se permiten self-loops');
    }

    const target = await this.nodeRepository.findById(input.target_id);
    if (target?.structural_type === 'SYSTEM' && STRUCTURAL_RELATION_TYPES.has(input.relation_type)) {
      // Conservador: SYSTEM no es subordinado estructural de otro nodo.
      throw new MotorNodosError('SYSTEM no puede ser target de relaciones estructurales');
    }

    const existing = await this.relationshipRepository.findByEndpoints(
      input.source_id,
      input.target_id,
      input.relation_type
    );
    if (existing) {
      throw new MotorNodosError(
        `Relación ya existe: ${input.source_id} -[${input.relation_type}]-> ${input.target_id}`
      );
    }

    const rel = await this.createRelationshipInternal(input);

    // Proyección owner_id si OWNS.
    if (rel.relation_type === 'OWNS') {
      await this.nodeRepository.updateOwnerId(rel.target_id, rel.source_id);
    }

    await this.emit(NODE_EVENTS.RELATIONSHIP_ADDED, rel.source_id, {
      relationship_id: rel.relationship_id,
      source_id: rel.source_id,
      target_id: rel.target_id,
      relation_type: rel.relation_type,
      context: rel.context,
    });

    return rel;
  }

  async unlink(
    sourceId: string,
    targetId: string,
    relationType: string
  ): Promise<void> {
    const rel = await this.relationshipRepository.findByEndpoints(
      sourceId,
      targetId,
      relationType
    );
    if (!rel) {
      throw new MotorNodosError(
        `Relación no encontrada: ${sourceId} -[${relationType}]-> ${targetId}`
      );
    }

    // No Orfandad: no eliminar la última relación estructural entrante de un no-SYSTEM.
    if (STRUCTURAL_RELATION_TYPES.has(relationType)) {
      const target = await this.nodeRepository.findById(targetId);
      if (target && target.structural_type !== 'SYSTEM') {
        const count = await this.relationshipRepository.countStructuralIncoming(targetId);
        if (count <= 1) {
          throw new MotorNodosError(
            `No Orfandad: eliminar esta relación dejaría al Nodo ${targetId} sin pertenencia estructural`
          );
        }
      }
    }

    const deleted = await this.relationshipRepository.deleteById(rel.relationship_id);
    if (!deleted) {
      throw new MotorNodosError(`No se pudo eliminar relación ${rel.relationship_id}`);
    }

    // Recalcular proyección owner_id desde grafo (fuente de verdad).
    if (relationType === 'OWNS') {
      const remainingOwns = await this.relationshipRepository.findOwnsIncoming(targetId);
      await this.nodeRepository.updateOwnerId(
        targetId,
        remainingOwns ? remainingOwns.source_id : null
      );
    }

    await this.emit(NODE_EVENTS.RELATIONSHIP_REMOVED, sourceId, {
      relationship_id: rel.relationship_id,
      source_id: sourceId,
      target_id: targetId,
      relation_type: relationType,
    });
  }

  async getRelationships(
    nodeId: string,
    direction: 'outgoing' | 'incoming' | 'both' = 'both',
    relationType?: string
  ): Promise<Relationship[]> {
    const out: Relationship[] = [];
    if (direction === 'outgoing' || direction === 'both') {
      out.push(...(await this.relationshipRepository.findOutgoing(nodeId, relationType)));
    }
    if (direction === 'incoming' || direction === 'both') {
      out.push(...(await this.relationshipRepository.findIncoming(nodeId, relationType)));
    }
    return out;
  }

  // ---------- Invariantes de ayuda ----------

  /** Invariante 2: id y structuralType no mutables por operaciones públicas. */
  // (No hay método updateStructuralType ni updateId — ausencia = cumplimiento.)

  private async createRelationshipInternal(
    input: RelationshipInput
  ): Promise<Relationship> {
    const now = new Date().toISOString();
    const rel: Relationship = {
      relationship_id: `REL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      source_id: input.source_id,
      target_id: input.target_id,
      relation_type: input.relation_type,
      context: input.context ?? {},
      created_at: now,
    };
    await this.relationshipRepository.insert(rel);
    return rel;
  }

  private async requireNode(nodeId: string): Promise<StoredNode> {
    const node = await this.nodeRepository.findById(nodeId);
    if (!node) throw new MotorNodosError(`Nodo no encontrado: ${nodeId}`);
    return node;
  }

  private assertNotSystemMutation(node: StoredNode, op: string): void {
    if (node.structural_type === 'SYSTEM') {
      throw new MotorNodosError(`Operación ${op} no permitida sobre SYSTEM`);
    }
  }

  private assertNotArchived(node: StoredNode, op: string): void {
    if ((node.life_status ?? '') === 'ARCHIVED') {
      throw new MotorNodosError(`Operación ${op} no permitida sobre Nodo ARCHIVED`);
    }
  }

  private assertTransition(from: string, to: string): void {
    const allowed = VALID_TRANSITIONS[from];
    if (!allowed || !allowed.has(to)) {
      throw new MotorNodosError(`Transición de lifeStatus inválida: ${from} → ${to}`);
    }
  }

  private async emit(
    type: string,
    sourceNode: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    // previousHash null: Motor Nodos no mantiene cadena local; EventChainService
    // calcula hash. La garantía es: mutación confirmada → evento emitido.
    await this.eventChainService.append(
      {
        type,
        source_node: sourceNode,
        payload,
        provenance: { source: MOTOR_NODOS_ID },
        emitted_by_motor: MOTOR_NODOS_ID,
      },
      null
    );
  }
}
