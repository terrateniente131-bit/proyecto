/**
 * Clase padre abstracta Usuario.
 * Demuestra encapsulamiento (atributos privados/protegidos con getters y setters)
 * y sirve como base para la herencia de Cliente, Dueno y Administrador.
 */
export type RolUsuario = 'cliente' | 'dueno' | 'admin';
export type EstadoUsuario = 'activo' | 'suspendido';
export type EntityId = string | number;

export interface UsuarioProps {
  id: EntityId;
  nombre: string;
  email: string;
  telefono: string;
  ciudad: string;
  rol: RolUsuario;
  estado: EstadoUsuario;
  verificado?: boolean;
  tienePassword?: boolean;
  fechaRegistro?: string;
}

export abstract class Usuario {
  protected _id: EntityId;
  protected _nombre: string;
  protected _email: string;
  protected _telefono: string;
  protected _ciudad: string;
  protected _rol: RolUsuario;
  protected _estado: EstadoUsuario;
  protected _verificado: boolean;
  protected _tienePassword: boolean;
  protected _fechaRegistro: string;

  constructor(props: UsuarioProps) {
    this._id = props.id;
    this._nombre = props.nombre.trim();
    this._email = props.email.trim().toLowerCase();
    this._telefono = props.telefono.trim();
    this._ciudad = props.ciudad.trim() || 'Ayacucho';
    this._rol = props.rol;
    this._estado = props.estado;
    this._verificado = Boolean(props.verificado);
    this._tienePassword = Boolean(props.tienePassword);
    this._fechaRegistro = props.fechaRegistro || new Date().toISOString();
  }

  get id(): EntityId {
    return this._id;
  }

  get nombre(): string {
    return this._nombre;
  }

  set nombre(nuevoNombre: string) {
    if (nuevoNombre.trim().length < 2) {
      throw new Error('El nombre debe tener al menos 2 caracteres.');
    }
    this._nombre = nuevoNombre.trim();
  }

  get email(): string {
    return this._email;
  }

  get telefono(): string {
    return this._telefono;
  }

  set telefono(nuevoTelefono: string) {
    this._telefono = nuevoTelefono.trim();
  }

  get ciudad(): string {
    return this._ciudad;
  }

  set ciudad(nuevaCiudad: string) {
    this._ciudad = nuevaCiudad.trim() || 'Ayacucho';
  }

  get rol(): RolUsuario {
    return this._rol;
  }

  get estado(): EstadoUsuario {
    return this._estado;
  }

  get fechaRegistro(): string {
    return this._fechaRegistro;
  }

  get verificado(): boolean {
    return this._verificado;
  }

  get tienePassword(): boolean {
    return this._tienePassword;
  }

  public estaActivo(): boolean {
    return this._estado === 'activo';
  }

  public estaVerificado(): boolean {
    return this._verificado;
  }

  public cambiarEstado(nuevoEstado: EstadoUsuario): void {
    this._estado = nuevoEstado;
  }

  public cambiarVerificacion(verificado: boolean): void {
    this._verificado = verificado;
  }

  public getIniciales(): string {
    const partes = this._nombre.split(/\s+/).filter(Boolean);
    if (partes.length === 0) return 'US';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[1][0]).toUpperCase();
  }

  public abstract obtenerEtiquetaRol(): string;

  public abstract obtenerPermisos(): string[];

  public toJSON(): UsuarioProps {
    return {
      id: this._id,
      nombre: this._nombre,
      email: this._email,
      telefono: this._telefono,
      ciudad: this._ciudad,
      rol: this._rol,
      estado: this._estado,
      verificado: this._verificado,
      tienePassword: this._tienePassword,
      fechaRegistro: this._fechaRegistro,
    };
  }
}
