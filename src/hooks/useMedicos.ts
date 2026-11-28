import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import type { Doctor } from "../types";
import { doctors as mockDoctors } from "../config/mockData";

export function useMedicos() {
  return useQuery<Doctor[]>({
    queryKey: ["medicos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("usuarios")
        .select(`
          id,
          nome,
          especialidade,
          crm_coren,
          role,
          ativo,
          internacoes(id, ativo)
        `)
        .eq("role", "medico")
        .eq("ativo", true)
        .order("nome", { ascending: true });

      if (error) {
        console.warn("[useMedicos] Erro ao buscar médicos:", error);
        return mockDoctors;
      }

      if (!data || data.length === 0) {
        return mockDoctors;
      }

      return data.map((row: any, index: number) => {
        const internacoes = Array.isArray(row.internacoes) ? row.internacoes : [];
        const turnosDisponiveis: Doctor["turno"][] = ["manhã", "tarde", "noite"];
        const turno = turnosDisponiveis[index % turnosDisponiveis.length]!;

        const horarios = {
          manhã: { inicio: "07:00", fim: "13:00" },
          tarde: { inicio: "13:00", fim: "19:00" },
          noite: { inicio: "19:00", fim: "07:00" },
        }[turno];

        return {
          id: String(row.id),
          nome: row.nome,
          especialidade: row.especialidade || "Clínica Geral",
          crm: row.crm_coren || `CRM-${row.id}`,
          turno,
          horarioInicio: horarios.inicio,
          horarioFim: horarios.fim,
          plantao: index % 2 === 0,
          pacientes: internacoes.filter((item: any) => item.ativo).map((item: any) => String(item.id)),
        };
      });
    },
    retry: 1,
  });
}
