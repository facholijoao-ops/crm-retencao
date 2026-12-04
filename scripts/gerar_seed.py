#!/usr/bin/env python3
"""Gera supabase/seed.sql com dados 100% fictícios (determinístico: mesma semente, mesmo arquivo).

8 regiões, 1 chefe por região, 2 a 3 vendedores por região, 2 usuários de gerência,
~200 clientes com compras dos últimos 2 anos. As datas são relativas a current_date,
então o seed continua útil para testar a régua em qualquer dia.

Uso: python3 scripts/gerar_seed.py > supabase/seed.sql
"""
import random
import uuid

rng = random.Random(20261203)
NS = uuid.UUID("6f1c1e6e-6c8e-4c0a-9a43-000000000000")


def uid(nome: str) -> str:
    return str(uuid.uuid5(NS, nome))


REGIOES = [
    ("Sudoeste Goiano", "GO", ["Rio Verde", "Jataí", "Mineiros", "Santa Helena de Goiás"]),
    ("Norte Mato-grossense", "MT", ["Sinop", "Sorriso", "Lucas do Rio Verde", "Nova Mutum"]),
    ("Oeste Baiano", "BA", ["Luís Eduardo Magalhães", "Barreiras", "São Desidério", "Formosa do Rio Preto"]),
    ("Triângulo Mineiro", "MG", ["Uberaba", "Uberlândia", "Araguari", "Frutal"]),
    ("Oeste Paulista", "SP", ["Presidente Prudente", "Assis", "Ourinhos", "Marília"]),
    ("Norte do Paraná", "PR", ["Londrina", "Maringá", "Cornélio Procópio", "Apucarana"]),
    ("Sul de Mato Grosso do Sul", "MS", ["Dourados", "Maracaju", "Ponta Porã", "Naviraí"]),
    ("Vale do Araguaia", "MT", ["Barra do Garças", "Água Boa", "Canarana", "Querência"]),
]
CULTURAS = ["soja", "milho", "cana", "gado de corte", "gado de leite", "algodão", "café", "hortifruti"]
PRENOMES = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gabriela", "Hugo", "Isabela", "João",
            "Karina", "Lucas", "Marina", "Nelson", "Olívia", "Paulo", "Renata", "Sérgio", "Tatiana", "Vítor",
            "Wesley", "Yara", "Zeca", "Aline", "Márcio", "Priscila", "Rodrigo", "Simone", "Tiago", "Vanessa"]
SOBRENOMES = ["Teste", "Exemplo", "Fictício", "Demo", "Simulado", "Modelo", "Amostra", "Piloto"]
FAZ_A = ["Fazenda", "Sítio", "Agropecuária", "Granja", "Estância", "Agrícola", "Chácara"]
FAZ_B = ["Boa Vista", "Santa Clara", "São Jorge", "Bela Vista", "Primavera", "Esperança", "Três Irmãos",
         "Água Limpa", "Ouro Verde", "Santa Rita", "Recanto", "Vista Alegre", "Bom Jardim", "Palmeiras",
         "Serra Azul", "Pôr do Sol", "Campo Belo", "Rio Claro", "Santo Antônio", "Nova Era"]
CICLOS = [30, 45, 60, 90, 120, 180]
DOMINIO = "example.com"  # domínio reservado para exemplos (RFC 2606): nenhum e-mail chega a ninguém


def q(s):
    if s is None:
        return "null"
    return "'" + str(s).replace("'", "''") + "'"


nomes_usados = set()


def nome_pessoa():
    while True:
        n = f"{rng.choice(PRENOMES)} {rng.choice(SOBRENOMES)}"
        if n not in nomes_usados:
            nomes_usados.add(n)
            return n


def email_de(nome, sufixo=""):
    base = nome.lower()
    for a, b in [("á", "a"), ("é", "e"), ("í", "i"), ("ó", "o"), ("ú", "u"), ("ê", "e"), ("ô", "o"), ("ã", "a"), ("ç", "c"), (" ", ".")]:
        base = base.replace(a, b)
    return f"{base}{sufixo}@{DOMINIO}"


