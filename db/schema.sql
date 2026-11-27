-- Credenciales Uniempresarial — MySQL 8.4
-- Lo ejecuta el contenedor la primera vez que crea el volumen (docker-entrypoint-initdb.d).
-- La base no tiene puerto publicado: solo el proceso de Next.js, en la red de Docker, se conecta.

CREATE TABLE IF NOT EXISTS upload_batches (
  id              CHAR(36)     NOT NULL,
  nombre_archivo  VARCHAR(255) NOT NULL,
  total_filas     INT          NOT NULL DEFAULT 0,
  insertados      INT          NOT NULL DEFAULT 0,
  actualizados    INT          NOT NULL DEFAULT 0,
  cargado_por     VARCHAR(200) NULL,
  created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS students_credentials (
  id                         CHAR(36)      NOT NULL,
  documento_identidad        VARCHAR(30)   NOT NULL,
  nombre_completo            VARCHAR(200)  NOT NULL,
  programa_academico         VARCHAR(200)  NOT NULL,
  modalidad                  VARCHAR(50)   NOT NULL DEFAULT 'Presencial',
  correo_personal            VARCHAR(320)  NOT NULL,
  correo_institucional       VARCHAR(320)  NOT NULL,
  usuario_glpi               VARCHAR(200)  NOT NULL,
  password_inicial           VARCHAR(128)  NOT NULL,
  fecha_registro             DATE          NULL,
  firma_recibido             VARCHAR(200)  NULL,
  estado_correo              VARCHAR(30)   NOT NULL DEFAULT 'pendiente',
  fecha_envio_correo         DATETIME(3)   NULL,
  fecha_ultimo_recordatorio  DATETIME(3)   NULL,
  cantidad_recordatorios     INT           NOT NULL DEFAULT 0,
  ultimo_error_correo        VARCHAR(500)  NULL,
  ha_ingresado               TINYINT(1)    NOT NULL DEFAULT 0,
  fecha_primer_ingreso       DATETIME(3)   NULL,
  fecha_ultimo_ingreso       DATETIME(3)   NULL,
  ha_cambiado_password       TINYINT(1)    NOT NULL DEFAULT 0,
  lote_id                    CHAR(36)      NULL,
  created_at                 DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at                 DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_documento (documento_identidad),
  UNIQUE KEY uq_students_correo (correo_institucional),
  KEY idx_students_trazabilidad (ha_ingresado, estado_correo),
  KEY idx_students_programa (programa_academico),
  CONSTRAINT fk_students_lote FOREIGN KEY (lote_id) REFERENCES upload_batches (id) ON DELETE SET NULL,
  CONSTRAINT chk_estado_correo CHECK (estado_correo IN ('pendiente', 'enviado', 'recordatorio_enviado', 'error'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS otp_verifications (
  id                   CHAR(36)     NOT NULL,
  documento_identidad  VARCHAR(30)  NOT NULL,
  codigo_hash          CHAR(64)     NOT NULL,
  intentos             INT          NOT NULL DEFAULT 0,
  usado                TINYINT(1)   NOT NULL DEFAULT 0,
  ip_address           VARCHAR(80)  NULL,
  expires_at           DATETIME(3)  NOT NULL,
  created_at           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_otp_documento (documento_identidad, created_at),
  KEY idx_otp_ip (ip_address, created_at),
  CONSTRAINT fk_otp_student FOREIGN KEY (documento_identidad)
    REFERENCES students_credentials (documento_identidad) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS access_logs (
  id          CHAR(36)     NOT NULL,
  student_id  CHAR(36)     NOT NULL,
  accion      VARCHAR(50)  NOT NULL,
  ip_address  VARCHAR(80)  NULL,
  user_agent  VARCHAR(400) NULL,
  detalle     VARCHAR(500) NULL,
  ciudad      VARCHAR(80)  NULL,
  region      VARCHAR(80)  NULL,
  pais        VARCHAR(80)  NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_logs_student (student_id, created_at),
  CONSTRAINT fk_logs_student FOREIGN KEY (student_id) REFERENCES students_credentials (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
