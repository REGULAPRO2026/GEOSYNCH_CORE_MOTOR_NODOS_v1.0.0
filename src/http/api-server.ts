import { createServer } from 'http';
import { MotorApi } from '../../motores/src/plugins/motor-api';
import { httpStatusForResponse } from '../../motores/src/plugins/motor-api/application/ApiGateway';

const API_PORT = 3001;

export function startApiServer(motorApi: MotorApi) {
  const server = createServer((req, res) => {

    // POST /api/v1/nodes — registrar Nodo (CoreContext.registerNode)
    if (req.url === '/api/v1/nodes' && req.method === 'POST') {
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
            error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido.', requestId: `REQ-${Date.now()}` },
          }));
          return;
        }

        const response = await motorApi.handleRegisterNode(payload);

        res.writeHead(httpStatusForResponse(response), {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        });

        res.end(JSON.stringify(response));
      });

      return;
    }

    // GET /api/v1/nodes/:id?requestedBy=&purpose= — consultar Nodo (CoreContext.getNode)
    const url = new URL(req.url ?? '/', 'http://localhost');
    const nodeMatch = url.pathname.match(/^\/api\/v1\/nodes\/([^/]+)$/);

    if (nodeMatch && req.method === 'GET') {
      const nodeId = decodeURIComponent(nodeMatch[1]);
      const query = Object.fromEntries(url.searchParams);

      motorApi.handleGetNode(nodeId, query).then((response) => {
        res.writeHead(httpStatusForResponse(response), {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        });

        res.end(JSON.stringify(response));
      });

      return;
    }

    // Ruta desconocida
    res.writeHead(404, {
      'Content-Type': 'application/json; charset=utf-8',
    });

    res.end(JSON.stringify({
      status: 'error',
      error: { code: 'NOT_FOUND', message: 'Ruta no reconocida por el Motor API.', requestId: `REQ-${Date.now()}` },
    }));
  });

  server.listen(API_PORT, () => {
    console.log(
      `[HTTP] Motor API disponible en http://localhost:${API_PORT}/api/v1/nodes`
    );
  });

  return server;
}
