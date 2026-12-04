-- ============================================================
-- Histórico de emoções para demonstração
--
-- Cada paciente tem quantidade própria de detecções (40 a 130)
-- e uma mistura de emoções diferente, para os gráficos não ficarem
-- parecidos entre leitos.
--
-- Reexecutável: apaga apenas as linhas criadas por este script
-- (processado_por = 'seed_demo_emocoes'), preservando o restante.
--
-- Para incluir um paciente novo, adicione uma linha no bloco
-- `config` abaixo (internacao_id, quantidade, emoção primária,
-- emoção secundária).
-- ============================================================

begin;

delete from public.expressoes_faciais
where processado_por = 'seed_demo_emocoes';

with config (internacao_id, quantidade, primaria, secundaria) as (
  values
    (1,  72,  'neutro',   'enjoo'),
    (2,  55,  'dor',      'medo'),
    (3,  120, 'sono',     'enjoo'),
    (4,  88,  'enjoo',    'tristeza'),
    (5,  40,  'medo',     'neutro'),
    (6,  65,  'tristeza', 'sono'),
    (7,  100, 'dor',      'enjoo'),
    (8,  48,  'sono',     'dor'),
    (41, 130, 'neutro',   'sono'),
    (43, 58,  'dor',      'enjoo'),
    (44, 75,  'sono',     'tristeza'),
    (45, 95,  'enjoo',    'neutro'),
    (46, 62,  'medo',     'sono'),
    (47, 110, 'tristeza', 'enjoo'),
    (48, 45,  'dor',      'neutro'),
    (52, 85,  'sono',     'medo')
),
alvos as (
  select i.id as internacao_id,
         c.quantidade,
         c.primaria,
         c.secundaria
  from public.internacoes i
  join config c on c.internacao_id = i.id
  where i.ativo = true
),
gerado as (
  select a.internacao_id,
         a.primaria,
         a.secundaria,
         now() - (random() * interval '7 days') as ts
  from alvos a
  cross join generate_series(1, a.quantidade)
)
insert into public.expressoes_faciais
  (internacao_id, emocao, confianca, timestamp, processado_por)
select
  g.internacao_id,
  case
    -- Período noturno: sono/dormindo com mais peso
    when extract(hour from g.ts) >= 22 or extract(hour from g.ts) < 6 then
      (array[
        g.primaria, g.primaria,
        'dormindo', 'dormindo', 'dormindo', 'sono', 'sono', g.secundaria, 'neutro'
      ])[1 + floor(random() * 9)::int]
    -- Período diurno: emoção primária do paciente com mais peso
    else
      (array[
        g.primaria, g.primaria, g.primaria, g.primaria, g.primaria,
        g.secundaria, g.secundaria, 'neutro', 'neutro', 'enjoo'
      ])[1 + floor(random() * 10)::int]
  end,
  (70 + floor(random() * 27))::int,
  g.ts::timestamp,
  'seed_demo_emocoes'
from gerado g;

commit;
