#!/bin/bash
cd "$(dirname "$0")"
DIR="$(pwd)"

echo "==================================================="
echo "  VideoStudio - Installer (Linux)  "
echo "  Note: An active internet connection is required. "
echo "  Approximate download size: ~300MB                "
echo "==================================================="

if ! command -v node &> /dev/null; then
    echo "[ERROR] Node.js not found! Please install Node.js."
    exit 1
fi

if ! command -v python3 &> /dev/null; then
    echo "[ERROR] Python3 not found! Please install Python3."
    exit 1
fi

if ! command -v ffmpeg &> /dev/null; then
    echo "[WARNING] FFmpeg not found. Install it (e.g. sudo apt install ffmpeg): VideoStudio needs it to download and convert videos."
fi

echo "Installing Node.js dependencies..."
if ! node scripts/instalar.mjs || ! npm run build; then
    echo "[ERROR] Could not install the app libraries. Check your internet connection and run this installer again."
    exit 1
fi

echo "Installing Python dependencies..."
if ! python3 -m pip install -r requirements.txt; then
    echo "[ERROR] Could not install the Python libraries. Check your internet connection and run this installer again."
    exit 1
fi
# Optional: AI transcription and subtitles (the app installs it when needed, if this fails)
python3 -m pip install faster-whisper || true

echo "Creating system shortcut..."
mkdir -p ~/.local/share/applications
cat << EOF > ~/.local/share/applications/videostudio.desktop
[Desktop Entry]
Name=VideoStudio
Exec=bash -c "cd '$DIR' && npx electron electron-main.cjs"
Icon=$DIR/public/icon.png
Terminal=false
Type=Application
Categories=Utility;
EOF

chmod +x ~/.local/share/applications/videostudio.desktop

# Try to copy the shortcut to the desktop if it exists
if [ -d "$HOME/Desktop" ]; then
    cp ~/.local/share/applications/videostudio.desktop "$HOME/Desktop/"
    chmod +x "$HOME/Desktop/videostudio.desktop"
elif [ -d "$HOME/Área de Trabalho" ]; then
    cp ~/.local/share/applications/videostudio.desktop "$HOME/Área de Trabalho/"
    chmod +x "$HOME/Área de Trabalho/videostudio.desktop"
fi

echo "Installation complete! The 'VideoStudio' application should now be in your system menu or desktop."

