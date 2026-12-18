"""Baixar vídeo, áudio, imagens e legendas (yt-dlp; fotos de posts com o gallery-dl).

Vídeo: qualidade (só as que o site oferece, com tamanho estimado), formato (MP4, MKV, WEBM), legendas, trecho,
"Também transcrever?" e extras (dividir por capítulos, pular patrocínios). Áudio: formato, qualidade, trecho,
transcrever e extras. O MP4 prioriza H.264 + AAC para só juntar os fluxos, sem reconverter.
"""
import os
import time
from pathlib import Path

from videostudio import dependencias, entradas, ferramentas, i18n, ui
from videostudio.i18n import t
from videostudio.motor import download_motor as dm
from videostudio.motor import formatos as fm


# ---------------------------------------------------------------------------------------------
# Antes das opções
# ---------------------------------------------------------------------------------------------
def preparar(acao, itens, config):
    # YouTube sem Deno: o yt-dlp só vê poucos formatos. Oferece instalar e analisa de novo.
    youtube = [i for i in itens if i["origem"] == "link" and dm.e_youtube(i.get("info") or i.get("url") or "")]
    if youtube and not ferramentas.CAMINHOS.get("deno"):
        ui.alerta(t("warn_deno_youtube"))
        if ferramentas.exigir("deno", config):
            entradas.esquecer_analisador()
            for i in youtube:
                if not i.get("raso"):
                    try:
                        i["info"] = ui.aguarde(t("analyzing", site="youtube.com"), entradas.analisador(config).analisar, i["url"])
                    except dm.DownloadErro:
                        pass
    if acao == "baixar_video":
        analisados = [i for i in itens if not i.get("raso")]
        if analisados and all(i["resumo"].get("so_audio") for i in analisados) and len(analisados) == len(itens):
            ui.info(t("only_audio_switch"))
            acao = "baixar_audio"
    return acao, itens


# ---------------------------------------------------------------------------------------------
# Perguntas que dependem da análise
# ---------------------------------------------------------------------------------------------
def _opcoes_video(itens):
    if len(itens) == 1 and not itens[0].get("raso") and itens[0].get("info"):
        return fm.opcoes_video(itens[0]["info"]), True
    return fm.opcoes_genericas(), False


def resolver_opcao(item, op):
    """A opção de qualidade do item, a partir da altura escolhida (vale para itens com qualidades diferentes)."""
    if item.get("info") and not item.get("raso"):
        lista = fm.opcoes_video(item["info"])
        if op.get("hdr"):
            hdr = [o for o in lista if o["hdr"] and o["altura"] <= int(op.get("altura") or 99999)]
            if hdr:
                return hdr[0]
        escolhida = fm.opcao_padrao(lista, op.get("altura"))
        if escolhida:
            return escolhida
    return {"altura": int(op.get("altura") or 4320), "hdr": bool(op.get("hdr")), "unico": None, "fps": None,
            "vcodec": None, "tamanho": None, "tamanho_mp4": None, "reconverte_mp4": False}


