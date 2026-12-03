import { Horario, type HorarioProps } from './Horario.ts';
import type { EntityId } from './Usuario.ts';

/**
 * Clase Cancha.
 * Modela un campo de grass sintético y mantiene una relación de composición con sus Horarios.
 */
export type TipoFutbol = 'Fútbol 5' | 'Fútbol 6' | 'Fútbol 7' | 'Fútbol 11';
export type EstadoCancha = 'activa' | 'pendiente' | 'inactiva';

export interface CanchaProps {
  id: EntityId;
  duenoId: EntityId;
  duenoNombre?: string;
  duenoVerificado?: boolean;
  nombre: string;
  ciudad: string;
  distrito: string;
  direccion: string;
  tipoFutbol: TipoFutbol;
  precioHora: number;
  descripcion: string;
  servicios: string;
  imagenUrl: string;
  estado: EstadoCancha;
  horarios?: HorarioProps[];
}

export class Cancha {
  private _id: EntityId;
  private _duenoId: EntityId;
  private _duenoNombre: string;
  private _duenoVerificado: boolean;
  private _nombre: string;
  private _ciudad: string;
  private _distrito: string;
  private _direccion: string;
  private _tipoFutbol: TipoFutbol;
  private _precioHora: number;
  private _descripcion: string;
  private _servicios: string;
  private _imagenUrl: string;
  private _estado: EstadoCancha;
  private _horarios: Horario[];

  constructor(props: CanchaProps) {
    if (props.precioHora <= 0) {
      throw new Error('El precio por hora debe ser mayor a cero.');
    }
    this._id = props.id;
    this._duenoId = props.duenoId;
    this._duenoNombre = props.duenoNombre || '';
    this._duenoVerificado = Boolean(props.duenoVerificado);
    this._nombre = props.nombre.trim();
    this._ciudad = props.ciudad.trim();
    this._distrito = props.distrito.trim();
    this._direccion = props.direccion.trim();
    this._tipoFutbol = props.tipoFutbol;
    this._precioHora = Number(props.precioHora);
    this._descripcion = props.descripcion.trim();
    this._servicios = props.servicios.trim();
    this._imagenUrl = props.imagenUrl;
    this._estado = props.estado;
    this._horarios = (props.horarios || []).map((h) => new Horario(h));
  }

  get id(): EntityId {
    return this._id;
  }

  get duenoId(): EntityId {
    return this._duenoId;
  }

  get duenoNombre(): string {
    return this._duenoNombre;
  }

  get duenoVerificado(): boolean {
    return this._duenoVerificado;
  }

  get nombre(): string {
    return this._nombre;
  }

  get ciudad(): string {
    return this._ciudad;
  }

  get distrito(): string {
    return this._distrito;
  }

  get direccion(): string {
    return this._direccion;
  }

  get tipoFutbol(): TipoFutbol {
    return this._tipoFutbol;
  }

  get precioHora(): number {
    return this._precioHora;
  }

  set precioHora(nuevoPrecio: number) {
    if (nuevoPrecio <= 0) {
      throw new Error('El precio por hora debe ser mayor a cero.');
    }
    this._precioHora = nuevoPrecio;
  }

  get descripcion(): string {
    return this._descripcion;
  }

  get servicios(): string {
    return this._servicios;
  }

  get imagenUrl(): string {
    return this._imagenUrl;
  }

  get estado(): EstadoCancha {
    return this._estado;
  }

  get horarios(): Horario[] {
    return [...this._horarios];
  }

  public estaActiva(): boolean {
    return this._estado === 'activa';
  }

  public agregarHorario(horario: Horario): void {
    this._horarios.push(horario);
  }

  public obtenerHorariosDisponibles(): Horario[] {
    return this._horarios.filter((h) => h.estaDisponible());
  }

  public calcularCosto(cantidadHoras = 1): number {
    return this._precioHora * cantidadHoras;
  }

  public listaServicios(): string[] {
    return this._servicios
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  public toJSON(): CanchaProps {
    return {
      id: this._id,
      duenoId: this._duenoId,
      duenoNombre: this._duenoNombre,
      duenoVerificado: this._duenoVerificado,
      nombre: this._nombre,
      ciudad: this._ciudad,
      distrito: this._distrito,
      direccion: this._direccion,
      tipoFutbol: this._tipoFutbol,
      precioHora: this._precioHora,
      descripcion: this._descripcion,
      servicios: this._servicios,
      imagenUrl: this._imagenUrl,
      estado: this._estado,
      horarios: this._horarios.map((h) => h.toJSON()),
    };
  }
}
