import { useState } from 'react';
import { ArrowLeft, BadgeCheck, Calendar, Clock, MapPin, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { Cancha, Horario, Reserva, type TipoFutbol, type UsuarioConcreto } from '../models/index.ts';
import {
  agruparPorFranja,
  formatearFechaAmigable,
  formatearHoraCompacta12,
  formatearRango12,
  obtenerFechaLocalISO,
  obtenerResumenJornada,
} from '../utils/horarios.ts';

interface ExplorarViewProps {
  usuario: UsuarioConcreto | null;
  reservasCliente?: Reserva[];
  canchas: Cancha[];
  cargando: boolean;
  ciudad: string;
  distrito: string;
  tipoFutbol: string;
  busqueda: string;
  fecha: string;
  onCambiarCiudad: (v: string) => void;
  onCambiarDistrito: (v: string) => void;
  onCambiarTipo: (v: string) => void;
  onCambiarBusqueda: (v: string) => void;
  onCambiarFecha: (v: string) => void;
  onSeleccionarCancha: (cancha: Cancha, horarioPreseleccionado?: Horario) => void;
  onIrAPanelDueno: () => void;
  onIrAMisReservas: () => void;
  onIrAPanelAdmin: () => void;
}

const CIUDADES = ['Ayacucho', 'Todas', 'Huancayo', 'Cusco', 'Lima'];
const DISTRITOS_AYACUCHO = [
  'Todos',
  'Huamanga',
  'San Juan Bautista',
  'Jesús Nazareno',
  'Andrés Avelino Cáceres',
  'Carmen Alto',
];
const TIPOS_FUTBOL: Array<'Todos' | TipoFutbol> = [
  'Todos',
  'Fútbol 5',
  'Fútbol 6',
  'Fútbol 7',
  'Fútbol 11',
];

function sumarDiasISO(dias: number): string {
  return obtenerFechaLocalISO(dias);
}

function CanchaImagen({ src, alt }: { src: string; alt: string }) {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-900 via-emerald-800 to-stone-900 p-6 text-center text-white">
        <span className="font-display text-lg font-bold">{alt}</span>
        <span className="mt-1 text-xs text-emerald-200">Campo de grass sintético</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setError(true)}
      className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

export function ExplorarView({
  usuario,
  reservasCliente = [],
  canchas,
  cargando,
  ciudad,
  distrito,
  tipoFutbol,
  busqueda,
  fecha,
  onCambiarCiudad,
  onCambiarDistrito,
  onCambiarTipo,
  onCambiarBusqueda,
  onCambiarFecha,
  onSeleccionarCancha,
  onIrAPanelDueno,
  onIrAMisReservas,
  onIrAPanelAdmin,
}: ExplorarViewProps) {
  const [heroError, setHeroError] = useState(false);
  const hoyISO = sumarDiasISO(0);
  const mananaISO = sumarDiasISO(1);

  const esCliente = usuario?.rol === 'cliente';
  const esDuenoOAdmin = usuario?.rol === 'dueno' || usuario?.rol === 'admin';
  const proximaReserva =
    reservasCliente.find((r) => r.estado === 'confirmada' || r.estado === 'pendiente') || null;
  const reservasActivasCliente = reservasCliente.filter(
    (r) => r.estado === 'confirmada' || r.estado === 'pendiente',
  ).length;

  function saltarADistrito(dist: string) {
    onCambiarCiudad('Ayacucho');
    onCambiarDistrito(dist);
    const el = document.getElementById('catalogo-canchas');
    el?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className="space-y-10 pb-16">
      {esDuenoOAdmin ? (
        /* Vista Previa Compacta cuando Dueño o Admin revisan el catálogo público */
        <section className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
            <div>
              <p className="text-xs font-semibold text-emerald-800">
                {usuario.rol === 'admin'
                  ? 'Supervisión del catálogo público · Administrador'
                  : 'Vista previa de jugador · Propietario'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-stone-950">
                Canchas publicadas en Pukllay Sport
              </h1>
              <p className="mt-0.5 text-sm text-stone-600">
                Así visualizan los jugadores la disponibilidad y horarios en tiempo real.
              </p>
            </div>
            <button
              type="button"
              onClick={usuario.rol === 'admin' ? onIrAPanelAdmin : onIrAPanelDueno}
              className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              {usuario.rol === 'admin' ? 'Volver al Dashboard Admin' : 'Volver al Panel del Propietario'}
            </button>
          </div>
        </section>
      ) : esCliente ? (
        /* Interfaz de Jugador / Cliente: Espacio Personalizado de Reservas */
        <section className="border-b border-emerald-200/70 bg-white">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-10">
            <div className="flex flex-col justify-center lg:col-span-7">
              <p className="text-xs font-semibold text-emerald-800">
                Espacio del Jugador · {usuario.ciudad}
              </p>
              <h1
                className="mt-2 font-display font-bold tracking-tight text-stone-950"
                style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.75rem)', lineHeight: 1.1, textWrap: 'balance' }}
              >
                Hola, {usuario.nombre.split(' ')[0]}. Encuentra tu próxima cancha
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-stone-600">
                Reserva al instante en complejos verificados, revisa qué horas quedan libres hoy y
                muestra tu código al llegar al campo.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a
                  href="#catalogo-canchas"
                  className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                >
                  Buscar Cancha Libre
                </a>
                <button
                  type="button"
                  onClick={onIrAMisReservas}
                  className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap tabular-nums"
                >
                  Mis Reservas ({reservasActivasCliente})
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
                <span className="text-xs font-medium text-stone-500">Zonas rápidas:</span>
                {['Huamanga', 'San Juan Bautista', 'Jesús Nazareno', 'Andrés Avelino Cáceres'].map(
                  (zona) => (
                    <button
                      key={zona}
                      type="button"
                      onClick={() => saltarADistrito(zona)}
                      className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        distrito === zona
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300 hover:bg-white'
                      }`}
                    >
                      {zona}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-stone-50 p-6 lg:col-span-5">
              {proximaReserva ? (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-800">Tu próximo partido</span>
                      <span className="font-mono font-semibold text-stone-700 tabular-nums">
                        {proximaReserva.codigoReserva}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-bold text-stone-950">
                      {proximaReserva.canchaNombre}
                    </h2>
                    <p className="mt-1 text-xs text-stone-600">
                      {proximaReserva.canchaCiudad} · {proximaReserva.canchaDistrito}
                    </p>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-200 pt-4 text-xs">
                      <div>
                        <span className="text-stone-500">Fecha</span>
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-stone-900 tabular-nums">
                          <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                          {proximaReserva.fecha}
                        </p>
                      </div>
                      <div>
                        <span className="text-stone-500">Horario</span>
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-stone-900 tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-emerald-700" />
                          {proximaReserva.horaInicio} - {proximaReserva.horaFin}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-stone-200 pt-4">
                    <span className="text-xs font-medium text-stone-600">
                      Estado:{' '}
                      <strong className="text-emerald-800">
                        {proximaReserva.estado === 'confirmada' ? 'Confirmada' : 'Pendiente de aprobación'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={onIrAMisReservas}
                      className="rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 whitespace-nowrap"
                    >
                      Ver código y detalles
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-xs font-semibold text-emerald-800">Resumen de tu cuenta</p>
                    <h2 className="mt-1.5 font-display text-xl font-bold text-stone-950">
                      Sin partidos programados aún
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-stone-600">
                      Elige cualquier bloque horario verde debajo para separar tu cancha por Yape,
                      Plin, tarjeta o efectivo en menos de un minuto.
                    </p>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3 border-t border-stone-200 pt-4 text-xs">
                    <div>
                      <span className="text-stone-500">Canchas activas</span>
                      <p className="mt-0.5 font-mono text-lg font-bold text-stone-950 tabular-nums">
                        {canchas.length}
                      </p>
                    </div>
                    <div>
                      <span className="text-stone-500">Tus reservas</span>
                      <p className="mt-0.5 font-mono text-lg font-bold text-emerald-700 tabular-nums">
                        {reservasCliente.length}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* Interfaz Pública para Visitantes sin sesión */
        <section className="border-b border-stone-200 bg-white">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-14">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-center lg:col-span-6"
          >
            <p className="text-sm font-semibold text-emerald-800">
              Ayacucho · Canchas de grass sintético
            </p>
            <h1
              className="mt-3 font-display font-bold tracking-tight text-stone-950"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', lineHeight: 1.07, textWrap: 'balance' }}
            >
              Arma tu pichanga sin llamadas ni esperas
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
              Revisa al momento qué horarios están libres hoy en Huamanga, San Juan Bautista,
              Jesús Nazareno o Yanamilla, separa tu hora con un clic y llega directo a jugar.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="#catalogo-canchas"
                className="rounded-lg bg-emerald-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
              >
                Ver Horarios de Hoy
              </a>
              <button
                type="button"
                onClick={onIrAPanelDueno}
                className="rounded-lg border border-stone-300 bg-white px-5 py-3 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
              >
                Publicar mi Cancha
              </button>
            </div>

            <div className="mt-7 border-t border-stone-100 pt-4">
              <span className="block text-xs font-medium text-stone-500">
                Explorar rápido por zona de Ayacucho:
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {['Huamanga', 'San Juan Bautista', 'Jesús Nazareno', 'Andrés Avelino Cáceres'].map(
                  (zona) => (
                    <button
                      key={zona}
                      type="button"
                      onClick={() => saltarADistrito(zona)}
                      className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        distrito === zona
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300 hover:bg-white'
                      }`}
                    >
                      {zona}
                    </button>
                  ),
                )}
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="relative min-h-[280px] overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 lg:col-span-6"
          >
            {!heroError ? (
              <img
                src="/src/assets/images/hero_ayacucho_turf_1796043609892.jpg"
                alt="Campo de grass sintético en Ayacucho al atardecer"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[300px] items-center justify-center bg-gradient-to-br from-emerald-900 to-stone-900 p-8 text-white">
                <span className="font-display text-2xl font-bold">Pukllay Sport · Ayacucho</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 text-white">
              <p className="text-xs text-emerald-200">Fútbol 5 · Fútbol 6 · Fútbol 7 · Fútbol 11</p>
              <p className="mt-0.5 font-display text-lg font-semibold">
                Complejos deportivos de Ayacucho en un solo lugar
              </p>
            </div>
          </motion.div>
        </div>
      </section>
      )}

      {/* Barra de Búsqueda, Fecha y Filtros */}
      <section id="catalogo-canchas" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label htmlFor="busqueda-cancha" className="block text-xs font-semibold text-stone-700">
                Nombre o zona
              </label>
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="busqueda-cancha"
                  type="text"
                  value={busqueda}
                  onChange={(e) => onCambiarBusqueda(e.target.value)}
                  placeholder="Nombre del complejo o distrito..."
                  className="w-full rounded-lg border border-stone-300 py-2 pl-9 pr-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="filtro-ciudad" className="block text-xs font-semibold text-stone-700">
                Ciudad
              </label>
              <select
                id="filtro-ciudad"
                value={ciudad}
                onChange={(e) => onCambiarCiudad(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
              >
                {CIUDADES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="filtro-distrito" className="block text-xs font-semibold text-stone-700">
                Distrito
              </label>
              <select
                id="filtro-distrito"
                value={distrito}
                onChange={(e) => onCambiarDistrito(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
              >
                {DISTRITOS_AYACUCHO.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="filtro-fecha" className="block text-xs font-semibold text-stone-700">
                Día del partido
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onCambiarFecha(hoyISO)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    fecha === hoyISO
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => onCambiarFecha(mananaISO)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    fecha === mananaISO
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Mañana
                </button>
                <div className="relative flex-1 min-w-0">
                  <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                  <input
                    id="filtro-fecha"
                    type="date"
                    min={hoyISO}
                    value={fecha}
                    onChange={(e) => onCambiarFecha(e.target.value || hoyISO)}
                    className="w-full rounded-lg border border-stone-300 py-2 pl-8 pr-2 font-mono text-xs text-stone-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-stone-100 p-1">
              {TIPOS_FUTBOL.map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => onCambiarTipo(tipo)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tipoFutbol === tipo
                      ? 'bg-white text-stone-950 shadow-xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  {tipo}
                </button>
              ))}
            </div>

            <span className="text-xs font-medium text-stone-500 tabular-nums">
              Mostrando {canchas.length} {canchas.length === 1 ? 'complejo' : 'complejos'} para el{' '}
              <span className="font-mono text-stone-800">{fecha}</span>
            </span>
          </div>
        </div>

        {/* Grilla de Canchas con Horarios Interactivos en Vivo */}
        <div className="mt-8">
          {cargando ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-96 animate-pulse rounded-xl border border-stone-200 bg-white"
                />
              ))}
            </div>
          ) : canchas.length === 0 ? (
            (() => {
              const hayFiltros = Boolean(
                busqueda.trim() ||
                  ciudad !== 'Todas' ||
                  distrito !== 'Todos' ||
                  tipoFutbol !== 'Todos',
              );
              return (
                <div className="rounded-xl border border-stone-200 bg-white p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    {hayFiltros
                      ? 'No hay canchas que coincidan con esa búsqueda'
                      : 'Aún no hay canchas publicadas'}
                  </h2>
                  <p className="mt-1 text-sm text-stone-600">
                    {hayFiltros
                      ? 'Prueba eligiendo otro distrito o quitando alguno de los filtros activos.'
                      : 'Los propietarios verificados podrán registrar y publicar sus campos de grass aquí.'}
                  </p>
                  {hayFiltros ? (
                    <button
                      type="button"
                      onClick={() => {
                        onCambiarCiudad('Todas');
                        onCambiarDistrito('Todos');
                        onCambiarTipo('Todos');
                        onCambiarBusqueda('');
                      }}
                      className="mt-4 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
                    >
                      Ver todas las canchas
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onIrAPanelDueno}
                      className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      Publicar mi Cancha
                    </button>
                  )}
                </div>
              );
            })()
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {canchas.map((cancha, index) => {
                const disponibles = cancha.obtenerHorariosDisponibles();
                return (
                  <motion.article
                    key={cancha.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.2,
                      delay: Math.min(index * 0.04, 0.16),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="group flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-white transition-all duration-150 hover:-translate-y-0.5 hover:border-stone-300"
                  >
                    <div className="overflow-hidden bg-stone-100">
                      <CanchaImagen src={cancha.imagenUrl} alt={cancha.nombre} />
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-stone-500">
                            {cancha.ciudad} · {cancha.distrito} · {cancha.tipoFutbol}
                          </p>
                          {cancha.duenoVerificado && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              <BadgeCheck className="h-3.5 w-3.5" />
                              Verificado
                            </span>
                          )}
                        </div>

                        <h2 className="mt-1.5 font-display text-xl font-bold text-stone-950">
                          {cancha.nombre}
                        </h2>

                        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-stone-600">
                          <MapPin className="h-4 w-4 shrink-0 text-stone-400" />
                          <span>{cancha.direccion}</span>
                        </p>

                        <p className="mt-3 text-sm leading-relaxed text-stone-600">
                          {cancha.descripcion}
                        </p>

                        <p className="mt-2.5 text-xs text-stone-500">
                          {cancha.listaServicios().join(' · ')}
                        </p>
                        <p className="mt-1.5 text-xs text-stone-600">
                          <span className="font-semibold text-stone-700">Pagos:</span>{' '}
                          {cancha.resumenMetodosPago().join(' · ') || 'Efectivo en cancha'}
                        </p>

                        {/* Horario amigable agrupado por Mañana / Tarde / Noche */}
                        <div className="mt-4 border-t border-stone-100 pt-3.5 space-y-2.5">
                          {(() => {
                            const resumen = obtenerResumenJornada(cancha.horarios);
                            const franjas = agruparPorFranja(cancha.horarios);
                            return (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div>
                                    <span className="font-semibold text-stone-800">
                                      {formatearFechaAmigable(fecha)}
                                    </span>
                                    {resumen && (
                                      <span className="ml-2 font-mono text-[11px] text-stone-500 tabular-nums">
                                        {resumen}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-semibold text-emerald-700 tabular-nums">
                                    {disponibles.length}{' '}
                                    {disponibles.length === 1 ? 'hora libre' : 'horas libres'}
                                  </span>
                                </div>

                                {cancha.horarios.length === 0 ? (
                                  <p className="text-xs text-stone-500">
                                    Sin turnos habilitados para este día.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {franjas.map(({ franja, items }) => (
                                      <div key={franja} className="space-y-1">
                                        <span className="block text-[11px] font-semibold text-stone-500">
                                          {franja}
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                          {items.map((h) => {
                                            const libre = h.estaDisponible();
                                            return (
                                              <button
                                                key={h.id}
                                                type="button"
                                                disabled={!libre}
                                                onClick={() => onSeleccionarCancha(cancha, h)}
                                                title={
                                                  libre
                                                    ? `Separar ${formatearRango12(h.horaInicio, h.horaFin)}`
                                                    : !h.disponible
                                                      ? 'Cerrado'
                                                      : 'Ya reservado'
                                                }
                                                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                                                  libre
                                                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:border-emerald-700 hover:bg-emerald-700 hover:text-white'
                                                    : 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400 line-through'
                                                }`}
                                              >
                                                {formatearHoraCompacta12(h.horaInicio)}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-4 border-t border-stone-100 pt-4">
                        <div className="font-mono text-xl font-bold text-stone-950 tabular-nums">
                          S/ {cancha.precioHora.toFixed(2)}
                          <span className="font-sans text-xs font-normal text-stone-500">
                            {' '}
                            / hora
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSeleccionarCancha(cancha)}
                          className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
                        >
                          Reservar Cancha
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Sección Editorial Humana (solo visible para visitantes) */}
      {!usuario && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl font-bold text-stone-950">
                Hecho para el fútbol de barrio y campeonatos en Ayacucho
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">
                Ya sea un partido de 6 contra 6 después del trabajo o un torneo de fin de semana,
                puedes ver qué horas siguen libres sin mandar mensajes preguntando disponibilidad.
                Pagas por Yape, Plin, tarjeta o al llegar a la cancha.
              </p>
            </div>
            <div className="flex flex-col justify-between border-t border-stone-100 pt-5 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">
                  ¿Tienes un complejo de grass sintético?
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                  Crea tu cuenta de dueño, sube tu cancha en minutos, ajusta tus tarifas y organiza
                  todas tus reservas desde tu panel.
                </p>
              </div>
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onIrAPanelDueno}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 transition-colors hover:bg-stone-100"
                >
                  Ir al Panel del Dueño
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
