#!/bin/bash
# Removes VideoStudio: the app's files (a fixed list), its shortcuts and, if you want, its settings.
# Your videos, audio and subtitles are kept, and so are Node.js, Python and FFmpeg.
cd "$(dirname "$0")" || exit 1
if ! grep -q '"video-studio"' package.json 2>/dev/null; then
    echo "[ERROR] This folder does not look like VideoStudio. Nothing was removed."; exit 1
fi
read -r -p "Uninstall VideoStudio from $(pwd)? [y/N] " r
case "$r" in [yY]*) ;; *) echo "Cancelled."; exit 0;; esac
read -r -p "Also delete settings and the Library list? [y/N] " s

for d in "$HOME/Desktop" "$HOME/Área de Trabalho" "$HOME/.local/share/applications"; do
    rm -f "$d/videostudio.desktop"
done
[ "$(uname)" = "Darwin" ] && rm -rf "$HOME/Desktop/VideoStudio.app"
case "$s" in [yY]*)
    rm -rf "$HOME/.video-studio" "$HOME/.config/video-studio" "$HOME/Library/Application Support/video-studio";;
esac
rm -rf node_modules dist
if [ ! -d .git ]; then
    rm -rf src public scripts videostudio build_tools ferramentas tests uploads __pycache__
    rm -f updater.py requirements.txt pyproject.toml electron-main.cjs preload.cjs index.html package.json package-lock.json \
        server.ts server.mjs tsconfig.json vite.config.ts README.md CHANGELOG.md LICENSE .gitignore .gitattributes .reiniciar \
        abrir_no_navegador.bat run_browser.bat installer_linux.sh installer_mac.sh uninstaller_mac.sh uninstaller_linux.sh
    here="$(pwd)"; cd .. && rmdir "$here" 2>/dev/null
fi
echo "VideoStudio was uninstalled."
