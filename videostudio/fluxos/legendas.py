"""Gerar legendas (IA) e traduzir legendas.

Gerar: o faster-whisper ouve o vídeo ou o áudio marcando o tempo de cada palavra; as frases são cortadas para
caber na tela (ou palavra a palavra, como nos Reels) e, se pedido, traduzidas para outro idioma. Como os textos
sincronizados do BookStudio, a legenda pode ir para dentro do arquivo e/ou para arquivos separados:
  vídeo  faixa de legenda que o player liga e desliga, gravada na imagem e/ou SRT, VTT, LRC, TXT
  áudio  letra sincronizada dentro do arquivo (players de música) e/ou LRC, SRT, TXT
Traduzir: arquivos de legenda (SRT, VTT, LRC), as legendas de um link (ou a fala, quando o site não tem) e vídeos
do computador; pelo Google Tradutor (grátis) ou por IA com a chave do usuário.
"""
import os
import shutil
import tempfile
import time
from pathlib import Path

from videostudio import i18n, ui
from videostudio.fluxos import arquivo, comum, ia as ia_fluxo
from videostudio.fluxos.transcrever import garantir_whisper
from videostudio.i18n import t
from videostudio.motor import formatos as fm
from videostudio.motor import midia_motor as mm
from videostudio.motor import sincronia
from videostudio.motor import traducao
from videostudio.motor import transcricao_motor as tm

FORMATOS = [("srt", "SRT"), ("vtt", "VTT"), ("lrc", "@sub_fmt_lrc"), ("txt", "@sub_fmt_txt")]


def tem_video(item):
    if item["origem"] == "arquivo":
        return bool((item.get("sonda") or {}).get("vcodec"))
    return not (item.get("resumo") or {}).get("so_audio")


def e_legenda(item):
    return bool((item.get("sonda") or {}).get("legenda"))


def _idiomas(primeiro=None):
    lista = [(nome, cod) for cod, nome in traducao.IDIOMAS]
    return ([primeiro] if primeiro else []) + lista


# ---------------------------------------------------------------------------------------------
# Perguntas
# ---------------------------------------------------------------------------------------------
def pergunta_dinamica(tag, itens, config, opcoes, sem_perguntas):
    if tag == "idioma_legenda_destino":
        valor = opcoes.get(tag) or "original"
        if not sem_perguntas:
            valor = ui.menu(t("tag_idioma_legenda_destino"), _idiomas((t("sub_lang_original"), "original")), padrao=valor)
        r = {tag: valor}
        if valor != "original":
            r.update(ia_fluxo.perguntar_motor(config, opcoes, sem_perguntas))
        return r
    if tag == "idioma_traducao":
        valor = opcoes.get(tag) or i18n.atual
        if not sem_perguntas:
            valor = ui.menu(t("tag_idioma_traducao"), _idiomas(), padrao=valor)
        return {tag: valor, **ia_fluxo.perguntar_motor(config, opcoes, sem_perguntas)}
    if tag == "destino_legenda":
        com_video = any(tem_video(i) for i in itens)
        so_audio = any(not tem_video(i) for i in itens)
        escolhas = []
        if com_video:
            escolhas += [(t("sub_dest_video"), "video"), (t("sub_dest_burned"), "gravada")]
        if so_audio:
            escolhas.append((t("sub_dest_audio"), "audio"))
        escolhas.append((t("sub_dest_file"), "separado"))
        validos = {v for _, v in escolhas}
        padrao = [d for d in (opcoes.get(tag) or []) if d in validos] or (["video", "separado"] if com_video else ["audio", "separado"])
        fmts = opcoes.get("formatos_legenda") or (["srt"] if com_video else ["lrc", "srt"])
        if sem_perguntas:
            return {tag: padrao, "formatos_legenda": fmts}
        destinos = ui.marcar(t("tag_destino_legenda"), escolhas, marcados=padrao, legendas="destino_legenda") or ["separado"]
        if "separado" in destinos:
            fmts = ui.marcar(t("tag_formatos_legenda"), [(comum.rotulo(r), v) for v, r in FORMATOS], marcados=fmts, legendas="formato_legenda") or ["srt"]
        return {tag: destinos, "formatos_legenda": fmts}
    return {}


def depois_da_tag(tag, itens, config, opcoes):
    if tag == "idioma_fala" and not garantir_whisper():  # gerar legendas: sempre pela IA
        raise ui.Cancelado
    if tag == "idioma_traducao":
        # só precisa ouvir a fala o que não for arquivo de legenda nem link com legendas no site
        ouvir = [i for i in itens if not e_legenda(i) and not (i["origem"] == "link" and fm.legendas_disponiveis(i.get("info") or {}))]
        if ouvir:
            ui.info(t("tl_will_transcribe", n=len(ouvir)))
            if not garantir_whisper():
                raise ui.Cancelado


def preparar(acao, itens, config):
    if acao == "gerar_legendas":
        itens = [i for i in itens if not e_legenda(i)]
    return acao, itens


