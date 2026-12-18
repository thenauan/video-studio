"""Fila: roda as tarefas em paralelo (até 3 simultâneas, configurável) com o PainelProgresso do BookStudio.

Cada tarefa roda numa thread (ThreadPoolExecutor) e chama os motores direto, lendo os eventos deles. As threads
só anotam o progresso; quem desenha é a thread principal, no máximo 10 vezes por segundo. Ctrl+C durante o
trabalho pausa a tela e pergunta: continuar, pausar e guardar para depois, ou cancelar (que apaga os .part).
"""
import signal
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait

from videostudio import ui
from videostudio.i18n import t

OCUPADO = threading.Event()  # há trabalho rodando (a atualização do yt-dlp espera)


class Interrupcao:
    """O pedido de parar, compartilhado com os motores: `evento` (threading.Event) e o `modo` ("pause"/"cancel")."""

    def __init__(self):
        self.evento = threading.Event()
        self.modo = None

    def parar(self, modo):
        self.modo = modo
        self.evento.set()


def _texto_progresso(ev):
    feito, total = ev.get("bytes"), ev.get("total")
    if feito and total and ev.get("code", "").startswith("dl_"):
        return f"{ui.tamanho(feito)} / {ui.tamanho(total)}" if total >= feito else ui.tamanho(feito)
    if ev.get("done") is not None and ev.get("total"):
        return f"{ui.duracao(ev['done'])} / {ui.duracao(ev['total'])}"
    if ev.get("count"):
        return t("n_files", n=ev["count"])
    return None


def executar(tarefas, simultaneos=3, perguntar=True):
    """tarefas: [{"id", "titulo", "fn": fn(emitir, interrupcao) -> dict}]. Devolve (resultados, interrompido):
    resultados[id] = {"ok", "resultado", "erro" (exceção), "segundos"}; interrompido: None, "pause" ou "cancel"."""
    painel = ui.PainelProgresso([{"id": x["id"], "titulo": x["titulo"]} for x in tarefas])
    resultados = {x["id"]: {"ok": False, "resultado": None, "erro": None, "segundos": 0.0} for x in tarefas}
    parar = Interrupcao()

    def emissor(fid):
        def emitir(ev):
            tipo = ev.get("type")
            if tipo == "stage":
                painel.atualizar(fid, reiniciar=bool(ev.get("reset")), etapa=t(ev["code"]), vel="", partes="")
            elif tipo == "progress":
                dados = {"etapa": t(ev["code"])} if ev.get("code") else {}
                painel.atualizar(fid, pct=ev.get("pct"), partes=_texto_progresso(ev) or "",
                                 vel=ui.velocidade(ev.get("speed")) if ev.get("speed") else (
                                     f"{ev['speed_x']:.1f}x" if ev.get("speed_x") else ""),
                                 eta=ev.get("eta"), **dados)
        return emitir

    def rodar(tarefa):
        fid = tarefa["id"]
        inicio = time.time()
        painel.atualizar(fid, etapa=t("starting"))
        try:
            r = tarefa["fn"](emissor(fid), parar)
            resultados[fid].update(ok=True, resultado=r)
            if r and r.get("pulado"):
                painel.atualizar(fid, fim="pulado", etapa=t(r.get("motivo") or "dl_already"))
            else:
                painel.atualizar(fid, pct=100.0, fim="ok", final=r.get("resumo_final") if r else None)
        except Exception as e:  # noqa: BLE001 - cada item falha sozinho, sem derrubar a fila
            resultados[fid]["erro"] = e
            codigo = getattr(e, "codigo", None)
            if parar.evento.is_set():
                painel.atualizar(fid, fim="erro", etapa=t("paused") if parar.modo == "pause" else t("cancelled"))
            else:
                painel.atualizar(fid, fim="erro", etapa=t(codigo) if codigo else str(e)[:200])
                import logging
                logging.getLogger("videostudio").exception("falha em %s", tarefa["titulo"])
        finally:
            resultados[fid]["segundos"] = time.time() - inicio

    pedido = threading.Event()
    padrao = signal.getsignal(signal.SIGINT)
    signal.signal(signal.SIGINT, lambda *_: pedido.set())
    OCUPADO.set()
    painel.desenhar()
    try:
        with ThreadPoolExecutor(max_workers=max(1, int(simultaneos))) as pool:
            futuros = [pool.submit(rodar, x) for x in tarefas]
            while True:
                feitos, pendentes = wait(futuros, timeout=0.1)
                painel.desenhar_se_preciso(0.1)
                if not pendentes:
                    break
                if pedido.is_set() and not parar.evento.is_set():
                    acao = _perguntar(painel, padrao) if perguntar else "cancel"
                    signal.signal(signal.SIGINT, lambda *_: pedido.set())
                    pedido.clear()
                    if acao in ("pause", "cancel"):
                        parar.parar(acao)
                        for f in futuros:
                            f.cancel()  # os que nem começaram
                        for x, f in zip(tarefas, futuros):
                            if f.cancelled():
                                painel.atualizar(x["id"], fim="erro", etapa=t("paused") if acao == "pause" else t("cancelled"))
            painel.desenhar()
    finally:
        signal.signal(signal.SIGINT, padrao)
        OCUPADO.clear()
    print()
    return resultados, parar.modo


def _perguntar(painel, padrao):
    """Ctrl+C: continuar, pausar (para retomar depois de onde parou) ou cancelar. Outro Ctrl+C pausa."""
    painel.pausar()
    try:
        signal.signal(signal.SIGINT, padrao)
        print()
        acao = ui.menu(t("interrupt_q"), [(t("interrupt_continue"), "continue"), (t("interrupt_pause"), "pause"),
                                          (t("interrupt_cancel"), "cancel")], padrao="continue", legendas="interromper")
    except (KeyboardInterrupt, ui.Cancelado):
        print()
        acao = "pause"
    if acao == "continue":
        print()
    else:
        ui.info(t("pausing") if acao == "pause" else t("cancelling"))
    painel.retomar()
    return acao
