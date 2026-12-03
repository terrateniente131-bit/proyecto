import { Usuario, type EntityId, type UsuarioProps } from './Usuario.ts';
import type { Cancha } from './Cancha.ts';
import type { Reserva } from './Reserva.ts';

/**
 * Clase Administrador (hereda de Usuario).
 * Administra usuarios, supervisa canchas y controla el funcionamiento general de la plataforma.
 */
export class Administrador extends Usuario {
  constructor(props: Omit<UsuarioProps, 'rol'>) {
    super({ ...props, rol: 'admin' });
  }

  public obtenerEtiquetaRol(): string {
    return 'Administrador';
  }

  public obtenerPermisos(): string[] {
    return [
      'administrar_usuarios',
      'verificar_duenos',
      'supervisar_canchas',
      'aprobar_canchas',
      'controlar_plataforma',
    ];
  }

  public puedeCambiarEstadoUsuario(usuarioObjetivoId: EntityId): boolean {
    return this.estaActivo() && usuarioObjetivoId !== this.id;
  }

  public puedeVerificarDueno(usuarioObjetivo: Usuario): boolean {
    return this.estaActivo() && usuarioObjetivo.rol === 'dueno' && usuarioObjetivo.id !== this.id;
  }

  public obtenerResumenPlataforma(
    usuarios: Usuario[],
    canchas: Cancha[],
    reservas: Reserva[],
  ): {
    totalUsuarios: number;
    totalCanchasActivas: number;
    canchasPendientes: number;
    volumenTotalSoles: number;
  } {
    return {
      totalUsuarios: usuarios.length,
      totalCanchasActivas: canchas.filter((c) => c.estado === 'activa').length,
      canchasPendientes: canchas.filter((c) => c.estado === 'pendiente').length,
      volumenTotalSoles: reservas
        .filter((r) => r.estado !== 'cancelada')
        .reduce((total, r) => total + r.montoTotal, 0),
    };
  }
}
