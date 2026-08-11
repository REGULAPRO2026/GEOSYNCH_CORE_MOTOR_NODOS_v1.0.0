import { Pool } from 'pg';
import { RelationshipRepository } from '../../domain/ports/RelationshipRepository';
import { Relationship } from '../../domain/types';

export class PostgresRelationshipRepository implements RelationshipRepository {
  constructor(private readonly pool: Pool) {}

  async insert(rel: Relationship): Promise<void> {
    await this.pool.query(
      `INSERT INTO node_relationships
         (relationship_id, source_id, target_id, relation_type, context, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        rel.relationship_id,
        rel.source_id,
        rel.target_id,
        rel.relation_type,
        JSON.stringify(rel.context ?? {}),
        rel.created_at,
      ]
    );
  }

  async deleteById(relationshipId: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM node_relationships WHERE relationship_id = $1`,
      [relationshipId]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async findById(relationshipId: string): Promise<Relationship | null> {
    const result = await this.pool.query(
      `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
       FROM node_relationships WHERE relationship_id = $1`,
      [relationshipId]
    );
    if (result.rowCount === 0) return null;
    return this.rowToRel(result.rows[0]);
  }

  async findByEndpoints(
    sourceId: string,
    targetId: string,
    relationType: string
  ): Promise<Relationship | null> {
    const result = await this.pool.query(
      `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
       FROM node_relationships
       WHERE source_id = $1 AND target_id = $2 AND relation_type = $3`,
      [sourceId, targetId, relationType]
    );
    if (result.rowCount === 0) return null;
    return this.rowToRel(result.rows[0]);
  }

  async findOutgoing(nodeId: string, relationType?: string): Promise<Relationship[]> {
    if (relationType) {
      const result = await this.pool.query(
        `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
         FROM node_relationships WHERE source_id = $1 AND relation_type = $2`,
        [nodeId, relationType]
      );
      return result.rows.map((r) => this.rowToRel(r));
    }
    const result = await this.pool.query(
      `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
       FROM node_relationships WHERE source_id = $1`,
      [nodeId]
    );
    return result.rows.map((r) => this.rowToRel(r));
  }

  async findIncoming(nodeId: string, relationType?: string): Promise<Relationship[]> {
    if (relationType) {
      const result = await this.pool.query(
        `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
         FROM node_relationships WHERE target_id = $1 AND relation_type = $2`,
        [nodeId, relationType]
      );
      return result.rows.map((r) => this.rowToRel(r));
    }
    const result = await this.pool.query(
      `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
       FROM node_relationships WHERE target_id = $1`,
      [nodeId]
    );
    return result.rows.map((r) => this.rowToRel(r));
  }

  async countStructuralIncoming(nodeId: string): Promise<number> {
    const result = await this.pool.query(
      `SELECT count(*)::int AS c FROM node_relationships
       WHERE target_id = $1 AND relation_type IN ('CONTAINS', 'OWNS')`,
      [nodeId]
    );
    return result.rows[0]?.c ?? 0;
  }

  async findOwnsIncoming(nodeId: string): Promise<Relationship | null> {
    const result = await this.pool.query(
      `SELECT relationship_id, source_id, target_id, relation_type, context, created_at
       FROM node_relationships
       WHERE target_id = $1 AND relation_type = 'OWNS'
       ORDER BY created_at ASC LIMIT 1`,
      [nodeId]
    );
    if (result.rowCount === 0) return null;
    return this.rowToRel(result.rows[0]);
  }

  private rowToRel(row: any): Relationship {
    return {
      relationship_id: row.relationship_id,
      source_id: row.source_id,
      target_id: row.target_id,
      relation_type: row.relation_type,
      context: row.context ?? {},
      created_at: row.created_at,
    };
  }
}
