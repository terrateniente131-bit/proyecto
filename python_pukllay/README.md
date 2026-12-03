# Pukllay Sport — Versión POO en Python

Proyecto sencillo en Python 3 (solo librería estándar + `sqlite3`) con persistencia real en base de datos SQLite (`pukllay_python.db`). Todo grass agregado, editado o eliminado queda guardado en disco.

## Estructura de carpetas

- `modelos/usuario.py` — Clase padre abstracta `Usuario` (encapsulamiento con `_atributos` y `@property`, método abstracto `obtener_rol_texto()`).
- `modelos/cliente.py` — Clase `Cliente(Usuario)` (herencia).
- `modelos/dueno.py` — Clase `Dueno(Usuario)` (herencia y cálculo de ingresos).
- `modelos/administrador.py` — Clase `Administrador(Usuario)` (herencia y moderación).
- `modelos/horario.py` — Clase `Horario` (bloques horarios disponibles/ocupados).
- `modelos/cancha.py` — Clase `Cancha` (composición con objetos `Horario`).
- `modelos/pago.py` — Clase `Pago` (método de pago, monto y estado).
- `modelos/reserva.py` — Clase `Reserva` (asocia `Cliente`, `Cancha`, `Horario` y `Pago`).
- `database.py` — Creación de tablas en SQLite (`pukllay_python.db`) y datos iniciales de Ayacucho.
- `sistema.py` — Clase `SistemaPukllay` con operaciones CRUD persistentes en SQLite (registrar, editar precio, eliminar grass, reservar).
- `servidor_localhost.py` — Servidor web sencillo en `http://localhost:8000` usando solo Python estándar.
- `main.py` — Menú interactivo por consola.

## Cómo ejecutar en localhost (recomendado para exposición)

```bash
python3 python_pukllay/servidor_localhost.py
```

Luego abre en tu navegador: `http://localhost:8000`

## Cómo ejecutar en consola o correr pruebas

```bash
python3 python_pukllay/main.py
python3 python_pukllay/test_pukllay.py
```
