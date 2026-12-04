// Tipos do banco escritos à mão a partir de supabase/migrations.
// Quando houver projeto Supabase ligado, gere de novo com:
//   npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts

/** vendedor = representante, supervisor = equipe de representantes, chefe = gerente regional, gerencia = administração */
export type Perfil = "vendedor" | "supervisor" | "chefe" | "gerencia";
export type StatusCliente = "ativo" | "em_risco" | "inativo";
export type TipoContato = "ligacao" | "visita" | "whatsapp";
export type NivelTarefa = "vendedor" | "supervisor" | "chefe" | "gerencia";
export type StatusTarefa = "aberta" | "concluida" | "escalada";
export type ResultadoContato = "conversou" | "sem_resposta" | "precisa_retornar" | "outro";

type Tabela<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Regiao = {
  id: string;
  nome: string;
  chefe_id: string | null;
  gerente_id: string | null;
  /** região do piloto: a régua só gera tarefas nelas enquanto houver alguma marcada */
  piloto: boolean;
};
export type Usuario = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  regiao_id: string | null;
  /** supervisor do representante (só perfil vendedor) */
  supervisor_id: string | null;
  ativo: boolean;
  criado_em: string;
};
export type Cliente = {
  id: string;
  codigo_erp: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  /** safra principal (também entra em culturas) */
  cultura: string | null;
  /** todas as culturas/atividades, em minúsculas */
  culturas: string[];
  area_ha: number | null;
  cabecas: number | null;
  /** localização da sede/fazenda (importada, marcada ou pega no primeiro check-in) */
  latitude: number | null;
  longitude: number | null;
  telefone: string | null;
  vendedor_id: string | null;
  regiao_id: string;
  ultima_compra: string | null;
  ciclo_dias: number;
  status: StatusCliente;
  /** limite aprovado no ERP (null = não informado) */
  limite_credito: number | null;
  /** calculada pelo banco (recalcular_credito) */
  situacao_credito: SituacaoCredito;
  bom_pagador: boolean;
  credito_atualizado_em: string | null;
  criado_em: string;
  atualizado_em: string;
};
export type Compra = { id: string; cliente_id: string; data: string; valor: number; importada_em: string };
export type Contato = {
  id: string;
  cliente_id: string;
  usuario_id: string;
  tipo: TipoContato;
  data: string;
  resultado: ResultadoContato | null;
  observacao: string | null;
};
export type Tarefa = {
  id: string;
  cliente_id: string;
  responsavel_id: string;
  nivel: NivelTarefa;
  prazo: string;
  status: StatusTarefa;
  origem: "regua" | "manual" | "janela";
  criada_em: string;
  concluida_em: string | null;
  motivo: string | null;
  escalada_de: string | null;
  contato_id: string | null;
  /** tarefas da janela de compra: início da janela, cultura e etapa */
  janela_inicio: string | null;
  janela_cultura: string | null;
  janela_etapa: EtapaSafra | null;
  /** 1 = máxima (bom pagador sumido), 2 = normal, 3 = baixa */
  prioridade: 1 | 2 | 3;
};
export type RegrasRegua = {
  id: number;
  prazo_vendedor_dias: number;
  prazo_chefe_dias: number;
  multiplicador_inativo: number;
  /** mês em que a safra começa (7 = 01/07 a 30/06) */
  inicio_safra_mes: number;
  /** período da retenção: 12 (safra) ou 6 meses */
  periodo_meses: 6 | 12;
  /** dias antes da janela de compra em que a régua cria o recontato (0 = desligado) */
  antecedencia_janela_dias: number;
  /** dias de atraso tolerados antes de contar como inadimplente */
  credito_tolerancia_dias: number;
  /** uso do limite (%) a partir do qual a ficha avisa */
  credito_alerta_pct: number;
  /** % de títulos pagos em dia para ser bom pagador */
  bom_pagador_pct: number;
};

/** Uma linha por região × vendedor (vendedor null = clientes sem vendedor). Ver resumo_carteira() no banco. */
export type ResumoCarteira = {
  regiao_id: string;
  vendedor_id: string | null;
  carteira: number;
  ativos: number;
  em_risco: number;
  inativos: number;
  sem_compra: number;
  base_atual: number;
  retidos_atual: number;
  base_fechado: number;
  retidos_fechado: number;
  receita_em_risco: number;
  em_risco_sem_tarefa: number;
  tarefas_abertas: number;
  tarefas_atrasadas: number;
  tarefas_hoje: number;
  tarefas_escaladas: number;
  pendencia_mais_antiga: string | null;
  concluidas_mes: number;
  escaladas_mes: number;
};

