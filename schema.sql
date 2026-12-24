-- ==============================================================================
-- SCHEMA MULTI-TENANT COMPLETO DO SISTEMA (SUPERDB / POSTGRESQL)
-- Compatível com execução direta no schema do projeto SuperDB (sem prefixo public.)
-- Isolamento obrigatório por company_id em todas as tabelas
-- ==============================================================================

-- ==============================================================================
-- 1. USUÁRIOS, PERFIS, SUB-USUÁRIOS / ATENDENTES E ASSINATURAS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  owner_id TEXT,
  user_id TEXT,
  name TEXT NOT NULL DEFAULT 'Administrador',
  nome TEXT,
  username TEXT,
  usuario TEXT,
  email TEXT,
  password TEXT NOT NULL DEFAULT '',
  senha TEXT,
  role TEXT DEFAULT 'administrador',
  cargo TEXT DEFAULT 'administrador',
  tipo TEXT,
  is_admin BOOLEAN DEFAULT false,
  permissions JSONB DEFAULT '[]'::jsonb,
  status TEXT DEFAULT 'ativo',
  status_sistema TEXT DEFAULT 'ativo',
  status_assinatura TEXT DEFAULT 'ativo',
  plano TEXT DEFAULT 'trial',
  trial_end TIMESTAMPTZ,
  data_expiracao TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS nome TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS usuario TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS senha TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'administrador';
ALTER TABLE users ADD COLUMN IF NOT EXISTS cargo TEXT DEFAULT 'administrador';
ALTER TABLE users ADD COLUMN IF NOT EXISTS tipo TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ativo';
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_sistema TEXT DEFAULT 'ativo';
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_assinatura TEXT DEFAULT 'ativo';
ALTER TABLE users ADD COLUMN IF NOT EXISTS plano TEXT DEFAULT 'trial';
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_end TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS data_expiracao TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_users_company_id ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_users_owner_id ON users(owner_id);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  name TEXT,
  nome TEXT,
  email TEXT,
  password TEXT,
  role TEXT DEFAULT 'gerente',
  status TEXT DEFAULT 'ativo',
  status_sistema TEXT DEFAULT 'ativo',
  status_assinatura TEXT DEFAULT 'trial',
  plano TEXT DEFAULT 'trial',
  trial_end TIMESTAMPTZ,
  data_expiracao TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_profiles_company_id ON profiles(company_id);
CREATE INDEX IF NOT EXISTS idx_profiles_owner_id ON profiles(owner_id);