usuarios = []  # (id, nome, email, perfil, regiao_id)
regioes = []   # (id, nome, uf, cidades, chefe_id, gerente_id, [vendedores])

gerentes = [
    (uid("gerencia-1"), "Gerência Teste", f"gerencia@{DOMINIO}", "gerencia", None),
    (uid("gerencia-2"), "Diretoria Exemplo", f"diretoria@{DOMINIO}", "gerencia", None),
]
usuarios += gerentes

for i, (nome, uf, cidades) in enumerate(REGIOES):
    rid = uid(f"regiao-{i}")
    chefe_nome = nome_pessoa()
    chefe = (uid(f"chefe-{i}"), chefe_nome, email_de(chefe_nome, ".chefe"), "chefe", rid)
    usuarios.append(chefe)
    vend = []
    for j in range(2 if i % 3 == 2 else 3):
        vn = nome_pessoa()
        v = (uid(f"vendedor-{i}-{j}"), vn, email_de(vn), "vendedor", rid)
        usuarios.append(v)
        vend.append(v)
    regioes.append((rid, nome, uf, cidades, chefe[0], gerentes[i % 2][0], vend))

# Supervisores (hierarquia: gerente regional > supervisor > representante). rng próprio para não mudar o resto.
# Um supervisor por região, com todos os representantes dela; a última região fica sem (a régua pula o nível).
rng_sup = random.Random(20261213)
supervisores = []  # (supervisor, [ids dos representantes])
for i, r in enumerate(regioes[:-1]):
    while True:
        sn = f"{rng_sup.choice(PRENOMES)} {rng_sup.choice(SOBRENOMES)}"
        if sn not in nomes_usados:
            nomes_usados.add(sn)
            break
    sup = (uid(f"supervisor-{i}"), sn, email_de(sn, ".supervisor"), "supervisor", r[0])
    usuarios.append(sup)
    supervisores.append((sup, [v[0] for v in r[6]]))

clientes = []  # dict
compras = []   # (codigo, dias_atras, valor)
n = 0
for rid, rnome, uf, cidades, chefe_id, _g, vend in regioes:
    for k in range(25):
        n += 1
        codigo = f"C{n:05d}"
        cultura = rng.choice(CULTURAS)
        # cenário do cliente
        x = rng.random()
        if k == 0:
            cenario = "sem_vendedor"
        elif k == 1:
            cenario = "uma_compra"
        elif x < 0.55:
            cenario = "em_dia"
        elif x < 0.78:
            cenario = "em_risco"
        else:
            cenario = "inativo"
        ciclo = rng.choice(CICLOS)
        if cenario in ("em_dia", "sem_vendedor"):
            ultima = rng.randint(1, max(1, ciclo - 5))
        elif cenario == "em_risco":
            ultima = rng.randint(ciclo + 2, 2 * ciclo - 2)
        elif cenario == "uma_compra":
            ultima = rng.randint(10, 60)
        else:  # inativo
            ultima = rng.randint(2 * ciclo + 5, min(720, 2 * ciclo + 200))
        vendedor = None if cenario == "sem_vendedor" else rng.choice(vend)[0]
        base = {"soja": 40000, "milho": 30000, "cana": 50000, "gado de corte": 15000, "gado de leite": 8000,
                "algodão": 60000, "café": 20000, "hortifruti": 5000}[cultura]
        d = ultima
        primeira = True
        while d <= 730:
            valor = round(base * rng.uniform(0.4, 1.6), 2)
            compras.append((codigo, d, valor))
            if cenario == "uma_compra":
                break
            d += max(15, int(ciclo * rng.uniform(0.75, 1.25)))
            primeira = False
        nome_cli = f"{rng.choice(FAZ_A)} {rng.choice(FAZ_B)} {n:03d}"
        clientes.append({
            "codigo": codigo, "nome": nome_cli, "cidade": rng.choice(cidades), "uf": uf,
            "cultura": cultura, "telefone": f"00{rng.randint(900000000, 999999999)}",
            "vendedor": vendedor, "regiao": rid,
        })

