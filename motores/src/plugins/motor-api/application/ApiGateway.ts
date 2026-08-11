import { CoreContext, StoredNode } from '../../../../../src/domain/types';
import {
  parseRegisterNodeRequest,
  parseGetNodeRequest,
  InvalidApiRequestError,
  NodeNotFoundError,
} from '../domain/ApiRequest';

/**
 * APLICACIÓN DEL MOTOR — motor-api
 *
 * ApiGateway es la ÚNICA pieza que conoce simultáneamente el
 * `CoreContext` (el motor ya registrado en el CORE) y el formato de
 * solicitud/respuesta HTTP-neutral. No conoce HTTP en sí (eso vive en
 * src/http/api-server.ts) — recibe payloads ya deserializados y
 * devuelve objetos planos serializables, nunca un objeto `Response`
 * de ningún framework concreto.
 *
 * Responsabilidad única: recibir, validar estructuralmente, enrutar
 * hacia CoreContext y normalizar la respuesta. No decide reglas de
 * negocio — esas ya las aplicó el CORE (NodeIdentityService,
 * PermissionEngine) antes de que esta clase reciba control o error.
 */

export interface ApiMeta {
  version: string;
  timestamp: string;
}

export interface ApiSuccessResponse<T> {
  status: 'success';
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  status: 'error';
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/**
 * Traduce el código de error normalizado a un status HTTP. Función
 * pura — vive aquí (aplicación del motor) y no en el adaptador HTTP,
 * porque el mapeo código→status es parte del contrato de la API, no
 * un detalle del transporte. El adaptador HTTP solo la invoca.
 */
export function httpStatusForResponse(response: ApiResponse<unknown>): number {
  if (response.status === 'success') return 200;
  switch (response.error.code) {
    case 'INVALID_REQUEST':
      return 400;
    case 'NODE_NOT_FOUND':
      return 404;
    case 'CORE_REJECTED':
      return 422;
    default:
      return 500;
  }
}

export class ApiGateway {
  private requestCount = 0;
  private errorCount = 0;

  constructor(
    private readonly core: CoreContext,
    private readonly apiVersion: string
  ) {}

  async registerNode(rawPayload: unknown): Promise<ApiResponse<StoredNode>> {
    this.requestCount++;
    try {
      const parsed = parseRegisterNodeRequest(rawPayload);
      const stored = await this.core.registerNode(parsed.node, parsed.requestedBy);
      return this.success(stored);
    } catch (err) {
      this.errorCount++;
      return this.failure(err);
    }
  }

  async getNode(nodeIdParam: unknown, query: Record<string, unknown>): Promise<ApiResponse<StoredNode>> {
    this.requestCount++;
    try {
      const parsed = parseGetNodeRequest(nodeIdParam, query);
      const node = await this.core.getNode(parsed.nodeId, parsed.requestedBy, parsed.purpose);
      if (!node) {
        throw new NodeNotFoundError(`El Nodo '${parsed.nodeId}' no existe.`);
      }
      return this.success(node);
    } catch (err) {
      this.errorCount++;
      return this.failure(err);
    }
  }

  stats(): { requests: number; errors: number } {
    return { requests: this.requestCount, errors: this.errorCount };
  }

  private success<T>(data: T): ApiSuccessResponse<T> {
    return {
      status: 'success',
      data,
      meta: { version: this.apiVersion, timestamp: new Date().toISOString() },
    };
  }

  /**
   * Normaliza CUALQUIER error en la misma forma, sin importar clases
   * de error internas del CORE (OrphanNodeError, DuplicateNodeError,
   * PermissionDeniedError, etc.) — igual que toy-motor.ts hace con
   * `err instanceof Error ? err.message : String(err)`. Importar esas
   * clases aquí acoplaría el Motor API a la implementación interna
   * del CORE, violando "no acceder a estructuras internas de otro
   * motor". El mensaje se conserva porque el CORE ya lo redacta de
   * forma segura para el consumidor (ver NodeIdentityService,
   * PermissionEngine) — el Motor API no lo reescribe ni lo censura.
   */
  private failure(err: unknown): ApiErrorResponse {
    const requestId = `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    if (err instanceof InvalidApiRequestError) {
      return { status: 'error', error: { code: 'INVALID_REQUEST', message: err.message, requestId } };
    }
    if (err instanceof NodeNotFoundError) {
      return { status: 'error', error: { code: 'NODE_NOT_FOUND', message: err.message, requestId } };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { status: 'error', error: { code: 'CORE_REJECTED', message, requestId } };
  }
}
