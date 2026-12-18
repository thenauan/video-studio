"""As etapas que toda ação tem, como no BookStudio de terminal:

    Etapa 1/4  🔗 Links e arquivos     colar ou arrastar; analisar cada um uma vez (playlists: escolher itens)
    Etapa 2/4  🎬 O que foi encontrado um cartão por item, com a miniatura; "► Assistir prévia"
    Etapa 3/4  ⚙️ Opções               uma pergunta por tag da ação (Enter = a melhor qualidade no formato preferido)
    Etapa 4/4  💾 Onde salvar          pasta padrão Downloads\\VideoStudio; arquivo repetido: substituir, pular, renomear
    Previsões                          cartão por item (tamanho, tempo, etapas...) e o total; começar, editar metadados
    Processando                        PainelProgresso; Ctrl+C pergunta se continua, pausa ou cancela
    Concluído                          painel verde com cada arquivo; abrir, abrir a pasta, fazer outra coisa, sair

Cada ação (fluxos/<ação>.py) só diz o que é dela: perguntas dinâmicas, nome do arquivo de saída e o trabalho de
cada item (chamando os motores). As últimas escolhas viram o padrão da próxima vez.
"""
import os
import re
import sys
import time
from pathlib import Path

from videostudio import biblioteca, entradas, ferramentas, fila, sistema, trabalhos, ui
from videostudio.config import pasta_cache, pasta_dados, pasta_padrao, salvar_config
from videostudio.i18n import t
from videostudio.motor import acoes as cat
from videostudio.motor import previsoes as pv

TOTAL = 4


class Contexto:
    """O que as tarefas recebem: configuração, pasta, ajustes dos motores e opções de velocidade."""

    def __init__(self, config, pasta, sem_perguntas=False):
        self.config = config
        self.pasta = pasta
        self.sem_perguntas = sem_perguntas
        self.ajustes = ferramentas.ajustes(config)
        self.bins = ferramentas.bins()
        self.fragmentos = int(config.get("fragmentos") or 8)
        self.simultaneos = int(config.get("simultaneos") or 3)
        self.aria2c = ferramentas.CAMINHOS.get("aria2c") if config.get("aria2c") else None
        self.registro = str(Path(pasta_dados()) / "baixados.txt") if config.get("registro", True) else None
        self.modelos = str(Path(pasta_cache()) / "modelos")
        self.por_item = {}


# ---------------------------------------------------------------------------------------------
# Tempo digitado ("1:20", "80", "1:02:03")
# ---------------------------------------------------------------------------------------------
def ler_tempo(texto):
    texto = str(texto or "").strip().replace(",", ".")
    if not texto:
        return None
    if not re.fullmatch(r"\d+(\.\d+)?|(\d+:){1,2}\d{1,2}(\.\d+)?", texto):
        raise ValueError(texto)
    seg = 0.0
    for parte in texto.split(":"):
        seg = seg * 60 + float(parte)
    return seg


def perguntar_intervalo(duracao, padrao=None):
    """Início e fim do trecho (o fim vazio vai até o final)."""
    ini_padrao = ui.duracao((padrao or {}).get("inicio") or 0) or "0:00"
    while True:
        try:
            inicio = ler_tempo(ui.perguntar(t("range_start"), ini_padrao)) or 0.0
            fim_txt = ui.perguntar(t("range_end"), ui.duracao(duracao) if duracao else "")
            fim = ler_tempo(fim_txt)
        except ValueError:
            ui.falha(t("err_time_format"))
            continue
        if fim is not None and fim <= inicio:
            ui.falha(t("err_range_order"))
            continue
        if duracao and inicio >= duracao:
            ui.falha(t("err_range_beyond", duration=ui.duracao(duracao)))
            continue
        if duracao and fim and fim >= duracao:
            fim = None
        return {"inicio": inicio or None, "fim": fim}


