#!/usr/bin/env bash
# Crea .env con secretos aleatorios. No sobrescribe uno existente.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then echo ".env ya existe; no se modifica"; exit 0; fi
umask 077
while IFS= read -r linea; do
  case "$linea" in
    DB_PASSWORD=|JWT_SECRET=) echo "${linea}$(openssl rand -hex 24)" ;;
    FUNCIONARIO_PASSWORD=) echo "${linea}$(openssl rand -hex 8)" ;;
    QVAC_URL=*) if [[ "$(uname -sm)" == "Darwin arm64" ]]; then echo "QVAC_URL=http://host.docker.internal:11500"; else echo "$linea"; fi ;;
    *) echo "$linea" ;;
  esac
done < .env.example > .env
echo "Listo: .env creado. La contraseña del funcionario está en FUNCIONARIO_PASSWORD."
