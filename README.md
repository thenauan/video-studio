# VideoStudio — Download, Convert, Cut, Subtitle and Transcribe Video and Audio (YouTube and 1,000+ sites)

**VideoStudio** is a free, open-source desktop app for video and audio: **download** from YouTube and more than a thousand sites, **convert**, **cut**, **compress**, make **GIFs**, and **subtitle** or **transcribe** with AI — on Windows, macOS and Linux. It is the sibling of [BookStudio](https://github.com/thenauan/book-studio), with the same look and feel.

- 🎬 **Download video** in the quality and format you choose (MP4, MKV, WebM), with HDR when the site has it
- 🎵 **Download audio** with cover and metadata (MP3, M4A, Opus, FLAC, WAV)
- 🖼️ **Download images** (the thumbnail or the photos of a post) and **subtitles** from the site, in any language they have
- 🔄 **Convert, cut, compress, extract audio and make GIFs** from links or from files on your computer
- 💬 **Subtitles with AI**: generate them from the speech (faster-whisper), translate them, burn them into the video with animated styles
- 📝 **Transcribe** what is said, as TXT, SRT, VTT or LRC
- 📚 **Library** with everything you made, ready to open, play or reuse
- 🖥️ **Interface** in Portuguese and English, plus automatic translation to other languages

**[⬇️ Download the latest version](https://github.com/thenauan/video-studio/releases/latest)** · [Features](#-features) · [Installation](#-installation) · [How to use](#-how-to-use) · [FAQ](#-faq) · [The family](#-the-family)

---

## ✨ What's in 1.0.0

- 🎛️ **Studio**: paste a link or drop files; each card's first tag chooses what to do, and the other tags follow it.
- 💡 **Items come out of the light**: new cards grow out of the color effect into the top of the list, fast and fluid.
- ⏱️ **Clock-style trim picker**: start and end in hours, minutes and seconds, numbers only, limited to the video's length.
- 🌍 **Smart subtitles**: the card shows which subtitle languages the site has (by the author or automatic) and lets you pick one; translation never offers the language the subtitle is already in.
- 📚 **Finished items fly to the Library**, with the thumbnail next to it in the side menu.
- 🧹 **No duplicate files**: running the same request again reuses the finished file, and resuming an interrupted download keeps the same name.
- 🎨 **Accent colors from the icon**: reds, oranges and purples.

## 🧰 Features

| What | Details |
|---|---|
| 🎬 Download video | Best quality or a limit (4K, 1440p, 1080p, 720p…), MP4/MKV/WebM, subtitles separate or inside the video, chapters, SponsorBlock |
| 🎵 Download audio | MP3, M4A, Opus, FLAC, WAV, with cover, metadata and chapters |
| 🖼️ Images | The thumbnail or the photos of a post (Instagram, X, Reddit… through gallery-dl when needed) |
| 💬 Subtitles | Download from the site, generate with AI, translate (AI or free Google), burn into the video with styles |
| ✂️ Edit | Convert format, cut a part, compress to a size, extract the audio, make a GIF, edit metadata |
| 📝 Transcribe | TXT, SRT, VTT or LRC, in the spoken language or translated |
| ⏸️ Pause and resume | A card's ✕ pauses it; Process continues where it stopped |
| 🍪 Cookies | Use your browser's cookies for videos that need a login or have an age limit |

## 📦 Installation

> An internet connection is needed during installation (to download dependencies, about 300 MB) and to download videos.

### 🪟 Windows (10 and 11)
1. Download **[VideoStudio-Setup.exe](https://github.com/thenauan/video-studio/releases/latest/download/VideoStudio-Setup.exe)**, a single file.
2. Open it and click **Install**. It installs VideoStudio and whatever is missing (Node.js, Python, FFmpeg). No administrator rights needed. If Windows SmartScreen warns about an unknown app, click **More info › Run anyway**.
3. Open **VideoStudio** from the Start menu or the Desktop shortcut.

Already installed? Open the same file: it recognizes the installed version and offers **Update** (newer version) or **Reinstall** (same version). Your files and settings are kept. The app also updates itself when a new version comes out.

### 🍎 macOS
1. Download **[VideoStudio-Unix.zip](https://github.com/thenauan/video-studio/releases/latest/download/VideoStudio-Unix.zip)** and double-click it to extract.
2. Open **Terminal** in the extracted folder and run `bash installer_mac.sh` (it installs Node.js, Python and FFmpeg with Homebrew when available).
3. Open **VideoStudio** from Applications.

### 🐧 Linux
1. Download **[VideoStudio-Unix.zip](https://github.com/thenauan/video-studio/releases/latest/download/VideoStudio-Unix.zip)** and extract it.
2. Install FFmpeg with your package manager (for example `sudo apt install ffmpeg`).
3. In a terminal inside the folder, run `bash installer_linux.sh`.
4. Open **VideoStudio** from your applications menu.

### ⚙️ Requirements
- [Node.js](https://nodejs.org/) 18 or newer
- [Python](https://www.python.org/) 3.10 or newer
- [FFmpeg](https://ffmpeg.org/) (joins video and audio, converts, cuts and compresses)

The installer checks and installs these for you. If something goes missing later, the app repairs itself when it opens. AI transcription (faster-whisper) is installed the first time you use it.

### 🗑️ Uninstall
- Windows: **Settings › Apps › Installed apps › VideoStudio › Uninstall**.
- macOS: `bash uninstaller_mac.sh`. Linux: `bash uninstaller_linux.sh`.

Only the app's files and shortcuts are removed. Your videos, audio and subtitles are kept, and deleting the settings is optional.

## 🚀 How to use

1. **First launch:** choose the interface language and, if you want, the theme, accent color and the folder where files are saved (if you skip it, the app creates `Downloads/VideoStudio`).
2. **Add something:** paste a link (a video, a playlist or a channel) in the bar at the top of the **Studio**, or drop files from your computer.
3. **Choose what to do:** the first tag of each card is the action (download video, download audio, cut, subtitle…). The other tags are its options, and they only offer what makes sense for that item.
4. **Process:** click **Process**. Each card shows the progress, the speed and the time left. Finished items fly to the **Library**.

The **Help** screen inside the app has step-by-step guides for every action.

## ❓ FAQ

**Is it free?** Yes. The app is free and open source (MIT license).

**Which sites work?** YouTube and more than a thousand others supported by [yt-dlp](https://github.com/yt-dlp/yt-dlp), plus image sites through gallery-dl.

**A video asks me to sign in.** Choose your browser in **Settings › Conversion › Browser cookies** and try again.

**Can I use it on a weak computer?** Yes: turn on **Lite mode** (Settings › System and about). The interface loses blur and animations, and one card runs at a time.

**How do I update?** The app updates itself: it checks GitHub Releases when it opens, downloads new versions and asks you to restart.

**Is downloading allowed?** Only download what you have the right to download. VideoStudio was made to make working with video easier and to promote accessibility; do not use it to infringe copyright.

## 🛠️ Development

```bash
npm install                                  # Node dependencies
python -m pip install -r requirements.txt    # Python engine (the same package as the terminal version)
npm run dev                                  # run in development mode
```

The engine is the `videostudio/` Python package, shared with [VideoStudio Terminal Version](https://github.com/thenauan/VideoStudio-Terminal-Version); `videostudio/interface.py` is the bridge to this interface.

## 👨‍👩‍👧 The family

| App | What it does |
|---|---|
| 🎬 **VideoStudio** | This app |
| ⌨️ [VideoStudio Terminal Version](https://github.com/thenauan/VideoStudio-Terminal-Version) | The same engine in the terminal |
| 📚 [BookStudio](https://github.com/thenauan/book-studio) | Audiobooks, e-book translation and conversion, synced text |
| ⌨️ [BookStudio Terminal Version](https://github.com/thenauan/BookStudio-Terminal-Version) | BookStudio in the terminal |
| 🎧 [Audiobook Player](https://github.com/thenauan/audiobook-player) | Listen to your audiobooks, with synced text ([open on the web](https://thenauan.github.io/audiobook-player/)) |

## ⚖️ License

MIT License