CREATE TABLE IF NOT EXISTS sub_usuarios (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  usuario_principal_id TEXT NOT NULL,
  empresa_id TEXT,
  nome_completo TEXT NOT NULL,
  login TEXT UNIQUE NOT NULL,
  email TEXT,
  senha_hash TEXT NOT NULL,
  senha TEXT,
  cargo_funcao TEXT DEFAULT 'atendente',
  permissoes JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS senha TEXT;
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sub_usuarios ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_sub_usuarios_company_id ON sub_usuarios(company_id);
CREATE INDEX IF NOT EXISTS idx_sub_usuarios_principal ON sub_usuarios(usuario_principal_id);

CREATE TABLE IF NOT EXISTS atendentes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  usuario_principal_id TEXT,
  empresa_id TEXT,
  nome_completo TEXT,
  nome TEXT,
  name TEXT,
  login TEXT UNIQUE,
  username TEXT,
  email TEXT,
  senha_hash TEXT,
  senha TEXT,
  password TEXT,
  cargo_funcao TEXT DEFAULT 'atendente',
  cargo TEXT DEFAULT 'atendente',
  role TEXT DEFAULT 'atendente',
  permissoes JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb,
  permissions JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'atendente';
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb;
ALTER TABLE atendentes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_atendentes_company_id ON atendentes(company_id);
CREATE INDEX IF NOT EXISTS idx_atendentes_principal ON atendentes(usuario_principal_id);

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  usuario_principal_id TEXT,
  empresa_id TEXT,
  nome_completo TEXT,
  nome TEXT,
  name TEXT,
  login TEXT UNIQUE,
  username TEXT,
  usuario TEXT,
  email TEXT,
  senha_hash TEXT,
  senha TEXT,
  password TEXT,
  cargo_funcao TEXT DEFAULT 'atendente',
  cargo TEXT DEFAULT 'atendente',
  role TEXT DEFAULT 'atendente',
  permissoes JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb,
  permissions JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS usuario TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cargo TEXT DEFAULT 'atendente';
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'atendente';
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '["ver_vendas","registrar_caixa","cadastrar_produtos","ver_relatorios"]'::jsonb;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_usuarios_company_id ON usuarios(company_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_principal ON usuarios(usuario_principal_id);

CREATE TABLE IF NOT EXISTS assinaturas (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  email TEXT,
  status TEXT DEFAULT 'trial',
  plano TEXT DEFAULT 'trial',
  trial_end TIMESTAMPTZ,
  payment_id TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_assinaturas_company_id ON assinaturas(company_id);
CREATE INDEX IF NOT EXISTS idx_assinaturas_user_id ON assinaturas(user_id);

-- ==============================================================================
-- 2. EMPRESA E CONFIGURAÇÕES DA EMPRESA
-- ==============================================================================

CREATE TABLE IF NOT EXISTS company_profile (
  id TEXT,
  user_id TEXT PRIMARY KEY,
  company_id TEXT,
  owner_id TEXT,
  name TEXT,
  nome TEXT,
  nome_fantasia TEXT,
  trading_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  telefone TEXT,
  cep TEXT,
  address TEXT,
  logradouro TEXT,
  number TEXT,
  numero TEXT,
  neighborhood TEXT,
  bairro TEXT,
  city TEXT,
  cidade TEXT,
  state TEXT,
  uf TEXT,
  cnpj_cpf TEXT,
  cnpj TEXT,
  logo TEXT,
  logo_url TEXT,
  pix_key TEXT,
  business_hours JSONB,
  cash_closing_reminder_enabled BOOLEAN DEFAULT false,
  cash_closing_reminder_time TEXT,
  cash_closing_reminder_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS nome TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS nome_fantasia TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS telefone TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS logradouro TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS numero TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS bairro TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS cidade TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS uf TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS cnpj TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS pix_key TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS business_hours JSONB;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS cash_closing_reminder_enabled BOOLEAN DEFAULT false;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS cash_closing_reminder_time TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS cash_closing_reminder_message TEXT;
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE company_profile ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_company_profile_company_id ON company_profile(company_id);

CREATE TABLE IF NOT EXISTS empresa_config (
  id TEXT,
  user_id TEXT PRIMARY KEY,
  company_id TEXT,
  owner_id TEXT,
  nome TEXT,
  trading_name TEXT,
  logo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE empresa_config ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE empresa_config ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE empresa_config ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE empresa_config ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE empresa_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_empresa_config_company_id ON empresa_config(company_id);

-- ==============================================================================
-- 3. CONTROLE DE CAIXA (STATUS, SESSÕES, HISTÓRICO E FLUXO)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS caixa_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  date TEXT NOT NULL DEFAULT CURRENT_DATE::text,
  status TEXT NOT NULL DEFAULT 'FECHADO' CHECK (status IN ('ABERTO', 'FECHADO', 'aberto', 'fechado')),
  aberto BOOLEAN DEFAULT false,
  data_abertura TIMESTAMPTZ,
  data_fechamento TIMESTAMPTZ,
  opened_at TIMESTAMPTZ DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  valor_fechamento NUMERIC(12,2),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid();
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS date TEXT DEFAULT CURRENT_DATE::text;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS aberto BOOLEAN DEFAULT false;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS data_abertura TIMESTAMPTZ;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS data_fechamento TIMESTAMPTZ;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS valor_abertura NUMERIC(12,2) DEFAULT 0;
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS valor_fechamento NUMERIC(12,2);
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE caixa_status ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_caixa_status_company_id ON caixa_status(company_id);
CREATE INDEX IF NOT EXISTS idx_caixa_status_user_id ON caixa_status(user_id);
CREATE INDEX IF NOT EXISTS idx_caixa_status_opened_at ON caixa_status(opened_at DESC);

CREATE TABLE IF NOT EXISTS sessoes_caixa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT,
  empresa_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  aberto_por_usuario_id TEXT,
  operador TEXT DEFAULT 'Operador',
  usuario TEXT,
  status TEXT NOT NULL DEFAULT 'aberto',
  situacao TEXT,
  aberto BOOLEAN DEFAULT true,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  valor_inicial NUMERIC(12,2) DEFAULT 0,
  fundo_troco NUMERIC(12,2) DEFAULT 0,
  data_abertura TIMESTAMPTZ DEFAULT NOW(),
  data_fechamento TIMESTAMPTZ,
  fechado_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS aberto_por_usuario_id TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS operador TEXT DEFAULT 'Operador';
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS usuario TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS situacao TEXT;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS aberto BOOLEAN DEFAULT true;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS valor_abertura NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS valor_inicial NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS fundo_troco NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS data_abertura TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS data_fechamento TIMESTAMPTZ;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS fechado_em TIMESTAMPTZ;
ALTER TABLE sessoes_caixa ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_sessoes_caixa_company_id ON sessoes_caixa(company_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_caixa_empresa ON sessoes_caixa(empresa_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_caixa_status ON sessoes_caixa(status);
CREATE INDEX IF NOT EXISTS idx_sessoes_caixa_abertura ON sessoes_caixa(data_abertura DESC);

CREATE TABLE IF NOT EXISTS historico_caixas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  usuario_id TEXT,
  empresa_id TEXT,
  status TEXT DEFAULT 'fechado',
  data_abertura TIMESTAMPTZ,
  data_fechamento TIMESTAMPTZ DEFAULT NOW(),
  total_vendas NUMERIC(12,2) DEFAULT 0,
  total_despesas NUMERIC(12,2) DEFAULT 0,
  saldo_final NUMERIC(12,2) DEFAULT 0,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  dados_completos_json JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS usuario_id TEXT;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'fechado';
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS data_abertura TIMESTAMPTZ;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS valor_abertura NUMERIC(12,2) DEFAULT 0;
ALTER TABLE historico_caixas ADD COLUMN IF NOT EXISTS dados_completos_json JSONB;

CREATE INDEX IF NOT EXISTS idx_historico_caixas_company_id ON historico_caixas(company_id);
CREATE INDEX IF NOT EXISTS idx_historico_caixas_empresa ON historico_caixas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_historico_caixas_fechamento ON historico_caixas(data_fechamento DESC);

CREATE TABLE IF NOT EXISTS fluxo_caixa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  empresa_id TEXT,
  data TEXT NOT NULL,
  data_abertura TIMESTAMPTZ,
  data_fechamento TIMESTAMPTZ,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  operador TEXT,
  status TEXT DEFAULT 'aberto',
  session_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, data)
);

ALTER TABLE fluxo_caixa ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE fluxo_caixa ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE fluxo_caixa ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE fluxo_caixa ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_fluxo_caixa_company_id ON fluxo_caixa(company_id);

CREATE TABLE IF NOT EXISTS fluxo_caixas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  empresa_id TEXT,
  data TEXT NOT NULL,
  data_abertura TIMESTAMPTZ,
  data_fechamento TIMESTAMPTZ,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  operador TEXT,
  status TEXT DEFAULT 'aberto',
  session_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, data)
);

ALTER TABLE fluxo_caixas ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE fluxo_caixas ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE fluxo_caixas ADD COLUMN IF NOT EXISTS empresa_id TEXT;
ALTER TABLE fluxo_caixas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_fluxo_caixas_company_id ON fluxo_caixas(company_id);

-- ==============================================================================
-- 4. VENDAS, ORÇAMENTOS, TRANSAÇÕES PDV E CLIENTES
-- ==============================================================================

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  client_name TEXT NOT NULL DEFAULT '',
  client_phone TEXT DEFAULT '',
  items JSONB DEFAULT '[]'::jsonb,
  use_motoboy BOOLEAN DEFAULT false,
  motoboy_cost NUMERIC(12,2) DEFAULT 0,
  delivery_address TEXT,
  discount NUMERIC(12,2) DEFAULT 0,
  down_payment NUMERIC(12,2) DEFAULT 0,
  operation_cost NUMERIC(12,2) DEFAULT 0,
  cost_items JSONB DEFAULT '[]'::jsonb,
  total_value NUMERIC(12,2) DEFAULT 0,
  balance_due NUMERIC(12,2) DEFAULT 0,
  net_profit NUMERIC(12,2) DEFAULT 0,
  client_image TEXT,
  payment_method TEXT DEFAULT 'dinheiro',
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_budget BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE sales ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT '';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS client_phone TEXT DEFAULT '';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS use_motoboy BOOLEAN DEFAULT false;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS motoboy_cost NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS discount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS operation_cost NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cost_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS total_value NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS balance_due NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS net_profit NUMERIC(12,2) DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS client_image TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'dinheiro';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sales ADD COLUMN IF NOT EXISTS is_budget BOOLEAN DEFAULT false;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sales ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_sales_company_id ON sales(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_user_id ON sales(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_is_budget ON sales(is_budget);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date DESC);

CREATE TABLE IF NOT EXISTS vendas (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  company_id TEXT,
  owner_id TEXT,
  total NUMERIC(12,2) DEFAULT 0,
  valor_motoboy NUMERIC(12,2) DEFAULT 0,
  endereco_entrega TEXT,
  data_criacao TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE vendas ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE vendas ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE vendas ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_vendas_company_id ON vendas(company_id);

CREATE TABLE IF NOT EXISTS transacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT,
  empresa_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  sessao_caixa_id UUID,
  atendente_id TEXT,
  cliente_nome TEXT DEFAULT 'Consumidor Final',
  cliente_documento TEXT,
  tipo TEXT DEFAULT 'venda',
  forma_pagamento TEXT DEFAULT 'dinheiro',
  valor_total NUMERIC(12,2) DEFAULT 0,
  desconto NUMERIC(12,2) DEFAULT 0,
  valor_liquido NUMERIC(12,2) DEFAULT 0,
  percentual_comissao NUMERIC(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE transacoes ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE transacoes ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE transacoes ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_transacoes_company_id ON transacoes(company_id);
CREATE INDEX IF NOT EXISTS idx_transacoes_empresa_id ON transacoes(empresa_id);

CREATE TABLE IF NOT EXISTS itens_transacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT,
  transacao_id UUID REFERENCES transacoes(id) ON DELETE CASCADE,
  descricao TEXT NOT NULL,
  quantidade NUMERIC(12,3) DEFAULT 1,
  preco_unitario NUMERIC(12,2) DEFAULT 0,
  custo_unitario NUMERIC(12,2) DEFAULT 0,
  subtotal NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE itens_transacao ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE itens_transacao ADD COLUMN IF NOT EXISTS user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_itens_transacao_company_id ON itens_transacao(company_id);
CREATE INDEX IF NOT EXISTS idx_itens_transacao_user_id ON itens_transacao(user_id);

CREATE TABLE IF NOT EXISTS clientes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  name TEXT,
  nome TEXT,
  phone TEXT,
  telefone TEXT,
  email TEXT,
  cpf_cnpj TEXT,
  cep TEXT,
  address TEXT,
  endereco TEXT,
  number TEXT,
  numero TEXT,
  neighborhood TEXT,
  bairro TEXT,
  city TEXT,
  cidade TEXT,
  state TEXT,
  estado TEXT,
  notes TEXT,
  observacoes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_clientes_company_id ON clientes(company_id);
CREATE INDEX IF NOT EXISTS idx_clientes_user_id ON clientes(user_id);

-- ==============================================================================
-- 5. DESPESAS, CONTAS MENSAIS E METAS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  description TEXT NOT NULL DEFAULT '',
  descricao TEXT,
  value NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount NUMERIC(12,2),
  valor NUMERIC(12,2),
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  category TEXT NOT NULL DEFAULT 'Geral',
  categoria TEXT,
  payment_method TEXT,
  tipo_gasto TEXT DEFAULT 'operacional_comprovante',
  itens_detalhados JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE expenses ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS descricao TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS valor NUMERIC(12,2);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS categoria TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS tipo_gasto TEXT DEFAULT 'operacional_comprovante';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS itens_detalhados JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_expenses_company_id ON expenses(company_id);
CREATE INDEX IF NOT EXISTS idx_expenses_user_id ON expenses(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC);

CREATE TABLE IF NOT EXISTS gastos_mensais (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  name TEXT,
  description TEXT,
  value NUMERIC(12,2) DEFAULT 0,
  category TEXT,
  due_date TEXT,
  "dueDate" TEXT,
  observation TEXT,
  nome TEXT,
  descricao TEXT,
  valor NUMERIC(12,2) DEFAULT 0,
  categoria TEXT,
  vencimento TEXT,
  observacao TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE gastos_mensais ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE gastos_mensais ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE gastos_mensais ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_gastos_mensais_company_id ON gastos_mensais(company_id);
CREATE INDEX IF NOT EXISTS idx_gastos_mensais_user_id ON gastos_mensais(user_id);

CREATE TABLE IF NOT EXISTS goals (
  user_id TEXT PRIMARY KEY,
  company_id TEXT,
  owner_id TEXT,
  goal_value NUMERIC(12,2) DEFAULT 0,
  goal_type TEXT DEFAULT 'daily',
  notified_goal_value NUMERIC(12,2) DEFAULT -1,
  notified_goal_date TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE goals ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_goals_company_id ON goals(company_id);

-- ==============================================================================
-- 6. PRODUTOS E VENDAS RÁPIDAS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS produtos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  description TEXT,
  name TEXT,
  cost_price NUMERIC(12,2) DEFAULT 0,
  "costPrice" NUMERIC(12,2) DEFAULT 0,
  sale_price NUMERIC(12,2) DEFAULT 0,
  "salePrice" NUMERIC(12,2) DEFAULT 0,
  profit NUMERIC(12,2) DEFAULT 0,
  min_stock INTEGER DEFAULT 0,
  "minStock" INTEGER DEFAULT 0,
  current_stock INTEGER DEFAULT 0,
  "currentStock" INTEGER DEFAULT 0,
  nome TEXT,
  descricao TEXT,
  preco_custo NUMERIC(12,2) DEFAULT 0,
  preco_venda NUMERIC(12,2) DEFAULT 0,
  valor_custo NUMERIC(12,2) DEFAULT 0,
  valor_venda NUMERIC(12,2) DEFAULT 0,
  estoque_minimo INTEGER DEFAULT 0,
  estoque_atual INTEGER DEFAULT 0,
  lucro NUMERIC(12,2) DEFAULT 0,
  image TEXT,
  unidade TEXT DEFAULT 'un',
  categoria TEXT DEFAULT 'Geral',
  status TEXT DEFAULT 'ativo',
  is_draft BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE produtos ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS image TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS unidade TEXT DEFAULT 'un';
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS categoria TEXT DEFAULT 'Geral';
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ativo';
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS is_draft BOOLEAN DEFAULT false;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_produtos_company_id ON produtos(company_id);
CREATE INDEX IF NOT EXISTS idx_produtos_user_id ON produtos(user_id);

CREATE TABLE IF NOT EXISTS quick_sales (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  description TEXT NOT NULL,
  price NUMERIC(12,2) DEFAULT 0,
  cost NUMERIC(12,2) DEFAULT 0,
  gradient TEXT DEFAULT 'from-purple-600 via-fuchsia-600 to-pink-500',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE quick_sales ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE quick_sales ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_quick_sales_company_id ON quick_sales(company_id);
CREATE INDEX IF NOT EXISTS idx_quick_sales_user_id ON quick_sales(user_id);

CREATE TABLE IF NOT EXISTS vendas_rapidas_itens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  description TEXT,
  descricao TEXT,
  price NUMERIC(12,2) DEFAULT 0,
  preco NUMERIC(12,2) DEFAULT 0,
  cost NUMERIC(12,2) DEFAULT 0,
  custo NUMERIC(12,2) DEFAULT 0,
  gradient TEXT DEFAULT 'from-purple-600 via-fuchsia-600 to-pink-500',
  cor TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE vendas_rapidas_itens ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE vendas_rapidas_itens ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_vendas_rapidas_itens_company_id ON vendas_rapidas_itens(company_id);
CREATE INDEX IF NOT EXISTS idx_vendas_rapidas_itens_user_id ON vendas_rapidas_itens(user_id);

-- ==============================================================================
-- 7. BACKUPS, CONFIGURAÇÕES, AUDITORIA E SUPORTE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS meus_dados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  titulo TEXT NOT NULL,
  descricao TEXT,
  valor NUMERIC(14,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE meus_dados ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE meus_dados ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_meus_dados_company_id ON meus_dados(company_id);
CREATE INDEX IF NOT EXISTS idx_meus_dados_user_id ON meus_dados(user_id);

CREATE TABLE IF NOT EXISTS configuracoes_sistema (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT,
  company_id TEXT,
  owner_id TEXT,
  chave TEXT,
  valor JSONB,
  versao TEXT DEFAULT 'ativa',
  status TEXT DEFAULT 'ativa',
  versao_timestamp BIGINT,
  applied_by TEXT,
  applied_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  dados_estrutura JSONB
);

ALTER TABLE configuracoes_sistema ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE configuracoes_sistema ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_configuracoes_sistema_company_id ON configuracoes_sistema(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_config_sistema_user_chave ON configuracoes_sistema(user_id, chave) WHERE user_id IS NOT NULL AND chave IS NOT NULL;

CREATE TABLE IF NOT EXISTS auditoria_exclusoes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id TEXT,
  user_id TEXT,
  owner_id TEXT,
  entity_type TEXT DEFAULT 'sale',
  entity_id TEXT,
  description TEXT,
  deleted_by TEXT,
  deleted_by_role TEXT,
  payload JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auditoria_exclusoes_company_id ON auditoria_exclusoes(company_id);

CREATE TABLE IF NOT EXISTS configuracoes_suporte (
  id TEXT PRIMARY KEY DEFAULT 'default',
  company_id TEXT,
  horario_inicio TEXT DEFAULT '09:00',
  horario_fim TEXT DEFAULT '19:00',
  mensagem_fechado TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE configuracoes_suporte ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE configuracoes_suporte ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE configuracoes_suporte ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_configuracoes_suporte_company_id ON configuracoes_suporte(company_id);
CREATE INDEX IF NOT EXISTS idx_configuracoes_suporte_user_id ON configuracoes_suporte(user_id);

CREATE TABLE IF NOT EXISTS support_feedbacks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  user_name TEXT,
  audio_url TEXT,
  message TEXT,
  resposta_admin TEXT,
  respondido_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE support_feedbacks ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE support_feedbacks ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_support_feedbacks_company_id ON support_feedbacks(company_id);

-- ==============================================================================
-- 8. ORÇAMENTOS, MATERIAIS, SUPORTE, FILA DE ARTES E LEMBRETES
-- ==============================================================================

CREATE TABLE IF NOT EXISTS orcamentos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  client_name TEXT NOT NULL,
  client_phone TEXT,
  notes TEXT,
  origin TEXT DEFAULT 'Orçamentos e Medidas',
  items JSONB DEFAULT '[]'::jsonb,
  total_amount NUMERIC(12,2) DEFAULT 0,
  card_total NUMERIC(12,2) DEFAULT 0,
  installments INTEGER DEFAULT 1,
  down_payment NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orcamentos_company_id ON orcamentos(company_id);
CREATE INDEX IF NOT EXISTS idx_orcamentos_user_id ON orcamentos(user_id);

CREATE TABLE IF NOT EXISTS orcamento_materiais (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  name TEXT NOT NULL,
  price_per_m2 NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orcamento_materiais_company_id ON orcamento_materiais(company_id);
CREATE INDEX IF NOT EXISTS idx_orcamento_materiais_user_id ON orcamento_materiais(user_id);

CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT,
  company_id TEXT,
  owner_id TEXT,
  company_name TEXT,
  user_name TEXT,
  user_email TEXT,
  subject TEXT,
  message TEXT,
  format TEXT DEFAULT 'text',
  audio_url TEXT,
  image_url TEXT,
  media_url TEXT,
  status TEXT DEFAULT 'pending',
  admin_reply TEXT,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_company_id ON support_messages(company_id);
CREATE INDEX IF NOT EXISTS idx_support_messages_user_id ON support_messages(user_id);

CREATE TABLE IF NOT EXISTS artes_fila (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  cliente TEXT,
  cliente_nome TEXT,
  servico TEXT,
  descricao TEXT,
  observacao TEXT,
  horario_aviso TIMESTAMPTZ DEFAULT NOW(),
  status TEXT DEFAULT 'pendente',
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_artes_fila_company_id ON artes_fila(company_id);
CREATE INDEX IF NOT EXISTS idx_artes_fila_user_id ON artes_fila(user_id);

CREATE TABLE IF NOT EXISTS lembretes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  owner_id TEXT,
  titulo TEXT NOT NULL,
  data TEXT NOT NULL,
  horario TEXT DEFAULT '09:00',
  repeticao TEXT DEFAULT 'unico',
  ativo BOOLEAN DEFAULT true,
  ultimo_disparo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lembretes_company_id ON lembretes(company_id);
CREATE INDEX IF NOT EXISTS idx_lembretes_user_id ON lembretes(user_id);

-- Sessões ativas por login/conta (Aparelhos Online Agora — isolado estritamente por user_id)
CREATE TABLE IF NOT EXISTS sessoes_ativas (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  email TEXT,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  location TEXT DEFAULT 'Localização não identificada',
  logged_in_at TIMESTAMPTZ DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  force_logout BOOLEAN DEFAULT false,
  UNIQUE (user_id, device_id)
);

ALTER TABLE sessoes_ativas ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE sessoes_ativas ADD COLUMN IF NOT EXISTS location TEXT DEFAULT 'Localização não identificada';
ALTER TABLE sessoes_ativas ADD COLUMN IF NOT EXISTS logged_in_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sessoes_ativas ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sessoes_ativas ADD COLUMN IF NOT EXISTS force_logout BOOLEAN DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sessoes_ativas_user_device ON sessoes_ativas(user_id, device_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_ativas_user_id ON sessoes_ativas(user_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_ativas_last_seen ON sessoes_ativas(last_seen_at DESC);

-- ==============================================================================
-- 9. ROW LEVEL SECURITY (RLS) ESTRITO POR USUÁRIO (auth.uid()::text = user_id)
-- ==============================================================================

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'users', 'profiles', 'sub_usuarios', 'atendentes', 'usuarios', 'assinaturas',
    'company_profile', 'empresa_config', 'caixa_status', 'sessoes_caixa',
    'historico_caixas', 'fluxo_caixa', 'fluxo_caixas', 'sales', 'vendas',
    'transacoes', 'itens_transacao', 'clientes', 'expenses', 'gastos_mensais',
    'goals', 'produtos', 'quick_sales', 'vendas_rapidas_itens', 'meus_dados',
    'configuracoes_sistema', 'auditoria_exclusoes', 'configuracoes_suporte',
    'support_feedbacks', 'orcamentos', 'orcamento_materiais', 'support_messages',
    'artes_fila', 'lembretes', 'sessoes_ativas'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id TEXT;', tbl);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);

    -- Remove políticas permissivas antigas
    EXECUTE format('DROP POLICY IF EXISTS "Allow all access on %I" ON %I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Allow authenticated and service_role on %I" ON %I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Allow anon access on %I" ON %I;', tbl, tbl);

    -- Remove políticas estritas anteriores para reexecução idempotente
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_own" ON %I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_own" ON %I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_own" ON %I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_own" ON %I;', tbl, tbl);

    -- Políticas de isolamento por user_id
    EXECUTE format(
      'CREATE POLICY "%s_select_own" ON %I FOR SELECT TO authenticated USING (auth.uid()::text = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_insert_own" ON %I FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_update_own" ON %I FOR UPDATE TO authenticated USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_delete_own" ON %I FOR DELETE TO authenticated USING (auth.uid()::text = user_id);',
      tbl, tbl
    );
  END LOOP;
END $$;
