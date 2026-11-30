-- ============================================================================
-- PASSO A PASSO SUPABASE — SQL DE CONFIGURAÇÃO AUTOMÁTICA DO PORTFÓLIO
-- Copie todo este conteúdo, cole no "SQL Editor" do seu painel Supabase e clique em "RUN".
-- ============================================================================

-- 1. Cria a tabela principal que guarda todas as configurações, cores, frases, WhatsApp e Álbuns
CREATE TABLE IF NOT EXISTS public.portfolio_store (
  id TEXT PRIMARY KEY DEFAULT 'main',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Habilita RLS (Row Level Security) com políticas abertas para a API do site ler e atualizar
ALTER TABLE public.portfolio_store ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura publica do portfolio" ON public.portfolio_store;
CREATE POLICY "Leitura publica do portfolio"
  ON public.portfolio_store FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Escrita do portfolio via painel admin" ON public.portfolio_store;
CREATE POLICY "Escrita do portfolio via painel admin"
  ON public.portfolio_store FOR ALL
  USING (true)
  WITH CHECK (true);

-- 3. Cria o Bucket público "portfolio" no Supabase Storage para armazenar as fotos em 4K WebP
INSERT INTO storage.buckets (id, name, public)
VALUES ('portfolio', 'portfolio', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 4. Políticas do Storage para permitir leitura pública das fotos e upload pelo Painel Admin
DROP POLICY IF EXISTS "Fotos publicas para visualizacao" ON storage.objects;
CREATE POLICY "Fotos publicas para visualizacao"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'portfolio');

DROP POLICY IF EXISTS "Upload de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Upload de fotos pelo painel admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'portfolio');

DROP POLICY IF EXISTS "Atualizacao de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Atualizacao de fotos pelo painel admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'portfolio');

DROP POLICY IF EXISTS "Exclusao de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Exclusao de fotos pelo painel admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'portfolio');