out = []
w = out.append
w("-- Gerado por scripts/gerar_seed.py. NÃO editar à mão: altere o script e gere de novo.")
w("-- Dados 100% fictícios: e-mails em @example.com (domínio reservado), telefones com DDD 00, nomes inventados.")
w(f"-- {len(regioes)} regiões, {len(usuarios)} usuários, {len(clientes)} clientes, {len(compras)} compras.")
w("")
w("-- Usuários de autenticação (login por código no e-mail; sem senha)")
w("insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,")
w("  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,")
w("  confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current,")
w("  phone_change, phone_change_token, reauthentication_token) values")
rows = []
for uid_, nome, email, perfil, rid in usuarios:
    rows.append(f"  ('00000000-0000-0000-0000-000000000000', {q(uid_)}, 'authenticated', 'authenticated', {q(email)}, '', now(),"
                f" '{{\"provider\":\"email\",\"providers\":[\"email\"]}}', {q('{\"nome\":\"' + nome + '\"}')}, now(), now(),"
                " '', '', '', '', '', '', '', '')")
w(",\n".join(rows) + ";")
w("")
w("insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at) values")
rows = []
for uid_, nome, email, perfil, rid in usuarios:
    rows.append(f"  ({q(uid_)}, {q(uid_)}, {q('{\"sub\":\"' + uid_ + '\",\"email\":\"' + email + '\",\"email_verified\":true}')}, 'email', now(), now(), now())")
w(",\n".join(rows) + ";")
w("")
w("insert into public.regioes (id, nome) values")
w(",\n".join(f"  ({q(r[0])}, {q(r[1])})" for r in regioes) + ";")
w("")
w("insert into public.usuarios (id, nome, email, perfil, regiao_id) values")
w(",\n".join(f"  ({q(u[0])}, {q(u[1])}, {q(u[2])}, {q(u[3])}, {q(u[4])})" for u in usuarios) + ";")
w("")
for r in regioes:
    w(f"update public.regioes set chefe_id = {q(r[4])}, gerente_id = {q(r[5])} where id = {q(r[0])};")
for sup, equipe in supervisores:
    w(f"update public.usuarios set supervisor_id = {q(sup[0])} where id in ({', '.join(q(x) for x in equipe)});")
w("")
w("insert into public.clientes (codigo_erp, nome, cidade, uf, cultura, telefone, vendedor_id, regiao_id) values")
w(",\n".join(
    f"  ({q(c['codigo'])}, {q(c['nome'])}, {q(c['cidade'])}, {q(c['uf'])}, {q(c['cultura'])}, {q(c['telefone'])}, {q(c['vendedor'])}, {q(c['regiao'])})"
    for c in clientes) + ";")