# ---------------------------------------------------------------------------------------------
# Etapa 2: o que foi encontrado
# ---------------------------------------------------------------------------------------------
def linhas_do_item(item):
    r = item.get("resumo") or {}
    if item["origem"] == "arquivo":
        s = item.get("sonda") or {}
        if s.get("legenda"):
            return [(t("card_file"), Path(item["caminho"]).name), (t("card_format"), Path(item["caminho"]).suffix.lstrip(".").upper()),
                    (t("card_lines"), str(s.get("falas"))), (t("card_duration"), ui.duracao(r.get("duracao")))]
        formato = " · ".join(x for x in [Path(item["caminho"]).suffix.lstrip(".").upper(),
                                          (s.get("vcodec") or "").upper(), (s.get("acodec") or "").upper(),
                                          f"{s['altura']}p" if s.get("altura") else ""] if x)
        return [(t("card_file"), Path(item["caminho"]).name), (t("card_format"), formato),
                (t("card_duration"), ui.duracao(r.get("duracao"))), (t("card_size"), ui.tamanho(s.get("tamanho")))]
    linhas = [(t("card_channel"), r.get("canal")), (t("card_site"), r.get("site")), (t("card_duration"), ui.duracao(r.get("duracao")))]
    if r.get("data"):
        linhas.append((t("card_date"), r["data"]))
    if item.get("playlist"):
        linhas.append((t("card_playlist"), item["playlist"]))
    return linhas


def mostrar_encontrados(itens, config, sem_perguntas=False):
    ui.etapa(2, TOTAL, t("step_found"), "encontrado")
    limite = 6 if len(itens) > 6 else len(itens)
    for item in itens[:limite]:
        imagem = entradas.miniatura(item) if len(itens) <= 3 else None
        ui.cartao((item.get("resumo") or {}).get("titulo") or "", linhas_do_item(item), imagem=imagem)
    if len(itens) > limite:
        ui.info(t("and_n_more", n=len(itens) - limite))
    if sem_perguntas or not ui.interativo() or not ferramentas.CAMINHOS.get("ffplay") and not ferramentas.CAMINHOS.get("ffmpeg"):
        return
    if all((i.get("sonda") or {}).get("legenda") for i in itens):
        return
    while True:
        escolha = ui.menu(t("found_q"), [(t("continue"), "seguir"), (f"{ui.ICONE['play']} {t('watch_preview')}", "previa")],
                          padrao="seguir", legendas="encontrado")
        if escolha == "seguir":
            return
        alvo = itens[0] if len(itens) == 1 else ui.menu(t("preview_which"), [(ui.cortar(i["resumo"].get("titulo", ""), 70), i)
                                                                             for i in itens[:30]])
        from videostudio import previa
        previa.assistir(alvo, config)


# ---------------------------------------------------------------------------------------------
# Etapa 3: opções (uma pergunta por tag)
# ---------------------------------------------------------------------------------------------
GRUPO_LEGENDA = {"extras_audio": "extras", "formato_texto": "formato_legenda"}  # tags com as mesmas legendas


def rotulo(texto):
    return t(texto[1:]) if texto.startswith("@") else texto


def ultimas(config, acao):
    return dict((config.get("ultimas") or {}).get(acao) or {})


def guardar_ultimas(config, acao, opcoes):
    guardaveis = {k: v for k, v in opcoes.items() if k in cat.TAGS or k in ("altura", "hdr", "idiomas")}
    config.setdefault("ultimas", {})[acao] = {**ultimas(config, acao), **guardaveis}
    salvar_config(config)


