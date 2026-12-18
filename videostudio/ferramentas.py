"""Programas externos em uso (ffmpeg, ffprobe, ffplay, Deno, aria2c): caminhos, verificação com a tela e os
ajustes que os motores recebem. A procura e a instalação ficam em dependencias.py (só biblioteca padrão)."""
from videostudio import dependencias as dep, ui
from videostudio.config import pasta_cache, salvar_config
from videostudio.i18n import t

CAMINHOS = {}


def carregar(config):
    """Abertura rápida: só confere se os caminhos guardados existem. False quando a verificação completa precisa rodar."""
    salvos = dep.rapido(config)
    if salvos is None:
        return False
    CAMINHOS.update(salvos)
    return True


def _nome_pacote(nome):
    return "Deno" if nome == "deno" else "FFmpeg"


def verificar(config, perguntar=True, forcar_instalar=False):
    """Verificação completa: procura, mostra o que falta, pergunta uma vez (Enter aceita) e instala.
    Devolve True se ffmpeg e ffprobe estão disponíveis."""
    caminhos = ui.aguarde(t("deps_checking"), dep.verificar, config)
    CAMINHOS.clear()
    CAMINHOS.update(caminhos)
    faltam = [n for n in ("ffmpeg", "ffprobe", "ffplay", "deno") if not caminhos.get(n)]
    pacotes = sorted({_nome_pacote(n) for n in faltam}, key=lambda p: p != "FFmpeg")
    if pacotes:
        ui.alerta(t("deps_missing_tools"))
        for p in pacotes:
            ui.item(f"{p}  " + ui.suave(t("deps_tool_ffmpeg") if p == "FFmpeg" else t("deps_tool_deno")))
        instalar = forcar_instalar or not perguntar or ui.sim_nao(t("deps_install_q"), padrao=True)
        if instalar:
            for p in pacotes:
                nome = "deno" if p == "Deno" else "ffmpeg"
                if ui.aguarde(t("deps_installing_tool", tool=p), dep.instalar_ferramenta, nome):
                    ui.ok(t("deps_tool_installed", tool=p))
                else:
                    ui.falha(t("deps_tool_failed", tool=p, command=dep.comando_sistema(nome)))
            caminhos = dep.verificar(config)
            CAMINHOS.clear()
            CAMINHOS.update(caminhos)
        if not caminhos.get("deno"):
            config.setdefault("ferramentas", {})["recusadas"] = True
    salvar_config(config)
    return bool(CAMINHOS.get("ffmpeg") and CAMINHOS.get("ffprobe"))


def atualizar_ferramentas(config):
    """"Atualizar ferramentas": baixa de novo as versões mais recentes do ffmpeg e do Deno para bin/."""
    for nome, p in (("ffmpeg", "FFmpeg"), ("deno", "Deno")):
        if ui.aguarde(t("deps_installing_tool", tool=p), dep.instalar_ferramenta, nome, True):
            ui.ok(t("deps_tool_installed", tool=p))
        else:
            ui.falha(t("deps_tool_failed", tool=p, command=dep.comando_sistema(nome)))
    CAMINHOS.update(dep.verificar(config))
    salvar_config(config)


def exigir(nome, config):
    """Um programa que faltou na hora de usar: oferece instalar já. Devolve True se ele ficou disponível."""
    if CAMINHOS.get(nome):
        return True
    p = _nome_pacote(nome)
    ui.alerta(t("deps_tool_needed", tool=p))
    if not ui.sim_nao(t("deps_install_now_q", tool=p), padrao=True):
        return False
    if ui.aguarde(t("deps_installing_tool", tool=p), dep.instalar_ferramenta, "deno" if nome == "deno" else "ffmpeg"):
        CAMINHOS.update(dep.verificar(config))
        config.get("ferramentas", {}).pop("recusadas", None)
        salvar_config(config)
        ui.ok(t("deps_tool_installed", tool=p))
        return bool(CAMINHOS.get(nome))
    ui.falha(t("deps_tool_failed", tool=p, command=dep.comando_sistema(nome)))
    return False


def bins():
    return {"ffmpeg": CAMINHOS.get("ffmpeg"), "ffprobe": CAMINHOS.get("ffprobe"), "ffplay": CAMINHOS.get("ffplay")}


def acelerador(config):
    """Codificador H.264 de hardware (h264_nvenc, h264_qsv, h264_amf) ou libx264: detectado uma vez e guardado."""
    if config.get("acelerador"):
        return config["acelerador"]
    if not CAMINHOS.get("ffmpeg"):
        return "libx264"
    from videostudio.motor.midia_motor import detectar_acelerador
    config["acelerador"] = ui.aguarde(t("detecting_hw"), detectar_acelerador, CAMINHOS["ffmpeg"])
    salvar_config(config)
    return config["acelerador"]


def ajustes(config):
    """O que os motores recebem: cache, ffmpeg, Deno, cookies do navegador e o acelerador."""
    return {"cache": str(pasta_cache()), "ffmpeg": CAMINHOS.get("ffmpeg"), "ffprobe": CAMINHOS.get("ffprobe"),
            "deno": CAMINHOS.get("deno"), "cookies": config.get("cookies"), "acelerador": config.get("acelerador")}
