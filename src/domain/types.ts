/**
 * DOMINIO — GEOSYNCH CORE
 *
 * Todo lo que hay en este archivo es tecnológicamente neutro (Ley 9):
 * ninguna línea aquí sabe qué motor de base de datos, bus de mensajes
 * o proveedor de mapas se usa. Si alguien necesita importar 'pg' o
 * 'postgis' para que este archivo compile, algo se filtró mal.
 */

// ---------- Value Objects ----------

export interface Provenance {
  source: string;
  confidence: number; // 0.0 - 1.0
  last_validated?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

// ---------- Entidad: Nodo ----------

export interface NodeInput {
  node_id: string;
  node_type: string;
  owner: string;
  provenance: Provenance;
  current_projection?: Record<string, unknown>;
  location?: GeoPoint;
}

export interface StoredNode extends NodeInput {
  version: number;
  created_at: string;
  updated_at: string;
  /** Contrato Motor Nodos: tipo estructural inmutable. Ausente en nodos legacy. */
  structural_type?: StructuralType | string;
  /** Contrato Motor Nodos: estado de ciclo de vida. */
  life_status?: LifeStatus | string;
  /** Contrato Motor Nodos: proyección derivada de relación OWNS. Nunca fuente de verdad. */
  owner_id?: string | null;
  /** Contrato Motor Nodos: última señal lógica de actividad. */
  last_seen_at?: string | null;
  /** Contrato Motor Nodos: manifiesto declarativo (taxonomía). */
  manifest?: Record<string, unknown>;
}

// ---------- Motor Nodos v1.0.0 (Contrato Público) ----------

export type StructuralType =
  | 'SYSTEM'
  | 'PERSON'
  | 'DEVICE'
  | 'VIRTUAL'
  | 'PLACE'
  | 'GROUP';

export type LifeStatus =
  | 'BOOTING'
  | 'ACTIVE'
  | 'SLEEP'
  | 'ARCHIVED'
  | 'ERROR';

export type RelationType =
  | 'CONTAINS'
  | 'OWNS'
  | 'CONTROLS'
  | 'PEER'
  | 'LOCATED_IN'
  | 'ASSOCIATED_WITH';

/** Tipos de relación que establecen pertenencia estructural (No Orfandad). */
export const STRUCTURAL_RELATION_TYPES: ReadonlySet<string> = new Set([
  'CONTAINS',
  'OWNS',
]);

export interface Relationship {
  relationship_id: string;
  source_id: string;
  target_id: string;
  relation_type: RelationType | string;
  context: Record<string, unknown>;
  created_at: string;
}

export interface RelationshipInput {
  source_id: string;
  target_id: string;
  relation_type: RelationType | string;
  context?: Record<string, unknown>;
}

/** Entrada para declarar un Nodo conforme al Contrato Público. */
export interface DeclareNodeInput {
  structural_type: StructuralType | string;
  /** Obligatorio para el modelo existente de Cero Datos Huérfanos; no es ownerId contractual. */
  owner: string;
  provenance: Provenance;
  manifest?: Record<string, unknown>;
  /** Relación estructural inicial (requerida para no-SYSTEM). */
  initial_relation?: {
    source_id: string;
    relation_type: RelationType | string;
    context?: Record<string, unknown>;
  };
  node_id?: string;
  location?: GeoPoint;
  /** node_type legacy (compatibilidad Core); por defecto = structural_type. */
  node_type?: string;
}

export const MOTOR_NODOS_ID = 'motor_nodos';

export const NODE_EVENTS = {
  CREATED: 'NODE_CREATED',
  UPDATED: 'NODE_UPDATED',
  ARCHIVED: 'NODE_ARCHIVED',
  RESTORED: 'NODE_RESTORED',
  HEARTBEAT: 'NODE_HEARTBEAT',
  STALE: 'NODE_STALE',
  RELATIONSHIP_ADDED: 'RELATIONSHIP_ADDED',
  RELATIONSHIP_REMOVED: 'RELATIONSHIP_REMOVED',
} as const;

// ---------- Entidad: Evento ----------

/** Forma pública de un evento, la que ve un Motor. */
export interface CanonicalEvent {
  event_id: string;
  type: string;
  source_node: string;
  timestamp: string;
  payload: Record<string, unknown>;
  provenance: Record<string, unknown>;
  emitted_by_motor: string;
}

/** Forma persistida, con la cadena de hash — invariante del dominio de Event Sourcing (Ley 5). */
export interface StoredCanonicalEvent extends CanonicalEvent {
  previous_hash: string | null;
  event_hash: string;
}

// ---------- Value Object: Permisos (Ley 4) ----------

export interface PermissionRequest {
  data_scope: string; // ej: "NODE_TYPE:PROPERTY" o "NODE:NODE-XXX"
  actor: string;
  purpose: string;
}

export interface PermissionDecision {
  granted: boolean;
  reason: string;
}

export interface PermissionGrant {
  permission_id: string;
}

// ---------- Contrato de Motor (lo que el dominio expone a un plugin) ----------

export interface MotorManifest {
  motor_id: string;
  version: string;
  nodes_recognized: string[];
  events_emitted: string[];
  events_subscribed: string[];
  services_required?: string[];
}

export type PluginStatus = 'REGISTERED' | 'ACTIVE' | 'FAILED' | 'UNREGISTERED';

/**
 * Único punto de contacto que un Motor tiene con el resto del sistema.
 * Lo implementa el Runtime (capa de aplicación), nunca el dominio
 * directamente — pero el CONTRATO vive aquí porque es lo que define
 * qué puede y no puede hacer un Motor, independientemente de cómo
 * se implemente por debajo.
 */
export interface CoreContext {
  registerNode(input: NodeInput, requestedBy: string): Promise<StoredNode>;
  getNode(nodeId: string, requestedBy: string, purpose: string): Promise<StoredNode | null>;
  emitEvent(event: Omit<CanonicalEvent, 'event_id' | 'timestamp'>): Promise<CanonicalEvent>;
}

export interface MotorPlugin {
  manifest: MotorManifest;
  onRegister(core: CoreContext): Promise<void>;
  onEvent(event: CanonicalEvent): Promise<void>;
  healthCheck(): Promise<{ status: PluginStatus; detail?: string }>;
  onUnregister(): Promise<void>;
}
