"""Um arquivo por ação: cada um faz as perguntas das tags daquela ação e chama o motor. O roteiro das etapas
(links, o que foi encontrado, opções, pasta, previsões, processamento, conclusão) fica em comum.py."""
import importlib

MODULOS = {
    "baixar_video": "baixar", "baixar_audio": "baixar", "baixar_imagens": "baixar", "baixar_legendas": "baixar",
    "gerar_legendas": "legendas", "traduzir_legendas": "legendas", "transcrever": "transcrever", "converter": "converter", "extrair_audio": "extrair_audio", "audio_para_video": "audio_para_video", "cortar": "cortar",
    "metadados": "metadados", "comprimir": "comprimir", "gif": "gif",
}


def modulo(acao):
    return importlib.import_module(f"videostudio.fluxos.{MODULOS[acao]}")


def executar(acao, config, iniciais=None, sem_perguntas=False, saida=None, cli=None):
    """Roda uma ação do começo ao fim; "fazer mais com este vídeo" emenda outra ação com os mesmos itens.
    Devolve "sair", "menu" ou None."""
    from videostudio.fluxos import comum
    itens = None
    while True:
        m = modulo(acao)
        if hasattr(m, "rodar"):
            r = m.rodar(config, iniciais=iniciais, sem_perguntas=sem_perguntas)
        else:
            r = comum.rodar(acao, m, config, iniciais, sem_perguntas, saida, cli, itens=itens)
        if not (isinstance(r, tuple) and r[0] == "mais"):
            return r
        proxima = _proxima(r[1], config)
        if proxima is None:
            return "menu"
        acao, itens, iniciais = proxima
        cli = None


def _proxima(feitos, config):
    """Menu das ações e os itens certos para a escolhida: o arquivo gerado quando a ação trabalha com arquivos
    (cortar, converter, legendas pela IA...), o link quando precisa do site (baixar de novo, legendas do site)."""
    import os
    from videostudio import entradas, ui
    from videostudio.i18n import t
    from videostudio.motor import acoes as cat
    from videostudio.motor import formatos as fm
    tem_link = any(f["item"]["origem"] == "link" for f in feitos)
    escolhas = []
    for a in cat.ORDEM:
        aceita = cat.ACOES[a]["entrada"]
        if "arquivo" in aceita or ("link" in aceita and tem_link):
            escolhas.append((f"{ui.icone_acao(a)} {t('action_' + a)}", a))
    escolhas.append((t("back"), None))
    acao = ui.menu(t("do_more_q"), escolhas, legendas="acao")
    if acao is None:
        return None
    aceita = cat.ACOES[acao]["entrada"]
    itens, caminhos = [], []
    for f in feitos:
        item, arquivos = f["item"], f["arquivos"]
        legendas = [a for a in arquivos if a.lower().endswith(cat.EXT_LEGENDA)]
        midias = [a for a in arquivos if cat.tipo_do_arquivo(a) in ("video", "audio")]
        site = item["origem"] == "link" and bool(fm.legendas_disponiveis(item.get("info") or {}))
        quer_link = "arquivo" not in aceita or (acao in ("transcrever", "traduzir_legendas") and site and not legendas)
        if quer_link and item["origem"] == "link" and "link" in aceita:
            itens.append(item)
        elif acao == "traduzir_legendas" and legendas:
            caminhos += legendas[:1]
        elif midias and "arquivo" in aceita:
            caminhos += midias[:1]
        elif item["origem"] == "arquivo" and "arquivo" in aceita and os.path.isfile(item["caminho"]):
            caminhos.append(item["caminho"])
        elif item["origem"] == "link" and "link" in aceita:
            itens.append(item)
    if acao == "metadados":  # tem a sua própria tela: recebe os caminhos
        return (acao, None, caminhos) if caminhos else None
    for c in caminhos:
        try:
            itens.append(entradas.analisar_legenda(c) if c.lower().endswith(cat.EXT_LEGENDA) else entradas.analisar_arquivo(c, config))
        except Exception:  # noqa: BLE001 - arquivo que sumiu ou não abre: fica de fora
            ui.falha(t("err_unreadable_file", name=os.path.basename(c)))
    if not itens:
        ui.falha(t("nothing_to_do"))
        return None
    return acao, itens, None


def retomar(trabalho, config):
    from videostudio.fluxos import comum
    return comum.retomar(trabalho, modulo(trabalho["dados"]["acao"]), config)