def perguntar_tags(acao, modulo, itens, config, padrao, item=None, sem_perguntas=False):
    """As perguntas das tags da ação. `item`: o item quando as opções são só dele (senão valem para todos)."""
    opcoes = dict(padrao)
    alvo = [item] if item else itens
    for tag in cat.ACOES[acao]["tags"]:
        spec = cat.TAGS[tag]
        if spec["tipo"] == "dinamica":
            opcoes.update(modulo.pergunta_dinamica(tag, alvo, config, opcoes, sem_perguntas) or {})
            continue
        if tag == "intervalo":
            if not sem_perguntas:
                dur = max(((i.get("resumo") or {}).get("duracao") or 0) for i in alvo) or None
                opcoes.update(perguntar_intervalo(dur, opcoes))
            continue
        if sem_perguntas:
            continue
        valor = opcoes.get(tag, spec.get("padrao"))
        if spec["tipo"] == "menu":
            escolhas = [(rotulo(r), v) for v, r in spec["opcoes"]]
            valor = ui.menu(t("tag_" + tag), escolhas, padrao=valor, legendas=GRUPO_LEGENDA.get(tag, tag))
        elif spec["tipo"] == "marcar":
            valor = ui.marcar(t("tag_" + tag), [(rotulo(r), v) for v, r in spec["opcoes"]], marcados=valor or [], legendas=GRUPO_LEGENDA.get(tag, tag))
        elif spec["tipo"] == "sim_nao":
            valor = ui.sim_nao(t("tag_" + tag), padrao=bool(valor))
        opcoes[tag] = valor
        if tag == "trecho":
            if valor == "escolher":
                dur = max(((i.get("resumo") or {}).get("duracao") or 0) for i in alvo) or None
                opcoes.update(perguntar_intervalo(dur, opcoes))
            else:
                opcoes.update({"inicio": None, "fim": None})
        if hasattr(modulo, "depois_da_tag"):
            modulo.depois_da_tag(tag, alvo, config, opcoes)
    if opcoes.get("tamanho_alvo") == "outro" and not sem_perguntas:
        while True:
            try:
                opcoes["tamanho_alvo_mb"] = float(ui.perguntar(t("size_other_q"), str(opcoes.get("tamanho_alvo_mb") or 20)).replace(",", "."))
                if opcoes["tamanho_alvo_mb"] > 0:
                    break
            except ValueError:
                pass
            ui.falha(t("err_number"))
    elif opcoes.get("tamanho_alvo") not in (None, "outro"):
        opcoes["tamanho_alvo_mb"] = float(opcoes["tamanho_alvo"])
    return opcoes


def etapa_opcoes(acao, modulo, itens, config, sem_perguntas=False, cli=None):
    """Devolve {id do item: opções}. Com vários itens, a primeira pergunta é "Usar as mesmas opções para todos?"."""
    ui.etapa(3, TOTAL, t("step_options"), "opcoes")
    padrao = {**cat.padroes(acao), **ultimas(config, acao), **(cli or {})}
    if len(itens) > 1 and not sem_perguntas and cat.ACOES[acao]["tags"]:
        mesmas = ui.sim_nao(t("same_options_q"), padrao=True)
    else:
        mesmas = True
    por_item = {}
    if mesmas:
        opcoes = perguntar_tags(acao, modulo, itens, config, padrao, sem_perguntas=sem_perguntas)
        por_item = {i["id"]: dict(opcoes) for i in itens}
        guardar_ultimas(config, acao, opcoes)
    else:
        for i in itens:
            ui.secao(ui.cortar(i["resumo"].get("titulo") or "", ui.largura() - 10), "opcoes")
            opcoes = perguntar_tags(acao, modulo, itens, config, padrao, item=i)
            por_item[i["id"]] = opcoes
            padrao = {**padrao, **opcoes}
        guardar_ultimas(config, acao, padrao)
    return por_item


# ---------------------------------------------------------------------------------------------
# Etapa 4: onde salvar
# ---------------------------------------------------------------------------------------------
def etapa_pasta(config, sem_perguntas=False, saida=None):
    ui.etapa(4, TOTAL, t("step_folder"), "pasta")
    salva = config.get("pasta") if config.get("pasta") else None
    pasta = os.path.normpath(os.path.expanduser(saida)) if saida else (salva or pasta_padrao())
    while True:
        if not (saida or sem_perguntas):
            escolha = ui.menu(t("folder_q"), [(t("folder_use", folder=ui.cortar(pasta, ui.largura() - 20)), "usar"),
                                               (t("folder_pick"), "janela"), (t("folder_other"), "outra")], padrao="usar", legendas="pasta")
            nova = None
            if escolha == "janela":
                ui.info(t("folder_picker_opening"))
                nova = sistema.janela_de_pasta(pasta, t("folder_picker_title"))
                if nova is None:  # sem janela neste sistema: digita
                    ui.alerta(t("folder_picker_unavailable"))
                    escolha = "outra"
                elif not nova:
                    ui.alerta(t("folder_picker_none"))
                    continue
            if escolha == "outra":
                nova = ui.perguntar(t("folder_prompt"), pasta)
                nova = (entradas.separar(nova) or [pasta])[0]
            if nova:
                pasta = os.path.normpath(os.path.expanduser(nova))
                if pasta != (salva or pasta_padrao()) and ui.sim_nao(t("folder_remember_q"), padrao=True):
                    config["pasta"] = pasta
                    salvar_config(config)
        if sistema.pasta_gravavel(pasta):
            return pasta
        ui.falha(t("err_folder_not_writable", folder=pasta))
        if saida or sem_perguntas:
            return None
        saida = None


