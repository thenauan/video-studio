"""Tradução por IA com a chave do próprio usuário, no mesmo esquema do tradutor de e-books do BookStudio:
provedores e modelos em dados/provedores.json (LiteLLM), chave no cofre do sistema (keyring; no Windows, o
Gerenciador de Credenciais) ou em variável de ambiente, nunca em arquivo. Chaves já salvas no BookStudio valem aqui.
"""
import json
import logging
import os
from pathlib import Path

from videostudio import dependencias, ui
from videostudio.config import salvar_config
from videostudio.i18n import t

SERVICO = "VideoStudio"
SERVICOS_ANTIGOS = ("BookStudio", "ebooktr")  # chaves do BookStudio e do Ebook Studio
ARQUIVO = Path(__file__).resolve().parent.parent / "dados" / "provedores.json"
_SESSAO = {}  # chave digitada e não salva: vale até fechar o app
log = logging.getLogger("videostudio")


def provedores():
    return json.loads(ARQUIVO.read_text(encoding="utf-8"))["provedores"]


def _cofre(acao, provedor, chave=None):
    try:
        import keyring
        if acao == "ler":
            for servico in (SERVICO,) + SERVICOS_ANTIGOS:
                valor = keyring.get_password(servico, provedor)
                if valor:
                    return valor
            return None
        keyring.set_password(SERVICO, provedor, chave)
        return True
    except Exception as e:  # noqa: BLE001 - sem cofre disponível (Linux sem Secret Service, por exemplo)
        log.info("keyring indisponível: %s", e)
        return None


def chave(provedor):
    """A chave sem perguntar: variável de ambiente, a desta sessão ou a do cofre."""
    prov = provedores().get(provedor) or {}
    if prov.get("sem_chave"):
        return None
    if prov.get("env") and os.environ.get(prov["env"]):
        return os.environ[prov["env"]]
    return _SESSAO.get(provedor) or _cofre("ler", provedor)


def _mascara(k):
    return "…" + k[-4:] if len(k) > 8 else "…"


def _modelos_ollama(api_base):
    import httpx
    try:
        r = httpx.get(api_base.rstrip("/") + "/api/tags", timeout=3)
        r.raise_for_status()
        return [m["name"] for m in r.json().get("models", [])]
    except Exception:  # noqa: BLE001
        return []


def _pedir_chave(pid, prov):
    """(chave, digitada agora?)."""
    if prov.get("sem_chave"):
        return None, False
    if prov.get("env") and os.environ.get(prov["env"]):
        ui.info(t("ai_key_from_env", var=prov["env"]))
        return os.environ[prov["env"]], False
    salva = _SESSAO.get(pid) or _cofre("ler", pid)
    if salva and ui.menu(t("ai_key"), [(t("ai_use_saved_key", masked=_mascara(salva)), True), (t("ai_paste_other_key"), False)]):
        return salva, False
    if prov.get("site_chave"):
        ui.info(t("ai_get_key_at", url=prov["site_chave"]))
    while True:
        k = ui.senha(t("ai_paste_key_optional") if pid == "custom" else t("ai_paste_key"))
        if k or pid == "custom":
            return k or None, bool(k)
        ui.falha(t("ai_key_empty"))


def escolher(config):
    """Provedor, modelo e chave (testados com um pedido mínimo). Devolve {"provedor", "modelo", "api_base"};
    a chave fica no cofre ou só nesta sessão, nunca nas opções guardadas."""
    if not dependencias.opcional("litellm", lambda: (ui.alerta(t("ai_needs_litellm")), ui.sim_nao(t("ai_install_q"), padrao=True))[1]):
        raise ui.Cancelado
    from videostudio.motor import traducao
    lista = provedores()
    while True:
        pid = ui.menu(t("ai_provider"), [(p["nome"], k) for k, p in lista.items()],
                      padrao=config.get("ia_provedor") if config.get("ia_provedor") in lista else None)
        prov = lista[pid]
        api_base = prov.get("api_base", "")
        if prov.get("pede_url"):
            api_base = ui.perguntar(t("ai_api_base_prompt"), config.get("ia_api_base") or "")
        if pid == "ollama":
            nomes = ui.aguarde(t("ai_looking_ollama"), _modelos_ollama, api_base)
            if not nomes:
                ui.alerta(t("ai_no_ollama_models"))
            modelos = [{"id": f"ollama/{n}", "nome": n} for n in nomes]
        else:
            modelos = prov.get("modelos", [])
        estrela = f"  {ui._ic('⭐', '*')} {t('ai_recommended')}"
        opcoes = [(m["nome"] + (" · grátis" if m.get("gratis") or prov.get("gratis") else "") + (estrela if m.get("recomendado") else ""), m["id"]) for m in modelos]
        opcoes += [(t("ai_type_model"), "__digitar__"), (t("back"), "__voltar__")]
        modelo = ui.menu(t("ai_model"), opcoes, padrao=config.get("ia_modelo") if any(m["id"] == config.get("ia_modelo") for m in modelos) else None)
        if modelo == "__voltar__":
            continue
        if modelo == "__digitar__":
            prefixo = prov.get("prefixo") or (f"{pid}/" if pid != "custom" else "openai/")
            modelo = ui.perguntar(t("ai_model_name_prompt", example=f"{prefixo}..."), prefixo).strip()
        k, digitada = _pedir_chave(pid, prov)
        ia = {"provedor": pid, "modelo": modelo, "api_base": api_base or None}
        try:
            ui.aguarde(t("ai_testing"), traducao.IA({**ia, "chave": k}, "pt").testar)
        except traducao.TraducaoErro as e:
            ui.falha(t(e.codigo) + (f" ({ui.cortar(e.detalhe, 140)})" if e.detalhe else ""))
            if ui.sim_nao(t("ai_try_other_q"), padrao=True):
                continue
            raise ui.Cancelado from None
        ui.ok(t("ai_connection_ok", model=modelo))
        if k:
            _SESSAO[pid] = k
        if digitada and k and ui.sim_nao(t("ai_save_key_q"), padrao=True):
            ui.ok(t("ai_key_saved")) if _cofre("salvar", pid, k) else ui.alerta(t("ai_key_not_saved"))
        config.update({"ia_provedor": pid, "ia_modelo": modelo, "ia_api_base": api_base or ""})
        salvar_config(config)
        return ia


def para_o_motor(ia, paralelos=3):
    """As opções guardadas + a chave, na hora de traduzir."""
    if not ia:
        return None
    from videostudio.motor.traducao import TraducaoErro
    k = chave(ia["provedor"])
    prov = provedores().get(ia["provedor"]) or {}
    if not k and not prov.get("sem_chave") and ia["provedor"] != "custom":
        raise TraducaoErro("err_ai_key")
    return {**ia, "chave": k, "paralelos": paralelos}


def perguntar_motor(config, opcoes, sem_perguntas):
    """Google Tradutor (grátis) ou IA com a chave do usuário. Devolve as opções a guardar."""
    padrao = opcoes.get("motor_traducao") or config.get("motor_traducao") or "google"
    if sem_perguntas:
        return {"motor_traducao": padrao, "ia": opcoes.get("ia") if padrao == "ia" else None}
    motor = ui.menu(t("tl_engine_q"), [(t("tl_engine_google"), "google"), (t("tl_engine_ai"), "ia")], padrao=padrao, legendas="motor")
    ia = None
    if motor == "ia":
        try:
            ia = escolher(config)
        except ui.Cancelado:
            ui.info(t("tl_using_google"))
            motor = "google"
    config["motor_traducao"] = motor
    salvar_config(config)
    return {"motor_traducao": motor, "ia": ia}
