import { CoreContext, MotorPlugin, MotorManifest, CanonicalEvent, StoredNode } from '../../../../src/domain/types';
import { ApiGateway, ApiResponse } from './application/ApiGateway';

/**
 * MOTOR API
 *
 * Frontera/adaptador entre el exterior (HTTP) y el CORE. Sigue
 * exactamente el mismo patrón que Motor Mapa (MotorPlugin real,
 * mismo contrato, misma separación domain/application dentro del
 * propio plugin) — no introduce una arquitectura paralela.
 *
 * Diferencia deliberada respecto a Motor Mapa: Motor Mapa reacciona a
 * eventos de dominio (onEvent) porque tiene una responsabilidad de
 * negocio (proyectar ubicaciones). Motor API NO tiene responsabilidad
 * de negocio: solo traduce solicitudes externas en llamadas directas
 * a CoreContext y normaliza la respuesta. Por eso `onEvent` es un
 * no-op documentado, no un descuido.
 *
 * Motor API expone dos métodos adicionales (handleRegisterNode,
 * handleGetNode) que NO forman parte del contrato MotorPlugin — igual
 * que MotorMapa.getProjectionSnapshot() no forma parte de ese
 * contrato. Son el punto de entrada que usa el adaptador HTTP
 * (src/http/api-server.ts) y las pruebas en memoria.
 */
export class MotorApi implements MotorPlugin {
  manifest: MotorManifest = {
    motor_id: 'motor-api',
    version: '1.0.0',
    nodes_recognized: [], // Motor API no es dueño de ningún tipo de Nodo (Ley 1: motores especializados)
    events_emitted: [], // v1 no emite eventos técnicos ni de dominio — ver README.md § Decisiones
    events_subscribed: [], // Motor API no reacciona a eventos: no contiene lógica de negocio
  };

  private gateway: ApiGateway | null = null;

  async onRegister(core: CoreContext): Promise<void> {
    this.gateway = new ApiGateway(core, this.manifest.version);
    console.log('[motor-api] registrado en el Core — CoreContext.registerNode/getNode disponibles vía HTTP.');
  }

  async onEvent(_event: CanonicalEvent): Promise<void> {
    // Intencional: Motor API no contiene lógica de negocio y por lo
    // tanto no reacciona a eventos del CORE. Ver README.md § Decisiones.
  }

  async healthCheck(): Promise<{ status: 'ACTIVE' | 'FAILED'; detail?: string }> {
    if (!this.gateway) {
      return { status: 'FAILED', detail: 'Motor API no fue registrado en el Core.' };
    }
    const stats = this.gateway.stats();
    return {
      status: 'ACTIVE',
      detail: `${stats.requests} solicitudes procesadas, ${stats.errors} errores.`,
    };
  }

  async onUnregister(): Promise<void> {
    this.gateway = null;
    console.log('[motor-api] desenchufado del Core.');
  }

  // ---- Punto de entrada para el adaptador HTTP y las pruebas (fuera del contrato MotorPlugin) ----

  async handleRegisterNode(rawPayload: unknown): Promise<ApiResponse<StoredNode>> {
    if (!this.gateway) throw new Error('Motor API no está registrado en el Core.');
    return this.gateway.registerNode(rawPayload);
  }

  async handleGetNode(nodeIdParam: unknown, query: Record<string, unknown>): Promise<ApiResponse<StoredNode>> {
    if (!this.gateway) throw new Error('Motor API no está registrado en el Core.');
    return this.gateway.getNode(nodeIdParam, query);
  }
}