def resolver_conflitos(acao, modulo, itens, por_item, pasta, sem_perguntas=False):
    """Arquivo com o mesmo nome: substituir, pular ou renomear (uma pergunta para todos os repetidos)."""
    repetidos = []
    for i in itens:
        nome, ext = modulo.saida(acao, i, por_item[i["id"]])
        nome = sistema.nome_seguro(nome)
        por_item[i["id"]]["_nome"] = nome
        if ext and (Path(pasta) / f"{nome}.{ext}").exists():
            repetidos.append((i, nome, ext))
    if not repetidos:
        return _nomes_unicos(acao, modulo, itens, por_item, pasta)
    if sem_perguntas:
        escolha = "renomear"
    else:
        rot = t("conflict_q_one", name=f"{repetidos[0][1]}.{repetidos[0][2]}") if len(repetidos) == 1 else t("conflict_q_many", n=len(repetidos))
        escolha = ui.menu(rot, [(t("conflict_rename"), "renomear"), (t("conflict_replace"), "substituir"),
                                (t("conflict_skip"), "pular")], padrao="renomear", legendas="conflito")
    pular = set()
    for i, nome, ext in repetidos:
        if escolha == "renomear":
            por_item[i["id"]]["_nome"] = sistema.nome_livre(pasta, nome, ext)
        elif escolha == "substituir":
            por_item[i["id"]]["_substituir"] = True
        else:
            pular.add(i["id"])
    return _nomes_unicos(acao, modulo, [i for i in itens if i["id"] not in pular], por_item, pasta)


def _nomes_unicos(acao, modulo, itens, por_item, pasta):
    """Dois itens da mesma fila com o mesmo título (o mesmo vídeo em dois formatos, arquivos com o mesmo título
    nos metadados) não podem gravar no mesmo arquivo: o segundo vira "nome (2)"."""
    usados = set()
    for i in itens:
        op = por_item[i["id"]]
        _, ext = modulo.saida(acao, i, op)
        nome = op.get("_nome")
        if not ext or not nome:
            continue
        if f"{nome}.{ext}".lower() in usados:
            nome = sistema.nome_livre(pasta, nome, ext, usados) if not op.get("_substituir") else \
                sistema.nome_livre(Path(pasta) / ".nenhuma", nome, ext, usados)
            op["_nome"] = nome
        usados.add(f"{nome}.{ext}".lower())
    return itens


# ---------------------------------------------------------------------------------------------
# Previsões e metadados
# ---------------------------------------------------------------------------------------------
def _formatar_previsao(p, nome_arquivo, livre):
    reconv = {"merge": t("reconv_merge"), "copy": t("reconv_copy"), "yes": t("reconv_yes"), "no": t("reconv_no")}[p["reconversao"]]
    tempo = ui.aproximado(p["tempo"])
    if p.get("tempo_download") and p["tempo_download"] < p["tempo"] * 0.95:
        tempo += f" ({t('download_word')} {ui.aproximado(p['tempo_download'])})"
    espaco = (f"~{ui.tamanho(p['espaco'])} {t('during_word')} · " if p.get("espaco") else "") + (
        t("free_space", size=ui.tamanho(livre)) if livre is not None else "")
    tamanho = f"~{ui.tamanho(p['tamanho'])}" if p.get("tamanho") else "?"
    linhas = [(t("card_file"), nome_arquivo), (t("card_format"), " · ".join(x for x in p["formato"] if x)),
              (t("card_duration"), ui.duracao(p.get("duracao"))), (t("card_size"), tamanho)]
    if p["extras"]:
        linhas.append((t("card_extras"), ", ".join(t(e) for e in p["extras"])))
    linhas += [(t("card_steps"), ", ".join(t(e).lower() if i else t(e) for i, e in enumerate(p["etapas"]))),
               (t("card_time"), tempo), (t("card_reencode"), reconv), (t("card_space"), espaco)]
    return linhas


