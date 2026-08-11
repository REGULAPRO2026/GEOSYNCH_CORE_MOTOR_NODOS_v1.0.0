import { Relationship, RelationshipInput } from '../types';

/**
 * Puerto del grafo de relaciones del Motor Nodos.
 * El dominio depende solo de esta interfaz.
 */
export interface RelationshipRepository {
  insert(rel: Relationship): Promise<void>;
  deleteById(relationshipId: string): Promise<boolean>;
  findById(relationshipId: string): Promise<Relationship | null>;
  findByEndpoints(
    sourceId: string,
    targetId: string,
    relationType: string
  ): Promise<Relationship | null>;
  findOutgoing(nodeId: string, relationType?: string): Promise<Relationship[]>;
  findIncoming(nodeId: string, relationType?: string): Promise<Relationship[]>;
  /** Cuenta relaciones estructurales entrantes (CONTAINS/OWNS hacia el nodo). */
  countStructuralIncoming(nodeId: string): Promise<number>;
  /** Busca la relación OWNS entrante (como máximo una proyección owner). */
  findOwnsIncoming(nodeId: string): Promise<Relationship | null>;
}
