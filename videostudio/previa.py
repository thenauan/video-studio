"""Prévia em movimento: uma janelinha do ffplay (que vem com o ffmpeg), num formato leve (até 480p).

  vídeo e áudio juntos   ffplay -autoexit -window_title "<título>" <url>
  separados (YouTube)    ffmpeg -i <vídeo> -i <áudio> -c copy -f matroska - | ffplay -autoexit -
  só áudio               ffplay -nodisp, com "tocando prévia, Esc para parar" no terminal

Repassa os cabeçalhos HTTP que o yt-dlp informa (sem eles, X e Instagram recusam). O processo roda em segundo
plano e é encerrado ao apertar Esc ou ao sair da tela. Se o ffplay falhar, oferece abrir o link no navegador.
"""
import os
import subprocess
import sys
import time
import webbrowser

from videostudio import ferramentas, ui
from videostudio.i18n import t

_SEM_JANELA = {"creationflags": 0x08000000} if os.name == "nt" else {}


def _cabecalhos(fmt):
    h = (fmt or {}).get("http_headers") or {}
    if not h:
        return []
    return ["-headers", "".join(f"{k}: {v}\r\n" for k, v in h.items())]


def _tecla_esc():
    """True se Esc (ou q) foi apertado, sem bloquear."""
    if os.name == "nt":
        import msvcrt
        while msvcrt.kbhit():
            c = msvcrt.getwch()
            if c in ("\x1b", "q", "Q"):
                return True
        return False
    import select
    if select.select([sys.stdin], [], [], 0)[0]:
        c = os.read(sys.stdin.fileno(), 1)
        return c in (b"\x1b", b"q", b"Q")
    return False


class _ModoTecla:
    """No macOS e no Linux, lê teclas sem Enter enquanto a prévia toca."""

    def __enter__(self):
        self.antigo = None
        if os.name != "nt" and sys.stdin.isatty():
            import termios
            import tty
            self.antigo = termios.tcgetattr(sys.stdin)
            tty.setcbreak(sys.stdin.fileno())
        return self

    def __exit__(self, *_):
        if self.antigo is not None:
            import termios
            termios.tcsetattr(sys.stdin, termios.TCSADRAIN, self.antigo)


def _comandos(item):
    """Lista de processos a abrir (encadeados por pipe) e se é só áudio."""
    ffplay, ffmpeg = ferramentas.CAMINHOS.get("ffplay"), ferramentas.CAMINHOS.get("ffmpeg")
    titulo = (item.get("resumo") or {}).get("titulo") or "VideoStudio"
    base = [ffplay, "-hide_banner", "-loglevel", "error", "-autoexit", "-window_title", titulo, "-x", "854", "-y", "480"]
    if item.get("origem") == "arquivo":
        so_audio = not (item.get("sonda") or {}).get("vcodec")
        return [base + (["-nodisp"] if so_audio else []) + [item["caminho"]]], so_audio
    from videostudio.motor.formatos import formato_previa
    video, audio = formato_previa(item.get("info") or {})
    if video and not audio:
        return [base + _cabecalhos(video) + [video["url"]]], False
    if video and audio:
        juntar = [ffmpeg, "-hide_banner", "-loglevel", "error"] + _cabecalhos(video) + ["-i", video["url"]] \
            + _cabecalhos(audio) + ["-i", audio["url"], "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-f", "matroska", "-"]
        return [juntar, base + ["-"]], False
    if audio:
        return [base + ["-nodisp"] + _cabecalhos(audio) + [audio["url"]]], True
    return [], False


def assistir(item, config):
    if not ferramentas.CAMINHOS.get("ffplay") and not ferramentas.exigir("ffplay", config):
        return
    if item.get("raso"):
        from videostudio import entradas
        ui.aguarde(t("analyzing", site=item["resumo"].get("site") or ""), entradas.completar, item, config, entradas.analisador(config))
    comandos, so_audio = _comandos(item)
    if not comandos:
        ui.falha(t("preview_unavailable"))
        return _oferecer_navegador(item)
    procs = []
    try:
        anterior = None
        for k, cmd in enumerate(comandos):
            p = subprocess.Popen(cmd, stdin=anterior.stdout if anterior else subprocess.DEVNULL,
                                 stdout=subprocess.PIPE if k < len(comandos) - 1 else subprocess.DEVNULL,
                                 stderr=subprocess.PIPE, **_SEM_JANELA)
            if anterior:
                anterior.stdout.close()  # o ffplay é o único leitor do pipe
            procs.append(p)
            anterior = p
    except OSError:
        _encerrar(procs)
        ui.falha(t("preview_failed"))
        return _oferecer_navegador(item)
    ui.info(t("preview_playing_audio") if so_audio else t("preview_playing"))
    inicio = time.time()
    parou = False
    try:
        with _ModoTecla():
            while procs[-1].poll() is None:
                if _tecla_esc():
                    parou = True
                    break
                time.sleep(0.1)
    except KeyboardInterrupt:
        parou = True
    finally:
        _encerrar(procs)
    final = procs[-1]
    if not parou and final.returncode not in (0, None) and time.time() - inicio < 5:  # caiu logo: o site recusou
        detalhe = (final.stderr.read() or b"").decode("utf-8", "replace") if final.stderr else ""
        import logging
        logging.getLogger("videostudio").warning("prévia falhou: %s", detalhe[-500:])
        ui.falha(t("preview_failed"))
        _oferecer_navegador(item)


def _encerrar(procs):
    for p in reversed(procs):
        if p.poll() is None:
            p.terminate()
            try:
                p.wait(2)
            except subprocess.TimeoutExpired:
                p.kill()


def _oferecer_navegador(item):
    url = (item.get("resumo") or {}).get("url") or item.get("url")
    if url and ui.sim_nao(t("preview_open_browser_q"), padrao=True):
        webbrowser.open(url)
