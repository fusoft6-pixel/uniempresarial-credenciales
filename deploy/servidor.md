# Montaje en el servidor Unie

Este proyecto sigue el mismo Ubuntu que Talento Humano. No reinstales Docker. No toques el volumen `mysql_data` de Talento Humano. No publiques MySQL ni el puerto de Next.js.

| Pieza | Dónde escucha |
|---|---|
| nginx (`frontend`) | `127.0.0.1:8091` — lo único que ve Traefik |
| Next.js (`backend`) | solo la red Docker, puerto 3000. Páginas y `/api` van juntos |
| MySQL (`db`) | solo la red Docker. En el servidor el overlay le quita el puerto |
| Recordatorios (`cron`) | llama a `http://backend:3000/api/cron/reminders` a las 8:00, hora Colombia |

Talento Humano ya usa `8090` y `8080`. Este proyecto usa `8091`.

## Primera vez

En el servidor (VPN + SSH):

```bash
cd /opt/proyectos
git clone https://github.com/fusoft6-pixel/uniempresarial-credenciales.git Credenciales
cd Credenciales
cp .env.example .env
# Cambia DB_PASSWORD, DB_ROOT_PASSWORD, STUDENT_SESSION_SECRET, STAFF_SESSION_SECRET y CRON_SECRET
docker compose -f docker-compose.yml -f deploy/docker-compose.unie.yml up -d --build
```

Antes de copiar el YAML de Traefik, en `deploy/traefik/dynamic/talento.yml` las reglas `talento-http` y `talento-https-lan` deben quedar en `Host(\`encuesta360.uniempresarial.edu.co\`)`, no en `PathPrefix(/)`. Si no, este sitio nunca llega a su contenedor.

Luego copia `deploy/traefik/credenciales.yml` a `/opt/proyectos/Talento-Humano/deploy/traefik/dynamic/credenciales.yml`. Traefik lo recarga solo.

Personal del panel: entra con Microsoft. Tecnología carga las credenciales; Bienestar las envía. Cualquier otra cuenta de Entra ve el mensaje de que no tiene acceso.

En la app de Entra (plataforma Web) registra:
- `https://credenciales.uniempresarial.edu.co/admin/login`
- `http://localhost:3000/admin/login`

Permisos delegados para el login: `openid`, `profile`, `email`, `User.Read`. Los de aplicación (`Mail.Send` y restablecer contraseñas) siguen siendo los del correo.

Comprobar en el propio servidor:

```bash
curl -sI http://127.0.0.1:8091/ | head
curl -s http://127.0.0.1:8091/api/health
docker compose ps
```

## Lo que pide TI

- DNS `credenciales.uniempresarial.edu.co` → `181.78.169.35`.
- DNAT de TCP 443 (y 80 si hay redirección) hacia `10.10.1.76`.
- App de Entra (plataforma Web) con las URI de redirección del login y permisos de aplicación para correo y restablecer contraseñas.

Probar desde internet con la VPN apagada. Si con VPN abre y sin VPN hace timeout, el fallo es el firewall, no el contenedor.

`docker compose down -v` borra la base. `git pull` no.
