import React, { useState, useEffect, useMemo } from "react";
import { TopBar } from "../../../shared/components";
import { Bed, Doctor } from "../../../types";
import { beds as mockBeds, doctors as mockDoctors } from "../../../config/mockData";
import { DoctorCard } from "../../../components/DoctorCard";
import { DoctorModal } from "../../../components/modals/DoctorModal";
import { SearchInput } from "../../../components/SearchInput";
import { useMedicos, useInternacoes } from "../../../hooks";
import { supabase } from "../../../lib/supabase";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

interface DashMedicosProps {
  onOpenBed: (bed: Bed) => void;
}

export const DashMedicos: React.FC<DashMedicosProps> = ({ onOpenBed }) => {
  const queryClient = useQueryClient();
  const { data: dbDoctors = [], refetch: refetchDoctors } = useMedicos();
  const { data: internacoes = [] } = useInternacoes();
  const [doctorsState, setDoctorsState] = useState<Doctor[]>(mockDoctors);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const allBeds = useMemo(() => {
    if (internacoes && internacoes.length > 0) {
      return internacoes.map((int: any) => ({
        id: String(int.leito?.numero ?? "??"),
        internacaoId: String(int.id),
        name: int.paciente?.nome || "Desconhecido",
        hr: 78,
        hrSeries: [72, 75, 76, 78, 80, 78],
        mood: "neutro" as import("../../../types").MoodType,
        conf: 90,
        risk: (int.risco || "normal") as import("../../../types").RiskLevel,
        acordado: true,
        ts: "agora",
        status: (int.ativo ? "internado" : "alta") as import("../../../types").PatientStatus,
        ficha: {
          cpf: int.paciente?.cpf,
          dataNascimento: int.paciente?.data_nascimento,
          genero: int.paciente?.genero,
          convenio: int.paciente?.convenio,
          telefone: int.paciente?.telefone,
          contatoEmergencia: int.paciente?.contato_emergencia,
          numeroEmergencia: int.paciente?.numero_emergencia,
          alergias: int.paciente?.alergias,
          diagnostico: int.diagnostico_principal,
          observacoes: int.observacoes,
          dataEntrada: int.data_internacao,
        },
      }));
    }
    return mockBeds;
  }, [internacoes]);

  useEffect(() => {
    if (dbDoctors && dbDoctors.length > 0) {
      setDoctorsState(dbDoctors);
    }
  }, [dbDoctors]);

  const handleSaveDoctor = async (updatedDoctor: Doctor) => {
    setDoctorsState((prev) => prev.map((d) => (d.id === updatedDoctor.id ? updatedDoctor : d)));
    toast.success("Dados do médico atualizados!");

    const doctorId = Number(updatedDoctor.id);
    if (!isNaN(doctorId)) {
      try {
        const novosPacientes = updatedDoctor.pacientes || [];
        const internacoesIds = novosPacientes.map((p) => {
          const num = Number(p);
          if (!isNaN(num) && num > 100) {
            const found = allBeds.find((b) => b.id === p);
            return found?.internacaoId ? Number(found.internacaoId) : null;
          }
          return !isNaN(num) ? num : null;
        }).filter((id): id is number => id !== null);

        // Desassocia internações anteriores desse médico que não estão mais selecionadas
        await supabase
          .from("internacoes")
          .update({ medico_responsavel_id: null })
          .eq("medico_responsavel_id", doctorId);

        // Associa as internações selecionadas
        if (internacoesIds.length > 0) {
          await supabase
            .from("internacoes")
            .update({ medico_responsavel_id: doctorId })
            .in("id", internacoesIds);
        }

        queryClient.invalidateQueries({ queryKey: ["internacoes"] });
        queryClient.invalidateQueries({ queryKey: ["medicos"] });
        refetchDoctors();
      } catch (err) {
        console.warn("Aviso ao persistir médico no banco:", err);
      }
    }
  };

  const emPlantao = doctorsState.filter((d) => d.plantao).length;

  const filteredDoctors = doctorsState.filter((doctor) =>
    doctor.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doctor.especialidade.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (doctor.crm && doctor.crm.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Dashboard Médicos" subtitle={`${emPlantao} de ${doctorsState.length} médicos de plantão`} />

      <div className="flex-1 overflow-y-auto px-3 sm:px-6 md:px-8 py-4 sm:py-7 space-y-4 sm:space-y-5">
        <SearchInput
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Buscar médico ou especialidade..."
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
          {filteredDoctors.map((doctor) => (
            <DoctorCard
              key={doctor.id}
              doctor={doctor}
              beds={allBeds}
              onOpenModal={setSelectedDoctor}
            />
          ))}
        </div>
      </div>

      {selectedDoctor && (
        <DoctorModal
          key={selectedDoctor.id}
          doctor={selectedDoctor}
          allBeds={allBeds}
          onClose={() => setSelectedDoctor(null)}
          onSave={handleSaveDoctor}
          onSelectPatient={(bed) => {
            setSelectedDoctor(null);
            onOpenBed(bed);
          }}
        />
      )}
    </div>
  );
};
