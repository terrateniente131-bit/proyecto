import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from modelos import Administrador, Dueno
from sistema import SistemaPukllay

PUERTO = int(os.environ.get("PORT", "8000"))
SESSION_SECRET = os.environ.get("SESSION_SECRET", "").encode("utf-8") or secrets.token_bytes(32)
sistema = SistemaPukllay()


def crear_token(user_id: int, rol: str) -> str:
    payload = {"user_id": user_id, "rol": rol, "exp": int(time.time()) + 43200}
    encoded = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
    sig = hmac.new(SESSION_SECRET, encoded.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"


def verificar_token(token: str) -> dict | None:
    if "." not in token:
        return None
    encoded, sig = token.split(".", 1)
    esperada = hmac.new(SESSION_SECRET, encoded.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, esperada):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(encoded.encode("ascii")).decode("utf-8"))
        if data.get("exp", 0) < time.time():
            return None
        return data
    except Exception:
        return None


HTML_APP = """<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pukllay Sport — Python POO (Localhost)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; }
    header { background: #ffffff; border-bottom: 1px solid #e2e8f0; padding: 16px 24px; display: flex; justify-content: space-between; align-items: center; }
    main { max-width: 1080px; margin: 24px auto; padding: 0 16px; display: grid; gap: 24px; }
    .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; }
    input, select, button { font: inherit; padding: 8px 12px; border-radius: 8px; border: 1px solid #cbd5e1; }
    button { background: #15803d; color: #ffffff; border: none; font-weight: 600; cursor: pointer; }
    button.sec { background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; }
    button.danger { background: #dc2626; color: #ffffff; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 10px; }
    .muted { color: #64748b; font-size: 0.9rem; }
    .err { color: #b91c1c; font-weight: 600; margin-top: 8px; }
    .ok { color: #15803d; font-weight: 600; margin-top: 8px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <header>
    <strong>Pukllay Sport · Ayacucho (Python + SQLite)</strong>
    <div id="zona-sesion" class="row" style="margin-top:0;"></div>
  </header>

  <main>
    <section id="panel-auth" class="card">
      <h2 style="margin-top:0;">Registro e Inicio de Sesión</h2>
      <div class="grid">
        <form id="form-login">
          <h3>Iniciar Sesión</h3>
          <div class="row"><input id="login-email" type="email" placeholder="Correo" required style="width:100%" /></div>
          <div class="row"><input id="login-pass" type="password" placeholder="Contraseña" required style="width:100%" /></div>
          <div class="row"><button type="submit">Entrar</button></div>
        </form>
        <form id="form-register">
          <h3>Crear Cuenta</h3>
          <div class="row"><input id="reg-nombre" type="text" placeholder="Nombre completo" required style="width:100%" /></div>
          <div class="row"><input id="reg-email" type="email" placeholder="Correo" required style="width:100%" /></div>
          <div class="row">
            <input id="reg-tel" type="text" placeholder="Teléfono" />
            <select id="reg-rol">
              <option value="cliente">Cliente</option>
              <option value="dueno">Dueño de Grass</option>
            </select>
          </div>
          <div class="row"><input id="reg-pass" type="password" placeholder="Contraseña (mín. 6)" required minlength="6" style="width:100%" /></div>
          <div class="row"><button type="submit">Registrarse</button></div>
        </form>
      </div>
      <div id="msg-auth"></div>
    </section>

    <section id="panel-dueno" class="card hidden">
      <h2 style="margin-top:0;">Agregar Grass Sintético (Se guarda en SQLite)</h2>
      <form id="form-cancha" class="row">
        <input id="c-nombre" type="text" placeholder="Nombre del grass" required />
        <input id="c-ciudad" type="text" value="Ayacucho" required />
        <input id="c-distrito" type="text" placeholder="Distrito (ej. Huamanga)" required />
        <input id="c-dir" type="text" placeholder="Dirección" required />
        <select id="c-tipo">
          <option value="Fútbol 5">Fútbol 5</option>
          <option value="Fútbol 6">Fútbol 6</option>
          <option value="Fútbol 7" selected>Fútbol 7</option>
          <option value="Fútbol 11">Fútbol 11</option>
        </select>
        <input id="c-precio" type="number" min="10" step="1" value="90" required style="width:110px" />
        <button type="submit">Guardar Grass</button>
      </form>
      <div id="msg-dueno"></div>
    </section>

    <section class="card">
      <div class="row" style="justify-content:space-between; margin-top:0;">
        <h2 style="margin:0;">Campos de Grass Sintético</h2>
        <button id="btn-recargar" class="sec" type="button">Actualizar Lista</button>
      </div>
      <div id="lista-canchas" class="grid" style="margin-top:16px;"></div>
    </section>

    <section id="panel-reservas" class="card hidden">
      <h2 style="margin-top:0;">Mis Reservas Guardadas</h2>
      <div id="lista-reservas"></div>
    </section>
  </main>

  <script>
    let authToken = null;
    let usuarioActual = null;

    function el(tag, text, cls) {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (cls) node.className = cls;
      return node;
    }

    async function api(url, opts = {}) {
      const headers = { "Content-Type": "application/json" };
      if (authToken) headers["Authorization"] = "Bearer " + authToken;
      const res = await fetch(url, { ...opts, headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error de servidor");
      return data;
    }

    function actualizarUI() {
      const zona = document.getElementById("zona-sesion");
      zona.replaceChildren();
      const panelAuth = document.getElementById("panel-auth");
      const panelDueno = document.getElementById("panel-dueno");
      const panelReservas = document.getElementById("panel-reservas");

      if (usuarioActual) {
        panelAuth.classList.add("hidden");
        panelReservas.classList.remove("hidden");
        if (usuarioActual.rol === "dueno" || usuarioActual.rol === "admin") {
          panelDueno.classList.remove("hidden");
        } else {
          panelDueno.classList.add("hidden");
        }
        zona.appendChild(el("span", usuarioActual.nombre + " (" + usuarioActual.rol + ")", "muted"));
        const btnSalir = el("button", "Cerrar Sesión", "sec");
        btnSalir.type = "button";
        btnSalir.onclick = () => {
          authToken = null;
          usuarioActual = null;
          actualizarUI();
          cargarCanchas();
        };
        zona.appendChild(btnSalir);
        cargarReservas();
      } else {
        panelAuth.classList.remove("hidden");
        panelDueno.classList.add("hidden");
        panelReservas.classList.add("hidden");
        zona.appendChild(el("span", "Modo visitante", "muted"));
      }
    }

    async function cargarCanchas() {
      const data = await api("/api/canchas");
      const cont = document.getElementById("lista-canchas");
      cont.replaceChildren();
      for (const c of data.canchas) {
        const card = el("div", "", "card");
        card.appendChild(el("div", c.ciudad + " · " + c.distrito + " · " + c.tipo_futbol, "muted"));
        card.appendChild(el("h3", c.nombre));
        card.appendChild(el("p", c.direccion + " — S/ " + Number(c.precio_hora).toFixed(2) + " / hora"));

        const acciones = el("div", "", "row");
        if (c.horarios.length > 0) {
          const sel = el("select");
          for (const h of c.horarios) {
            const opt = el("option", h.hora_inicio + " - " + h.hora_fin);
            opt.value = h.id;
            sel.appendChild(opt);
          }
          const btnRes = el("button", "Reservar Hoy");
          btnRes.type = "button";
          btnRes.onclick = async () => {
            if (!authToken) {
              alert("Inicia sesión primero para reservar.");
              return;
            }
            const ahora = new Date();
            const anio = ahora.getFullYear();
            const mes = String(ahora.getMonth() + 1).padStart(2, "0");
            const dia = String(ahora.getDate()).padStart(2, "0");
            const hoy = anio + "-" + mes + "-" + dia;
            try {
              const res = await api("/api/reservas", {
                method: "POST",
                body: JSON.stringify({ cancha_id: c.id, horario_id: Number(sel.value), fecha: hoy, metodo: "Yape" })
              });
              alert("Reserva confirmada: " + res.reserva.codigo_reserva);
              cargarReservas();
            } catch (e) {
              alert(e.message);
            }
          };
          acciones.appendChild(sel);
          acciones.appendChild(btnRes);
        }

        if (usuarioActual && (usuarioActual.id === c.dueno_id || usuarioActual.rol === "admin")) {
          const btnBorrar = el("button", "Borrar Grass", "danger");
          btnBorrar.type = "button";
          btnBorrar.onclick = async () => {
            await api("/api/canchas/" + c.id, { method: "DELETE" });
            await cargarCanchas();
          };
          acciones.appendChild(btnBorrar);
        }

        card.appendChild(acciones);
        cont.appendChild(card);
      }
    }

    async function cargarReservas() {
      if (!authToken) return;
      const data = await api("/api/reservas");
      const cont = document.getElementById("lista-reservas");
      cont.replaceChildren();
      if (data.reservas.length === 0) {
        cont.appendChild(el("p", "Aún no tienes reservas.", "muted"));
        return;
      }
      for (const r of data.reservas) {
        cont.appendChild(el("p", r.codigo_reserva + " | " + r.cancha_nombre + " | " + r.fecha + " " + r.hora_inicio + "-" + r.hora_fin + " | S/ " + Number(r.monto_total).toFixed(2) + " (" + r.estado + ")"));
      }
    }

    document.getElementById("form-login").onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById("msg-auth");
      msg.textContent = "";
      try {
        const res = await api("/api/login", {
          method: "POST",
          body: JSON.stringify({
            email: document.getElementById("login-email").value,
            password: document.getElementById("login-pass").value
          })
        });
        authToken = res.token;
        usuarioActual = res.usuario;
        actualizarUI();
        cargarCanchas();
      } catch (err) {
        msg.className = "err";
        msg.textContent = err.message;
      }
    };

    document.getElementById("form-register").onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById("msg-auth");
      msg.textContent = "";
      try {
        const res = await api("/api/register", {
          method: "POST",
          body: JSON.stringify({
            nombre: document.getElementById("reg-nombre").value,
            email: document.getElementById("reg-email").value,
            telefono: document.getElementById("reg-tel").value,
            rol: document.getElementById("reg-rol").value,
            password: document.getElementById("reg-pass").value
          })
        });
        authToken = res.token;
        usuarioActual = res.usuario;
        actualizarUI();
        cargarCanchas();
      } catch (err) {
        msg.className = "err";
        msg.textContent = err.message;
      }
    };

    document.getElementById("form-cancha").onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById("msg-dueno");
      msg.textContent = "";
      try {
        await api("/api/canchas", {
          method: "POST",
          body: JSON.stringify({
            nombre: document.getElementById("c-nombre").value,
            ciudad: document.getElementById("c-ciudad").value,
            distrito: document.getElementById("c-distrito").value,
            direccion: document.getElementById("c-dir").value,
            tipo_futbol: document.getElementById("c-tipo").value,
            precio_hora: Number(document.getElementById("c-precio").value)
          })
        });
        document.getElementById("c-nombre").value = "";
        document.getElementById("c-dir").value = "";
        msg.className = "ok";
        msg.textContent = "Grass guardado en pukllay_python.db.";
        cargarCanchas();
      } catch (err) {
        msg.className = "err";
        msg.textContent = err.message;
      }
    };

    document.getElementById("btn-recargar").onclick = cargarCanchas;
    actualizarUI();
    cargarCanchas();
  </script>
</body>
</html>
"""


