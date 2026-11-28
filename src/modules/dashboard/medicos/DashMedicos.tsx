import React, { useState, useEffect } from "react";
import { TopBar } from "../../../shared/components";
import { Bed, Doctor } from "../../../types";
import { beds, doctors as mockDoctors } from "../../../config/mockData";
import { DoctorCard } from "../../../components/DoctorCard";
import { DoctorModal } from "../../../components/modals/DoctorModal";
import { SearchInput } from "../../../components/SearchInput";
import { useMedicos } from "../../../hooks";

interface DashMedicosProps {
  onOpenBed: (bed: Bed) => void;
}

export const DashMedicos: React.FC<DashMedicosProps> = ({ onOpenBed }) => {
  const { data: dbDoctors = [] } = useMedicos();
  const [doctorsState, setDoctorsState] = useState<Doctor[]>(mockDoctors);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (dbDoctors && dbDoctors.length > 0) {
      setDoctorsState(dbDoctors);
    }
  }, [dbDoctors]);

  const handleSaveDoctor = (updatedDoctor: Doctor) => {
    setDoctorsState((prev) => prev.map((d) => (d.id === updatedDoctor.id ? updatedDoctor : d)));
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
              beds={beds}
              onOpenModal={setSelectedDoctor}
            />
          ))}
        </div>
      </div>

      {selectedDoctor && (
        <DoctorModal
          key={selectedDoctor.id}
          doctor={selectedDoctor}
          allBeds={beds}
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