# ---------------------------------------------------------------------------------------------
# Nomes de saída
# ---------------------------------------------------------------------------------------------
def _idioma_final(op, detectado=None):
    alvo = op.get("idioma_traducao") or op.get("idioma_legenda_destino")
    if alvo and alvo != "original":
        return alvo
    fala = op.get("idioma_fala")
    return detectado or (fala if fala and fala != "auto" else None)


def _destinos(item, op):
    destinos = set(op.get("destino_legenda") or ["separado"])
    if tem_video(item):
        destinos.discard("audio")
    else:
        destinos -= {"video", "gravada"}
    return destinos or {"separado"}


def saida(acao, item, op):
    nome = arquivo.nome_base(item, op)
    lang = _idioma_final(op)
    if acao == "traduzir_legendas":
        ext = Path(item["caminho"]).suffix.lstrip(".").lower() if e_legenda(item) else "srt"
        return nome, f"{lang}.{ext}"
    destinos = _destinos(item, op)
    if destinos & {"video", "gravada"}:
        return _nome_video(item, nome), _ext_video(item, destinos)
    if "audio" in destinos:
        return nome, _ext_audio(item)
    return nome, f"{lang}.{(op.get('formatos_legenda') or ['srt'])[0]}" if lang else (op.get("formatos_legenda") or ["srt"])[0]


def _nome_video(item, nome):
    return f"{_sem_sufixo(nome)} ({t('sub_suffix')})" if item["origem"] == "arquivo" else nome


def _sem_sufixo(nome):
    """O nome confirmado pode já vir com " (legendado)" (o do vídeo): os arquivos separados ficam sem ele."""
    fim = f" ({t('sub_suffix')})"
    return nome[:-len(fim)] if nome.endswith(fim) else nome


def _ext_video(item, destinos):
    if "gravada" in destinos:
        return "mp4"
    ext = Path(item["caminho"]).suffix.lstrip(".").lower() if item["origem"] == "arquivo" else "mp4"
    return ext if ext in mm.CODEC_LEGENDA else "mkv"


def _ext_audio(item):
    if item["origem"] == "arquivo":
        return Path(item["caminho"]).suffix.lstrip(".").lower()
    return "m4a"


# ---------------------------------------------------------------------------------------------
# Trabalho
# ---------------------------------------------------------------------------------------------
def _traduzir(trechos, palavras, op, origem, emitir, parar):
    """Frases curtas traduzidas; as palavras ganham tempos estimados (para o palavra a palavra e o LRC)."""
    alvo = _idioma_final(op)
    unidades = sincronia.unidades(trechos, palavras)
    motor = ia_fluxo.para_o_motor(op.get("ia")) if op.get("motor_traducao") == "ia" else None
    try:
        traduzidos = traducao.traduzir_trechos(unidades, alvo, origem or "auto", emitir, parar.evento, ia=motor)
    except traducao.Cancelado:
        raise _cancelado() from None
    return traduzidos, sincronia.palavras_estimadas(traduzidos)


def _cancelado():
    from videostudio.motor.download_motor import Cancelado
    return Cancelado()


def _ouvir(item, midia, op, ctx, emitir, parar):
    dur = (item.get("sonda") or {}).get("duracao") or (item.get("resumo") or {}).get("duracao")
    idioma = op.get("idioma_fala") or "auto"
    try:
        return tm.reconhecer(midia, op.get("modelo") or ctx.config.get("modelo") or "small", None if idioma == "auto" else idioma,
                             emitir, parar.evento, ctx.modelos, dur, ctx.bins.get("ffmpeg"), palavras=True)
    except tm.Cancelado:
        raise _cancelado() from None


