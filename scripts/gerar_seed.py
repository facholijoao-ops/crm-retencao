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
print("\n".join(out))