def mostrar_previsoes(acao, modulo, itens, por_item, pasta, config):
    ui.secao(t("forecast_title"), "previsao")
    livre = sistema.espaco_livre(pasta)
    acel = config.get("acelerador")
    lista = []
    for i in itens:
        op = por_item[i["id"]]
        item_prev = {"info": i.get("info"), "duracao": (i.get("resumo") or {}).get("duracao"), "origem": i["origem"],
                     "tamanho": (i.get("sonda") or {}).get("tamanho"), "vcodec": (i.get("sonda") or {}).get("vcodec"),
                     "legenda": (i.get("sonda") or {}).get("legenda"),
                     "extensao": Path(i["caminho"]).suffix.lstrip(".").lower() if i.get("caminho") else None,
                     "tem_video": bool((i.get("sonda") or {}).get("vcodec")) if i["origem"] == "arquivo"
                     else not (i.get("resumo") or {}).get("so_audio")}
        op_prev = dict(op)
        if hasattr(modulo, "opcoes_para_previsao"):
            op_prev = modulo.opcoes_para_previsao(acao, i, op)
        p = pv.prever(acao, item_prev, op_prev, config.get("historico"), acel)
        lista.append(p)
        _, ext = modulo.saida(acao, i, op)
        nome = f"{op.get('_nome')}.{ext}" if ext else op.get("_nome", "")
        if len(itens) <= 4:
            ui.cartao(i["resumo"].get("titulo") or "", _formatar_previsao(p, nome, livre))
    total = pv.somar(lista)
    if len(itens) > 1:
        simult = min(len(itens), int(config.get("simultaneos") or 3))
        ui.cartao(t("forecast_total"), [(t("card_items"), str(total["quantidade"])),
                                        (t("card_size"), ("~" + ui.tamanho(total["tamanho"]) if total["tamanho"] else "?")
                                         + (" +" if total["tamanho_incerto"] and total["tamanho"] else "")),
                                        (t("card_time"), ui.aproximado(total["tempo"] / max(1, simult * 0.8))),
                                        (t("card_space"), (f"~{ui.tamanho(total['espaco'])} · " if total["espaco"] else "")
                                         + (t("free_space", size=ui.tamanho(livre)) if livre is not None else ""))])
    if livre is not None and total.get("espaco") and total["espaco"] > livre:
        ui.alerta(t("warn_low_space", need=ui.tamanho(total["espaco"]), free=ui.tamanho(livre)))
    if any(por_item[i["id"]].get("formato_video") == "mp4" and (por_item[i["id"]].get("opcao_video") or {}).get("reconverte_mp4")
           for i in itens):
        ui.alerta(t("warn_will_convert"))


def etapa_confirmar(acao, modulo, itens, por_item, pasta, config, sem_perguntas=False):
    """Cartões de previsão e o menu "Começar / Editar metadados / Voltar às opções". Devolve "comecar" ou "voltar"."""
    while True:
        mostrar_previsoes(acao, modulo, itens, por_item, pasta, config)
        if sem_perguntas:
            return "comecar"
        opcoes = [(t("start"), "comecar")]
        editaveis = [i for i in itens if acao in ("baixar_video", "baixar_audio") and not i.get("raso")]
        if editaveis:
            opcoes.append((t("edit_metadata"), "meta"))
        opcoes.append((t("back_to_options"), "voltar"))
        escolha = ui.menu(t("ready_q"), opcoes, padrao="comecar", legendas="pronto")
        if escolha != "meta":
            return escolha
        alvo = editaveis[0] if len(editaveis) == 1 else ui.menu(t("meta_which"), [(ui.cortar(i["resumo"]["titulo"], 70), i)
                                                                                  for i in editaveis])
        from videostudio.fluxos.editor import editar_item
        editar_item(alvo, por_item[alvo["id"]], config)


