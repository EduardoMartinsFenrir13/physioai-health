-- RASCUNHO NÃO TESTADO: isolamento por organização (Row-Level Security).
-- A API deve executar, por transação:  SELECT set_config('app.org_id', '<uuid>', true);
-- Exemplo para uma tabela; repetir para Patient, Consent, Exercise, MotionSession, ClinicalReview, AuditLog.
ALTER TABLE "MotionSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MotionSession" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "MotionSession"
  USING ("organizationId" = current_setting('app.org_id', true)::uuid)
  WITH CHECK ("organizationId" = current_setting('app.org_id', true)::uuid);
-- A aplicação deve conectar com um papel que NÃO seja dono das tabelas nem superusuário.
