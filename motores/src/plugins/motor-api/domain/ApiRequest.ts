/**
 * DOMINIO DEL MOTOR — motor-api
 *
 * Value objects y validación estructural pura: no conoce CoreContext,
 * HTTP, ni infraestructura. Mismo principio de neutralidad tecnológica
 * (Ley 9 del Core) aplicado dentro del propio plugin — igual que
 * domain/MapLocation.ts en motor-mapa.
 *
 * IMPORTANTE: esta validación es estrictamente ESTRUCTURAL (tipos,
 * presencia de campos). Las invariantes de negocio (Cero Datos
 * Huérfanos, duplicados, permisos) siguen viviendo exclusivamente en
 * el CORE (NodeIdentityService, PermissionEngine) — el Motor API no
 * las duplica ni las reinterpreta. Ver README.md § Decisiones.
 */

export class InvalidApiRequestError extends Error {}

// ---------- Registrar Nodo ----------

export interface RegisterNodeApiRequest {
  requestedBy: string;
  node: {
    node_id: string;
    node_type: string;
    owner: string;
    provenance: {
      source: string;
      confidence: number;
      last_validated?: string;
    };
    current_projection?: Record<string, unknown>;
    location?: { lat: number; lng: number };
  };
}

/**
 * Valida la forma de una solicitud de registro de Nodo recibida por
 * HTTP. No valida reglas de negocio (eso lo hace NodeIdentityService
 * dentro de core.registerNode) — solo que el payload tenga la forma
 * mínima para poder invocar CoreContext.registerNode sin reventar.
 */
export function parseRegisterNodeRequest(payload: unknown): RegisterNodeApiRequest {
  const problems: string[] = [];

  if (typeof payload !== 'object' || payload === null) {
    throw new InvalidApiRequestError('El cuerpo de la solicitud debe ser un objeto JSON.');
  }

  const body = payload as Record<string, unknown>;

  if (typeof body.requestedBy !== 'string' || body.requestedBy.length === 0) {
    problems.push('requestedBy (debe ser string no vacío — identifica al actor solicitante)');
  }

  const node = body.node;
  if (typeof node !== 'object' || node === null) {
    problems.push('node (debe ser un objeto)');
  } else {
    const n = node as Record<string, unknown>;
    if (typeof n.node_id !== 'string' || n.node_id.length === 0) problems.push('node.node_id (string no vacío)');
    if (typeof n.node_type !== 'string' || n.node_type.length === 0) problems.push('node.node_type (string no vacío)');
    if (typeof n.owner !== 'string' || n.owner.length === 0) problems.push('node.owner (string no vacío)');

    const provenance = n.provenance;
    if (typeof provenance !== 'object' || provenance === null) {
      problems.push('node.provenance (debe ser un objeto)');
    } else {
      const p = provenance as Record<string, unknown>;
      if (typeof p.source !== 'string' || p.source.length === 0) problems.push('node.provenance.source (string no vacío)');
      if (typeof p.confidence !== 'number' || Number.isNaN(p.confidence)) problems.push('node.provenance.confidence (number)');
    }
  }

  if (problems.length > 0) {
    throw new InvalidApiRequestError(
      `Solicitud de registro de Nodo inválida. Campos con problema: ${problems.join(', ')}`
    );
  }

  const n = node as Record<string, unknown>;
  const provenance = n.provenance as Record<string, unknown>;

  return {
    requestedBy: body.requestedBy as string,
    node: {
      node_id: n.node_id as string,
      node_type: n.node_type as string,
      owner: n.owner as string,
      provenance: {
        source: provenance.source as string,
        confidence: provenance.confidence as number,
        ...(typeof provenance.last_validated === 'string' ? { last_validated: provenance.last_validated } : {}),
      },
      ...(typeof n.current_projection === 'object' && n.current_projection !== null
        ? { current_projection: n.current_projection as Record<string, unknown> }
        : {}),
      ...(isValidLocation(n.location) ? { location: n.location as { lat: number; lng: number } } : {}),
    },
  };
}

function isValidLocation(value: unknown): value is { lat: number; lng: number } {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.lat === 'number' && typeof v.lng === 'number';
}

// ---------- Consultar Nodo ----------

export interface GetNodeApiRequest {
  nodeId: string;
  requestedBy: string;
  purpose: string;
}

/**
 * Valida una solicitud de consulta de Nodo. `nodeId` llega desde la
 * ruta HTTP (ej. /api/v1/nodes/:id); `requestedBy` y `purpose` desde
 * los query params, porque CoreContext.getNode los exige y el Motor
 * API no puede inventarlos ni asumir un valor por defecto — eso sería
 * lógica de negocio (decidir quién pregunta y para qué).
 */
export function parseGetNodeRequest(
  nodeIdParam: unknown,
  query: Record<string, unknown>
): GetNodeApiRequest {
  const problems: string[] = [];

  if (typeof nodeIdParam !== 'string' || nodeIdParam.length === 0) {
    problems.push('nodeId (segmento de ruta, debe ser string no vacío)');
  }
  if (typeof query.requestedBy !== 'string' || query.requestedBy.length === 0) {
    problems.push('requestedBy (query param, string no vacío — identifica al actor solicitante)');
  }
  if (typeof query.purpose !== 'string' || query.purpose.length === 0) {
    problems.push('purpose (query param, string no vacío — propósito de la consulta, Ley 4)');
  }

  if (problems.length > 0) {
    throw new InvalidApiRequestError(
      `Solicitud de consulta de Nodo inválida. Campos con problema: ${problems.join(', ')}`
    );
  }

  return {
    nodeId: nodeIdParam as string,
    requestedBy: query.requestedBy as string,
    purpose: query.purpose as string,
  };
}

// ---------- Error local: Nodo no encontrado ----------

/**
 * CoreContext.getNode devuelve `null` cuando el Nodo no existe (no
 * lanza excepción — es una respuesta legítima). El Motor API traduce
 * ese `null` a este error local únicamente para reutilizar el mismo
 * camino de normalización de errores que el resto de las operaciones;
 * no representa un rechazo del CORE.
 */
export class NodeNotFoundError extends Error {}