# ---------------------------------------------------------------------------------------------
# Processar
# ---------------------------------------------------------------------------------------------
def _registrar_velocidades(config, resultados, itens, por_item, acao):
    hist = config.setdefault("historico", {})
    for i in itens:
        r = resultados[i["id"]]
        if not r["ok"] or not r["resultado"]:
            continue
        res = r["resultado"]
        # Downloads curtos (menos de 2 s ou 1 MB) medem a latência do site, não a conexão
        if res.get("bytes_baixados") and (res.get("segundos_download") or 0) >= 2 and res["bytes_baixados"] >= 1048576:
            pv.registrar(hist, "download_bps", res["bytes_baixados"] / res["segundos_download"])
        for chave, valor in (res.get("medidas") or {}).items():
            pv.registrar(hist, chave, valor)
    salvar_config(config)


def processar(acao, modulo, itens, por_item, ctx, id_pausado=None):
    """Roda a fila e mostra a conclusão. Devolve "sair", "menu" ou None."""
    ui.secao(t("processing"), "baixando")
    ctx.por_item = por_item
    tarefas = [{"id": i["id"], "titulo": i["resumo"].get("titulo") or i.get("url") or i.get("caminho"),
                "fn": _fazer(acao, modulo, i, por_item[i["id"]], ctx)} for i in itens]
    inicio = time.time()
    resultados, interrompido = fila.executar(tarefas, ctx.simultaneos, perguntar=not ctx.sem_perguntas)
    _registrar_velocidades(ctx.config, resultados, itens, por_item, acao)
    feitos = [i for i in itens if resultados[i["id"]]["ok"]]
    falhos = [i for i in itens if not resultados[i["id"]]["ok"]]
    for i in feitos:
        res = resultados[i["id"]]["resultado"] or {}
        if res.get("arquivos"):
            biblioteca.adicionar(res["arquivos"], titulo=i["resumo"].get("titulo"), origem=i.get("url") or i.get("caminho"),
                                 acao=acao, duracao=i["resumo"].get("duracao"))
    if interrompido == "pause":
        id_pausado = trabalhos.pausar(acao, ", ".join(i["resumo"].get("titulo", "") for i in falhos)[:80],
                                      pedido_para_guardar(acao, falhos, por_item, ctx.pasta), id_pausado)
        ui.painel([t("paused_saved"), t("paused_resume_hint")], titulo=t("paused"), cor="yellow")
        return None
    if interrompido == "cancel":
        for i in falhos:
            modulo.limpar(acao, i, por_item[i["id"]], ctx)
        if id_pausado:
            trabalhos.remover(id_pausado)
        ui.alerta(t("cancelled_msg"))
        return None
    if id_pausado:
        trabalhos.remover(id_pausado)
    if falhos:
        from videostudio.fluxos.erros import tratar_falhas
        refazer = tratar_falhas(acao, falhos, resultados, ctx)
        if refazer:
            if refazer.get("pasta"):
                ctx.pasta = refazer["pasta"]
            if refazer.get("recriar"):
                ctx.ajustes = ferramentas.ajustes(ctx.config)
                ctx.bins = ferramentas.bins()
            if refazer.get("reiniciar"):
                return refazer["reiniciar"]
            r = processar(acao, modulo, falhos, por_item, ctx)
            return r if not feitos else (r or concluir(feitos, resultados, inicio, ctx))
    if feitos:
        return concluir(feitos, resultados, inicio, ctx)
    return None