w("")
w("-- Compras: datas relativas a hoje (dias atrás)")
w("insert into public.compras (cliente_id, data, valor)")
w("select c.id, current_date - v.dias, v.valor")
w("from (values")
w(",\n".join(f"  ({q(cod)}, {d}, {v:.2f})" for cod, d, v in compras))
w(") as v(codigo, dias, valor)")
w("join public.clientes c on c.codigo_erp = v.codigo")
w("on conflict do nothing;")
w("")
w("-- ultima_compra e ciclo_dias pela mesma função da importação")
w("select public.recalcular_cliente(id) from public.clientes;")
w("")
w("-- Status como a régua deixaria (a régua diária chega na Fase 2)")
w("update public.clientes c set status = case")
w("    when current_date > c.ultima_compra + ceil(c.ciclo_dias * r.multiplicador_inativo)::int then 'inativo'::public.status_cliente")
w("    when current_date > c.ultima_compra + c.ciclo_dias then 'em_risco'::public.status_cliente")
w("    else 'ativo'::public.status_cliente end")
w("from public.regras_regua r where r.id = 1;")
# ---------- Fase 5: catálogo e oportunidades (rng próprio para não mudar o que vem antes) ----------
rng5 = random.Random(20261208)
PRODUTOS = [
    ("P1001", "Semente de soja ciclo precoce (saco 40 kg)", "semente", "sc", 420.00),
    ("P1002", "Semente de soja ciclo médio (saco 40 kg)", "semente", "sc", 395.00),
    ("P1003", "Semente de milho híbrido (saco 60 mil sementes)", "semente", "sc", 1180.00),
    ("P1004", "Semente de capim braquiária (saco 20 kg)", "semente", "sc", 310.00),
    ("P2001", "Herbicida pós-emergente (galão 20 L)", "defensivo", "gl", 690.00),
    ("P2002", "Fungicida sistêmico (galão 5 L)", "defensivo", "gl", 980.00),
    ("P2003", "Inseticida de contato (galão 5 L)", "defensivo", "gl", 540.00),
    ("P2004", "Tratamento de sementes (frasco 1 L)", "defensivo", "fr", 260.00),
    ("P3001", "Fertilizante NPK 04-14-08 (big bag 1 t)", "fertilizante", "t", 3150.00),
    ("P3002", "Ureia agrícola (big bag 1 t)", "fertilizante", "t", 2890.00),
    ("P3003", "Cloreto de potássio (big bag 1 t)", "fertilizante", "t", 2650.00),
    ("P3004", "Calcário dolomítico (tonelada)", "fertilizante", "t", 180.00),
    ("P3005", "Adubo foliar com micronutrientes (galão 5 L)", "fertilizante", "gl", 230.00),
    ("P4001", "Sal mineral para bovinos de corte (saco 30 kg)", "nutricao_animal", "sc", 145.00),
    ("P4002", "Ração para vacas em lactação (saco 40 kg)", "nutricao_animal", "sc", 118.00),
    ("P4003", "Suplemento proteico de seca (saco 30 kg)", "nutricao_animal", "sc", 132.00),
    ("P4004", "Núcleo para confinamento (saco 25 kg)", "nutricao_animal", "sc", 210.00),
    ("P5001", "Pulverizador costal 20 L", "maquinario", "un", 690.00),
    ("P5002", "Bomba de transferência de calda", "maquinario", "un", 4200.00),
    ("P5003", "Kit de bicos para pulverizador", "maquinario", "kit", 380.00),
]
ETAPAS = ["Prospecção", "Proposta", "Negociação", "Ganho", "Perdido"]
PESO_ETAPA = [3, 3, 2, 3, 2]
MOTIVOS = ["preco", "prazo", "concorrente", "credito", "outro"]
CAT_DA_CULTURA = {"soja": ["semente", "defensivo", "fertilizante"], "milho": ["semente", "defensivo", "fertilizante"],
                  "algodão": ["defensivo", "fertilizante"], "cana": ["fertilizante", "defensivo"],
                  "café": ["fertilizante", "defensivo"], "hortifruti": ["defensivo", "fertilizante", "maquinario"],
                  "gado de corte": ["nutricao_animal", "semente"], "gado de leite": ["nutricao_animal"]}
