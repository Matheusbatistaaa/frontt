import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { moodMeta } from '../config/mockData';
import { COLORS } from '../config/colors';

export type PeriodoEmocoes = 'dia' | 'semana';

export interface EmocaoResumo {
  emocao: string;
  label: string;
  cor: string;
  total: number;
}

const HORAS_POR_PERIODO: Record<PeriodoEmocoes, number> = {
  dia: 24,
  semana: 24 * 7,
};

export function useResumoEmocoes(internacaoId?: string, periodo: PeriodoEmocoes = 'dia') {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!internacaoId) return;

    const channel = supabase
      .channel(`resumo_emocoes_${internacaoId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'expressoes_faciais',
          filter: `internacao_id=eq.${internacaoId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['resumo_emocoes', internacaoId] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [internacaoId, queryClient]);

  const query = useQuery({
    queryKey: ['resumo_emocoes', internacaoId, periodo],
    queryFn: async () => {
      if (!internacaoId) return [];

      const desde = new Date(
        Date.now() - HORAS_POR_PERIODO[periodo] * 60 * 60 * 1000
      ).toISOString();

      const { data, error } = await supabase
        .from('expressoes_faciais')
        .select('emocao, timestamp')
        .eq('internacao_id', internacaoId)
        .gte('timestamp', desde)
        .order('timestamp', { ascending: false })
        .limit(5000);

      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(internacaoId),
    retry: 1,
  });

  const resumo = useMemo<EmocaoResumo[]>(() => {
    const contagem = new Map<string, number>();

    for (const row of query.data ?? []) {
      const emocao = String(row.emocao ?? 'neutro');
      contagem.set(emocao, (contagem.get(emocao) ?? 0) + 1);
    }

    return [...contagem.entries()]
      .map(([emocao, total]) => ({
        emocao,
        label: moodMeta[emocao]?.label ?? emocao,
        cor: moodMeta[emocao]?.color ?? COLORS.orange,
        total,
      }))
      .sort((a, b) => b.total - a.total);
  }, [query.data]);

  return { ...query, resumo };
}
