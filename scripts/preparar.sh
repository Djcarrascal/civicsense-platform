#!/usr/bin/env bash
# Crea .env con secretos aleatorios. No sobrescribe uno existente.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then
  if ! awk -F= '$1 == "INSPECTOR_PASSWORD" { encontrado=1 } END { exit !encontrado }' .env; then
    printf '\nINSPECTOR_PASSWORD=%s\n' "$(openssl rand -hex 8)" >> .env
    echo "Inspector de demostración habilitado en .env."
  else
    echo ".env ya existe y contiene configuración para el inspector."
  fi
  exit 0
fi
umask 077
while IFS= read -r linea; do
  case "$linea" in
    DB_PASSWORD=|JWT_SECRET=) echo "${linea}$(openssl rand -hex 24)" ;;
    FUNCIONARIO_PASSWORD=|INSPECTOR_PASSWORD=) echo "${linea}$(openssl rand -hex 8)" ;;
    *) echo "$linea" ;;
  esac
done < .env.example > .env
echo "Listo: .env creado. La contraseña del funcionario está en FUNCIONARIO_PASSWORD."
