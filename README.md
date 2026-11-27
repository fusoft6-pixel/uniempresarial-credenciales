# Credenciales Uniempresarial

Plataforma de automatización, autogestión y trazabilidad de credenciales institucionales de la
**Fundación Universitaria Empresarial de la Cámara de Comercio de Bogotá**. Reemplaza el flujo manual
Excel → combinación de correspondencia → ZIP → reenvío uno a uno.

| Módulo | Ruta | Quién |
|---|---|---|
| Portal del estudiante (cédula → OTP → manual interactivo + PDF) | `/` | Estudiantes |
| Panel de Tecnología (carga masiva Excel, alta/edición individual, lotes) | `/admin/ti` | TI (Diego Andrés) |
| Panel de Trazabilidad (KPIs, filtros, envíos, recordatorios, historial, Excel) | `/admin/bienestar` | Bienestar (Diana, Lady Tatiana) |
| Recordatorios automáticos cada día (48 h sin ingresar) | `/api/cron/reminders` | Contenedor `cron` (8:00, hora Colombia) |

Stack: Next.js 16 (App Router, `proxy.ts`), TypeScript, Tailwind CSS 4, MySQL 8.4,
Microsoft Graph, `@react-pdf/renderer`, `qrcode.react`, SheetJS.
La base, las sesiones y los recordatorios viven en el servidor de la universidad. El correo y el
cambio de clave siguen saliendo por Microsoft 365, porque ahí están las cuentas institucionales.

## Árbol del proyecto

```
├── app/
│   ├── page.tsx                         Portal público del estudiante
│   ├── admin/
│   │   ├── page.tsx                     Redirige según rol
│   │   ├── login/page.tsx               Ingreso del personal con Microsoft Entra
│   │   ├── ti/page.tsx                  Panel TI
│   │   └── bienestar/page.tsx           Panel Bienestar
│   └── api/
│       ├── student/                     OTP, sesión, PDF y cambio de contraseña
│       ├── ti/                          Excel, alta individual, lotes
│       ├── bienestar/                   Trazabilidad, envíos, historial, Excel
│       ├── admin/                       Login y salida del personal
│       ├── health/route.ts              Healthcheck de Docker
│       └── cron/reminders/route.ts      Recordatorios automáticos
├── components/                          UI (estudiante/, admin/ti, admin/bienestar, ui.tsx)
├── lib/                                 MySQL, sesiones, correo, Excel, PDF
├── db/schema.sql                        Tablas MySQL (se aplican al crear el volumen)
├── frontend/nginx.conf                  Único puerto publicado: proxy hacia Next.js
├── deploy/                              Overlay del servidor, cron y regla de Traefik
├── docker-compose.yml
└── proxy.ts                             Protege /admin
```

## Puesta en marcha

1. **Base**: `docker compose up -d db` (MySQL en `127.0.0.1:3307`; el esquema se crea solo la primera vez).
2. **Variables**: copia `.env.example` a `.env.local` y cambia las claves y los dos secretos de sesión.
3. **Entra ID (Azure)**, la misma app para el login del personal y para el correo:
   - Plataforma **Web**. URI de redirección: `http://localhost:3000/admin/login` y
     `https://credenciales.uniempresarial.edu.co/admin/login`. Entra no acepta `http://` del dominio.
   - Permisos delegados: `openid`, `profile`, `email`, `User.Read` (inicio de sesión).
   - Permisos de aplicación, con consentimiento de administrador: `Mail.Send`, `User.ReadWrite.All`,
     `User-PasswordProfile.ReadWrite.All`. Asigna a la entidad de servicio el rol
     **Administrador de autenticación** (o de usuarios) para restablecer contraseñas.
     Recomendado: limitar `Mail.Send` al buzón de Bienestar con una *Application Access Policy*.
4. `npm install` y `npm run dev` → http://localhost:3000

Entran con Microsoft `dcanass@uniempresarial.edu.co` (Tecnología: carga las credenciales) y `lpenuela@uniempresarial.edu.co` (Bienestar: las envía). Otra cuenta no abre sesión.

En desarrollo, `MAIL_DRIVER=console` imprime los correos y OTP en la terminal, y `/?demo=1` muestra el
manual con datos ficticios sin base de datos.

## Despliegue (servidor Unie)

`deploy/servidor.md`. Resumen: Compose con el overlay, nginx en `127.0.0.1:8091`, MySQL sin puerto,
y la regla de Traefik para `credenciales.uniempresarial.edu.co`. El cron ya va en el compose.
No hace falta Vercel ni Supabase.

## Formato del Excel

Se usa la plantilla oficial **PLANTILLA PLATAFORMA.xlsx** (se descarga desde el panel TI, `public/plantilla-plataforma.xlsx`):
`FECHA | NOMBRE | DOCUMENTO | CORREO PERSONAL | PROGRAMA | Usuario Ue | USUARIO CORREO UE | CONTRASEÑA CORREO UE | FIRMA RECIBIDO`.

- FECHA: fecha de Excel o texto día/mes/año → `fecha_registro`.
- Usuario Ue: opcional; si viene, debe ser lo que va antes de la @ del correo institucional (si no coincide, la fila se marca con error). El sistema lo calcula igual.
- FIRMA RECIBIDO: opcional (`firma_recibido`). En Bienestar y en el Excel exportado se completa con la constancia digital: fecha y hora en que el estudiante abrió sus credenciales.
- MODALIDAD no está en la plantilla: es opcional y por defecto queda "Presencial".
- Se ignoran las filas vacías. Recargar un estudiante actualiza sus datos sin borrar su trazabilidad.
- Excel de prueba en este formato: `node scripts/generar-excel-300.mjs <cantidad> pruebas/archivo.xlsx`.

## Seguridad

- MySQL no tiene puerto en el servidor. Solo Next.js, dentro de Docker, se conecta. El navegador habla con nginx.
- Solo entran las cuentas autorizadas, después de identificarse en Microsoft. La sesión es una cookie httpOnly (12 h).
- OTP de 6 dígitos con `crypto.randomInt`, guardado como hash SHA‑256, 10 min de vigencia, 5 intentos,
  3 solicitudes por documento y 10 por IP cada 15 min; los códigos previos se invalidan.
- Tras el OTP, cookie httpOnly firmada (HS256, 20 min) para PDF y cambio de contraseña.
- Bienestar no recibe contraseñas. El Excel de trazabilidad tampoco las incluye.
- **Pendiente institucional**: `password_inicial` se guarda en texto plano (requisito del flujo actual).
  Se recomienda forzar el cambio en el primer ingreso (ya ocurre en Office) y depurar la columna al
  terminar el periodo de admisiones.

## Notas

- Microsoft retiró la autenticación básica de SMTP AUTH en Exchange Online; por eso el modo
  recomendado es `MAIL_DRIVER=graph`. El modo `smtp` sigue disponible para otros servidores.
- Si las cuentas se sincronizan desde un Directorio Activo local (Entra Connect), Graph solo puede
  cambiar la contraseña con *password writeback* habilitado; si no, el portal indica acudir a GLPI.
- El enlace del SIGA se configura con `NEXT_PUBLIC_SIGA_URL`.
