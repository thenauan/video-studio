"""Transcrever: áudio vira texto (TXT, SRT, VTT) com o faster-whisper, no computador e sem custo.

Antes de transcrever um link, usa as legendas do site quando existem (instantâneo). O modelo (algumas centenas
de MB) só é baixado na primeira vez; o faster-whisper é instalado na hora em que a função é usada.
"""
import os
import tempfile
from pathlib import Path

from videostudio import dependencias, ui
from videostudio.fluxos import comum
from videostudio.i18n import t
from videostudio.motor import formatos as fm
from videostudio.motor import transcricao_motor as tm


def garantir_whisper():
    if tm.tem_whisper():
        return True
    ui.alerta(t("needs_whisper"))
    ok = dependencias.opcional("faster_whisper", lambda: ui.sim_nao(t("install_whisper_q"), padrao=True))
    if ok:
        ui.ok(t("whisper_installed"))
    else:
        ui.falha(t("err_whisper"))
    return ok


def garantir_whisper_silencioso():
    return tm.tem_whisper()


def pergunta_dinamica(tag, itens, config, opcoes, sem_perguntas):
    if tag == "idioma_legenda_destino":  # traduzir a transcrição: a mesma pergunta (e o mesmo motor) das legendas
        from videostudio.fluxos import legendas
        return legendas.pergunta_dinamica(tag, itens, config, opcoes, sem_perguntas)
    return {}


def _alvo(op):
    v = op.get("idioma_legenda_destino") or "original"
    return None if v == "original" else v


def depois_da_tag(tag, itens, config, opcoes):
    if tag == "formato_texto" and not opcoes.get("formato_texto"):
        opcoes["formato_texto"] = ["txt"]
    if tag == "formato_texto":
        precisa = any(i["origem"] == "arquivo" or not fm.legendas_disponiveis(i.get("info") or {}) for i in itens)
        if precisa and not garantir_whisper():
            raise ui.Cancelado


def saida(acao, item, op):
    nome = op.get("_nome") or item["resumo"].get("titulo") or "transcricao"
    ext = (op.get("formato_texto") or ["txt"])[0]
    return nome, f"{_alvo(op)}.{ext}" if _alvo(op) else ext


def _traduzida(item, op, base, midia, ctx, emitir, parar):
    """Transcrição traduzida: as falas (legenda do site ou a IA ouvindo) traduzidas e gravadas como nome.xx.ext."""
    from videostudio.fluxos import legendas
    formatos = op.get("formato_texto") or ["txt", "srt"]
    trechos, palavras, origem = None, None, None
    if item["origem"] == "link":
        legenda = _legenda_do_site(item, op.get("idioma_fala") or "auto", ctx, emitir, parar)
        if legenda:
            try:
                trechos = tm.ler_legenda(legenda)
            finally:
                comum.apagar(legenda)
    if not trechos:
        if not garantir_whisper_silencioso():
            raise tm.TranscricaoErro("err_whisper")
        midia = midia()
        idioma = op.get("idioma_fala") or "auto"
        try:
            dados = tm.reconhecer(midia, op.get("modelo") or ctx.config.get("modelo") or "small",
                                  None if idioma == "auto" else idioma, emitir, parar.evento, ctx.modelos,
                                  (item.get("resumo") or {}).get("duracao"), ctx.bins.get("ffmpeg"))
        except tm.Cancelado:
            from videostudio.motor.download_motor import Cancelado
            raise Cancelado from None
        trechos, palavras, origem = dados["trechos"], dados["palavras"], dados.get("idioma")
    if not trechos:
        raise tm.TranscricaoErro("err_empty_subtitles")
    if origem != _alvo(op):
        trechos, palavras = legendas.traduzir(trechos, palavras, op, origem, emitir, parar)
    return tm.gravar(trechos, f"{base}.{_alvo(op)}", formatos, palavras)


