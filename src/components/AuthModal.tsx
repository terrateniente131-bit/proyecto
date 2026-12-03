import { useEffect, useState, type FormEvent } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { Eye, EyeOff, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import type { UsuarioConcreto } from '../models/index.ts';
import {
  configurarAdminUnico,
  iniciarSesion,
  iniciarSesionAdminUnico,
  obtenerEstadoAdminUnico,
  registrarUsuario,
} from '../services/api.ts';
import { iniciarSesionGoogle, registrarPerfilUsuario } from '../services/firebaseApi.ts';

type ModoAuth = 'login' | 'register' | 'admin';

interface AuthModalProps {
  abierto: boolean;
  modoInicial?: ModoAuth;
  firebasePendiente?: FirebaseUser | null;
  onCerrar: () => void;
  onAutenticado: (usuario: UsuarioConcreto) => void;
  onLocalAutenticado: (token: string, usuario: UsuarioConcreto) => void;
  onAdminAutenticado: (token: string, usuario: UsuarioConcreto) => void;
}

const CIUDADES_DISPONIBLES = ['Ayacucho', 'Huancayo', 'Cusco', 'Lima'];

export function AuthModal({
  abierto,
  modoInicial = 'login',
  firebasePendiente = null,
  onCerrar,
  onAutenticado,
  onLocalAutenticado,
  onAdminAutenticado,
}: AuthModalProps) {
  const [modo, setModo] = useState<ModoAuth>(modoInicial);
  const [usuarioGooglePendiente, setUsuarioGooglePendiente] = useState<FirebaseUser | null>(
    firebasePendiente,
  );

  // Registro e ingreso con celular y contraseña (sin requerir correo)
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [emailOpcional, setEmailOpcional] = useState('');
  const [ciudad, setCiudad] = useState('Ayacucho');
  const [rolRegistro, setRolRegistro] = useState<'cliente' | 'dueno'>('cliente');
  const [passwordRegistro, setPasswordRegistro] = useState('');
  const [mostrarPassRegistro, setMostrarPassRegistro] = useState(false);

  const [identificadorLogin, setIdentificadorLogin] = useState('');
  const [passwordLogin, setPasswordLogin] = useState('');
  const [mostrarPassLogin, setMostrarPassLogin] = useState(false);

  // Credenciales cuenta única cifrada de Administrador
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [verificandoAdmin, setVerificandoAdmin] = useState<boolean>(false);
  const [adminId, setAdminId] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [mostrarPasswordAdmin, setMostrarPasswordAdmin] = useState(false);

  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierto) return;
    setError('');
    setPasswordRegistro('');
    setPasswordLogin('');
    setMostrarPassRegistro(false);
    setMostrarPassLogin(false);
    setAdminId('');
    setAdminPassword('');
    setMostrarPasswordAdmin(false);
    setUsuarioGooglePendiente(firebasePendiente);
    if (firebasePendiente) {
      setModo('register');
      setNombre(firebasePendiente.displayName || '');
    } else {
      setModo(modoInicial);
    }
  }, [abierto, modoInicial, firebasePendiente]);

  useEffect(() => {
    if (!abierto || modo !== 'admin') return;
    let cancelado = false;
    setVerificandoAdmin(true);
    obtenerEstadoAdminUnico()
      .then((res) => {
        if (!cancelado) {
          setAdminConfigured(res.configured);
        }
      })
      .catch(() => {
        if (!cancelado) {
          setAdminConfigured(true);
        }
      })
      .finally(() => {
        if (!cancelado) {
          setVerificandoAdmin(false);
        }
      });
    return () => {
      cancelado = true;
    };
  }, [abierto, modo]);

  if (!abierto) return null;

  async function manejarLoginGoogle() {
    setError('');
    setCargando(true);
    try {
      const res = await iniciarSesionGoogle();
      if (!res.needsProfile) {
        onAutenticado(res.usuario);
        onCerrar();
      } else {
        setUsuarioGooglePendiente(res.firebaseUser);
        setNombre(res.firebaseUser.displayName || '');
        setModo('register');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.',
      );
    } finally {
      setCargando(false);
    }
  }

  async function manejarLoginLocal(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      const res = await iniciarSesion({
        identificador: identificadorLogin.trim(),
        password: passwordLogin,
      });
      setPasswordLogin('');
      onLocalAutenticado(res.token, res.usuario);
      onCerrar();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Número, correo o contraseña incorrectos.',
      );
    } finally {
      setCargando(false);
    }
  }

  async function manejarRegistroCompleto(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCargando(true);

    try {
      if (usuarioGooglePendiente) {
        const perfil = await registrarPerfilUsuario(usuarioGooglePendiente, {
          nombre: nombre.trim() || usuarioGooglePendiente.displayName || 'Usuario Pukllay',
          telefono: telefono.trim(),
          ciudad,
          rol: rolRegistro,
        });
        onAutenticado(perfil);
        onCerrar();
        return;
      }

      const res = await registrarUsuario({
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        email: emailOpcional.trim() || undefined,
        ciudad,
        rol: rolRegistro,
        password: passwordRegistro,
      });

      setPasswordRegistro('');
      onLocalAutenticado(res.token, res.usuario);
      onCerrar();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo completar el registro de la cuenta.',
      );
    } finally {
      setCargando(false);
    }
  }

  async function manejarAccesoAdminUnico(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      const res = adminConfigured
        ? await iniciarSesionAdminUnico({
            adminId: adminId.trim(),
            password: adminPassword,
          })
        : await configurarAdminUnico({
            adminId: adminId.trim(),
            password: adminPassword,
          });
      setAdminPassword('');
      onAdminAutenticado(res.token, res.usuario);
      onCerrar();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo verificar las credenciales del administrador.',
      );
    } finally {
      setCargando(false);
    }
  }

  const completandoPerfil = Boolean(usuarioGooglePendiente);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-titulo"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-titulo" className="font-display text-2xl font-bold text-stone-950">
              {completandoPerfil
                ? 'Completa tu Perfil'
                : modo === 'login'
                  ? 'Iniciar Sesión'
                  : modo === 'register'
                    ? 'Crear Cuenta'
                    : 'Acceso Administrador'}
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              {completandoPerfil
                ? `Conectado con ${usuarioGooglePendiente?.email}. Elige tu tipo de cuenta para continuar.`
                : modo === 'login'
                  ? 'Ingresa con tu número de celular (o correo) y tu contraseña.'
                  : modo === 'register'
                    ? 'Regístrate con tu número de celular y contraseña. No necesitas correo obligatorio.'
                    : 'Acceso exclusivo mediante la cuenta única cifrada del administrador.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar ventana"
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!completandoPerfil && (
          <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setModo('login');
                setError('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                modo === 'login'
                  ? 'bg-white text-stone-950 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Ingresar
            </button>
            <button
              type="button"
              onClick={() => {
                setModo('register');
                setError('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                modo === 'register'
                  ? 'bg-white text-stone-950 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Registrarse
            </button>
            <button
              type="button"
              onClick={() => {
                setModo('admin');
                setError('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                modo === 'admin'
                  ? 'bg-white text-stone-950 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Administrador
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {modo === 'register' || completandoPerfil ? (
          <form onSubmit={manejarRegistroCompleto} className="mt-5 space-y-4">
            <div>
              <span className="block text-xs font-semibold text-stone-700">Tipo de cuenta</span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRolRegistro('cliente')}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    rolRegistro === 'cliente'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-stone-200 text-stone-700 hover:border-stone-300'
                  }`}
                >
                  Cliente (Reservar)
                </button>
                <button
                  type="button"
                  onClick={() => setRolRegistro('dueno')}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    rolRegistro === 'dueno'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-stone-200 text-stone-700 hover:border-stone-300'
                  }`}
                >
                  Dueño de Cancha
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="auth-nombre" className="block text-xs font-semibold text-stone-700">
                Nombre completo
              </label>
              <input
                id="auth-nombre"
                type="text"
                required
                minLength={2}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Luis Ayala Quispe"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-tel" className="block text-xs font-semibold text-stone-700">
                  Número de celular {!completandoPerfil && <span className="text-red-600">*</span>}
                </label>
                <input
                  id="auth-tel"
                  type="tel"
                  required={!completandoPerfil}
                  minLength={6}
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="966 123 456"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-ciudad" className="block text-xs font-semibold text-stone-700">
                  Ciudad
                </label>
                <select
                  id="auth-ciudad"
                  value={ciudad}
                  onChange={(e) => setCiudad(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                >
                  {CIUDADES_DISPONIBLES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!completandoPerfil && (
              <>
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-stone-700">
                    Contraseña <span className="text-red-600">*</span>
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="auth-password"
                      type={mostrarPassRegistro ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={passwordRegistro}
                      onChange={(e) => setPasswordRegistro(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-lg border border-stone-300 py-2 pl-3 pr-10 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarPassRegistro((v) => !v)}
                      aria-label={mostrarPassRegistro ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-500 hover:text-stone-800"
                    >
                      {mostrarPassRegistro ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-email-opt" className="block text-xs font-semibold text-stone-700">
                    Correo electrónico <span className="font-normal text-stone-500">(opcional)</span>
                  </label>
                  <input
                    id="auth-email-opt"
                    type="email"
                    value={emailOpcional}
                    onChange={(e) => setEmailOpcional(e.target.value)}
                    placeholder="Si no tienes correo, déjalo vacío"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={cargando}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
            >
              {cargando
                ? 'Creando cuenta...'
                : completandoPerfil
                  ? 'Guardar Cuenta y Entrar'
                  : 'Crear Cuenta'}
            </button>
          </form>
        ) : modo === 'admin' ? (
          <form onSubmit={manejarAccesoAdminUnico} className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                {adminConfigured
                  ? 'Cuenta única protegida con cifrado scrypt. Solo el ID autorizado puede ingresar.'
                  : 'Configuración inicial única: define el ID y contraseña cifrada del administrador.'}
              </span>
            </div>

            <div>
              <label htmlFor="admin-user-id" className="block text-xs font-semibold text-stone-700">
                ID de usuario
              </label>
              <input
                id="admin-user-id"
                type="text"
                required
                autoComplete="username"
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                placeholder="Ingresa el ID único"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-stone-700">
                Contraseña
              </label>
              <div className="relative mt-1">
                <input
                  id="admin-password"
                  type={mostrarPasswordAdmin ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={adminConfigured ? 'current-password' : 'new-password'}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-stone-300 py-2 pl-3 pr-10 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setMostrarPasswordAdmin((prev) => !prev)}
                  aria-label={mostrarPasswordAdmin ? 'Ocultar contraseña' : 'Ver contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-500 hover:text-stone-800"
                >
                  {mostrarPasswordAdmin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={cargando || verificandoAdmin}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-60"
            >
              <LockKeyhole className="h-4 w-4" />
              <span>
                {cargando
                  ? 'Verificando...'
                  : verificandoAdmin
                    ? 'Comprobando cuenta...'
                    : adminConfigured
                      ? 'Ingresar como Administrador'
                      : 'Guardar Cuenta Única y Entrar'}
              </span>
            </button>

            <p className="text-center text-xs text-stone-500">
              Solo la cuenta única registrada puede acceder al dashboard de administración.
            </p>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <form onSubmit={manejarLoginLocal} className="space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-semibold text-stone-700">
                  Número de celular o correo
                </label>
                <input
                  id="login-id"
                  type="text"
                  required
                  autoComplete="username"
                  value={identificadorLogin}
                  onChange={(e) => setIdentificadorLogin(e.target.value)}
                  placeholder="Ej. 966123456"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-pass" className="block text-xs font-semibold text-stone-700">
                  Contraseña
                </label>
                <div className="relative mt-1">
                  <input
                    id="login-pass"
                    type={mostrarPassLogin ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={passwordLogin}
                    onChange={(e) => setPasswordLogin(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-stone-300 py-2 pl-3 pr-10 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassLogin((v) => !v)}
                    aria-label={mostrarPassLogin ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-500 hover:text-stone-800"
                  >
                    {mostrarPassLogin ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={cargando}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {cargando ? 'Ingresando...' : 'Ingresar'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-stone-200" />
              <span className="mx-3 shrink text-xs text-stone-400">o si prefieres</span>
              <div className="flex-grow border-t border-stone-200" />
            </div>

            <button
              type="button"
              disabled={cargando}
              onClick={manejarLoginGoogle}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-50 disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                />
              </svg>
              <span>Continuar con Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