def _fazer(acao, modulo, item, opcoes, ctx):
    def fn(emitir, parar):
        if item.get("raso"):
            emitir({"type": "stage", "code": "analyzing_item"})
            entradas.completar(item, ctx.config)
            if parar.evento.is_set():
                from videostudio.motor.download_motor import Cancelado
                raise Cancelado
        return modulo.executar_item(acao, item, opcoes, ctx, emitir, parar)
    return fn


def pedido_para_guardar(acao, itens, por_item, pasta):
    """O que fica no trabalho pausado: links/caminhos e opções (sem a análise, que tem URLs que expiram)."""
    return {"acao": acao, "pasta": pasta,
            "itens": [{"origem": i["origem"], "url": i.get("url"), "caminho": i.get("caminho"),
                       "titulo": i["resumo"].get("titulo"),
                       "opcoes": {k: v for k, v in por_item[i["id"]].items() if k != "opcao_video"}} for i in itens]}


def concluir(feitos, resultados, inicio, ctx):
    """Painel verde com o caminho, o tamanho e o tempo de cada arquivo; depois, o menu."""
    linhas, arquivos, avisos = [], [], []
    for i in feitos:
        res = resultados[i["id"]]["resultado"] or {}
        avisos += [f"{ui.cortar(i['resumo'].get('titulo') or '', 50)}: {t(a)}" for a in res.get("avisos") or []]
        if res.get("pulado"):
            continue
        for a in res.get("arquivos") or []:
            if os.path.isfile(a):
                arquivos.append(a)
                extra = f"  {ui.tamanho(os.path.getsize(a))} · {ui.tempo(resultados[i['id']]['segundos'])}"
                nome = ui.cortar(Path(a).name, max(20, ui.largura() - 12 - len(extra)))
                linhas.append(f"{ui.ICONE['item']} {nome}" + ui.suave(extra))
    if not linhas:
        ui.info(t("nothing_new"))
        return None
    if len(linhas) > 12:
        linhas = linhas[:12] + [t("and_n_more", n=len(linhas) - 12)]
    pastas = sorted({str(Path(a).parent) for a in arquivos})
    ui.painel(linhas + [""] + [ui.suave(p) for p in pastas[:3]] + [t("done_summary", time=ui.tempo(time.time() - inicio))],
              titulo=f"{ui.ICONE['ok']} {t('done')}", cor="green")
    for a in avisos:
        ui.alerta(a)
    if ctx.sem_perguntas or not sys.stdin.isatty():
        return None
    mais = t("do_more_one") if len(feitos) == 1 else t("do_more_many", n=len(feitos))
    opcoes = [(t("open_file"), "arquivo"), (t("open_folder"), "pasta"), (mais, "mais"), (t("do_something_else"), "menu"),
              (t("exit"), "sair")]
    while True:
        escolha = ui.menu(t("done_q"), opcoes, padrao="arquivo")
        if escolha == "mais":
            # o mesmo vídeo, outra ação (como no BookStudio, várias coisas com o mesmo livro)
            return ("mais", [{"item": i, "arquivos": [a for a in (resultados[i["id"]]["resultado"] or {}).get("arquivos") or []
                                                      if os.path.isfile(a)]} for i in feitos])
        if escolha == "arquivo":
            alvo = arquivos[0] if len(arquivos) == 1 else ui.menu(t("open_which"), [(ui.cortar(Path(a).name, 80), a) for a in arquivos])
            sistema.abrir(alvo)
        elif escolha == "pasta":
            sistema.mostrar_na_pasta(arquivos[0]) if len(arquivos) == 1 else sistema.abrir(str(Path(arquivos[0]).parent))
        else:
            return escolha


