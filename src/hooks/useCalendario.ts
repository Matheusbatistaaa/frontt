import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { EventoCalendario } from '../modules/calendario/calendario.types';
import { NEURO_EVENT_TITLE_PREFIX } from './useEventosNeurologicos';

export function useCalendario() {
  return useQuery<EventoCalendario[]>({
    queryKey: ['calendario_eventos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('calendario_eventos')
        .select('*');

      if (error) {
        console.error('[useCalendario] Supabase error:', error);
        throw error;
      }

      // Eventos neurológicos usam a mesma tabela como armazenamento, mas não são agenda.
      return (data ?? [])
        .filter((row: any) => !String(row.titulo ?? '').startsWith(NEURO_EVENT_TITLE_PREFIX))
        .map((row: any) => {
          const rawDate = row.data_hora_inicio || row.data_inicio || row.criado_em || "";

          let dataStr = "";
          let horaStr = "";

          if (typeof rawDate === "string" && rawDate.includes("T")) {
            const [dPart, tPart] = rawDate.split("T");
            dataStr = dPart || "";
            horaStr = (tPart || "").slice(0, 5);
          } else if (rawDate) {
            const inicio = new Date(rawDate);
            if (!isNaN(inicio.getTime())) {
              const y = inicio.getFullYear();
              const m = String(inicio.getMonth() + 1).padStart(2, "0");
              const d = String(inicio.getDate()).padStart(2, "0");
              dataStr = `${y}-${m}-${d}`;
              horaStr = inicio.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            }
          }

          return {
            id: String(row.id),
            data: dataStr || row.data || new Date().toISOString().slice(0, 10),
            hora: horaStr || row.hora || "08:00",
            tipo: row.tipo || "consulta",
            titulo: row.titulo || "Evento",
            descricao: row.descricao || "",
            dataHoraFim: row.data_hora_fim,
          };
        });
    },
    retry: 1,
  });
}