oportunidades = []  # (id, codigo_cliente, vendedor, etapa, dias_prev, motivo, obs, itens)
k = 0
for rid, rnome, uf, cidades, chefe_id, _g, vend in regioes:
    for v in vend:
        da_carteira = [c for c in clientes if c["vendedor"] == v[0]]
        for c in rng5.sample(da_carteira, min(4, len(da_carteira))):
            k += 1
            etapa = rng5.choices(ETAPAS, weights=PESO_ETAPA)[0]
            motivo = rng5.choice(MOTIVOS) if etapa == "Perdido" else None
            obs = "Cliente adiou a compra para a próxima safra" if motivo == "outro" else None
            cats = CAT_DA_CULTURA[c["cultura"]]
            opcoes = [p for p in PRODUTOS if p[2] in cats]
            itens = []
            for p in rng5.sample(opcoes, min(len(opcoes), rng5.randint(1, 3))):
                qtd = rng5.choice([5, 10, 20, 30, 50, 80, 100]) if p[3] != "t" else rng5.choice([2, 5, 10, 20])
                desc = rng5.choice([0, 0, 0, 3, 5])
                itens.append((p[0], qtd, p[4], desc))
            oportunidades.append((uid(f"oportunidade-{k}"), c["codigo"], v[0], etapa, rng5.randint(-20, 75), motivo, obs, itens))

w("")
w("-- Fase 5: catálogo fictício (nomes genéricos, sem marca) e oportunidades em várias etapas")
w("insert into public.produtos (codigo_erp, nome, categoria, unidade, preco_tabela) values")
w(",\n".join(f"  ({q(p[0])}, {q(p[1])}, {q(p[2])}, {q(p[3])}, {p[4]:.2f})" for p in PRODUTOS) + ";")
w("")
w("select set_config('crm.interno', 'on', false);")
w("insert into public.oportunidades (id, cliente_id, vendedor_id, safra, etapa_id, data_prevista, motivo_perda, obs_perda)")
w("select v.id::uuid, c.id, v.vendedor::uuid, public.safra_de(current_date), e.id, current_date + v.dias, v.motivo, v.obs")
w("from (values")
w(",\n".join(f"  ({q(o[0])}, {q(o[1])}, {q(o[2])}, {q(o[3])}, {o[4]}, {q(o[5])}, {q(o[6])})" for o in oportunidades))
w(") as v(id, codigo, vendedor, etapa, dias, motivo, obs)")
w("join public.clientes c on c.codigo_erp = v.codigo")
w("join public.etapas_funil e on e.nome = v.etapa;")
w("")
w("insert into public.itens_oportunidade (oportunidade_id, produto_id, descricao, unidade, quantidade, preco_unitario, desconto_pct, ordem)")
w("select v.op::uuid, p.id, p.nome, p.unidade, v.qtd, p.preco_tabela, v.desconto, v.ordem")
w("from (values")
w(",\n".join(f"  ({q(o[0])}, {q(it[0])}, {it[1]}, {it[3]}, {i})" for o in oportunidades for i, it in enumerate(o[7])))
w(") as v(op, produto, qtd, desconto, ordem)")
w("join public.produtos p on p.codigo_erp = v.produto;")
w("select set_config('crm.interno', '', false);")

# ---------- Fase 6: culturas, área e rebanho (rng próprio) ----------
rng6 = random.Random(20261209)
TICKET = {"soja": 2500, "milho": 2200, "algodão": 6000, "cana": 1800, "café": 5000, "hortifruti": 8000,
          "gado de corte": 250, "gado de leite": 900}
SEGUNDA = {"soja": ("milho", 0.5), "algodão": ("soja", 0.4), "milho": ("soja", 0.3), "gado de corte": ("gado de leite", 0.1)}
ultimo_ano = {}
for cod, d, valor in compras:
    if d <= 365:
        ultimo_ano[cod] = ultimo_ano.get(cod, 0) + valor
perfis = []
for c in clientes:
    culturas = [c["cultura"]]
    seg = SEGUNDA.get(c["cultura"])
    if seg and rng6.random() < seg[1]:
        culturas.append(seg[0])
    gado = c["cultura"].startswith("gado")
    ticket = sum(TICKET[x] for x in culturas)
    anual = ultimo_ano.get(c["codigo"], 0)
    share = rng6.uniform(0.12, 0.9)
    tamanho = anual / (ticket * share) if anual else rng6.uniform(80, 900) * (3 if gado else 1)
    tamanho = max(10, round(tamanho / 10) * 10)
    perfis.append((c["codigo"], culturas, None if gado else tamanho, int(tamanho) if gado else None))