def executar_item(acao, item, op, ctx, emitir, parar):
    if acao == "traduzir_legendas":
        return _traduzir_item(item, op, ctx, emitir, parar)
    nome = _sem_sufixo(arquivo.nome_base(item, op))
    destinos = _destinos(item, op)
    pasta = Path(ctx.pasta)
    estilo = op.get("estilo_legenda") or "frases"
    titulo = (item.get("resumo") or {}).get("titulo") or nome
    artista = (item.get("resumo") or {}).get("canal") or ""
    temporarios, arquivos = [], []
    inicio = time.time()
    try:
        # 1) A mídia: o próprio arquivo, ou o download (o áudio com letra já vai direto para a pasta)
        midia_final = None
        if item["origem"] == "arquivo":
            midia = item["caminho"]
        elif "audio" in destinos:
            from videostudio.motor import download_motor as dm
            r = dm.baixar(item["info"], {"tipo": "audio", "pasta": str(pasta), "nome": nome, "formato_audio": "m4a",
                                         "substituir": bool(op.get("_substituir")), "fragmentos": ctx.fragmentos,
                                         "metadados": op.get("metadados") or {}}, ctx.ajustes, emitir, parar.evento)
            midia = midia_final = r["principal"]
            arquivos.append(midia_final)
        else:
            midia, _ = comum.midia_local(item, ctx, emitir, parar, tipo="bruto_video" if destinos & {"video", "gravada"} else "bruto_audio")
            temporarios.append(midia)
        # 2) A fala, com o tempo de cada palavra
        dados = _ouvir(item, midia, op, ctx, emitir, parar)
        trechos, palavras = dados["trechos"], dados["palavras"]
        lang = _idioma_final(op, dados.get("idioma"))
        if (op.get("idioma_legenda_destino") or "original") != "original" and op["idioma_legenda_destino"] != dados.get("idioma"):
            trechos, palavras = _traduzir(trechos, palavras, op, dados.get("idioma"), emitir, parar)
        # 3) Arquivos separados
        if "separado" in destinos:
            base = pasta / (f"{nome}.{lang}" if lang else nome)
            arquivos += tm.gravar(trechos, str(base), op.get("formatos_legenda") or ["srt"], palavras, estilo, titulo, artista)
        # 4) Dentro do vídeo (faixa e/ou na imagem)
        if destinos & {"video", "gravada"}:
            trab = tempfile.mkdtemp(prefix="videostudio_leg_")
            temporarios.append(trab)
            srt = tm.gravar(trechos, os.path.join(trab, "legenda"), ["srt"], palavras, estilo)[0]
            emitir({"type": "stage", "code": "sb_embedding", "reset": True})
            destino = pasta / f"{_nome_video(item, nome)}.{_ext_video(item, destinos)}"
            if Path(midia).resolve() == destino.resolve():
                destino = destino.with_name(f"{destino.stem} (2){destino.suffix}")
            final = mm.legendas_no_video(midia, str(destino), [(srt, lang)], ctx.bins, embutir="video" in destinos,
                                         gravar=srt if "gravada" in destinos else None, estilo=estilo,
                                         acelerador=ctx.config.get("acelerador"), emitir=emitir, cancelado=parar.evento)
            arquivos.insert(0, final)
        # 5) Letra sincronizada dentro do áudio
        r = {}
        if "audio" in destinos:
            if midia_final is None:  # arquivo do computador: uma cópia na pasta escolhida (ou o próprio, se já está nela)
                midia_final = str(pasta / f"{nome}{Path(midia).suffix}")
                if Path(midia).resolve() != Path(midia_final).resolve():
                    shutil.copyfile(midia, midia_final)
                arquivos.insert(0, midia_final)
            segs = [{"start": a, "end": b, "text": x} for a, b, x in trechos]
            if not sincronia.embutir_letra(midia_final, segs, palavras or [], sincronia.lrc(segs, palavras or [], titulo, artista)):
                r["avisos"] = ["warn_lyrics_format"]
                if "separado" not in destinos:
                    arquivos += tm.gravar(trechos, str(pasta / nome), ["lrc"], palavras, estilo, titulo, artista)
        dur = (item.get("sonda") or {}).get("duracao") or (item.get("resumo") or {}).get("duracao")
        r.update({"arquivos": arquivos, "principal": arquivos[0] if arquivos else None})
        if dur:
            r["medidas"] = {"transcricao_x": (time.time() - inicio) / dur}
        return r
    finally:
        for tmp in temporarios:
            shutil.rmtree(tmp, ignore_errors=True) if os.path.isdir(tmp) else comum.apagar(tmp)


def _traduzir_item(item, op, ctx, emitir, parar):
    """Legenda pronta (arquivo ou do site) -> traduzida; sem legenda, a fala é ouvida pela IA antes."""
    nome = arquivo.nome_base(item, op)
    alvo = _idioma_final(op)
    temporarios = []
    try:
        palavras, origem = None, None
        if e_legenda(item):
            trechos = tm.ler_legenda(item["caminho"])
            ext = Path(item["caminho"]).suffix.lstrip(".").lower()
        else:
            ext = "srt"
            legenda = None
            if item["origem"] == "link":
                from videostudio.fluxos.transcrever import _legenda_do_site
                legenda = _legenda_do_site(item, "auto", ctx, emitir, parar)
            if legenda:
                temporarios.append(legenda)
                trechos = tm.ler_legenda(legenda)
            else:
                midia, temp = comum.midia_local(item, ctx, emitir, parar, tipo="bruto_audio")
                if temp:
                    temporarios.append(midia)
                dados = _ouvir(item, midia, {"idioma_fala": "auto", **op}, ctx, emitir, parar)
                trechos, palavras, origem = dados["trechos"], dados["palavras"], dados.get("idioma")
        if not trechos:
            raise tm.TranscricaoErro("err_empty_subtitles")
        traduzidos, estimadas = _traduzir(trechos, palavras, op, origem, emitir, parar)
        titulo = (item.get("resumo") or {}).get("titulo") or nome
        arquivos = tm.gravar(traduzidos, str(Path(ctx.pasta) / f"{nome}.{alvo}"), [ext], estimadas, "frases", titulo)
        return {"arquivos": arquivos, "principal": arquivos[0]}
    finally:
        for tmp in temporarios:
            comum.apagar(tmp)


def limpar(acao, item, op, ctx):
    arquivo.limpar(acao, item, op, ctx)
    nome = arquivo.nome_base(item, op)
    for p in Path(ctx.pasta).glob(f".{nome}*.parte.*"):
        comum.apagar(p)


# Usados também pelo baixar (legendas geradas quando o site não tem, letra sincronizada do áudio)
ouvir = _ouvir
traduzir = _traduzir