export type PontoEvolucao = { mes: string; clientes: number; em_risco: number; inativos: number };

export type PeriodosRetencao = {
  atual_inicio: string;
  atual_fim: string;
  anterior_inicio: string;
  anterior_fim: string;
  retrasado_inicio: string;
};

export type ResumoRegua = {
  data: string;
  novos_em_risco: number;
  tarefas_novas: number;
  escaladas_para_supervisor?: number;
  escaladas_para_chefe: number;
  escaladas_para_gerencia: number;
  novos_inativos: number;
  tarefas_janela?: number;
  tarefas_bom_pagador?: number;
};
export type ExecucaoRegua = { id: number; data_ref: string; executada_em: string; resumo: ResumoRegua };

export type ResultadoImportacao = {
  clientes_criados: number;
  clientes_atualizados: number;
  clientes_sem_alteracao: number;
  compras_novas: number;
  compras_ignoradas: number;
  clientes_recalculados: number;
  erros: { aba: "clientes" | "compras"; linha: number | null; motivo: string }[];
};

export type CategoriaProduto = "semente" | "defensivo" | "fertilizante" | "nutricao_animal" | "maquinario" | "outro";
export type TipoEtapa = "aberta" | "ganho" | "perdido";
export type MotivoPerda = "preco" | "prazo" | "concorrente" | "credito" | "outro";

export type Produto = {
  id: string;
  codigo_erp: string;
  nome: string;
  categoria: CategoriaProduto;
  unidade: string;
  preco_tabela: number;
  ativo: boolean;
  atualizado_em: string;
};
export type EtapaFunil = { id: string; nome: string; ordem: number; tipo: TipoEtapa; ativa: boolean };
export type Empresa = {
  id: number;
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  endereco: string | null;
  /** data URL PNG/JPEG */
  logo: string | null;
  validade_proposta_dias: number;
  condicoes: string | null;
};
export type Oportunidade = {
  id: string;
  numero: number;
  cliente_id: string;
  vendedor_id: string;
  titulo: string | null;
  safra: string;
  etapa_id: string;
  valor_previsto: number;
  data_prevista: string | null;
  observacao: string | null;
  motivo_perda: MotivoPerda | null;
  obs_perda: string | null;
  criada_em: string;
  atualizada_em: string;
  fechada_em: string | null;
  compra_id: string | null;
  visita_id: string | null;
  /** situação de crédito do cliente quando a oportunidade foi criada */
  credito_situacao: SituacaoCredito | null;
  /** quando o vendedor confirmou que viu o crédito */
  credito_conferido_em: string | null;
};
export type ItemOportunidade = {
  id: string;
  oportunidade_id: string;
  produto_id: string | null;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  desconto_pct: number;
  valor: number;
  ordem: number;
};
export type ResultadoImportacaoProdutos = {
  produtos_criados: number;
  produtos_atualizados: number;
  erros: { aba: "produtos"; linha: number | null; motivo: string }[];
};

