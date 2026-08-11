import { Pool } from 'pg';
import { NodeRepository } from '../../domain/ports/NodeRepository';
import { StoredNode, LifeStatus } from '../../domain/types';

/**
 * Adaptador. Implementa el puerto NodeRepository usando Postgres+PostGIS.
 * Es la ÚNICA pieza del sistema que sabe qué es ST_MakePoint o SRID 4326.
 * Extensión mínima para campos del Motor Nodos v1.0.0.
 */
export class PostgresNodeRepository implements NodeRepository {
  constructor(private readonly pool: Pool) {}

  async existsById(nodeId: string): Promise<boolean> {
    const result = await this.pool.query('SELECT 1 FROM nodes WHERE node_id = $1', [nodeId]);
    return (result.rowCount ?? 0) > 0;
  }

  async insert(node: StoredNode): Promise<void> {
    await this.pool.query(
      `INSERT INTO nodes (
         node_id, node_type, owner, provenance_source, provenance_confidence,
         current_projection, location,
         structural_type, life_status, owner_id, last_seen_at, manifest, version
       )
       VALUES (
         $1, $2, $3, $4, $5, $6,
         CASE WHEN $7::double precision IS NULL OR $8::double precision IS NULL
              THEN NULL
              ELSE ST_SetSRID(ST_MakePoint($7::double precision, $8::double precision), 4326)
         END,
         $9, $10, $11, $12, $13, $14
       )`,
      [
        node.node_id,
        node.node_type,
        node.owner,
        node.provenance.source,
        node.provenance.confidence,
        JSON.stringify(node.current_projection ?? {}),
        node.location ? node.location.lng : null,
        node.location ? node.location.lat : null,
        node.structural_type ?? null,
        node.life_status ?? 'ACTIVE',
        node.owner_id ?? null,
        node.last_seen_at ?? null,
        JSON.stringify(node.manifest ?? {}),
        node.version ?? 1,
      ]
    );
  }

  async findById(nodeId: string): Promise<StoredNode | null> {
    const result = await this.pool.query(
      `SELECT node_id, node_type, version, owner, provenance_source, provenance_confidence,
              current_projection,
              ST_X(location::geometry) AS location_lng, ST_Y(location::geometry) AS location_lat,
              created_at, updated_at,
              structural_type, life_status, owner_id, last_seen_at, manifest
       FROM nodes WHERE node_id = $1`,
      [nodeId]
    );
    if (result.rowCount === 0) return null;
    return this.rowToStoredNode(result.rows[0]);
  }

  async updateProjection(
    nodeId: string,
    newProjection: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE nodes SET current_projection = $2, version = $3, updated_at = now()
       WHERE node_id = $1 AND version = $4`,
      [nodeId, JSON.stringify(newProjection), newVersion, expectedVersion]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateLifeStatus(
    nodeId: string,
    lifeStatus: LifeStatus | string,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE nodes SET life_status = $2, version = $3, updated_at = now()
       WHERE node_id = $1 AND version = $4`,
      [nodeId, lifeStatus, newVersion, expectedVersion]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateLastSeenAt(nodeId: string, lastSeenAt: string): Promise<void> {
    await this.pool.query(
      `UPDATE nodes SET last_seen_at = $2, updated_at = now() WHERE node_id = $1`,
      [nodeId, lastSeenAt]
    );
  }

  async updateOwnerId(nodeId: string, ownerId: string | null): Promise<void> {
    await this.pool.query(
      `UPDATE nodes SET owner_id = $2, updated_at = now() WHERE node_id = $1`,
      [nodeId, ownerId]
    );
  }

  async updateManifest(
    nodeId: string,
    manifest: Record<string, unknown>,
    newVersion: number,
    expectedVersion: number
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE nodes SET manifest = $2, version = $3, updated_at = now()
       WHERE node_id = $1 AND version = $4`,
      [nodeId, JSON.stringify(manifest), newVersion, expectedVersion]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async findStale(thresholdIso: string): Promise<StoredNode[]> {
    const result = await this.pool.query(
      `SELECT node_id, node_type, version, owner, provenance_source, provenance_confidence,
              current_projection,
              ST_X(location::geometry) AS location_lng, ST_Y(location::geometry) AS location_lat,
              created_at, updated_at,
              structural_type, life_status, owner_id, last_seen_at, manifest
       FROM nodes
       WHERE last_seen_at IS NOT NULL
         AND last_seen_at < $1::timestamptz
         AND life_status IS DISTINCT FROM 'ARCHIVED'`,
      [thresholdIso]
    );
    return result.rows.map((r) => this.rowToStoredNode(r));
  }

  async findSystemNode(): Promise<StoredNode | null> {
    const result = await this.pool.query(
      `SELECT node_id, node_type, version, owner, provenance_source, provenance_confidence,
              current_projection,
              ST_X(location::geometry) AS location_lng, ST_Y(location::geometry) AS location_lat,
              created_at, updated_at,
              structural_type, life_status, owner_id, last_seen_at, manifest
       FROM nodes WHERE structural_type = 'SYSTEM' LIMIT 1`
    );
    if (result.rowCount === 0) return null;
    return this.rowToStoredNode(result.rows[0]);
  }

  private rowToStoredNode(row: any): StoredNode {
    const hasLocation =
      row.location_lng !== null &&
      row.location_lng !== undefined &&
      row.location_lat !== null &&
      row.location_lat !== undefined;

    return {
      node_id: row.node_id,
      node_type: row.node_type,
      version: row.version,
      owner: row.owner,
      provenance: {
        source: row.provenance_source,
        confidence: Number(row.provenance_confidence),
      },
      current_projection: row.current_projection,
      ...(hasLocation
        ? { location: { lng: Number(row.location_lng), lat: Number(row.location_lat) } }
        : {}),
      created_at: row.created_at,
      updated_at: row.updated_at,
      structural_type: row.structural_type ?? undefined,
      life_status: row.life_status ?? undefined,
      owner_id: row.owner_id ?? null,
      last_seen_at: row.last_seen_at ?? null,
      manifest: row.manifest ?? {},
    };
  }
}
