#!/bin/bash

set -e

echo "🧹 Limpiando instalación anterior..."
echo "====================================="

# Para reinstalar, eliminamos cualquier venv y creamos uno nuevo en 'venv'

# Eliminar entorno virtual si existe
if [ -d "venv" ]; then
  echo "🗑️  Eliminando entorno virtual anterior (venv)..."
  rm -rf "venv"
fi
if [ -d ".venv" ]; then
  echo "🗑️  Eliminando entorno virtual anterior (.venv)..."
  rm -rf ".venv"
fi

# Para la reinstalación, por defecto creamos 'venv' (puede cambiarse con VENV_DIR externa)
if [ -z "$VENV_DIR" ]; then
  VENV_DIR=venv
else
  echo "ℹ️  Usando VENV_DIR proporcionado por el usuario: $VENV_DIR"
fi

# Eliminar archivos __pycache__
echo "🧹 Limpiando archivos de caché..."
find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null || true
find . -name "*.pyc" -delete 2>/dev/null || true

echo ""
echo "🚀 Reinstalando desde cero..."
echo "============================="

# Detectar Python (preferir python3)
PYTHON=${PYTHON:-$(command -v python3 || command -v python || true)}
if [ -z "$PYTHON" ]; then
  echo "❌ No se encontró Python. Instala Python 3 (p.ej. 'brew install python')"
  exit 1
fi

# Crear nuevo entorno virtual
echo "📦 Creando nuevo entorno virtual en '$VENV_DIR'..."
"$PYTHON" -m venv "$VENV_DIR"

# Activar entorno virtual
echo "🔧 Activando entorno virtual..."
source "$VENV_DIR/bin/activate"

# Actualizar pip
echo "⬆️  Actualizando pip..."
"$PYTHON" -m pip install --upgrade pip

# Instalar dependencias del backend
echo "📚 Instalando dependencias del backend..."
"$VENV_DIR/bin/python" -m pip install -r backend/requirements.txt

echo ""
echo "✅ Reinstalación completada!"
echo ""
echo "Para ejecutar la aplicación:"
echo "1. Ejecutar: ./start.sh"
echo "2. O manualmente:"
echo "   - Activar entorno: source $VENV_DIR/bin/activate"
echo "   - Ejecutar backend: cd backend && python main.py"
echo "   - Abrir frontend: frontend/index.html en el navegador"