export type EtapaSafra = "pre_plantio" | "plantio" | "cobertura" | "colheita" | "seca" | "aguas" | "outra";
export type BaseCultura = "ha" | "cabeca";
export type Cultura = { nome: string; base: BaseCultura; ticket_medio: number; atualizada_em: string };
export type CalendarioSafra = {
  id: string;
  cultura: string;
  /** null = vale para todas as regiões */
  regiao_id: string | null;
  etapa: EtapaSafra;
  mes_inicio: number;
  mes_fim: number;
  /** janela de compra: a régua avisa antes dela */
  compra: boolean;
};
export type PotencialCliente = {
  cliente_id: string;
  potencial: number | null;
  comprado_12m: number;
  share: number | null;
  nao_capturado: number | null;
};
export type JanelaChegando = {
  cliente_id: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  regiao_id: string;
  vendedor_id: string | null;
  status: StatusCliente;
  cultura: string;
  etapa: EtapaSafra;
  inicio: string;
  dias: number;
  potencial: number | null;
  comprado_12m: number | null;
  share: number | null;
  nao_capturado: number | null;
};
export type ResultadoImportacaoPerfil = {
  perfis_atualizados: number;
  erros: { aba: "clientes"; linha: number | null; motivo: string }[];
};
export type TipoVisita = "comercial" | "tecnica";
export type StatusVisita = "planejada" | "em_andamento" | "realizada" | "cancelada";
export type Visita = {
  id: string;
  cliente_id: string;
  usuario_id: string;
  planejada_para: string;
  tipo: TipoVisita;
  status: StatusVisita;
  checkin_em: string | null;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_precisao_m: number | null;
  checkout_em: string | null;
  checkout_lat: number | null;
  checkout_lng: number | null;
  anotacao: string | null;
  praga: string | null;
  recomendacao: string | null;
  produto_id: string | null;
  produto_texto: string | null;
  oportunidade_id: string | null;
  contato_id: string | null;
  criada_em: string;
  atualizada_em: string;
};
export type VisitaFoto = { id: string; visita_id: string; imagem: string; criada_em: string };
export type CategoriaModelo = "utility" | "marketing";
export type FinalidadeModelo = "recompra" | "oferta_safra" | "pos_venda" | "outro";
export type ModeloWhatsApp = {
  id: string;
  nome: string;
  idioma: string;
  categoria: CategoriaModelo;
  finalidade: FinalidadeModelo;
  rotulo: string;
  corpo: string;
  variaveis: string[];
  ativo: boolean;
  atualizado_em: string;
};
export type Conversa = {
  id: string;
  telefone: string;
  cliente_id: string | null;
  responsavel_id: string | null;
  nome_contato: string | null;
  status: "aberta" | "encerrada";
  nao_lidas: number;
  ultima_mensagem_em: string | null;
  ultima_entrada_em: string | null;
  criada_em: string;
};
export type StatusMensagem = "pendente" | "enviada" | "entregue" | "lida" | "falhou" | "recebida";
export type Mensagem = {
  id: string;
  conversa_id: string;
  direcao: "entrada" | "saida" | "nota";
  tipo: "texto" | "modelo" | "midia" | "outro" | "nota";
  texto: string | null;
  modelo_id: string | null;
  autor_id: string | null;
  wa_id: string | null;
  status: StatusMensagem;
  erro: string | null;
  criada_em: string;
};
export type EnvioSugerido = {
  id: string;
  cliente_id: string;
  tarefa_id: string | null;
  modelo_id: string;
  responsavel_id: string;
  motivo: string | null;
  status: "pendente" | "enviado" | "descartado" | "falhou";
  decidido_por: string | null;
  decidido_em: string | null;
  mensagem_id: string | null;
  criado_em: string;
};

export type SituacaoCredito = "sem_dados" | "ok" | "atencao" | "estourado" | "inadimplente";
export type Titulo = {
  id: string;
  cliente_id: string;
  documento: string;
  emissao: string | null;
  vencimento: string;
  valor: number;
  /** vazio = em aberto */
  pago_em: string | null;
  valor_pago: number | null;
  importado_em: string;
};
/** credito_de(): limite, usado, disponível, vencidos e histórico de pagamento */
export type CreditoCliente = {
  cliente_id: string;
  limite: number | null;
  usado: number;
  disponivel: number | null;
  a_vencer: number;
  vencido: number;
  vencidos: number;
  maior_atraso_dias: number | null;
  pagos_24m: number;
  pagos_em_dia_24m: number;
  atraso_medio_dias: number | null;
  ultimo_pagamento: string | null;
  situacao: SituacaoCredito;
  bom_pagador: boolean;
};
export type ResultadoImportacaoCredito = {
  limites_atualizados: number;
  titulos_novos: number;
  titulos_atualizados: number;
  erros: { aba: "clientes" | "titulos"; linha: number | null; motivo: string }[];
};