w("")
w("-- Fase 6: culturas, área plantada e rebanho fictícios")
w("update public.clientes c set culturas = v.culturas, area_ha = v.area, cabecas = v.cabecas")
w("from (values")
w(",\n".join(
    f"  ({q(p[0])}, array[{', '.join(q(x) for x in p[1])}]::text[], {p[2] if p[2] is not None else 'null'}::numeric, "
    f"{p[3] if p[3] is not None else 'null'}::int)" for p in perfis))
w(") as v(codigo, culturas, area, cabecas)")
w("where c.codigo_erp = v.codigo;")
# ---------- Fase 7: localização das fazendas e visitas (rng próprio) ----------
rng7 = random.Random(20261210)
CENTRO = {  # centro aproximado de cada cidade; as fazendas ficam espalhadas em volta
    "Rio Verde": (-17.79, -50.92), "Jataí": (-17.88, -51.72), "Mineiros": (-17.57, -52.55),
    "Santa Helena de Goiás": (-17.81, -50.60), "Sinop": (-11.86, -55.50), "Sorriso": (-12.55, -55.71),
    "Lucas do Rio Verde": (-13.05, -55.91), "Nova Mutum": (-13.83, -56.08),
    "Luís Eduardo Magalhães": (-12.09, -45.80), "Barreiras": (-12.15, -45.00), "São Desidério": (-12.36, -44.97),
    "Formosa do Rio Preto": (-11.05, -45.19), "Uberaba": (-19.75, -47.93), "Uberlândia": (-18.92, -48.28),
    "Araguari": (-18.65, -48.19), "Frutal": (-20.02, -48.94), "Presidente Prudente": (-22.12, -51.39),
    "Assis": (-22.66, -50.41), "Ourinhos": (-22.98, -49.87), "Marília": (-22.21, -49.95),
    "Londrina": (-23.31, -51.16), "Maringá": (-23.42, -51.94), "Cornélio Procópio": (-23.18, -50.65),
    "Apucarana": (-23.55, -51.46), "Dourados": (-22.22, -54.81), "Maracaju": (-21.61, -55.17),
    "Ponta Porã": (-22.54, -55.73), "Naviraí": (-23.06, -54.19), "Barra do Garças": (-15.89, -52.26),
    "Água Boa": (-14.05, -52.16), "Canarana": (-13.55, -52.27), "Querência": (-12.60, -52.18),
}
locais = []
for c in clientes:
    if rng7.random() < 0.1:
        continue  # sem localização: aparece na lista "sem ponto no mapa"
    la, lo = CENTRO[c["cidade"]]
    locais.append((c["codigo"], round(la + rng7.uniform(-0.22, 0.22), 6), round(lo + rng7.uniform(-0.22, 0.22), 6)))
pos = {cod: (la, lo) for cod, la, lo in locais}

PRAGAS = [("Ferrugem asiática", "Fungicida preventivo na próxima aplicação"),
          ("Lagarta-do-cartucho", "Inseticida seletivo e monitoramento semanal"),
          ("Percevejo-marrom", "Aplicação no início do enchimento de grãos"),
          ("Plantas daninhas resistentes", "Rever o pré-emergente na dessecação"),
          ("Carrapato", "Rotação de princípio ativo no rebanho")]
