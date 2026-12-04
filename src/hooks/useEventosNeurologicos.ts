import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export const NEURO_EVENT_TITLE_PREFIX = 'Evento neurológico - ';
const NEURO_EVENT_LOCAL_PREFIX = 'Info IA - ';

export interface EventoNeurologico {
  id: string;
  tipo: string;
  nota: string;
  criadoEm: string;
}

const getMarcador = (internacaoId?: string, leitoId?: string) =>
  `${NEURO_EVENT_LOCAL_PREFIX}${internacaoId ? `Internação ${internacaoId}` : `Leito ${leitoId ?? ''}`}`;

const formatarData = (iso: string): string => {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '--';
  return `${data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ${data.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

export function useEventosNeurologicos(internacaoId?: string, leitoId?: string) {
  const marcador = getMarcador(internacaoId, leitoId);

  return useQuery<EventoNeurologico[]>({
    queryKey: ['eventos_neurologicos', marcador],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('calendario_eventos')
        .select('id, titulo, descricao, data_hora_inicio')
        .eq('local', marcador)
        .order('data_hora_inicio', { ascending: false })
        .limit(50);

      if (error) throw error;

      return (data ?? []).map((row: any) => ({
        id: String(row.id),
        tipo: String(row.titulo ?? '').slice(NEURO_EVENT_TITLE_PREFIX.length) || 'Evento',
        nota: row.descricao ?? '',
        criadoEm: formatarData(row.data_hora_inicio),
      }));
    },
    enabled: Boolean(internacaoId || leitoId),
    retry: 1,
  });
}

export async function registrarEventoNeurologico(params: {
  internacaoId?: string | undefined;
  leitoId?: string | undefined;
  tipo: string;
  nota: string;
}) {
  const agora = new Date().toISOString();

  // Não existe tabela própria de eventos neurológicos no banco. O calendário é
  // usado como armazenamento e o marcador em `local` isola esses registros da agenda.
  const { error } = await supabase.from('calendario_eventos').insert({
    titulo: `${NEURO_EVENT_TITLE_PREFIX}${params.tipo.trim()}`,
    tipo: 'consulta',
    descricao: params.nota.trim() || null,
    data_hora_inicio: agora,
    data_hora_fim: agora,
    local: getMarcador(params.internacaoId, params.leitoId),
  });

  if (error) throw error;
}