def pergunta_dinamica(tag, itens, config, opcoes, sem_perguntas):
    if tag == "qualidade":
        lista, reais = _opcoes_video(itens)
        if not lista:
            return {}
        formato = opcoes.get("formato_video", "mp4")
        # Enter: a melhor qualidade (ou a de --qualidade)
        padrao = fm.opcao_padrao(lista, opcoes.get("altura_cli") or (None if reais else opcoes.get("altura")))
        if sem_perguntas:
            return {"altura": opcoes.get("altura_cli") or padrao["altura"], "hdr": False}
        escolhas = []
        if not reais:
            escolhas.append((t("quality_best"), (99999, False)))
        for o in lista:
            rot = fm.descrever_video(o)
            if reais:
                tam = o["tamanho_mp4"] if formato == "mp4" else o["tamanho"]
                rot += f"  ~{ui.tamanho(tam)}" if tam else "  ?"
            escolhas.append((rot, (o["altura"], o["hdr"])))
        valor = ui.menu(t("tag_qualidade"), escolhas,
                        padrao=(padrao["altura"], padrao["hdr"]) if reais or opcoes.get("altura_cli") else (99999, False))
        return {"altura": valor[0], "hdr": valor[1]}
    if tag == "idioma_legenda":
        from videostudio.fluxos import ia as ia_fluxo
        from videostudio.motor import traducao
        langs = {}
        for i in itens:
            for lang, tipo in fm.legendas_disponiveis(i.get("info") or {}).items():
                if langs.get(lang) != "manual":
                    langs[lang] = tipo
        if not langs and all(not i.get("raso") for i in itens):
            # O site não tem legendas: a IA ouve a fala e gera (no idioma da fala ou traduzida)
            ui.info(t("subs_none_site_ai"))
            from videostudio.fluxos.transcrever import garantir_whisper
            if not garantir_whisper():
                raise ui.Cancelado
            alvo = "original" if sem_perguntas else ui.menu(
                t("tag_idioma_legenda_destino"), [(t("sub_lang_original"), "original")] + [(n, c) for c, n in traducao.IDIOMAS], padrao="original")
            r = {"gerar_ia": True, "traduzir_para": None if alvo == "original" else alvo}
            if alvo != "original":
                r.update(ia_fluxo.perguntar_motor(config, opcoes, sem_perguntas))
            return r
        preferido = next((l for l in (i18n.atual, "en") if l in langs), next(iter(langs), i18n.atual))
        if sem_perguntas:
            return {"idioma_legenda": preferido, "gerar_ia": False, "traduzir_para": None}
        ordem = sorted(langs, key=lambda l: (langs[l] != "manual", l != i18n.atual, l))
        escolhas = [(f"{l}" + (f"  {t('subs_auto')}" if langs[l] == "auto" else ""), l) for l in ordem[:60]]
        if not escolhas:
            escolhas = [(l, l) for l in (i18n.atual, "en")]
        escolhas += [(t("subs_translate_other"), "__traduzir__"), (t("subs_generate_ai"), "__ia__")]
        valor = ui.menu(t("tag_idioma_legenda"), escolhas, padrao=preferido, legendas="legenda_site")
        if valor == "__ia__":
            from videostudio.fluxos.transcrever import garantir_whisper
            if not garantir_whisper():
                raise ui.Cancelado
            return {"gerar_ia": True, "traduzir_para": None}
        if valor == "__traduzir__":
            alvo = ui.menu(t("tag_idioma_traducao"), [(n, c) for c, n in traducao.IDIOMAS], padrao=i18n.atual)
            # traduz da melhor legenda do site (a manual de preferência)
            return {"idioma_legenda": ordem[0], "gerar_ia": False, "traduzir_para": alvo,
                    **ia_fluxo.perguntar_motor(config, opcoes, sem_perguntas)}
        return {"idioma_legenda": valor, "gerar_ia": False, "traduzir_para": None}
    return {}


def depois_da_tag(tag, itens, config, opcoes):
    if tag == "legendas" and opcoes.get("legendas") not in (None, "nenhuma"):
        sem = [i for i in itens if not i.get("raso") and not fm.legendas_disponiveis(i.get("info") or {})]
        if sem:
            from videostudio.fluxos.transcrever import garantir_whisper
            ui.info(t("subs_none_site_ai"))
            garantir_whisper()  # sem a IA, esses vídeos só saem sem legenda
    if tag == "extras_audio" and "letra" in (opcoes.get("extras_audio") or []):
        from videostudio.fluxos.transcrever import garantir_whisper
        if not garantir_whisper():
            opcoes["extras_audio"] = [e for e in opcoes["extras_audio"] if e != "letra"]
    if tag == "formato_video" and opcoes.get("formato_video") == "mp4":
        lista, reais = _opcoes_video(itens)
        if reais:
            escolhida = resolver_opcao(itens[0], opcoes)
            if escolhida.get("reconverte_mp4"):
                ui.alerta(t("warn_mp4_convert", quality=fm.descrever_video(escolhida)))
    if tag == "transcrever" and opcoes.get("transcrever"):
        from videostudio.fluxos.transcrever import garantir_whisper
        sem_legenda = any(not fm.legendas_disponiveis(i.get("info") or {}) for i in itens)
        if sem_legenda and not garantir_whisper():
            opcoes["transcrever"] = False
    if tag == "tipo_imagem" and opcoes.get("tipo_imagem") == "fotos":
        ok = dependencias.opcional("gallery_dl", lambda: ui.sim_nao(t("install_gallerydl_q"), padrao=True))
        if not ok:
            ui.falha(t("err_gallerydl"))
            opcoes["tipo_imagem"] = "miniatura"


