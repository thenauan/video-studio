"""Erros na tela: nenhum traceback; cada falha vira uma mensagem curta com a causa provável e uma ação.

    link inválido / site não suportado   voltar e colar outro
    privado, removido, idade, login      tentar com os cookies do navegador
    erro de extração                     "O site mudou algo." Atualizar o yt-dlp e tentar de novo
    DRM                                  voltar
    sem internet                         tentar de novo (retoma de onde parou)
    ffmpeg ou Deno ausente               instalar na hora
    disco cheio ou pasta sem permissão   mostra o espaço livre e oferece outra pasta
"""
import logging
import os
import sys

from videostudio import atualizacao, entradas, ferramentas, sistema, trabalhos, ui
from videostudio.config import salvar_config
from videostudio.i18n import t
from videostudio.motor.erros import PEDEM_ATUALIZAR, PEDEM_COOKIES

log = logging.getLogger("videostudio")
NAVEGADORES = ["firefox", "chrome", "edge", "brave", "opera", "vivaldi", "chromium", "safari"]


def escolher_navegador(config):
    """Cookies do navegador (cookiesfrombrowser): de preferência o Firefox, cujos cookies o Windows não bloqueia."""
    opcoes = [(n.capitalize(), n) for n in NAVEGADORES if n != "safari" or sys.platform == "darwin"]
    opcoes.append((t("back"), None))
    escolha = ui.menu(t("cookies_q"), opcoes, padrao=config.get("cookies") or "firefox")
    if escolha:
        config["cookies"] = escolha
        salvar_config(config)
        entradas.esquecer_analisador()
    return escolha


def _mensagem(codigo, resumo=""):
    texto = t(codigo)
    if codigo == "err_unknown" and resumo:
        texto += f" ({ui.cortar(resumo, 120)})"
    return texto


def mostrar_erro_analise(e, url, config, sem_perguntas=False):
    """Falha ao analisar um link. Pode tentar de novo (cookies, atualização) e devolver os itens."""
    log.warning("análise falhou %s: %s", url, getattr(e, "detalhe", e))
    ui.falha(_mensagem(e.codigo, getattr(e, "resumo", "")))
    if sem_perguntas or not ui.interativo() and not os.environ.get("VIDEOSTUDIO_SIMPLES"):
        return None
    opcoes = []
    if e.codigo in PEDEM_COOKIES:
        opcoes.append((t("try_with_cookies"), "cookies"))
    if e.codigo in PEDEM_ATUALIZAR:
        opcoes.append((t("update_ytdlp_retry"), "atualizar"))
        opcoes.append((t("try_with_cookies"), "cookies"))
    if e.codigo == "err_network":
        opcoes.append((t("try_again"), "repetir"))
    if e.codigo == "err_deno" or (e.codigo == "err_extract" and not ferramentas.CAMINHOS.get("deno")):
        opcoes.insert(0, (t("install_deno"), "deno"))
    if not opcoes:
        return None
    opcoes.append((t("paste_another"), "voltar"))
    escolha = ui.menu(t("what_now_q"), opcoes, padrao=opcoes[0][1], legendas="erro")
    if escolha == "voltar":
        return None
    if escolha == "cookies" and not escolher_navegador(config):
        return None
    if escolha == "deno" and not ferramentas.exigir("deno", config):
        return None
    if escolha == "deno":
        entradas.esquecer_analisador()
    if escolha == "atualizar":
        if _atualizar_e_reiniciar({"acao_pendente": url}):
            return None
    try:
        return entradas.analisar_link(url, config)
    except Exception as e2:  # noqa: BLE001
        codigo = getattr(e2, "codigo", "err_unknown")
        ui.falha(_mensagem(codigo, getattr(e2, "resumo", "")))
        return None


def _atualizar_e_reiniciar(retomar_com=None):
    """Atualiza o yt-dlp já. A versão nova só vale num processo novo: o app reinicia sozinho e continua."""
    nova = ui.aguarde(t("updating_ytdlp"), atualizacao.atualizar_ytdlp_agora)
    if nova is None:
        ui.falha(t("err_network"))
        return False
    if nova == "":
        ui.info(t("ytdlp_already_latest"))
        return False
    ui.ok(t("ytdlp_updated", version=nova))
    args = []
    if retomar_com and retomar_com.get("trabalho"):
        args = ["--retomar", retomar_com["trabalho"]]
    elif retomar_com and retomar_com.get("acao_pendente"):
        args = [retomar_com["acao_pendente"]]
    atualizacao.reiniciar(args)
    return True


def tratar_falhas(acao, falhos, resultados, ctx):
    """Itens que falharam: mostra o motivo e oferece a ação certa. Devolve o que mudar para tentar de novo
    ({"pasta"}, {"recriar"}, {"reiniciar"}) ou None."""
    codigos = set()
    for i in falhos:
        e = resultados[i["id"]]["erro"]
        codigo = getattr(e, "codigo", "err_unknown")
        codigos.add(codigo)
        log.warning("falhou %s: %s %s", i["resumo"].get("titulo"), codigo, getattr(e, "detalhe", e))
        ui.falha(f"{ui.cortar(i['resumo'].get('titulo') or '', 50)}: {_mensagem(codigo, getattr(e, 'resumo', '') or str(e))}")
    if ctx.sem_perguntas or not ui.interativo() and not os.environ.get("VIDEOSTUDIO_SIMPLES"):
        return None
    opcoes = []
    if codigos & PEDEM_ATUALIZAR:
        opcoes.append((t("update_ytdlp_retry"), "atualizar"))
    if codigos & (PEDEM_COOKIES | PEDEM_ATUALIZAR):
        opcoes.append((t("try_with_cookies"), "cookies"))
    if codigos & {"err_disk", "err_permission"}:
        livre = sistema.espaco_livre(ctx.pasta)
        if livre is not None:
            ui.info(t("free_space_in", folder=ctx.pasta, size=ui.tamanho(livre)))
        opcoes.append((t("choose_other_folder"), "pasta"))
    if "err_ffmpeg" in codigos:
        opcoes.append((t("install_ffmpeg"), "ffmpeg"))
    if "err_deno" in codigos:
        opcoes.append((t("install_deno"), "deno"))
    if codigos - {"err_drm", "err_unsupported"}:
        opcoes.append((t("try_again"), "repetir"))
    if not opcoes:
        return None
    opcoes.append((t("back_to_menu_option"), "voltar"))
    escolha = ui.menu(t("what_now_q"), opcoes, padrao=opcoes[0][1], legendas="erro")
    if escolha == "voltar":
        return None
    if escolha == "repetir":
        return {"recriar": False}
    if escolha == "cookies":
        return {"recriar": True} if escolher_navegador(ctx.config) else None
    if escolha in ("ffmpeg", "deno"):
        return {"recriar": True} if ferramentas.exigir(escolha, ctx.config) else None
    if escolha == "pasta":
        from videostudio.fluxos.comum import etapa_pasta
        ctx.config.pop("pasta", None)
        pasta = etapa_pasta(ctx.config)
        return {"pasta": pasta} if pasta else None
    if escolha == "atualizar":
        from videostudio.fluxos.comum import pedido_para_guardar
        ident = trabalhos.pausar(acao, ", ".join(i["resumo"].get("titulo", "") for i in falhos)[:80],
                                 pedido_para_guardar(acao, falhos, ctx.por_item, ctx.pasta))
        if _atualizar_e_reiniciar({"trabalho": ident}):
            return {"reiniciar": "sair"}
        trabalhos.remover(ident)
        return {"recriar": False}
    return None