# ---------------------------------------------------------------------------------------------
# A ação inteira
# ---------------------------------------------------------------------------------------------
def rodar(acao, modulo, config, iniciais=None, sem_perguntas=False, saida=None, cli=None, itens=None):
    """As 4 etapas, as previsões e o processamento. Devolve "sair", "menu", None ou ("mais", feitos).
    itens: já analisados (fazer mais com o mesmo vídeo): pula a etapa dos links."""
    if not ferramentas.CAMINHOS.get("ffmpeg") and not ferramentas.exigir("ffmpeg", config):
        return None
    if hasattr(modulo, "antes"):
        if modulo.antes(acao, config, sem_perguntas) is False:
            return None
    if not itens:
        ui.etapa(1, TOTAL, t("step_links"), "links")
        itens = entradas.coletar(acao, config, iniciais, sem_perguntas)
    if not itens:
        return None
    if hasattr(modulo, "preparar"):
        acao, itens = modulo.preparar(acao, itens, config)
        if not itens:
            return None
    mostrar_encontrados(itens, config, sem_perguntas)
    while True:
        por_item = etapa_opcoes(acao, modulo, itens, config, sem_perguntas, cli)
        pasta = etapa_pasta(config, sem_perguntas, saida)
        if pasta is None:
            return None
        restantes = resolver_conflitos(acao, modulo, itens, por_item, pasta, sem_perguntas)
        if not restantes:
            ui.info(t("nothing_to_do"))
            return None
        if any(o.get("formato_video") or o.get("formato_destino") or acao in ("comprimir", "cortar") for o in por_item.values()):
            ferramentas.acelerador(config)
        if etapa_confirmar(acao, modulo, restantes, por_item, pasta, config, sem_perguntas) == "comecar":
            break
    ctx = Contexto(config, pasta, sem_perguntas)
    return processar(acao, modulo, restantes, por_item, ctx)


def retomar(trabalho, modulo, config):
    """Trabalho pausado: analisa os links de novo (as URLs de download expiram) e continua com as mesmas opções;
    os .part que ficaram na pasta fazem o download recomeçar de onde parou."""
    pedido = trabalho["dados"]
    acao = pedido["acao"]
    ui.secao(t("resuming", title=ui.cortar(trabalho.get("titulo") or "", 60)), "baixando")
    itens, por_item = [], {}
    for salvo in pedido["itens"]:
        try:
            if salvo["origem"] == "link":
                from videostudio.motor import download_motor as dm
                info = ui.aguarde(t("analyzing", site=dm.site(salvo["url"])), entradas.analisador(config).analisar, salvo["url"])
                item = entradas._novo("link", url=salvo["url"], info=info, resumo=dm.resumir(info))
            else:
                item = entradas.analisar_arquivo(salvo["caminho"], config)
        except Exception as e:  # noqa: BLE001
            ui.falha(f"{salvo.get('titulo')}: {t(getattr(e, 'codigo', 'err_unknown'))}")
            continue
        op = dict(salvo["opcoes"])
        op["_substituir"] = False
        if hasattr(modulo, "reconstruir"):
            modulo.reconstruir(acao, item, op)
        itens.append(item)
        por_item[item["id"]] = op
    if not itens:
        return None
    ctx = Contexto(config, pedido["pasta"])
    return processar(acao, modulo, itens, por_item, ctx, id_pausado=trabalho["id"])


# ---------------------------------------------------------------------------------------------
# Ajudas para as ações
# ---------------------------------------------------------------------------------------------
def midia_local(item, ctx, emitir, parar, tipo="bruto_video"):
    """Arquivo para as ações de arquivo: o próprio arquivo ou, para um link, o download (até 1080p em MP4, ou
    o melhor áudio) numa pasta temporária. Devolve (caminho, temporário?)."""
    if item["origem"] == "arquivo":
        return item["caminho"], False
    from videostudio.motor import download_motor as dm
    pasta = Path(pasta_cache()) / "temporarios"
    pasta.mkdir(parents=True, exist_ok=True)
    nome = f"ms_{item['id']}"
    r = dm.baixar(item["info"], {"tipo": tipo, "pasta": str(pasta), "nome": nome, "substituir": True,
                                 "fragmentos": ctx.fragmentos}, ctx.ajustes, emitir, parar.evento)
    return r["principal"], True


def apagar(caminho):
    try:
        os.remove(caminho)
    except OSError:
        pass


def sonda(caminho, ctx):
    from videostudio.motor import midia_motor as mm
    return mm.sondar(caminho, ctx.bins.get("ffprobe"))
