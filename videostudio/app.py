"""VideoStudio Terminal Version: ponto de entrada, argumentos, banner e o menu principal "O que você quer fazer?".

    videostudio                                   abre o menu
    videostudio <link ou arquivo> [opções]        faz a ação padrão direto, sem menu
        --audio mp3     só o áudio (link) ou extrair o áudio (arquivo)
        --qualidade N   altura máxima do vídeo (1080, 720...)
        --transcrever   também transcrever (ou transcrever o arquivo)
        --yes           sem perguntas: tudo no padrão
    videostudio --help                            todas as opções

Abertura rápida: só rich e questionary são importados no início; yt_dlp e PIL carregam numa thread enquanto a
tela inicial aparece. Dependências e atualizações nunca bloqueiam a tela inicial (só na primeira instalação).
"""
import argparse
import os
import sys
import threading
import time

from videostudio import NOME, VERSAO, i18n
from videostudio.config import caminho_config, ler_config, pasta_logs, salvar_config
from videostudio.i18n import t

_INICIO = time.perf_counter()


def _idioma_pedido(argv):
    for i, a in enumerate(argv):
        if a == "--lang" and i + 1 < len(argv):
            return argv[i + 1]
        if a.startswith("--lang="):
            return a.split("=", 1)[1]
    return None