def opcoes_para_previsao(acao, item, op):
    op = dict(op)
    if acao == "baixar_video":
        op["opcao_video"] = resolver_opcao(item, op)
    return op


# ---------------------------------------------------------------------------------------------
# Saída e trabalho de cada item
# ---------------------------------------------------------------------------------------------
def saida(acao, item, op):
    nome = op.get("_nome") or item["resumo"].get("titulo") or "media"
    if acao == "baixar_video":
        return nome, op.get("formato_video", "mp4")
    if acao == "baixar_audio":
        return nome, op.get("formato_audio", "mp3")
    if acao == "baixar_imagens":
        if op.get("tipo_imagem") == "fotos":
            return nome, None
        return nome, {"jpg": "jpg", "png": "png"}.get(op.get("formato_imagem"), "webp")
    if acao == "baixar_legendas":
        lang = op.get("traduzir_para") or (None if op.get("gerar_ia") else op.get("idioma_legenda", "en"))
        return nome, f"{lang}.{op.get('formato_legenda', 'srt')}" if lang else op.get("formato_legenda", "srt")
    return nome, None


def _idiomas_legenda():
    return [f"{i18n.atual}.*", "en.*"] if i18n.atual != "en" else ["en.*"]


def executar_item(acao, item, op, ctx, emitir, parar):
    nome = op.get("_nome") or item["resumo"].get("titulo") or "media"
    extras = (op.get("extras") or []) + (op.get("extras_audio") or [])
    if acao == "baixar_imagens" and op.get("tipo_imagem") == "fotos":
        pasta = Path(ctx.pasta) / nome
        pasta.mkdir(parents=True, exist_ok=True)
        r = dm.baixar_fotos(item.get("url") or item["resumo"].get("url"), pasta, ctx.ajustes, emitir, parar.evento)
        return {"arquivos": r["arquivos"], "principal": r["principal"]}
    tipo = {"baixar_video": "video", "baixar_audio": "audio", "baixar_imagens": "imagens", "baixar_legendas": "legendas"}[acao]
    pedido = {"tipo": tipo, "pasta": ctx.pasta, "nome": nome, "substituir": bool(op.get("_substituir")),
              "fragmentos": ctx.fragmentos, "formato_video": op.get("formato_video"),
              "formato_audio": op.get("formato_audio"), "kbps": int(op.get("qualidade_audio") or 0) or None,
              "legendas": op.get("legendas"), "idiomas_legenda": _idiomas_legenda(),
              "inicio": op.get("inicio"), "fim": op.get("fim"), "capitulos": "capitulos" in extras,
              "patrocinios": "patrocinios" in extras, "metadados": op.get("metadados") or {},
              "capa": op.get("capa", "site"), "capitulos_editados": op.get("capitulos_editados"),
              "formato_imagem": op.get("formato_imagem"), "formato_legenda": op.get("formato_legenda")}
    if tipo == "video":
        pedido["opcao_video"] = resolver_opcao(item, op)
    if tipo == "legendas":
        if op.get("gerar_ia") or not fm.legendas_disponiveis(item.get("info") or {}):
            return _legenda_pela_ia(item, op, ctx, emitir, parar, nome)
        pedido["idiomas_legenda"] = [op.get("idioma_legenda") or i18n.atual]
    if tipo in ("video", "audio"):
        # O registro do que já foi baixado serve para pular repetidos em playlists (o mesmo vídeo colado de novo,
        # em outra qualidade ou só um trecho, baixa normalmente)
        if ctx.registro and item.get("playlist") and not op.get("_substituir"):
            pedido["arquivo_registro"] = ctx.registro
        if ctx.aria2c and not any(f.get("protocol", "").startswith(("m3u8", "http_dash")) for f in fm.limpar((item.get("info") or {}).get("formats"))):
            pedido["aria2c"] = ctx.aria2c
    try:
        r = dm.baixar(item["info"], pedido, ctx.ajustes, emitir, parar.evento)
    except dm.DownloadErro:
        # O site recusou as legendas (o YouTube limita com 429): a IA gera a partir da fala
        if tipo == "legendas" and _tem_whisper():
            return _legenda_pela_ia(item, op, ctx, emitir, parar, nome)
        raise
    if r.get("pulado"):
        return {"arquivos": [], "pulado": True, "motivo": "dl_already"}
    arquivos = list(r["arquivos"])
    principal = r["principal"]
    resultado = {"arquivos": arquivos, "principal": principal, "segundos_download": r.get("segundos_download"),
                 "bytes_baixados": r.get("bytes_baixados"), "avisos": r.get("avisos") or []}
    if tipo == "legendas" and op.get("traduzir_para"):
        resultado.update(_traduzir_baixada(resultado, item, op, ctx, emitir, parar, nome))
        arquivos = resultado["arquivos"]
    if tipo == "legendas" and op.get("formato_legenda") == "txt":
        from videostudio.motor import transcricao_motor as tm
        principal = resultado["principal"]
        base = Path(principal).with_suffix("")
        textos = tm.de_legenda(principal, str(base.with_suffix("")), ["txt"], emitir)
        for a in arquivos:
            try:
                os.remove(a)
            except OSError:
                pass
        resultado.update(arquivos=textos, principal=textos[0])
    if tipo in ("video", "audio") and r.get("legendas") and op.get("legendas") == "separadas":
        arquivos += [l for l in r["legendas"] if l not in arquivos]
    if tipo == "video" and principal and op.get("legendas") in ("separadas", "embutidas") and _tem_whisper() \
            and (not (r.get("info") or {}).get("requested_subtitles") or "warn_subs_failed" in resultado["avisos"]):
        arquivos += _legenda_no_video_pela_ia(item, principal, op, ctx, emitir, parar, nome)
        resultado["avisos"] = [a for a in resultado["avisos"] if a != "warn_subs_failed"] + ["info_subs_generated"]
    if tipo == "audio" and principal and "letra" in extras:
        if _tem_whisper():
            resultado["avisos"] += _letra_no_audio(item, principal, op, ctx, emitir, parar)
        else:
            resultado["avisos"].append("err_whisper")
    if op.get("transcrever") and tipo in ("video", "audio") and principal:
        from videostudio.fluxos.transcrever import texto_da_midia
        inicio = time.time()
        textos, medida = texto_da_midia(item, principal, str(Path(ctx.pasta) / nome), op, ctx, emitir, parar)
        arquivos += textos
        if medida:
            resultado["medidas"] = {"transcricao_x": (time.time() - inicio) / medida}
    return resultado