def _legenda_do_site(item, idioma, ctx, emitir, parar):
    """Baixa a legenda do site (manual de preferência) para uma pasta temporária. Devolve o caminho ou None."""
    langs = fm.legendas_disponiveis(item.get("info") or {})
    if not langs:
        return None
    escolha = idioma if idioma in langs else next((l for l, tipo in langs.items() if tipo == "manual"), None) \
        or (item["info"].get("language") if item["info"].get("language") in langs else next(iter(langs)))
    from videostudio.motor import download_motor as dm
    pasta = tempfile.mkdtemp(prefix="videostudio_leg_")
    try:
        r = dm.baixar(item["info"], {"tipo": "legendas", "pasta": pasta, "nome": "leg", "idiomas_legenda": [escolha],
                                     "formato_legenda": "srt", "substituir": True}, ctx.ajustes, emitir, parar.evento)
        return r["principal"]
    except dm.DownloadErro:
        return None


def texto_da_midia(item, midia, saida_base, op, ctx, emitir, parar):
    """Legendas do site quando há; senão, o faster-whisper. Devolve (arquivos, segundos de áudio transcritos)."""
    formatos = op.get("formato_texto") or ["txt", "srt"]
    idioma = op.get("idioma_fala") or "auto"
    if item["origem"] == "link":
        legenda = _legenda_do_site(item, idioma, ctx, emitir, parar)
        if legenda:
            try:
                return tm.de_legenda(legenda, saida_base, formatos, emitir), None
            except tm.TranscricaoErro:
                pass
            finally:
                comum.apagar(legenda)
    dur = (item.get("resumo") or {}).get("duracao")
    try:
        arquivos, _ = tm.transcrever(midia, saida_base, op.get("modelo") or ctx.config.get("modelo") or "small",
                                     None if idioma == "auto" else idioma, formatos, emitir, parar.evento, ctx.modelos, dur,
                                     ctx.bins.get("ffmpeg"))
    except tm.Cancelado:
        from videostudio.motor.download_motor import Cancelado
        raise Cancelado from None
    return arquivos, dur


def executar_item(acao, item, op, ctx, emitir, parar):
    nome = op.get("_nome") or item["resumo"].get("titulo") or "transcricao"
    base = str(Path(ctx.pasta) / nome)
    midia, temporario = None, False
    if _alvo(op):
        baixada = []

        def obter_midia():
            m, temp = comum.midia_local(item, ctx, emitir, parar, tipo="bruto_audio")
            if temp:
                baixada.append(m)
            return m
        try:
            arquivos = _traduzida(item, op, base, obter_midia, ctx, emitir, parar)
            return {"arquivos": arquivos, "principal": arquivos[0]}
        finally:
            for m in baixada:
                comum.apagar(m)
    try:
        if item["origem"] == "link":  # legendas do site: instantâneo, sem baixar o áudio
            legenda = _legenda_do_site(item, op.get("idioma_fala") or "auto", ctx, emitir, parar)
            if legenda:
                try:
                    arquivos = tm.de_legenda(legenda, base, op.get("formato_texto") or ["txt", "srt"], emitir)
                    return {"arquivos": arquivos, "principal": arquivos[0]}
                except tm.TranscricaoErro:
                    pass
                finally:
                    comum.apagar(legenda)
        if not garantir_whisper_silencioso():
            raise tm.TranscricaoErro("err_whisper")
        midia, temporario = comum.midia_local(item, ctx, emitir, parar, tipo="bruto_audio")
        import time
        inicio = time.time()
        arquivos, medida = texto_da_midia({**item, "origem": "arquivo"}, midia, base, op, ctx, emitir, parar)
        r = {"arquivos": arquivos, "principal": arquivos[0]}
        if medida:
            r["medidas"] = {"transcricao_x": (time.time() - inicio) / medida}
        return r
    finally:
        if temporario and midia:
            comum.apagar(midia)


def limpar(acao, item, op, ctx):
    pass
