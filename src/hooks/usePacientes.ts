import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import type { Paciente } from "../modules/prontuario/Prontuario.types";

function calcularIdade(dataNascimento?: string | null): number | undefined {
  if (!dataNascimento) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento);
  if (!match) return undefined;

  const hoje = new Date();
  let idade = hoje.getFullYear() - Number(match[1]);
  const mes = hoje.getMonth() - (Number(match[2]) - 1);
  if (mes < 0 || (mes === 0 && hoje.getDate() < Number(match[3]))) idade -= 1;
  return idade >= 0 ? idade : undefined;
}

export function usePacientes() {
  return useQuery<Paciente[]>({
    queryKey: ["pacientes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pacientes")
        .select(`
          id,
          nome,
          cpf,
          data_nascimento,
          genero,
          alergias,
          convenio,
          internacoes(
            id,
            ativo,
            diagnostico_principal,
            data_internacao,
            leito:leitos(numero)
          )
        `)
        .order("nome", { ascending: true });

      if (error) {
        console.warn("[usePacientes] Erro ao buscar pacientes:", error);
        throw error;
      }

      return (data ?? []).map((row: any) => {
        const internacoes = Array.isArray(row.internacoes) ? row.internacoes : [];
        const internacaoAtiva = internacoes.find((i: any) => i.ativo) ?? internacoes[0];
        const sexo = row.genero === "M" || row.genero === "F" ? row.genero : undefined;

        return {
          id: String(row.id),
          nome: row.nome,
          idade: calcularIdade(row.data_nascimento) ?? 35,
          leito: internacaoAtiva?.leito?.numero ? String(internacaoAtiva.leito.numero) : "402",
          sexo,
          condicao: internacaoAtiva?.diagnostico_principal || "Observação clínica",
          internacaoId: internacaoAtiva?.id != null ? String(internacaoAtiva.id) : undefined,
        };
      });
    },
    retry: 1,
  });
}
