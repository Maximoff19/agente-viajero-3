#!/bin/bash

set -e

echo "🚀 Instalando dependencias del Agente Viajero..."

# Detectar binario de Python (preferir python3)
PYTHON=${PYTHON:-$(command -v python3 || command -v python || true)}
if [ -z "$PYTHON" ]; then
  echo "❌ No se encontró Python. Instala Python 3 (p.ej. 'brew install python')"
  exit 1
fi

# Detectar/establecer directorio del entorno virtual (preferir 'venv')
if [ -n "$VENV_DIR" ]; then
  : # usar el proporcionado por el usuario
elif [ -d "venv" ]; then
  VENV_DIR=venv
elif [ -d ".venv" ]; then
  VENV_DIR=.venv
else
  VENV_DIR=venv
fi

# Crear entorno virtual si no existe
if [ ! -d "$VENV_DIR" ]; then
  echo "📦 Creando entorno virtual en '$VENV_DIR'..."
  "$PYTHON" -m venv "$VENV_DIR"
fi

# Activar entorno virtual
echo "🔧 Activando entorno virtual..."
source "$VENV_DIR/bin/activate"

# Instalar dependencias del backend
echo "📚 Instalando dependencias del backend..."
"$VENV_DIR/bin/python" -m pip install -r backend/requirements.txt

echo "✅ Instalación completada!"
echo ""
echo "Para ejecutar la aplicación:"
echo "1. Activar entorno virtual: source $VENV_DIR/bin/activate"
echo "2. Ejecutar backend: cd backend && python main.py"
echo "3. Abrir frontend: abrir frontend/index.html en el navegador"