class PukllayHandler(BaseHTTPRequestHandler):
    def _enviar_json(self, status: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _leer_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def _usuario_actual(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return None
        payload = verificar_token(auth[7:].strip())
        if not payload:
            return None
        from database import obtener_conexion
        from modelos import crear_usuario_desde_fila

        with obtener_conexion(sistema.ruta_bd) as conn:
            row = conn.execute("SELECT * FROM usuarios WHERE id = ?", (payload["user_id"],)).fetchone()
            return crear_usuario_desde_fila(dict(row)) if row else None

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/":
            body = HTML_APP.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if parsed.path == "/api/canchas":
            qs = parse_qs(parsed.query)
            ciudad = qs.get("ciudad", ["Todas"])[0]
            canchas = sistema.buscar_canchas(ciudad=ciudad)
            self._enviar_json(
                200,
                {
                    "canchas": [
                        {
                            "id": c.id,
                            "dueno_id": c.dueno_id,
                            "nombre": c.nombre,
                            "ciudad": c.ciudad,
                            "distrito": c.distrito,
                            "direccion": c.direccion,
                            "tipo_futbol": c.tipo_futbol,
                            "precio_hora": c.precio_hora,
                            "horarios": [
                                {"id": h.id, "hora_inicio": h.hora_inicio, "hora_fin": h.hora_fin}
                                for h in c.horarios_disponibles()
                            ],
                        }
                        for c in canchas
                    ]
                },
            )
            return

        if parsed.path == "/api/reservas":
            usuario = self._usuario_actual()
            if not usuario:
                self._enviar_json(401, {"error": "Debes iniciar sesión."})
                return
            reservas = sistema.listar_reservas_cliente(usuario.id)
            self._enviar_json(
                200,
                {
                    "reservas": [
                        {
                            "id": r.id,
                            "codigo_reserva": r.codigo_reserva,
                            "cancha_nombre": r.cancha_nombre,
                            "fecha": r.fecha,
                            "hora_inicio": r.hora_inicio,
                            "hora_fin": r.hora_fin,
                            "monto_total": r.monto_total,
                            "estado": r.estado,
                        }
                        for r in reservas
                    ]
                },
            )
            return

        self._enviar_json(404, {"error": "Ruta no encontrada."})

    def do_POST(self) -> None:
        try:
            body = self._leer_json()
            if self.path == "/api/register":
                u = sistema.registrar_usuario(
                    body.get("nombre", ""),
                    body.get("email", ""),
                    body.get("telefono", ""),
                    body.get("ciudad", "Ayacucho"),
                    body.get("rol", "cliente"),
                    body.get("password", ""),
                )
                token = crear_token(u.id, u.rol)
                self._enviar_json(
                    201,
                    {"token": token, "usuario": {"id": u.id, "nombre": u.nombre, "rol": u.rol}},
                )
                return

            if self.path == "/api/login":
                u = sistema.iniciar_sesion(body.get("email", ""), body.get("password", ""))
                token = crear_token(u.id, u.rol)
                self._enviar_json(
                    200,
                    {"token": token, "usuario": {"id": u.id, "nombre": u.nombre, "rol": u.rol}},
                )
                return

            if self.path == "/api/canchas":
                usuario = self._usuario_actual()
                if not isinstance(usuario, (Dueno, Administrador)):
                    self._enviar_json(403, {"error": "Solo un Dueño puede registrar campos."})
                    return
                cancha = sistema.registrar_cancha(
                    usuario if isinstance(usuario, Dueno) else Dueno(usuario.id, usuario.nombre, usuario.email, usuario.telefono, usuario.ciudad),
                    body.get("nombre", ""),
                    body.get("ciudad", "Ayacucho"),
                    body.get("distrito", ""),
                    body.get("direccion", ""),
                    body.get("tipo_futbol", "Fútbol 7"),
                    float(body.get("precio_hora", 80)),
                )
                self._enviar_json(201, {"cancha_id": cancha.id})
                return

            if self.path == "/api/reservas":
                usuario = self._usuario_actual()
                if not usuario:
                    self._enviar_json(401, {"error": "Debes iniciar sesión."})
                    return
                r = sistema.crear_reserva(
                    usuario,
                    int(body["cancha_id"]),
                    int(body["horario_id"]),
                    body["fecha"],
                    body.get("metodo", "Yape"),
                )
                self._enviar_json(201, {"reserva": {"codigo_reserva": r.codigo_reserva}})
                return

            self._enviar_json(404, {"error": "Ruta no encontrada."})
        except Exception as exc:
            self._enviar_json(400, {"error": str(exc)})

    def do_DELETE(self) -> None:
        if self.path.startswith("/api/canchas/"):
            usuario = self._usuario_actual()
            if not usuario:
                self._enviar_json(401, {"error": "Debes iniciar sesión."})
                return
            try:
                cancha_id = int(self.path.split("/")[-1])
                sistema.eliminar_cancha(usuario, cancha_id)
                self._enviar_json(200, {"ok": True})
            except Exception as exc:
                self._enviar_json(400, {"error": str(exc)})
            return
        self._enviar_json(404, {"error": "Ruta no encontrada."})


if __name__ == "__main__":
    print(f"Pukllay Sport (Python POO + SQLite) corriendo en http://localhost:{PUERTO}")
    ThreadingHTTPServer(("127.0.0.1", PUERTO), PukllayHandler).serve_forever()