visitas = []  # (codigo, vendedor, semana (0 = esta, -1 = passada), dia 0-4, hora, minutos, tipo, praga, recomendacao, anotacao)
for rid, rnome, uf, cidades, chefe_id, _g, vend in regioes:
    for v in vend:
        carteira = [c for c in clientes if c["vendedor"] == v[0]]
        if not carteira:
            continue
        for semana in (-1, 0):
            for cli in rng7.sample(carteira, min(len(carteira), rng7.randint(4, 7))):
                dia = rng7.randint(0, 4)
                tecnica = rng7.random() < 0.3
                praga, rec = rng7.choice(PRAGAS) if tecnica else (None, None)
                nota = rng7.choice(["Cliente pediu orçamento para a próxima safra", "Conversamos sobre o plantio",
                                    "Mostrei a linha de sementes", "Cliente satisfeito com o último pedido",
                                    "Vai decidir depois da colheita", None])
                visitas.append((cli["codigo"], v[0], semana, dia, rng7.randint(7, 15), rng7.randint(5, 50),
                                "tecnica" if tecnica else "comercial", praga, rec, nota))

w("")
w("-- Fase 7: localização fictícia das fazendas (perto do centro da cidade) e visitas desta semana e da passada")
w("select set_config('crm.interno', 'on', false);")
w("update public.clientes c set latitude = v.lat, longitude = v.lng")
w("from (values")
w(",\n".join(f"  ({q(cod)}, {la}::numeric, {lo}::numeric)" for cod, la, lo in locais))
w(") as v(codigo, lat, lng)")
w("where c.codigo_erp = v.codigo;")
w("select set_config('crm.interno', '', false);")
w("-- dias que já passaram: visita feita (check-in e check-out com GPS); hoje em diante: planejada")
w("insert into public.visitas (cliente_id, usuario_id, planejada_para, tipo, checkin_em, checkin_lat, checkin_lng,")
w("  checkin_precisao_m, checkout_em, checkout_lat, checkout_lng, praga, recomendacao, anotacao)")
w("select c.id, v.usuario::uuid, d.dia, v.tipo,")
w("  case when d.feita then d.ini end, case when d.feita then c.latitude end, case when d.feita then c.longitude end,")
w("  case when d.feita then 12 end, case when d.feita then d.ini + make_interval(mins => 35 + v.minutos) end,")
w("  case when d.feita then c.latitude end, case when d.feita then c.longitude end,")
w("  v.praga, v.recomendacao, v.anotacao")
w("from (values")
w(",\n".join(
    f"  ({q(x[0])}, {q(x[1])}, {x[2]}, {x[3]}, {x[4]}, {x[5]}, {q(x[6])}, {q(x[7])}, {q(x[8])}, {q(x[9])})"
    for x in visitas))
w(") as v(codigo, usuario, semana, dia, hora, minutos, tipo, praga, recomendacao, anotacao)")
w("join public.clientes c on c.codigo_erp = v.codigo")
w("cross join lateral (select (date_trunc('week', current_date) + make_interval(days => 7 * v.semana + v.dia))::date as dia) w")
w("cross join lateral (select w.dia,")
w("  ((w.dia + make_time(v.hora, v.minutos, 0)) at time zone 'America/Sao_Paulo') as ini,")
w("  w.dia < current_date and (v.semana < 0 or v.minutos % 5 <> 0) as feita) d;")
w("")
w("-- Fase 8: conversas fictícias de WhatsApp (clientes de uma vendedora do Oeste Baiano)")
w("""with alvo as (
  select c.id, c.codigo_erp, c.vendedor_id, '55' || substr(regexp_replace(c.telefone, '\\D', '', 'g'), 2) as tel,
         row_number() over (order by c.codigo_erp) as n
  from public.clientes c
  join public.usuarios u on u.id = c.vendedor_id and u.email = 'aline.amostra@example.com'
  where c.telefone is not null
  order by c.codigo_erp
  limit 3
)
select public.whatsapp_registrar_entrada(tel, 'seed-' || codigo_erp || '-1',
  case n when 1 then 'Bom dia! Vocês têm semente de soja para entregar ainda este mês?'
         when 2 then 'Boa tarde, o pedido de adubo já saiu?'
         else 'Pode me mandar a tabela de preços do fungicida?' end,
  'texto', null, now() - make_interval(hours => (n * 5)::int))
from alvo;""")
w("""insert into public.mensagens (conversa_id, direcao, tipo, texto, autor_id, status, wa_id, criada_em)
select cv.id, 'saida', 'texto', 'Bom dia! Temos sim. Quantos sacos o senhor precisa?', c.vendedor_id, 'lida',
       'seed-resp-' || c.codigo_erp, now() - interval '4 hours'
from public.conversas cv join public.clientes c on c.id = cv.cliente_id
where cv.id = (select id from public.conversas order by ultima_mensagem_em desc limit 1);""")