def _argumentos():
    p = argparse.ArgumentParser(prog="videostudio", description=t("cli_description"))
    p.add_argument("entradas", nargs="*", help=t("cli_inputs_help"))
    p.add_argument("--audio", nargs="?", const="mp3", choices=["mp3", "m4a", "opus", "flac", "wav"], help=t("cli_audio_help"))
    p.add_argument("--qualidade", "--quality", type=int, metavar="N", help=t("cli_quality_help"))
    p.add_argument("--transcrever", "--transcribe", action="store_true", help=t("cli_transcribe_help"))
    p.add_argument("-y", "--yes", action="store_true", help=t("cli_yes_help"))
    p.add_argument("-o", "--saida", "--output", help=t("cli_output_help"))
    p.add_argument("--lang", choices=i18n.IDIOMAS, metavar="LANG", help=t("cli_lang_help", langs=", ".join(i18n.IDIOMAS)))
    p.add_argument("--no-update-check", action="store_true", help=t("cli_no_update_help"))
    p.add_argument("--debug", action="store_true", help=t("cli_debug_help"))
    p.add_argument("--retomar", metavar="ID", help=argparse.SUPPRESS)
    p.add_argument("--reiniciado", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--version", action="version", version=f"{NOME} {VERSAO}")
    return p.parse_args()


def _pre_carregar():
    """yt_dlp e PIL numa thread: quando o primeiro link chega, eles já estão prontos."""
    def carregar():
        try:
            import yt_dlp  # noqa: F401
            from yt_dlp import extractor  # noqa: F401 - a lista de sites é a parte lenta
            import PIL.Image  # noqa: F401
        except Exception:  # noqa: BLE001
            pass
    threading.Thread(target=carregar, daemon=True).start()


# ---------------------------------------------------------------------------------------------
# Atualizações
# ---------------------------------------------------------------------------------------------
def avisar_atualizacao(verificacao, sem_perguntas):
    """Versão nova do app no GitHub: mostra o que mudou e oferece atualizar pelo terminal. True se atualizou."""
    from videostudio import atualizacao, ui
    release = verificacao.resultado(espera=0.05) if verificacao else None
    if not release:
        return False
    nova = str(release.get("tag_name", "")).lstrip("v")
    tipo = atualizacao.tipo_de_instalacao()
    itens = atualizacao.novidades(release)
    ui.painel([t("update_available", new=nova, current=VERSAO)] + [f"{ui.ICONE['item']} {i}" for i in itens],
              titulo=t("update_whats_new"))
    if sem_perguntas or not sys.stdin.isatty() or not ui.sim_nao(t("update_q"), padrao=True):
        ui.info(t("update_later", command=atualizacao.comando_texto(tipo)))
        return False
    resultado = ui.aguarde(t("updating"), atualizacao.atualizar, release, tipo)
    if resultado == "ok":
        ui.ok(t("update_done", version=nova))
        config = ler_config()
        config["novidades"] = {"versao": nova, "itens": itens}
        salvar_config(config)
        atualizacao.reiniciar(["--reiniciado"])
        return True
    if resultado == "janela":
        ui.ok(t("update_windows_window"))
        return True
    ui.falha(t("update_failed", command=atualizacao.comando_texto(tipo)))
    return False


def _mostrar_novidades(config):
    """Depois de atualizar, a tela de novidades (uma vez)."""
    from videostudio import ui
    nov = config.pop("novidades", None)
    if nov and nov.get("versao") == VERSAO:
        ui.painel([f"{ui.ICONE['item']} {i}" for i in nov.get("itens") or []] or [t("update_done", version=VERSAO)],
                  titulo=t("whats_new_title", version=VERSAO), cor="green")
        salvar_config(config)


def _ytdlp_atualizado(atualizacao_ytdlp, config, args):
    """Na tela inicial: se o yt-dlp foi atualizado em segundo plano, reinicia (sem download em andamento)."""
    from videostudio import atualizacao, fila, ui
    if not atualizacao_ytdlp or not atualizacao_ytdlp.terminou():
        return
    if atualizacao_ytdlp.verificado:
        config["ytdlp_verificado"] = time.time()
        salvar_config(config)
        atualizacao_ytdlp.verificado = False
    if atualizacao_ytdlp.nova and not fila.OCUPADO.is_set():
        ui.ok(t("ytdlp_updated", version=atualizacao_ytdlp.nova))
        atualizacao.reiniciar(["--reiniciado"] + (["--no-update-check"] if args.no_update_check else []))


# ---------------------------------------------------------------------------------------------
# Menu principal
# ---------------------------------------------------------------------------------------------
ACOES_MENU = ["baixar_video", "baixar_audio", "baixar_imagens", "baixar_legendas", "gerar_legendas", "traduzir_legendas",
              "transcrever", "converter",
              "extrair_audio", "audio_para_video", "cortar", "metadados", "comprimir", "gif"]


def _opcoes_menu():
    from videostudio import ui
    ic = ui._ic
    opcoes = [(f"{ui.icone_acao(a)} {t('action_' + a)}", a) for a in ACOES_MENU]
    opcoes += [(f"{ic('📚', '■')} {t('menu_library')}", "biblioteca"), (f"{ic('⚙️', '≡')} {t('menu_settings')}", "config"),
               (f"{ic('🗣️', '◎')} {t('menu_language')}", "idioma"), (f"{ic('🚪', '×')} {t('menu_exit')}", "sair")]
    return opcoes


def escolher_idioma(config):
    from videostudio import ui
    codigos = list(i18n.IDIOMAS)
    opcoes = [(f"{t('language_system')} ({i18n.NOMES.get(i18n.idioma_do_sistema(), '')})", "")] + \
             [(i18n.NOMES.get(c, c) + ("" if c in ("pt", "en") else " *"), c) for c in codigos]
    ui.info(t("language_machine_note"))
    escolha = ui.menu(t("prompt_interface_language"), opcoes, padrao=config.get("idioma") or "")
    if escolha:
        config["idioma"] = escolha
    else:
        config.pop("idioma", None)
    salvar_config(config)
    i18n.configurar(config.get("idioma"))
    ui.ok(t("language_changed", language=i18n.NOMES.get(i18n.atual, i18n.atual)))
    if i18n.atual not in ("pt", "en"):
        ui.info(t("language_machine_note"))


def _retomar_pendentes(config, args):
    """Trabalhos pausados: oferece continuar de onde pararam."""
    from videostudio import trabalhos, ui
    lista = trabalhos.pendentes()
    if not lista or args.yes or not sys.stdin.isatty():
        return None
    opcoes = [(f"{ui.icone_acao(j['dados']['acao'])} {ui.cortar(j['titulo'], 60)}", j) for j in lista[:8]
              if j.get("dados", {}).get("acao") in ACOES_MENU]
    if not opcoes:
        return None
    opcoes += [(t("resume_later"), "depois"), (t("resume_discard"), "descartar")]
    escolha = ui.menu(t("resume_q", n=len(opcoes) - 2), opcoes, padrao=opcoes[0][1], legendas="retomar")
    if escolha == "depois":
        return None
    if escolha == "descartar":
        for j in lista:
            trabalhos.remover(j["id"])
        ui.ok(t("resume_discarded"))
        return None
    from videostudio import fluxos
    return fluxos.retomar(escolha, config)


def menu_principal(config, args, atualizacao_ytdlp):
    from videostudio import biblioteca, fluxos, ui
    try:
        if _retomar_pendentes(config, args) == "sair":
            return 0
    except ui.Cancelado:
        pass
    while True:
        _ytdlp_atualizado(atualizacao_ytdlp, config, args)
        print()
        try:
            opcao = ui.menu(t("menu_q"), _opcoes_menu(), padrao=config.get("ultima_opcao") or "baixar_video", legendas="acao")
        except ui.Cancelado:
            return 0
        if opcao == "sair":
            return 0
        if opcao in ACOES_MENU:
            config["ultima_opcao"] = opcao
            salvar_config(config)
        try:
            if opcao == "biblioteca":
                pedido = biblioteca.tela(config)
                resultado = fluxos.executar(pedido[0], config, iniciais=[pedido[1]]) if pedido else None
            elif opcao == "config":
                resultado = configuracoes(config)
            elif opcao == "idioma":
                escolher_idioma(config)
                resultado = None
            else:
                resultado = fluxos.executar(opcao, config)
        except ui.Cancelado:
            print()
            ui.info(t("back_to_menu"))
            continue
        if resultado == "sair":
            return 0


# ---------------------------------------------------------------------------------------------
# Configurações
# ---------------------------------------------------------------------------------------------
def configuracoes(config):
    from videostudio import ferramentas, sistema, ui
    from videostudio.config import pasta_config, pasta_padrao
    sim = lambda v: t("on_word") if v else t("off_word")  # noqa: E731
    while True:
        cookies = config.get("cookies")
        opcoes = [
            (t("set_folder", folder=ui.cortar(config.get("pasta") or pasta_padrao(), 50)), "pasta"),
            (t("set_parallel", n=config.get("simultaneos") or 3), "simultaneos"),
            (t("set_fragments", n=config.get("fragmentos") or 8), "fragmentos"),
            (t("set_thumbnail", state=sim(config.get("miniatura", True))), "miniatura"),
            (t("set_archive", state=sim(config.get("registro", True))), "registro"),
            (t("set_cookies", browser=cookies.capitalize() if cookies else t("none_word")), "cookies"),
            (t("set_model", model=config.get("modelo") or "small"), "modelo"),
        ]
        if ferramentas.CAMINHOS.get("aria2c"):
            opcoes.append((t("set_aria2c", state=sim(config.get("aria2c"))), "aria2c"))
        opcoes += [(t("set_check_deps"), "deps"), (t("set_update_tools"), "ferramentas"), (t("set_update_ytdlp"), "ytdlp"),
                   (t("set_open_config"), "abrir"), (t("back"), "voltar")]
        escolha = ui.menu(t("menu_settings"), opcoes, padrao="voltar", legendas="config")
        if escolha == "voltar":
            return None
        if escolha == "pasta":
            nova = ui.perguntar(t("folder_prompt"), config.get("pasta") or pasta_padrao())
            from videostudio.entradas import separar
            nova = os.path.normpath(os.path.expanduser((separar(nova) or [nova])[0]))
            if sistema.pasta_gravavel(nova):
                config["pasta"] = nova
            else:
                ui.falha(t("err_folder_not_writable", folder=nova))
        elif escolha == "simultaneos":
            config["simultaneos"] = ui.menu(t("set_parallel_q"), [(str(n), n) for n in range(1, 7)], padrao=config.get("simultaneos") or 3)
        elif escolha == "fragmentos":
            config["fragmentos"] = ui.menu(t("set_fragments_q"), [(str(n), n) for n in (1, 2, 4, 8, 12, 16)],
                                           padrao=config.get("fragmentos") or 8)
        elif escolha in ("miniatura", "registro"):
            config[escolha] = not config.get(escolha, True)
        elif escolha == "aria2c":
            config["aria2c"] = not config.get("aria2c")
        elif escolha == "cookies":
            from videostudio.fluxos.erros import NAVEGADORES
            from videostudio import entradas
            config["cookies"] = ui.menu(t("cookies_q"), [(t("none_word"), None)] + [(n.capitalize(), n) for n in NAVEGADORES],
                                        padrao=cookies)
            entradas.esquecer_analisador()
        elif escolha == "modelo":
            from videostudio.motor.acoes import TAGS
            config["modelo"] = ui.menu(t("tag_modelo"), [(t(r[1:]), v) for v, r in TAGS["modelo"]["opcoes"]],
                                       padrao=config.get("modelo") or "small", legendas="modelo")
        elif escolha == "deps":
            ferramentas.verificar(config)
            from videostudio import dependencias
            if not dependencias.faltando():
                ui.ok(t("deps_all_ok"))
        elif escolha == "ferramentas":
            ferramentas.atualizar_ferramentas(config)
        elif escolha == "ytdlp":
            from videostudio.fluxos.erros import _atualizar_e_reiniciar
            _atualizar_e_reiniciar()
        elif escolha == "abrir":
            pasta_config().mkdir(parents=True, exist_ok=True)
            sistema.abrir(str(pasta_config()))
        salvar_config(config)


# ---------------------------------------------------------------------------------------------
# Linha de comando
# ---------------------------------------------------------------------------------------------
def acao_da_linha_de_comando(args):
    """A ação padrão para o que veio na linha de comando, e as opções dela."""
    from videostudio.entradas import e_link, separar
    entradas = separar("\n".join(args.entradas))
    link = any(e_link(e) for e in entradas)
    cli = {}
    if args.qualidade:
        cli.update(altura=args.qualidade, altura_cli=args.qualidade)
    if args.audio:
        cli["formato_audio"] = args.audio
    if link:
        acao = "baixar_audio" if args.audio else "baixar_video"
        if args.transcrever:
            cli["transcrever"] = True
    elif args.audio:
        acao = "extrair_audio"
    elif args.transcrever:
        acao = "transcrever"
    else:
        acao = "converter"
    return acao, entradas, cli


def main():
    config = ler_config()
    i18n.configurar(_idioma_pedido(sys.argv[1:]), config.get("idioma"))
    args = _argumentos()
    from videostudio import dependencias
    ok, instalou = dependencias.garantir_bibliotecas(perguntar=not args.yes)
    if not ok:
        return 1
    if instalou:  # acabaram de ser instaladas: abre de novo para carregar
        from videostudio import atualizacao
        atualizacao.reiniciar(sys.argv[1:])
    from videostudio import sistema
    sistema.configurar_log(pasta_logs(), args.debug)
    _pre_carregar()
    from videostudio import atualizacao, ferramentas, ui
    sem_rede = atualizacao.desligada(args.no_update_check)
    verificacao = None if sem_rede or args.reiniciado else atualizacao.Verificacao(VERSAO)
    atualizacao_ytdlp = None if sem_rede else atualizacao.AtualizacaoYtdlp(config.get("ytdlp_verificado"))
    if not args.reiniciado:
        ui.banner(NOME, VERSAO)
    sistema.medir("abertura", segundos=f"{time.perf_counter() - _INICIO:.3f}")
    if not ferramentas.carregar(config):  # primeira vez (ou algo sumiu): verificação completa
        if not ferramentas.verificar(config, perguntar=not args.yes):
            ui.falha(t("err_ffmpeg"))
    _mostrar_novidades(config)
    if avisar_atualizacao(verificacao, args.yes):
        return 0
    try:
        if args.retomar:
            from videostudio import fluxos, trabalhos
            trabalho = next((j for j in trabalhos.pendentes() if j["id"] == args.retomar), None)
            if trabalho:
                fluxos.retomar(trabalho, config)
        elif args.entradas:
            from videostudio import fluxos
            acao, entradas, cli = acao_da_linha_de_comando(args)
            fluxos.executar(acao, config, iniciais=entradas, sem_perguntas=args.yes, saida=args.saida, cli=cli)
            if args.yes:
                return 0
    except ui.Cancelado:
        if args.yes:
            return 130
    if args.yes:
        return 0
    # Sem terminal interativo (scripts, testes), o menu vira lista numerada; o fim da entrada fecha o app
    return menu_principal(config, args, atualizacao_ytdlp)


def executar():
    """Ponto de entrada (VideoStudio Terminal Version.bat, python -m videostudio e o comando videostudio do pip/pipx)."""
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print()
        sys.exit(130)
    except Exception:  # noqa: BLE001 - nenhum traceback na tela: vai para o log
        import logging
        logging.getLogger("videostudio").exception("erro inesperado")
        print("\n  ✗ " + t("err_unexpected", path=str(pasta_logs() / "videostudio.log")))
        sys.exit(1)
