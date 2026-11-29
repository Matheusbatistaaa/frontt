import React from "react";
import { AlertTriangle, LogOut, X } from "lucide-react";
import { Bed } from "../../types";
import { COLORS, INK_OVERLAY } from "../../config/colors";

interface ConfirmarAltaModalProps {
  bed: Bed;
  saving?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmarAltaModal: React.FC<ConfirmarAltaModalProps> = ({ bed, saving = false, onClose, onConfirm }) => {
  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50 p-3 sm:p-4"
      style={{ background: INK_OVERLAY }}
      onClick={saving ? undefined : onClose}
    >
      <div
        className="w-full max-w-md border p-4 sm:p-6"
        style={{ background: COLORS.card, borderColor: COLORS.line }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 flex items-center justify-center shrink-0"
              style={{ background: COLORS.redSoft }}
            >
              <AlertTriangle size={18} color={COLORS.red} />
            </div>
            <p className="display text-[1.1rem] sm:text-[1.2rem] font-semibold" style={{ color: COLORS.ink }}>
              Confirmar alta
            </p>
          </div>
          <button onClick={onClose} className="p-1 shrink-0" aria-label="Fechar" disabled={saving}>
            <X size={18} color={COLORS.slateSoft} />
          </button>
        </div>

        <p className="text-xs sm:text-[13px] leading-relaxed" style={{ color: COLORS.slate }}>
          Você está prestes a dar alta para{" "}
          <strong style={{ color: COLORS.ink }}>{bed.name}</strong> do leito{" "}
          <strong style={{ color: COLORS.ink }}>{bed.id}</strong>.
        </p>
        <p className="text-xs sm:text-[13px] leading-relaxed mt-2" style={{ color: COLORS.slateSoft }}>
          A internação será encerrada e o leito ficará disponível. Essa ação não pode ser desfeita pela tela.
        </p>

        <div className="flex flex-wrap gap-2 justify-end mt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 sm:px-4 py-2 border text-xs sm:text-sm font-semibold"
            style={{ borderColor: COLORS.line, background: COLORS.bg, color: COLORS.slate }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ background: COLORS.red }}
          >
            <LogOut size={14} />
            {saving ? "Registrando..." : "Confirmar alta"}
          </button>
        </div>
      </div>
    </div>
  );
};