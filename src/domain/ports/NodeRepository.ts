import { StoredNode, LifeStatus } from '../types';

/**
 * Puerto. El dominio depende de esta interfaz, nunca de una
 * implementación concreta. La infraestructura (Postgres, o cualquier
 * otra cosa en el futuro) implementa esto sin que el dominio lo sepa.
 */
export interface NodeRepository {
  existsById(nodeId: string): Promise<boolean>;
  insert(node: StoredNode): Promise<void>;
  findById(nodeId: string): Promise<StoredNode | null>;
  /**
   * Actualiza SOLO la proyección derivada — nunca el historial (Ley 5).
   *
   * Bloqueo optimista: la actualización solo se aplica si la versión
   * almacenada actualmente coincide con `expectedVersion` (la versión
   * que el llamador leyó antes de calcular `newProjection`). Devuelve
   * `true` si se aplicó, `false` si la versión ya había cambiado (en
   * cuyo caso NO se sobrescribe el estado más reciente).
   */
  updateProjection(
    nodeId: string,
    newProjection: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean>;

  /** Motor Nodos: actualiza life_status y updated_at (bloqueo optimista). */
  updateLifeStatus(
    nodeId: string,
    lifeStatus: LifeStatus | string,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean>;

  /** Motor Nodos: actualiza last_seen_at (heartbeat lógico). */
  updateLastSeenAt(nodeId: string, lastSeenAt: string): Promise<void>;

  /** Motor Nodos: sincroniza proyección owner_id desde grafo OWNS. */
  updateOwnerId(nodeId: string, ownerId: string | null): Promise<void>;

  /** Motor Nodos: actualiza manifiesto declarativo. */
  updateManifest(
    nodeId: string,
    manifest: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean>;

  /** Motor Nodos: busca nodos cuya last_seen_at es anterior al umbral. */
  findStale(thresholdIso: string): Promise<StoredNode[]>;

  /** Motor Nodos: localiza el Nodo SYSTEM de la instancia (0 o 1). */
  findSystemNode(): Promise<StoredNode | null>;
}
