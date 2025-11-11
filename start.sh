#!/bin/bash

set -e

echo "🚀 Iniciando Agente Viajero - TSP Solver"
echo "========================================"

# Detectar/usar carpeta de venv
if [ -n "$VENV_DIR" ]; then
  :
elif [ -d "venv" ]; then
  VENV_DIR=venv
elif [ -d ".venv" ]; then
  VENV_DIR=.venv
else
  echo "❌ Entorno virtual no encontrado. Ejecuta ./install.sh primero"
  exit 1
fi

# Activar entorno virtual
echo "🔧 Activando entorno virtual..."
source "$VENV_DIR/bin/activate"

# Verificar dependencias mínimas requeridas por el backend
echo "📚 Verificando dependencias..."
"$VENV_DIR/bin/python" -c "import fastapi, uvicorn" 2>/dev/null || {
  echo "❌ Dependencias no instaladas. Ejecuta ./install.sh primero";
  exit 1;
}

# Iniciar backend
PORT=${PORT:-8000}
echo "🌐 Iniciando backend en http://127.0.0.1:${PORT}..."
echo "📖 Documentación API: http://127.0.0.1:${PORT}/docs"
echo "🗺️  Frontend: Abre frontend/index.html en tu navegador"
echo ""
echo "Presiona Ctrl+C para detener el servidor"
echo ""

"$VENV_DIR/bin/python" -m uvicorn backend.main:app --host 127.0.0.1 --port "${PORT}"
