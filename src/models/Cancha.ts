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
  pagoTitular?: string;
  pagoYape?: string;
  pagoPlin?: string;
  pagoCuenta?: string;
  pagoQrUrl?: string;
  pagoAceptaEfectivo?: boolean;
  pagoInstrucciones?: string;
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
  private _pagoTitular: string;
  private _pagoYape: string;
  private _pagoPlin: string;
  private _pagoCuenta: string;
  private _pagoQrUrl: string;
  private _pagoAceptaEfectivo: boolean;
  private _pagoInstrucciones: string;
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
    this._pagoTitular = (props.pagoTitular || '').trim();
    this._pagoYape = (props.pagoYape || '').trim();
    this._pagoPlin = (props.pagoPlin || '').trim();
    this._pagoCuenta = (props.pagoCuenta || '').trim();
    this._pagoQrUrl = (props.pagoQrUrl || '').trim();
    this._pagoAceptaEfectivo = props.pagoAceptaEfectivo !== false;
    this._pagoInstrucciones = (props.pagoInstrucciones || '').trim();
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

  get pagoTitular(): string {
    return this._pagoTitular;
  }

  get pagoYape(): string {
    return this._pagoYape;
  }

  get pagoPlin(): string {
    return this._pagoPlin;
  }

  get pagoCuenta(): string {
    return this._pagoCuenta;
  }

  get pagoQrUrl(): string {
    return this._pagoQrUrl;
  }

  get pagoAceptaEfectivo(): boolean {
    return this._pagoAceptaEfectivo;
  }

  get pagoInstrucciones(): string {
    return this._pagoInstrucciones;
  }

  get horarios(): Horario[] {
    return [...this._horarios];
  }

  public estaActiva(): boolean {
    return this._estado === 'activa';
  }

  public tieneMetodosDigitales(): boolean {
    return Boolean(this._pagoYape || this._pagoPlin || this._pagoCuenta || this._pagoQrUrl);
  }

  public aceptaMetodo(metodo: 'Yape' | 'Plin' | 'Tarjeta' | 'Efectivo'): boolean {
    switch (metodo) {
      case 'Yape':
        return Boolean(this._pagoYape || this._pagoQrUrl);
      case 'Plin':
        return Boolean(this._pagoPlin || this._pagoQrUrl);
      case 'Tarjeta':
        return Boolean(this._pagoCuenta);
      case 'Efectivo':
        return this._pagoAceptaEfectivo;
      default:
        return false;
    }
  }

  public resumenMetodosPago(): string[] {
    const lista: string[] = [];
    if (this._pagoYape) lista.push('Yape');
    if (this._pagoPlin) lista.push('Plin');
    if (this._pagoQrUrl) lista.push('QR');
    if (this._pagoCuenta) lista.push('Transferencia / Tarjeta');
    if (this._pagoAceptaEfectivo) lista.push('Efectivo en cancha');
    return lista;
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
      pagoTitular: this._pagoTitular,
      pagoYape: this._pagoYape,
      pagoPlin: this._pagoPlin,
      pagoCuenta: this._pagoCuenta,
      pagoQrUrl: this._pagoQrUrl,
      pagoAceptaEfectivo: this._pagoAceptaEfectivo,
      pagoInstrucciones: this._pagoInstrucciones,
      horarios: this._horarios.map((h) => h.toJSON()),
    };
  }
}
