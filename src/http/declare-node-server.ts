import { createServer } from 'http';
import { MotorNodosService } from '../domain/services/MotorNodosService';
import { CoreContext, DeclareNodeInput } from '../domain/types';

const DECLARE_NODE_PORT = 3002;

/**
 * Identificador técnico del puente para el campo `emitted_by_motor`.
 * No es un Motor: no implementa MotorPlugin, no se registra en
 * PluginRegistry.active, no tiene manifest ni eventos suscritos.
 * Es solo la etiqueta que CoreContext.emitEvent() exige para
 * encadenar el evento (ver PluginRegistry.buildContextFor).
 */
const BRIDGE_LABEL = 'composition-bridge';

/**
 * ADAPTADOR HTTP + PUENTE DE COMPOSICIÓN — Nodos → Mapa.
 *
 * Este archivo vive en la capa de composición (src/http/, igual que
 * api-server.ts y map-server.ts), no en el dominio ni dentro de un
 * Motor. Motor Nodos no conoce Motor Mapa; Motor Mapa no conoce
 * Motor Nodos. El conocimiento de ambos vive exclusivamente aquí,
 * inyectado desde la raíz de composición (server.ts).
 *
 * Flujo:
 *   POST /api/v1/nodos/declare
 *     → motorNodosService.declareNode(input)
 *     → si stored.location existe: bridgeContext.emitEvent(LOCATION_CREATED)
 *
 * Si declareNode() falla, no se emite ningún evento y el error se
 * propaga tal cual al llamador HTTP. Si el nodo no tiene location,
 * tampoco se emite nada. No hay reintentos ni colas.
 */
export function startDeclareNodeServer(
  motorNodosService: MotorNodosService,
  bridgeContext: CoreContext
) {
  const server = createServer((req, res) => {
    if (req.url === '/api/v1/nodos/declare' && req.method === 'POST') {
      let body = '';

      req.on('data', (chunk) => {
        body += chunk;
      });

      req.on('end', async () => {
        let payload: unknown;

        try {
          payload = body.length > 0 ? JSON.parse(body) : {};
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({
            status: 'error',
            error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido.' },
          }));
          return;
        }

        try {
          const stored = await motorNodosService.declareNode(payload as DeclareNodeInput);

          // Puente: solo si declareNode() tuvo éxito Y el nodo tiene location.
          if (stored.location) {
            const manifestName = stored.manifest?.name;

            await bridgeContext.emitEvent({
              type: 'LOCATION_CREATED',
              source_node: stored.node_id,
              payload: {
                id: stored.node_id,
                name: typeof manifestName === 'string' && manifestName.length > 0
                  ? manifestName
                  : stored.node_id,
                latitude: stored.location.lat,
                longitude: stored.location.lng,
              },
              provenance: { source: BRIDGE_LABEL },
              emitted_by_motor: BRIDGE_LABEL,
            });
          }

          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
          });
          res.end(JSON.stringify({ status: 'success', data: stored }));
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          res.writeHead(422, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({
            status: 'error',
            error: { code: 'CORE_REJECTED', message },
          }));
        }
      });

      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      status: 'error',
      error: { code: 'NOT_FOUND', message: 'Ruta no reconocida por el puente Nodos→Mapa.' },
    }));
  });

  server.listen(DECLARE_NODE_PORT, () => {
    console.log(
      `[HTTP] Puente Nodos→Mapa disponible en http://localhost:${DECLARE_NODE_PORT}/api/v1/nodos/declare`
    );
  });

  return server;
}
