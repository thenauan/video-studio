#!/bin/bash
cd "$(dirname "$0")"
DIR="$(pwd)"

echo "==================================================="
echo "  VideoStudio - Installer (Mac OS) "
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
    if command -v brew &> /dev/null; then
        echo "Installing FFmpeg (audio encoder)..."
        brew install ffmpeg
    else
        echo "[WARNING] FFmpeg not found. Install it (brew install ffmpeg): VideoStudio needs it to download and convert videos."
    fi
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

echo "Creating executable app (.app) on Desktop..."
APP_DIR="$HOME/Desktop/VideoStudio.app"
mkdir -p "$APP_DIR/Contents/MacOS"
mkdir -p "$APP_DIR/Contents/Resources"

cat << EOF > "$APP_DIR/Contents/MacOS/launcher"
#!/bin/bash
cd "$DIR"
export PATH="/usr/local/bin:/opt/homebrew/bin:\$PATH"
npx electron electron-main.cjs
EOF

chmod +x "$APP_DIR/Contents/MacOS/launcher"

# Ícone e identificação do app (sem o Info.plist o macOS mostra o ícone genérico)
cp "$DIR/public/icon.icns" "$APP_DIR/Contents/Resources/icon.icns"
cat << 'PLIST' > "$APP_DIR/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>VideoStudio</string>
  <key>CFBundleDisplayName</key><string>VideoStudio</string>
  <key>CFBundleIdentifier</key><string>com.thenauan.videostudio</string>
  <key>CFBundleExecutable</key><string>launcher</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.1</string>
</dict>
</plist>
PLIST
touch "$APP_DIR"

echo "Installation complete! An executable 'VideoStudio.app' was created on your Desktop."

