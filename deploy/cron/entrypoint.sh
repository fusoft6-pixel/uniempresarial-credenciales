#!/bin/sh
set -eu

if [ -z "${CRON_SECRET:-}" ]; then
  echo "Falta CRON_SECRET" >&2
  exit 1
fi

# 13:00 UTC = 08:00 America/Bogota. El secreto no debe llevar comillas ni saltos de línea.
mkdir -p /etc/crontabs
cat > /etc/crontabs/root <<EOF
0 13 * * * wget -qO- --header="Authorization: Bearer ${CRON_SECRET}" http://backend:3000/api/cron/reminders >> /proc/1/fd/1 2>&1
EOF

exec crond -f -l 8
