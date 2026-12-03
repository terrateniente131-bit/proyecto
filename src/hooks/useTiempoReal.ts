import { useEffect, useRef } from 'react';
import type { NotificacionItem } from '../services/api.ts';

interface UseTiempoRealOptions {
  token: string | null;
  onAuthNotificaciones?: (lista: NotificacionItem[]) => void;
  onNuevaNotificacion?: (notificacion: NotificacionItem) => void;
  onCatalogoActualizado?: () => void;
  onDuenoActualizado?: () => void;
  onClienteActualizado?: () => void;
  onPerfilActualizado?: () => void;
  onAdminActualizado?: () => void;
}

export function useTiempoReal({
  token,
  onAuthNotificaciones,
  onNuevaNotificacion,
  onCatalogoActualizado,
  onDuenoActualizado,
  onClienteActualizado,
  onPerfilActualizado,
  onAdminActualizado,
}: UseTiempoRealOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(token);
  const callbacksRef = useRef({
    onAuthNotificaciones,
    onNuevaNotificacion,
    onCatalogoActualizado,
    onDuenoActualizado,
    onClienteActualizado,
    onPerfilActualizado,
    onAdminActualizado,
  });

  useEffect(() => {
    callbacksRef.current = {
      onAuthNotificaciones,
      onNuevaNotificacion,
      onCatalogoActualizado,
      onDuenoActualizado,
      onClienteActualizado,
      onPerfilActualizado,
      onAdminActualizado,
    };
  }, [
    onAuthNotificaciones,
    onNuevaNotificacion,
    onCatalogoActualizado,
    onDuenoActualizado,
    onClienteActualizado,
    onPerfilActualizado,
    onAdminActualizado,
  ]);

  useEffect(() => {
    const prevToken = tokenRef.current;
    tokenRef.current = token;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (token && token !== 'cookie') {
        ws.send(JSON.stringify({ tipo: 'auth', token }));
      } else if (token === 'cookie' && prevToken !== 'cookie') {
        ws.close();
      } else if (!token) {
        ws.send(JSON.stringify({ tipo: 'logout' }));
      }
    }
  }, [token]);

  useEffect(() => {
    let cerradoPorEfecto = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let intentos = 0;

    function conectar() {
      if (cerradoPorEfecto) return;
      const protocolo = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocolo}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        intentos = 0;
        const currentToken = tokenRef.current;
        if (currentToken && currentToken !== 'cookie') {
          ws.send(JSON.stringify({ tipo: 'auth', token: currentToken }));
        }
        // Sincronizar catálogo tras reconexión por si hubo cambios mientras estaba desconectado
        callbacksRef.current.onCatalogoActualizado?.();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            tipo?: string;
            notificaciones?: NotificacionItem[];
            notificacion?: NotificacionItem;
          };

          switch (msg.tipo) {
            case 'auth:ok':
              if (Array.isArray(msg.notificaciones)) {
                callbacksRef.current.onAuthNotificaciones?.(msg.notificaciones);
              }
              break;
            case 'notificacion:nueva':
              if (msg.notificacion) {
                callbacksRef.current.onNuevaNotificacion?.(msg.notificacion);
              }
              break;
            case 'catalogo:actualizado':
              callbacksRef.current.onCatalogoActualizado?.();
              break;
            case 'dueno:reservas_actualizadas':
              callbacksRef.current.onDuenoActualizado?.();
              break;
            case 'cliente:reservas_actualizadas':
              callbacksRef.current.onClienteActualizado?.();
              break;
            case 'usuario:perfil_actualizado':
              callbacksRef.current.onPerfilActualizado?.();
              break;
            case 'admin:actualizado':
              callbacksRef.current.onAdminActualizado?.();
              break;
            default:
              break;
          }
        } catch {
          // Ignorar tramas no válidas
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (cerradoPorEfecto) return;
        const delay = Math.min(1000 * 2 ** intentos, 12000);
        intentos += 1;
        reconnectTimer = setTimeout(conectar, delay);
      };

      ws.onerror = () => {
        // El cierre automático activará onclose y el reintento
      };
    }

    conectar();

    return () => {
      cerradoPorEfecto = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);
}