# ---------- Fase 10: limite de crédito e títulos (contas a receber) fictícios (rng próprio) ----------
rng10 = random.Random(20261212)
PERFIL_CREDITO = [("bom", 0.58), ("atrasa", 0.18), ("inadimplente", 0.11), ("estourado", 0.08), ("sem_dados", 0.05)]
limites = []   # (codigo, limite)
titulos = []   # (codigo, documento, emissao_dias, venc_dias, valor, pago_dias | None)
doc = 0
por_cliente = {}
for cod, d, valor in compras:
    por_cliente.setdefault(cod, []).append((d, valor))
for c in clientes:
    perfil = rng10.choices([p for p, _ in PERFIL_CREDITO], weights=[w_ for _, w_ in PERFIL_CREDITO])[0]
    if perfil == "sem_dados":
        continue
    lista = sorted(por_cliente.get(c["codigo"], []), reverse=True)  # mais antiga primeiro (mais dias atrás)
    media = sum(v for _, v in lista) / len(lista) if lista else 20000
    prazo = rng10.choice([30, 60, 90])
    abertos = 0.0
    inadimplente_feito = False
    for i, (d, valor) in enumerate(lista):
        if d > 700:
            continue  # títulos só dos últimos 2 anos
        doc += 1
        venc = d - prazo  # dias atrás (negativo = vence no futuro)
        if venc < 0:
            pago = None  # ainda a vencer
        elif perfil == "inadimplente" and not inadimplente_feito and venc >= 15:
            # o título mais antigo ainda em aberto, vencido há semanas
            pago = None if i >= len(lista) - 3 else venc - rng10.randint(0, 3)
            inadimplente_feito = pago is None
        elif perfil == "atrasa" and rng10.random() < 0.45:
            atraso = rng10.randint(8, 40)
            pago = venc - atraso if venc - atraso >= 0 else None
        else:
            pago = venc + rng10.randint(0, 4)  # pagou até alguns dias antes do vencimento
            pago = min(pago, d)
        if pago is None:
            abertos += valor
        titulos.append((c["codigo"], f"NF-{100000 + doc}", d, venc, valor, pago))
    if perfil == "estourado" and abertos:
        limite = max(1000, round(abertos * rng10.uniform(0.6, 0.9) / 1000) * 1000)
    else:
        limite = round(max(media * rng10.uniform(1.5, 3.0), abertos * 1.3) / 1000) * 1000
    limites.append((c["codigo"], limite))

w("")
w("-- Fase 10: limite de crédito e títulos fictícios (datas relativas a hoje)")
w("update public.clientes c set limite_credito = v.limite")
w("from (values")
w(",\n".join(f"  ({q(cod)}, {lim}::numeric)" for cod, lim in limites))
w(") as v(codigo, limite)")
w("where c.codigo_erp = v.codigo;")
w("insert into public.titulos (cliente_id, documento, emissao, vencimento, valor, pago_em)")
w("select c.id, v.documento, current_date - v.emissao, current_date - v.venc, v.valor, current_date - v.pago")
w("from (values")
w(",\n".join(
    f"  ({q(t[0])}, {q(t[1])}, {t[2]}, {t[3]}, {t[4]:.2f}, {t[5] if t[5] is not None else 'null'}::int)" for t in titulos))
w(") as v(codigo, documento, emissao, venc, valor, pago)")
w("join public.clientes c on c.codigo_erp = v.codigo;")
w("select public.recalcular_credito();")
print("\n".join(out))
