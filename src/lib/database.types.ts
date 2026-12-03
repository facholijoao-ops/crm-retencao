// Tipos do banco escritos à mão a partir de supabase/migrations.
// Quando houver projeto Supabase ligado, gere de novo com:
//   npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts

export type Perfil = "vendedor" | "chefe" | "gerencia";
export type StatusCliente = "ativo" | "em_risco" | "inativo";
export type TipoContato = "ligacao" | "visita" | "whatsapp";
export type NivelTarefa = "vendedor" | "chefe" | "gerencia";
export type StatusTarefa = "aberta" | "concluida" | "escalada";
export type ResultadoContato = "conversou" | "sem_resposta" | "precisa_retornar" | "outro";

type Tabela<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Regiao = { id: string; nome: string; chefe_id: string | null; gerente_id: string | null };
export type Usuario = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  regiao_id: string | null;
  ativo: boolean;
  criado_em: string;
};
export type Cliente = {
  id: string;
  codigo_erp: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  cultura: string | null;
  telefone: string | null;
  vendedor_id: string | null;
  regiao_id: string;
  ultima_compra: string | null;
  ciclo_dias: number;
  status: StatusCliente;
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
  origem: "regua" | "manual";
  criada_em: string;
  concluida_em: string | null;
  motivo: string | null;
  escalada_de: string | null;
  contato_id: string | null;
};
export type RegrasRegua = {
  id: number;
  prazo_vendedor_dias: number;
  prazo_chefe_dias: number;
  multiplicador_inativo: number;
};

export type ResumoRegua = {
  data: string;
  novos_em_risco: number;
  tarefas_novas: number;
  escaladas_para_chefe: number;
  escaladas_para_gerencia: number;
  novos_inativos: number;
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

export type Database = {
  public: {
    Tables: {
      regioes: Tabela<Regiao, { id?: string; nome: string; chefe_id?: string | null; gerente_id?: string | null }>;
      usuarios: Tabela<
        Usuario,
        { id: string; nome: string; email: string; perfil: Perfil; regiao_id?: string | null; ativo?: boolean }
      >;
      clientes: Tabela<
        Cliente,
        Partial<Cliente> & { codigo_erp: string; nome: string; regiao_id: string }
      >;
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
      tarefas: Tabela<Tarefa, Partial<Tarefa> & { cliente_id: string; responsavel_id: string; nivel: NivelTarefa; prazo: string }>;
      regras_regua: Tabela<RegrasRegua, Partial<RegrasRegua>>;
      regua_execucoes: Tabela<ExecucaoRegua, never>;
    };
    Views: { [_ in never]: never };
    Functions: {
      meu_perfil: { Args: Record<string, never>; Returns: Perfil | null };
      minha_regiao: { Args: Record<string, never>; Returns: string | null };
      importar_erp: { Args: { p_clientes: unknown; p_compras: unknown }; Returns: ResultadoImportacao };
      rodar_regua_agora: { Args: Record<string, never>; Returns: ResumoRegua };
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