# ---------------------------------------------------------------------------------------------
# Legendas e letra pela IA (o mesmo motor do "Gerar legendas")
# ---------------------------------------------------------------------------------------------
def _tem_whisper():
    from videostudio.motor import transcricao_motor as tm
    return tm.tem_whisper()


def _legenda_pela_ia(item, op, ctx, emitir, parar, nome):
    """Baixar legendas de um vídeo que não tem (ou cujo site recusou): a IA ouve e, se pedido, traduz."""
    from videostudio.fluxos import comum, legendas as lg
    from videostudio.motor import transcricao_motor as tm
    if not tm.tem_whisper():
        raise dm.DownloadErro("err_no_subtitles")
    midia, temp = comum.midia_local(item, ctx, emitir, parar, tipo="bruto_audio")
    try:
        dados = lg.ouvir(item, midia, {"idioma_fala": "auto", **op}, ctx, emitir, parar)
    finally:
        if temp:
            comum.apagar(midia)
    trechos, palavras, lang = dados["trechos"], dados["palavras"], dados.get("idioma")
    alvo = op.get("traduzir_para")
    if alvo and alvo != lang:
        trechos, palavras = lg.traduzir(trechos, palavras, {**op, "idioma_traducao": alvo}, lang, emitir, parar)
        lang = alvo
    base = Path(ctx.pasta) / (f"{nome}.{lang}" if lang else nome)
    arquivos = tm.gravar(trechos, str(base), [op.get("formato_legenda") or "srt"], palavras)
    return {"arquivos": arquivos, "principal": arquivos[0], "avisos": ["info_subs_generated"]}