export type Database = {
  public: {
    Tables: {
      regioes: Tabela<
        Regiao,
        { id?: string; nome: string; chefe_id?: string | null; gerente_id?: string | null; piloto?: boolean }
      >;
      usuarios: Tabela<
        Usuario,
        {
          id: string;
          nome: string;
          email: string;
          perfil: Perfil;
          regiao_id?: string | null;
          supervisor_id?: string | null;
          ativo?: boolean;
        }
      >;
      clientes: Tabela<Cliente, Partial<Cliente> & { codigo_erp: string; nome: string; regiao_id: string }>;
      compras: Tabela<Compra, { cliente_id: string; data: string; valor: number }>;
      contatos: Tabela<
        Contato,
        {
          cliente_id: string;
          usuario_id: string;
          tipo: TipoContato;
          data?: string;
          resultado?: ResultadoContato | null;
          observacao?: string | null;
        }
      >;
      tarefas: Tabela<
        Tarefa,
        Partial<Tarefa> & { cliente_id: string; responsavel_id: string; nivel: NivelTarefa; prazo: string }
      >;
      regras_regua: Tabela<RegrasRegua, Partial<RegrasRegua>>;
      regua_execucoes: Tabela<ExecucaoRegua, never>;
      produtos: Tabela<Produto, Partial<Produto> & { codigo_erp: string; nome: string }>;
      etapas_funil: Tabela<EtapaFunil, Partial<EtapaFunil> & { nome: string; ordem: number }>;
      empresa: Tabela<Empresa, Partial<Empresa>>;
      oportunidades: Tabela<
        Oportunidade,
        Partial<Omit<Oportunidade, "id" | "numero">> & { cliente_id: string; vendedor_id: string; etapa_id: string }
      >;
      itens_oportunidade: Tabela<
        ItemOportunidade,
        Partial<Omit<ItemOportunidade, "id" | "valor">> & {
          oportunidade_id: string;
          descricao: string;
          quantidade: number;
          preco_unitario: number;
        }
      >;
      culturas: Tabela<Cultura, Partial<Cultura> & { nome: string }>;
      calendario_safra: Tabela<
        CalendarioSafra,
        Partial<Omit<CalendarioSafra, "id">> & {
          cultura: string;
          etapa: EtapaSafra;
          mes_inicio: number;
          mes_fim: number;
        }
      >;
      visitas: Tabela<
        Visita,
        Partial<Omit<Visita, "status" | "contato_id" | "criada_em" | "atualizada_em">> & {
          cliente_id: string;
          usuario_id: string;
          status?: "planejada" | "cancelada";
        }
      >;
      visita_fotos: Tabela<VisitaFoto, { id?: string; visita_id: string; imagem: string }>;
      modelos_whatsapp: Tabela<
        ModeloWhatsApp,
        Partial<Omit<ModeloWhatsApp, "id">> & { nome: string; rotulo: string; corpo: string }
      >;
      conversas: Tabela<Conversa, Partial<Omit<Conversa, "id">> & { telefone: string }>;
      mensagens: Tabela<
        Mensagem,
        Partial<Omit<Mensagem, "id">> & { conversa_id: string; direcao: "saida" },
        Partial<Pick<Mensagem, "status" | "wa_id" | "erro">>
      >;
      titulos: Tabela<
        Titulo,
        Partial<Omit<Titulo, "id">> & { cliente_id: string; documento: string; vencimento: string; valor: number }
      >;
      envios_sugeridos: Tabela<
        EnvioSugerido,
        never,
        Partial<Pick<EnvioSugerido, "status" | "decidido_por" | "decidido_em" | "mensagem_id">>
      >;
    };
    Views: {
      potencial_clientes: { Row: PotencialCliente; Relationships: [] };
    };
    Functions: {
      meu_perfil: { Args: Record<string, never>; Returns: Perfil | null };
      minha_regiao: { Args: Record<string, never>; Returns: string | null };
      importar_erp: { Args: { p_clientes: unknown; p_compras: unknown }; Returns: ResultadoImportacao };
      rodar_regua_agora: { Args: Record<string, never>; Returns: ResumoRegua };
      resumo_carteira: { Args: { p_data?: string }; Returns: ResumoCarteira[] };
      evolucao_carteira: { Args: { p_meses?: number; p_regiao?: string; p_data?: string }; Returns: PontoEvolucao[] };
      periodos_retencao: { Args: { p_data?: string }; Returns: PeriodosRetencao[] };
      importar_produtos: { Args: { p_produtos: unknown }; Returns: ResultadoImportacaoProdutos };
      safra_de: { Args: { p_data: string }; Returns: string };
      janelas_chegando: { Args: { p_dias?: number; p_regiao?: string; p_data?: string }; Returns: JanelaChegando[] };
      importar_perfil_agro: { Args: { p_linhas: unknown }; Returns: ResultadoImportacaoPerfil };
      credito_de: { Args: { p_cliente?: string; p_data?: string }; Returns: CreditoCliente[] };
      importar_credito: { Args: { p_limites: unknown; p_titulos: unknown }; Returns: ResultadoImportacaoCredito };
      whatsapp_registrar_entrada: {
        Args: {
          p_telefone: string;
          p_wa_id: string | null;
          p_texto: string | null;
          p_tipo?: string;
          p_nome?: string | null;
          p_quando?: string | null;
        };
        Returns: string | null;
      };
      destinos_transferencia: {
        Args: { p_conversa: string };
        Returns: { id: string; nome: string; perfil: Perfil; atual: boolean }[];
      };
      whatsapp_atualizar_status: {
        Args: { p_wa_id: string; p_status: string; p_erro?: string | null };
        Returns: undefined;
      };
    };
    Enums: {
      perfil: Perfil;
      status_cliente: StatusCliente;
      tipo_contato: TipoContato;
      nivel_tarefa: NivelTarefa;
      status_tarefa: StatusTarefa;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