def _traduzir_baixada(resultado, item, op, ctx, emitir, parar, nome):
    """Legenda do site num idioma -> o idioma pedido (o arquivo original sai da pasta)."""
    from videostudio.fluxos import legendas as lg
    from videostudio.motor import transcricao_motor as tm
    original = resultado["principal"]
    trechos = tm.ler_legenda(original)
    alvo = op["traduzir_para"]
    traduzidos, estimadas = lg.traduzir(trechos, None, {**op, "idioma_traducao": alvo}, op.get("idioma_legenda"), emitir, parar)
    fmt = Path(original).suffix.lstrip(".").lower()
    novos = tm.gravar(traduzidos, str(Path(ctx.pasta) / f"{nome}.{alvo}"), [fmt], estimadas)
    for a in resultado["arquivos"]:
        if a not in novos:
            try:
                os.remove(a)
            except OSError:
                pass
    return {"arquivos": novos, "principal": novos[0]}


def _legenda_no_video_pela_ia(item, video, op, ctx, emitir, parar, nome):
    """Vídeo baixado sem legendas no site: a IA gera; separada (SRT ao lado) ou dentro do vídeo."""
    import shutil
    import tempfile
    from videostudio.fluxos import legendas as lg
    from videostudio.motor import midia_motor as mm
    from videostudio.motor import transcricao_motor as tm
    dados = lg.ouvir(item, video, {"idioma_fala": "auto", **op}, ctx, emitir, parar)
    lang = dados.get("idioma")
    if op.get("legendas") == "separadas":
        return tm.gravar(dados["trechos"], str(Path(ctx.pasta) / (f"{nome}.{lang}" if lang else nome)), ["srt"], dados["palavras"])
    trab = tempfile.mkdtemp(prefix="videostudio_leg_")
    try:
        srt = tm.gravar(dados["trechos"], os.path.join(trab, "legenda"), ["srt"], dados["palavras"])[0]
        mm.legendas_no_video(video, video, [(srt, lang)], ctx.bins, embutir=True, emitir=emitir, cancelado=parar.evento)
    finally:
        shutil.rmtree(trab, ignore_errors=True)
    return []


def _letra_no_audio(item, audio, op, ctx, emitir, parar):
    """Letra sincronizada (LRC com o tempo de cada palavra) dentro do áudio baixado; WAV ganha um .lrc ao lado."""
    from videostudio.fluxos import legendas as lg
    from videostudio.motor import sincronia
    from videostudio.motor import transcricao_motor as tm
    dados = lg.ouvir(item, audio, {"idioma_fala": "auto", **op}, ctx, emitir, parar)
    segs = [{"start": a, "end": b, "text": x} for a, b, x in dados["trechos"]]
    r = item.get("resumo") or {}
    texto = sincronia.lrc(segs, dados["palavras"] or [], r.get("titulo") or "", r.get("canal") or "")
    if sincronia.embutir_letra(audio, segs, dados["palavras"] or [], texto):
        return []
    Path(audio).with_suffix(".lrc").write_text(texto, encoding="utf-8")
    return ["warn_lyrics_format"]


def limpar(acao, item, op, ctx):
    """Cancelado: apaga os .part e fragmentos deste item."""
    dm.limpar_parciais(ctx.pasta, op.get("_nome") or "")
